/**
 * #118-B · El adaptador del banco de velocidad: cablea el
 * núcleo puro (`src/eval/speedBench.ts`) al motor
 * residente por la vía real de generación.
 *
 * El modelo del banco es el residente de la app: el que
 * el motor ya tiene cargado, o el activo de chat que los
 * ajustes nombran (la misma resolución del pipeline de
 * turnos, `getActiveModelId("llm")`). Si no hay ninguno,
 * el banco no corre y esto devuelve null: la superficie
 * ni lo ofrece en ese caso.
 *
 * Si el motor aún no lo tiene cargado, el banco lo carga
 * por la puerta del motor y cronometra esa carga: es el
 * «tiempo de carga» de la tarjeta de resultado. Si ya
 * estaba cargado, no hay carga que cronometrar y la
 * tarjeta lo dice.
 *
 * Cada pasada genera por `llamaEngine.generate` con el
 * contexto de telemetría «speed-bench»: el motor asienta
 * su evento con la medida de la casa (tokens y tiempo de
 * la generación asentada) y el adaptador lee ESE evento
 * para traer la medida al núcleo. La medida del banco
 * queda así distinguida en el registro, y el resumen de
 * velocidad vivida del gestor la excluye de su mediana.
 */
import {
  runSpeedBench,
  SPEED_BENCH_N_PREDICT,
  SPEED_BENCH_PROMPT,
  type SpeedBenchResult,
} from "../../src/eval/speedBench.js";
import { llamaEngine } from "../../src/inference/LlamaEngine.js";
import { getRecentTelemetry } from "../../src/inference/telemetry.js";
import { getActiveModelId } from "../../src/models/settings.js";

export interface ProductionBenchResult extends SpeedBenchResult {
  /** El id del modelo medido (sin .gguf). */
  modelId: string;
  /** Cuánto tardó la carga cuando el banco la hizo; 0 si ya estaba cargado. */
  loadMs: number;
  /** True si el motor ya tenía el modelo cargado al arrancar el banco. */
  alreadyLoaded: boolean;
}

export async function runProductionSpeedBench(
  signal?: AbortSignal,
): Promise<ProductionBenchResult | null> {
  let filename = llamaEngine.getModelInfo()?.filename ?? null;
  const alreadyLoaded = filename !== null;
  if (filename === null) {
    const activeId = await getActiveModelId("llm").catch(() => null);
    if (!activeId) return null;
    filename = `${activeId}.gguf`;
  }
  let loadMs = 0;
  if (!alreadyLoaded) {
    const t0 = Date.now();
    await llamaEngine.load(filename);
    loadMs = Date.now() - t0;
  }
  // E-2 (curas de la auditoría de #118-B): la señal viaja
  // a las dos capas — a la generación, que la fachada ya
  // honra (su aborto asienta el evento con stopReason
  // «stopped»), y al núcleo, que dirime el resultado. Si
  // la señal se aborta durante la carga de arriba, no hay
  // más cura que la del núcleo: su primera comprobación
  // devuelve «sin medida» con el loadMs ya cronometrado.
  const result = await runSpeedBench({
    signal,
    generateOnce: async () => {
      const before = getRecentTelemetry(500).filter((e) => e.taskType === "speed-bench").length;
      await llamaEngine.generate({
        prompt: SPEED_BENCH_PROMPT,
        nPredict: SPEED_BENCH_N_PREDICT,
        signal,
        telemetryContext: { taskType: "speed-bench" },
      });
      const mine = getRecentTelemetry(500).filter((e) => e.taskType === "speed-bench");
      const ev = mine.length > before ? mine[mine.length - 1] : undefined;
      // E-2: una pasada parada no cuenta como medida
      // aunque el evento traiga cifra: si su evento propio
      // asentó «stopped», o la señal ya estaba abortada al
      // volver la generación, la pasada no asentó medida.
      if (ev?.stopReason === "stopped" || signal?.aborted) {
        return { settledTokPerSec: null, completionTokens: ev?.completionTokens ?? 0 };
      }
      return {
        settledTokPerSec: ev?.tokensPerSec ?? null,
        completionTokens: ev?.completionTokens ?? 0,
      };
    },
  });
  return { ...result, modelId: filename.replace(/\.gguf$/, ""), loadMs, alreadyLoaded };
}
