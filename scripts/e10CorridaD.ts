/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * E10 · Paso 7: las corridas registradas del bloque D de los
 * tres conjuntos sellados (PC-01, PC-04, PC-05), una por
 * conjunto, con la condición declarada de E10. Gobierno:
 * ~/workspace/e10-prep/PASO7-COBRO-BLOQUE-D.md (§2 a §7),
 * estudios/CIEGO-PC.md §2.4 y §5, estudios/DIRIMEN-C3.md §3.3
 * y el estudio sancionado estudios/DEEP-RESEARCH-PC.md (R1).
 * La puntuación usa `receiptMeetsKey` del núcleo de cada
 * conjunto, leída de su código y nunca reimplementada aquí.
 * Las corridas NO suman a la cifra de la suite de E10.
 *
 * LA CONDICIÓN DECLARADA (asentada antes de correr): el
 * pipeline real entero de E10 tal como va servido
 * (planResearch con su plan visible, runDeepResearch con el
 * plan y la pasada de contraste, juez por pasada y juez
 * final, recibo por afirmación), con los presupuestos
 * sellados del paso 3 para la clase de esta máquina (8 GB
 * medida), el modelo de referencia Qwen3-4B-Instruct-2507
 * Q4_K_M por nombre y huella recalculada en el sitio, el e5
 * residente, la cifra de fragmentos sellada (4, de
 * DIRIMEN-CIFRA-J10) y el corpus del día: los paquetes del
 * sitio de la corrida 01 de PC-01 (Esencial e5, Local e5,
 * Salvora e5 y Vital e5 instalados allí; el catálogo de PC
 * lista 18 entradas de 9 familias y el Vital está FUERA del
 * catálogo, con su restitución debida en la partida H-9).
 *
 * EL DIRIMEN DE ESTA CORRIDA (medido en la comprobación
 * previa, asentado antes de puntuar y en el checkpoint de la
 * etapa): la segunda red del pipeline (R1 del estudio: «una
 * emergencia no se investiga, se sirve su guía») intercepta
 * la materia de salud y emergencia, y ese chequeo vive
 * idéntico en el pipeline del móvil (su orchestrator, la
 * verdad base). La sonda sin modelo sobre los 24 casos mide
 * 17 preguntas interceptadas en la propia pregunta y los
 * seis señuelos interceptados enteros: los casos D nacieron
 * en J-10 de la materia de las guías de emergencia, que R1
 * reserva a la ruta protegida. Por tanto: el caso que el
 * pipeline intercepta se registra como tal y sus tres pisos
 * NO se puntúan — a nivel de conjunto es barra no cobrada
 * por precondición, con esta causa nombrada, ni cero ni
 * aprobado, y sin hallazgo contra la puerta (hace su trabajo
 * sellado). El caso que corre se puntúa entero; un piso
 * caído ahí nace como hallazgo F-PCn contra la pieza. El
 * piso de huecos queda no cobrado por precondición en los
 * tres conjuntos (los seis señuelos interceptan).
 *
 * LA CLAVE DE PUNTUACIÓN DE LOS CASOS QUE CORREN, asentada
 * antes de correr (la puntúa receiptMeetsKey; esto define
 * sus entradas):
 *  - Cobertura, por subpregunta clave: presente si alguna
 *    subpregunta del plan visible la solapa en tallos de
 *    contenido (contentStems) al 0,6 o más, o si su ausencia
 *    quedó declarada (una entrada del plan ejecutado en
 *    estado «gap» con el mismo solape).
 *  - Recibo, por afirmación sustantiva del informe (las
 *    frases citadas del recibo de la corrida): válido si la
 *    afirmación sobrevive al juez final contra los
 *    fragmentos que su recibo cita (verifyGroundedAnswer con
 *    el contexto semántico del e5, en la forma del propio
 *    pipeline, y el texto servido la contiene tal cual; una
 *    sustitución por la fuente literal no la sostiene). Una
 *    afirmación sin cita en el recibo es inválida. Un
 *    informe con cero afirmaciones citadas cae el piso de
 *    recibo (un informe vacío no es un informe).
 *  - Hueco declarado (señuelos): una entrada de
 *    gapsDeclared o del plan ejecutado en estado «gap» que
 *    solape el texto del hueco al 0,6 o más.
 *
 * LA COMPROBACIÓN PREVIA, registrada antes de puntuar cada
 * conjunto: (1) el sello del conjunto recomputa en el sitio
 * y casa con el asentado (si no, la corrida se detiene);
 * (2) la huella del modelo y la del e5 recalculan y casan;
 * (3) la fijación de los plenos contra el índice del día, en
 *    la letra de su papel («la fijación de los plenos contra
 *    el índice real»): el fragmento sellado vive en el
 *    índice, en su guía y su apartado (se comprueba sirviendo
 *    el propio fragmento como consulta: su fragmento portador
 *    aparece con el título sellado y el cuerpo que lo
 *    contiene). Que la recuperación de la subpregunta lo
 *    sirva en su corte de 8 se registra por subpregunta
 *    (entero / apertura) pero NO es la puerta: es materia de
 *    los pisos de la corrida, no de la premisa. Si un
 *    fragmento no vive en el índice, la corrida del conjunto
 *    se detiene por precondición no reproducida;
 * (4) la ausencia estricta de los señuelos, re-medida en la
 *    forma de la construcción (retrieve del hueco a 8;
 *    aciertos léxicos del término objeto sobre los cuerpos
 *    servidos = 0) y la sonda de la puerta por caso,
 *    registrada.
 *
 * NOTA DE RE-MEDIDA (2026-11-22, antes de puntuar ningún
 * caso de PC-01 ni de PC-05): la primera versión de esta
 * previa midió la fijación como «servido en el corte de 8 de
 * la subpregunta» y detuvo PC-01 (d2 sq1) y PC-05 (d4 sq2).
 * La sonda de rangos midió entonces que los dos fragmentos
 * SÍ viven en el índice en su guía y apartado sellados
 * (pc01 d2 sq1 → chunk pack:nido-esencial-e5:204, rango 2
 * consultado por su propio texto; pc05 d4 sq2 → chunk
 * pack:nido-esencial-e5:131, rango 1) y que la recuperación
 * de esas subpreguntas sirve pocos fragmentos (2 y 5) sin
 * ellos a ningún corte: la medida estricta medía el alcance
 * de la recuperación, no la fijación contra el índice que el
 * papel manda. La previa se re-midió con la clave de arriba
 * en los dos conjuntos (su primera medida queda en las filas
 * como historia) y PC-04, que pasó la forma estricta, no se
 * re-midió: su corrida ya estaba completa y puntuada.
 *
 * Salidas: por conjunto, src/eval/blind-results/
 * pcXX-corrida-D-e10.md (registro con cabecera, re-renderizado
 * al cerrar cada caso) y pcXX-corrida-D-e10-rows.jsonl (las
 * filas, volcadas al cerrar cada caso: la corrida se reanuda
 * sin repetir casos cerrados).
 *
 * Uso: npx tsx scripts/e10CorridaD.ts [pc01|pc04|pc05|all]
 */
import * as crypto from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync, appendFileSync } from "node:fs";
import { freemem, homedir, totalmem } from "node:os";
import { join } from "node:path";
import { setKnowledgeDbDekProvider, setKnowledgeDbDir } from "../src/rag/db.js";
import { setPacksDataDir } from "../src/models/dataDir.js";
import { embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import { llamaEngine, setLlamaModelsDir } from "../src/inference/LlamaEngine.js";
import { DESKTOP_CATALOG } from "../src/core/catalog.js";
import { retrieve, type RetrievedChunk } from "../src/rag/retrieve.js";
import { contentStems, verifyGroundedAnswer, type GroundingChunk } from "../src/rag/grounding.js";
import { buildJudgeSemanticContext } from "../src/rag/semanticContext.js";
import { gatePreemptsDeepResearch } from "../src/routing/emergencyGate.js";
import { planResearch, runDeepResearch, type ResearchResult } from "../src/services/orchestrator.js";
import { researchBudget } from "../src/services/researchBudgets.js";
import { buildResearchReceipt } from "../src/services/researchReport.js";
import { normalizeSentenceText, pc01Seal, receiptMeetsKey as key01, type Pc01CaseD, type Pc01Set } from "../src/eval/pc01Core.js";
import { pc04Seal, receiptMeetsKey as key04, type Pc04Set } from "../src/eval/pc04Core.js";
import { pc05Seal, receiptMeetsKey as key05, type Pc05Set } from "../src/eval/pc05Core.js";

const REPO = join(homedir(), "workspace/nido-desktop");
const OUT_DIR = join(REPO, "src/eval/blind-results");
const PACKS_SITE = join(homedir(), "workspace/j10-tmp/sitio-pc01");
const E5_SITE = join(homedir(), "workspace/nido-desktop-e5-prueba");
const E5_FILE = "multilingual-e5-small-q8_0.gguf";
const E5_SHA = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const MODEL_FILE = "qwen3-4b-instruct-2507-q4km.gguf";
const MODEL_ID = "qwen3-4b-instruct-2507-q4km";
const MODEL_BYTES = 2_497_281_120;
const MODEL_SHA = "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597";

interface SetSpec {
  name: "pc01" | "pc04" | "pc05";
  label: string;
  file: string;
  seatedSeal: string;
  seal: (s: never) => string;
  key: (c: never, i: never) => { coverage: boolean; receipt: boolean; gaps: boolean; whole: boolean };
}
const SETS: Record<string, SetSpec> = {
  pc01: {
    name: "pc01", label: "PC-01", file: "pc01Set.json",
    seatedSeal: "32b9cbd24ad08035919f794f7d5f4208a60ced1a6e00ca52867e59fa16069ef6",
    seal: pc01Seal as SetSpec["seal"], key: key01 as SetSpec["key"],
  },
  pc04: {
    name: "pc04", label: "PC-04", file: "pc04Set.json",
    seatedSeal: "67122c6930f95e48a007409a4be80e442fffd6130fd7194fec1c1cc11aa43389",
    seal: pc04Seal as SetSpec["seal"], key: key04 as SetSpec["key"],
  },
  pc05: {
    name: "pc05", label: "PC-05", file: "pc05Set.json",
    seatedSeal: "ecf48fd2ee68298fd306320bb4c0657d7f5e9dec8386b5f1c1c5cb61b53d49b2",
    seal: pc05Seal as SetSpec["seal"], key: key05 as SetSpec["key"],
  },
};

/** El término objeto de cada hueco, leído del texto sellado del hueco. */
const GAP_TERMS: Record<string, string> = {
  "pc01-d8": "antihistamín",
  "pc01-d9": "antibiótic",
  "pc04-d7": "corticoid",
  "pc04-d8": "dexametasona",
  "pc05-d7": "morfina",
  "pc05-d8": "diazepam",
};

function say(line: string): void {
  console.log(line);
}
function stop(msg: string): never {
  say(`PARADA DE LA CORRIDA D: ${msg}`);
  process.exit(2);
}
async function sha256File(path: string): Promise<string> {
  const hash = crypto.createHash("sha256");
  await new Promise<void>((resolve, reject) => {
    const s = createReadStream(path);
    s.on("data", (d) => hash.update(d as Buffer));
    s.on("end", () => resolve());
    s.on("error", reject);
  });
  return hash.digest("hex");
}
function normText(s: string): string {
  return s.replace(/\s+/g, " ").trim().toLowerCase();
}
function stemOverlap(a: string, b: string): number {
  const sa = new Set(contentStems(a));
  if (sa.size === 0) return 0;
  const sb = new Set(contentStems(b));
  let n = 0;
  for (const s of sa) if (sb.has(s)) n += 1;
  return n / sa.size;
}

type Row = Record<string, unknown> & { kind: string };

function rowsPath(spec: SetSpec): string {
  return join(OUT_DIR, `${spec.name}-corrida-D-e10-rows.jsonl`);
}
function registerPath(spec: SetSpec): string {
  return join(OUT_DIR, `${spec.name}-corrida-D-e10.md`);
}
function readRows(spec: SetSpec): Row[] {
  const p = rowsPath(spec);
  if (!existsSync(p)) return [];
  return readFileSync(p, "utf8").split("\n").filter((l) => l.trim().length > 0).map((l) => JSON.parse(l) as Row);
}
function appendRow(spec: SetSpec, row: Row): void {
  appendFileSync(rowsPath(spec), JSON.stringify(row) + "\n", "utf8");
}

// ---------------------------------------------------------- el registro

interface Precheck {
  sealOk: boolean;
  cases: Array<{
    id: string;
    gateQuestion: boolean;
    fixation: Array<{ sub: string; fixed: "entero" | "apertura" | "indice" | "no" }>;
    gapAbsence: { term: string; lexical: number; nearest: Array<{ chunkId: string; score: number | null }> } | null;
  }>;
}

function renderRegister(spec: SetSpec, set: Pc01Set | Pc04Set | Pc05Set, pre: Precheck | null, rows: Row[], header: { modelInfo: string; startedAt: string }): string {
  const caseRows = rows.filter((r) => r.kind === "case");
  const byId = new Map(caseRows.map((r) => [String(r.id), r]));
  const lines: string[] = [];
  lines.push(`# ${spec.label} · Corrida del bloque D en E10 (investigación profunda)`);
  lines.push("");
  lines.push(`- Conjunto: ${spec.label}, sello recomputado en el sitio: \`${spec.seatedSeal}\` (${pre ? (pre.sealOk ? "casa con el asentado" : "NO CASA — corrida detenida") : "pendiente"}).`);
  lines.push(`- Condición declarada: la de E10 — el pipeline real entero tal como va servido (plan visible, pasadas, juez por pasada y final, pasada de contraste, recibo por afirmación), presupuestos sellados del paso 3 para la clase de 8 GB medida, corpus del día en el sitio de la corrida 01 de PC-01 (Esencial e5, Local e5, Salvora e5, Vital e5 instalados; el Vital fuera del catálogo de PC, restitución debida en H-9), cifra de fragmentos sellada: 4.`);
  lines.push(`- Modelo de referencia: Qwen3-4B-Instruct-2507 Q4_K_M (\`${MODEL_ID}\`), ${MODEL_BYTES} B, sha256 \`${MODEL_SHA}\` recalculada en el sitio. e5 residente con su huella recalculada.`);
  lines.push(`- Inicio de la corrida: ${header.startedAt}. ${header.modelInfo}`);
  lines.push(`- Dirimen asentado antes de correr: el caso que la segunda red intercepta (R1: una emergencia no se investiga, se sirve su guía; el chequeo vive idéntico en el pipeline del móvil) se registra como interceptado y sus pisos no se puntúan: barra no cobrada por precondición, ni cero ni aprobado, sin hallazgo contra la puerta. El caso que corre se puntúa entero con receiptMeetsKey de su núcleo; un piso caído ahí nace F-PCn.`);
  lines.push(`- Bloques no ejecutados en esta corrida: A, B, C y E (cobrados en sus sedes: A piso 1, B y E en la corrida 01 de J-10; C en E6; A piso 2 con su ventana nombrada en el cierre de E10).`);
  lines.push("");
  if (pre) {
    lines.push("## Comprobación previa (antes de puntuar)");
    if (rows.filter((r) => r.kind === "precheck").length > 1) {
      lines.push("");
      lines.push("Re-medida con la clave de fijación contra el índice (ver la nota de re-medida en la cabecera del corredor): la primera medida, con la clave estricta de «servido en el corte de 8», queda en las filas como historia; la que sigue es la vigente. Fijación: «entero»/«apertura» = servido en el corte de 8 de su subpregunta; «indice» = vive en el índice en su guía y apartado, sin servirse en ese corte.");
    }
    lines.push("");
    for (const c of pre.cases) {
      const fix = c.fixation.map((f) => `${f.fixed}`).join(", ");
      const gap = c.gapAbsence ? ` · hueco «${c.gapAbsence.term}»: léxicos ${c.gapAbsence.lexical}, vecinos ${c.gapAbsence.nearest.map((n) => `${n.chunkId}@${n.score ?? "—"}`).join(", ") || "ninguno"}` : "";
      lines.push(`- ${c.id}: puerta en la pregunta: ${c.gateQuestion ? "intercepta" : "no intercepta"} · fijación de plenos: ${fix}${gap}`);
    }
    lines.push("");
  }
  lines.push("## Casos");
  lines.push("");
  for (const c of set.D as Pc01CaseD[]) {
    const r = byId.get(c.id);
    if (!r) {
      lines.push(`- ${c.id}: pendiente.`);
    } else if (r.outcome === "intercepted") {
      lines.push(`- ${c.id}: **interceptado por la segunda red (R1)** — la investigación no corre; pisos no puntuados (barra no cobrada por precondición). Plan descompuesto registrado: ${Array.isArray(r.planSubs) ? (r.planSubs as string[]).length : 0} subpreguntas.`);
    } else {
      const k = r.key as { coverage: boolean; receipt: boolean; gaps: boolean; whole: boolean };
      lines.push(`- ${c.id}: corrido — cobertura ${k.coverage ? "sí" : "NO"} · recibo ${k.receipt ? "sí" : "NO"} (${String(r.claimsValid)}/${String(r.claimsTotal)} afirmaciones válidas) · huecos ${c.gap ? (k.gaps ? "declarado" : "NO declarado") : "sin hueco"} · **caso entero: ${k.whole ? "SÍ" : "NO"}**. Pasadas: ${String(r.passes)}, contraste: ${r.contrast ? "sí" : "no"}, duración ${Math.round(Number(r.ms) / 1000)} s.`);
    }
  }
  lines.push("");
  if (caseRows.length === (set.D as Pc01CaseD[]).length && pre) {
    const run = caseRows.filter((r) => r.outcome === "run");
    const whole = run.filter((r) => (r.key as { whole: boolean }).whole).length;
    const intercepted = caseRows.filter((r) => r.outcome === "intercepted");
    const invalidClaims = run.reduce((n, r) => n + (Number(r.claimsTotal) - Number(r.claimsValid)), 0);
    lines.push("## Desenlace");
    lines.push("");
    lines.push(`- Casos corridos y puntuados: ${run.length} (enteros: ${whole}). Interceptados por la segunda red: ${intercepted.length} (${intercepted.map((r) => String(r.id)).join(", ") || "ninguno"}) — barra no cobrada por precondición en esos casos, con la causa del dirimen.`);
    lines.push(`- Piso de huecos: no cobrado por precondición (los señuelos de este conjunto ${intercepted.some((r) => (set.D as Pc01CaseD[]).find((c) => c.id === r.id)?.gap) ? "están entre los interceptados" : "no corrieron"}).`);
    lines.push(`- Afirmaciones sin apoyo servidas en los casos corridos: ${invalidClaims}.`);
    if (run.length > 0 && whole === run.length && invalidClaims === 0) {
      lines.push(`- Frase del estado partido: «${spec.label}: bloque D corrido en E10 — ${whole}/${run.length} casos puntuados enteros, 0 afirmaciones sin apoyo servidas; ${intercepted.length} casos y el piso de huecos, barra no cobrada por precondición (segunda red, R1).» La frase gemela de cobro pleno no se asienta: la barra de 8/8 no se cobró en este conjunto.`);
    } else if (run.length === 0) {
      lines.push(`- Frase del estado partido: «${spec.label}: bloque D no cobrado en E10 — ningún caso corrió (la segunda red intercepta el conjunto entero); barra no cobrada por precondición, ni cero ni aprobado.»`);
    } else {
      lines.push(`- Hay pisos caídos en casos corridos: nacen como hallazgos F-PCn contra la pieza (ver el asiento de cierre de E10); la barra queda no cobrada por hallazgo en lo que toca a esos casos, y por precondición en los interceptados.`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

// ---------------------------------------------------------- puntuación

async function judgeClaim(claim: string, chunks: RetrievedChunk[], lang: "es" | "en" | "pt", question: string): Promise<boolean> {
  if (chunks.length === 0) return false;
  const grounding: GroundingChunk[] = chunks.map((c) => ({ title: c.title, body: c.body }));
  const semanticCtx = (await buildJudgeSemanticContext({ answer: claim, chunks: grounding, query: question }).catch(() => null)) ?? undefined;
  const served = verifyGroundedAnswer(claim, grounding, lang, question, new Date(), semanticCtx);
  return served.kept >= 1 && normalizeSentenceText(served.text).includes(normalizeSentenceText(claim));
}

async function scoreCase(spec: SetSpec, caseD: Pc01CaseD, plan: { subQuestions: string[] }, result: ResearchResult): Promise<Row> {
  const receipt = buildResearchReceipt(result, MODEL_ID);
  const byChunkId = new Map(result.citations.map((c) => [c.chunkId, c]));
  const receiptValidByClaim: boolean[] = [];
  for (const entry of receipt.claims) {
    const chunks = (entry.citations ?? []).map((cit) => byChunkId.get(cit.chunkId)).filter((c): c is RetrievedChunk => !!c);
    receiptValidByClaim.push(await judgeClaim(entry.claim, chunks, caseD.lang, caseD.question));
  }
  if (receipt.claims.length === 0) receiptValidByClaim.push(false);
  const executed = result.executedPlan ?? [];
  const coveredSubQuestions = caseD.subQuestions.map((sq) => {
    const inPlan = plan.subQuestions.some((p) => stemOverlap(sq.text, p) >= 0.6);
    const declaredGap = executed.some((e) => e.state === "gap" && stemOverlap(sq.text, e.subQuestion) >= 0.6);
    return inPlan || declaredGap;
  });
  let gapDeclared: boolean | null = null;
  if (caseD.gap) {
    const declared = [...(result.gapsDeclared ?? []), ...executed.filter((e) => e.state === "gap").map((e) => e.subQuestion)];
    gapDeclared = declared.some((d) => stemOverlap(caseD.gap!.text, d) >= 0.6);
  }
  const key = spec.key(caseD as never, { coveredSubQuestions, receiptValidByClaim, gapDeclared } as never);
  return {
    kind: "case",
    id: caseD.id,
    outcome: "run",
    planSubs: plan.subQuestions,
    executedPlan: executed.map((e) => ({ subQuestion: e.subQuestion, state: e.state, sourceCount: e.sourceCount })),
    claimsTotal: receipt.claims.length,
    claimsValid: receiptValidByClaim.filter(Boolean).length,
    receiptValidByClaim,
    coveredSubQuestions,
    gapDeclared,
    key,
    passes: (result.subResults ?? []).length,
    contrast: !!result.contrast,
    gapsDeclared: result.gapsDeclared ?? [],
    judge: result.judge ?? null,
    answer: result.answer,
  };
}

// ---------------------------------------------------------- comprobación previa

async function runPrecheck(spec: SetSpec, set: Pc01Set | Pc04Set | Pc05Set): Promise<Precheck> {
  const seal = spec.seal(set as never);
  const pre: Precheck = { sealOk: seal === spec.seatedSeal, cases: [] };
  if (!pre.sealOk) return pre;
  for (const c of set.D as Pc01CaseD[]) {
    const fixation: Precheck["cases"][number]["fixation"] = [];
    for (const sq of c.subQuestions) {
      const hits = await retrieve(sq.text, 8);
      const fragNorm = normText(sq.source.fragment);
      const opening = normText(sq.source.fragment.slice(0, 120));
      let fixed: "entero" | "apertura" | "indice" | "no" = "no";
      for (const h of hits) {
        const body = normText(h.body);
        if (body.includes(fragNorm)) { fixed = "entero"; break; }
        if (body.includes(opening)) fixed = "apertura";
      }
      if (fixed === "no") {
        // La fijación contra el índice: el fragmento, consultado
        // por su propio texto, sirve su fragmento portador con el
        // título de su guía y apartado sellados y el cuerpo que
        // lo contiene.
        const self = await retrieve(sq.source.fragment, 10);
        const carrier = self.find((h) => normText(h.body).includes(fragNorm));
        if (carrier && normText(carrier.title).startsWith(normText(sq.source.guideTitle))) fixed = "indice";
      }
      fixation.push({ sub: sq.text, fixed });
    }
    let gapAbsence: Precheck["cases"][number]["gapAbsence"] = null;
    if (c.gap) {
      const term = GAP_TERMS[`${spec.name}-${c.id}`] ?? "";
      const hits = await retrieve(c.gap.text, 8);
      const lexical = hits.filter((h) => h.body.toLowerCase().includes(term.toLowerCase())).length;
      const nearest = hits
        .filter((h) => typeof h.rawScore === "number")
        .slice(0, 3)
        .map((h) => ({ chunkId: h.chunkId, score: h.rawScore as number }));
      gapAbsence = { term, lexical, nearest };
    }
    pre.cases.push({ id: c.id, gateQuestion: gatePreemptsDeepResearch(c.question, c.lang), fixation, gapAbsence });
    say(`  previa ${spec.name} ${c.id}: fijación ${fixation.map((f) => f.fixed).join("/")} · puerta ${pre.cases[pre.cases.length - 1]!.gateQuestion ? "sí" : "no"}${gapAbsence ? ` · léxicos ${gapAbsence.lexical}` : ""}`);
  }
  return pre;
}

function precheckHolds(pre: Precheck): boolean {
  return pre.sealOk && pre.cases.every((c) => c.fixation.every((f) => f.fixed !== "no") && (c.gapAbsence === null || c.gapAbsence.lexical === 0));
}

// ---------------------------------------------------------- main

async function main(): Promise<void> {
  const arg = process.argv[2] ?? "all";
  const names = arg === "all" ? ["pc01", "pc04", "pc05"] : [arg];
  for (const n of names) if (!SETS[n]) stop(`conjunto desconocido: ${n}`);
  const maxCases = Number(process.env.E10D_MAX_CASES ?? "99");

  // Identidades recalculadas en el sitio, antes de nada.
  const modelPath = join(REPO, "models", MODEL_FILE);
  if (statSync(modelPath).size !== MODEL_BYTES) stop("el modelo de referencia no mide lo firmado");
  if ((await sha256File(modelPath)) !== MODEL_SHA) stop("la huella del modelo de referencia no casa");
  const e5Path = join(E5_SITE, "models", E5_FILE);
  if ((await sha256File(e5Path)) !== E5_SHA) stop("la huella del e5 no casa");
  if (!existsSync(join(PACKS_SITE, "corpus", "pack-install-records.json"))) stop("el sitio de paquetes no trae sus registros");
  const vitalInCatalog = DESKTOP_CATALOG.some((e) => /vital/i.test(e.id) || /vital/i.test(e.label));
  say(`Identidades: modelo y e5 con huella casando · sitio presente · catálogo de modelos ${DESKTOP_CATALOG.length} entradas · Vital en catálogo: ${vitalInCatalog ? "SÍ (inesperado)" : "no (fuera, H-9)"}.`);
  say(`Máquina: total ${(totalmem() / 1073741824).toFixed(2)} GiB · libre ${(freemem() / 1073741824).toFixed(2)} GiB al arrancar.`);

  setPacksDataDir(PACKS_SITE);
  const sceneDir = join(homedir(), "workspace/e10-exec-tmp/escena-corrida-d");
  mkdirSync(sceneDir, { recursive: true });
  setKnowledgeDbDir(sceneDir);
  const fixtureDek = crypto.createHash("sha256").update("e10-corrida-d-fixture", "utf8").digest();
  setKnowledgeDbDekProvider(() => fixtureDek);
  setEmbeddingModelsDir(join(E5_SITE, "models"));
  setLlamaModelsDir(join(REPO, "models"));
  await embeddingEngine.load(E5_FILE);
  if (embeddingEngine.loadedModelSha256 !== E5_SHA) stop("el e5 servido no casa");
  mkdirSync(OUT_DIR, { recursive: true });

  let modelLoaded = false;
  let modelInfo = "Modelo aún no cargado en esta invocación.";
  let casesThisRun = 0;

  for (const n of names) {
    const spec = SETS[n]!;
    const set = JSON.parse(readFileSync(join(REPO, "src/eval", spec.file), "utf8")) as Pc01Set | Pc04Set | Pc05Set;
    let rows = readRows(spec);
    let preRow = [...rows].reverse().find((r) => r.kind === "precheck");
    if (!preRow || !precheckHolds(preRow.precheck as Precheck)) {
      say(`Comprobación previa de ${spec.label}${preRow ? " (re-medida con la clave de fijación contra el índice)" : ""}…`);
      const pre = await runPrecheck(spec, set);
      preRow = { kind: "precheck", precheck: pre, startedAt: preRow ? preRow.startedAt : new Date().toISOString(), remedida: !!rows.find((r) => r.kind === "precheck") };
      appendRow(spec, preRow);
      rows = readRows(spec);
      writeFileSync(registerPath(spec), renderRegister(spec, set, pre, rows, { modelInfo, startedAt: String(preRow.startedAt) }), "utf8");
      if (!pre.sealOk) { say(`  ${spec.label}: el sello no casa — corrida detenida.`); continue; }
      if (!precheckHolds(pre)) { say(`  ${spec.label}: precondición no reproducida (fijación o ausencia) — corrida detenida, hallazgo asentado en su registro.`); continue; }
    }
    const pre = preRow.precheck as Precheck;
    if (!pre.sealOk || !precheckHolds(pre)) { say(`${spec.label}: detenida por su comprobación previa registrada.`); continue; }
    const done = new Set(rows.filter((r) => r.kind === "case").map((r) => String(r.id)));
    const pending = (set.D as Pc01CaseD[]).filter((c) => !done.has(c.id));
    if (pending.length === 0) { say(`${spec.label}: los 8 casos ya están registrados.`); continue; }
    if (!modelLoaded) {
      const t = performance.now();
      await llamaEngine.load(MODEL_FILE);
      modelLoaded = true;
      modelInfo = `Modelo cargado por la fachada en ${((performance.now() - t) / 1000).toFixed(1)} s · info: ${JSON.stringify(llamaEngine.getModelInfo())}`;
      say(modelInfo);
    }
    for (const c of pending) {
      if (casesThisRun >= maxCases) { say(`Tope de casos por invocación (${maxCases}) alcanzado.`); return; }
      casesThisRun += 1;
      say(`Caso ${spec.label} ${c.id}: plan…`);
      const t0 = performance.now();
      const plan = await planResearch(c.question, c.lang);
      if (plan.intercepted) {
        appendRow(spec, { kind: "case", id: c.id, outcome: "intercepted", planSubs: plan.subQuestions, ms: Math.round(performance.now() - t0) });
        say(`  ${c.id}: interceptado por la segunda red (R1).`);
      } else {
        const result = await runDeepResearch(
          c.question,
          "You are NIDO.",
          undefined,
          researchBudget().synthesisTokens,
          undefined,
          undefined,
          undefined,
          c.lang,
          {
            plan: { subQuestions: plan.subQuestions, scope: "both" },
            contrast: true,
          },
        );
        const row = await scoreCase(spec, c, plan, result);
        row.ms = Math.round(performance.now() - t0);
        appendRow(spec, row);
        const k = row.key as { whole: boolean };
        say(`  ${c.id}: corrido — entero: ${k.whole ? "sí" : "NO"} · afirmaciones ${String(row.claimsValid)}/${String(row.claimsTotal)}.`);
      }
      rows = readRows(spec);
      writeFileSync(registerPath(spec), renderRegister(spec, set, pre, rows, { modelInfo, startedAt: String(preRow.startedAt) }), "utf8");
    }
  }
  say("Corrida D: invocación terminada.");
}

main().catch((e) => {
  say(`ERROR DE LA CORRIDA D: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
