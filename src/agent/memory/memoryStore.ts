/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * memoryStore.ts — NIDO PC: memoria persistente del agente, 100% en
 * el equipo.
 *
 * Porte entero del almacén del móvil (cadena de curas, H-01). Hasta
 * esta cura el módulo era la costura en memoria de la tanda 11 y lo
 * guardado se perdía en cada reinicio del proceso; el contrato que
 * los consumidores ya usan no cambia (las mismas firmas nombre a
 * nombre): cambia dónde vive el dato.
 *
 * USA EL DatabaseManager centralizado (`src/security/databaseManager`):
 * - Una sola conexión a `nido_memory.db` compartida con task/skills stores
 * - WriteQueue global, wipe gate y epoch centralizados
 * - SQLCipher fail-closed, cero fallback a plaintext
 *
 * Las funciones de lifecycle (getMemoryDb, writeMemoryTransaction, etc.)
 * delegan al DatabaseManager. Las funciones CRUD usan esas primitivas.
 */

// Tipo local con la forma del handle seguro (ver databaseManager.ts).
interface SQLiteDatabase {
  execAsync(sql: string): Promise<void>;
  getAllAsync<T = unknown>(sql: string, params?: unknown[]): Promise<T[]>;
  getFirstAsync<T = unknown>(sql: string, params?: unknown[]): Promise<T | null>;
  runAsync(sql: string, params?: unknown[]): Promise<{ lastInsertRowId: number; changes: number }>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
  closeAsync(): Promise<void>;
}

/**
 * Los tipos de la memoria (en el móvil viven en `./types`; aquí los
 * exporta el propio almacén, que es de donde los consumidores de PC
 * ya los importan). Modelan lo mismo que la memoria de un asistente
 * en la nube (hechos, preferencias, personas, diario), pero todo
 * vive cifrado en el equipo.
 */
export interface Fact {
  id: string;
  content: string;
  category: "general" | "preference" | "goal" | "event";
  confidence: number; // 0..1 — 1.0 = lo dijo el usuario, menor = inferido
  // TASK-DELEGATION 2026-10-08: "peer" = fact escrito por un NIDO par
  // (namespaced peer:<pk>:), nunca se mezcla con facts del dueño.
  source: "user" | "inferred" | "peer";
  createdAt: string;
  updatedAt: string;
}

export interface Preference {
  key: string; // p.ej. 'language' | 'tone' | 'name'
  value: string;
  updatedAt: string;
}

export interface Person {
  id: string;
  name: string;
  relationship?: string;
  notes?: string;
  updatedAt: string;
}

export interface DailyLogEntry {
  id: string;
  day: string; // YYYY-MM-DD
  entry: string;
  createdAt: string;
}

/** Lo que el agente inyecta en el contexto de cada conversación. */
export interface MemorySnapshot {
  facts: Fact[];
  preferences: Preference[];
  people: Person[];
  recentLog: DailyLogEntry[];
}

/**
 * H6-2026-10-06: tope de longitud por ítem de memoria (~125 tokens).
 * Un fact gigante ya no hace que se descarte toda la memoria.
 */
export const MAX_FACT_CONTENT_CHARS = 500;
export const MAX_PREFERENCE_VALUE_CHARS = 500;
export const MAX_PERSON_NOTES_CHARS = 500;
import {
  getDatabase,
  writeTransaction,
  wipeDatabase,
  getDatabaseEpoch,
} from "../../security/databaseManager.js";
import { isCalendarRepeat, isReminderRepeat, nextOccurrence, type ReminderRepeat } from "./reminderRepeat.js";
import { factAttribute, attributeValuesMatch } from "./factAttribute.js";

const DB_NAME = "nido_memory.db";
/** Nombre del fichero de la base de memoria (lo necesita appReset para verificar el borrado). */
export const MEMORY_DB_NAME = DB_NAME;

/**
 * Generación actual del ciclo de vida de la base de memoria. Los módulos
 * que cachean estado derivado del esquema (p. ej. el DDL de p2p/store) la
 * usan para invalidar su caché tras Clear All Data: sin esto, el flag
 * "ya migrado" sobrevivía al wipe y la base nueva quedaría sin tablas.
 *
 * DELEGADO al DatabaseManager: todos los stores comparten el mismo epoch.
 */
export function getMemoryDbEpoch(): number {
  return getDatabaseEpoch();
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * DELEGADO al DatabaseManager: todos los stores comparten la misma conexión.
 * @deprecated Usar getDatabase() del DatabaseManager directamente.
 */
export function getMemoryDb(): Promise<SQLiteDatabase> {
  return getDatabase();
}

/**
 * Escrituras serializadas. DELEGADO al DatabaseManager.
 *
 * Exportada para que el store P2P (`src/p2p/store.ts`, que vive en esta
 * misma base) pase por el MISMO guard de epoch: un único epoch por base,
 * una única cola serializada.
 */
export function writeMemoryTransaction<T>(
  work: (db: SQLiteDatabase) => Promise<T>
): Promise<T> {
  return writeTransaction(work);
}

// ---------------------------------------------------------------- facts

export async function saveFact(input: {
  content: string;
  category?: Fact["category"];
  confidence?: number;
  source?: Fact["source"];
}): Promise<Fact> {
  // H6-2026-10-06: cap por ítem para que un fact gigante no rompa el
  // presupuesto de contexto (antes: se descartaba TODA la memoria).
  const content = (input.content ?? "").slice(0, MAX_FACT_CONTENT_CHARS);
  // DEDUP-2026-10-08: si ya existe un fact casi idéntico, actualizarlo en
  // vez de insertar un duplicado (el usuario repite el dato con otras palabras).
  // R1-2026-10-08: el dedup está acotado a la MISMA fuente. Sin esto, un fact
  // de un peer ("peer:abc: mom birthday march 15") matcheaba por inclusión
  // un fact del dueño ("mom birthday march 15") y SOBREESCRIBÍA su fila:
  // corrupción ciega de la memoria del dueño por contenido remoto.
  const existing = await findSimilarFact(content, input.source ?? "user");
  if (existing) {
    // Cura 13 de la ronda 2 (H-15): si lo cazado es el par
    // de negación del entrante, no hay fusión que valga:
    // la fila se ACTUALIZA con el contenido entrante
    // (corrección: gana lo último dicho). Sin esta rama,
    // guardado «no tomo café» y entrante «tomo café», la
    // fusión se quedaba el texto más largo — el «no» —
    // y la afirmación se perdía en silencio.
    const merged = negationPair(content, existing.content)
      ? content
      : mergeFactContent(content, existing.content);
    const updatedAt = new Date().toISOString();
    await writeMemoryTransaction(async (db) => {
      await db.runAsync("UPDATE facts SET content = ?, updated_at = ? WHERE id = ?;", [
        merged,
        updatedAt,
        existing.id,
      ]);
    });
    return { ...existing, content: merged, updatedAt };
  }
  // N-02: si el Jaccard no cazó nada, la pasada de atributo sobre los
  // facts de la misma fuente (factAttribute.ts): los duplicados entre
  // idiomas miden 0,00–0,25 y conviven — incluido el contradictorio.
  // Misma clave y mismo valor (o multivaluado): se fusiona en esa
  // fila. Misma clave de valor único con valor distinto: es una
  // corrección y gana lo nuevo. Sin clave: se guarda como siempre.
  const attrHit = await findAttributeFact(content, input.source ?? "user");
  if (attrHit) {
    const newContent = attrHit.replace ? content : mergeFactContent(content, attrHit.fact.content);
    const updatedAt = new Date().toISOString();
    await writeMemoryTransaction(async (db) => {
      await db.runAsync("UPDATE facts SET content = ?, updated_at = ? WHERE id = ?;", [
        newContent,
        updatedAt,
        attrHit.fact.id,
      ]);
    });
    return { ...attrHit.fact, content: newContent, updatedAt };
  }
  const fact: Fact = {
    id: newId(),
    content,
    category: input.category ?? "general",
    confidence: input.confidence ?? 1.0,
    source: input.source ?? "user",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  await writeMemoryTransaction(async (db) => {
    await db.runAsync(
      "INSERT INTO facts (id, content, category, confidence, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?);",
      [fact.id, fact.content, fact.category, fact.confidence, fact.source, fact.createdAt, fact.updatedAt]
    );
  });
  return fact;
}

/**
 * Qué contenido queda cuando un hecho nuevo se parece a uno guardado.
 *
 * - Si uno CONTIENE al otro, es el mismo dato con más o menos detalle: se
 *   conserva el más completo («mi perro se llama Toby» ⊂ «mi perro se
 *   llama Toby y es café»).
 * - Si solo se parecen (comparten casi todas las palabras pero alguna
 *   cambia), es una CORRECCIÓN y manda lo último que dijo el usuario.
 *
 * 0.1.41 (prueba física, Tab A9+): «mi cumpleaños es el 3 de mayo» contra
 * un «…el 5 de mayo» guardado antes da Jaccard 0,75: se tomaba como
 * duplicado y, con la misma longitud, se quedaba el VIEJO. La corrección
 * se perdía en silencio y NIDO seguía diciendo «5 de mayo».
 */
export function mergeFactContent(incoming: string, stored: string): string {
  const a = normalizeFactText(incoming);
  const b = normalizeFactText(stored);
  if (a === b) return stored;
  // Cura 13 de la ronda 2 (H-15): la contención se cobra
  // con frontera de palabra (los textos acolchados), la
  // forma que la casa ya se dio en memoryEquiv.hasWord:
  // «carnet» ya no contiene a «carne».
  if (containsWithWordBoundary(b, a)) return stored;
  if (containsWithWordBoundary(a, b)) return incoming;
  return incoming;
}

/** La contención de frases con frontera de palabra: el
 * texto contenido ha de empezar y terminar en borde de
 * palabra del que lo contiene (los dos acolchados con un
 * espacio a cada lado). */
export function containsWithWordBoundary(container: string, contained: string): boolean {
  if (!contained) return false;
  return ` ${container} `.includes(` ${contained} `);
}

const NEGATION_PREFIXES = [
  "ya no ",
  "no longer ",
  "ja nao ",
  "nunca ",
  "never ",
  "not ",
  "nao ",
  "no ",
];

/**
 * Cura 13 de la ronda 2 (H-15): el par de negación. Dos
 * hechos normalizados son par cuando uno es el otro con
 * un marcador de negación al frente («no», «ya no»,
 * «nunca», «not», «no longer», «never», «nao», «ja nao»,
 * en la forma normalizada sin acentos) y el resto casa
 * por igualdad o por contención con frontera. El par no
 * es un duplicado: es una CORRECCIÓN, y gana lo último
 * dicho, la misma doctrina que la pasada de atributo
 * cobra con replace = true.
 */
export function negationPair(a: string, b: string): boolean {
  const x = normalizeFactText(a);
  const y = normalizeFactText(b);
  const stripNegation = (s: string): string | null => {
    for (const p of NEGATION_PREFIXES) {
      if (s.startsWith(p)) return s.slice(p.length);
    }
    return null;
  };
  const restMatches = (rest: string, other: string): boolean =>
    rest === other || containsWithWordBoundary(rest, other) || containsWithWordBoundary(other, rest);
  const sx = stripNegation(x);
  if (sx !== null && restMatches(sx, y)) return true;
  const sy = stripNegation(y);
  if (sy !== null && restMatches(sy, x)) return true;
  // Ronda 16 (H-1 de la caza post-E12 16): la segunda vía,
  // la negación EN MEDIO de la frase. La del prefijo no
  // dirime «yo ya no vivo en Tucson» contra «yo vivo en
  // Tucson»: el marcador no está al frente, la contención
  // no trae el par y el Jaccard se diluye a 0,67–0,71 con
  // los dos tokens del marcador, así que las dos filas
  // convivían y entraban juntas en el contexto del turno.
  return negationPairMedial(x, y);
}

/**
 * Ronda 16 (H-1): los marcadores de negación en medio de
 * la frase, como secuencias de tokens sobre el texto ya
 * normalizado. Es la unión de los prefijos que
 * NEGATION_PREFIXES declara con las contracciones
 * inglesas que la normalización parte en dos tokens
 * («don't» llega como «don t») y los compuestos con
 * do/does/did: ningún marcador nuevo de significado, solo
 * de posición y de forma partida. Los compuestos van
 * primero en la tabla: retirar solo «not» de «do not»
 * dejaría un «do» huérfano y el resto no casaría con
 * nada.
 */
const NEGATION_MEDIAL_MARKERS: string[][] = [
  ["ya", "no"],
  ["no", "longer"],
  ["ja", "nao"],
  ["do", "not"],
  ["does", "not"],
  ["did", "not"],
  ["don", "t"],
  ["doesn", "t"],
  ["didn", "t"],
  ["isn", "t"],
  ["aren", "t"],
  ["can", "t"],
  ["won", "t"],
  ["no"],
  ["not"],
  ["nao"],
  ["nunca"],
  ["never"],
  ["jamais"],
];

/**
 * Ronda 16 (H-1): el sobrante admisible cuando el resto
 * reducido contiene al otro texto (o al revés). Retirado
 * el marcador, el resto ha de ser EL MISMO hecho: si el
 * sobrante trae un solo token de contenido, la vía no
 * dirime (ese par conserva el desenlace de siempre: la
 * fusión con detalle si la traída ordinaria caza, la
 * convivencia si no). La lista es la SIG_STOP de
 * factAttribute.ts (los artículos, cópulas y temporales
 * de su familia) más los temporales «todavía», «aún»,
 * «ainda» y los sujetos que los marcos de la propia
 * pasada tratan como opcionales («yo», «eu», «i»). Se
 * declara aquí y no se importa: factAttribute no exporta
 * su lista y acoplarse a su interior es peor que declarar
 * la unión en el sitio que la usa.
 */
const MEDIAL_LEFTOVER_OK = new Set([
  "el", "la", "los", "las", "un", "una", "unos", "unas", "the", "a", "an",
  "o", "os", "as", "um", "uma", "de", "del", "do", "da", "es", "is", "e",
  "ahora", "now", "agora", "desde", "since", "hoje", "today",
  "actualmente", "currently",
  "todavia", "aun", "ainda",
  "yo", "eu", "i",
]);

/** Retira UNA ocurrencia de un marcador medial
 * (compuestos primero, posiciones en orden) y devuelve el
 * resto como tokens; null si el texto normalizado no trae
 * ningún marcador. */
function stripMedialNegation(norm: string): string[] | null {
  const tokens = norm.split(" ").filter(Boolean);
  for (const marker of NEGATION_MEDIAL_MARKERS) {
    for (let i = 0; i + marker.length <= tokens.length; i++) {
      let hit = true;
      for (let k = 0; k < marker.length; k++) {
        if (tokens[i + k] !== marker[k]) {
          hit = false;
          break;
        }
      }
      if (hit) return [...tokens.slice(0, i), ...tokens.slice(i + marker.length)];
    }
  }
  return null;
}

/**
 * Auditoría final (H-6, contraste con la forma final del
 * móvil 0.1.131): el relleno que la cláusula de negación
 * puede saltar. «really»/«realmente» son intensificadores
 * desnudos y «nada» el sobrante de la negación española:
 * sin saltarlos, «no me gusta nada el té» convivía con
 * «me gusta el té» y «I really don't like coffee» con
 * «I like coffee» (medido por saveFact). La pareja pegada
 * «at all» solo vale AL FINAL del lado largo («at all in
 * the morning» sigue conviviendo) y el cuantificador
 * suelto nunca es relleno («I don't like all the coffee»
 * y «no me gusta todo el café» siguen conviviendo: sus
 * guardas quedan fijadas en la batería de contraste).
 */
const MEDIAL_FILLER_TOKENS = new Set(["really", "realmente", "nada"]);

function dropMedialFillers(tokens: string[]): string[] {
  const out = tokens.filter((t) => !MEDIAL_FILLER_TOKENS.has(t));
  // La pareja pegada «at all», solo como cola del lado.
  if (out.length >= 2 && out[out.length - 2] === "at" && out[out.length - 1] === "all") {
    return out.slice(0, -2);
  }
  return out;
}

/**
 * Segunda auditoría (H-6, la junta de entrada): el conjunto de
 * relleno saltable de la lectura de marco. Es la UNIÓN de las dos
 * tablas que PC reparte (MEDIAL_LEFTOVER_OK y los intensificadores
 * de MEDIAL_FILLER_TOKENS): la tabla única del móvil
 * (NEGATION_LEFTOVER_OK) trae «really» y «realmente» dentro, y una
 * lectura que no los saltara se comportaría distinta que la suya
 * en los marcos que los traen. «nada» NO entra: en el móvil no es
 * relleno de la aguja, es palabra juzgada del sobrante (la tabla
 * de abajo), y mezclar los dos papeles movería las guardas.
 */
const FRAME_LEFTOVER_OK = new Set([...MEDIAL_LEFTOVER_OK, "really", "realmente"]);

/** Las palabras de «ninguna cosa» de los tres idiomas: el
 * sobrante admisible de la cláusula (B) cuando es entero de esta
 * clase (el intensificador «no me gusta nada el té» deja solo
 * «nada» fuera del marco). Forma servida del móvil. */
const NOTHING_VALUE_TOKENS = new Set(["nada", "nothing", "none", "nenhum", "ninguno", "ninguna"]);

/**
 * Segunda auditoría (H-6): el marco `needle` leído sobre `hay`
 * como subsecuencia, con los tokens de RELLENO de la aguja
 * (FRAME_LEFTOVER_OK) saltables: la corrección inglesa con
 * «isn't» pierde la cópula que el afirmado sí trae («my cat
 * isn't called Luna» contra «my cat is called Luna»: el
 * marcador se llevó el «is» y la subsecuencia estricta no
 * casaba). Devuelve el sobrante de `hay`, o null si algún token
 * de contenido de la aguja no casa o casan menos de dos (un
 * marco de un solo token no dirime nada). La guarda de los dos
 * tokens vive DENTRO de la función, como en el móvil: sin ella
 * la cláusula dirimiría marcos de una palabra que el móvil no
 * dirime. Porte verbatim de la forma servida del móvil
 * (0.1.131), con la tabla renombrada a su unión de PC.
 */
function matchFrameLeftover(needle: string[], hay: string[]): string[] | null {
  const out: string[] = [];
  let i = 0;
  let contentMatched = 0;
  for (const t of hay) {
    // Saltar el relleno de la aguja que no es este token.
    while (i < needle.length && needle[i] !== t && FRAME_LEFTOVER_OK.has(needle[i])) i++;
    if (i < needle.length && needle[i] === t) {
      if (!FRAME_LEFTOVER_OK.has(needle[i])) contentMatched++;
      i++;
    } else {
      out.push(t);
    }
  }
  // El relleno que la aguja traiga al final también es saltable;
  // el contenido, no.
  while (i < needle.length && FRAME_LEFTOVER_OK.has(needle[i])) i++;
  if (i < needle.length) return null;
  if (contentMatched < 2) return null;
  return out;
}

/**
 * Segunda auditoría (H-6): la cláusula (B) de la comparación del
 * resto — la corrección con valor de reemplazo que REPITE el
 * marco. Cuando el resto reducido es MÁS LARGO que el otro lado,
 * el otro lado se lee como marco sobre el resto con
 * matchFrameLeftover y el par se acepta si el sobrante cumple
 * una de sus tres formas, medidas una a una en el móvil:
 * (i) es entero relleno declarado o palabras de «nada»;
 * (ii) abre repitiendo una palabra del afirmado;
 * (iii) repite una palabra de contenido del afirmado en
 * cualquier punto de la cola (la corrección puede abrir con su
 * sujeto o con relleno antes de repetir el marco: «she's
 * called Nala», «ahora trabajo en una escuela»).
 * El intensificador inglés «at all» vale como relleno solo como
 * pareja pegada: se retira UNA pareja adyacente en CUALQUIER
 * punto del sobrante antes de juzgar la forma (i) — en este
 * juicio sustituye a la lectura de solo-cola de
 * dropMedialFillers — y «all» suelto sigue siendo contenido
 * («I don't like all the coffee» convive). El sobrante que no
 * repite el marco sigue conviviendo («ni Rex», «té verde»
 * contra «té»). Las cláusulas (A) y (C) del móvil NO entran en
 * esta tanda: (C) ya la cubre en PC el sobrante «nada» de la
 * segunda oportunidad de restMatchesClean, y (A) es segunda
 * tanda de paridad si el carril la pide.
 */
function frameCorrectionMatches(restTokens: string[], otherTokens: string[]): boolean {
  if (restTokens.length <= otherTokens.length) return false;
  const leftover = matchFrameLeftover(otherTokens, restTokens);
  if (leftover === null) return false;
  const atAll = leftover.findIndex((t, k) => t === "at" && leftover[k + 1] === "all");
  const judged = atAll >= 0 ? [...leftover.slice(0, atAll), ...leftover.slice(atAll + 2)] : leftover;
  if (judged.every((t) => FRAME_LEFTOVER_OK.has(t) || NOTHING_VALUE_TOKENS.has(t))) return true;
  if (leftover.length > 0 && otherTokens.includes(leftover[0])) return true;
  if (leftover.some((t) => !FRAME_LEFTOVER_OK.has(t) && otherTokens.includes(t))) return true;
  return false;
}

/** El resto reducido casa con el otro texto: igualdad, o
 * contención con frontera cuyo sobrante (los tokens del
 * lado largo fuera del bloque contenido) pertenece entero
 * a la clase de relleno declarado, MEDIAL_LEFTOVER_OK. */
function restMatchesClean(restTokens: string[], other: string): boolean {
  if (restMatchesCleanRaw(restTokens, other)) return true;
  // Segunda oportunidad de H-6: la misma comparación con
  // el relleno declarado retirado de los dos lados. Solo
  // añade pares; las guardas de cuantificador viven en
  // que «all»/«todo» a secas nunca se retiran.
  const reducedRest = dropMedialFillers(restTokens);
  const reducedOther = dropMedialFillers(other.split(" ").filter(Boolean)).join(" ");
  const reducedChanged = reducedRest.join(" ") !== restTokens.join(" ") || reducedOther !== other;
  if (reducedChanged && restMatchesCleanRaw(reducedRest, reducedOther)) return true;
  // Tercera oportunidad, segunda auditoría (H-6): la
  // cláusula (B), la corrección con reemplazo que repite el
  // marco, leída con matchFrameLeftover. Solo añade pares
  // sobre el resto SIN reducir (la reducción de rellenos es
  // de la oportunidad anterior y no se mezcla con esta
  // lectura: la forma del móvil juzga el sobrante entero).
  return frameCorrectionMatches(restTokens, other.split(" ").filter(Boolean));
}

function restMatchesCleanRaw(restTokens: string[], other: string): boolean {
  const rest = restTokens.join(" ");
  if (rest === other) return true;
  const otherTokens = other.split(" ").filter(Boolean);
  const [longer, shorter] =
    restTokens.length >= otherTokens.length ? [restTokens, otherTokens] : [otherTokens, restTokens];
  const longerStr = longer.join(" ");
  const shorterStr = shorter.join(" ");
  if (!containsWithWordBoundary(longerStr, shorterStr)) return false;
  const padded = ` ${longerStr} `;
  const idx = padded.indexOf(` ${shorterStr} `);
  const before = padded
    .slice(0, idx)
    .split(" ")
    .filter(Boolean);
  const after = padded
    .slice(idx + shorterStr.length + 2)
    .split(" ")
    .filter(Boolean);
  return [...before, ...after].every((t) => MEDIAL_LEFTOVER_OK.has(t));
}

/** La segunda vía del par: uno de los dos textos
 * normalizados es el otro con un marcador de negación en
 * medio retirado, y el resto casa limpio. La comparten el
 * dirimen de saveFact (vía negationPair) y la traída de
 * findSimilarFact: si solo se extendiera una de las dos,
 * la clase volvería por la otra puerta. */
function negationPairMedial(x: string, y: string): boolean {
  const rx = stripMedialNegation(x);
  if (rx !== null && restMatchesClean(rx, y)) return true;
  const ry = stripMedialNegation(y);
  if (ry !== null && restMatchesClean(ry, x)) return true;
  return false;
}

/**
 * Normaliza un texto para COMPARAR facts: minúsculas, sin puntuación,
 * espacios simples y diacríticos plegados.
 *
 * N-03: «Lucía» y «Lucia» son el mismo hecho escrito dos veces (con y
 * sin acentos) y, sin plegar, su Jaccard caía a 0,67 < 0,75: el
 * duplicado convivía. Se pliega con la receta de la casa (NFD + fuera
 * marcas U+0300–U+036F) en este único punto, por el que pasan
 * findSimilarFact, mergeFactContent y factSimilarity. La «ñ» se
 * protege con un marcador antes de plegar y se restaura después:
 * «un año» y «un ano» son hechos distintos y NO deben colisionar.
 * Esto solo normaliza la comparación — el contenido guardado
 * conserva la ortografía del usuario; esta función nunca produce
 * el texto que se persiste.
 */
const ENYE_MARK = "\uE001";
export function normalizeFactText(s: string): string {
  return (s ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\u00F1/g, ENYE_MARK)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\uE001/g, "\u00F1")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Similitud Jaccard sobre palabras. 1 = idénticos, 0 = sin palabras en común.
 */
export function factSimilarity(a: string, b: string): number {
  const wa = new Set(normalizeFactText(a).split(" ").filter(Boolean));
  const wb = new Set(normalizeFactText(b).split(" ").filter(Boolean));
  if (wa.size === 0 || wb.size === 0) return 0;
  let inter = 0;
  for (const w of wa) if (wb.has(w)) inter++;
  return inter / (wa.size + wb.size - inter);
}

/**
 * Busca un fact existente muy similar al contenido dado.
 * Detecta: contenido idéntico normalizado, uno contenido en el otro,
 * o similitud Jaccard >= 0.75.
 *
 * R1-2026-10-08: `onlySource` acota la comparación a facts de la misma
 * fuente. Un fact de un peer NUNCA debe matchear (y por tanto sobrescribir)
 * un fact del dueño: el contenido remoto no es confiable.
 */
export async function findSimilarFact(
  content: string,
  onlySource?: Fact["source"]
): Promise<Fact | null> {
  const norm = normalizeFactText(content);
  if (!norm) return null;
  const facts = await getFacts();
  for (const f of facts) {
    if (onlySource && f.source !== onlySource) continue;
    const fn = normalizeFactText(f.content);
    if (!fn) continue;
    if (fn === norm) return f;
    // Cura 13 de la ronda 2 (H-15): contención con
    // frontera de palabra, como en mergeFactContent.
    if (containsWithWordBoundary(fn, norm) || containsWithWordBoundary(norm, fn)) return f;
    // Ronda 16 (H-1): el par de negación también trae. La
    // clase medial no llega a la mesa ni por igualdad ni
    // por contención ni por Jaccard (0,67–0,71 medidos), y
    // sin traída el dirimen extendido de negationPair no
    // corre nunca: la traída y el dirimen comparten la
    // función, o la clase vuelve por la otra puerta.
    if (negationPair(norm, fn)) return f;
    if (factSimilarity(content, f.content) >= 0.75) return f;
  }
  return null;
}

/**
 * N-02: busca un fact de la misma fuente que instancia el mismo
 * atributo cerrado que el contenido entrante. Devuelve si hay que
 * fusionar en su fila (replace=false) o si es una corrección sobre un
 * atributo de valor único (replace=true: gana lo nuevo). La acotación
 * por fuente es la de R1, heredada: un fact de un peer nunca absorbe
 * ni reemplaza uno del dueño, ni al revés.
 */
async function findAttributeFact(
  content: string,
  onlySource: Fact["source"]
): Promise<{ fact: Fact; replace: boolean } | null> {
  const incoming = factAttribute(content);
  if (!incoming) return null;
  const facts = await getFacts();
  let replaceCandidate: Fact | null = null;
  for (const f of facts) {
    if (f.source !== onlySource) continue;
    const stored = factAttribute(f.content);
    if (!stored || stored.key !== incoming.key) continue;
    if (!incoming.singleValued) return { fact: f, replace: false };
    if (attributeValuesMatch(incoming, stored)) return { fact: f, replace: false };
    // Corrección posible; se sigue por si otra fila sí fusiona.
    if (!replaceCandidate) replaceCandidate = f;
  }
  return replaceCandidate ? { fact: replaceCandidate, replace: true } : null;
}

export async function getFacts(limit?: number): Promise<Fact[]> {
  const db = await getMemoryDb();
  // Cura 14 de la ronda 2 (H-16): sin límite no hay LIMIT:
  // las superficies de DATOS (el dedup, la lista del
  // olvido, el canal de la vista de Memoria) leen el
  // almacén entero y el tope queda solo donde es
  // presentación o presupuesto de contexto, declarado
  // en cada llamador que lo pasa.
  const rows =
    limit === undefined
      ? await db.getAllAsync<any>(
          "SELECT id, content, category, confidence, source, created_at AS createdAt, updated_at AS updatedAt FROM facts ORDER BY updated_at DESC;",
        )
      : await db.getAllAsync<any>(
          "SELECT id, content, category, confidence, source, created_at AS createdAt, updated_at AS updatedAt FROM facts ORDER BY updated_at DESC LIMIT ?;",
          [limit],
        );
  return rows as Fact[];
}

/**
 * R1 FIX 2026-10-08: facts del PROPIETARIO solamente, para inyectar en el
 * contexto de sus conversaciones. Los facts con source='peer' (escritos por
 * un NIDO par vía task:remember) NUNCA entran aquí: son contenido remoto no
 * confiable y permitirlos sería inyección de prompt persistente en el agente
 * del dueño (sobrevive reboots: SQLite).
 *
 * Allowlist explícita ('user','inferred'), NO `!= 'peer'`: una fuente futura
 * desconocida no entra al contexto por defecto (fail-closed). Si algún día
 * se quiere consultar memoria de peers, debe ser por una vía separada y
 * explícitamente marcada como no confiable, nunca por el snapshot ambiental.
 */
export async function getOwnerFacts(limit?: number): Promise<Fact[]> {
  const db = await getMemoryDb();
  // Cura 14 de la ronda 2 (H-16): la misma lectura sin
  // tope que getFacts; la inyección en contexto sigue
  // pasando su 50, que es presupuesto, no superficie.
  const rows =
    limit === undefined
      ? await db.getAllAsync<any>(
          "SELECT id, content, category, confidence, source, created_at AS createdAt, updated_at AS updatedAt FROM facts WHERE source IN ('user','inferred') ORDER BY updated_at DESC;",
        )
      : await db.getAllAsync<any>(
          "SELECT id, content, category, confidence, source, created_at AS createdAt, updated_at AS updatedAt FROM facts WHERE source IN ('user','inferred') ORDER BY updated_at DESC LIMIT ?;",
          [limit],
        );
  return rows as Fact[];
}

export async function deleteFact(id: string): Promise<void> {
  await writeMemoryTransaction(async (db) => {
    await db.runAsync("DELETE FROM facts WHERE id = ?;", [id]);
  });
}

// ---------------------------------------------------------- preferences

export async function setPreference(key: string, value: string): Promise<void> {
  // H6-2026-10-06: cap por ítem.
  const cappedValue = (value ?? "").slice(0, MAX_PREFERENCE_VALUE_CHARS);
  await writeMemoryTransaction(async (db) => {
    await db.runAsync(
      "INSERT INTO preferences (key, value, updated_at) VALUES (?, ?, datetime('now')) " +
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now');",
      [key, cappedValue]
    );
  });
}

export async function getPreference(key: string): Promise<string | null> {
  const db = await getMemoryDb();
  const row = await db.getFirstAsync<{ value: string }>(
    "SELECT value FROM preferences WHERE key = ?;",
    [key]
  );
  return row?.value ?? null;
}

export async function getAllPreferences(): Promise<Preference[]> {
  const db = await getMemoryDb();
  const rows = await db.getAllAsync<any>(
    "SELECT key, value, updated_at AS updatedAt FROM preferences ORDER BY key;"
  );
  return rows as Preference[];
}

// -------------------------------------------------------------- people

export async function savePerson(input: {
  name: string;
  relationship?: string;
  notes?: string;
}): Promise<Person> {
  // DEDUP 2026-10-07: si ya existe una persona con el mismo nombre (case-insensitive),
  // actualizar en vez de duplicar.
  const existing = await getPeople();
  const normalized = input.name.toLowerCase().trim();
  const dup = existing.find((p) => p.name.toLowerCase().trim() === normalized);
  if (dup) {
    const updated: Person = {
      ...dup,
      relationship: input.relationship ?? dup.relationship,
      notes: input.notes?.slice(0, MAX_PERSON_NOTES_CHARS) ?? dup.notes,
      updatedAt: new Date().toISOString(),
    };
    await writeMemoryTransaction(async (db) => {
      await db.runAsync(
        "UPDATE people SET relationship = ?, notes = ?, updated_at = ? WHERE id = ?;",
        [updated.relationship ?? null, updated.notes ?? null, updated.updatedAt, dup.id]
      );
    });
    return updated;
  }

  const person: Person = {
    id: newId(),
    name: input.name,
    relationship: input.relationship,
    // H6-2026-10-06: cap por ítem.
    notes: input.notes?.slice(0, MAX_PERSON_NOTES_CHARS),
    updatedAt: new Date().toISOString(),
  };
  await writeMemoryTransaction(async (db) => {
    await db.runAsync(
      "INSERT INTO people (id, name, relationship, notes, updated_at) VALUES (?, ?, ?, ?, ?);",
      [person.id, person.name, person.relationship ?? null, person.notes ?? null, person.updatedAt]
    );
  });
  return person;
}

export async function getPeople(): Promise<Person[]> {
  const db = await getMemoryDb();
  const rows = await db.getAllAsync<any>(
    "SELECT id, name, relationship, notes, updated_at AS updatedAt FROM people ORDER BY updated_at DESC;"
  );
  return rows as Person[];
}

export async function deletePerson(id: string): Promise<void> {
  await writeMemoryTransaction(async (db) => {
    await db.runAsync("DELETE FROM people WHERE id = ?;", [id]);
  });
}

// ----------------------------------------------------------- daily log

export async function logDay(entry: string, day?: string): Promise<DailyLogEntry> {
  const item: DailyLogEntry = {
    id: newId(),
    day: day ?? new Date().toISOString().slice(0, 10),
    entry,
    createdAt: new Date().toISOString(),
  };
  await writeMemoryTransaction(async (db) => {
    await db.runAsync("INSERT INTO daily_log (id, day, entry, created_at) VALUES (?, ?, ?, ?);", [
      item.id,
      item.day,
      item.entry,
      item.createdAt,
    ]);
  });
  return item;
}

export async function getRecentLog(limit = 20): Promise<DailyLogEntry[]> {
  const db = await getMemoryDb();
  const rows = await db.getAllAsync<any>(
    "SELECT id, day, entry, created_at AS createdAt FROM daily_log ORDER BY created_at DESC LIMIT ?;",
    [limit]
  );
  return rows as DailyLogEntry[];
}

/** Todo lo que el agente inyecta en el contexto de cada conversación. */
export async function snapshot(): Promise<MemorySnapshot> {
  const [facts, preferences, people, recentLog] = await Promise.all([
    // R1: solo facts del propietario. Los facts de peers (source='peer')
    // quedan fuera del contexto por diseño (ver getOwnerFacts).
    getOwnerFacts(50),
    getAllPreferences(),
    getPeople(),
    getRecentLog(10),
  ]);
  return { facts, preferences, people, recentLog };
}

/**
 * Borrado total: cierra y elimina la base. La clave del Keystore se borra aparte.
 *
 * Semántica wipe-terminal (ver rag/db.resetDatabase): el epoch se invalida
 * primero y de forma síncrona, así que el trabajo encolado bajo el ciclo de
 * vida anterior falla explícitamente (DbLifecycleEndedError) en vez de
 * reabrir/repoblar la base. Sin drenaje del trabajo en vuelo (ver
 * resetDatabase §2): el reset completa aunque una transacción vieja siga
 * abierta; la terminalidad la garantizan el bump síncrono + unlink +
 * checkGone. El cierre es best-effort. R1: una base ausente es "ya limpia";
 * cualquier otro error de borrado se propaga.
 */
/**
 * DELEGADO al DatabaseManager: wipe centralizado para todos los stores.
 * Después del wipe, ningún store puede recuperar datos viejos.
 */
export async function clearMemoryDb(): Promise<void> {
  await wipeDatabase();
}

// ---------------------------------------------------------------- notes

export interface AgentNote {
  id: string;
  title: string;
  body: string;
  created_at: string;
  updated_at: string;
}

/** Guarda una nota en la base cifrada. Devuelve la nota creada. */
export async function saveNote(input: {
  title: string;
  body?: string;
  /**
   * 2026-12-05 (importar memoria): las fechas originales de una nota
   * importada. Sin ellas, la nota nace ahora, como siempre.
   */
  createdAt?: string;
  updatedAt?: string;
}): Promise<AgentNote> {
  // 0.1.20 (evidencia Tab A9+): la ruta determinista deriva el título de
  // las primeras palabras del cuerpo, así que en notas cortas título y
  // cuerpo quedaban idénticos y la lista de notas los pintaba duplicados.
  // Una nota cuyo cuerpo ES el título es una nota solo-título: cuerpo "".
  const rawBody = input.body ?? "";
  const bodyIsTitle = rawBody.trim().replace(/(?<![.,;:!?¡¿])[.,;:!?¡¿]+$/, "") === input.title.trim();
  const note: AgentNote = {
    id: newId(),
    title: input.title,
    body: bodyIsTitle ? "" : rawBody,
    created_at: input.createdAt ?? new Date().toISOString(),
    updated_at: input.updatedAt ?? input.createdAt ?? new Date().toISOString(),
  };
  await writeMemoryTransaction(async (db) => {
    await db.runAsync(
      "INSERT INTO agent_notes (id, title, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?);",
      [note.id, note.title, note.body, note.created_at, note.updated_at]
    );
  });
  return note;
}

/**
 * 0.1.20: normaliza notas ya guardadas con cuerpo idéntico al título
 * (ver saveNote): al leer se presentan como solo-título, sin migrar la
 * base — las filas viejas dejan de verse duplicadas en la lista y al
 * leerlas en voz alta no se repite la misma frase dos veces.
 */
function collapseTitleBody(note: AgentNote): AgentNote {
  if (note.body && note.body.trim().replace(/(?<![.,;:!?¡¿])[.,;:!?¡¿]+$/, "") === note.title.trim()) {
    return { ...note, body: "" };
  }
  return note;
}

/** Lista las notas (título + fecha), más recientes primero.
 * Ronda 16 (H-2 de la caza post-E12 16): la firma gana la
 * forma que la cura 14 dio a getFacts — sin límite no hay
 * LIMIT y la superficie de gestión lee la clase entera; el
 * tope queda solo donde es presupuesto o búsqueda,
 * declarado en cada llamador que lo pasa (el turno y las
 * tareas programadas piden 50, la herramienta 20). */
export async function listNotes(limit?: number): Promise<AgentNote[]> {
  const db = await getMemoryDb();
  const rows =
    limit === undefined
      ? await db.getAllAsync<AgentNote>(
          "SELECT id, title, body, created_at, updated_at FROM agent_notes ORDER BY created_at DESC;",
        )
      : await db.getAllAsync<AgentNote>(
          "SELECT id, title, body, created_at, updated_at FROM agent_notes ORDER BY created_at DESC LIMIT ?;",
          [limit],
        );
  return rows.map(collapseTitleBody);
}

/** Lee una nota completa por id. Null si no existe. */
export async function getNote(id: string): Promise<AgentNote | null> {
  const db = await getMemoryDb();
  const row = await db.getFirstAsync<AgentNote>(
    "SELECT id, title, body, created_at, updated_at FROM agent_notes WHERE id = ?;",
    [id]
  );
  return row ? collapseTitleBody(row) : null;
}

/** Elimina una nota por id. */
export async function deleteNote(id: string): Promise<void> {
  await writeMemoryTransaction(async (db) => {
    await db.runAsync("DELETE FROM agent_notes WHERE id = ?;", [id]);
  });
}

// ---------------------------------------------------------------- reminders

export interface AgentReminder {
  id: string;
  text: string;
  due_at: string | null;
  done: number;
  created_at: string;
  /** 0.1.32: «day»/«week» si se repite; null si es de una vez. */
  repeat?: ReminderRepeat | null;
}

const REMINDER_COLS =
  "r.id AS id, r.text AS text, r.due_at AS due_at, r.done AS done, r.created_at AS created_at, COALESCE(rr.every, rc.every) AS repeat";
const REMINDER_FROM =
  "agent_reminders r LEFT JOIN agent_reminder_repeat rr ON rr.reminder_id = r.id LEFT JOIN agent_reminder_repeat_cal rc ON rc.reminder_id = r.id";

/** Crea un recordatorio. due_at en ISO-8601 o null (sin fecha). */
export async function saveReminder(input: {
  text: string;
  dueAt?: string | null;
  /** 0.1.32: se repite cada día/semana (necesita fecha). */
  repeat?: ReminderRepeat | null;
}): Promise<AgentReminder> {
  // DEDUP 2026-10-07: no crear duplicado si ya existe uno pendiente similar.
  // M6 FIX: también comparar dueAt. Si el texto coincide pero la fecha es
  // diferente, no es duplicado (el usuario cambió la fecha).
  const existing = await listReminders(50);
  const normalized = input.text.toLowerCase().trim();
  const dueAtNorm = input.dueAt ?? null;
  const repeat = isReminderRepeat(input.repeat) && dueAtNorm ? input.repeat : null;
  const dup = existing.find(
    (r) =>
      !r.done &&
      r.text.toLowerCase().trim() === normalized &&
      (r.due_at ?? null) === dueAtNorm &&
      (r.repeat ?? null) === repeat
  );
  if (dup) return dup;

  const reminder: AgentReminder = {
    id: newId(),
    text: input.text,
    due_at: input.dueAt ?? null,
    done: 0,
    created_at: new Date().toISOString(),
    repeat,
  };
  await writeMemoryTransaction(async (db) => {
    await db.runAsync(
      "INSERT INTO agent_reminders (id, text, due_at, done, created_at) VALUES (?, ?, ?, 0, ?);",
      [reminder.id, reminder.text, reminder.due_at, reminder.created_at]
    );
    if (repeat) {
      const table = isCalendarRepeat(repeat) ? "agent_reminder_repeat_cal" : "agent_reminder_repeat";
      await db.runAsync(`INSERT INTO ${table} (reminder_id, every) VALUES (?, ?);`, [reminder.id, repeat]);
    }
  });
  return reminder;
}

/** Recordatorios pendientes (no hechos), ordenados por fecha.
 * Ronda 16 (H-2): la misma forma sin límite que listNotes;
 * el listReminders(50) interno con el que saveReminder
 * deduplica al guardar no se mueve: es un corte de
 * comparación al escribir, no una superficie. */
export async function listReminders(limit?: number): Promise<AgentReminder[]> {
  const db = await getMemoryDb();
  return limit === undefined
    ? db.getAllAsync<AgentReminder>(
        `SELECT ${REMINDER_COLS} FROM ${REMINDER_FROM} WHERE r.done = 0 ORDER BY r.due_at IS NULL, r.due_at ASC;`,
      )
    : db.getAllAsync<AgentReminder>(
        `SELECT ${REMINDER_COLS} FROM ${REMINDER_FROM} WHERE r.done = 0 ORDER BY r.due_at IS NULL, r.due_at ASC LIMIT ?;`,
        [limit],
      );
}

/** Pendientes cuya fecha ya pasó (para avisar al abrir la app). */
export async function getDueReminders(nowIso?: string): Promise<AgentReminder[]> {
  const now = nowIso ?? new Date().toISOString();
  const db = await getMemoryDb();
  return db.getAllAsync<AgentReminder>(
    `SELECT ${REMINDER_COLS} FROM ${REMINDER_FROM} WHERE r.done = 0 AND r.due_at IS NOT NULL AND r.due_at <= ? ORDER BY r.due_at ASC;`,
    [now]
  );
}

/**
 * Marca un recordatorio como hecho. 0.1.32: si se repite, no se cierra: su
 * fecha avanza a la próxima vez (el sistema ya tiene programado el aviso
 * repetido; aquí solo se mantiene la lista al día).
 */
export async function completeReminder(id: string, now: Date = new Date()): Promise<void> {
  await writeMemoryTransaction(async (db) => {
    const row = await db.getFirstAsync<{ due_at: string | null; every: string | null }>(
      `SELECT r.due_at AS due_at, COALESCE(rr.every, rc.every) AS every FROM ${REMINDER_FROM} WHERE r.id = ?;`,
      [id]
    );
    if (row && isReminderRepeat(row.every) && row.due_at) {
      // Si el aviso llega un poco ANTES de su hora (alarma inexacta), la
      // vez actual cuenta como entregada: se avanza desde la mayor.
      const due = new Date(row.due_at);
      const after = due.getTime() > now.getTime() ? due : now;
      const next = nextOccurrence(due, row.every, after);
      await db.runAsync("UPDATE agent_reminders SET due_at = ? WHERE id = ?;", [next.toISOString(), id]);
      return;
    }
    await db.runAsync("UPDATE agent_reminders SET done = 1 WHERE id = ?;", [id]);
  });
}

/** Elimina un recordatorio por id. */
export async function deleteReminder(id: string): Promise<void> {
  await writeMemoryTransaction(async (db) => {
    await db.runAsync("DELETE FROM agent_reminder_repeat WHERE reminder_id = ?;", [id]);
    await db.runAsync("DELETE FROM agent_reminder_repeat_cal WHERE reminder_id = ?;", [id]);
    await db.runAsync("DELETE FROM agent_reminders WHERE id = ?;", [id]);
  });
}
