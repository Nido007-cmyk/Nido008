/**
 * #118-B · El banco de velocidad de la casa Evaluation
 * (cola de adopciones de la casa): el núcleo puro. Corre tres
 * repeticiones por la vía real de generación, cada una
 * su llamada, y resume media, mínimo y máximo de las
 * que asentaron medida.
 *
 * La medida es la de la casa, la vara sellada de la
 * tarjeta «Medido en esta computadora»: tokens y tiempo
 * de la generación ASENTADA, la que la fachada asienta
 * en su evento de telemetría al cerrar la generación.
 * El contador del motor (los timings internos de
 * llama.cpp) no es esta medida y aquí no entra ni como
 * respaldo: la cautela E-2 de la casa (una cifra que
 * cambia de vara en silencio mezcla dos series) manda
 * también en el banco. La dependencia trae las dos
 * cifras cuando existen; el núcleo solo sale con la
 * asentada.
 *
 * El núcleo no conoce la fachada, ni el motor, ni la
 * telemetría: su dependencia es una función que genera
 * una vez y devuelve la medida asentada de esa pasada.
 * Quien lo cablea (el servicio del banco en la carcasa)
 * lee esa medida del evento que el motor asentó.
 */

/** La medida de una pasada, tal como la dependencia la trae. */
export interface BenchRunMeasure {
  /** La velocidad de la generación asentada (tokens/segundo), o null si la pasada no asentó medida. */
  settledTokPerSec: number | null;
  /**
   * El contador del motor, cuando la fachada lo ofrece.
   * El núcleo lo ignora siempre: existe en el tipo para
   * que la elección quede cobrada por la batería.
   */
  engineCounterTokPerSec?: number | null;
  /** Los tokens que la pasada generó de verdad. */
  completionTokens: number;
}

export interface SpeedBenchDeps {
  /** Genera una vez, por la vía real, y trae la medida asentada de esa pasada. */
  generateOnce: () => Promise<BenchRunMeasure>;
  /**
   * La señal de parada de la persona (E-2, curas de la
   * auditoría de #118-B). El bucle la cobra en tres
   * puntos: antes de cada pasada, tras cada pasada
   * asentada y en la captura. Ante la cancelación el
   * banco devuelve el resultado «sin medida» entero:
   * ninguna pasada cuenta como asentada. Sin señal, la
   * conducta es la de siempre, byte a byte.
   */
  signal?: AbortSignal;
}

export interface SpeedBenchRun {
  tokPerSec: number;
  completionTokens: number;
}

export interface SpeedBenchResult {
  /** Las pasadas que asentaron medida, en orden. */
  runs: SpeedBenchRun[];
  /** Las pasadas que fallaron o no asentaron medida. */
  failures: number;
  /** Media de las asentadas; null cuando ninguna asentó («sin medida», nunca un cero). */
  mean: number | null;
  min: number | null;
  max: number | null;
}

/** Tres repeticiones: el número del banco, declarado en un solo sitio. */
export const SPEED_BENCH_REPETITIONS = 3;

/**
 * El prompt del banco: fijo, corto y de la casa. No sale
 * de ningún texto del usuario ni de ninguna conversación:
 * el banco mide el modelo, no el contenido de nadie.
 */
export const SPEED_BENCH_PROMPT =
  "Escribe un párrafo breve sobre cómo cambia el cielo a lo largo del día, desde el amanecer hasta la noche.";

/** El tope de tokens de cada pasada del banco: bastante para una medida real, sin convertir el banco en una generación larga. */
export const SPEED_BENCH_N_PREDICT = 128;

/**
 * El suelo de tokens de una pasada que cuenta como
 * medida (E-4, curas de la auditoría de #118-B): el de
 * la casa entera, el mismo 32 que la mediana vivida
 * exige a una generación para calificar
 * (`SPEED_MIN_COMPLETION_TOKENS` en telemetry.ts). La
 * constante vive en los dos sitios con el mismo valor,
 * como viven otras constantes gemelas de la casa,
 * porque el núcleo es puro y su batería le prohíbe
 * importar la telemetría: si un día el suelo de la casa
 * cambia, cambian las dos. Una pasada bajo el suelo
 * cuenta en `failures`, bajo la letra que la tarjeta ya
 * pinta: una respuesta de una frase no midió el modelo.
 */
export const SPEED_BENCH_MIN_COMPLETION_TOKENS = 32;

export async function runSpeedBench(deps: SpeedBenchDeps): Promise<SpeedBenchResult> {
  // E-2: el resultado de la cancelación, declarado una
  // vez: «sin medida» entero, con las tres pasadas
  // contadas como no asentadas en `failures` (es la
  // contabilidad del objeto devuelto, no un fallo).
  const cancelled: SpeedBenchResult = {
    runs: [],
    failures: SPEED_BENCH_REPETITIONS,
    mean: null,
    min: null,
    max: null,
  };
  const runs: SpeedBenchRun[] = [];
  let failures = 0;
  for (let i = 0; i < SPEED_BENCH_REPETITIONS; i++) {
    // Antes de cada pasada: si está abortada, no se genera.
    if (deps.signal?.aborted) return cancelled;
    try {
      const m = await deps.generateOnce();
      // Tras cada pasada asentada: si la parada llegó
      // durante ella, su medida no cuenta.
      if (deps.signal?.aborted) return cancelled;
      // Bucle B-6: la finitud se cobra también aquí,
      // en el filtro de admisión del núcleo, y no solo
      // en la fachada que asienta la medida: Infinity
      // pasa el corte de > 0 y bastaba una pasada
      // infinita para envenenar la media y el máximo.
      // Una medida no finita de cualquier dependencia
      // cuenta como pasada sin medida (failures), bajo
      // la misma contabilidad de E-4 que las que no
      // asientan medida.
      if (
        m.settledTokPerSec !== null &&
        Number.isFinite(m.settledTokPerSec) &&
        m.settledTokPerSec > 0 &&
        m.completionTokens >= SPEED_BENCH_MIN_COMPLETION_TOKENS
      ) {
        runs.push({ tokPerSec: m.settledTokPerSec, completionTokens: m.completionTokens });
      } else {
        failures++;
      }
    } catch {
      // En la captura: una pasada que lanza con la señal
      // abortada es cancelación, no fallo.
      if (deps.signal?.aborted) return cancelled;
      // Una pasada que falla no tumba el banco: se cuenta
      // y el resultado trae las que asentaron.
      failures++;
    }
  }
  if (runs.length === 0) {
    return { runs, failures, mean: null, min: null, max: null };
  }
  const speeds = runs.map((r) => r.tokPerSec);
  const mean = speeds.reduce((a, b) => a + b, 0) / speeds.length;
  return { runs, failures, mean, min: Math.min(...speeds), max: Math.max(...speeds) };
}
