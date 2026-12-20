/**
 * El registro de reciclados de la válvula del CrashGuard
 * (`m02-registro.jsonl`): una línea JSON por evento, sin
 * contenido de la persona (marcas de tiempo y lecturas de
 * memoria/contexto). Vive sin cifrar en la carpeta de datos
 * y muere con la bóveda (está en el censo de vaultWipe).
 *
 * P-07: el fichero nació sin tope ni rotación y crecía una
 * línea por reciclado para siempre. La cura es la forma de
 * los topes de la casa (el diario de red capa en 500, el
 * registro de acciones en 200, la telemetría en 1.000): poda
 * por conteo con histéresis. Tope de 1.000 líneas; al
 * cruzarlo, el fichero se reescribe con las 500 más
 * recientes, para no pagar la poda en cada evento (los
 * eventos son raros: un reciclado es una deriva de memoria,
 * no un latido).
 *
 * El contrato del escritor es el que la sede ya declaraba:
 * un fallo del apéndice o de la poda no toca la activación
 * que disparó el reciclado. Todo error se traga aquí dentro
 * y nada se propaga.
 */
import { appendFile, readFile, writeFile } from "node:fs/promises";

/** Tope de líneas del registro: al cruzarlo se poda. */
export const RECYCLE_LOG_MAX_LINES = 1000;
/** Líneas que la poda conserva: las más recientes. */
export const RECYCLE_LOG_KEEP_LINES = 500;

/**
 * La poda pura: entran las líneas (sin el terminador) y sale
 * el contenido podado, o null si no hay nada que podar. Con
 * más de `maxLines` conserva las `keepLines` últimas, en su
 * orden; con el tope exacto o por debajo, null (la poda es
 * idempotente: podar lo podado no cambia nada).
 */
export function pruneRecycleLogLines(
  lines: readonly string[],
  maxLines: number = RECYCLE_LOG_MAX_LINES,
  keepLines: number = RECYCLE_LOG_KEEP_LINES,
): string[] | null {
  if (lines.length <= maxLines) return null;
  return lines.slice(lines.length - keepLines);
}

/** El contenido entero del fichero, podado o null si no toca. */
export function pruneRecycleLogContent(content: string): string | null {
  const trailing = content.endsWith("\n");
  const lines = content.split("\n");
  if (trailing) lines.pop();
  const pruned = pruneRecycleLogLines(lines);
  if (pruned === null) return null;
  return pruned.join("\n") + "\n";
}

async function appendAndPrune(file: string, line: string): Promise<void> {
  await appendFile(file, line, "utf8");
  let content: string;
  try {
    content = await readFile(file, "utf8");
  } catch {
    return; // ilegible tras escribir: se deja como está, sin propagar
  }
  const pruned = pruneRecycleLogContent(content);
  if (pruned !== null) {
    await writeFile(file, pruned, "utf8");
  }
}

// La cadena que serializa los apéndices: dos reciclados
// cercanos no se pisan la reescritura de la poda.
let recycleLogChain: Promise<void> = Promise.resolve();

/**
 * Añade una línea al registro y aplica la poda tras el
 * apéndice, serializado con los demás eventos. Nunca
 * rechaza: el fallo queda dentro, como manda el contrato
 * de la sede. Devuelve la promesa de la cadena para que las
 * pruebas puedan esperar el asentamiento.
 */
export function appendRecycleLogLine(file: string, line: string): Promise<void> {
  recycleLogChain = recycleLogChain
    .then(() => appendAndPrune(file, line))
    .catch(() => undefined); // silencio-justificado: el registro es de mejor esfuerzo; su fallo no tumba la cadena ni llega a quien recicla
  return recycleLogChain;
}
