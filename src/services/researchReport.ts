/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * researchReport.ts — E10 (paso 5): los estilos de informe y
 * los dos recibos de una corrida de investigación.
 *
 * Los cuatro estilos (Completo, Ejecutivo, Comparativo,
 * Cronológico) son cuatro formas de leer EL MISMO material
 * juzgado: las afirmaciones que el juez final conservó en
 * la respuesta servida — las que llevan cita y las
 * sustantivas sin cita, con la regla de sustancia del
 * propio juez (tres o más términos de contenido); el
 * andamiaje no es lo afirmado y ninguna forma lo convierte
 * en viñetas. El estilo cambia la forma, nunca lo afirmado
 * ni sus citas — por construcción, porque las cuatro formas
 * se componen desde el mismo conjunto de afirmaciones
 * (reportClaims), y por batería, que lo cobra extrayendo
 * el conjunto de cada forma y comparándolo. (Cura 8 de la
 * ronda 8: antes las formas compuestas se componían solo
 * de las frases con cita, y una afirmación sustantiva que
 * el juez conservó sin marcador desaparecía al cambiar de
 * forma sin que nada lo declarara.)
 *
 * Los recibos son datos antes que texto: el recibo por
 * afirmación (cada afirmación CON CITA con su fragmento,
 * su documento y su paquete: por definición solo puede
 * llevar afirmaciones que resuelven un fragmento) es el
 * que la superficie navega (una afirmación abre su
 * fragmento), y el recibo de corrida (modelo, etapas con
 * su tiempo y sus tokens, veredictos por pasada, juez
 * final, huecos declarados) es el que el informe guardado
 * lleva entero.
 */
import { splitSentences } from "../rag/grounding.js";
import { contentTermsOf } from "./researchPlan.js";
import type { GateLang } from "../routing/emergencyGate.js";
import type {
  ResearchContrast,
  ResearchStageStat,
  ResearchStyle,
  ResearchSubResult,
  ResearchVerdict,
} from "./orchestrator.js";
import type { RetrievedChunk } from "../rag/retrieve.js";

/** El material juzgado de una corrida, en la forma que los recibos leen. */
export interface ReportMaterial {
  answer: string;
  citations: RetrievedChunk[];
  subResults?: ResearchSubResult[];
  judge?: {
    perPass: { kept: number; removed: number }[];
    finalKept: number;
    finalRemoved: number;
    judgeMs: number;
  };
  stats?: { stages: ResearchStageStat[]; totalTokens: number; rateTokPerSec: number };
  executedPlan?: { subQuestion: string; sourceCount: number; state: string }[];
  contrast?: ResearchContrast;
  gapsDeclared?: string[];
  gapRoundUsed?: boolean;
  /** Los ids de fragmento de cada pasada, en su orden (para el Comparativo). */
  passChunkIds?: string[][];
  style?: ResearchStyle;
  /**
   * Cura 5 de la ronda 8: las claves de modelo que han
   * trabajado en la corrida, en orden de primera aparición
   * (la corrida puede abarcar dos días y dos modelos).
   */
  modelKeys?: string[];
}

export interface ClaimCitationRef {
  /** El número de cita tal como se sirve en el informe ([n]). */
  n: number;
  chunkId: string;
  docId: string;
  title: string;
}

export interface ClaimReceiptEntry {
  claim: string;
  citations: ClaimCitationRef[];
}

export interface RunReceipt {
  model: string | null;
  /**
   * Cura 5 de la ronda 8: los modelos que trabajaron en la
   * corrida antes que el del cierre (una corrida reanudada
   * puede haber corrido su primer día con otro modelo).
   * Vacía cuando un solo modelo hizo la corrida entera.
   */
  priorModels: string[];
  style: ResearchStyle;
  stages: ResearchStageStat[];
  totalMs: number;
  totalTokens: number;
  rateTokPerSec: number | null;
  passes: { subQuestion: string; sourceCount: number; verdict?: ResearchVerdict }[];
  finalJudge: { kept: number; removed: number } | null;
  judgeMs: number;
  fragmentsConsulted: number;
  contrast: { conflicts: number; duplicates: number; gaps: number; failed: boolean } | null;
  gapRoundUsed: boolean;
  gapsDeclared: string[];
}

export interface ResearchReceipt {
  claims: ClaimReceiptEntry[];
  run: RunReceipt;
}

/** Las frases de la respuesta que llevan cita: las afirmaciones del informe. */
export function citedClaims(answer: string): { claim: string; numbers: number[] }[] {
  return splitSentences(answer)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((claim) => ({
      claim,
      numbers: [...claim.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])),
    }))
    .filter((c) => c.numbers.length > 0);
}

/**
 * Cura 8 de la ronda 8: las afirmaciones de la respuesta,
 * con la definición del propio juez final: las frases que
 * llevan marcador, más las que sin marcador tienen
 * sustancia (tres o más términos de contenido, medidos con
 * contentTermsOf, la regla de su única casa). El andamiaje
 * (encabezados, cierres, conectivas) no entra: es forma, y
 * la forma es lo que el estilo gobierna. Es la materia de
 * las formas compuestas; el recibo por afirmación sigue
 * componiéndose de citedClaims, que por definición solo
 * resuelve fragmentos.
 */
export function reportClaims(answer: string): { claim: string; numbers: number[] }[] {
  return splitSentences(answer)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((claim) => ({
      claim,
      numbers: [...claim.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])),
    }))
    .filter((c) => c.numbers.length > 0 || contentTermsOf(c.claim).size >= 3);
}

/** El recibo por afirmación: afirmación → fragmento → documento/paquete. */
export function buildClaimReceipt(material: ReportMaterial): ClaimReceiptEntry[] {
  return citedClaims(material.answer).map(({ claim, numbers }) => ({
    claim,
    // Cura 10 de la ronda 8: cada número se empareja con su
    // fragmento ANTES de filtrar, y la ref superviviente se
    // etiqueta con su propio número. Emparejar tras el
    // filtro desalineaba la etiqueta: una ref buena tras un
    // marcador que no resuelve salía nombrada con el número
    // falso.
    citations: numbers
      .map((n) => ({ n, chunk: material.citations[n - 1] }))
      .filter((p): p is { n: number; chunk: RetrievedChunk } => Boolean(p.chunk))
      .map(({ n, chunk }) => ({
        n,
        chunkId: chunk.chunkId,
        docId: chunk.docId,
        title: chunk.title,
      })),
  }));
}

/** El recibo de la corrida entera. */
export function buildRunReceipt(material: ReportMaterial, modelKey: string | null): RunReceipt {
  const stages = material.stats?.stages ?? [];
  return {
    model: modelKey,
    // Los anteriores son las claves de la corrida menos la
    // del modelo del cierre, en su orden de aparición.
    priorModels: (material.modelKeys ?? []).filter((k) => k !== modelKey),
    style: material.style ?? "completo",
    stages,
    totalMs: stages.reduce((n, s) => n + s.ms, 0),
    totalTokens: material.stats?.totalTokens ?? 0,
    rateTokPerSec: material.stats?.rateTokPerSec ?? null,
    passes: (material.subResults ?? []).map((r) => ({
      subQuestion: r.subQuestion,
      sourceCount: r.sourceCount,
      verdict: r.verdict,
    })),
    finalJudge: material.judge
      ? { kept: material.judge.finalKept, removed: material.judge.finalRemoved }
      : null,
    judgeMs: material.judge?.judgeMs ?? 0,
    fragmentsConsulted: (material.subResults ?? []).reduce((n, r) => n + r.sourceCount, 0),
    contrast: material.contrast
      ? {
          conflicts: material.contrast.conflicts.length,
          duplicates: material.contrast.duplicates.length,
          gaps: material.contrast.gaps.length,
          failed: material.contrast.failed === true,
        }
      : null,
    gapRoundUsed: material.gapRoundUsed === true,
    gapsDeclared: material.gapsDeclared ?? [],
  };
}

export function buildResearchReceipt(material: ReportMaterial, modelKey: string | null): ResearchReceipt {
  return { claims: buildClaimReceipt(material), run: buildRunReceipt(material, modelKey) };
}

// ---------------------------------------------------------------------
// Las cuatro formas de leer la misma corrida
// ---------------------------------------------------------------------

const REPORT_TEXT: Record<
  GateLang,
  {
    sources: string;
    declaredGaps: string;
    agreements: string;
    disagreements: string;
    timeline: string;
    undated: string;
  }
> = {
  en: {
    sources: "Sources",
    declaredGaps: "What the local sources do not cover",
    agreements: "Where the perspectives agree",
    disagreements: "Where the perspectives disagree",
    timeline: "Timeline",
    undated: "Claims without a date in the sources",
  },
  es: {
    sources: "Fuentes",
    declaredGaps: "Lo que las fuentes locales no cubren",
    agreements: "Donde las perspectivas coinciden",
    disagreements: "Donde las perspectivas se contradicen",
    timeline: "Línea de tiempo",
    undated: "Afirmaciones sin fecha en las fuentes",
  },
  pt: {
    sources: "Fontes",
    declaredGaps: "O que as fontes locais não cobrem",
    agreements: "Onde as perspectivas coincidem",
    disagreements: "Onde as perspectivas se contradizem",
    timeline: "Linha do tempo",
    undated: "Afirmações sem data nas fontes",
  },
};

const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7,
  august: 8, september: 9, october: 10, november: 11, december: 12,
  enero: 1, febrero: 2, marzo: 3, abril: 4, junio: 6, julio: 7,
  agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
  janeiro: 1, fevereiro: 2, março: 3, maio: 5, junho: 6, julho: 7,
  setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
};

/** La clave de orden cronológico de una afirmación, o null si no trae fecha. */
export function claimDateKey(claim: string): [number, number, number] | null {
  const numeric = claim.match(/\b(\d{1,2})\/(\d{1,2})\/((?:1[0-9]{3})|(?:20[0-9]{2}))\b/);
  if (numeric) return [Number(numeric[3]), Number(numeric[2]), Number(numeric[1])];
  const yearMatch = claim.match(/\b((?:1[0-9]{3})|(?:20[0-9]{2}))\b/);
  if (!yearMatch) return null;
  const year = Number(yearMatch[1]);
  const lower = claim.toLowerCase();
  let month = 0;
  for (const [name, idx] of Object.entries(MONTHS)) {
    if (lower.includes(name)) {
      month = idx;
      break;
    }
  }
  return [year, month, 0];
}

/**
 * Una corrida en el estilo pedido. Las cuatro formas llevan
 * las mismas afirmaciones con las mismas citas: Completo es
 * la respuesta entera y las compuestas se componen desde
 * las afirmaciones que el juez conservó (reportClaims).
 */
export function renderReportStyle(
  material: ReportMaterial,
  style: ResearchStyle,
  lang: GateLang = "en",
): string {
  const txt = REPORT_TEXT[lang];
  const claims = reportClaims(material.answer);
  const gaps = material.gapsDeclared ?? [];
  const gapsBlock =
    gaps.length > 0 ? `\n\n${txt.declaredGaps}:\n${gaps.map((g) => `- ${g}`).join("\n")}` : "";
  switch (style) {
    case "completo": {
      const sources =
        material.citations.length > 0
          ? `\n\n${txt.sources}:\n${material.citations.map((c, i) => `[${i + 1}] ${c.title}`).join("\n")}`
          : "";
      return `${material.answer}${gapsBlock}${sources}`;
    }
    case "ejecutivo": {
      const bullets = claims.map((c) => `- ${c.claim}`).join("\n");
      return `${bullets}${gapsBlock}`;
    }
    case "comparativo": {
      const passes = material.executedPlan ?? material.subResults ?? [];
      const passIds = material.passChunkIds ?? [];
      const byPass = new Map<number, string[]>();
      const rest: string[] = [];
      for (const { claim, numbers } of claims) {
        const chunkIds = numbers
          .map((n) => material.citations[n - 1]?.chunkId)
          .filter((x): x is string => Boolean(x));
        const idx = passIds.findIndex((ids) => chunkIds.some((id) => ids.includes(id)));
        if (idx >= 0) byPass.set(idx, [...(byPass.get(idx) ?? []), claim]);
        else rest.push(claim);
      }
      const parts: string[] = [];
      passes.forEach((p, i) => {
        const list = byPass.get(i);
        if (list && list.length > 0) parts.push(`${p.subQuestion}\n${list.map((c) => `- ${c}`).join("\n")}`);
      });
      if (rest.length > 0) parts.push(rest.map((c) => `- ${c}`).join("\n"));
      const contrast = material.contrast;
      if (contrast && !contrast.failed) {
        if (contrast.duplicates.length > 0) {
          parts.push(`${txt.agreements}:\n${contrast.duplicates.map((d) => `- ${d.note}`).join("\n")}`);
        }
        if (contrast.conflicts.length > 0) {
          parts.push(`${txt.disagreements}:\n${contrast.conflicts.map((c) => `- ${c.note}`).join("\n")}`);
        }
      }
      return `${parts.join("\n\n")}${gapsBlock}`;
    }
    case "cronologico": {
      const dated: { key: [number, number, number]; claim: string }[] = [];
      const undated: string[] = [];
      for (const { claim } of claims) {
        const key = claimDateKey(claim);
        if (key) dated.push({ key, claim });
        else undated.push(claim);
      }
      dated.sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || a.key[2] - b.key[2]);
      const parts: string[] = [];
      if (dated.length > 0) {
        parts.push(`${txt.timeline}:\n${dated.map((d) => `- ${d.claim}`).join("\n")}`);
      }
      if (undated.length > 0) {
        parts.push(`${txt.undated}:\n${undated.map((c) => `- ${c}`).join("\n")}`);
      }
      return `${parts.join("\n\n")}${gapsBlock}`;
    }
  }
}

/** El recibo de corrida en texto, para el documento guardado y la exportación. */
export function renderRunReceipt(run: RunReceipt, lang: GateLang = "en"): string {
  const labels: Record<GateLang, { model: string; priorModels: string; style: string; stages: string; passes: string; finalJudge: string; fragments: string; gaps: string; contrast: string; contrastFailed: string; conflicts: string; duplicates: string; contrastGaps: string }> = {
    en: { model: "Model", priorModels: "Also worked on this run", style: "Style", stages: "Stages", passes: "Passes", finalJudge: "Final judge", fragments: "Fragments consulted", gaps: "Declared gaps", contrast: "Contrast", contrastFailed: "Contrast: could not be completed", conflicts: "conflicts", duplicates: "duplicates", contrastGaps: "gaps" },
    es: { model: "Modelo", priorModels: "También trabajó en esta corrida", style: "Estilo", stages: "Etapas", passes: "Pasadas", finalJudge: "Juez final", fragments: "Fragmentos consultados", gaps: "Huecos declarados", contrast: "Contraste", contrastFailed: "Contraste: no se pudo completar", conflicts: "conflictos", duplicates: "duplicados", contrastGaps: "huecos" },
    pt: { model: "Modelo", priorModels: "Também trabalhou nesta corrida", style: "Estilo", stages: "Etapas", passes: "Passagens", finalJudge: "Juiz final", fragments: "Fragmentos consultados", gaps: "Lacunas declaradas", contrast: "Contraste", contrastFailed: "Contraste: não pôde ser concluído", conflicts: "conflitos", duplicates: "duplicados", contrastGaps: "lacunas" },
  };
  const t = labels[lang];
  const lines: string[] = [
    `${t.model}: ${run.model ?? "—"}`,
    // Cura 5 de la ronda 8: la línea de los modelos
    // anteriores solo se pinta cuando la lista no está
    // vacía; una corrida de un día y un modelo no la lleva.
    // Los recibos guardados antes de la cura no traen la
    // lista: leen como vacía, no rompen el documento.
    ...((run.priorModels ?? []).length > 0 ? [`${t.priorModels}: ${(run.priorModels ?? []).join(" · ")}`] : []),
    `${t.style}: ${run.style}`,
    `${t.fragments}: ${run.fragmentsConsulted}`,
    `${t.stages}:`,
    ...run.stages.map((s) => `- ${s.stage}: ${s.ms} ms · ${s.tokens} tokens`),
    `${t.passes}:`,
    ...run.passes.map(
      (p) =>
        `- ${p.subQuestion} · ${p.sourceCount} · ${p.verdict ? p.verdict.status : "—"}`,
    ),
  ];
  if (run.finalJudge) {
    lines.push(`${t.finalJudge}: ${run.finalJudge.kept} / ${run.finalJudge.removed}`);
  }
  // Cura 7 de la ronda 8: el contraste se pinta en el
  // documento, con sus conteos o con su fallo: una corrida
  // sin su pasada de contraste no se presenta idéntica a
  // la que la tuvo. Sin contraste en la corrida, ninguna
  // línea: no había contraste que declarar.
  if (run.contrast) {
    lines.push(
      run.contrast.failed
        ? t.contrastFailed
        : `${t.contrast}: ${run.contrast.conflicts} ${t.conflicts} · ${run.contrast.duplicates} ${t.duplicates} · ${run.contrast.gaps} ${t.contrastGaps}`,
    );
  }
  if (run.gapsDeclared.length > 0) {
    lines.push(`${t.gaps}:`);
    lines.push(...run.gapsDeclared.map((g) => `- ${g}`));
  }
  return lines.join("\n");
}
