/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * especulativaBench.ts · El banco de la decodificación especulativa
 * de NIDO PC (src/inference/speculative.ts). Mide antes de prometer,
 * como el móvil (docs/perf/ESPECULATIVA_2026-11-28.md): por cada
 * pareja objetivo:borrador del catálogo firmado, genera las mismas
 * peticiones sin borrador y con él, con el predictor de borrador de
 * node-llama-cpp (DraftSequenceTokenPredictor), y compara velocidad,
 * aceptación y texto.
 *
 * NO es un fichero de suite: no corre en la CI y no suma casos.
 *
 * Uso:
 *   npx tsx scripts/especulativaBench.ts --models-dir <dir> \
 *     --pairs qwen2.5-7b-instruct-q4km:qwen2.5-0.5b-instruct-q4km[,...] \
 *     [--draft-max 4,8,16] [--min-conf 0.6] [--max-tokens 128] \
 *     [--temperature 0,0.7] [--draft-threads 0,2] [--gpu auto|off]
 *     [--out resultado.json]
 *
 * --draft-threads: hilos del contexto del borrador (0 = todos, la
 * opción de la fachada). La nota del móvil atribuye su medida lenta
 * con este predictor a que el borrador compite por los núcleos con el
 * objetivo; esta opción lo mide.
 *
 * Cada fichero se verifica en tamaño y huella antes de cargarse (la
 * vía única, verifiedModelPath). El objetivo carga con las opciones de
 * la fachada (LlamaEngine.load: flash attention «auto» con cascada,
 * lote 512, hilos 0); el borrador, igual y al mismo contexto que el
 * objetivo, como lo carga la fachada (LlamaEngine.loadDraft).
 *
 * Velocidad: tokens generados (contador de la secuencia) entre los
 * segundos desde el primer trozo de respuesta, sin el primer token
 * (la forma de G-1). Texto: la respuesta con borrador se compara con
 * la de sin borrador; con temperatura 0 deben coincidir.
 */

import os from "node:os";
import { writeFileSync } from "node:fs";
import {
  DraftSequenceTokenPredictor,
  getLlama,
  LlamaChatSession,
  type Llama,
  type LlamaContext,
  type LlamaModel,
} from "node-llama-cpp";
import { DESKTOP_CATALOG, type CatalogEntry } from "../src/core/catalog.js";
import { DEFAULT_SYSTEM_PROMPT } from "../src/core/engine.js";
import { verifiedModelPath } from "../src/core/loadPath.js";
import { draftCompatible } from "../src/inference/speculative.js";

/** Peticiones fijas: las seis del banco del móvil, en los tres idiomas. */
export const BENCH_PROMPTS: readonly { id: string; text: string }[] = [
  { id: "torniquete-es", text: "Explica paso a paso cómo poner un torniquete en un brazo que sangra mucho." },
  { id: "kit72h-en", text: "List what should go in a 72-hour emergency kit for a family of four." },
  { id: "hipotermia-es", text: "¿Cuáles son las señales de hipotermia y qué debo hacer mientras llega la ayuda?" },
  { id: "vecino-en", text: "Write a short message to my neighbor asking if they need water after the storm." },
  { id: "contar-es", text: "Cuenta del 1 al 30, un número por línea." },
  { id: "terremoto-pt", text: "O que devo fazer durante e depois de um terremoto se estiver em casa?" },
];

interface Args {
  modelsDir: string;
  pairs: { target: CatalogEntry; draft: CatalogEntry }[];
  draftMax: number[];
  minConf: number;
  maxTokens: number;
  temperatures: number[];
  draftThreads: number[];
  gpu: "auto" | false;
  out: string | null;
}

function entryById(id: string): CatalogEntry {
  const e = DESKTOP_CATALOG.find((x) => x.id === id);
  if (!e) throw new Error(`«${id}» no es un modelo del catálogo de escritorio`);
  return e;
}

function parseArgs(argv: string[]): Args {
  const get = (name: string): string | undefined => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const modelsDir = get("models-dir");
  const pairsRaw = get("pairs");
  if (!modelsDir || !pairsRaw) {
    throw new Error("uso: --models-dir <dir> --pairs objetivo:borrador[,objetivo:borrador]");
  }
  const pairs = pairsRaw.split(",").map((p) => {
    const [t, d] = p.split(":");
    if (!t || !d) throw new Error(`pareja mal escrita: «${p}»`);
    return { target: entryById(t), draft: entryById(d) };
  });
  return {
    modelsDir,
    pairs,
    draftMax: (get("draft-max") ?? "4").split(",").map((n) => Number(n)),
    minConf: Number(get("min-conf") ?? "0.6"),
    maxTokens: Number(get("max-tokens") ?? "128"),
    temperatures: (get("temperature") ?? "0").split(",").map((n) => Number(n)),
    draftThreads: (get("draft-threads") ?? "0").split(",").map((n) => Number(n)),
    gpu: get("gpu") === "off" ? false : "auto",
    out: get("out") ?? null,
  };
}

async function loadWithFacadeOptions(
  llama: Llama,
  modelPath: string,
  contextSize: number,
  gpu: "auto" | false,
): Promise<{ model: LlamaModel; context: LlamaContext }> {
  const model = await llama.loadModel({
    modelPath,
    defaultContextFlashAttention: "auto",
    gpuLayers: gpu === "auto" ? "auto" : 0,
  });
  const context = await facadeContext(model, contextSize, 0);
  return { model, context };
}

async function facadeContext(model: LlamaModel, contextSize: number, threads: number): Promise<LlamaContext> {
  const base = { contextSize, batchSize: 512, threads };
  let context: LlamaContext;
  try {
    context = await model.createContext({ ...base, flashAttention: true });
  } catch {
    context = await model.createContext({ ...base, flashAttention: false });
  }
  return context;
}

interface RunResult {
  prompt: string;
  text: string;
  outputTokens: number;
  ttftMs: number | null;
  genTokPerSec: number | null;
  validated: number;
  refuted: number;
}

async function runPrompt(
  context: LlamaContext,
  prompt: { id: string; text: string },
  opts: { maxTokens: number; temperature: number; draft?: { context: LlamaContext; maxTokens: number; minConf: number } },
): Promise<RunResult> {
  const draftSequence = opts.draft ? opts.draft.context.getSequence() : null;
  const sequence = context.getSequence(
    draftSequence
      ? {
          tokenPredictor: new DraftSequenceTokenPredictor(draftSequence, {
            maxTokens: opts.draft!.maxTokens,
            minConfidence: opts.draft!.minConf,
          }),
        }
      : undefined,
  );
  try {
    const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: DEFAULT_SYSTEM_PROMPT });
    const outBefore = sequence.tokenMeter.usedOutputTokens;
    const t0 = performance.now();
    let first: number | null = null;
    const meta = await session.promptWithMeta(prompt.text, {
      maxTokens: opts.maxTokens,
      temperature: opts.temperature,
      seed: 1234567,
      onResponseChunk: () => {
        if (first === null) first = performance.now();
      },
    });
    const t1 = performance.now();
    const outputTokens = sequence.tokenMeter.usedOutputTokens - outBefore;
    const genMs = first === null ? 0 : t1 - first;
    const preds = sequence.tokenPredictions;
    return {
      prompt: prompt.id,
      text: meta.responseText,
      outputTokens,
      ttftMs: first === null ? null : first - t0,
      genTokPerSec: genMs > 0 && outputTokens > 1 ? ((outputTokens - 1) / genMs) * 1000 : null,
      validated: preds.validated,
      refuted: preds.refuted,
    };
  } finally {
    await sequence.dispose().catch(() => undefined);
    if (draftSequence) await draftSequence.dispose().catch(() => undefined);
  }
}

function totals(runs: RunResult[]): { tokens: number; seconds: number; tokPerSec: number } {
  let tokens = 0;
  let seconds = 0;
  for (const r of runs) {
    if (r.genTokPerSec === null) continue;
    tokens += r.outputTokens - 1;
    seconds += (r.outputTokens - 1) / r.genTokPerSec;
  }
  return { tokens, seconds, tokPerSec: seconds > 0 ? tokens / seconds : 0 };
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const llama = await getLlama({ gpu: args.gpu === false ? false : "auto" });
  const machine = {
    platform: `${os.platform()} ${os.release()}`,
    cpu: os.cpus()[0]?.model ?? "?",
    cores: os.cpus().length,
    totalRamGiB: +(os.totalmem() / 2 ** 30).toFixed(1),
    gpu: llama.gpu,
  };
  console.log(JSON.stringify({ machine }));
  const contextSize = 2048;
  const report: unknown[] = [];
  for (const pair of args.pairs) {
    const targetPath = await verifiedModelPath(args.modelsDir, pair.target);
    const draftPath = await verifiedModelPath(args.modelsDir, pair.draft);
    const target = await loadWithFacadeOptions(llama, targetPath, contextSize, args.gpu);
    // Calentamiento: la primera generación paga cachés frías.
    await runPrompt(target.context, { id: "warmup", text: "Hola." }, { maxTokens: 8, temperature: 0 });
    const draftLoaded = await loadWithFacadeOptions(llama, draftPath, contextSize, args.gpu);
    const pairName = `${pair.target.id}+${pair.draft.id}`;
    // El chequeo que la fachada hace al cargar: una pareja que la
    // librería no da por compatible no se mide, se anota.
    if (!draftCompatible(target.context, draftLoaded.context)) {
      console.log(JSON.stringify({ pair: pairName, incompatible: true }));
      report.push({ pair: pairName, incompatible: true });
      await draftLoaded.context.dispose();
      await draftLoaded.model.dispose();
      await target.context.dispose();
      await target.model.dispose();
      continue;
    }
    const bases: unknown[] = [];
    const configs: unknown[] = [];
    for (const temperature of args.temperatures) {
      const base: RunResult[] = [];
      for (const p of BENCH_PROMPTS) base.push(await runPrompt(target.context, p, { maxTokens: args.maxTokens, temperature }));
      const baseT = totals(base);
      bases.push({
        temperature,
        tokPerSec: +baseT.tokPerSec.toFixed(2),
        perPrompt: base.map((r) => ({ prompt: r.prompt, tokPerSec: r.genTokPerSec, tokens: r.outputTokens })),
      });
      console.log(JSON.stringify({ pair: pairName, mode: "base", temperature, tokPerSec: +baseT.tokPerSec.toFixed(2) }));
      for (const threads of args.draftThreads) {
        const draftContext =
          threads === 0 ? draftLoaded.context : await facadeContext(draftLoaded.model, contextSize, threads);
        for (const n of args.draftMax) {
          const runs: RunResult[] = [];
          for (const p of BENCH_PROMPTS) {
            runs.push(
              await runPrompt(target.context, p, {
                maxTokens: args.maxTokens,
                temperature,
                draft: { context: draftContext, maxTokens: n, minConf: args.minConf },
              }),
            );
          }
          const t = totals(runs);
          const validated = runs.reduce((acc, r) => acc + r.validated, 0);
          const refuted = runs.reduce((acc, r) => acc + r.refuted, 0);
          const perPrompt = runs.map((r, i) => ({
            prompt: r.prompt,
            speedup:
              base[i]!.genTokPerSec && r.genTokPerSec ? +(r.genTokPerSec / base[i]!.genTokPerSec!).toFixed(2) : null,
            acceptance: r.validated + r.refuted > 0 ? +(r.validated / (r.validated + r.refuted)).toFixed(2) : null,
            sameText: r.text === base[i]!.text,
          }));
          const cfg = {
            temperature,
            draftThreads: threads,
            draftMax: n,
            minConf: args.minConf,
            tokPerSec: +t.tokPerSec.toFixed(2),
            speedup: baseT.tokPerSec > 0 ? +(t.tokPerSec / baseT.tokPerSec).toFixed(2) : null,
            acceptance: validated + refuted > 0 ? +(validated / (validated + refuted)).toFixed(2) : null,
            perPrompt,
          };
          configs.push(cfg);
          console.log(JSON.stringify({ pair: pairName, mode: "draft", ...cfg }));
        }
        if (draftContext !== draftLoaded.context) await draftContext.dispose();
      }
    }
    report.push({ pair: pairName, bases, configs });
    await draftLoaded.context.dispose();
    await draftLoaded.model.dispose();
    await target.context.dispose();
    await target.model.dispose();
  }
  const out = { machine, maxTokens: args.maxTokens, report };
  if (args.out) writeFileSync(args.out, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
