/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * packRegistries.atomic.test.ts — la escritura atómica de los
 * registros de paquetes (cura de la cola de PC, espejo del #473
 * del móvil y de su atomicFile.test.ts).
 *
 * Los dos registros de esta clase viven en corpus/: el registro
 * de importados (importedPacksRegistry) y el diario de
 * instalación (pack-install-records.json, cuyo cuarto escritor
 * es el asiento de mtime de packTrust). Escritos directos, un
 * corte a mitad dejaba el JSON roto y la lectura lo leía como
 * vacío: TODOS los paquetes importados dejaban de contar a la
 * vez, o todas las pruebas de instalación se perdían a la vez
 * — el fallo exacto que el móvil curó en su registro gemelo.
 *
 * La muerte se simula como en la casa: el temporal que
 * writeFileDurable va a escribir (`<destino>.tmp-<pid>`) se
 * planta como DIRECTORIO. La escritura del temporal muere
 * antes de cualquier renombrado y el fichero bueno tiene que
 * quedar byte a byte. La muerte EN el renombrado la cubre la
 * batería de la propia pieza (durableFs.test.ts: un fsync que
 * falla impide el rename), que es por donde escriben ahora
 * los dos registros.
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setPacksDataDir } from "./dataDir.js";
import {
  readImportedPacks,
  writeImportedPacks,
  type ImportedPackRecord,
} from "./importedPacksRegistry.js";
import { packFileState } from "./packTrust.js";
import type { CatalogModel } from "./manifest.js";

let root = "";
let corpus = "";

function sha256Hex(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function recordFor(bytes: Buffer, name = "Pack de prueba"): ImportedPackRecord {
  return {
    origin: "salvora",
    sha256: sha256Hex(bytes),
    sizeBytes: bytes.length,
    name,
    importedAt: "2026-11-17T00:00:00.000Z",
  };
}

const registryFile = () => join(corpus, "imported-packs.json");
const journalFile = () => join(corpus, "pack-install-records.json");
const tmpOf = (dest: string) => `${dest}.tmp-${process.pid}`;
const tmpResidue = () => readdirSync(corpus).filter((n) => n.includes(".tmp-"));

beforeAll(() => {
  mkdirSync(join(process.cwd(), ".tmp-vitest"), { recursive: true });
  root = mkdtempSync(join(process.cwd(), ".tmp-vitest", "packatomic-"));
  corpus = join(root, "corpus");
  mkdirSync(corpus, { recursive: true });
  setPacksDataDir(root);
});

afterAll(() => {
  setPacksDataDir(null);
  rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("el registro de importados se escribe atómico", () => {
  it("ida y vuelta exacta, sin temporal colgando", async () => {
    const packs = { "tienda.sqlite": recordFor(Buffer.from("bytes del paquete")) };
    await writeImportedPacks(packs);
    expect(await readImportedPacks()).toEqual(packs);
    const parsed = JSON.parse(readFileSync(registryFile(), "utf8")) as {
      version: number;
      packs: unknown;
    };
    expect(parsed.version).toBe(1);
    expect(parsed.packs).toEqual(packs);
    expect(tmpResidue()).toEqual([]);
  });

  it("muerte antes del renombrado: el registro bueno queda byte a byte y la escritura se recupera al despejar el temporal", async () => {
    const good = { "tienda.sqlite": recordFor(Buffer.from("bytes del paquete")) };
    await writeImportedPacks(good);
    const before = readFileSync(registryFile());
    // El temporal plantado como directorio: la escritura muere
    // al escribirlo, antes de cualquier renombrado.
    mkdirSync(tmpOf(registryFile()));
    await expect(
      writeImportedPacks({ "otra.sqlite": recordFor(Buffer.from("otros bytes")) }),
    ).rejects.toThrow();
    expect(readFileSync(registryFile()).equals(before)).toBe(true);
    expect(await readImportedPacks()).toEqual(good);
    // Despejado el temporal, la misma escritura pasa: el fallo
    // fue la muerte simulada, no un estado roto.
    rmSync(tmpOf(registryFile()), { recursive: true, force: true });
    const next = { "otra.sqlite": recordFor(Buffer.from("otros bytes")) };
    await writeImportedPacks(next);
    expect(await readImportedPacks()).toEqual(next);
    expect(tmpResidue()).toEqual([]);
  });
});

describe("el asiento del diario en packTrust se escribe atómico", () => {
  const asset200 = (patch: Partial<CatalogModel>): CatalogModel & { format?: string } => ({
    id: "prueba",
    kind: "corpus",
    format: "sqlite-pack",
    label: "Prueba",
    filename: "corpus/prueba.sqlite",
    sizeBytes: 200,
    sha256: "b".repeat(64),
    sourceUrl: "",
    license: "",
    required: false,
    ...patch,
  });
  // Una mtime exacta en milisegundos enteros, como en la
  // batería de la ronda 14: la igualdad de la vía rápida se
  // mide sin error de redondeo.
  const T = 1_700_000_000_000;
  const setExactMtime = (file: string, ms: number) =>
    utimesSync(file, new Date(ms), new Date(ms));
  const readJournal = () =>
    JSON.parse(readFileSync(journalFile(), "utf8")) as Record<
      string,
      { sizeBytes: number; sha256: string; mtimeMs: number | null }
    >;

  function seedOutdated(): string {
    const proven = Buffer.alloc(100, 7);
    const file = join(corpus, "prueba.sqlite");
    writeFileSync(file, proven);
    setExactMtime(file, T);
    writeFileSync(
      journalFile(),
      JSON.stringify({
        prueba: { sizeBytes: 100, sha256: sha256Hex(proven), mtimeMs: T - 100_000 },
      }),
    );
    return file;
  }

  it("el re-hash acredita, el asiento adopta la mtime y ningún temporal queda colgando", async () => {
    seedOutdated();
    expect(await packFileState(asset200({}))).toBe("outdated");
    const seated = readJournal();
    expect(seated.prueba!.mtimeMs).toBe(T);
    expect(seated.prueba!.sizeBytes).toBe(100);
    expect(tmpResidue()).toEqual([]);
  });

  it("muerte antes del renombrado: el veredicto no cambia y el diario queda byte a byte (la adopción se pierde, nada más)", async () => {
    seedOutdated();
    const before = readFileSync(journalFile());
    mkdirSync(tmpOf(journalFile()));
    expect(await packFileState(asset200({}))).toBe("outdated");
    expect(readFileSync(journalFile()).equals(before)).toBe(true);
    expect(readJournal().prueba!.mtimeMs).toBe(T - 100_000);
    expect(existsSync(tmpOf(journalFile()))).toBe(true);
    rmSync(tmpOf(journalFile()), { recursive: true, force: true });
  });
});
