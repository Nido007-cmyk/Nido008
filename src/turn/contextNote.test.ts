/**
 * contextNote.test.ts · Batería de la nota de contexto P-2 (S-6):
 * el umbral es el 80 % de la ventana elegida, la cesión se avisa al
 * pasar `droppedTurns` a más de cero, y hay una nota por cruce y
 * conversación.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CONTEXT_NOTE_THRESHOLD,
  EMPTY_CONTEXT_NOTE_STATE,
  decideContextNote,
} from "./contextNote.js";

describe("nota de contexto P-2", () => {
  it("el umbral firmado es el 80 %", () => {
    expect(CONTEXT_NOTE_THRESHOLD).toBe(0.8);
  });

  it("bajo el umbral y sin cesión no hay nota", () => {
    const r = decideContextNote(EMPTY_CONTEXT_NOTE_STATE, {
      fractionUsed: 0.5,
      droppedTurns: 0,
    });
    expect(r.note).toBeNull();
  });

  it("al cruzar el 80 % sin cesión sale la nota de llenado, una vez", () => {
    const first = decideContextNote(EMPTY_CONTEXT_NOTE_STATE, {
      fractionUsed: 0.83,
      droppedTurns: 0,
    });
    expect(first.note).toBe("filling");
    const second = decideContextNote(first.state, {
      fractionUsed: 0.9,
      droppedTurns: 0,
    });
    expect(second.note).toBeNull();
  });

  it("al pasar droppedTurns a más de cero sale la nota de cesión, una vez", () => {
    const first = decideContextNote(EMPTY_CONTEXT_NOTE_STATE, {
      fractionUsed: 0.95,
      droppedTurns: 2,
    });
    expect(first.note).toBe("dropping");
    const second = decideContextNote(first.state, {
      fractionUsed: 0.97,
      droppedTurns: 3,
    });
    expect(second.note).toBeNull();
  });

  it("la cesión no repite la de llenado después", () => {
    const first = decideContextNote(EMPTY_CONTEXT_NOTE_STATE, {
      fractionUsed: 0.9,
      droppedTurns: 1,
    });
    expect(first.note).toBe("dropping");
    const second = decideContextNote(first.state, {
      fractionUsed: 0.99,
      droppedTurns: 0,
    });
    expect(second.note).toBeNull();
  });
});

/**
 * Cura 10 de la ronda 2 (H-6): la nota se mide contra la
 * ventana de la generación REAL. El fixture simula el
 * desenlace de la escalera de carga: getModelInfo() es
 * null hasta que el ejecutor carga el modelo, y la carga
 * fija la ventana SERVIDA (la que el ensamblado real
 * usó), que puede ser menor que la del catálogo.
 */
import { vi } from "vitest";

const engineState = vi.hoisted(() => ({
  loaded: null as { filename: string; nCtx: number } | null,
  servedNCtx: 4096,
}));
vi.mock("../inference/LlamaEngine.js", () => ({
  llamaEngine: {
    hasEmbeddedChatTemplate: () => true,
    countTokens: (text: string) => Math.max(1, Math.ceil(text.length / 4)),
    get isLoaded() {
      return engineState.loaded !== null;
    },
    getModelInfo: () => engineState.loaded,
    get lastPromptSent() {
      return null;
    },
    load: async (filename: string) => {
      engineState.loaded = { filename, nCtx: engineState.servedNCtx };
    },
    stop: () => undefined,
    generate: async () => "La capital de Francia es París.",
  },
  setLlamaModelsDir: () => undefined,
  llamaModelsDir: () => null,
}));

vi.mock("../rag/retrieve.js", () => ({
  retrieve: async () => [],
  assemblePrompt: (q: string) => q,
}));

vi.mock("../rag/semanticContext.js", () => ({
  buildJudgeSemanticContext: async () => null,
}));

import { productionTurnDeps, runTurn, type TurnDeps } from "./turnPipeline.js";
import { MODEL_CATALOG } from "../models/manifest.js";

const entry = MODEL_CATALOG.find((m) => m.id === "qwen3-0.6b-q4km")!;
const lfm = MODEL_CATALOG.find((m) => m.id === "lfm2.5-8b-a1b-q4km")!;

function longHistory(turns: number): { role: "user" | "assistant"; content: string }[] {
  return Array.from({ length: turns }, (_, i) => ({
    role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
    content: "x".repeat(400),
  }));
}

async function depsFor(
  model: typeof entry,
  partial: Partial<TurnDeps> = {},
): Promise<TurnDeps> {
  return productionTurnDeps({
    handlers: {} as TurnDeps["handlers"],
    packFacts: async () => ({ regions: [], facts: [] }),
    availableModels: [{ model, present: true }],
    fallbackModelId: model.id,
    ...partial,
  });
}

const baseInput = {
  lang: "es" as const,
  systemPrompt: "You are NIDO, a private offline assistant.",
  history: [] as { role: "user" | "assistant"; content: string }[],
};

describe("Cura 10 de la ronda 2 · la nota contra la ventana real (H-6)", () => {
  it("el modelo servido a 1024: la nota declara la cesión que el ensamblado real hizo", async () => {
    engineState.loaded = null;
    engineState.servedNCtx = 1024;
    const r = await runTurn(
      { ...baseInput, query: "¿Cómo se riega un huerto en clima seco?", history: longHistory(20) },
      await depsFor(entry, { maxTokens: 256 }),
    );
    expect(r.route).toBe("model");
    expect(r.contextNote?.droppedTurns).toBeGreaterThan(0);
    expect(r.contextNote?.fractionUsed).toBeGreaterThan(0.8);
  });

  it("la reserva es la del paso: el suelo de generación del modelo manda en la nota", async () => {
    engineState.loaded = null;
    engineState.servedNCtx = 4096;
    const r = await runTurn(
      { ...baseInput, query: "¿Cómo se riega un huerto en clima seco?", history: longHistory(26) },
      await depsFor(lfm),
    );
    expect(r.route).toBe("model");
    expect(r.contextNote?.droppedTurns).toBeGreaterThan(0);
  });

  it("guarda · la ventana residente igual a la del catálogo: la nota sale como hoy", async () => {
    engineState.loaded = null;
    engineState.servedNCtx = 4096;
    const r = await runTurn(
      { ...baseInput, query: "¿Cómo se riega un huerto en clima seco?", history: longHistory(2) },
      await depsFor(entry),
    );
    expect(r.route).toBe("model");
    expect(r.contextNote?.droppedTurns).toBe(0);
    expect(r.contextNote?.fractionUsed).toBeLessThan(0.8);
  });
});

describe("Ronda 10 · cura 5: la nota de contexto dice la verdad", () => {
  // La letra gobernada de la prep de la ronda: las dos notas
  // dejan de prometer resúmenes que el presupuesto no hace y
  // dicen lo que sí pasa: los turnos más antiguos dejan de
  // enviarse y lo más reciente sigue enviándose.
  const FRASE_CESION: Record<string, string> = {
    es: "dejan de enviarse",
    en: "stop being sent",
    pt: "deixam de ser enviados",
  };
  const FRASE_SIGUE: Record<string, string> = {
    es: "seguirá enviándose lo más reciente",
    en: "the newest turns keep being sent",
    pt: "os turnos mais recentes continuarão sendo enviados",
  };
  it("las dos claves, en los tres idiomas, no afirman resumir y sí dicen que lo antiguo deja de enviarse", () => {
    for (const lang of ["es", "en", "pt"] as const) {
      const parsed = JSON.parse(
        readFileSync(path.join(process.cwd(), "src", "i18n", "locales", `${lang}.json`), "utf8"),
      ) as Record<string, unknown>;
      const surface = parsed["pcSurface"] as Record<string, string>;
      for (const key of ["contextDropping", "contextFilling"] as const) {
        expect(surface[key], `${lang}.${key}`).not.toMatch(/resum|summar/i);
        expect(surface[key], `${lang}.${key}`).toContain(FRASE_CESION[lang]);
      }
      expect(surface["contextFilling"], `${lang}.contextFilling`).toContain(FRASE_SIGUE[lang]);
    }
  });
});

