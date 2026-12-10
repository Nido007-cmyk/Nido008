/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * packInstallRecords.atomic.test.ts — la escritura atómica del
 * diario de instalación ejercida por sus puertas (cura de la
 * cola de PC, espejo del #473 del móvil).
 *
 * El diario (corpus/pack-install-records.json) tiene cuatro
 * escritores: el asiento y el borrado de la puerta de
 * importación (packImporter, por writeInstallRecords), el
 * asiento y el borrado del descargador (packDownloader:
 * recordInstall y clearInstallRecord) y el asiento de mtime
 * de packTrust (su batería vive en
 * models/packRegistries.atomic.test.ts). Aquí se ejercitan
 * las dos retiradas enteras — removeImportedPack y
 * removeCatalogPack — porque son las superficies exportadas
 * que reescriben el diario y el registro a la vez, y se fija
 * por guardia de fuente que el asiento del descargador
 * (recordInstall, interno: su superficie es la descarga
 * entera) enruta por la misma escritura durable.
 *
 * La muerte se simula como en la casa: el temporal de
 * writeFileDurable (`<destino>.tmp-<pid>`) plantado como
 * DIRECTORIO. La escritura muere antes del renombrado y el
 * diario bueno queda byte a byte.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setPacksDataDir } from "../models/dataDir.js";
import { readImportedPacks, type ImportedPackRecord } from "../models/importedPacksRegistry.js";
import { removeImportedPack } from "./packImporter.js";
import { removeCatalogPack } from "./packDownloader.js";
import type { PackCatalogEntry } from "../models/packCatalog.js";

let root = "";
let corpus = "";

const registryFile = () => join(corpus, "imported-packs.json");
const journalFile = () => join(corpus, "pack-install-records.json");
const tmpOf = (dest: string) => `${dest}.tmp-${process.pid}`;
const tmpResidue = () => readdirSync(corpus).filter((n) => n.includes(".tmp-"));
const readJournal = () =>
  JSON.parse(readFileSync(journalFile(), "utf8")) as Record<string, unknown>;

function registryRecord(name: string): ImportedPackRecord {
  return {
    origin: "salvora",
    sha256: "a".repeat(64),
    sizeBytes: 4,
    name,
    importedAt: "2026-11-17T00:00:00.000Z",
  };
}

function journalSeat(filename: string): Record<string, unknown> {
  return { sizeBytes: 4, sha256: "a".repeat(64), mtimeMs: 123, filename };
}

beforeAll(() => {
  mkdirSync(join(process.cwd(), ".tmp-vitest"), { recursive: true });
  root = mkdtempSync(join(process.cwd(), ".tmp-vitest", "packjournal-"));
  corpus = join(root, "corpus");
  mkdirSync(corpus, { recursive: true });
  setPacksDataDir(root);
});

afterAll(() => {
  setPacksDataDir(null);
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("removeImportedPack reescribe diario y registro atómicos", () => {
  function seed(): void {
    writeFileSync(join(corpus, "tienda.sqlite"), Buffer.from("pack"));
    writeFileSync(
      registryFile(),
      JSON.stringify({ version: 1, packs: { "tienda.sqlite": registryRecord("Tienda") } }),
    );
    writeFileSync(
      journalFile(),
      JSON.stringify({ "local-tienda": journalSeat("corpus/tienda.sqlite") }),
    );
  }

  it("la retirada deja el fichero fuera, el diario vacío y el registro vacío, sin temporales", async () => {
    seed();
    await removeImportedPack("tienda.sqlite");
    expect(existsSync(join(corpus, "tienda.sqlite"))).toBe(false);
    expect(readJournal()).toEqual({});
    expect(await readImportedPacks()).toEqual({});
    expect(tmpResidue()).toEqual([]);
  });

  it("muerte en la escritura del diario: la retirada no se rompe, el diario queda byte a byte y el registro sí se reescribe", async () => {
    seed();
    const before = readFileSync(journalFile());
    mkdirSync(tmpOf(journalFile()));
    // La puerta traga el fallo del asiento del diario (su
    // .catch asentado): la retirada sigue y el registro,
    // cuyo temporal no está bloqueado, se reescribe.
    await removeImportedPack("tienda.sqlite");
    expect(existsSync(join(corpus, "tienda.sqlite"))).toBe(false);
    expect(readFileSync(journalFile()).equals(before)).toBe(true);
    expect(await readImportedPacks()).toEqual({});
    rmSync(tmpOf(journalFile()), { recursive: true, force: true });
  });
});

describe("removeCatalogPack reescribe diario y registro atómicos", () => {
  const entry: PackCatalogEntry = {
    id: "prueba-cat",
    kind: "corpus",
    format: "sqlite-pack",
    label: "Catálogo",
    filename: "corpus/catalogo.sqlite",
    sizeBytes: 4,
    sha256: "a".repeat(64),
    sourceUrl: "",
    license: "",
    description: "",
    required: false,
  };

  function seed(): void {
    writeFileSync(join(corpus, "catalogo.sqlite"), Buffer.from("pack"));
    writeFileSync(
      registryFile(),
      JSON.stringify({ version: 1, packs: { "catalogo.sqlite": registryRecord("Catálogo") } }),
    );
    writeFileSync(
      journalFile(),
      JSON.stringify({
        "prueba-cat": journalSeat("corpus/catalogo.sqlite"),
        otro: journalSeat("corpus/otro.sqlite"),
      }),
    );
  }

  it("la retirada borra solo su asiento del diario y su asiento del registro, sin temporales", async () => {
    seed();
    await removeCatalogPack(entry);
    expect(existsSync(join(corpus, "catalogo.sqlite"))).toBe(false);
    expect(readJournal()).toEqual({ otro: journalSeat("corpus/otro.sqlite") });
    expect(await readImportedPacks()).toEqual({});
    expect(tmpResidue()).toEqual([]);
  });

  it("muerte en la escritura del diario: la retirada rechaza y el diario queda byte a byte", async () => {
    seed();
    const before = readFileSync(journalFile());
    mkdirSync(tmpOf(journalFile()));
    // El borrado del asiento del descargador no traga el
    // fallo (a diferencia de la puerta de importación): la
    // operación entera rechaza, que es el contrato de
    // writeFileDurable, y el diario no se corrompe.
    await expect(removeCatalogPack(entry)).rejects.toThrow();
    expect(readFileSync(journalFile()).equals(before)).toBe(true);
    rmSync(tmpOf(journalFile()), { recursive: true, force: true });
  });
});

describe("guardia de fuente: el asiento del descargador enruta por la escritura durable", () => {
  it("recordInstall y clearInstallRecord escriben el diario con writeFileDurable, nunca directo", () => {
    const source = readFileSync(join(process.cwd(), "src", "services", "packDownloader.ts"), "utf8");
    const durableWrites = source.match(/writeFileDurable\(recordsPath, JSON\.stringify\(records, null, 2\)\)/g) ?? [];
    // Dos asientos: recordInstall y clearInstallRecord.
    expect(durableWrites.length).toBe(2);
    expect(source.includes("writeFile(recordsPath")).toBe(false);
    expect(source.includes("writeFileSync(recordsPath")).toBe(false);
  });
});
