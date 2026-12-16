/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * La batería del gestor de proceso (E4, paso 5): las pruebas
 * 14 a 17 de la hoja de la etapa (estudios/MODELOS-ETAPA.md
 * §5), con la 14 extendida por D-6, y la válvula M-02 con su
 * disparador firmado. Sin red, sin disco real y sin motor
 * nativo: las dependencias del gestor se inyectan.
 */

import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { DESKTOP_CATALOG, type CatalogEntry } from "./core/catalog.js";
import { DownloadPaused, type DownloadResult } from "./core/download.js";
import type { DiskState } from "./core/library.js";
import { LoadRefusal } from "./core/loadPath.js";
import {
  estimateWorkingSet,
  kvBytesPerElement,
  planDesktopContext,
  type MachineSnapshot,
} from "./core/ram.js";
import {
  ModelManager,
  RECYCLE_RESIDUE_BYTES,
  type EngineLike,
  type LoadMeasurement,
  type ModelManagerDeps,
} from "./modelManager.js";

const GiB = 1024 * 1024 * 1024;
const MiB = 1024 * 1024;
const entry = (id: string): CatalogEntry => DESKTOP_CATALOG.find((e) => e.id === id)!;
const installed = (id: string): DiskState => ({
  kind: "installed",
  bytes: entry(id).fileBytes,
  verified: true,
  source: "scan",
});

const tmp = await mkdtemp(path.join(os.tmpdir(), "nido-manager-"));
afterAll(async () => {
  await rm(tmp, { recursive: true, force: true });
});

interface Harness {
  events: string[];
  censusState: Map<string, DiskState>;
  rssNow: number;
  downloadCalls: number;
  loadAttempts: { id: string; contextSize: number }[];
  deps: Partial<ModelManagerDeps>;
}

function harness(): Harness {
  const h: Harness = {
    events: [],
    censusState: new Map(),
    rssNow: 500 * MiB,
    downloadCalls: 0,
    loadAttempts: [],
    deps: {},
  };
  h.deps = {
    loadEngine: async (e, contextSize) => {
      h.loadAttempts.push({ id: e.id, contextSize });
      h.events.push(`load:${e.id}@${contextSize}`);
      const engine: EngineLike = {
        unload: async () => {
          h.events.push(`unload:${e.id}`);
        },
        countTokens: () => 0,
      };
      return engine;
    },
    download: async (e): Promise<DownloadResult> => {
      h.downloadCalls += 1;
      h.censusState.set(e.id, installed(e.id));
      return {
        file: `/models/${e.id}.gguf`,
        bytes: e.fileBytes,
        resumedFrom: 0,
        repairedCorruptFinal: false,
      };
    },
    discard: async (e) => {
      h.censusState.set(e.id, { kind: "absent" });
    },
    census: async () => new Map(h.censusState),
    snapshot: () => ({ totalRamBytes: 16 * GiB }),
    rssBytes: () => h.rssNow,
  };
  return h;
}

const A = "qwen3-0.6b-q4km";
const B = "qwen3-1.7b-q4km";

describe("paso 5 · el gestor de proceso", () => {
  it("prueba 14 · la cola es serial: la segunda activación carga tras descargar al residente anterior", async () => {
    const h = harness();
    h.censusState.set(A, installed(A));
    h.censusState.set(B, installed(B));
    const manager = await ModelManager.open(tmp, h.deps);
    const first = manager.activate(A);
    const second = manager.activate(B);
    await Promise.all([first, second]);
    const loads = h.events.filter((e) => e.startsWith("load:"));
    expect(loads).toHaveLength(2);
    expect(h.events.indexOf(`unload:${A}`)).toBeGreaterThan(h.events.indexOf(loads[0]));
    expect(h.events.indexOf(loads[1])).toBeGreaterThan(h.events.indexOf(`unload:${A}`));
    expect(manager.residentId()).toBe(B);
  });

  it("prueba 14 extendida (D-6) · el mismo id encolado dos veces es una sola transferencia", async () => {
    const h = harness();
    const manager = await ModelManager.open(tmp, h.deps);
    const [r1, r2] = await Promise.all([manager.download(A), manager.download(A)]);
    expect(h.downloadCalls).toBe(1);
    expect(r1).toBe(r2);
  });

  it("prueba 15 · los disparadores de refresco: tras descargar, tras descartar y tras un borrado externo", async () => {
    const h = harness();
    const manager = await ModelManager.open(tmp, h.deps);
    const cardOf = (id: string) => manager.cards().find((c) => c.entry.id === id)!;
    expect(cardOf(A).state).toBe("not-downloaded");
    await manager.download(A);
    expect(cardOf(A).state).toBe("on-disk");
    await manager.discard(A);
    expect(cardOf(A).state).toBe("not-downloaded");
    // Borrado externo: el hecho cambia fuera y el refresco lo cobra.
    await manager.download(A);
    expect(cardOf(A).state).toBe("on-disk");
    h.censusState.set(A, { kind: "absent" });
    await manager.refresh();
    expect(cardOf(A).state).toBe("not-downloaded");
  });

  it("prueba 16 · la carga que falla reintenta una vez en el peldaño inferior; el doble fallo deja error con causa", async () => {
    const h = harness();
    h.censusState.set(B, installed(B));
    let failuresLeft = 1;
    h.deps.loadEngine = async (e, contextSize) => {
      h.loadAttempts.push({ id: e.id, contextSize });
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        throw new Error("context creation failed");
      }
      return { unload: async () => undefined, countTokens: () => 0 };
    };
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(B);
    expect(h.loadAttempts).toHaveLength(2);
    expect(h.loadAttempts[1].contextSize).toBeLessThan(h.loadAttempts[0].contextSize);
    expect(manager.residentId()).toBe(B);
    expect(manager.errorFor(B)).toBeNull();

    const h2 = harness();
    h2.censusState.set(B, installed(B));
    h2.deps.loadEngine = async (e, contextSize) => {
      h2.loadAttempts.push({ id: e.id, contextSize });
      throw new Error("siempre falla");
    };
    const manager2 = await ModelManager.open(tmp, h2.deps);
    await expect(manager2.activate(B)).rejects.toThrow();
    expect(h2.loadAttempts).toHaveLength(2);
    expect(manager2.errorFor(B)?.kind).toBe("engine");
    expect(manager2.residentId()).toBeNull();
  });

  it("VEL-3B · el gestor pasa el tipo de KV del plan y el reintento de peldaño lo re-deriva, nunca lo hereda", async () => {
    // Mitad 1: en la máquina estrecha el 8B solo cabe en el
    // suelo con la KV a q8, y la carga recibe ese tipo.
    const h = harness();
    const eightB = "qwen3-8b-q4km";
    h.censusState.set(eightB, installed(eightB));
    h.deps.snapshot = () => ({ totalRamBytes: Math.floor(7.5 * GiB) });
    const kvSeen: Array<{ contextSize: number; kv: unknown }> = [];
    h.deps.loadEngine = async (e, contextSize, kv) => {
      kvSeen.push({ contextSize, kv });
      return { unload: async () => undefined, countTokens: () => 0 };
    };
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(eightB);
    expect(kvSeen).toEqual([{ contextSize: 2048, kv: "Q8_0" }]);
    expect(manager.residentId()).toBe(eightB);

    // Mitad 2: un plan verde que falla reintenta en el
    // peldaño inferior con el tipo re-derivado para ese
    // tamaño contra la misma foto (F16, de la cuenta nueva,
    // no copiado del plan caído).
    const h2 = harness();
    h2.censusState.set(B, installed(B));
    const kvSeen2: Array<{ contextSize: number; kv: unknown }> = [];
    let failuresLeft = 1;
    h2.deps.loadEngine = async (e, contextSize, kv) => {
      kvSeen2.push({ contextSize, kv });
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        throw new Error("context creation failed");
      }
      return { unload: async () => undefined, countTokens: () => 0 };
    };
    const manager2 = await ModelManager.open(tmp, h2.deps);
    await manager2.activate(B);
    expect(kvSeen2).toEqual([
      { contextSize: 32768, kv: "F16" },
      { contextSize: 16384, kv: "F16" },
    ]);
    expect(manager2.residentId()).toBe(B);
  });

  it("prueba 16 (huella) · un modelo que no cabe en ningún peldaño da error de huella sin intentar la carga", async () => {
    const h = harness();
    const big = "qwen3-32b-q4km";
    h.censusState.set(big, installed(big));
    h.deps.snapshot = () => ({ totalRamBytes: 8 * GiB });
    const manager = await ModelManager.open(tmp, h.deps);
    await expect(manager.activate(big)).rejects.toThrow();
    expect(manager.errorFor(big)?.kind).toBe("footprint");
    expect(h.loadAttempts).toHaveLength(0);
  });

  it("prueba 17 · el mapa de errores: red e integridad son causas distintas y no se mezclan", async () => {
    const h = harness();
    h.deps.download = async () => {
      throw new TypeError("fetch failed");
    };
    const manager = await ModelManager.open(tmp, h.deps);
    await expect(manager.download(A)).rejects.toBeInstanceOf(TypeError);
    expect(manager.errorFor(A)?.kind).toBe("network");

    const h2 = harness();
    h2.deps.download = async () => {
      throw new LoadRefusal("refused: sha256 mismatch. Nothing was loaded.");
    };
    const manager2 = await ModelManager.open(tmp, h2.deps);
    await expect(manager2.download(A)).rejects.toBeInstanceOf(LoadRefusal);
    expect(manager2.errorFor(A)?.kind).toBe("integrity");
  });

  it("prueba 18 · la pausa deja la transferencia pausada con los bytes contados hasta el corte, sin error", async () => {
    const h = harness();
    h.deps.download = async (e, opts) => {
      opts.onProgress?.(123_456, e.fileBytes);
      await new Promise<void>((resolve) => {
        if (opts.signal?.aborted) return resolve();
        opts.signal?.addEventListener("abort", () => resolve(), { once: true });
      });
      throw new DownloadPaused(e.id);
    };
    const manager = await ModelManager.open(tmp, h.deps);
    const pending = manager.download(A);
    // La pausa llega con la transferencia ya viva y con progreso.
    await new Promise((r) => setTimeout(r, 10));
    manager.pauseDownload(A);
    await expect(pending).rejects.toBeInstanceOf(DownloadPaused);
    const card = manager.cards().find((c) => c.entry.id === A);
    expect(card?.state).toBe("paused");
    expect(card?.transfer?.downloadedBytes).toBe(123_456);
    expect(card?.transfer?.paused).toBe(true);
    expect(manager.errorFor(A)).toBeNull();
  });

  it("la válvula M-02 · con 4 cambios y el residuo sobre el disparador, la siguiente activación recicla", async () => {
    const h = harness();
    const ids = [A, B, "qwen2.5-1.5b-instruct-q4km", "qwen3-4b-instruct-2507-q4km", "qwen2.5-7b-instruct-q4km"];
    for (const id of ids) h.censusState.set(id, installed(id));
    const manager = await ModelManager.open(tmp, h.deps);
    for (const id of ids.slice(0, 4)) await manager.activate(id);
    expect(manager.recycleInfo().switches).toBe(4);
    expect(manager.recycleInfo().recycledCount).toBe(0);
    // Sin residuo sobre el disparador, la quinta activación no recicla.
    h.rssNow += RECYCLE_RESIDUE_BYTES + 64 * MiB;
    await manager.activate(ids[4]);
    expect(manager.recycleInfo().recycledCount).toBe(1);
    expect(manager.recycleInfo().switches).toBe(1);
    expect(manager.residentId()).toBe(ids[4]);
  });

  it("M-02-P · al reciclar, la dependencia onRecycle recibe la lectura anterior a la re-medición de la base", async () => {
    const h = harness();
    const calls: { coldBaseRssBytes: number; residueBytes: number; switches: number; recycledCount: number }[] = [];
    h.deps = { ...h.deps, onRecycle: (info) => { calls.push(info); } };
    const ids = [A, B, "qwen2.5-1.5b-instruct-q4km", "qwen3-4b-instruct-2507-q4km", "qwen2.5-7b-instruct-q4km"];
    for (const id of ids) h.censusState.set(id, installed(id));
    const manager = await ModelManager.open(tmp, h.deps);
    // 4 cambios sin residuo sobre el disparador: ninguna llamada.
    for (const id of ids.slice(0, 4)) await manager.activate(id);
    expect(calls).toHaveLength(0);
    // Al sumar el residuo y activar, la válvula dispara y la
    // lectura asentada es la de ANTES de re-medir la base, con el
    // contador ya sumado.
    h.rssNow += RECYCLE_RESIDUE_BYTES + 64 * MiB;
    await manager.activate(ids[4]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual({
      coldBaseRssBytes: 500 * MiB,
      residueBytes: RECYCLE_RESIDUE_BYTES + 64 * MiB,
      switches: 4,
      recycledCount: 1,
    });
  });

  it("M-02-P · sin la dependencia cableada, el recorrido de la válvula es el de hoy y no rompe nada", async () => {
    const h = harness();
    const ids = [A, B, "qwen2.5-1.5b-instruct-q4km", "qwen3-4b-instruct-2507-q4km", "qwen2.5-7b-instruct-q4km"];
    for (const id of ids) h.censusState.set(id, installed(id));
    const manager = await ModelManager.open(tmp, h.deps);
    for (const id of ids.slice(0, 4)) await manager.activate(id);
    h.rssNow += RECYCLE_RESIDUE_BYTES + 64 * MiB;
    await manager.activate(ids[4]);
    expect(manager.recycleInfo().recycledCount).toBe(1);
    expect(manager.residentId()).toBe(ids[4]);
  });

  it("M-02-P · una segunda acumulación que vuelve a cumplir las dos condiciones asienta una segunda lectura", async () => {
    const h = harness();
    const calls: { coldBaseRssBytes: number; residueBytes: number; switches: number; recycledCount: number }[] = [];
    h.deps = { ...h.deps, onRecycle: (info) => { calls.push(info); } };
    h.censusState.set(A, installed(A));
    h.censusState.set(B, installed(B));
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(A);
    await manager.activate(B);
    await manager.activate(A);
    await manager.activate(B);
    h.rssNow += RECYCLE_RESIDUE_BYTES + 64 * MiB;
    await manager.activate(A);
    expect(calls).toHaveLength(1);
    expect(calls[0].recycledCount).toBe(1);
    // La base ya se re-midio: la segunda acumulacion se mide
    // contra ella y produce su propia lectura.
    await manager.activate(B);
    await manager.activate(A);
    await manager.activate(B);
    h.rssNow += RECYCLE_RESIDUE_BYTES + 64 * MiB;
    await manager.activate(A);
    expect(calls).toHaveLength(2);
    expect(calls[1].recycledCount).toBe(2);
    expect(calls[1].residueBytes).toBe(RECYCLE_RESIDUE_BYTES + 64 * MiB);
  });

  it("§6 (guarda) · deactivate descarga por el gestor: el libro queda sin residente y la siguiente activación se juzga sin crédito", async () => {
    const h = harness();
    // El asiento de la observación del crédito, fijado en la
    // apertura de la cura (§0.5.4 de su orden): la foto de serie
    // del arnés no trae libre, y sin libre el liberable nunca
    // entra en el presupuesto (availableBudgetBytes solo lo suma
    // con la foto completa), así que el crédito no movería
    // ningún plan. Con la foto ajustada (libre definido, y el
    // presupuesto por el total, ≈12,55 GiB, sin recortar), el
    // crédito se cobra por las dos sedes: el plan de la tarjeta
    // y el contexto de la activación.
    const FREE = 4 * GiB;
    h.deps.snapshot = () => ({ totalRamBytes: 16 * GiB, freeRamBytes: FREE });
    h.censusState.set(A, installed(A));
    h.censusState.set(B, installed(B));
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(A);
    expect(manager.residentId()).toBe(A);
    const ctxA = h.loadAttempts.find((a) => a.id === A)!.contextSize;
    const footprintA = estimateWorkingSet(entry(A), ctxA).totalBytes;
    const cardB = () => manager.cards().find((c) => c.entry.id === B)!;
    // Con A residente, el plan de la tarjeta de B se juzga con
    // la huella de A como liberable: el crédito, cobrado al byte.
    expect(cardB().plan?.budgetBytes).toBe(FREE + footprintA);
    await manager.deactivate();
    // La descarga por el gestor: el evento de descarga tras el
    // de carga, el libro sin residente y ninguna tarjeta activa.
    expect(manager.residentId()).toBeNull();
    expect(h.events.indexOf(`unload:${A}`)).toBeGreaterThan(h.events.indexOf(`load:${A}@${ctxA}`));
    expect(manager.cards().some((c) => c.state === "active")).toBe(false);
    // Sin residente, el libro queda sin crédito: el plan de la
    // tarjeta cae al libre a secas.
    expect(cardB().plan?.budgetBytes).toBe(FREE);
    // Y la activación siguiente se juzga con esa misma foto sin
    // crédito: su contexto es el del plan sin liberable,
    // calculado por la función pura sobre la misma foto.
    await manager.activate(B);
    const sinCredito = planDesktopContext(entry(B), {
      totalRamBytes: 16 * GiB,
      freeRamBytes: FREE,
    });
    expect(sinCredito).not.toBeNull();
    expect(h.loadAttempts.find((a) => a.id === B)?.contextSize).toBe(sinCredito!.contextSize);
  });

  it("§6 · la compuerta de arranque: la descarga encolada tras la pausa se asienta pausada sin transferir, y una petición nueva la desarma", async () => {
    const h = harness();
    h.censusState.set(A, installed(A));
    // La activación que ocupa la cola se retiene con una
    // promesa manual del arnés: la descarga de B queda encolada
    // detrás, sin arrancar (sin controlador que pausar), cuando
    // la pausa del bloqueo llega.
    let releaseLoad!: () => void;
    const held = new Promise<void>((resolve) => {
      releaseLoad = resolve;
    });
    h.deps.loadEngine = async (e, contextSize) => {
      h.loadAttempts.push({ id: e.id, contextSize });
      h.events.push(`load:${e.id}@${contextSize}`);
      await held;
      return {
        unload: async () => {
          h.events.push(`unload:${e.id}`);
        },
        countTokens: () => 0,
      };
    };
    const manager = await ModelManager.open(tmp, h.deps);
    const activation = manager.activate(A);
    const download = manager.download(B);
    // La pausa, con la descarga aún encolada tras la activación.
    manager.pauseAllDownloads();
    releaseLoad();
    await activation;
    const settled = await download.then(
      () => null,
      (err: unknown) => err,
    );
    // Sin transferir: la transferencia ni se invocó, la promesa
    // se asienta con DownloadPaused y la tarjeta lee la pausa
    // con 0 bytes, la forma de una pausa real a los 0 bytes.
    expect(h.downloadCalls).toBe(0);
    expect(settled).toBeInstanceOf(DownloadPaused);
    const paused = manager.cards().find((c) => c.entry.id === B);
    expect(paused?.state).toBe("paused");
    expect(paused?.transfer?.downloadedBytes).toBe(0);
    expect(paused?.transfer?.paused).toBe(true);
    // Una petición nueva desarma la compuerta y la descarga corre.
    await manager.download(B);
    expect(h.downloadCalls).toBe(1);
    expect(manager.cards().find((c) => c.entry.id === B)?.state).toBe("on-disk");
  });
});

describe("A-U4 · la clase embeddings por el gestor y la guarda de atasco", () => {
  const E5 = "multilingual-e5-small-q8";

  it("caso 5 · la descarga de la entrada e5 por el gestor: entra al censo como instalada con su huella, sin pasar por el motor de generación", async () => {
    const h = harness();
    const manager = await ModelManager.open(tmp, h.deps);
    const cardOf = (id: string) => manager.cards().find((c) => c.entry.id === id)!;
    expect(cardOf(E5).state).toBe("not-downloaded");
    await manager.download(E5);
    // La vía genérica descarga la clase que la cura usa: la
    // tarjeta la lee instalada (el censo del doble asienta la
    // huella, como el censo real verifica tras descargar) y
    // ninguna carga de motor medió en ello.
    expect(h.downloadCalls).toBe(1);
    expect(cardOf(E5).state).toBe("on-disk");
    expect(h.loadAttempts).toHaveLength(0);
    expect(manager.errorFor(E5)).toBeNull();
  });

  it("caso 6 · su descarte: la entrada vuelve a no instalada y el fichero sale del directorio", async () => {
    const h = harness();
    const manager = await ModelManager.open(tmp, h.deps);
    const cardOf = (id: string) => manager.cards().find((c) => c.entry.id === id)!;
    await manager.download(E5);
    expect(cardOf(E5).state).toBe("on-disk");
    await manager.discard(E5);
    expect(cardOf(E5).state).toBe("not-downloaded");
    expect(h.censusState.get(E5)?.kind).toBe("absent");
  });

  it("guarda de atasco · una transferencia que deja de dar bytes se asienta pausada con su parcial contado, sin error", async () => {
    const h = harness();
    // El plazo va por la costura de prueba de la guarda (la
    // forma del móvil: producción usa 60_000 ms).
    h.deps = { ...h.deps, inactivityTimeoutMs: 60 };
    // La transferencia da un progreso y luego calla para
    // siempre: solo el aborto la asienta, lanzando
    // DownloadPaused como hace la descarga real al pausar.
    h.deps.download = async (e, opts) => {
      h.downloadCalls += 1;
      opts.onProgress?.(50_000, e.fileBytes);
      await new Promise<void>((resolve) => {
        if (opts.signal?.aborted) return resolve();
        opts.signal?.addEventListener("abort", () => resolve(), { once: true });
      });
      throw new DownloadPaused(e.id);
    };
    const manager = await ModelManager.open(tmp, h.deps);
    // Sin la guarda, esta promesa no se asienta nunca: la
    // fila quedaría en «descargando» para siempre (el
    // hueco nº 2 de rivales, la foto de Ollama v0.32.3
    // antes de su arreglo). El rojo de nacimiento es el
    // timeout de este caso.
    await expect(manager.download(A)).rejects.toBeInstanceOf(DownloadPaused);
    const card = manager.cards().find((c) => c.entry.id === A);
    expect(card?.state).toBe("paused");
    expect(card?.transfer?.downloadedBytes).toBe(50_000);
    expect(card?.transfer?.paused).toBe(true);
    // Pausada, no fallida: el parcial se conserva y
    // continuar reanuda donde iba (canResume del móvil).
    expect(manager.errorFor(A)).toBeNull();
  }, 10_000);

  it("guarda de atasco · la transferencia que progresa no se corta: cada progreso rearma el vigilante", async () => {
    const h = harness();
    h.deps = { ...h.deps, inactivityTimeoutMs: 150 };
    // Progreso sostenido: un pulso cada 30 ms, diez pulsos
    // (300 ms en total, el doble del plazo): si el
    // vigilante no se rearmara por progreso, cortaría a
    // los 150 ms una descarga sana.
    h.deps.download = async (e, opts) => {
      h.downloadCalls += 1;
      let sent = 0;
      for (let i = 0; i < 10; i++) {
        await new Promise((r) => setTimeout(r, 30));
        sent += 10_000;
        opts.onProgress?.(sent, e.fileBytes);
      }
      h.censusState.set(e.id, installed(e.id));
      return {
        file: `/models/${e.id}.gguf`,
        bytes: e.fileBytes,
        resumedFrom: 0,
        repairedCorruptFinal: false,
      };
    };
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.download(A);
    expect(h.downloadCalls).toBe(1);
    expect(manager.cards().find((c) => c.entry.id === A)?.state).toBe("on-disk");
    expect(manager.errorFor(A)).toBeNull();
  }, 10_000);
});

describe("G-1 · el muestreo de la carga en activate()", () => {
  it("una activación con éxito registra la medición: el delta RSS de la carga y el contexto real que el motor confirma", async () => {
    const h = harness();
    const recorded: LoadMeasurement[] = [];
    h.deps.recordLoadMeasurement = (m) => {
      recorded.push(m);
    };
    h.deps.loadEngine = async (e, contextSize) => {
      h.loadAttempts.push({ id: e.id, contextSize });
      h.rssNow += 400 * MiB;
      // El motor confirma un contexto que no es ningún
      // peldaño del plan: si la medición trajera el pedido,
      // el caso lo caza al número.
      return { unload: async () => {}, countTokens: () => 0, contextSize: 3333 };
    };
    h.censusState.set(A, installed(A));
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(A);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]!.modelId).toBe(A);
    expect(recorded[0]!.memoryBytes).toBe(400 * MiB);
    expect(recorded[0]!.contextSize).toBe(3333);
    expect(recorded[0]!.gpuLayers).toBeNull();
    expect(recorded[0]!.flashAttention).toBeNull();
    expect(recorded[0]!.ts).toBeGreaterThan(0);
    expect(manager.measurementFor(A)).toEqual(recorded[0]);
  });

  it("el reintento de peldaño registra el contexto rebajado que cargó, no el pedido primero", async () => {
    const h = harness();
    const recorded: LoadMeasurement[] = [];
    h.deps.recordLoadMeasurement = (m) => {
      recorded.push(m);
    };
    h.deps.loadEngine = async (e, contextSize) => {
      h.loadAttempts.push({ id: e.id, contextSize });
      if (h.loadAttempts.length === 1) throw new Error("no cupo en el primer intento");
      h.rssNow += 300 * MiB;
      return { unload: async () => {}, countTokens: () => 0, contextSize: 2222 };
    };
    h.censusState.set(A, installed(A));
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(A);
    expect(h.loadAttempts).toHaveLength(2);
    expect(h.loadAttempts[1]!.contextSize).toBeLessThan(h.loadAttempts[0]!.contextSize);
    expect(recorded).toHaveLength(1);
    expect(recorded[0]!.contextSize).toBe(2222);
    expect(recorded[0]!.memoryBytes).toBe(300 * MiB);
  });

  it("paridad 0.1.121 p13: lo probado es el MAYOR contexto cargado, aunque la última carga bajara", async () => {
    const h = harness();
    const contextos = [8192, 4096];
    h.deps.loadEngine = async (e, contextSize) => {
      h.loadAttempts.push({ id: e.id, contextSize });
      h.rssNow += 300 * MiB;
      return { unload: async () => {}, countTokens: () => 0, contextSize: contextos[h.loadAttempts.length - 1]! };
    };
    h.censusState.set(A, installed(A));
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(A);
    await manager.deactivate();
    await manager.activate(A);
    expect(manager.measurementFor(A)?.contextSize).toBe(4096);
    expect(manager.provenContextFor(A)).toBe(8192);
    expect(manager.provenContextFor("sin-cargar")).toBeNull();
  });

  it("una carga que falla en los dos intentos no registra nada", async () => {
    const h = harness();
    const recorded: LoadMeasurement[] = [];
    h.deps.recordLoadMeasurement = (m) => {
      recorded.push(m);
    };
    h.deps.loadEngine = async (e, contextSize) => {
      h.loadAttempts.push({ id: e.id, contextSize });
      throw new Error("motor roto");
    };
    h.censusState.set(A, installed(A));
    const manager = await ModelManager.open(tmp, h.deps);
    await expect(manager.activate(A)).rejects.toThrow();
    expect(recorded).toHaveLength(0);
    expect(manager.measurementFor(A)).toBeNull();
  });

  it("un delta cero o negativo no se registra: el ruido de recolección no se enseña como medida", async () => {
    const h = harness();
    const recorded: LoadMeasurement[] = [];
    h.deps.recordLoadMeasurement = (m) => {
      recorded.push(m);
    };
    h.deps.loadEngine = async (e, contextSize) => {
      h.loadAttempts.push({ id: e.id, contextSize });
      h.rssNow -= 50 * MiB;
      return { unload: async () => {}, countTokens: () => 0, contextSize: 4096 };
    };
    h.censusState.set(A, installed(A));
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(A);
    expect(manager.residentId()).toBe(A);
    expect(recorded).toHaveLength(0);
    expect(manager.measurementFor(A)).toBeNull();
  });
});

describe("ronda 9 · la costura del CrashGuard en el plan de activación", () => {
  // La foto construida: 16 GiB con 5 GiB libres → presupuesto
  // 5.368.709.120 y techo 16.384. Sin factor el plan es verde
  // a 16.384 (su conjunto de trabajo, 3.124.397.248); con el
  // factor 0,5 el presupuesto juzgado es 2.684.354.560 y el
  // plan baja a 8.192.
  const PHOTO = { totalRamBytes: 16 * GiB, freeRamBytes: 5 * GiB };

  it("con crashSafety devolviendo 0,5, activateNow pide a loadEngine el contexto del plan reducido por el factor", async () => {
    const h = harness();
    h.deps.snapshot = () => ({ ...PHOTO });
    h.deps.crashSafety = () => 0.5;
    h.censusState.set(A, installed(A));
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(A);
    expect(h.loadAttempts).toEqual([{ id: A, contextSize: 8192 }]);
    expect(manager.residentId()).toBe(A);
  });

  it("guarda: sin la costura, el plan pedido es el de hoy", async () => {
    const h = harness();
    h.deps.snapshot = () => ({ ...PHOTO });
    h.censusState.set(A, installed(A));
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(A);
    expect(h.loadAttempts).toEqual([{ id: A, contextSize: 16384 }]);
    expect(manager.residentId()).toBe(A);
  });
});

describe("tanda del rojo · paso 6 · H-4: el plan se juzga antes de liberar (Enmienda R9)", () => {
  const C = "qwen3-4b-instruct-2507-q4km";
  // La huella del residente saliente, con la cuenta del
  // propio gestor: el conjunto de trabajo del plan con
  // el que cargó, con su tipo de KV.
  const footprintOf = (id: string, snapshot: MachineSnapshot): number => {
    const plan = planDesktopContext(entry(id), snapshot)!;
    return estimateWorkingSet(
      entry(id),
      plan.contextSize,
      kvBytesPerElement(plan.kvCacheType),
    ).totalBytes;
  };

  it("1 · plan rojo con residente vivo: la carga no se llama, la descarga del saliente no se llama, el residente sigue en pie y el error es el de huella", async () => {
    const h = harness();
    let photo: MachineSnapshot = { totalRamBytes: 16 * GiB };
    h.deps.snapshot = () => photo;
    h.censusState.set(A, installed(A));
    h.censusState.set(B, installed(B));
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(A);
    expect(manager.residentId()).toBe(A);
    h.events.length = 0;
    h.loadAttempts.length = 0;
    // La foto imposible: ni con el crédito del saliente
    // cabe el entrante (medido por sonda: rojo).
    photo = { totalRamBytes: 3 * GiB, freeRamBytes: 256 * MiB };
    await expect(manager.activate(B)).rejects.toThrow("no cabe en la memoria de esta máquina");
    expect(h.loadAttempts).toEqual([]);
    expect(h.events.filter((e) => e === `unload:${A}`)).toEqual([]);
    expect(manager.residentId()).toBe(A);
  });

  it("2 · sin doble conteo: si el libre sube exactamente la huella del saliente tras su descarga, el contexto pedido es el del plan con el crédito contado una sola vez", async () => {
    const h = harness();
    const clean: MachineSnapshot = { totalRamBytes: 16 * GiB };
    const footA = footprintOf(A, clean);
    let photo: MachineSnapshot = clean;
    h.deps.snapshot = () => photo;
    h.censusState.set(A, installed(A));
    h.censusState.set(B, installed(B));
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(A);
    h.loadAttempts.length = 0;
    // El doble del sistema: al descargarse el saliente,
    // su huella vuelve al libre. Juzgar DESPUÉS de
    // descargar la contaría dos veces (el libre ya la
    // trae y el crédito la suma otra vez).
    photo = {
      totalRamBytes: 16 * GiB,
      get freeRamBytes() {
        return 1 * GiB + (h.events.includes(`unload:${A}`) ? footA : 0);
      },
    } as MachineSnapshot;
    await manager.activate(B);
    const once = planDesktopContext(entry(B), {
      totalRamBytes: 16 * GiB,
      freeRamBytes: 1 * GiB,
      releasableBytes: footA,
    })!;
    const twice = planDesktopContext(entry(B), {
      totalRamBytes: 16 * GiB,
      freeRamBytes: 1 * GiB + footA,
      releasableBytes: footA,
    })!;
    expect(twice.contextSize).toBeGreaterThan(once.contextSize);
    expect(h.loadAttempts).toEqual([{ id: B, contextSize: once.contextSize }]);
    expect(manager.residentId()).toBe(B);
  });

  it("3 · válvula armada y plan rojo: la válvula no dispara (onRecycle no se llama) y el residente sigue en pie", async () => {
    const h = harness();
    let photo: MachineSnapshot = { totalRamBytes: 16 * GiB };
    h.deps.snapshot = () => photo;
    let recycleCalls = 0;
    h.deps.onRecycle = () => {
      recycleCalls += 1;
    };
    h.censusState.set(A, installed(A));
    h.censusState.set(B, installed(B));
    h.censusState.set(C, installed(C));
    const manager = await ModelManager.open(tmp, h.deps);
    // Cuatro cambios sanos: la válvula queda armada por
    // cambios (RECYCLE_MIN_SWITCHES), con el residuo aún
    // bajo para que no dispare durante la construcción.
    await manager.activate(A);
    await manager.activate(B);
    await manager.activate(A);
    await manager.activate(B);
    expect(manager.residentId()).toBe(B);
    // El residuo supera el umbral y el plan del entrante
    // es rojo: hoy la válvula dispararía primero.
    h.rssNow = 500 * MiB + RECYCLE_RESIDUE_BYTES + 64 * MiB;
    photo = { totalRamBytes: 3 * GiB, freeRamBytes: 256 * MiB };
    await expect(manager.activate(C)).rejects.toThrow("no cabe en la memoria de esta máquina");
    expect(recycleCalls).toBe(0);
    expect(manager.residentId()).toBe(B);
  });

  it("4 · rojo solo bajo el factor: el error nombra al CrashGuard y el residente sigue en pie", async () => {
    const h = harness();
    const busy: MachineSnapshot = { totalRamBytes: 16 * GiB, freeRamBytes: 2 * GiB };
    h.deps.snapshot = () => busy;
    let safetyNow = 1;
    h.deps.crashSafety = () => safetyNow;
    h.censusState.set(A, installed(A));
    h.censusState.set(C, installed(C));
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(A);
    expect(manager.residentId()).toBe(A);
    h.loadAttempts.length = 0;
    // La misma foto, con el factor del CrashGuard: el
    // 4B cabe sin factor (amarillo) y es rojo con él
    // (medido por sonda). El error de hoy afirmaría de
    // la máquina lo que es del historial.
    safetyNow = 0.5;
    await expect(manager.activate(C)).rejects.toThrow("no se carga tras la muerte anterior");
    await expect(manager.activate(C)).rejects.toThrow("CrashGuard");
    expect(h.loadAttempts).toEqual([]);
    expect(manager.residentId()).toBe(A);
  });

  it("5 · guarda: la activación sana conserva su orden observable — una sola descarga del saliente y luego la carga, con el mismo residente final", async () => {
    const h = harness();
    const clean: MachineSnapshot = { totalRamBytes: 16 * GiB };
    h.deps.snapshot = () => clean;
    h.censusState.set(A, installed(A));
    h.censusState.set(B, installed(B));
    const manager = await ModelManager.open(tmp, h.deps);
    await manager.activate(A);
    h.events.length = 0;
    await manager.activate(B);
    const footA = footprintOf(A, clean);
    const plan = planDesktopContext(entry(B), { ...clean, releasableBytes: footA })!;
    expect(h.events).toEqual([`unload:${A}`, `load:${B}@${plan.contextSize}`]);
    expect(manager.residentId()).toBe(B);
  });
});

describe("modelos de foto · el gestor no los activa", () => {
  it("activar el modelo de visión o un proyector se rechaza sin cargar nada; descargarlos sí funciona", async () => {
    const h = harness();
    for (const id of ["lfm2-vl-450m-q4_0", "lfm2-vl-450m-mmproj-q8_0", "gemma-4-e4b-it-mmproj"]) {
      h.censusState.set(id, installed(id));
    }
    const manager = await ModelManager.open(tmp, h.deps);
    await expect(manager.activate("lfm2-vl-450m-q4_0")).rejects.toThrow(/modelo de fotos/);
    await expect(manager.activate("gemma-4-e4b-it-mmproj")).rejects.toThrow(/modelo de fotos/);
    expect(h.loadAttempts).toHaveLength(0);
    expect(manager.residentId()).toBeNull();

    const h2 = harness();
    const manager2 = await ModelManager.open(tmp, h2.deps);
    await manager2.download("lfm2-vl-450m-mmproj-q8_0");
    expect(h2.downloadCalls).toBe(1);
    const card = manager2.cards().find((c) => c.entry.id === "lfm2-vl-450m-mmproj-q8_0")!;
    expect(card.state).toBe("on-disk");
    expect(card.action).toBe("none");
  });
});
