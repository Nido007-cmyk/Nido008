/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * memoryExportCaller.test.ts — H-P6 (PREP-HUECOS §14): la
 * batería del llamante de la memoria portable, EJECUTANDO
 * el llamante (memoryExportWiring solo fija el cableado
 * por fuente).
 *
 * Nada se mockea: ni la pieza (memoryExport / .pure) ni
 * durableFs. Los ficheros van a rutas del directorio
 * temporal y se afirman con statSync/readFileSync reales,
 * y el mundo se siembra con el memoryStore real de la
 * encarnación. Arnés (B), el de memoryExport.test.ts.
 *
 * Lo que la batería fija: la exportación deja el fichero
 * en 0600 y devuelve la identidad de la pieza; la previa
 * no fusiona y coincide con el gesto; el gesto re-descifra
 * el fichero que hay AHORA, no el de la previa; el tope
 * del llamante muerde ANTES de descifrar (too-large, no
 * damaged) y el de la pieza muerde a través del llamante
 * sobre el claro; y un fichero inexistente nace como
 * excepción, no como silencio.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

type Store = typeof import("../agent/memory/memoryStore.js");
type Dbm = typeof import("./databaseManager.js");
type AppStore = typeof import("./appStore.js");
type Caller = typeof import("./memoryExportCaller.js");
type Age = typeof import("./age.js");
type Piece = typeof import("./memoryExport.js");
type Pure = typeof import("./memoryExport.pure.js");

let dir: string;
const KEY = randomBytes(32);
let store: Store;
let dbm: Dbm;
let appStore: AppStore;
let caller: Caller;
let age: Age;
let piece: Piece;
let pure: Pure;

async function encarnacion(): Promise<void> {
  vi.resetModules();
  appStore = await import("./appStore.js");
  dbm = await import("./databaseManager.js");
  appStore.setAppStoreDir(dir);
  appStore.setAppStoreDekProvider(() => Buffer.from(KEY));
  store = await import("../agent/memory/memoryStore.js");
  caller = await import("./memoryExportCaller.js");
  age = await import("./age.js");
  piece = await import("./memoryExport.js");
  pure = await import("./memoryExport.pure.js");
}

beforeEach(async () => {
  const { mkdtempSync } = await import("node:fs");
  dir = mkdtempSync(join(tmpdir(), "nido-hp6-caller-"));
  await encarnacion();
});

afterEach(async () => {
  const { rmSync } = await import("node:fs");
  await dbm.closeDatabase();
  appStore.setAppStoreDekProvider(null);
  appStore.setAppStoreDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

async function seed(): Promise<void> {
  await store.saveFact({ content: "el taller cierra los lunes", category: "general", confidence: 1, source: "user" });
  await store.saveFact({ content: "le gusta el té verde", category: "preference", confidence: 0.6, source: "user" });
  await store.saveNote({ title: "Compra", body: "arroz y frijoles" });
}

describe("memoryExportCaller (H-P6)", () => {
  it("caso 1 · exportar deja el fichero en 0600 y devuelve la identidad de la pieza", async () => {
    await seed();
    const destPath = join(dir, "respaldo.age");
    const out = await caller.exportPortableMemory({ destPath });
    expect(existsSync(destPath)).toBe(true);
    // El 0600 es un hecho POSIX: en Windows el stat no
    // expone los bits (lee 0o666 pase lo que pase al crear),
    // como ya asientan photoPrep y plaintextScrub en este
    // repo; la aserción muerde donde el sistema la sostiene.
    if (process.platform !== "win32") {
      expect(statSync(destPath).mode & 0o777).toBe(0o600);
    }
    expect(out.fileName).toBe("respaldo.age");
    expect(out.identity).toMatch(/^AGE-SECRET-KEY-1[0-9A-Z]+$/);
    expect(out.counts).toEqual({ facts: 2, people: 0, notes: 1, reminders: 0, preferences: 0, dailyLog: 0 });
  });

  it("caso 2 · la previa no fusiona y coincide con el gesto", async () => {
    await seed();
    const destPath = join(dir, "respaldo.age");
    const out = await caller.exportPortableMemory({ destPath });
    const preview = caller.previewPortableMemoryImport({ srcPath: destPath, keyText: out.identity });
    expect(preview.counts).toEqual(out.counts);
    expect(typeof preview.exportedAt).toBe("string");
    expect(preview.exportedAt.length).toBeGreaterThan(0);
    expect(typeof preview.appVersion).toBe("string");
    expect(preview.appVersion.length).toBeGreaterThan(0);
    expect((await store.getFacts()).length).toBe(2);
    expect((await store.listNotes()).length).toBe(1);
  });

  it("caso 3 · el gesto re-descifra el fichero que hay AHORA, no el de la previa", async () => {
    const { mkdtempSync, rmSync } = await import("node:fs");
    await seed();
    const pathA = join(dir, "a.age");
    const a = await caller.exportPortableMemory({ destPath: pathA });
    const preview = caller.previewPortableMemoryImport({ srcPath: pathA, keyText: a.identity });
    expect(preview.counts.facts).toBe(2);

    // Otro mundo entero (otra base, un hecho más), exportado
    // en su directorio; su fichero sustituye al de la previa
    // en la ruta original del primer mundo.
    const dirA = dir;
    await dbm.closeDatabase();
    dir = mkdtempSync(join(tmpdir(), "nido-hp6-caller-b-"));
    const dirB = dir;
    await encarnacion();
    await seed();
    await store.saveFact({ content: "la farmacia abre a las ocho", category: "general", confidence: 1, source: "user" });
    const pathB = join(dirB, "b.age");
    const b = await caller.exportPortableMemory({ destPath: pathB });
    writeFileSync(pathA, readFileSync(pathB));
    await dbm.closeDatabase();
    dir = dirA;
    await encarnacion();
    rmSync(dirB, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });

    // Con la clave del fichero NUEVO: si el gesto reutilizara
    // el descifrado de la previa, o no abriría, o importaría
    // los conteos viejos; lo que entra es el hecho nuevo.
    const counts = await caller.importPortableMemory({ srcPath: pathA, keyText: b.identity });
    expect(counts.facts).toBe(1);
    expect((await store.getFacts()).length).toBe(3);
  });

  it("caso 4 · el tope del llamante muerde ANTES de descifrar", async () => {
    const srcPath = join(dir, "enorme.age");
    writeFileSync(srcPath, Buffer.alloc(pure.MAX_IMPORT_BYTES + 1024 * 1024 + 1));
    // La clave no trae identidad válida a propósito: dentro de
    // la pieza, la identidad se cobra ANTES que el tamaño
    // (decryptMemoryFile busca la clave y luego mide), así
    // que un «bad-key» aquí delataría que el fichero llegó a
    // la pieza; el «too-large» solo puede nacer del stat del
    // llamante, que va primero y ni lee el fichero.
    let err: unknown;
    try {
      caller.previewPortableMemoryImport({ srcPath, keyText: "esto no es una clave" });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(piece.MemoryImportError);
    expect((err as InstanceType<typeof piece.MemoryImportError>).code).toBe("too-large");
  });

  it("caso 5 · el tope de la pieza muerde a través del llamante, sobre el claro", async () => {
    // Un fichero age válido cuyo claro pasa de
    // MAX_IMPORT_BYTES: el cifrado cabe bajo el tope del
    // llamante y el de decryptMemoryFile, y es el validador
    // de la pieza el que lo para con la misma razón.
    const keys = age.generateAgeKeyPair();
    const plain = new Uint8Array(pure.MAX_IMPORT_BYTES + 1);
    const file = age.ageEncrypt(plain, keys.recipient);
    const srcPath = join(dir, "claro-enorme.age");
    writeFileSync(srcPath, file);
    let err: unknown;
    try {
      caller.previewPortableMemoryImport({ srcPath, keyText: keys.identity });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(piece.MemoryImportError);
    expect((err as InstanceType<typeof piece.MemoryImportError>).code).toBe("too-large");
  });

  it("caso 6 · fichero inexistente: la señal nace como excepción, no como silencio", async () => {
    const srcPath = join(dir, "no-existe.age");
    expect(() => caller.previewPortableMemoryImport({ srcPath, keyText: "x" })).toThrow();
    await expect(caller.importPortableMemory({ srcPath, keyText: "x" })).rejects.toThrow();
  });
});
