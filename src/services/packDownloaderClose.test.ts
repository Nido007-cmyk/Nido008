/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * packDownloaderClose.test.ts — la micro-tanda de H-1 de la
 * ronda 14 en el acto 0 del reempaque
 * (ANEXO-REEMPAQUE-H1-PAQUETES §1): `downloadPack` renombra
 * el `.part` verificado sobre el nombre final en dos sitios
 * (la rama del `.part` ya completo y la rama de descarga
 * recién verificada) y en ninguno cerraba antes el paquete.
 * En Windows, con el manejador de `node:sqlite` vivo sobre
 * el fichero, el renombrado falla dentro de la sesión y el
 * reintento entra en bucle sobre el mismo manejador:
 * actualizar un paquete instalado nace roto. La lectura no
 * sirve contenido viejo (al reabrir, `openPack` detecta el
 * cambio de tamaño o mtime y cierra el manejador viejo): el
 * daño es solo el renombrado, y por eso esta batería es de
 * conducta, no de contenido. El fallo de Windows no se
 * ejecuta en esta casa (la VM es Linux y allí el renombrado
 * prospera): queda verificado por la cuenta contra el
 * código, como la caza y su prep declararon.
 *
 * La escena es la de `packDownloader.test.ts` (servidor
 * local de fixtures y directorio de datos temporal), con un
 * doble de módulo de `../rag/packs.js` que registra cada
 * llamada a `closePack` junto a la huella del fichero final
 * EN EL INSTANTE de la llamada: así se cobra que el cierre
 * ocurre antes de que el nombre final cambie de bytes, que
 * es la ventana mínima de la cura. El doble delega todo en
 * el módulo real; solo observa.
 */
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  calls: [] as Array<{ id: string; finalSha: string | null }>,
  filename: "corpus/fixture-pack.sqlite",
}));

vi.mock("../rag/packs.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../rag/packs.js")>();
  const { packsDataPath } = await import("../models/dataDir.js");
  const { readFileSync } = await import("node:fs");
  const { createHash } = await import("node:crypto");
  return {
    ...real,
    closePack: async (id: string): Promise<void> => {
      let finalSha: string | null = null;
      try {
        finalSha = createHash("sha256")
          .update(readFileSync(packsDataPath(hoisted.filename)))
          .digest("hex");
      } catch {
        finalSha = null;
      }
      hoisted.calls.push({ id, finalSha });
      return real.closePack(id);
    },
  };
});

import { downloadPack } from "./packDownloader.js";
import { setPacksDataDir } from "../models/dataDir.js";
import type { PackCatalogEntry } from "../models/packCatalog.js";

const V1 = Buffer.from("edicion-uno-del-paquete-de-fixtures, bytes verificables 0123456789");
const V2 = Buffer.from("edicion-dos-del-paquete-de-fixtures, bytes verificables 9876543210");

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

let root = "";
let corpus = "";
let server: Server;
let baseUrl = "";
let requests: Array<{ url: string; range: string | null }> = [];

function entryFor(bytes: Buffer, id = "fixture-pack"): PackCatalogEntry {
  return {
    id,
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

beforeAll(async () => {
  mkdirSync(join(process.cwd(), ".tmp-vitest"), { recursive: true });
  root = mkdtempSync(join(process.cwd(), ".tmp-vitest", "packdl-close-"));
  corpus = join(root, "corpus");
  mkdirSync(corpus, { recursive: true });
  setPacksDataDir(root);
  server = createServer((_req, res) => {
    requests.push({ url: _req.url ?? "", range: _req.headers.range ?? null });
    res.writeHead(200, { "Content-Length": V2.length });
    res.end(V2);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});

afterEach(() => {
  hoisted.calls = [];
  requests = [];
  rmSync(join(corpus, "fixture-pack.sqlite"), { force: true });
  rmSync(join(corpus, "fixture-pack.sqlite.part"), { force: true });
  rmSync(join(corpus, "pack-install-records.json"), { force: true });
});

afterAll(async () => {
  setPacksDataDir(null);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("Micro-tanda H-1 · el cierre antes del renombrado (ronda 14)", () => {
  it("R1 · la rama del .part completo: el cierre del id se registra antes de que el nombre final cambie de bytes", async () => {
    writeFileSync(join(corpus, "fixture-pack.sqlite"), V1);
    writeFileSync(join(corpus, "fixture-pack.sqlite.part"), V2);
    const result = await downloadPack(entryFor(V2));
    expect(result.bytes).toBe(V2.length);
    expect(readFileSync(join(corpus, "fixture-pack.sqlite"))).toEqual(V2);
    expect(hoisted.calls.length).toBe(1);
    expect(hoisted.calls[0].id).toBe("fixture-pack");
    // En el instante del cierre, el nombre final aún
    // llevaba los bytes de la edición anterior.
    expect(hoisted.calls[0].finalSha).toBe(sha256Hex(V1));
  });

  it("R2 · la rama de descarga fresca: el cierre del id se registra antes de que el nombre final cambie de bytes", async () => {
    writeFileSync(join(corpus, "fixture-pack.sqlite"), V1);
    const result = await downloadPack(entryFor(V2));
    expect(result.bytes).toBe(V2.length);
    expect(readFileSync(join(corpus, "fixture-pack.sqlite"))).toEqual(V2);
    expect(existsSync(join(corpus, "fixture-pack.sqlite.part"))).toBe(false);
    expect(hoisted.calls.length).toBe(1);
    expect(hoisted.calls[0].id).toBe("fixture-pack");
    expect(hoisted.calls[0].finalSha).toBe(sha256Hex(V1));
  });

  it("V1 · la devolución anticipada no registra cierre ninguno y devuelve su estado como hoy", async () => {
    writeFileSync(join(corpus, "fixture-pack.sqlite"), V1);
    const entry = entryFor(V1);
    const result = await downloadPack(entry);
    expect(result.bytes).toBe(V1.length);
    expect(result.resumedFrom).toBe(V1.length);
    expect(requests.length).toBe(0);
    expect(hoisted.calls.length).toBe(0);
  });

  it("V2 · una instalación desde cero completa, verifica, renombra y asienta como hoy, con el cierre como no-op inofensivo", async () => {
    const entry = entryFor(V2);
    const result = await downloadPack(entry);
    expect(result.bytes).toBe(V2.length);
    expect(result.resumedFrom).toBe(0);
    expect(readFileSync(join(corpus, "fixture-pack.sqlite"))).toEqual(V2);
    expect(existsSync(join(corpus, "fixture-pack.sqlite.part"))).toBe(false);
    const journal = JSON.parse(readFileSync(join(corpus, "pack-install-records.json"), "utf8"));
    expect(journal["fixture-pack"].sha256).toBe(sha256Hex(V2));
    // El cierre, si se registra, es solo el del propio id
    // y ocurre cuando el nombre final aún no existe:
    // un no-op inofensivo sobre un paquete nunca abierto.
    expect(hoisted.calls.length).toBeLessThanOrEqual(1);
    for (const call of hoisted.calls) {
      expect(call.id).toBe("fixture-pack");
      expect(call.finalSha).toBeNull();
    }
  });
});
