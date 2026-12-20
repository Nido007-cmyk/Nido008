/**
 * packsFormatVersion.test.ts — MIG-08 (PREP-MIGRACIONES-19DIC §5):
 * la cota superior nombrada de la versión de formato de los packs
 * de conocimiento.
 *
 * Hasta esta cura, openPack calculaba la versión con
 * `Number(meta.formatVersion) > 0 ? Number(meta.formatVersion) : 1`,
 * sin cota: un hipotético v3 se servía por todas las ramas >= 2
 * con la semántica de v2, un "2.5" se servía como v2 y un "abc"
 * o un "0" caían al defecto 1. Las demás puertas de la casa no
 * funcionan así (mapas y lugares exigen su versión exacta).
 *
 * La batería construye packs sintéticos con la forma de
 * packs.escala.test.ts (filas de meta escritas a mano, registro
 * de importados con el pin real de los bytes) y afirma:
 * - V1: sin formatVersion abre como 1; "1" abre; "2" abre y sus
 *   superficies v2 (guías) sirven.
 * - V2: "3" no abre y su contenido no se sirve.
 * - V3: "2.5", "abc" y "0" no abren (versión corrupta, no
 *   legado); la doble apertura del "3" da null dos veces y el
 *   fichero queda intacto (bytes y fecha).
 */
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setPacksDataDir } from "../models/dataDir.js";
import { writeImportedPacks } from "../models/importedPacksRegistry.js";
import { MULTILINGUAL_E5_SMALL_SHA256 } from "./embeddingProfile.js";
import { closeAllPacks, listPackGuides, searchPacks } from "./packs.js";

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Un pack de juguete con la versión de formato pedida (null = sin la fila). */
function buildToyPack(file: string, name: string, formatVersion: string | null): void {
  rmSync(file, { force: true });
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE meta (key TEXT, value TEXT)");
  db.exec(
    "CREATE TABLE chunks (id INTEGER PRIMARY KEY, title TEXT, body TEXT, source TEXT, scale TEXT, vec BLOB, guide INTEGER, keys TEXT)",
  );
  db.exec("CREATE VIRTUAL TABLE chunks_fts USING fts5(title, body, keys)");
  db.exec("CREATE TABLE guides (id INTEGER PRIMARY KEY, key TEXT, lang TEXT, title TEXT, category TEXT, region TEXT, sources TEXT, verified TEXT)");
  db.exec("CREATE TABLE regions (code TEXT, names TEXT, aliases TEXT, phrases TEXT)");
  db.exec("CREATE TABLE facts (region TEXT, key TEXT, value TEXT, label TEXT, note TEXT, source_title TEXT, source_url TEXT, quote TEXT, checked TEXT)");
  const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  meta.run("format", "nido-knowledge-pack");
  if (formatVersion !== null) meta.run("formatVersion", formatVersion);
  meta.run("name", name);
  meta.run("embeddingModelSha256", MULTILINGUAL_E5_SMALL_SHA256);
  meta.run("dims", "2");
  const ins = db.prepare(
    "INSERT INTO chunks (id, title, body, source, scale, vec, guide, keys) VALUES (?, ?, ?, 'fuente', '1', ?, 0, '')",
  );
  ins.run(1, `Trozo único de ${name}`, `cuerpo inconfundible de ${name}`, new Uint8Array(8).fill(7));
  // El índice FTS se puebla a mano (la tabla no es de contenido
  // externo: sin esta fila la búsqueda léxica no ve el trozo).
  db.prepare("INSERT INTO chunks_fts (rowid, title, body, keys) VALUES (1, ?, ?, '')").run(
    `Trozo único de ${name}`,
    `cuerpo inconfundible de ${name}`,
  );
  db.prepare(
    "INSERT INTO guides (id, key, lang, title, category, region, sources, verified) VALUES (1, 'guia-del-pack', 'es', ?, 'general', '', '', '')",
  ).run(`Guía de ${name}`);
  db.close();
}

let root: string;
let corpusDir: string;

async function installPack(filename: string, formatVersion: string | null): Promise<string> {
  const file = join(corpusDir, filename);
  buildToyPack(file, filename, formatVersion);
  const bytes = readFileSync(file);
  await writeImportedPacks({
    [filename]: {
      origin: "nido",
      sha256: sha256Hex(bytes),
      sizeBytes: bytes.length,
      name: filename,
      importedAt: new Date().toISOString(),
    },
  });
  return `local-${filename.replace(/\.sqlite$/, "")}`;
}

beforeEach(() => {
  mkdirSync(join(process.cwd(), ".tmp-vitest"), { recursive: true });
  root = mkdtempSync(join(process.cwd(), ".tmp-vitest", "packver-"));
  corpusDir = join(root, "corpus");
  mkdirSync(corpusDir, { recursive: true });
  setPacksDataDir(root);
});

afterEach(async () => {
  await closeAllPacks();
  rmSync(root, { recursive: true, force: true });
});

/** La señal de «abre y sirve», válida para toda versión: la búsqueda
 * léxica encuentra el trozo inconfundible del pack. (openPackIds no
 * sirve aquí: prepareVectorIndexes no deja residentes a estos packs
 * de juguete y listPackGuides abre al momento; la búsqueda pasa por
 * openPack en cada llamada, que es la puerta bajo cura.) */
async function sirveElPack(): Promise<boolean> {
  const r = await searchPacks("inconfundible", null, 5);
  return r.lexical.length > 0;
}

describe("MIG-08 · la cota de la versión de formato de los packs", () => {
  it("V1 · sin formatVersion abre como 1; «1» abre; «2» abre y sus guías sirven", async () => {
    await installPack("legado.sqlite", null);
    expect(await sirveElPack()).toBe(true);
    await closeAllPacks();

    await installPack("vuno.sqlite", "1");
    expect(await sirveElPack()).toBe(true);
    await closeAllPacks();

    const idDos = await installPack("vdos.sqlite", "2");
    expect(await sirveElPack()).toBe(true);
    const guias = await listPackGuides(idDos);
    expect(guias).toHaveLength(1);
    expect(guias[0].key).toBe("guia-del-pack");
  });

  it("V2 · «3» no abre y su contenido no se sirve", async () => {
    const id = await installPack("vtres.sqlite", "3");
    expect(await sirveElPack()).toBe(false);
    expect(await listPackGuides(id)).toEqual([]);
  });

  it("V3 · «2.5», «abc» y «0» no abren: versión corrupta, no legado", async () => {
    for (const [filename, version] of [
      ["vfraccion.sqlite", "2.5"],
      ["vtexto.sqlite", "abc"],
      ["vcero.sqlite", "0"],
    ] as const) {
      await installPack(filename, version);
      expect(await sirveElPack()).toBe(false);
      await closeAllPacks();
    }
  });

  it("V3 · la doble apertura del «3» da el mismo veredicto y el fichero queda intacto", async () => {
    await installPack("vtres2.sqlite", "3");
    const file = join(corpusDir, "vtres2.sqlite");
    const antes = { sha: sha256Hex(readFileSync(file)), mtimeMs: statSync(file).mtimeMs };
    expect(await sirveElPack()).toBe(false);
    expect(await sirveElPack()).toBe(false);
    const despues = { sha: sha256Hex(readFileSync(file)), mtimeMs: statSync(file).mtimeMs };
    expect(despues).toEqual(antes);
  });
});
