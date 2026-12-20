/**
 * packTrustRehash.test.ts — PC-02: la vía «current» de la
 * puerta de paquetes prueba los bytes, no solo el tamaño.
 *
 * El hueco (AUDITORIA-PC-19DIC): la huella se verificaba al
 * descargar y nunca más; un fichero que cambiaba de
 * contenido conservando el tamaño exacto (podredumbre de
 * bits, una copia restaurada a mano, otro SQLite del mismo
 * peso) pasaba la puerta y se servía. Los modelos sí se
 * re-verifican enteros en cada carga (loadPath). La partida
 * J3S-1 había asentado este riesgo en su forma (b), con la
 * acreditación estrechada; el mandato del dueño para la
 * cola de PC lo cierra sin salida blanda: la cura es el
 * re-hash al abrir.
 *
 * La forma de la cura: con el tamaño del pin, la mtime
 * acreditada del diario es la vía rápida (la prueba del
 * diario es el pin vigente y su mtime es la del fichero:
 * current sin hashear, el patrón H-7 de la vía outdated);
 * en cualquier otro caso se re-hashea contra el pin, y si
 * los bytes prueban, la mtime leída se adopta en el diario
 * para la siguiente apertura. Lo que no prueba es
 * «unusable», conserve el tamaño o no.
 */
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setPacksDataDir } from "./dataDir.js";
import { packFileState } from "./packTrust.js";
import type { CatalogModel } from "./manifest.js";

const BUENOS = Buffer.alloc(100, 7);
const MALOS = Buffer.alloc(100, 9);

let root = "";
let corpus = "";

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

const asset = (): CatalogModel & { format?: string } => ({
  id: "prueba",
  kind: "corpus",
  format: "sqlite-pack",
  label: "Prueba",
  filename: "corpus/prueba.sqlite",
  sizeBytes: BUENOS.length,
  sha256: sha256Hex(BUENOS),
  sourceUrl: "",
  license: "",
  required: false,
});

function writeCorpusFile(bytes: Buffer): string {
  const file = join(corpus, "prueba.sqlite");
  writeFileSync(file, bytes);
  return file;
}

function writeJournal(rec: { sizeBytes: number; sha256: string; mtimeMs: number | null } | null): void {
  const path = join(corpus, "pack-install-records.json");
  if (rec === null) rmSync(path, { force: true });
  else writeFileSync(path, JSON.stringify({ prueba: rec }));
}

function readJournalMtime(): number | null {
  const parsed = JSON.parse(readFileSync(join(corpus, "pack-install-records.json"), "utf8"));
  return parsed.prueba.mtimeMs;
}

beforeAll(() => {
  mkdirSync(join(process.cwd(), ".tmp-vitest"), { recursive: true });
  root = mkdtempSync(join(process.cwd(), ".tmp-vitest", "packrehash-"));
  corpus = join(root, "corpus");
  mkdirSync(corpus, { recursive: true });
  setPacksDataDir(root);
});

afterAll(() => {
  setPacksDataDir(null);
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("PC-02 · la vía current re-hashea al abrir", () => {
  it("el mismo tamaño con otros bytes es unusable, aunque el diario acredite el pin", async () => {
    writeCorpusFile(MALOS);
    writeJournal({ sizeBytes: BUENOS.length, sha256: sha256Hex(BUENOS), mtimeMs: null });
    expect(await packFileState(asset())).toBe("unusable");
  });

  it("los bytes del pin sin diario son current por el re-hash", async () => {
    writeCorpusFile(BUENOS);
    writeJournal(null);
    expect(await packFileState(asset())).toBe("current");
  });

  it("la mtime acreditada del diario es la vía rápida al current", async () => {
    const file = writeCorpusFile(BUENOS);
    writeJournal({ sizeBytes: BUENOS.length, sha256: sha256Hex(BUENOS), mtimeMs: statSync(file).mtimeMs });
    expect(await packFileState(asset())).toBe("current");
  });

  it("probado por el re-hash, la mtime leída se adopta en el diario", async () => {
    const file = writeCorpusFile(BUENOS);
    writeJournal({ sizeBytes: BUENOS.length, sha256: sha256Hex(BUENOS), mtimeMs: null });
    expect(await packFileState(asset())).toBe("current");
    const adopted = readJournalMtime();
    expect(adopted).toBe(statSync(file).mtimeMs);
    // Y con la mtime ya adoptada, una reescritura con otros
    // bytes y mtime nueva vuelve a caer al re-hash: unusable.
    writeCorpusFile(MALOS);
    const s = statSync(file);
    utimesSync(file, s.atime, new Date(s.mtimeMs + 2000));
    expect(await packFileState(asset())).toBe("unusable");
  });
});
