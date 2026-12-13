/**
 * velBench.ts · El banco del bloque VELOCIDAD (VEL-1 a VEL-4) de
 * NIDO PC. Nace con VEL-1 por orden de su encargo (§1): NO es un
 * fichero de suite, no suma casos ni ficheros a ninguna foto, y
 * su +1 de VEL-1 es otro fichero (el de opciones de carga).
 *
 * Qué hace, en tres modos:
 *
 *   --probe    La sonda de lectura de vuelta. Por modelo: carga
 *              directa con las opciones exactas de las vías de la
 *              app (ninguna petición de flash attention, lote 512,
 *              hilos 0, el contexto que el plan aprueba) y lee de
 *              vuelta lo que la librería resolvió de verdad:
 *              model.flashAttentionSupported,
 *              model.defaultContextFlashAttention, model.gpuLayers,
 *              context.flashAttention, context.kvCacheKeyType y
 *              context.kvCacheValueType. Es la sonda que dirime la
 *              pregunta de VEL-1 sobre el árbol sin modificar:
 *              ninguna vía de la app expone hoy su modelo (el motor
 *              lo retiene privado, engine.ts), y esa es exactamente
 *              la brecha que la cura cierra registrando la lectura
 *              en el resultado de carga; la sonda replica las
 *              opciones al carácter porque la resolución de la
 *              librería depende de los bytes del GGUF y de las
 *              opciones, no de qué envoltorio la invocó. Tras la
 *              cura, la sonda además lee el LoadReadback del motor
 *              real (LocalEngine.load) y lo enfrenta a los getters.
 *   --compare  La comparación de salida del hueco nº 5 de rivales
 *              (clase llama.cpp #32110): el mismo modelo, dos
 *              contextos (flashAttention true y false), la misma
 *              pregunta fija, generación voraz (temperatura 0,
 *              tope 512) y la comparación de las dos salidas con
 *              su primer punto de divergencia.
 *   --bench    La tabla de velocidad: por modelo y escena, tres
 *              corridas por las dos vías reales. La fachada da el
 *              TTFT y la velocidad de generación de su evento de
 *              telemetría (la forma de G-1: solo tokens generados,
 *              denominador tras el primer token); el núcleo da su
 *              tiempo de carga y el de ask con las cifras de
 *              measuredStats, con su salvedad firmada (cuenta
 *              tokens del segmento visible sobre la llamada
 *              entera: compara corridas de este banco, no es la
 *              generación total). La tasa de evaluación de prompt
 *              se deriva: tokens del prompt (tokenizador residente
 *              sobre el texto pelado; la plantilla añade una
 *              constante idéntica en toda corrida comparada)
 *              divididos por el TTFT.
 *
 * Escenas fijas, guardadas con el banco: chat corto (~60
 * tokens), prompt largo (~2.000) y prompt muy largo (~8.000, la
 * escena de documentos). Tope de generación de 256 por defecto
 * en las celdas de velocidad (--max-tokens lo mueve por celda,
 * con su causa junto al argumento): con topes menores estos
 * Qwen3 consumen el tope dentro del bloque de pensamiento y
 * entregan vacío.
 *
 * Disciplina: el banco corre en ventana sola (la máquina para
 * él solo, bajo el candado de la suite) y con TMPDIR en la
 * partición de la casa, porque la vía del núcleo escenifica una
 * copia del GGUF en el tmpdir y /tmp es un tmpfs de 512 MB.
 * Toda cifra compara corridas de esta VM entre sí (~6 GiB de
 * RAM compartida, ~1,5 CPU compartidas, sin GPU): no es la
 * cifra de un PC real.
 *
 * Uso:
 *   npx tsx scripts/velBench.ts --probe [--model qwen3-1.7b-q4km]
 *   npx tsx scripts/velBench.ts --probe-kv (VEL-3B: la KV q8 leída de vuelta por la vía real)
 *   npx tsx scripts/velBench.ts --compare [--model ...] [--all]
 *   npx tsx scripts/velBench.ts --bench [--model ...] [--scenes short,long,xlong] [--runs 3]
 */

import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getLlama, LlamaChatSession } from "node-llama-cpp";
import { DESKTOP_CATALOG, type CatalogEntry } from "../src/core/catalog.js";
import { DEFAULT_SYSTEM_PROMPT, LocalEngine } from "../src/core/engine.js";
import { planDesktopContext, type MachineSnapshot } from "../src/core/ram.js";
import { llamaEngine, setLlamaModelsDir } from "../src/inference/LlamaEngine.js";
import { getRecentTelemetry } from "../src/inference/telemetry.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const modelsDir = path.join(root, "..", "models");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const has = (name: string): boolean => process.argv.includes(`--${name}`);

const REFERENCE_IDS = [
  "qwen3-0.6b-q4km",
  "qwen2.5-1.5b-instruct-q4km",
  "qwen3-1.7b-q4km",
  "qwen3-4b-instruct-2507-q4km",
];
/** La sonda del dirimen corre 1.7B y 4B, con el 0.6B de control. */
const PROBE_IDS = ["qwen3-0.6b-q4km", "qwen3-1.7b-q4km", "qwen3-4b-instruct-2507-q4km"];

function entries(ids: string[]): CatalogEntry[] {
  const only = arg("model");
  return ids
    .map((id) => DESKTOP_CATALOG.find((e) => e.id === id))
    .filter((e): e is CatalogEntry => e !== undefined)
    .filter((e) => only === undefined || `${e.id}.gguf` === only || e.id === only);
}

function snapshot(): MachineSnapshot {
  return { totalRamBytes: os.totalmem(), freeRamBytes: os.freemem() } as MachineSnapshot;
}

function emit(obj: Record<string, unknown>): void {
  console.log(JSON.stringify(obj));
}

/* Las escenas, fijas. El documento largo se construye desde un
 * párrafo semilla constante con secciones numeradas: es texto
 * guardado con el banco en su forma generadora, y su conteo real
 * de tokens se mide y se registra en cada corrida. */
const SEED =
  "The harbour town kept its records in a stone archive above the quay. " +
  "Every morning the keeper opened the tall windows, let the salt air move " +
  "through the shelves, and checked the tide tables against the harbourmaster's log. " +
  "Ships that arrived in the night were entered in blue ink, with their cargo, " +
  "their port of origin, and the names of their captains written in a careful hand.";

function doc(sections: number): string {
  const parts: string[] = [];
  for (let i = 1; i <= sections; i++) parts.push(`Section ${i}. ${SEED}`);
  return parts.join("\n");
}

const SCENES: Record<string, string> = {
  short:
    "What is the capital of France, and why do offline assistants matter for " +
    "people whose connection is unreliable? Answer in one short paragraph and " +
    "mention one practical example of a place where they help.",
  long:
    "Read the following harbour archive notes and write a summary of the " +
    "keeper's morning routine in your own words.\n\n" + doc(24),
  xlong:
    "Read the following harbour archive notes and write a summary of the " +
    "keeper's morning routine in your own words.\n\n" + doc(94),
};

const COMPARE_PROMPT =
  "Explain in a few sentences why the sky appears blue during the day and " +
  "what Rayleigh scattering has to do with it.";

function head(): string {
  try {
    return execSync("git rev-parse HEAD", { cwd: path.join(root, "..") }).toString().trim();
  } catch {
    return "unknown";
  }
}

/* ---------------- --probe: la sonda de lectura de vuelta -------- */

async function probeOne(entry: CatalogEntry): Promise<void> {
  const plan = planDesktopContext(entry, snapshot());
  if (!plan) {
    emit({ mode: "probe", model: entry.id, error: "el plan no aprueba este modelo en esta VM" });
    return;
  }
  const modelPath = path.join(modelsDir, `${entry.id}.gguf`);
  const llama = await getLlama({ skipDownload: true });
  const t0 = performance.now();
  const model = await llama.loadModel({ modelPath });
  const readback = {
    flashAttentionSupported: model.flashAttentionSupported,
    defaultContextFlashAttention: model.defaultContextFlashAttention,
    gpuLayers: model.gpuLayers,
  };
  const context = await model.createContext({
    contextSize: plan.contextSize,
    batchSize: 512,
    threads: 0,
  });
  const loadWallMs = Math.round(performance.now() - t0);
  emit({
    mode: "probe",
    model: entry.id,
    contextSize: plan.contextSize,
    planFit: plan.fit,
    loadWallMs,
    modelReadback: readback,
    context: {
      flashAttention: context.flashAttention,
      kvCacheKeyType: String(context.kvCacheKeyType),
      kvCacheValueType: String(context.kvCacheValueType),
    },
  });
  await context.dispose().catch(() => undefined);
  await model.dispose().catch(() => undefined);

  /* La vía real del núcleo, cronometrada; tras la cura de VEL-1
   * su LoadReadback se enfrenta a los getters de arriba. */
  const t1 = performance.now();
  const engine = await LocalEngine.load(modelsDir, entry, plan.contextSize, plan.kvCacheType);
  const engineWallMs = Math.round(performance.now() - t1);
  const engineReadback =
    (engine as unknown as { loadReadback?: unknown }).loadReadback ?? null;
  emit({
    mode: "probe-engine",
    model: entry.id,
    loadWallMs: engineWallMs,
    loadReadback: engineReadback,
  });
  await engine.unload();
}

/* ------------- --probe-kv: la KV q8 por la vía real (VEL-3B) ------------- */

/**
 * La lectura de vuelta del plan q8 sobre cargas reales: el
 * núcleo carga con el tipo "Q8_0" expreso al contexto mínimo
 * y su LoadReadback debe leer 8/8 en los getters; una
 * generación corta prueba que el contexto q8 responde. Es la
 * mitad real de VEL-3B: en esta VM ningún plan de la casa
 * nace q8 (todos verdes), así que el tipo se fuerza por el
 * parámetro, que es exactamente el que el gestor pasa cuando
 * el plan de una máquina estrecha lo declara.
 */
async function probeKvOne(entry: CatalogEntry): Promise<void> {
  const t0 = performance.now();
  const engine = await LocalEngine.load(modelsDir, entry, 2048, "Q8_0");
  const loadWallMs = Math.round(performance.now() - t0);
  const answer = await engine.ask(SCENES.short, { maxTokens: 48 });
  emit({
    mode: "probe-kv",
    model: entry.id,
    contextSize: 2048,
    kvCacheType: "Q8_0",
    loadWallMs,
    loadReadback: engine.loadReadback,
    answerTokens: answer.stats.answerTokens,
    answerNonEmpty: answer.text.length > 0,
  });
  await engine.unload();
}

/* ------------- --compare: la salida con FA y sin FA ------------- */

async function compareOne(entry: CatalogEntry): Promise<void> {
  const modelPath = path.join(modelsDir, `${entry.id}.gguf`);
  const llama = await getLlama({ skipDownload: true });
  const model = await llama.loadModel({ modelPath });
  const runWith = async (flashAttention: boolean): Promise<string> => {
    const context = await model.createContext({
      contextSize: 2048,
      batchSize: 512,
      threads: 0,
      flashAttention,
    });
    const session = new LlamaChatSession({
      contextSequence: context.getSequence(),
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
    });
    try {
      const text = await session.prompt(COMPARE_PROMPT, {
        temperature: 0,
        // 512 y no 128: con topes cortos estos Qwen3 consumen el
        // tope dentro del bloque de pensamiento y la sesión
        // entrega vacío en las dos ramas (medido el 2026-11-24:
        // la comparación con 128 devolvió dos cadenas vacías).
        maxTokens: 512,
      });
      return text.trim();
    } finally {
      try {
        session.dispose({ disposeSequence: true });
      } catch { /* disposición en mejor esfuerzo */ }
      await context.dispose().catch(() => undefined);
    }
  };
  const withFa = await runWith(true);
  const withoutFa = await runWith(false);
  let divergence = -1;
  const n = Math.min(withFa.length, withoutFa.length);
  for (let i = 0; i < n; i++) {
    if (withFa[i] !== withoutFa[i]) {
      divergence = i;
      break;
    }
  }
  if (divergence === -1 && withFa.length !== withoutFa.length) divergence = n;
  const sha = (s: string): string => createHash("sha256").update(s).digest("hex").slice(0, 16);
  emit({
    mode: "compare",
    model: entry.id,
    flashAttentionSupported: model.flashAttentionSupported,
    equal: withFa === withoutFa,
    firstDivergenceChar: divergence,
    tokensWithFa: model.tokenize(withFa).length,
    tokensWithoutFa: model.tokenize(withoutFa).length,
    shaWithFa: sha(withFa),
    shaWithoutFa: sha(withoutFa),
    withFa,
    withoutFa,
  });
  await model.dispose().catch(() => undefined);
}

/* ------------------- --bench: la tabla de velocidad ------------- */

interface RunRow {
  model: string;
  scene: string;
  run: number;
  facadeLoadMs: number;
  ttftMs: number | null;
  promptTokens: number;
  promptEvalTokPerSec: number | null;
  genTokPerSec: number | null;
  completionTokens: number | null;
  coreLoadMs: number;
  coreAskWallMs: number;
  coreAnswerTokens: number;
  coreStatsTokPerSec: number;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
}

async function benchCell(
  entry: CatalogEntry,
  sceneName: string,
  runs: number,
  maxTokens: number,
): Promise<RunRow[]> {
  const sceneText = SCENES[sceneName]!;
  const plan = planDesktopContext(entry, snapshot());
  if (!plan) {
    emit({ mode: "bench", model: entry.id, scene: sceneName, error: "sin plan en esta VM" });
    return [];
  }
  const rows: RunRow[] = [];
  for (let run = 1; run <= runs; run++) {
    /* La vía de la fachada: TTFT y generación desde su telemetría. */
    let t0 = performance.now();
    await llamaEngine.load(`${entry.id}.gguf`);
    const facadeLoadMs = Math.round(performance.now() - t0);
    const promptTokens = llamaEngine.countTokens(sceneText);
    t0 = performance.now();
    await llamaEngine.generate({
      messages: [{ role: "user", content: sceneText }],
      nPredict: maxTokens,
      telemetryContext: { taskType: "vel-bench" },
    });
    const ev = getRecentTelemetry(1)[0];
    const ttftMs = ev?.ttftMs ?? null;
    await llamaEngine.unload();

    /* La vía del núcleo: carga y ask con sus cifras firmadas. */
    t0 = performance.now();
    const engine = await LocalEngine.load(modelsDir, entry, plan.contextSize);
    const coreLoadMs = Math.round(performance.now() - t0);
    t0 = performance.now();
    const ans = await engine.ask(sceneText, maxTokens);
    const coreAskWallMs = Math.round(performance.now() - t0);
    await engine.unload();

    const row: RunRow = {
      model: entry.id,
      scene: sceneName,
      run,
      facadeLoadMs,
      ttftMs,
      promptTokens,
      promptEvalTokPerSec:
        ttftMs !== null && ttftMs > 0 ? promptTokens / (ttftMs / 1000) : null,
      genTokPerSec: ev?.tokensPerSec ?? null,
      completionTokens: ev?.completionTokens ?? null,
      coreLoadMs,
      coreAskWallMs,
      coreAnswerTokens: ans.stats.answerTokens,
      coreStatsTokPerSec: ans.stats.tokensPerSecond,
    };
    rows.push(row);
    emit({ mode: "bench-run", ...row });
  }
  const med = (f: (r: RunRow) => number | null): number | null => {
    const xs = rows.map(f).filter((x): x is number => x !== null);
    return xs.length > 0 ? Math.round(median(xs) * 100) / 100 : null;
  };
  emit({
    mode: "bench-median",
    model: entry.id,
    scene: sceneName,
    runs: rows.length,
    promptTokens: rows[0]?.promptTokens ?? 0,
    facadeLoadMs: med((r) => r.facadeLoadMs),
    ttftMs: med((r) => r.ttftMs),
    promptEvalTokPerSec: med((r) => r.promptEvalTokPerSec),
    genTokPerSec: med((r) => r.genTokPerSec),
    coreLoadMs: med((r) => r.coreLoadMs),
    coreAskWallMs: med((r) => r.coreAskWallMs),
    coreStatsTokPerSec: med((r) => r.coreStatsTokPerSec),
    dispersion: {
      ttftMs: rows.map((r) => r.ttftMs),
      promptEvalTokPerSec: rows.map((r) => r.promptEvalTokPerSec),
      genTokPerSec: rows.map((r) => r.genTokPerSec),
    },
  });
  return rows;
}

/* ------------------------------ main ---------------------------- */

const mode = has("probe-kv")
  ? "probe-kv"
  : has("probe")
    ? "probe"
    : has("compare")
      ? "compare"
      : has("bench")
        ? "bench"
        : null;
if (mode === null) {
  console.error("Uso: velBench.ts --probe | --probe-kv | --compare | --bench [--model <fichero>] [--scenes a,b] [--runs n] [--all]");
  process.exit(1);
}
emit({
  mode: "header",
  bench: mode,
  head: head(),
  machine: {
    totalRamBytes: os.totalmem(),
    freeRamBytes: os.freemem(),
    parallelism: os.availableParallelism(),
  },
  when: new Date().toISOString(),
});

if (mode === "probe") {
  for (const entry of entries(PROBE_IDS)) await probeOne(entry);
} else if (mode === "probe-kv") {
  for (const entry of entries(["qwen3-0.6b-q4km", "qwen3-1.7b-q4km"])) await probeKvOne(entry);
} else if (mode === "compare") {
  const ids = has("all") ? REFERENCE_IDS : ["qwen3-0.6b-q4km", "qwen3-1.7b-q4km"];
  for (const entry of entries(ids)) await compareOne(entry);
} else {
  setLlamaModelsDir(modelsDir);
  const scenes = (arg("scenes") ?? "short,long,xlong").split(",").filter((s) => s in SCENES);
  const runs = Number(arg("runs") ?? "3");
  // El tope de generación de las celdas: 256 por defecto. Las
  // cantidades juzgadas (TTFT y tasa de evaluación de prompt)
  // se miden antes de la generación y no dependen del tope; el
  // tope solo recorta la cola de cada generación, que en esta
  // VM es el 70-85 % del coste de una corrida (medido el
  // 2026-11-24: ask del núcleo de 227-628 s contra TTFT de
  // 28-87 s en las celdas largas). Cada celda se compara antes
  // y después con EL MISMO tope, asentado en su registro.
  const maxTokens = Number(arg("max-tokens") ?? "256");
  emit({ mode: "bench-config", maxTokens, runs });
  for (const entry of entries(REFERENCE_IDS)) {
    for (const scene of scenes) await benchCell(entry, scene, runs, maxTokens);
  }
}
emit({ mode: "footer", bench: mode, when: new Date().toISOString() });
