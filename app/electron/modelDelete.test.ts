/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI A · UI-4 (paso 16) — el borrado de un modelo instalado
 * en el gestor: la batería de nacimiento de
 * `ModelManager.deleteInstalled`, con las dependencias
 * inyectadas en la forma de `modelManager.test.ts` y un
 * directorio temporal real para los ficheros. La
 * dependencia de borrado cableada aquí ES la función real
 * del núcleo (`deleteInstalledModel`), así que la batería
 * cobra las dos piezas a la vez: el gesto del gestor
 * (cola, residente, rechazo) y la mano que toca el disco.
 *
 * Gobierno: estudios/PREP-UI-TANDAS.md §A·UI-4
 * (nacimiento firmado: +6 casos, 4R/2V).
 */
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { DESKTOP_CATALOG, type CatalogEntry } from "./core/catalog.js";
import {
  DownloadPaused,
  deleteInstalledModel,
  type DownloadResult,
} from "./core/download.js";
import type { DiskState } from "./core/library.js";
import {
  ModelManager,
  ModelDeleteRefusal,
  type EngineLike,
  type ModelManagerDeps,
} from "./modelManager.js";

const GiB = 1024 * 1024 * 1024;
const entry = (id: string): CatalogEntry => DESKTOP_CATALOG.find((e) => e.id === id)!;
const installed = (id: string): DiskState => ({
  kind: "installed",
  bytes: entry(id).fileBytes,
  verified: true,
  source: "scan",
});

const tmp = await mkdtemp(path.join(os.tmpdir(), "nido-model-delete-"));
afterAll(async () => {
  await rm(tmp, { recursive: true, force: true });
});

const A = "qwen3-0.6b-q4km";
const B = "qwen3-1.7b-q4km";

interface Harness {
  dir: string;
  events: string[];
  censusState: Map<string, DiskState>;
  deps: Partial<ModelManagerDeps>;
}

async function harness(name: string): Promise<Harness> {
  const dir = path.join(tmp, name);
  await mkdir(dir, { recursive: true });
  const h: Harness = { dir, events: [], censusState: new Map(), deps: {} };
  h.deps = {
    loadEngine: async (e) => {
      h.events.push(`load:${e.id}`);
      const engine: EngineLike = {
        unload: async () => {
          h.events.push(`unload:${e.id}`);
        },
        countTokens: () => 0,
      };
      return engine;
    },
    download: async (): Promise<DownloadResult> => {
      throw new Error("esta batería no descarga");
    },
    discard: async (e) => {
      h.censusState.set(e.id, { kind: "absent" });
    },
    // La dependencia real del núcleo, con su asiento en el
    // registro de llamadas y el censo del doble tras ella:
    // el orden unload → borrado se cobra sobre este registro.
    deleteInstalled: async (e) => {
      h.events.push(`delete:${e.id}`);
      await deleteInstalledModel(e, dir);
      h.censusState.set(e.id, { kind: "absent" });
    },
    census: async () => new Map(h.censusState),
    snapshot: () => ({ totalRamBytes: 16 * GiB }),
    rssBytes: () => 500 * 1024 * 1024,
  };
  return h;
}

const fileOf = (dir: string, id: string) => path.join(dir, `${id}.gguf`);
const exists = async (p: string): Promise<boolean> =>
  access(p).then(
    () => true,
    () => false,
  );

describe("UI-4 · el gestor borra un modelo instalado", () => {
  it("borra el fichero y el censo pasa a ausente (R)", async () => {
    const h = await harness("caso-1");
    await writeFile(fileOf(h.dir, A), "gguf");
    h.censusState.set(A, installed(A));
    const manager = await ModelManager.open(h.dir, h.deps);
    await manager.deleteInstalled(A);
    expect(await exists(fileOf(h.dir, A))).toBe(false);
    const card = manager.cards().find((c) => c.entry.id === A);
    expect(card?.state).toBe("not-downloaded");
  });

  it("se lleva también los restos: el .part y su .part.fresh (R)", async () => {
    const h = await harness("caso-2");
    await writeFile(fileOf(h.dir, A), "gguf");
    await writeFile(`${fileOf(h.dir, A)}.part`, "parcial");
    await writeFile(`${fileOf(h.dir, A)}.part.fresh`, "parcial");
    h.censusState.set(A, installed(A));
    const manager = await ModelManager.open(h.dir, h.deps);
    await manager.deleteInstalled(A);
    expect(await exists(fileOf(h.dir, A))).toBe(false);
    expect(await exists(`${fileOf(h.dir, A)}.part`)).toBe(false);
    expect(await exists(`${fileOf(h.dir, A)}.part.fresh`)).toBe(false);
  });

  it("el residente se libera antes de tocar el fichero (R)", async () => {
    const h = await harness("caso-3");
    await writeFile(fileOf(h.dir, A), "gguf");
    h.censusState.set(A, installed(A));
    const manager = await ModelManager.open(h.dir, h.deps);
    await manager.activate(A);
    expect(manager.residentId()).toBe(A);
    await manager.deleteInstalled(A);
    expect(manager.residentId()).toBeNull();
    // El orden cobrado sobre el registro del doble: la
    // descarga del motor precede al borrado del fichero
    // (en Windows un fichero abierto por el motor no se
    // puede borrar: liberar después sería fallar ahí).
    expect(h.events.indexOf(`unload:${A}`)).toBeGreaterThan(-1);
    expect(h.events.indexOf(`delete:${A}`)).toBeGreaterThan(h.events.indexOf(`unload:${A}`));
    expect(await exists(fileOf(h.dir, A))).toBe(false);
  });

  it("con transferencia en vuelo rechaza y no toca nada (R)", async () => {
    const h = await harness("caso-4");
    // La transferencia pausada es la que deja su asiento en
    // el mapa del gestor: la descarga se asienta pausada y
    // su entrada sigue viva cuando el borrado llega.
    h.deps.download = async (e) => {
      throw new DownloadPaused(e.id);
    };
    await writeFile(`${fileOf(h.dir, A)}.part`, "parcial intacto");
    h.censusState.set(A, { kind: "partial", bytes: 15 });
    const manager = await ModelManager.open(h.dir, h.deps);
    await expect(manager.download(A)).rejects.toBeInstanceOf(DownloadPaused);
    const err = await manager.deleteInstalled(A).then(
      () => null,
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ModelDeleteRefusal);
    expect((err as ModelDeleteRefusal).reason).toBe("transfer-in-flight");
    expect(h.events).not.toContain(`delete:${A}`);
    const { readFile } = await import("node:fs/promises");
    expect(await readFile(`${fileOf(h.dir, A)}.part`, "utf8")).toBe("parcial intacto");
  });

  it("los demás ficheros no se tocan (V, guarda)", async () => {
    const h = await harness("caso-5");
    await writeFile(fileOf(h.dir, A), "gguf");
    await writeFile(fileOf(h.dir, B), "gguf");
    h.censusState.set(A, installed(A));
    h.censusState.set(B, installed(B));
    const manager = await ModelManager.open(h.dir, h.deps);
    await manager.deleteInstalled(A);
    expect(await exists(fileOf(h.dir, B))).toBe(true);
    const cardB = manager.cards().find((c) => c.entry.id === B);
    expect(cardB?.state).toBe("on-disk");
  });

  it("id desconocido: entry() lanza como hoy y no nace ningún camino (V, guarda)", async () => {
    const h = await harness("caso-6");
    const manager = await ModelManager.open(h.dir, h.deps);
    await expect(manager.deleteInstalled("modelo-que-no-existe")).rejects.toThrow();
    expect(h.events.filter((e) => e.startsWith("delete:"))).toEqual([]);
  });
});
