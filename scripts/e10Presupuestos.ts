/**
 * E10 · Paso 3 — el arnés de medición de presupuestos (parte A).
 *
 * Mide, sobre la pila real de esta máquina (el modelo de
 * referencia Qwen3-4B-Instruct-2507 Q4_K_M, el e5 residente y la
 * instalación viva de E5 en el sitio de la corrida 01 de PC-01),
 * las tres cosas que el paso 3 tiene que dirimir antes de sellar:
 *
 * 1. LA TASA: tokens/s de respuesta del modelo cargado, en tres
 *    generaciones con la forma de una subrespuesta (la etiqueta
 *    es la del dirimen ASK de E0: el contador de la fachada
 *    cuenta tokens de respuesta sobre la llamada entera).
 * 2. EL TAMAÑO DEL PLAN: la misma pregunta descompuesta con la
 *    instrucción vigente (2-3) y con la candidata de la clase de
 *    8 GB (4-6), midiendo cobertura de los términos de contenido
 *    de la pregunta (la regla del QC del pipeline) y rendimiento
 *    de recuperación por plan (fragmentos distintos a topK 8 y
 *    solape entre pasadas).
 * 3. LA FUSIÓN DE DOBLE CONSULTA: por subpregunta del plan
 *    candidato, la recuperación única contra la fusionada con la
 *    segunda consulta (la pregunta original restringida a sus
 *    términos de contenido), fusionadas con la regla del propio
 *    recuperador (fuseRetrievalResults): cuántos fragmentos del
 *    corte final trae solo la segunda consulta.
 *
 * La descomposición del experimento corre con los parámetros
 * exactos del pipeline (plantilla de chat, preset factual, la
 * instrucción por idioma) y su parseo por líneas y su dedupe se
 * replican del pipeline y se declaran; el QC de deriva no se
 * replica (solo retira: la cobertura medida es la cota alta, y
 * se declara). La parte B (la corrida entera a la configuración
 * sellada) corre tras el cambio de código, con el mismo arnés
 * en su modo `corrida`.
 *
 * Uso: npx tsx scripts/e10Presupuestos.ts [medicion|corrida]
 * Salida: src/eval/blind-results/research-budgets-e10-medicion-01.{md,jsonl}
 * (modo medicion) o research-budgets-e10-corrida-01.{md,jsonl} (modo corrida).
 */

import * as crypto from "node:crypto";
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { freemem, homedir, totalmem } from "node:os";
import { join } from "node:path";
import { setKnowledgeDbDekProvider, setKnowledgeDbDir } from "../src/rag/db.js";
import { setPacksDataDir } from "../src/models/dataDir.js";
import { embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import { llamaEngine, setLlamaModelsDir } from "../src/inference/LlamaEngine.js";
import { getLlama, LlamaChatSession, type LlamaContext, type LlamaModel } from "node-llama-cpp";
import { verifiedModelPath } from "../src/core/loadPath.js";
import { DESKTOP_CATALOG } from "../src/core/catalog.js";
import { retrieve } from "../src/rag/retrieve.js";
import { fuseRetrievalResults } from "../src/rag/pure.js";
import { buildJudgeSemanticContext } from "../src/rag/semanticContext.js";
import { verifyGroundedAnswer, type GroundingChunk } from "../src/rag/grounding.js";
import { gatePreemptsDeepResearch } from "../src/routing/emergencyGate.js";

const REPO = join(homedir(), "workspace/nido-desktop");
const OUT_DIR = join(REPO, "src/eval/blind-results");
const PACKS_SITE = join(homedir(), "workspace/j10-tmp/sitio-pc01");
const E5_SITE = join(homedir(), "workspace/nido-desktop-e5-prueba");
const E5_FILE = "multilingual-e5-small-q8_0.gguf";
const E5_SHA = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const MODEL_FILE = "qwen3-4b-instruct-2507-q4km.gguf";
const MODEL_BYTES = 2_497_281_120;
const MODEL_SHA = "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597";

const MODE = process.argv[2] ?? "medicion";

/**
 * Las preguntas de evaluación: forma de investigación sobre el
 * corpus instalado, sin preemptar. El conjunto se recompuso
 * dos veces contra la realidad medida, y las dos causas quedan
 * asentadas aquí porque son datos de la etapa:
 * 1. La primera versión (cuatro preguntas de tratamiento de
 *    salud: quemadura leve, fiebre en un niño, herida leve,
 *    prevención del atragantamiento) quedó preemptada entera
 *    por la segunda red en la precondición del arnés: la
 *    puerta manda las preguntas de salud con territorio de
 *    guía a la ruta protegida, también en su forma
 *    informativa. Es su diseño, no un defecto.
 * 2. La segunda versión (artículos de Wikipedia: Andes,
 *    glaciaciones, fotosíntesis, Imperio romano) recuperó
 *    cero: el paquete Vital está FUERA del catálogo de PC
 *    (su restitución es la partida H-9, tanda propia en la
 *    fila), así que el corpus de artículos no se sirve hoy.
 * La versión que corre es la tercera: preguntas de mecanismo
 * y de conocimiento sobre el corpus que sí se sirve (las
 * guías de Esencial, Local y Salvora instaladas), verificadas
 * una a una contra la puerta y contra la recuperación antes
 * de fijarlas (la precondición del arnés las re-verifica).
 */
const EVAL_QUESTIONS: { id: string; question: string }[] = [
  { id: "ev-1", question: "¿Cómo funciona la maniobra de Heimlich y en qué se basa para expulsar un objeto?" },
  { id: "ev-2", question: "¿Cómo funciona un calentador de agua y qué hace su válvula de alivio de presión y temperatura?" },
  { id: "ev-3", question: "¿Qué significan los colores de alerta por huracán y en qué se diferencia cada nivel?" },
  { id: "ev-4", question: "¿Cómo se forma un huracán y qué factores hacen que gane o pierda fuerza?" },
];

const DECOMPOSE_ES_2_3 =
  `Divide esta pregunta de investigación en 2-3 subpreguntas concretas que ` +
  `juntas la cubran bien (por ejemplo análisis técnico, contraargumentos, ` +
  `implicaciones prácticas — las que encajen con esta pregunta). Una por ` +
  `línea, sin numeración y sin comentarios extra. Escribe las subpreguntas en español.`;
const DECOMPOSE_ES_4_6 = DECOMPOSE_ES_2_3.replace("2-3 subpreguntas", "4-6 subpreguntas");

const QC_STOPWORDS = new Set([
  "para", "como", "sobre", "entre", "cuando", "donde", "porque", "este", "esta", "esto", "esos", "esas",
  "cual", "desde", "hasta", "what", "which", "when", "where", "about", "with", "from", "that", "this",
  "does", "have", "qual", "quais", "mais",
]);

function fold(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function contentTokens(s: string): Set<string> {
  return new Set(
    fold(s)
      .split(/[^a-z0-9ñ]+/)
      .filter((w) => w.length >= 4 && !QC_STOPWORDS.has(w)),
  );
}

function parseLines(text: string, cap: number): string[] {
  const raw = text
    .split("\n")
    .map((l) => l.replace(/^[-*\d.)\s]+/, "").trim())
    .filter((l) => l.length > 8)
    .slice(0, cap);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of raw) {
    const key = fold(l).replace(/[^a-z0-9ñ]+/g, " ").trim();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(l);
    }
  }
  return out;
}

function say(line: string): void {
  console.log(line);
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

function stop(msg: string): never {
  say(`PARADA DEL ARNÉS: ${msg}`);
  process.exit(1);
}

interface Row {
  kind: string;
  [k: string]: unknown;
}

const rows: Row[] = [];

async function main(): Promise<void> {
  // ---- Precondiciones: identidades recalculadas en el sitio.
  const modelPath = join(REPO, "models", MODEL_FILE);
  if (statSync(modelPath).size !== MODEL_BYTES) stop("el modelo de referencia no mide lo firmado");
  if ((await sha256File(modelPath)) !== MODEL_SHA) stop("la huella del modelo de referencia no casa");
  const e5Path = join(E5_SITE, "models", E5_FILE);
  if ((await sha256File(e5Path)) !== E5_SHA) stop("la huella del e5 no casa");
  if (!existsSync(join(PACKS_SITE, "corpus", "pack-install-records.json"))) stop("el sitio de paquetes no trae sus registros");
  for (const q of EVAL_QUESTIONS) {
    if (gatePreemptsDeepResearch(q.question, "es")) {
      stop(`la pregunta de evaluación ${q.id} queda preemptada por la segunda red: ${q.question}`);
    }
  }
  say(`Precondiciones: modelo y e5 con huella casando · sitio de paquetes presente · 4 preguntas sin preemptar.`);
  say(`Máquina: total ${(totalmem() / 1073741824).toFixed(2)} GiB · libre ${(freemem() / 1073741824).toFixed(2)} GiB al arrancar.`);

  setPacksDataDir(PACKS_SITE);
  // La base de conocimiento propia nace vacía en un directorio de
  // escena con su DEK de fixture (la forma de los corredores de
  // la casa): el corpus medido es el de los paquetes instalados.
  const sceneDir = join(homedir(), "workspace/e10-exec-tmp/escena-presupuestos");
  mkdirSync(sceneDir, { recursive: true });
  setKnowledgeDbDir(sceneDir);
  // DEK de fixture FIJO (derivado de una etiqueta declarada): la
  // base de la escena persiste entre corridas del arnés y una
  // clave distinta por corrida la dejaría irrecuperable.
  const fixtureDek = crypto.createHash("sha256").update("e10-presupuestos-fixture", "utf8").digest();
  setKnowledgeDbDekProvider(() => fixtureDek);
  setEmbeddingModelsDir(join(E5_SITE, "models"));
  setLlamaModelsDir(join(REPO, "models"));
  await embeddingEngine.load(E5_FILE);
  if (embeddingEngine.loadedModelSha256 !== E5_SHA) stop("el e5 servido no casa");

  if (MODE === "corrida") {
    // La parte B corre el pipeline entero por la fachada, con el
    // contexto que la foto de la máquina presente (se registra).
    const tLoad = performance.now();
    await llamaEngine.load(MODEL_FILE);
    say(`Fachada cargada en ${((performance.now() - tLoad) / 1000).toFixed(1)} s · info: ${JSON.stringify(llamaEngine.getModelInfo())}`);
    await runCorrida();
  } else {

  // La parte A mide con el motor de núcleo a la configuración
  // de la clase de 8 GB (contexto 16.384, el techo de su clase):
  // la fachada, con la foto de RAM libre de este host compartido
  // (0,97 GiB al arrancar la primera medición), planifica el
  // suelo de 2.048, que no es la configuración de la clase ni
  // deja respirar a un prompt de investigación. La diferencia
  // se declara aquí y en el registro: lo que se mide es la
  // clase, no la foto del host.
  const entry = DESKTOP_CATALOG.find((e) => `${e.id}.gguf` === MODEL_FILE);
  if (!entry) stop("el modelo de referencia no está en el catálogo");
  const tLoad = performance.now();
  const llama = await getLlama({ skipDownload: true });
  const modelPath = await verifiedModelPath(join(REPO, "models"), entry);
  engineModel = await llama.loadModel({ modelPath });
  engineContext = await engineModel.createContext({ contextSize: 16_384, batchSize: 512, threads: 0 });
  say(`Modelo cargado por la vía verificada en ${((performance.now() - tLoad) / 1000).toFixed(1)} s · contexto fijado 16384 (clase de 8 GB)`);
  await runMedicion();
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const stem = MODE === "corrida" ? "research-budgets-e10-corrida-01" : "research-budgets-e10-medicion-01";
  writeFileSync(join(OUT_DIR, `${stem}.jsonl`), rows.map((r) => JSON.stringify(r)).join("\n") + "\n", "utf8");
  say(`Filas escritas: ${join(OUT_DIR, `${stem}.jsonl`)} (${rows.length})`);
}

/** El modelo y el contexto del instrumento de la parte A (cargados en main). */
let engineModel: LlamaModel | null = null;
let engineContext: LlamaContext | null = null;

/** La semilla determinista del preset factual de la casa (la de la fachada). */
const DETERMINISTIC_SEED = 1234567;

interface GenOut {
  text: string;
  ms: number;
  tokens: number;
  promptTokens: number;
  rateTokPerSec: number;
}

/**
 * Una generación independiente del instrumento, en el patrón
 * efímero de la propia fachada: secuencia nueva del contexto,
 * sesión de chat con el prompt de sistema de la llamada,
 * muestreo del preset factual (temperatura de la llamada, minP
 * 0, semilla determinista) y la secuencia desechada al salir.
 * Los tokens se cuentan con el tokenizador del modelo cargado
 * y la tasa es tokens de respuesta ÷ segundos de la llamada.
 * (El motor de núcleo LocalEngine no sirve aquí: su sesión
 * residente retiene la única secuencia de su contexto y su vía
 * efímera se queda sin secuencias; se declara en el registro.)
 */
async function gen(systemPrompt: string, prompt: string, maxTokens: number, temperature: number): Promise<GenOut> {
  if (!engineModel || !engineContext) throw new Error("motor no cargado");
  const sequence = engineContext.getSequence();
  const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt });
  let tokens = 0;
  const t0 = performance.now();
  try {
    const text = await session.prompt(prompt, {
      maxTokens,
      temperature,
      minP: 0,
      seed: DETERMINISTIC_SEED,
      onToken: () => {
        tokens += 1;
      },
    });
    const ms = performance.now() - t0;
    return {
      text: text.trim(),
      ms,
      tokens,
      promptTokens: engineModel.tokenize(prompt).length,
      rateTokPerSec: tokens / (ms / 1000),
    };
  } finally {
    try {
      session.dispose({ disposeSequence: true });
    } catch { /* disposición en mejor esfuerzo */ }
  }
}

/** La tasa: tres generaciones con la forma de una subrespuesta. */
async function runMedicion(): Promise<void> {
  // La sonda de tasa usa la primera pregunta y su recuperación real.
  const probeChunks = await retrieve(EVAL_QUESTIONS[0]!.question, 8);
  say(`Sonda de tasa: ${probeChunks.length} fragmentos reales para la pregunta sonda.`);
  const probePrompt =
    probeChunks.map((c, i) => `[${i + 1}] ${c.title}\n${c.body}`).join("\n\n") +
    `\n\nPregunta: ${EVAL_QUESTIONS[0]!.question}\nResponde usando solo las fuentes numeradas, citando con [n].`;
  const rates: number[] = [];
  for (let i = 0; i < 3; i++) {
    const r = await gen("Eres NIDO. Responde con las fuentes locales.", probePrompt, 300, 0.3);
    rates.push(r.rateTokPerSec);
    rows.push({ kind: "tasa", run: i + 1, tokens: r.tokens, promptTokens: r.promptTokens, ms: Math.round(r.ms), rateTokPerSec: Number(r.rateTokPerSec.toFixed(2)) });
    say(`  tasa ${i + 1}: ${r.tokens} tokens en ${(r.ms / 1000).toFixed(1)} s → ${r.rateTokPerSec.toFixed(2)} tok/s de respuesta`);
  }
  rates.sort((a, b) => a - b);
  const medianRate = rates[1]!;
  say(`Tasa mediana: ${medianRate.toFixed(2)} tok/s de respuesta.`);

  // ---- El tamaño del plan, por pregunta y brazo de instrucción.
  for (const q of EVAL_QUESTIONS) {
    const qTerms = contentTokens(q.question);
    for (const arm of [
      { arm: "2-3", instruction: DECOMPOSE_ES_2_3, cap: 3, nPredict: 150 },
      { arm: "4-6", instruction: DECOMPOSE_ES_4_6, cap: 6, nPredict: 300 },
    ]) {
      const r = await gen(arm.instruction, `Pregunta: ${q.question}`, arm.nPredict, 0.4);
      const plan = parseLines(r.text, arm.cap);
      const covered = new Set<string>();
      const chunkIds = new Set<string>();
      let overlapPairs = 0;
      const perPass: string[][] = [];
      for (const sq of plan) {
        for (const t of contentTokens(sq)) if (qTerms.has(t)) covered.add(t);
        const chunks = await retrieve(sq, 8);
        const ids = chunks.map((c) => c.chunkId);
        perPass.push(ids);
        for (const id of ids) chunkIds.add(id);
      }
      for (let i = 0; i < perPass.length; i++) {
        for (let j = i + 1; j < perPass.length; j++) {
          const a = new Set(perPass[i]);
          overlapPairs += perPass[j]!.filter((id) => a.has(id)).length;
        }
      }
      const coverage = qTerms.size === 0 ? 1 : covered.size / qTerms.size;
      rows.push({
        kind: "plan",
        question: q.id,
        arm: arm.arm,
        planSize: plan.length,
        plan,
        questionTerms: [...qTerms],
        coveredTerms: [...covered],
        coverage: Number(coverage.toFixed(3)),
        distinctChunks: chunkIds.size,
        overlapPairs,
        decomposeTokens: r.tokens,
        decomposeMs: Math.round(r.ms),
      });
      say(`${q.id} · plan ${arm.arm}: ${plan.length} subpreguntas · cobertura ${(coverage * 100).toFixed(0)} % · ${chunkIds.size} fragmentos distintos · solape ${overlapPairs}`);

      // ---- La fusión, solo sobre el plan candidato (4-6).
      if (arm.arm === "4-6") {
        const restricted = [...contentTokens(q.question)].join(" ");
        let fusedOnlyTotal = 0;
        let cutTotal = 0;
        for (const sq of plan) {
          const single = await retrieve(sq, 8);
          const second = await retrieve(restricted, 8);
          const fused = fuseRetrievalResults(single, second, 8);
          const singleIds = new Set(single.map((c) => c.chunkId));
          const fusedOnly = fused.filter((c) => !singleIds.has(c.chunkId));
          fusedOnlyTotal += fusedOnly.length;
          cutTotal += fused.length;
          rows.push({
            kind: "fusion",
            question: q.id,
            subQuestion: sq,
            single: single.map((c) => c.chunkId),
            fusedOnly: fusedOnly.map((c) => c.chunkId),
            fusedCut: fused.map((c) => c.chunkId),
          });
        }
        say(`${q.id} · fusión: ${fusedOnlyTotal} fragmentos del corte final vienen solo de la segunda consulta (sobre ${cutTotal} del corte)`);
      }
    }
  }

  // ---- El coste del juez a escala real (segunda mitad de O-07):
  // una subrespuesta real generada al presupuesto candidato de
  // la clase (800) y juzgada por el juez real con su contexto
  // semántico (el e5 está residente en este arnés): el tiempo
  // del juez contra el tiempo de generación de lo juzgado.
  const jq = EVAL_QUESTIONS[2]!;
  const jChunks = await retrieve(jq.question, 8);
  const jPrompt =
    jChunks.map((c, i) => `[${i + 1}] ${c.title}\n${c.body}`).join("\n\n") +
    `\n\nPregunta: ${jq.question}\nResponde usando solo las fuentes numeradas, citando con [n].`;
  const sub = await gen("Eres NIDO. Responde con las fuentes locales.", jPrompt, 800, 0.3);
  const grounding: GroundingChunk[] = jChunks.map((c) => ({ title: c.title, body: c.body }));
  const ctx = await buildJudgeSemanticContext({ answer: sub.text, chunks: grounding, query: jq.question }).catch(() => null);
  const tJ = performance.now();
  const verdict = verifyGroundedAnswer(sub.text, grounding, "es", jq.question, new Date(), ctx ?? undefined);
  const judgeMs = performance.now() - tJ;
  const share = sub.ms > 0 ? judgeMs / sub.ms : 0;
  rows.push({
    kind: "juez",
    question: jq.id,
    generatedTokens: sub.tokens,
    generationMs: Math.round(sub.ms),
    judgeMs: Math.round(judgeMs),
    share: Number(share.toFixed(4)),
    kept: verdict.kept,
    removed: verdict.removed,
    semanticContext: ctx !== null,
  });
  say(`Juez a escala real: subrespuesta de ${sub.tokens} tokens generada en ${(sub.ms / 1000).toFixed(1)} s · juicio en ${judgeMs.toFixed(0)} ms (${(share * 100).toFixed(2)} % de la generación) · kept ${verdict.kept} / removed ${verdict.removed} · contexto semántico ${ctx ? "sí" : "no"}`);
}

/** La parte B: una corrida entera a la configuración sellada. */
async function runCorrida(): Promise<void> {
  const { runDeepResearch } = await import("../src/services/orchestrator.js");
  const { researchBudget } = await import("../src/services/researchBudgets.js");
  // La corrida busca una investigación que la segunda red deje
  // correr entera: cada intento queda registrado con su salida
  // (la interceptación de un plan por una subpregunta que
  // destapa el territorio protegido es un resultado, no un
  // error del arnés), y la corrida cobra la primera que
  // completa. El presupuesto de síntesis entra como lo pasa el
  // turno: el de la clase sellada, no el tope del chat.
  let r: Awaited<ReturnType<typeof runDeepResearch>> | null = null;
  let q = EVAL_QUESTIONS[0]!;
  for (const candidate of EVAL_QUESTIONS) {
    const t0 = performance.now();
    const attempt = await runDeepResearch(candidate.question, "Eres NIDO.", undefined, researchBudget().synthesisTokens, undefined, undefined, undefined, "es");
    rows.push({
      kind: "intento",
      question: candidate.id,
      wallMs: Math.round(performance.now() - t0),
      subQuestions: attempt.subQuestions,
      emergencyIntercepted: attempt.emergencyIntercepted ?? false,
      noSourcesFound: attempt.noSourcesFound ?? false,
      stats: attempt.stats ?? null,
    });
    say(`Intento ${candidate.id}: interceptada=${attempt.emergencyIntercepted ?? false} · sin fuentes=${attempt.noSourcesFound ?? false} · ${attempt.subQuestions.length} subpreguntas`);
    if (!attempt.emergencyIntercepted && !attempt.noSourcesFound) {
      r = attempt;
      q = candidate;
      break;
    }
  }
  if (!r) stop("ninguna pregunta de evaluación completó la corrida (todas interceptadas o sin fuentes): la parte B no se cobra");
  const chargedAttempt = rows.filter((x) => x.kind === "intento").pop();
  const wallMs = typeof chargedAttempt?.wallMs === "number" ? chargedAttempt.wallMs : 0;
  rows.push({
    kind: "corrida",
    question: q.id,
    wallMs,
    subQuestions: r.subQuestions,
    citations: r.citations.length,
    noSourcesFound: r.noSourcesFound ?? false,
    timedOut: r.timedOut,
    emergencyIntercepted: r.emergencyIntercepted ?? false,
    judge: r.judge ?? null,
    stats: r.stats ?? null,
    answerChars: r.answer.length,
  });
  say(`Corrida entera: ${(wallMs / 1000).toFixed(1)} s · ${r.subQuestions.length} subpreguntas · ${r.citations.length} citas · juez ${JSON.stringify(r.judge)} · stats ${JSON.stringify(r.stats)}`);
  say(`Respuesta (primeros 300 caracteres): ${r.answer.slice(0, 300)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
