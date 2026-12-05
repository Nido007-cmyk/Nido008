/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Asiento de PC (E3, tanda 3 · J-2): batería recreada del 0.1.108
 * bajo la decisión de puerta firmada en la apertura de la tanda
 * (estudios/E3-J2-APERTURA.md §2.2.2 y §3). Sus 10 casos corren
 * LITERALES, incluidos M1 (`:146` del original) y M3 (`:164`),
 * que corren contra los equivalentes fieles mínimos de la puerta
 * nativa y la sesión recreados en esta tanda en sus rutas de
 * origen (`src/inference/nativeGate.ts` y
 * `src/diagnostics/nativeSession.ts`), importados sin mock como
 * en el original. `./embed` y `./db` van con mock, como en el
 * original. La única diferencia con el original es la extensión
 * `.js` en las importaciones, la convención de la casa.
 */

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { isNativeGateTaken, nativeGateBegin, nativeGateEnd } from "../inference/nativeGate.js";
import {
  holdBackgroundIndexingForSession,
  isBackgroundIndexingHeld,
  resetBackgroundIndexingHold,
} from "../diagnostics/nativeSession.js";

type Chunk = { chunkId: string; title: string; body: string };
type World = {
  chunks: Chunk[];
  vectors: Map<string, string>; // chunkId → model sha
  stamp: string;
  engineSha: string | null;
  epoch: number;
  embedded: string[];
  attempts: string[];
  failEmbedAt: number | null;
  failOnBody: string | null;
  switchAfter: number | null;
  ignoreWrites: boolean;
};
const W = (): World => (globalThis as unknown as { __reW: World }).__reW;
(globalThis as unknown as { __reW: World }).__reW = {} as World;

vi.mock("./embed.js", () => ({
  embeddingEngine: {
    get loadedModelSha256() {
      return W().engineSha;
    },
    embedPassage: async (text: string) => {
      const w = W();
      w.attempts.push(text);
      if (w.failEmbedAt !== null && w.embedded.length === w.failEmbedAt) {
        throw new Error("EmbeddingEngine: native embedding unavailable in this build");
      }
      // Perilla de la unidad 19 (el reindexado): lanzar POR
      // CONTENIDO, con un mensaje que no casa con las regex
      // ambientales gobernadas («tokenizer rejected this
      // input»): el trozo cuyo texto contiene la marca lanza
      // en cada intento, como lanzaría un tokenizador que
      // rechaza esa entrada concreta.
      if (w.failOnBody !== null && text.includes(w.failOnBody)) {
        throw new Error("tokenizer rejected this input");
      }
      w.embedded.push(text);
      if (w.switchAfter !== null && w.embedded.length === w.switchAfter) w.engineSha = "other";
      return new Float32Array([text.length]);
    },
  },
}));
vi.mock("./db.js", () => ({
  getDbEpoch: () => W().epoch,
  countChunkVectors: async () => ({
    chunks: W().chunks.length,
    withVector: W().chunks.filter((c) => W().vectors.has(c.chunkId)).length,
  }),
  listChunksWithoutEmbedding: async (limit: number) =>
    W().chunks.filter((c) => !W().vectors.has(c.chunkId)).slice(0, limit),
  insertEmbeddingForModel: async (chunkId: string, _v: Float32Array, sha: string) => {
    if (W().stamp !== sha) return false;
    if (!W().ignoreWrites) W().vectors.set(chunkId, sha);
    return true;
  },
}));

let m: typeof import("./reembed.js");
beforeAll(async () => {
  m = await import("./reembed.js");
});

const E5 = "e5sha";
const make = (n: number): Chunk[] =>
  Array.from({ length: n }, (_, i) => ({ chunkId: `c${i}`, title: `T${i}`, body: `B${i}` }));

beforeEach(() => {
  Object.assign(W(), {
    chunks: make(60),
    vectors: new Map(),
    stamp: E5,
    engineSha: E5,
    epoch: 1,
    embedded: [],
    attempts: [],
    failEmbedAt: null,
    failOnBody: null,
    switchAfter: null,
    ignoreWrites: false,
  });
});

describe("reembedMissing", () => {
  it("embeds every chunk without a vector, as `title\\nbody`, and reports progress", async () => {
    W().vectors.set("c0", E5);
    const seen: number[] = [];
    const off = m.onReembedProgress((p) => seen.push(p.done));
    const result = await m.reembedMissing();
    off();
    expect(result).toEqual({ done: 60, total: 60, running: false, skipped: 0 });
    expect(W().vectors.size).toBe(60);
    expect(W().embedded).toHaveLength(59);
    expect(W().embedded[0]).toBe("T1\nB1");
    expect(seen.at(-1)).toBe(60);
  });

  it("nothing missing → no work", async () => {
    for (const c of W().chunks) W().vectors.set(c.chunkId, E5);
    await m.reembedMissing();
    expect(W().embedded).toHaveLength(0);
  });

  it("no model loaded → no work", async () => {
    W().engineSha = null;
    await m.reembedMissing();
    expect(W().embedded).toHaveLength(0);
  });

  it("concurrent calls share one run", async () => {
    const [a, b] = await Promise.all([m.reembedMissing(), m.reembedMissing()]);
    expect(a).toEqual(b);
    expect(W().embedded).toHaveLength(60);
  });

  it("stops when the base is stamped for another model (never mixes models)", async () => {
    W().stamp = "someone-else";
    await m.reembedMissing();
    expect(W().vectors.size).toBe(0);
    expect(W().embedded).toHaveLength(1);
  });

  it("stops when the loaded model changes mid-run", async () => {
    W().switchAfter = 5;
    await m.reembedMissing();
    expect(W().vectors.size).toBe(4);
  });

  it("stops quietly when native embeddings are unavailable; a later run resumes", async () => {
    W().failEmbedAt = 30;
    const first = await m.reembedMissing();
    expect(first.running).toBe(false);
    expect(W().vectors.size).toBe(30);
    W().failEmbedAt = null;
    await m.reembedMissing();
    expect(W().vectors.size).toBe(60);
  });

  it("never loops forever if vectors don't get stored", async () => {
    W().ignoreWrites = true;
    await m.reembedMissing();
    // one batch, then the same first chunk comes back → stop
    expect(W().embedded.length).toBeLessThanOrEqual(24);
  });

  it("M1: con la puerta tomada desde el primer chunk no incrusta nada; el siguiente arranque completa la deuda", async () => {
    nativeGateBegin(); // una generación en vuelo antes de arrancar
    try {
      const parked = await m.reembedMissing();
      // Termina «aparcado»: sin correr y sin tocar un solo chunk.
      expect(parked.running).toBe(false);
      expect(W().embedded).toHaveLength(0);
      expect(W().vectors.size).toBe(0);
    } finally {
      nativeGateEnd();
    }
    expect(isNativeGateTaken()).toBe(false);
    const done = await m.reembedMissing();
    expect(done).toEqual({ done: 60, total: 60, running: false, skipped: 0 });
    expect(W().embedded).toHaveLength(60);
    expect(W().vectors.size).toBe(60);
  });

  it("M3: con el fondo apagado por la muerte de la sesión anterior no incrusta nada; al olvidarse el apagado, la deuda se completa", async () => {
    holdBackgroundIndexingForSession();
    try {
      const held = await m.reembedMissing();
      expect(held.running).toBe(false);
      expect(W().embedded).toHaveLength(0);
      expect(W().vectors.size).toBe(0);
    } finally {
      resetBackgroundIndexingHold();
    }
    expect(isBackgroundIndexingHeld()).toBe(false);
    const done = await m.reembedMissing();
    expect(done).toEqual({ done: 60, total: 60, running: false, skipped: 0 });
    expect(W().embedded).toHaveLength(60);
  });

  // Unidad 19 (el reindexado): la captura por trozo. Un trozo
  // que lanza SIEMPRE por su contenido ya no mata la pasada:
  // se salta, se cuenta y se nombra, y la cola sigue. Los tres
  // casos nacen en rojo contra la pasada de una sola captura.
  it("Un trozo que siempre lanza no detiene la pasada", async () => {
    W().failOnBody = "B30"; // el cuerpo de c30: el texto es «T30\nB30»
    const result = await m.reembedMissing();
    expect(result).toEqual({ done: 59, total: 60, running: false, skipped: 1 });
    expect(W().vectors.size).toBe(59);
    expect(W().vectors.has("c30")).toBe(false);
    // Los 29 de detrás del trozo malo sí se incrustan: la
    // cola ya no se congela en el rowid envenenado.
    expect(W().embedded).toHaveLength(59);
    expect(W().embedded).toContain("T31\nB31");
    expect(W().embedded.at(-1)).toBe("T59\nB59");
    // El conjunto de la última corrida nombra al saltado, y
    // dentro de la corrida se intentó una sola vez.
    expect([...m.lastReembedSkipped()]).toEqual(["c30"]);
    expect(W().attempts.filter((t) => t === "T30\nB30")).toHaveLength(1);
  });

  it("La corrida siguiente reintenta el saltado una vez y termina", async () => {
    W().failOnBody = "B30";
    const first = await m.reembedMissing();
    expect(first).toEqual({ done: 59, total: 60, running: false, skipped: 1 });
    const attemptsBefore = W().attempts.length;
    const second = await m.reembedMissing();
    // Sin lista negra: el saltado se rejuzga una vez en la
    // apertura siguiente; sin la regla de terminación, esta
    // segunda corrida giraría sobre él para siempre.
    expect(second).toEqual({ done: 59, total: 60, running: false, skipped: 1 });
    expect(W().vectors.size).toBe(59);
    expect(W().attempts.slice(attemptsBefore)).toEqual(["T30\nB30"]);
    expect([...m.lastReembedSkipped()]).toEqual(["c30"]);
  });

  it("Una tanda entera de trozos malos no entra en bucle", async () => {
    W().failOnBody = "\nB"; // todo texto «T{i}\nB{i}» lo contiene
    const result = await m.reembedMissing();
    expect(result).toEqual({ done: 0, total: 60, running: false, skipped: 60 });
    expect(W().vectors.size).toBe(0);
    expect(W().embedded).toHaveLength(0);
    expect(m.lastReembedSkipped().size).toBe(60);
    // Cada trozo se intentó una sola vez en la corrida.
    expect(W().attempts).toHaveLength(60);
  });
});
