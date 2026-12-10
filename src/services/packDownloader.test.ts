/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * packDownloader.test.ts — el descargador de paquetes de catálogo
 * (bloque puerta de E5, paso 5; la parte de descarga de la batería
 * §5.4 de la etapa), contra un servidor local de fixtures. Cobra
 * el patrón firmado: `.part` y reanudación con Range,
 * verificación completa contra el pin antes del renombrado
 * atómico, el `.part` borrado cuando el contenido no casa (y
 * ningún fichero con el nombre final), la edición anterior
 * sirviendo tras un corte a mitad, y el asiento del diario de
 * instalación tras cada instalación verificada. El gemelo de
 * modelos (download.ts) no se toca en este bloque: su diff es
 * vacío y su batería sigue en su sitio.
 *
 * Las entradas de la batería son fabricadas (su URL apunta al
 * servidor local); las instalaciones reales del bloque contra
 * los pins del catálogo se cobran en el asiento del paso, no
 * aquí.
 */
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { downloadPack } from "./packDownloader.js";
import * as packDownloader from "./packDownloader.js";
import { DownloadPaused } from "../core/download.js";
import { LoadRefusal } from "../core/loadPath.js";
import { setPacksDataDir } from "../models/dataDir.js";
import { readImportedPacks, writeImportedPacks } from "../models/importedPacksRegistry.js";
import { packFileState } from "../models/packTrust.js";
import type { PackCatalogEntry } from "../models/packCatalog.js";

const V1 = Buffer.from("edicion-uno-del-paquete-de-fixtures, bytes verificables 0123456789");
const V2 = Buffer.from("edicion-dos-del-paquete-de-fixtures, bytes verificables 9876543210");
const WRONG = Buffer.from("contenido-que-no-casa-con-el-pin, del mismo tamano que la v1......");
expect(WRONG.length).toBe(V1.length);

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

let root = "";
let corpus = "";
let server: Server;
let baseUrl = "";
let requests: Array<{ url: string; range: string | null }> = [];
let handler: (url: string, range: string | null, res: import("node:http").ServerResponse) => void;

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

function serveBytes(bytes: Buffer, honorRange = true) {
  return (_url: string, range: string | null, res: import("node:http").ServerResponse) => {
    if (honorRange && range) {
      const from = Number(range.replace("bytes=", "").split("-")[0]);
      res.writeHead(206, { "Content-Range": `bytes ${from}-${bytes.length - 1}/${bytes.length}` });
      res.end(bytes.subarray(from));
      return;
    }
    res.writeHead(200, { "Content-Length": bytes.length });
    res.end(bytes);
  };
}

beforeAll(async () => {
  mkdirSync(join(process.cwd(), ".tmp-vitest"), { recursive: true });
  root = mkdtempSync(join(process.cwd(), ".tmp-vitest", "packdl-"));
  corpus = join(root, "corpus");
  mkdirSync(corpus, { recursive: true });
  setPacksDataDir(root);
  server = createServer((req, res) => {
    requests.push({ url: req.url ?? "", range: req.headers.range ?? null });
    handler(req.url ?? "", req.headers.range ?? null, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});

afterEach(() => {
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

describe("packDownloader (§5.4, descarga)", () => {
  it("descarga fresca: verifica, renombra, asienta el diario y no deja .part", async () => {
    handler = serveBytes(V1);
    const entry = entryFor(V1);
    const result = await downloadPack(entry);
    expect(result.bytes).toBe(V1.length);
    expect(result.resumedFrom).toBe(0);
    expect(readFileSync(join(corpus, "fixture-pack.sqlite"))).toEqual(V1);
    expect(existsSync(join(corpus, "fixture-pack.sqlite.part"))).toBe(false);
    const journal = JSON.parse(readFileSync(join(corpus, "pack-install-records.json"), "utf8"));
    expect(journal["fixture-pack"].sha256).toBe(sha256Hex(V1));
    expect(journal["fixture-pack"].sizeBytes).toBe(V1.length);
    expect(journal["fixture-pack"].mtimeMs).toBe(statSync(join(corpus, "fixture-pack.sqlite")).mtimeMs);
    expect(await packFileState(entry)).toBe("current");
  });

  it("ya instalado y verificado: no baja nada", async () => {
    handler = serveBytes(V1);
    const entry = entryFor(V1);
    await downloadPack(entry);
    requests = [];
    const again = await downloadPack(entry);
    expect(again.resumedFrom).toBe(V1.length);
    expect(requests.length).toBe(0);
  });

  it("reanudación con Range: el .part sano se continúa, no se tira", async () => {
    const cut = 20;
    writeFileSync(join(corpus, "fixture-pack.sqlite.part"), V1.subarray(0, cut));
    handler = serveBytes(V1);
    const result = await downloadPack(entryFor(V1));
    expect(result.resumedFrom).toBe(cut);
    expect(requests[0]!.range).toBe(`bytes=${cut}-`);
    expect(readFileSync(join(corpus, "fixture-pack.sqlite"))).toEqual(V1);
  });

  it("si el servidor ignora el Range (200), el cuerpo entero se escribe desde cero", async () => {
    const cut = 20;
    writeFileSync(join(corpus, "fixture-pack.sqlite.part"), V1.subarray(0, cut));
    handler = serveBytes(V1, false);
    const result = await downloadPack(entryFor(V1));
    expect(result.resumedFrom).toBe(0);
    expect(readFileSync(join(corpus, "fixture-pack.sqlite"))).toEqual(V1);
  });

  it("un .part mayor que el fichero entero se descarta y se descarga de cero", async () => {
    writeFileSync(join(corpus, "fixture-pack.sqlite.part"), Buffer.alloc(V1.length + 50, 3));
    handler = serveBytes(V1);
    const result = await downloadPack(entryFor(V1));
    expect(result.resumedFrom).toBe(0);
    expect(readFileSync(join(corpus, "fixture-pack.sqlite"))).toEqual(V1);
  });

  it("contenido que no casa con el pin: el .part se borra y no existe fichero con el nombre final", async () => {
    handler = serveBytes(WRONG);
    await expect(downloadPack(entryFor(V1))).rejects.toThrow(/sha256 mismatch/);
    expect(existsSync(join(corpus, "fixture-pack.sqlite"))).toBe(false);
    expect(existsSync(join(corpus, "fixture-pack.sqlite.part"))).toBe(false);
    expect(existsSync(join(corpus, "pack-install-records.json"))).toBe(false);
  });

  it("corte a mitad: la edición anterior sigue sirviendo; al reanudar, verifica y cambia", async () => {
    // Edición 1 instalada.
    handler = serveBytes(V1);
    const entryV1 = entryFor(V1);
    await downloadPack(entryV1);
    expect(await packFileState(entryV1)).toBe("current");

    // La actualización a la edición 2 se corta a mitad de cuerpo.
    const entryV2 = entryFor(V2);
    handler = (_url, _range, res) => {
      res.writeHead(200, { "Content-Length": V2.length });
      res.write(V2.subarray(0, 25));
      // El corte se dispara cuando el trozo está probado en disco,
      // no cuando salió del servidor: el callback de un `write` solo
      // certifica la salida hacia el kernel, y el vaciado del
      // WriteStream del cliente compite con la ruptura del pipeline
      // (bajo carga pierde, y el `.part` queda a 0 B sin que el
      // producto incumpla su contrato: la clasificación y las sondas
      // viven en estudios/INVESTIGACION-DESCARGADOR-CARRERA.md). Se
      // vigila el `.part` hasta que su tamaño es el del trozo; con
      // plazo de guarda, se destruye igual y el caso cae por su
      // aserción, a la vista, en vez de colgar la batería.
      const partPath = join(corpus, "fixture-pack.sqlite.part");
      const deadline = Date.now() + 5000;
      const watch = setInterval(() => {
        let size = -1;
        try {
          size = statSync(partPath).size;
        } catch {
          // El `.part` aún no existe: el cliente no ha abierto el flujo.
        }
        if (size >= 25 || Date.now() >= deadline) {
          clearInterval(watch);
          res.socket?.destroy();
        }
      }, 5);
    };
    // La edición 2 tiene otro nombre de fichero en el catálogo real;
    // aquí comparte nombre para ejercer el cambio en el sitio.
    await expect(downloadPack(entryV2)).rejects.toThrow();
    // La anterior sigue en su sitio, byte a byte, y sirviendo.
    expect(readFileSync(join(corpus, "fixture-pack.sqlite"))).toEqual(V1);
    expect(await packFileState(entryV1)).toBe("current");
    const part = readFileSync(join(corpus, "fixture-pack.sqlite.part"));
    expect(part.length).toBeGreaterThan(0);
    expect(part.length).toBeLessThan(V2.length);

    // Al reanudar contra el servidor sano, la descarga verifica y cambia.
    handler = serveBytes(V2);
    const done = await downloadPack(entryV2);
    expect(done.bytes).toBe(V2.length);
    expect(readFileSync(join(corpus, "fixture-pack.sqlite"))).toEqual(V2);
    const journal = JSON.parse(readFileSync(join(corpus, "pack-install-records.json"), "utf8"));
    expect(journal["fixture-pack"].sha256).toBe(sha256Hex(V2));
  });
});

// ---------------------------------------------------------------------
// Ampliación de la tanda de la vía de descarga (FPC74-76-CURA-PREP
// §3.2): el asiento plegado de F-PC75 en esta pieza. La escala es
// la de la preparación: fichero de 300 B y .part sano de 100 B.
// El control en pie es el caso de reanudación de la batería dueña
// («el .part sano se continúa, no se tira»), que no se duplica.
// ---------------------------------------------------------------------
describe("packDownloader — el 206 que no continúa (F-PC75, asiento plegado)", () => {
  const CB = Buffer.from(Array.from({ length: 300 }, (_, i) => i % 251));

  it("C1 · 206 que declara continuar en otro byte: rechaza y el .part sano se conserva", async () => {
    writeFileSync(join(corpus, "fixture-pack.sqlite.part"), CB.subarray(0, 100));
    handler = (_url, _range, res) => {
      // Declara bytes 150-299/300 y entrega el cuerpo entero.
      res.writeHead(206, { "Content-Range": "bytes 150-299/300", "Content-Length": CB.length });
      res.end(CB);
    };
    await expect(downloadPack(entryFor(CB))).rejects.toThrow(/does not continue at byte 100/);
    expect(readFileSync(join(corpus, "fixture-pack.sqlite.part"))).toEqual(CB.subarray(0, 100));
  });

  it("C2 · 206 que se declara desde cero: escribe desde cero, final exacto y asiento en el diario", async () => {
    writeFileSync(join(corpus, "fixture-pack.sqlite.part"), CB.subarray(0, 100));
    handler = (_url, _range, res) => {
      res.writeHead(206, { "Content-Range": "bytes 0-299/300", "Content-Length": CB.length });
      res.end(CB);
    };
    const result = await downloadPack(entryFor(CB));
    expect(result.resumedFrom).toBe(0);
    expect(readFileSync(join(corpus, "fixture-pack.sqlite"))).toEqual(CB);
    const journal = JSON.parse(readFileSync(join(corpus, "pack-install-records.json"), "utf8"));
    expect(journal["fixture-pack"].sha256).toBe(sha256Hex(CB));
  });
});

// ---------------------------------------------------------------------
// RED-1: el salto atado al publicador. downloadPack pedía con
// redirect: "follow", como el descargador de modelos: el salto
// no cobraba su destino. La cura lo sigue a mano con la misma
// atadura calculada del origen (github.com → 1 salto y solo a
// release-assets.githubusercontent.com; huggingface.co → hasta
// 3 dentro de su familia; otro origen → 0). Los paquetes del
// catálogo viven en github.com: su cadena medida en el ACTO 0
// es el salto único al CDN. Dos casos con el fetch sustituido
// (el patrón de downloadAsset.test.ts) y el del tercer host
// contra un servidor en loopback cuyo 302 salta a otro nombre
// (localhost contra el origen 127.0.0.1).
// ---------------------------------------------------------------------
const GH_PACK_URL =
  "https://github.com/Nido007-cmyk/Nido/releases/download/knowledge-packs-v7/nido-crisis.sqlite";
const GH_PACK_CDN_LOCATION =
  "https://release-assets.githubusercontent.com/github-production-release-asset/prueba";

let red1PackFetchCalls: string[] = [];
function stubFetchForRed1Pack(handler: (url: string, call: number) => Response): void {
  red1PackFetchCalls = [];
  vi.stubGlobal("fetch", async (url: unknown) => {
    red1PackFetchCalls.push(String(url));
    return handler(String(url), red1PackFetchCalls.length);
  });
}

function publisherPackEntry(bytes: Buffer, sourceUrl: string): PackCatalogEntry {
  return { ...entryFor(bytes), sourceUrl };
}

let red1Server: Server;
let red1Base = "";
let red1Port = 0;

beforeAll(async () => {
  red1Server = createServer((req, res) => {
    if ((req.url ?? "").startsWith("/origen/")) {
      res.writeHead(302, { Location: `http://localhost:${red1Port}/fixture-pack.sqlite` });
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Length": V1.length });
    res.end(V1);
  });
  // Sin host: todas las interfaces, para que el nombre
  // localhost resuelva contra este mismo servidor.
  await new Promise<void>((resolve) => red1Server.listen(0, resolve));
  const address = red1Server.address();
  red1Port = typeof address === "object" && address ? address.port : 0;
  red1Base = `http://127.0.0.1:${red1Port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve) => red1Server.close(() => resolve()));
});

describe("packDownloader — RED-1: el salto atado al publicador", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("salto legítimo servido: el salto único al CDN de GitHub instala, verifica y asienta el diario", async () => {
    stubFetchForRed1Pack((_url, call) => {
      if (call === 1) {
        return new Response(null, { status: 302, headers: { location: GH_PACK_CDN_LOCATION } });
      }
      return new Response(V1 as never, { status: 200 });
    });
    const entry = publisherPackEntry(V1, GH_PACK_URL);
    const result = await downloadPack(entry);
    expect(result.bytes).toBe(V1.length);
    expect(red1PackFetchCalls).toHaveLength(2);
    expect(red1PackFetchCalls[1]).toBe(GH_PACK_CDN_LOCATION);
    expect(readFileSync(join(corpus, "fixture-pack.sqlite"))).toEqual(V1);
    const journal = JSON.parse(readFileSync(join(corpus, "pack-install-records.json"), "utf8"));
    expect(journal["fixture-pack"].sha256).toBe(sha256Hex(V1));
  });

  it("segundo salto rechazado: el tope de GitHub es 1 y el rechazo lo nombra; ni final, ni .part, ni diario", async () => {
    stubFetchForRed1Pack(() =>
      new Response(null, { status: 302, headers: { location: GH_PACK_CDN_LOCATION } }),
    );
    const entry = publisherPackEntry(V1, GH_PACK_URL);
    const err = await downloadPack(entry).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LoadRefusal);
    expect((err as Error).message).toMatch(/at most 1 hop/);
    expect(red1PackFetchCalls).toHaveLength(2);
    expect(existsSync(join(corpus, "fixture-pack.sqlite"))).toBe(false);
    expect(existsSync(join(corpus, "fixture-pack.sqlite.part"))).toBe(false);
    expect(existsSync(join(corpus, "pack-install-records.json"))).toBe(false);
  });

  it("tercer host, rechazado antes de escribir: el 302 a otro nombre no se sigue; ni final, ni .part, ni diario", async () => {
    const entry = publisherPackEntry(V1, `${red1Base}/origen/fixture-pack.sqlite`);
    await expect(downloadPack(entry)).rejects.toBeInstanceOf(LoadRefusal);
    expect(existsSync(join(corpus, "fixture-pack.sqlite"))).toBe(false);
    expect(existsSync(join(corpus, "fixture-pack.sqlite.part"))).toBe(false);
    expect(existsSync(join(corpus, "pack-install-records.json"))).toBe(false);
  });
});

describe("Cura 19 de la ronda 2 · el tope en vuelo VA-10 (H-21)", () => {
  it("el cuerpo sin fin: la descarga corta en vuelo, nombra el tope y no queda .part", async () => {
    const good = Buffer.from("contenido del paquete bueno. ".repeat(128)); // 3712 bytes
    const entry = entryFor(good);
    // El publicador sirve el cuerpo declarado y SIGUE:
    // 200 KB en trozos, muy por encima del pin.
    handler = (_url, _range, res) => {
      res.writeHead(200, { "Content-Type": "application/octet-stream" });
      res.on("error", () => undefined);
      let sent = 0;
      const chunk = Buffer.alloc(1024, 65);
      const timer = setInterval(() => {
        if (res.destroyed || res.writableEnded) {
          clearInterval(timer);
          return;
        }
        sent += chunk.length;
        res.write(chunk);
        if (sent >= 200 * 1024) {
          clearInterval(timer);
          res.end();
        }
      }, 2);
      res.on("close", () => clearInterval(timer));
    };
    await expect(downloadPack(entry)).rejects.toThrow(/more bytes than the \d+ the catalog declares/);
    expect(existsSync(join(corpus, "fixture-pack.sqlite.part"))).toBe(false);
    expect(existsSync(join(corpus, "fixture-pack.sqlite"))).toBe(false);
  });

  it("guarda · el cuerpo exacto, también reanudando: descarga, verifica y renombra como hoy", async () => {
    const { writeFileSync } = await import("node:fs");
    const good = Buffer.from("segundo paquete bueno, con su cuerpo exacto. ".repeat(96));
    const entry = entryFor(good);
    handler = serveBytes(good);
    // La mitad ya está en el .part: la reanudación la continúa.
    writeFileSync(join(corpus, "fixture-pack.sqlite.part"), good.subarray(0, Math.floor(good.length / 2)));
    const r = await downloadPack(entry);
    expect(r.bytes).toBe(good.length);
    expect(r.resumedFrom).toBe(Math.floor(good.length / 2));
    expect(existsSync(join(corpus, "fixture-pack.sqlite"))).toBe(true);
    expect(existsSync(join(corpus, "fixture-pack.sqlite.part"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Ronda 13 · H-3: la descarga de un paquete se detiene al bloquear la
// bóveda EN FORMA DE PAUSA. Gobierno: PREP-CURAS-CAZA-POST-E12-13.md §4.
// La señal de la llamante y la compuerta del módulo se componen en un
// controlador por descarga; la pausa deja el .part intacto y sin
// diario, y el desarme devuelve la vía entera (la reanudación por
// Range cierra el paquete como siempre).
// ---------------------------------------------------------------------------

/** Sirve el cuerpo entero a gotas, con la firma de los
 * servidores de esta batería (url, range, res): honra Range
 * como serveBytes y deja la transferencia en vuelo el
 * tiempo que el caso necesita. */
function serveSlow(bytes: Buffer, chunkBytes = 1024, delayMs = 20) {
  return (_url: string, range: string | null, res: import("node:http").ServerResponse) => {
    let start = 0;
    if (range) {
      start = Number(range.replace("bytes=", "").split("-")[0]);
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${bytes.length - 1}/${bytes.length}`,
      });
    } else {
      res.writeHead(200, { "Content-Length": bytes.length });
    }
    let offset = start;
    const timer = setInterval(() => {
      if (offset >= bytes.length) {
        clearInterval(timer);
        res.end();
        return;
      }
      const next = Math.min(offset + chunkBytes, bytes.length);
      res.write(bytes.subarray(offset, next));
      offset = next;
    }, delayMs);
    res.on("close", () => clearInterval(timer));
  };
}

const sleepMs = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitPartSize(partPath: string, min: number): Promise<number> {
  const plazo = Date.now() + 15_000;
  for (;;) {
    try {
      const size = statSync(partPath).size;
      if (size >= min) return size;
    } catch {
      /* aún no existe */
    }
    if (Date.now() > plazo) throw new Error("el .part no creció a tiempo");
    await sleepMs(25);
  }
}

describe("descarga de paquetes · la pausa por bloqueo (ronda 13, H-3)", () => {
  const BODY = Buffer.from(
    "paquete de la pausa: su cuerpo exacto, servido a gotas. ".repeat(400),
  );
  const partPath = () => join(corpus, "fixture-pack.sqlite.part");
  const finalPath = () => join(corpus, "fixture-pack.sqlite");

  it("la señal de la llamante a mitad de transferencia: DownloadPaused y el .part queda intacto, sin diario", async () => {
    const entry = entryFor(BODY);
    handler = serveSlow(BODY);
    const controller = new AbortController();
    const pending = downloadPack(entry, { signal: controller.signal });
    await waitPartSize(partPath(), 1);
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(DownloadPaused);
    const size = statSync(partPath()).size;
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThan(BODY.length);
    expect(existsSync(finalPath())).toBe(false);
    expect(existsSync(join(corpus, "pack-install-records.json"))).toBe(false);
  });

  it("la compuerta armada niega la salida antes de crear fichero alguno, sin pedir a la red", async () => {
    const entry = entryFor(BODY);
    handler = serveSlow(BODY);
    packDownloader.pauseAllPackDownloads();
    try {
      const before = requests.length;
      await expect(downloadPack(entry)).rejects.toBeInstanceOf(DownloadPaused);
      expect(requests.length).toBe(before);
      expect(existsSync(partPath())).toBe(false);
      expect(existsSync(finalPath())).toBe(false);
    } finally {
      packDownloader.resumeAllPackDownloads();
    }
  });

  it("tras el aborto y el desarme, la misma descarga reanuda por Range y cierra verificada", async () => {
    const entry = entryFor(BODY);
    const controller = new AbortController();
    handler = serveSlow(BODY);
    const pending = downloadPack(entry, { signal: controller.signal });
    await waitPartSize(partPath(), 1);
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(DownloadPaused);
    packDownloader.resumeAllPackDownloads();
    handler = serveBytes(BODY);
    const r = await downloadPack(entry);
    expect(r.bytes).toBe(BODY.length);
    expect(r.resumedFrom).toBeGreaterThan(0);
    expect(readFileSync(finalPath())).toEqual(BODY);
    const journal = JSON.parse(readFileSync(join(corpus, "pack-install-records.json"), "utf8")) as {
      [id: string]: { sha256: string };
    };
    expect(journal["fixture-pack"]?.sha256).toBe(sha256Hex(BODY));
  });

  it("guarda: con la señal viva, una descarga con opts transfiere y cierra como sin opts", async () => {
    const entry = entryFor(BODY);
    handler = serveBytes(BODY);
    const controller = new AbortController();
    const r = await downloadPack(entry, { signal: controller.signal });
    expect(r.bytes).toBe(BODY.length);
    expect(readFileSync(finalPath())).toEqual(BODY);
    expect(existsSync(partPath())).toBe(false);
  });
});

describe("ronda 14 · H-6 · la retirada de catálogo borra también el asiento del registro", () => {
  afterEach(() => {
    rmSync(join(corpus, "imported-packs.json"), { force: true });
  });

  it("R1 · con asiento del registro bajo su nombre desnudo, la retirada lo borra además de todo lo que ya hace", async () => {
    handler = serveBytes(V1);
    const entry = entryFor(V1);
    await downloadPack(entry);
    // El estado que la puerta deja al importar los bytes del
    // pin bajo su nombre de catálogo: fichero, asiento del
    // diario y asiento del registro bajo el nombre desnudo.
    await writeImportedPacks({
      "fixture-pack.sqlite": {
        origin: "nido",
        sha256: sha256Hex(V1),
        sizeBytes: V1.length,
        name: "Fixture",
        importedAt: "2026-11-28T00:00:00.000Z",
      },
    });
    await packDownloader.removeCatalogPack(entry);
    expect(existsSync(join(corpus, "fixture-pack.sqlite"))).toBe(false);
    const journal = JSON.parse(readFileSync(join(corpus, "pack-install-records.json"), "utf8"));
    expect(journal["fixture-pack"]).toBeUndefined();
    // Hoy el asiento del registro queda: rojo.
    expect(await readImportedPacks()).toEqual({});
  });

  it("V1 · sin asiento del registro, la retirada deja intactos los asientos de otros nombres y no escribe un registro nuevo", async () => {
    handler = serveBytes(V1);
    const entry = entryFor(V1);
    await downloadPack(entry);
    const other = {
      origin: "salvora" as const,
      sha256: sha256Hex(V2),
      sizeBytes: V2.length,
      name: "Otro",
      importedAt: "2026-11-28T00:00:00.000Z",
    };
    await writeImportedPacks({ "otro.sqlite": other });
    await packDownloader.removeCatalogPack(entry);
    expect(await readImportedPacks()).toEqual({ "otro.sqlite": other });
  });
});
