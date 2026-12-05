/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI A · UI-1 (paso 16) — la batería del módulo puro de
 * la tasa de descarga (`src/App/downloadRate.ts`): la
 * velocidad y el tiempo restante nacen de bytes contados
 * o no nacen (la regla R7 de la superficie). Sin reloj
 * real: cada muestra lleva su `t` y el ahora entra dado.
 *
 * Gobierno: estudios/PREP-UI-TANDAS.md §A·UI-1
 * (nacimiento firmado: +9 casos, 9R).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  formatRate,
  rateFromSamples,
  type RateSample,
} from "../src/App/downloadRate.ts";

const MiB = 1024 * 1024;
const s = (t: number, bytes: number): RateSample => ({ t, bytes });
/** Una serie regular: desde t0, un paso cada 1.000 ms con step bytes más. */
const regular = (t0: number, steps: number, step: number, start = 0): RateSample[] =>
  Array.from({ length: steps + 1 }, (_, i) => s(t0 + i * 1000, start + i * step));

describe("UI-1 · la tasa nace de bytes contados o no nace", () => {
  it("menos de dos muestras → null (R)", () => {
    expect(rateFromSamples([], 100 * MiB, 10_000)).toBeNull();
    expect(rateFromSamples([s(9_000, 5 * MiB)], 100 * MiB, 10_000)).toBeNull();
  });

  it("arco menor de 2 s → null: dos muestras a 900 ms no miden nada (R)", () => {
    const samples = [s(9_100, 0), s(10_000, 2 * MiB)];
    expect(rateFromSamples(samples, 100 * MiB, 10_000)).toBeNull();
  });

  it("tasa constante: muestras regulares a 2 MB/s dan esa tasa (R)", () => {
    const samples = regular(0, 6, 2 * MiB);
    const r = rateFromSamples(samples, 100 * MiB, 6_000);
    expect(r).not.toBeNull();
    // La tolerancia de un intervalo sobre la tasa exacta.
    expect(Math.abs(r!.bytesPerSec - 2 * MiB)).toBeLessThanOrEqual(2 * MiB * 0.01);
  });

  it("el salto único no dobla la tasa: la media de intervalos lo absorbe (R)", () => {
    // Nueve intervalos regulares de 1 MiB y uno anómalo de
    // 3 MiB: la media de intervalos queda en 1,2 MiB/s,
    // dentro del 20 % de la tasa regular.
    const samples = regular(0, 9, 1 * MiB);
    samples.push(s(10_000, 9 * MiB + 3 * MiB));
    const r = rateFromSamples(samples, 500 * MiB, 10_000);
    expect(r).not.toBeNull();
    expect(r!.bytesPerSec).toBeGreaterThanOrEqual(1 * MiB * 0.8);
    expect(r!.bytesPerSec).toBeLessThanOrEqual(1 * MiB * 1.2 + 1);
  });

  it("parado es cero, y sin tiempo: bytes clavados dan tasa 0 y eta null (R)", () => {
    const samples = regular(0, 6, 0, 40 * MiB);
    const r = rateFromSamples(samples, 100 * MiB, 6_000);
    expect(r).not.toBeNull();
    expect(r!.bytesPerSec).toBe(0);
    expect(r!.etaSeconds).toBeNull();
  });

  it("el tiempo restante: con la mitad bajada a tasa constante, el eta es el de la otra mitad (R)", () => {
    const samples = regular(0, 5, 10 * MiB); // 50 MiB en 5 s a 10 MiB/s
    const r = rateFromSamples(samples, 100 * MiB, 5_000);
    expect(r).not.toBeNull();
    expect(r!.etaSeconds).not.toBeNull();
    expect(Math.abs(r!.etaSeconds! - 5)).toBeLessThanOrEqual(1);
  });

  it("la ventana olvida: una pausa de 30 s no envenena la tasa viva de después (R)", () => {
    const samples = [
      s(0, 0),
      s(1_000, 1 * MiB),
      s(2_000, 2 * MiB),
      // 30 s de pausa: ninguna muestra nueva (la vista no
      // sondea lo que no está descargando).
      s(32_000, 2 * MiB),
      s(33_000, 4 * MiB),
      s(34_000, 6 * MiB),
      s(35_000, 8 * MiB),
    ];
    const r = rateFromSamples(samples, 100 * MiB, 35_000);
    expect(r).not.toBeNull();
    expect(Math.abs(r!.bytesPerSec - 2 * MiB)).toBeLessThanOrEqual(2 * MiB * 0.01);
  });

  it("serie nueva: si los bytes bajan, lo anterior se descarta y la tasa nace de la serie nueva (R)", () => {
    const samples = [
      s(0, 50 * MiB),
      s(1_000, 51 * MiB),
      // La descarga se reinició: la serie nueva empieza
      // casi de cero y no resta contra la vieja.
      s(2_000, 3 * MiB),
      s(3_000, 5 * MiB),
      s(4_000, 7 * MiB),
    ];
    const r = rateFromSamples(samples, 100 * MiB, 4_000);
    expect(r).not.toBeNull();
    expect(Math.abs(r!.bytesPerSec - 2 * MiB)).toBeLessThanOrEqual(2 * MiB * 0.01);
  });

  it("formatRate: un decimal con coma, y los MB/s se cuentan en MiB como gb() (R)", () => {
    expect(formatRate(3.36 * MiB)).toBe("3,4");
    expect(formatRate(2 * MiB)).toBe("2,0");
    expect(formatRate(0)).toBe("0,0");
  });

  it("F-2 (auditoría final): la etiqueta de la tasa dice MiB/s en los tres idiomas, como el cálculo", () => {
    // formatRate divide por 1024² (MiB): la fila en descarga
    // enseñaba «MB/s» con ese número (medido en superficie).
    // La clase es la de PC-A (GB→GiB): la etiqueta nombra la
    // unidad que se computa.
    for (const lang of ["es", "en", "pt"]) {
      const locale = JSON.parse(
        readFileSync(path.join(process.cwd(), "src", "i18n", "locales", `${lang}.json`), "utf8"),
      ) as Record<string, unknown>;
      const flat = new Map<string, string>();
      const walk = (node: unknown): void => {
        if (typeof node !== "object" || node === null) return;
        for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
          if (typeof v === "string") flat.set(k, v);
          else walk(v);
        }
      };
      walk(locale);
      const rate = flat.get("downloadRate") ?? "";
      expect(rate).toContain("MiB/s");
      expect(rate).not.toContain("MB/s");
    }
  });
});
