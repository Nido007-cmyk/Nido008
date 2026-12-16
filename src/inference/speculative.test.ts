/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * speculative.test.ts — la decisión pura de la decodificación
 * especulativa en PC (speculative.ts): las parejas contra el
 * catálogo firmado, la puerta de 8 GiB, el ajuste apagado por
 * defecto, la cuenta de memoria sin quitar contexto y la
 * lectura de la aceptación del predictor.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DESKTOP_CATALOG, type CatalogEntry } from "../core/catalog.js";
import { availableBudgetBytes, estimateWorkingSet, GIB, KV_FP16_BYTES, KV_Q8_BYTES } from "../core/ram.js";
import {
  draftCompatible,
  draftFits,
  draftFor,
  draftPredictorOptions,
  draftStatsFrom,
  SPECULATIVE_DRAFTS,
  SPECULATIVE_MAX_DRAFT_TOKENS,
  SPECULATIVE_MIN_CONFIDENCE,
  SPECULATIVE_MIN_TOTAL_RAM,
  speculativeDecision,
  speculativeOffered,
  speculativePairNames,
  shortModelName,
  _setSpeculativeDraftsForTests,
} from "./speculative.js";

const byId = (id: string): CatalogEntry => {
  const entry = DESKTOP_CATALOG.find((e) => e.id === id);
  if (!entry) throw new Error(`falta ${id} en el catálogo`);
  return entry;
};

const TARGET = "qwen2.5-7b-instruct-q4km";
const DRAFT = "qwen2.5-0.5b-instruct-q4km";

// La pareja del móvil, solo para ejercer la carga con borrador: el
// catálogo de PC no ofrece ninguna (docs/perf/ESPECULATIVA_PC_2026-12-16.md).
const FIXTURE: Readonly<Record<string, string>> = { [TARGET]: DRAFT };

describe("las parejas que ofrece el catálogo de PC", () => {
  it("ninguna: la medida del 2026-12-16 no dejó ninguna más rápida", () => {
    // Para añadir una pareja hace falta una medida nueva en
    // docs/perf/ que la deje más rápida; entonces se cambia esto.
    expect(SPECULATIVE_DRAFTS).toEqual({});
    expect(Object.isFrozen(SPECULATIVE_DRAFTS)).toBe(true);
  });

  it("sin pareja no se ofrece la casilla ni se carga borrador", () => {
    expect(speculativePairNames(DESKTOP_CATALOG)).toEqual([]);
    expect(speculativeOffered(64 * GIB, DESKTOP_CATALOG)).toBe(false);
    expect(draftFor(TARGET, DESKTOP_CATALOG)).toBeNull();
    expect(
      speculativeDecision({
        enabled: true,
        targetId: TARGET,
        totalRamBytes: 64 * GIB,
        catalog: DESKTOP_CATALOG,
        draftPresent: () => true,
      }),
    ).toEqual({ use: false, reason: "no-pair" });
  });
});

describe("con la pareja de prueba", () => {
  beforeEach(() => _setSpeculativeDraftsForTests(FIXTURE));
  afterEach(() => _setSpeculativeDraftsForTests(null));

  describe("las parejas del borrador contra el catálogo firmado", () => {
    it("cada pareja (las del catálogo y la de prueba): dos modelos de texto del catálogo, mismo vocabulario, borrador más pequeño", () => {
      for (const [targetId, draftId] of [...Object.entries(SPECULATIVE_DRAFTS), ...Object.entries(FIXTURE)]) {
        const target = byId(targetId);
        const draft = byId(draftId);
        expect(target.kind).toBe("llm");
        expect(draft.kind).toBe("llm");
        expect(draft.arch.vocab).toBe(target.arch.vocab);
        expect(draft.fileBytes * 4).toBeLessThan(target.fileBytes);
        // Nada de atención híbrida en la pareja (la limitación del
        // borrador en llama.cpp que el móvil también respeta).
        expect(target.arch.slidingWindowLayers ?? 0).toBe(0);
        expect(draft.arch.slidingWindowLayers ?? 0).toBe(0);
        // Un borrador nunca es a su vez objetivo de otro.
        expect(SPECULATIVE_DRAFTS[draftId]).toBeUndefined();
        expect(FIXTURE[draftId]).toBeUndefined();
      }
    });

    it("draftFor da el borrador del catálogo, o null sin pareja", () => {
      expect(draftFor(TARGET, DESKTOP_CATALOG)?.id).toBe(DRAFT);
      expect(draftFor(DRAFT, DESKTOP_CATALOG)).toBeNull();
      expect(draftFor("phi-4-q4km", DESKTOP_CATALOG)).toBeNull();
      expect(draftFor(undefined, DESKTOP_CATALOG)).toBeNull();
    });
  });

  describe("speculativeDecision (la forma del móvil)", () => {
    const base = {
      enabled: true,
      targetId: TARGET,
      totalRamBytes: 16 * GIB,
      catalog: DESKTOP_CATALOG,
      draftPresent: () => true,
    };

    it("todo en orden: usa el borrador de la pareja", () => {
      const d = speculativeDecision(base);
      expect(d.use).toBe(true);
      if (d.use) expect(d.draft.id).toBe(DRAFT);
    });

    it("apagado manda primero", () => {
      expect(speculativeDecision({ ...base, enabled: false })).toEqual({ use: false, reason: "off" });
    });

    it("sin pareja medida, va solo", () => {
      expect(speculativeDecision({ ...base, targetId: "phi-4-q4km" })).toEqual({
        use: false,
        reason: "no-pair",
      });
    });

    it("menos de 8 GiB de RAM total: no se usa", () => {
      expect(speculativeDecision({ ...base, totalRamBytes: SPECULATIVE_MIN_TOTAL_RAM - 1 })).toEqual({
        use: false,
        reason: "small-device",
      });
      expect(speculativeDecision({ ...base, totalRamBytes: SPECULATIVE_MIN_TOTAL_RAM }).use).toBe(true);
    });

    it("RAM sin medir: no se usa", () => {
      for (const totalRamBytes of [null, undefined, 0, Number.NaN]) {
        expect(speculativeDecision({ ...base, totalRamBytes })).toEqual({
          use: false,
          reason: "unknown-ram",
        });
      }
    });

    it("borrador sin descargar: no se usa", () => {
      expect(speculativeDecision({ ...base, draftPresent: () => false })).toEqual({
        use: false,
        reason: "no-draft",
      });
    });

    it("el ajuste solo se ofrece con 8 GiB o más y alguna pareja en el catálogo", () => {
      expect(speculativeOffered(SPECULATIVE_MIN_TOTAL_RAM, DESKTOP_CATALOG)).toBe(true);
      expect(speculativeOffered(SPECULATIVE_MIN_TOTAL_RAM - 1, DESKTOP_CATALOG)).toBe(false);
      expect(speculativeOffered(null, DESKTOP_CATALOG)).toBe(false);
      expect(speculativeOffered(Number.POSITIVE_INFINITY, DESKTOP_CATALOG)).toBe(false);
      // Sin ninguna pareja en el catálogo la casilla no aparece.
      expect(speculativeOffered(SPECULATIVE_MIN_TOTAL_RAM, [])).toBe(false);
    });
  });

  describe("draftFits: objetivo y borrador en el mismo presupuesto", () => {
    const target = byId(TARGET);
    const draft = byId(DRAFT);
    const ctx = 8192;
    const need =
      estimateWorkingSet(target, ctx, KV_FP16_BYTES).totalBytes +
      estimateWorkingSet(draft, ctx, KV_FP16_BYTES).totalBytes;

    it("cabe con margen y no cabe con un byte de menos", () => {
      const roomy = { totalRamBytes: 64 * GIB, freeRamBytes: 48 * GIB };
      expect(draftFits({ target, draft, contextSize: ctx, kvBytesPerElement: KV_FP16_BYTES, snapshot: roomy })).toBe(true);
      // Una foto cuya memoria libre es justo lo necesario menos un byte.
      const tight = { totalRamBytes: 64 * GIB, freeRamBytes: need - 1 };
      expect(availableBudgetBytes(tight)).toBe(need - 1);
      expect(draftFits({ target, draft, contextSize: ctx, kvBytesPerElement: KV_FP16_BYTES, snapshot: tight })).toBe(false);
      const exact = { totalRamBytes: 64 * GIB, freeRamBytes: need };
      expect(draftFits({ target, draft, contextSize: ctx, kvBytesPerElement: KV_FP16_BYTES, snapshot: exact })).toBe(true);
    });

    it("cuenta el crédito del residente que sale", () => {
      const snapshot = { totalRamBytes: 64 * GIB, freeRamBytes: need - GIB, releasableBytes: GIB };
      expect(draftFits({ target, draft, contextSize: ctx, kvBytesPerElement: KV_FP16_BYTES, snapshot })).toBe(true);
    });

    it("el factor del CrashGuard reduce el presupuesto", () => {
      const snapshot = { totalRamBytes: 64 * GIB, freeRamBytes: need };
      expect(draftFits({ target, draft, contextSize: ctx, kvBytesPerElement: KV_FP16_BYTES, snapshot, safety: 0.9 })).toBe(false);
    });

    it("la KV q8 del objetivo vale también para el borrador", () => {
      const needQ8 =
        estimateWorkingSet(target, ctx, KV_Q8_BYTES).totalBytes +
        estimateWorkingSet(draft, ctx, KV_Q8_BYTES).totalBytes;
      const snapshot = { totalRamBytes: 64 * GIB, freeRamBytes: needQ8 };
      expect(draftFits({ target, draft, contextSize: ctx, kvBytesPerElement: KV_Q8_BYTES, snapshot })).toBe(true);
      expect(draftFits({ target, draft, contextSize: ctx, kvBytesPerElement: KV_FP16_BYTES, snapshot })).toBe(false);
    });

    it("sin RAM medida no cabe", () => {
      expect(
        draftFits({ target, draft, contextSize: ctx, kvBytesPerElement: KV_FP16_BYTES, snapshot: { totalRamBytes: 0 } }),
      ).toBe(false);
    });
  });

  describe("el predictor y su aceptación", () => {
    it("las opciones del predictor son las del móvil (n_max y p_min)", () => {
      expect(draftPredictorOptions()).toEqual({
        minTokens: 0,
        maxTokens: SPECULATIVE_MAX_DRAFT_TOKENS,
        minConfidence: SPECULATIVE_MIN_CONFIDENCE,
      });
    });

    it("propuesto es lo comprobado; aceptado, lo validado", () => {
      expect(draftStatsFrom({ used: 9, unused: 2, validated: 9, refuted: 3 })).toEqual({
        proposed: 12,
        accepted: 9,
      });
    });

    it("sin nada comprobado, o con cuentas rotas, no hay cifra", () => {
      expect(draftStatsFrom({ validated: 0, refuted: 0 })).toBeNull();
      expect(draftStatsFrom({ validated: -1, refuted: 2 })).toBeNull();
      expect(draftStatsFrom({ validated: "x", refuted: 2 })).toBeNull();
      expect(draftStatsFrom(null)).toBeNull();
      expect(draftStatsFrom(undefined)).toBeNull();
    });
  });

  describe("los nombres de la pantalla", () => {
    it("nombre corto sin cuantización ni «Instruct»", () => {
      expect(shortModelName(byId(TARGET))).toBe("Qwen2.5-7B");
      expect(shortModelName(byId(DRAFT))).toBe("Qwen2.5-0.5B");
    });

    it("una entrada por pareja, en el orden del mapa", () => {
      const names = speculativePairNames(DESKTOP_CATALOG);
      expect(names).toHaveLength(Object.keys(FIXTURE).length);
      expect(names[0]).toEqual({ target: "Qwen2.5-7B", draft: "Qwen2.5-0.5B" });
    });
  });

  describe("draftCompatible: el chequeo nativo de la librería, fallando cerrado", () => {
    const ctx = (check?: (d: unknown) => void) => ({ _ctx: check ? { ensureDraftContextIsCompatibleForSpeculative: check } : {} });
    const draft = { _ctx: { id: "borrador" } };

    it("compatible si el chequeo no lanza, y le pasa el contexto nativo del borrador", () => {
      let seen: unknown = null;
      expect(draftCompatible(ctx((d) => void (seen = d)), draft)).toBe(true);
      expect(seen).toBe(draft._ctx);
    });

    it("incompatible si el chequeo lanza (tokens especiales distintos)", () => {
      expect(
        draftCompatible(
          ctx(() => {
            throw new Error("Speculative draft model special tokens must match the target model special tokens");
          }),
          draft,
        ),
      ).toBe(false);
    });

    it("sin el chequeo en la librería, o sin contextos, no es compatible", () => {
      expect(draftCompatible(ctx(), draft)).toBe(false);
      expect(draftCompatible(null, draft)).toBe(false);
      expect(draftCompatible(ctx(() => undefined), {})).toBe(false);
    });

    it("la versión instalada de node-llama-cpp trae el chequeo", async () => {
      const src = await import("node:fs").then((fs) =>
        fs.readFileSync(
          new URL("../../node_modules/node-llama-cpp/dist/evaluator/LlamaContext/tokenPredictors/DraftSequenceTokenPredictor.js", import.meta.url),
          "utf8",
        ),
      );
      expect(src).toContain("ensureDraftContextIsCompatibleForSpeculative");
    });
  });
});
