/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * orchestrator.styles.test — el paso 5 de E10 con el motor
 * guionado: los cuatro estilos sobre el mismo material
 * juzgado (las mismas afirmaciones con las mismas citas en
 * las cuatro formas, extraídas y comparadas), el recibo por
 * afirmación resuelto hasta el fragmento, el recibo de
 * corrida entero, y la instrucción de estilo llegando a la
 * síntesis solo cuando el estilo no es el de por defecto.
 */
import { describe, it, expect, vi } from "vitest";

const AQ = {
  chunkId: "aq",
  docId: "doc-aq",
  id: "aq",
  title: "Roman aqueducts",
  body: "The Aqua Claudia carried water across the valleys on tall arches. Gravity kept the water moving along a gentle slope.",
  score: 0.9,
};
const ARC = {
  chunkId: "arc",
  docId: "doc-arc",
  id: "arc",
  title: "Roman aqueduct arcades",
  body: "Roman aqueducts crossed a valley on an arcade of stone arches that carried the channel. The arcade kept the channel at the height the slope needed. The channel was inspected in March 1849 and repaired in 1903. The arcade was extended in 1750.",
  score: 0.8,
};

const SQ_SLOPE = "How did Roman aqueducts keep their slope across a valley?";
const SQ_ARCADE = "What structures carried water over a valley?";

const CLAIM_A = "The Aqua Claudia carried water across the valleys on tall arches [1].";
const CLAIM_B = "Gravity kept the water moving along a gentle slope [1].";
const CLAIM_C = "An arcade of stone arches carried the channel across a valley [2].";
const CLAIM_D = "The channel was inspected in March 1849 and repaired in 1903 [2].";
const CLAIM_E = "The arcade was extended in 1750 [2].";
const ANSWER = [CLAIM_A, CLAIM_B, CLAIM_C, CLAIM_D, CLAIM_E].join(" ");
// Desde la cura 8 de la ronda 8 la batería separa los dos
// conjuntos: las citadas (la materia del recibo por
// afirmación) y todas las afirmaciones (la materia de las
// formas). La frase sin cita es la primera del cuerpo de
// ARC, sustantiva y apoyada por la unión; en el material
// juzgado que el juez semántico sirve, viaja sin
// marcador. (Medido: el juez léxico de esta batería, sin
// contexto semántico, injerta un marcador en toda frase
// sustantiva que conserva, así que el material de la cura
// se compone sobre la corrida real, como las unidades de
// los recibos de esta misma batería.)
const UNCITED = "Roman aqueducts crossed a valley on an arcade of stone arches that carried the channel.";
const CITED_CLAIMS = [CLAIM_A, CLAIM_B, CLAIM_C, CLAIM_D, CLAIM_E];
const ALL_CLAIMS = [...CITED_CLAIMS, UNCITED];

const script = vi.hoisted(() => ({ synthPrompts: [] as string[] }));
vi.mock("../inference/LlamaEngine.js", () => ({
  llamaEngine: {
    hasEmbeddedChatTemplate: () => true,
    countTokens: (text: string) => Math.max(1, Math.round(text.length / 4)),
    generate: async (args: { prompt?: string; messages?: unknown }) => {
      const p = args.prompt ?? JSON.stringify(args.messages ?? "");
      if (p.includes("You are reviewing the perspectives")) {
        return JSON.stringify({ conflicts: [], duplicates: [], gaps: [] });
      }
      if (p.includes("synthesizing multiple research perspectives")) {
        script.synthPrompts.push(p);
        return ANSWER;
      }
      if (p.includes(SQ_SLOPE)) {
        return "The Aqua Claudia carried water across the valleys on tall arches [1]. Gravity kept the water moving along a gentle slope [1].";
      }
      if (p.includes(SQ_ARCADE)) {
        return "An arcade of stone arches carried the channel across a valley [1]. The channel was inspected in March 1849 and repaired in 1903 [1]. The arcade was extended in 1750 [1].";
      }
      throw new Error("prompt no guionado en la batería de estilos");
    },
  },
}));

vi.mock("../rag/retrieve.js", () => ({
  retrieve: async (q: string) => {
    if (q === SQ_SLOPE) return [AQ];
    if (q === SQ_ARCADE) return [ARC];
    return [];
  },
}));

vi.mock("../rag/semanticContext.js", () => ({
  buildJudgeSemanticContext: async () => null,
}));

import { runDeepResearch, type ResearchResult } from "./orchestrator.js";
import { buildClaimReceipt, citedClaims, renderReportStyle, renderRunReceipt, reportClaims, type RunReceipt } from "./researchReport.js";

async function runOnce(extra: Record<string, unknown> = {}): Promise<ResearchResult> {
  script.synthPrompts = [];
  return runDeepResearch("How did Roman aqueducts carry water across valleys?", undefined, undefined, 3000, undefined, undefined, undefined, "en", {
    plan: { subQuestions: [SQ_SLOPE, SQ_ARCADE], scope: "both" },
    contrast: true,
    ...extra,
  });
}

describe("los cuatro estilos sobre el mismo material", () => {
  // Reescrito por la cura 8 de la ronda 8: el conjunto
  // igualado es el de las afirmaciones (las citadas más
  // las sustantivas sin cita que el juez conservó), y el
  // recibo sigue igualando solo las citadas.
  it("las mismas afirmaciones con las mismas citas aparecen en las cuatro formas", async () => {
    const result = await runOnce();
    expect(citedClaims(result.answer).map((c) => c.claim)).toEqual(CITED_CLAIMS);
    const material = { ...result, answer: `${result.answer} ${UNCITED}` };
    expect(reportClaims(material.answer).map((c) => c.claim)).toEqual(ALL_CLAIMS);
    for (const style of ["completo", "ejecutivo", "comparativo", "cronologico"] as const) {
      const rendered = renderReportStyle(material, style, "en");
      for (const claim of ALL_CLAIMS) {
        expect(rendered, `${style} perdió la afirmación «${claim}»`).toContain(claim);
      }
    }
  });

  it("la afirmación sin cita que el juez conservó llega a las tres formas compuestas (cura 8 de la ronda 8)", async () => {
    const result = await runOnce();
    const material = { ...result, answer: `${result.answer} ${UNCITED}` };
    expect(renderReportStyle(material, "ejecutivo", "en")).toContain(`- ${UNCITED}`);
    expect(renderReportStyle(material, "comparativo", "en")).toContain(UNCITED);
    expect(renderReportStyle(material, "cronologico", "en")).toContain(UNCITED);
  });

  it("en el Comparativo, la sin cita cae en el grupo de resto, no bajo una perspectiva (cura 8)", async () => {
    const result = await runOnce();
    const material = { ...result, answer: `${result.answer} ${UNCITED}` };
    const comparativo = renderReportStyle(material, "comparativo", "en");
    // El grupo de resto es su propio bloque de viñetas, sin
    // el encabezado de ninguna subpregunta encima.
    expect(comparativo.split("\n\n")).toContain(`- ${UNCITED}`);
  });

  it("guarda: el recibo por afirmación no adopta la sin cita: trae solo las citadas, como hoy (cura 8)", async () => {
    const result = await runOnce();
    const material = { ...result, answer: `${result.answer} ${UNCITED}` };
    expect(buildClaimReceipt(material).map((c) => c.claim)).toEqual(CITED_CLAIMS);
    expect(result.receipt?.claims.map((c) => c.claim)).toEqual(CITED_CLAIMS);
  });

  it("guarda: el andamiaje no se hace viñeta y el bloque de huecos se añade igual en las cuatro formas (cura 8)", async () => {
    const result = await runOnce();
    const material = { ...result, answer: `${result.answer} ${UNCITED} In summary.`, gapsDeclared: ["valleys"] };
    const ejecutivo = renderReportStyle(material, "ejecutivo", "en");
    expect(ejecutivo).not.toContain("- In summary.");
    for (const style of ["completo", "ejecutivo", "comparativo", "cronologico"] as const) {
      expect(renderReportStyle(material, style, "en")).toContain("- valleys");
    }
  });

  it("el cronológico ordena por fecha y el ejecutivo conserva el orden del informe", async () => {
    const result = await runOnce();
    const chrono = renderReportStyle(result, "cronologico", "en");
    expect(chrono.indexOf(CLAIM_E)).toBeLessThan(chrono.indexOf(CLAIM_D));
    expect(chrono).toContain("Claims without a date in the sources");
    const exec = renderReportStyle(result, "ejecutivo", "en");
    expect(exec.indexOf(CLAIM_D)).toBeLessThan(exec.indexOf(CLAIM_E));
  });

  it("el comparativo agrupa por perspectiva con sus subpreguntas como ejes", async () => {
    const result = await runOnce();
    const comp = renderReportStyle(result, "comparativo", "en");
    expect(comp).toContain(SQ_SLOPE);
    expect(comp).toContain(SQ_ARCADE);
    expect(comp.indexOf(CLAIM_A)).toBeGreaterThan(comp.indexOf(SQ_SLOPE));
    expect(comp.indexOf(CLAIM_C)).toBeGreaterThan(comp.indexOf(SQ_ARCADE));
  });

  it("la instrucción de estilo llega a la síntesis; el estilo por defecto no añade nada", async () => {
    await runOnce({ style: "ejecutivo" });
    expect(script.synthPrompts[0]).toContain("executive brief");
    const plain = await runOnce();
    expect(plain.style).toBe("completo");
    expect(script.synthPrompts[0]).not.toContain("executive brief");
  });
});

describe("los dos recibos", () => {
  it("cada afirmación del informe tiene su entrada, resuelta hasta el fragmento", async () => {
    const result = await runOnce();
    const claims = result.receipt?.claims ?? [];
    expect(claims.map((c) => c.claim)).toEqual(CITED_CLAIMS);
    expect(claims[0].citations).toEqual([
      { n: 1, chunkId: "aq", docId: "doc-aq", title: "Roman aqueducts" },
    ]);
    expect(claims[2].citations[0].chunkId).toBe("arc");
    expect(claims[2].citations[0].title).toBe("Roman aqueduct arcades");
    // Cada cita del recibo resuelve a un fragmento servido.
    const served = new Set(result.citations.map((c) => c.chunkId));
    for (const entry of claims) {
      for (const ref of entry.citations) expect(served.has(ref.chunkId)).toBe(true);
    }
  });

  it("la ref buena lleva su número aunque un marcador imposible la preceda (cura 10 de la ronda 8)", () => {
    const entries = buildClaimReceipt({
      answer:
        "The channel was inspected in March 1849 [99] and repaired in 1903 [2].",
      citations: [AQ, ARC] as never,
    });
    // El emparejado va antes del filtro: la única ref que
    // resuelve es la del [2], y sale etiquetada con su 2,
    // no con el 99 que la precedía en la frase.
    expect(entries).toHaveLength(1);
    expect(entries[0].citations).toEqual([
      { n: 2, chunkId: "arc", docId: "doc-arc", title: "Roman aqueduct arcades" },
    ]);
  });

  it("guarda: con solo marcadores válidos, las refs salen como hoy, con sus números y en su orden (cura 10)", () => {
    const entries = buildClaimReceipt({
      answer: `${CLAIM_A} ${CLAIM_C}`,
      citations: [AQ, ARC] as never,
    });
    expect(entries.map((e) => e.citations)).toEqual([
      [{ n: 1, chunkId: "aq", docId: "doc-aq", title: "Roman aqueducts" }],
      [{ n: 2, chunkId: "arc", docId: "doc-arc", title: "Roman aqueduct arcades" }],
    ]);
  });

  it("la línea de modelos anteriores se pinta solo cuando la lista no está vacía (cura 5 de la ronda 8)", () => {
    const makeRun = (priorModels: string[]): RunReceipt => ({
      model: "modelo-b",
      priorModels,
      style: "completo",
      stages: [],
      totalMs: 0,
      totalTokens: 0,
      rateTokPerSec: null,
      passes: [],
      finalJudge: null,
      judgeMs: 0,
      fragmentsConsulted: 0,
      contrast: null,
      gapRoundUsed: false,
      gapsDeclared: [],
    });
    const withPrior = renderRunReceipt(makeRun(["modelo-a"]), "es");
    expect(withPrior).toContain("También trabajó en esta corrida: modelo-a");
    const without = renderRunReceipt(makeRun([]), "es");
    expect(without).not.toContain("También trabajó");
  });

  const makeRunWithContrast = (
    contrast: RunReceipt["contrast"],
  ): RunReceipt => ({
    model: "modelo-a",
    priorModels: [],
    style: "completo",
    stages: [],
    totalMs: 0,
    totalTokens: 0,
    rateTokPerSec: null,
    passes: [],
    finalJudge: null,
    judgeMs: 0,
    fragmentsConsulted: 0,
    contrast,
    gapRoundUsed: false,
    gapsDeclared: [],
  });

  it("el fallo del contraste se dice en el documento, en español y en inglés, y no trae línea de conteos (cura 7 de la ronda 8)", () => {
    const run = makeRunWithContrast({ conflicts: 0, duplicates: 0, gaps: 0, failed: true });
    const es = renderRunReceipt(run, "es");
    expect(es).toContain("Contraste: no se pudo completar");
    expect(es).not.toContain("conflictos");
    const en = renderRunReceipt(run, "en");
    expect(en).toContain("Contrast: could not be completed");
    expect(en).not.toContain("conflicts");
  });

  it("guarda: el contraste sano pinta su línea de conteos con los tres números y ninguna de fallo (cura 7)", () => {
    const run = makeRunWithContrast({ conflicts: 1, duplicates: 2, gaps: 3, failed: false });
    const es = renderRunReceipt(run, "es");
    expect(es).toContain("Contraste: 1 conflictos · 2 duplicados · 3 huecos");
    expect(es).not.toContain("no se pudo completar");
  });

  it("guarda: la corrida sin contraste no trae línea alguna de contraste, como hoy (cura 7)", () => {
    const es = renderRunReceipt(makeRunWithContrast(null), "es");
    expect(es).not.toContain("Contraste");
  });

  it("el recibo de corrida trae etapas, pasadas con veredicto, juez final y conteos", async () => {
    const result = await runOnce();
    const run = result.receipt?.run;
    expect(run).toBeDefined();
    expect(run!.stages.map((s) => s.stage)).toEqual([
      "decompose",
      "pass",
      "pass",
      "contrast",
      "synthesis",
    ]);
    expect(run!.passes).toHaveLength(2);
    expect(run!.passes[0].verdict?.status).toBe("supported");
    expect(run!.finalJudge).toEqual({ kept: 5, removed: 0 });
    expect(run!.fragmentsConsulted).toBe(2);
    expect(run!.style).toBe("completo");
  });
});
