/**
 * #118-B · El núcleo puro del banco de velocidad de la
 * casa Evaluation (cola de adopciones de la casa, prep
 * PREP-ADOPCION-EVALUATION §3.1 y §5): tres repeticiones
 * por la vía real de generación, cada una su llamada, y
 * la medida es la de la casa (la de la generación
 * asentada, la misma vara de la tarjeta «Medido en esta
 * computadora»), nunca el contador del motor (la cautela
 * E-2). El núcleo no conoce la fachada ni el motor: su
 * dependencia es una función que genera una vez y trae
 * la medida asentada de esa pasada.
 *
 * Nacimiento firmado: 5R/3V.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  runSpeedBench,
  SPEED_BENCH_REPETITIONS,
  SPEED_BENCH_PROMPT,
  type BenchRunMeasure,
} from "./speedBench.js";

function measure(tokPerSec: number | null, tokens = 64): BenchRunMeasure {
  return { settledTokPerSec: tokPerSec, completionTokens: tokens };
}

describe("#118-B · el banco de velocidad, su núcleo", () => {
  it("tres repeticiones, cada una su llamada (R)", async () => {
    let calls = 0;
    const result = await runSpeedBench({
      generateOnce: async () => {
        calls++;
        return measure(20);
      },
    });
    expect(calls).toBe(3);
    expect(result.runs).toHaveLength(3);
    expect(result.failures).toBe(0);
  });

  it("la media, el mínimo y el máximo salen de las tres pasadas, no de una (R)", async () => {
    const speeds = [10, 20, 30];
    let i = 0;
    const result = await runSpeedBench({
      generateOnce: async () => measure(speeds[i++]!),
    });
    expect(result.mean).toBe(20);
    expect(result.min).toBe(10);
    expect(result.max).toBe(30);
  });

  it("una pasada que falla no tumba el banco: el resultado trae las que asentaron y el fallo contado (R)", async () => {
    let i = 0;
    const result = await runSpeedBench({
      generateOnce: async () => {
        i++;
        if (i === 2) throw new Error("la pasada se cayó");
        return measure(i === 1 ? 10 : 30);
      },
    });
    expect(result.runs).toHaveLength(2);
    expect(result.failures).toBe(1);
    expect(result.mean).toBe(20);
  });

  it("sin medida asentada en ninguna pasada, el banco devuelve «sin medida» y no un cero (R)", async () => {
    const result = await runSpeedBench({
      generateOnce: async () => measure(null),
    });
    expect(result.runs).toHaveLength(0);
    expect(result.mean).toBeNull();
    expect(result.min).toBeNull();
    expect(result.max).toBeNull();
  });

  it("la medida es la de la casa: la asentada, nunca el contador del motor que la fachada falsa también ofrece (R)", async () => {
    const result = await runSpeedBench({
      generateOnce: async () => ({
        settledTokPerSec: 12.5,
        engineCounterTokPerSec: 99,
        completionTokens: 80,
      }),
    });
    expect(result.runs[0]!.tokPerSec).toBe(12.5);
    expect(result.mean).toBe(12.5);
  });

  it("una pasada de un token no cuenta como medida (R, curas #118-B E-4)", async () => {
    // La medida de la auditoría: la pasada de un token a
    // 50 tok/s pesaba un tercio de la media (23,33). Con
    // el suelo de la casa (32), la media sale solo de las
    // pasadas plenas.
    const measures = [measure(50, 1), measure(10, 128), measure(10, 128)];
    let i = 0;
    const result = await runSpeedBench({
      generateOnce: async () => measures[i++]!,
    });
    expect(result.runs).toHaveLength(2);
    expect(result.failures).toBe(1);
    expect(result.mean).toBe(10);
  });

  it("cancelado a mitad, no asienta resultado (R, curas #118-B E-2)", async () => {
    const controller = new AbortController();
    let calls = 0;
    const result = await runSpeedBench({
      signal: controller.signal,
      generateOnce: async () => {
        calls++;
        if (calls === 2) {
          // La parada llega durante la segunda pasada, que
          // aun así devuelve medida plena: no cuenta, y la
          // tercera pasada nunca arranca.
          controller.abort();
          return measure(30);
        }
        return measure(20);
      },
    });
    expect(calls).toBe(2);
    expect(result.runs).toHaveLength(0);
    expect(result.failures).toBe(3);
    expect(result.mean).toBeNull();
    expect(result.min).toBeNull();
    expect(result.max).toBeNull();
  });

  it("el núcleo no importa la fachada ni el motor ni la telemetría (V)", () => {
    const src = readFileSync(fileURLToPath(new URL("./speedBench.ts", import.meta.url)), "utf8");
    expect(src).not.toMatch(/from\s+["'][^"']*(inference|LlamaEngine|agentEngine|telemetry)/);
  });

  it("el prompt del banco es fijo, corto y declarado como constante (V)", () => {
    expect(typeof SPEED_BENCH_PROMPT).toBe("string");
    expect(SPEED_BENCH_PROMPT.length).toBeGreaterThan(0);
    expect(SPEED_BENCH_PROMPT.length).toBeLessThan(200);
    const src = readFileSync(fileURLToPath(new URL("./speedBench.ts", import.meta.url)), "utf8");
    expect(src).toMatch(/const SPEED_BENCH_PROMPT\s*=/);
  });

  it("tres es el número de repeticiones, declarado en un solo sitio y usado por el bucle (V)", () => {
    expect(SPEED_BENCH_REPETITIONS).toBe(3);
    const src = readFileSync(fileURLToPath(new URL("./speedBench.ts", import.meta.url)), "utf8");
    expect(src.match(/SPEED_BENCH_REPETITIONS/g)!.length).toBeGreaterThanOrEqual(2);
  });

  // Bucle B-6 · la guarda de finitud en el núcleo: la
  // invariante «la medida asentada es finita» vivía
  // solo en la aritmética del productor (la fachada);
  // un Infinity de pasada plena entraba por el filtro
  // de admisión (Infinity > 0 es verdadero) y bastaba
  // uno para envenenar la media y el máximo.
  it("B-6 (R) · una pasada infinita no envenena la media ni el máximo: cuenta como pasada sin medida", async () => {
    const speeds = [50, Infinity, 70];
    let i = 0;
    const result = await runSpeedBench({
      generateOnce: async () => measure(speeds[i++]!, 100),
    });
    expect(result.runs).toHaveLength(2);
    expect(result.failures).toBe(1);
    expect(result.mean).toBe(60);
    expect(result.min).toBe(50);
    expect(result.max).toBe(70);
  });

  it("B-6 (R) · ninguna pasada infinita cuenta como medida: las tres caen y el resultado es «sin medida», nunca un infinito", async () => {
    const result = await runSpeedBench({
      generateOnce: async () => measure(Infinity, 100),
    });
    expect(result.runs).toHaveLength(0);
    expect(result.failures).toBe(3);
    expect(result.mean).toBeNull();
    expect(result.min).toBeNull();
    expect(result.max).toBeNull();
  });

  it("B-6 (V) · el NaN sigue sin contar: la guarda de finitud no mueve su vía", async () => {
    const result = await runSpeedBench({
      generateOnce: async () => measure(NaN, 100),
    });
    expect(result.runs).toHaveLength(0);
    expect(result.failures).toBe(3);
    expect(result.mean).toBeNull();
  });

  it("B-6 (V) · la infinita corta sigue cayendo por el suelo de 32: los dos filtros componen", async () => {
    const result = await runSpeedBench({
      generateOnce: async () => measure(Infinity, 10),
    });
    expect(result.runs).toHaveLength(0);
    expect(result.failures).toBe(3);
    expect(result.mean).toBeNull();
  });
});
