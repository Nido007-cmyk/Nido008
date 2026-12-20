/**
 * placesRehash.test.ts — PC-02 en la puerta de lugares: el
 * fichero se re-hashea al abrir, no solo se mide.
 *
 * La puerta de lugares (openInstalledPlacesPacks) repetía
 * la forma débil de la de conocimiento: el diario se
 * contrastaba contra el catálogo y del fichero solo se
 * comprobaba el tamaño. Un SQLite del mismo peso con las
 * páginas de datos tocadas pasaba, y el resumen estructural
 * no caza el daño que cae en datos: la capa de emergencia
 * servía filas que nadie acreditó.
 *
 * La cura, la misma forma que en packTrust: la mtime
 * acreditada del asiento de instalación es la vía rápida;
 * sin ella, el fichero se re-hashea entero contra el pin
 * antes de resumirlo y abrirlo. Lugares es capa de
 * emergencia: aquí no hay puerta blanda que valga.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closePlacesPacks, openInstalledPlacesPacks } from "./places.js";
import { buildPlacesFixtureFile, fixtureCatalogEntry, writeFixtureInstallRecord } from "./placesTestFixture.js";
import { setPacksDataDir } from "../models/dataDir.js";
import type { PackCatalogEntry } from "../models/packCatalog.js";

let root = "";
let corpus = "";
let packPath = "";
let entry: PackCatalogEntry;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "nido-pc02-lugares-"));
  corpus = join(root, "corpus");
  mkdirSync(corpus, { recursive: true });
  setPacksDataDir(root);
  packPath = buildPlacesFixtureFile(corpus);
  entry = fixtureCatalogEntry(packPath);
  writeFixtureInstallRecord(root, entry);
}, 60_000);

afterAll(() => {
  setPacksDataDir(null);
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("PC-02 · la puerta de lugares re-hashea al abrir", () => {
  it("el paquete genuino abre (el asiento trae mtime nula: manda el re-hash)", () => {
    const handles = openInstalledPlacesPacks([entry]);
    expect(handles.length).toBe(1);
    closePlacesPacks(handles);
  });

  it("el mismo peso con una página de datos tocada no abre", () => {
    const bytes = readFileSync(packPath);
    const at = bytes.indexOf("Farmacia Luna");
    expect(at).toBeGreaterThanOrEqual(0);
    const mutated = Buffer.from(bytes);
    mutated.write("Farmacia Xuna", at, "utf8");
    expect(mutated.length).toBe(bytes.length);
    writeFileSync(packPath, mutated);
    try {
      expect(openInstalledPlacesPacks([entry])).toEqual([]);
    } finally {
      writeFileSync(packPath, bytes);
    }
  });

  it("con la mtime acreditada en el asiento, la vía rápida abre sin tocar el contenido", () => {
    const journalPath = join(corpus, "pack-install-records.json");
    const parsed = JSON.parse(readFileSync(journalPath, "utf8"));
    parsed[entry.id].mtimeMs = statSync(packPath).mtimeMs;
    writeFileSync(journalPath, JSON.stringify(parsed));
    const handles = openInstalledPlacesPacks([entry]);
    expect(handles.length).toBe(1);
    closePlacesPacks(handles);
  });
});
