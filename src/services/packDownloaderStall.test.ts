/**
 * packDownloaderStall.test.ts — PC-03: el vigilante de
 * atasco de la descarga de paquetes.
 *
 * El hueco (AUDITORIA-PC-19DIC): la vía de paquetes no tenía
 * temporizador de inactividad. Un servidor que manda las
 * cabeceras y luego calla, o que gotea un byte cada pocos
 * minutos, dejaba la instalación colgada para siempre; las
 * únicas salidas eran bloquear la bóveda o cerrar la app. El
 * gestor de modelos sí trae su vigilante (A-U4: 60 s sin
 * bytes, con rearme en cada progreso), y esta es su gemela
 * en la vía de paquetes: compuesto en el controlador por
 * descarga que downloadPack ya crea, al vencer la parada es
 * la pausa de la casa, con el .part intacto para reanudar.
 *
 * La batería corre contra un servidor local con tres
 * conductas: el que calla tras las cabeceras y un primer
 * tramo, el que ni las cabeceras manda, y el que gotea
 * despacio pero sin callar el plazo entero (ese tiene que
 * terminar bien: el vigilante se rearma con el progreso, no
 * es un plazo total). Cada caso corre acotado por una cota
 * dura propia, para que el hueco nazca como un rojo legible
 * y no como un cuelgue.
 */
import { createHash } from "node:crypto";
import { createServer, type Server, type ServerResponse } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { downloadPack, PACK_DOWNLOAD_INACTIVITY_TIMEOUT_MS } from "./packDownloader.js";
import { DownloadPaused } from "../core/download.js";
import { setPacksDataDir } from "../models/dataDir.js";
import type { PackCatalogEntry } from "../models/packCatalog.js";

const BODY = Buffer.from("el-paquete-de-la-sonda-pc03, bytes verificables 0123456789 abcdef");
const FIRST = BODY.subarray(0, 20);

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

let root = "";
let corpus = "";
let server: Server;
let baseUrl = "";
let handler: (res: ServerResponse) => void;

function entryFor(bytes: Buffer): PackCatalogEntry {
  return {
    id: "fixture-pack",
    kind: "corpus",
    format: "sqlite-pack",
    label: "Fixture",
    filename: "corpus/fixture-pack.sqlite",
    sizeBytes: bytes.length,
    sha256: sha256Hex(bytes),
    sourceUrl: `${baseUrl}/fixture-pack.sqlite`,
    license: "",
    description: "",
    required: false,
  };
}

/** La descarga acotada: si no se asienta antes de la cota, el caso cae. */
async function acotada<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cota = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`la descarga no se asentó en ${ms} ms`)), ms);
  });
  try {
    return await Promise.race([p, cota]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

beforeAll(async () => {
  mkdirSync(join(process.cwd(), ".tmp-vitest"), { recursive: true });
  root = mkdtempSync(join(process.cwd(), ".tmp-vitest", "packstall-"));
  corpus = join(root, "corpus");
  mkdirSync(corpus, { recursive: true });
  setPacksDataDir(root);
  server = createServer((_req, res) => handler(res));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});

afterEach(() => {
  server.closeAllConnections();
  rmSync(join(corpus, "fixture-pack.sqlite"), { force: true });
  rmSync(join(corpus, "fixture-pack.sqlite.part"), { force: true });
  rmSync(join(corpus, "pack-install-records.json"), { force: true });
});

afterAll(async () => {
  setPacksDataDir(null);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("PC-03 · el vigilante de atasco de paquetes", () => {
  it("el plazo de producción es el del gestor de modelos: 60 s", () => {
    expect(PACK_DOWNLOAD_INACTIVITY_TIMEOUT_MS).toBe(60_000);
  });

  it("el servidor que calla tras un primer tramo: pausa con el .part intacto", async () => {
    handler = (res) => {
      res.writeHead(200, { "Content-Length": BODY.length });
      res.write(FIRST);
      // Y calla: ni un byte más, ni el fin.
    };
    const inicio = Date.now();
    await expect(
      acotada(downloadPack(entryFor(BODY), { inactivityTimeoutMs: 300 }), 8_000),
    ).rejects.toBeInstanceOf(DownloadPaused);
    expect(Date.now() - inicio).toBeLessThan(8_000);
    const part = join(corpus, "fixture-pack.sqlite.part");
    expect(existsSync(part)).toBe(true);
    expect(readFileSync(part)).toEqual(FIRST);
    expect(existsSync(join(corpus, "fixture-pack.sqlite"))).toBe(false);
  }, 30_000);

  it("el servidor que ni las cabeceras manda: la misma pausa", async () => {
    handler = () => {
      // Acepta la conexión y no responde nunca.
    };
    await expect(
      acotada(downloadPack(entryFor(BODY), { inactivityTimeoutMs: 300 }), 8_000),
    ).rejects.toBeInstanceOf(DownloadPaused);
    expect(existsSync(join(corpus, "fixture-pack.sqlite"))).toBe(false);
  }, 30_000);

  it("el goteo sano no es un atasco: termina, verifica y renombra", async () => {
    handler = (res) => {
      res.writeHead(200, { "Content-Length": BODY.length });
      const trozos = [BODY.subarray(0, 16), BODY.subarray(16, 32), BODY.subarray(32, 48), BODY.subarray(48)];
      let i = 0;
      const goteo = setInterval(() => {
        if (i < trozos.length) {
          res.write(trozos[i]);
          i += 1;
        } else {
          clearInterval(goteo);
          res.end();
        }
      }, 80);
      res.on("close", () => clearInterval(goteo));
    };
    const result = await acotada(downloadPack(entryFor(BODY), { inactivityTimeoutMs: 500 }), 8_000);
    expect(result.bytes).toBe(BODY.length);
    expect(readFileSync(join(corpus, "fixture-pack.sqlite"))).toEqual(BODY);
    expect(existsSync(join(corpus, "fixture-pack.sqlite.part"))).toBe(false);
  }, 30_000);
});
