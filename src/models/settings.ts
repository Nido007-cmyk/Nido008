/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import * as FileSystem from "../security/fileSystem.js";
import { AssetKind } from "./manifest.js";
import { PersonalityId, DEFAULT_PERSONALITY_ID } from "../constants/personalities.js";
import { ModelRole, RoutingPreset } from "../routing/types.js";
import {
  SETTINGS_FORMAT_VERSION,
  SettingsVersionError,
  checkFormatVersion,
} from "../security/formatVersion.js";
import { noteToolPermissionsBlockKind } from "../agent/tools/toolPermissions.js";
import { AppStoreLockedError } from "../security/appStore.js";
import { MCP_MAX_SERVERS, sanitizeMcpServers, validateMcpServer, type McpServerConfig } from "../mcp/config.js";
/**
 * E11 (paso 6, D-3): el tamaño del texto en cinco
 * escalones nombrados: los tres heredados en su sitio y
 * los dos extremos acuñados por el paso. La tabla
 * escalón→factor vive en src/desktop/zoom.ts y es una
 * sola para el selector, las teclas y la superficie.
 */
export type FontScale = "small" | "compact" | "standard" | "large" | "extra-large";
export type LanguageId = "en" | "pt" | "es";

interface Settings {
  /**
   * L1 — contrato de versionado. Cada escritura estampa format_version=1;
   * la lectura lo exige cuando está presente. Un fichero pre-versionado
   * (sin el campo) se acepta como v1 y se estampa en la próxima escritura.
   * Claves desconocidas se siguen tolerando (spread sobre defaults).
   */
  format_version?: unknown;
  activeModelId: Partial<Record<AssetKind, string>>;
  hidePromptIdeas?: boolean;
  personalityId?: PersonalityId;
  customSystemPrompt?: string;
  maxTokens?: number;
  voiceInputEnabled?: boolean;
  /**
   * E9 paso 5 (D-1 forma C): ofrecer la voz del sistema
   * operativo como reserva de LECTURA cuando la voz de la
   * casa no está. Es clave propia de PC: la heredada
   * voiceOnDeviceOnly se retiró entera en este paso (su
   * mecanismo, el dictado por el reconocedor del sistema,
   * no existe en PC, donde el dictado es local por
   * construcción). Default true: la reserva se ofrece
   * cuando existe, enseñada como voz del sistema, nunca
   * como voz de NIDO (H-5).
   */
  voiceSystemReserveEnabled?: boolean;
  readAloudEnabled?: boolean;
  autoSummarize?: boolean;
  historyTurnThreshold?: number;
  maxSavedSessions?: number;
  autoGenerateTitles?: boolean;
  deepResearchMode?: boolean;
  /**
   * E11 (paso 1): el envío como ajuste propio, con la
   * posición sellada por defecto (Intro envía, Ctrl+Intro
   * es salto de línea); invertido, Intro es salto y
   * Ctrl+Intro envía. Ausente = la posición por defecto.
   */
  sendOnEnter?: boolean;
  fontScale?: FontScale;
  languageId?: LanguageId;
  routingPreset?: RoutingPreset;
  modelRoleAssignments?: Partial<Record<ModelRole, string>>;
  adaptiveRoutingEnabled?: boolean;
  /** Decodificación especulativa (src/inference/speculative.ts); apagada por defecto. */
  speculativeEnabled?: boolean;
  /** Herramientas del agente que el usuario apagó. */
  disabledTools?: string[];
  /**
   * Espejo de H-10 del móvil (PR #474), decisión del dueño: los ajustes
   * estaban dañados y volvieron a los de fábrica, así que no se sabe qué
   * herramientas había apagado el usuario. Mientras esté puesto,
   * getDisabledToolNames falla y todas las herramientas quedan apagadas;
   * solo setDisabledToolNames (una lista que el usuario confirma) lo
   * quita. Viaja dentro del fichero: una mutación de otro ajuste tras la
   * degradación lo deja escrito, no lo borra.
   */
  disabledToolsUnconfirmed?: boolean;
  /** 0.1.14: guía de usuario (lecciones abiertas). */
  /**
   * Cierre Play (tanda 2), copiado del móvil: el usuario aceptó las
   * condiciones del relevo entre amigos. Sin aceptación no se puede
   * emparejar, conectar ni enviar por el relevo.
   */
  p2pTermsAccepted?: boolean;
  guideVisited?: string[];
  /** 0.1.55: country chosen on the Emergency tab (ISO 3166-1 alpha-2). */
  emergencyRegion?: string;
  /** E8 (§5.3): enseñar el texto del aviso en las notificaciones del sistema. Defecto: sí. */
  noticesShowText?: boolean;
  /** E8 (paso 6): el residente en bandeja, opt-in expreso. Sin campo = aún no decidido. */
  noticesResident?: boolean;
  /** E8 (paso 6): el interruptor de arranque con el sistema; el estado real se lee de su fuente del SO. */
  noticesAutostart?: boolean;
  /**
   * Herramientas MCP (pieza 7): los servidores MCP que la persona añadió
   * (ninguno de serie). Se leen y escriben solo por getMcpServers y
   * setMcpServers, que validan cada entrada.
   */
  mcpServers?: unknown;
  /**
   * La API local compatible con OpenAI (src/localApi/): apagada por
   * defecto. Solo escucha en 127.0.0.1, en el puerto guardado, con la
   * clave guardada; la clave vive aquí, sellada con la bóveda.
   */
  localApiEnabled?: boolean;
  localApiPort?: number;
  localApiToken?: string;
}

export interface MemorySettings {
  autoSummarize: boolean;
  historyTurnThreshold: number;
  maxSavedSessions: number;
  autoGenerateTitles: boolean;
}

export const DEFAULT_MEMORY_SETTINGS: MemorySettings = {
  autoSummarize: true,
  historyTurnThreshold: 6,
  maxSavedSessions: 10,
  autoGenerateTitles: true,
};

/**
 * Curas N-1 del bucle (auditoría profunda cruzada 2026-11-28,
 * §N-1): los accesores servían el valor guardado sin validar
 * contra su dominio, y un fichero con un valor fuera de
 * dominio (corrupción parcial que sobrevive como JSON válido,
 * o un dominio cambiado por una versión futura con vuelta
 * atrás) llegaba verbatim a los consumidores: el tope de
 * generación del turno, el idioma OCR del importador, la
 * poda de sesiones (con "muchos", slice(0, NaN) borraba
 * todas las sesiones guardadas). El saneamiento vive en los
 * accesores, al servir: lo válido pasa intacto; lo inválido
 * cae al defecto que el accesor ya sirve cuando el campo
 * falta; el fichero no se toca y ningún paso entra en
 * SETTINGS_MIGRATIONS (un paso transformaría una forma
 * conocida; esta clase es cualquier valor fuera de dominio,
 * y reescribirlo destruiría el ajuste en la vuelta atrás).
 * Las listas de dominio se repiten junto a su accesor con
 * un comentario que nombra su fuente, en la forma de la
 * casa (como setMaxTokens repite su rango desde m-32 para
 * no crear un ciclo de imports).
 */
function enumOr<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function cappedOr(value: unknown, ok: (n: number) => boolean, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && ok(value) ? value : fallback;
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

const SETTINGS_PATH = `${FileSystem.documentDirectory}settings.json`;
const DEFAULT_SETTINGS: Settings = { activeModelId: {} };
/**
 * Tope de salida por turno cuando el usuario no ha fijado el suyo.
 * 0.1.90 (familia 5, «que respondan lo mejor posible»): 512 → 1024.
 * Medido con el inventario del camino de respuesta: con 512, una
 * explicación desarrollada (tono Detallado) o un texto largo normal
 * llegaba al tope y se cerraba en la última frase completa — entera
 * en forma, corta en contenido — en los contextos habituales de los
 * modelos chicos (2048+). 1024 ya era un valor ofrecido en Ajustes
 * (MAX_TOKENS_OPTIONS); como tope no obliga a generar más: la parada
 * natural (EOS), la guarda de bucle y el cierre en frase completa
 * siguen mandando, y donde el espacio no llega manda el suelo
 * degradable de H-12, no este número. El coste es tiempo y batería
 * solo en los turnos que de verdad escriben largo.
 */
export const DEFAULT_MAX_TOKENS = 1024;
/** C2-2026-10-06: tope del prompt de sistema personalizado (~500 tokens). */
export const MAX_CUSTOM_SYSTEM_PROMPT_CHARS = 2000;

/** A copy of the defaults that shares no object with DEFAULT_SETTINGS. */
function freshDefaults(): Settings {
  return { ...DEFAULT_SETTINGS, activeModelId: {} };
}

/**
 * Espejo de H-10 del móvil (PR #474): los defaults que sirve una lectura
 * DEGRADADA (había fichero y no se pudo leer). Igual que freshDefaults,
 * pero la lista de herramientas apagadas queda sin confirmar: los
 * defaults la dejarían vacía, es decir, todas encendidas (decisión del
 * dueño: falla cerrado).
 */
function degradedDefaults(): Settings {
  return { ...freshDefaults(), disabledToolsUnconfirmed: true };
}

/**
 * Los ajustes se dañaron y la lista de herramientas apagadas se perdió.
 * La lanza getDisabledToolNames; la carga del desbloqueo la trata como
 * lista ilegible (todas apagadas) y Ajustes ofrece empezar con todas
 * apagadas para que el usuario encienda las que quiera.
 */
export class DisabledToolsUnconfirmedError extends Error {
  constructor() {
    super("Los ajustes se dañaron y la lista de herramientas apagadas se perdió; hay que confirmarla.");
    this.name = "DisabledToolsUnconfirmedError";
  }
}

/**
 * Espejo de la cura de H-1 del móvil (su PR #485, auditoría de
 * Claude sobre la 0.1.141): la lectura de ajustes murió por un
 * fallo pasajero de E/S, sin llegar a juzgar el fichero. Una
 * mutación en ese estado escribiría los defaults degradados
 * encima de un fichero que puede estar sano, así que la mutación
 * se aborta con este error y no se escribe nada. No es un daño:
 * es un «ahora no se pudo», y quien llamó decide si lo reintenta.
 */
export class SettingsIoError extends Error {
  constructor() {
    super("Los ajustes no se pudieron leer por un fallo pasajero de lectura; el cambio no se guardó para no pisar el fichero.");
    this.name = "SettingsIoError";
  }
}

// Auditoría completa 2026-10-31 (F3-10): marcador durable de
// «los ajustes se restablecieron solos». Vive junto a settings.json,
// lo escribe la lectura que degrada y lo consume una sola vez la
// pantalla principal. Borrarlo sin leerlo es imposible desde este
// módulo: takeSettingsRecoveryNotice es la única salida.
const RECOVERY_MARKER_PATH = `${FileSystem.documentDirectory}settings-recovered.json`;

async function noteSettingsRecovered(): Promise<void> {
  try {
    // Atómico, como writeSettings (cura de la cola de PC,
    // espejo del #473 del móvil): el marcador se escribe a un
    // temporal y se renombra encima. Escrito directo, un corte
    // a mitad lo dejaba con el JSON roto, y
    // takeSettingsRecoveryNotice caía a null SIN consumirlo:
    // el aviso de «ajustes restablecidos» se perdía para
    // siempre y el marcador roto quedaba tapando los
    // siguientes. Sin moveAsync (dobles de prueba antiguos)
    // se escribe en el sitio, como en writeSettings.
    const json = JSON.stringify({ at: new Date().toISOString() });
    let move: typeof FileSystem.moveAsync | undefined;
    try {
      move = typeof FileSystem.moveAsync === "function" ? FileSystem.moveAsync : undefined;
    } catch {
      move = undefined;
    }
    if (!move) {
      await FileSystem.writeAsStringAsync(RECOVERY_MARKER_PATH, json);
      return;
    }
    const tmp = `${RECOVERY_MARKER_PATH}.tmp`;
    await FileSystem.writeAsStringAsync(tmp, json);
    try {
      await move({ from: tmp, to: RECOVERY_MARKER_PATH });
    } catch (err) {
      try {
        await FileSystem.deleteAsync(tmp, { idempotent: true });
      } catch {
        // Ni el barrido puede romper el marcador.
      }
      throw err;
    }
  } catch {
    // Ni el marcador puede romper la lectura de ajustes.
  }
}

/**
 * Devuelve la fecha del restablecimiento silencioso y borra el
 * marcador (aviso de un solo uso), o null si no hubo ninguno.
 */
export async function takeSettingsRecoveryNotice(): Promise<string | null> {
  try {
    const info = await FileSystem.getInfoAsync(RECOVERY_MARKER_PATH);
    if (!info.exists) return null;
    const raw = JSON.parse(await FileSystem.readAsStringAsync(RECOVERY_MARKER_PATH));
    await FileSystem.deleteAsync(RECOVERY_MARKER_PATH, { idempotent: true });
    return typeof raw?.at === "string" ? raw.at : "";
  } catch {
    return null;
  }
}

/**
 * #117 (cola de adopciones de la casa, guardas de migración de
 * ajustes): un paso de la cadena de migración. Declara
 * su id, la forma que reconoce y la que deja; transforma
 * el objeto EN MEMORIA y devuelve si lo tocó. Un paso
 * jamás escribe el fichero por su cuenta: la escritura
 * sigue siendo la de siempre (ver readSettings). Y un
 * paso que mueva un ajuste con efecto tras reiniciar
 * declara su letra en el campo `restartEffectNoteKey`
 * en la misma tanda que lo añade, o el paso no entra:
 * la guarda asentada en la prep
 * de esta adopción y hecha contrato por las curas de la
 * auditoría profunda (G-5) — sin la declaración, la
 * cadena ni consulta el paso y el diagnóstico lo asienta.
 */
export interface SettingsMigrationStep {
  id: string;
  /** ¿Reconoce la forma guardada? Solo entonces transforma. */
  recognizes(parsed: Record<string, unknown>, context: SettingsMigrationContext): boolean;
  /** Deja la forma nueva en el objeto; true si lo tocó. */
  apply(parsed: Record<string, unknown>, context: SettingsMigrationContext): boolean;
  /**
   * La letra de efecto diferido: la clave (×3 idiomas) del
   * texto que avisa de que un ajuste que este paso mueve
   * solo cobra efecto tras reiniciar, o `null` si el paso
   * declara que no mueve ningún ajuste con esa clase de
   * efecto. Obligatoria: un paso sin ella no es admitido.
   */
  restartEffectNoteKey: string | null;
}

/**
 * El contexto que las guardas exigen: la ÚNICA señal de
 * «fresco» es que no había fichero (`fileExisted` falso),
 * leída de la misma comprobación de existencia que la
 * lectura ya hace. Ningún paso puede recibir ni derivar
 * otra señal (ni «sin modelo», ni «sin idioma»): el
 * contexto no la trae (la guarda de la adopción #117).
 */
export interface SettingsMigrationContext {
  fileExisted: boolean;
}

/**
 * La cadena nace con CERO pasos: esta tanda construye la
 * costura y sus guardas, no una migración inventada.
 * Cada paso futuro se añade a este registro en la tanda
 * que lo necesite.
 */
export const SETTINGS_MIGRATIONS: SettingsMigrationStep[] = [];

/** El registro de diagnóstico de la cadena (la forma del marcador de recuperación, en memoria). */
const migrationDiagnostics: string[] = [];

/** Los fallos de pasos que la cadena ha aislado, en orden. */
export function settingsMigrationDiagnostics(): readonly string[] {
  return [...migrationDiagnostics];
}

/**
 * Curas de la auditoría profunda de #117 (G-4): asienta
 * una entrada de diagnóstico UNA vez. La cadena corre en
 * cada lectura, así que un paso roto reintenta en cada
 * una; sin deduplicar, el registro crecía con una entrada
 * idéntica por lectura, sin tope. La cadena entera ya
 * lleva el id del paso y el tipo de fallo, así que
 * deduplicar por ella deduplica por paso y tipo sin
 * estructura nueva: el registro crece como mucho una
 * entrada por paso y tipo de fallo.
 */
function noteMigrationDiagnostic(entry: string): void {
  if (!migrationDiagnostics.includes(entry)) migrationDiagnostics.push(entry);
}

/**
 * Corre la cadena sobre el objeto parseado, en orden de
 * registro. Idempotente por la disciplina de los pasos:
 * un paso solo actúa sobre la forma que reconoce, y la
 * forma que deja ya no es la que reconoce. Un paso que
 * lanza se aísla donde ocurre: el objeto se restaura a
 * su foto previa al paso, el fallo queda en el
 * diagnóstico y la cadena sigue con el objeto sin ese
 * paso (y se reintentará en la próxima lectura, porque
 * sin escritura de vuelta nada quedó asentado).
 */
export function runSettingsMigrations(
  parsed: Record<string, unknown>,
  context: SettingsMigrationContext,
): { touched: boolean } {
  let touched = false;
  for (const step of SETTINGS_MIGRATIONS) {
    // G-5 (el diente en caliente de la letra): un paso sin
    // su declaración de efecto diferido — la propiedad
    // ausente, o con un valor que no sea cadena ni null —
    // no entra: no se le consulta siquiera, como la
    // versión no soportada no consulta la cadena, y su no
    // admisión queda asentada una vez (G-4).
    if (typeof step.restartEffectNoteKey !== "string" && step.restartEffectNoteKey !== null) {
      noteMigrationDiagnostic(
        `settings-migration ${step.id}: sin declaración de efecto diferido; paso no admitido`,
      );
      continue;
    }
    let recognized = false;
    try {
      recognized = step.recognizes(parsed, context);
    } catch {
      noteMigrationDiagnostic(`settings-migration ${step.id}: recognizes lanzó; paso saltado`);
      continue;
    }
    if (!recognized) continue;
    // Curas de la auditoría profunda de #117 (G-1): la foto
    // es PROFUNDA. Una copia superficial compartía los
    // valores anidados con el original, así que un paso que
    // mutaba un array o un objeto y después lanzaba dejaba
    // su mutación fantasma en lo servido (y en el fichero,
    // si otro paso tocaba). El objeto es dato de fichero
    // (viene de JSON.parse: sin funciones ni referencias
    // vivas), así que el clon es exacto.
    const snapshot = structuredClone(parsed);
    try {
      if (step.apply(parsed, context)) touched = true;
    } catch {
      for (const k of Object.keys(parsed)) delete parsed[k];
      Object.assign(parsed, snapshot);
      noteMigrationDiagnostic(
        `settings-migration ${step.id}: apply lanzó; objeto restaurado sin el paso`,
      );
    }
  }
  return { touched };
}

/**
 * La salud de una lectura de ajustes (espejo de la cura de H-1
 * del móvil, su PR #485): «ok» si el fichero se leyó (o no
 * existía); «io» si la lectura murió por un fallo pasajero de
 * E/S (la comprobación de existencia o la lectura lanzaron) sin
 * llegar a juzgar el contenido (el fichero puede estar sano);
 * «corrupt» si el contenido se leyó y no es un ajustes (JSON
 * roto o no-objeto). La distinción manda en dos sitios: el
 * marcador de «dañados» solo se escribe con «corrupt» (con «io»,
 * el aviso afirmaría un daño que no se sabe si existe), y una
 * mutación con «io» aborta sin escribir (mutateSettings),
 * porque escribir los defaults degradados encima de un fichero
 * sano lo destruiría.
 */
type SettingsReadHealth = "ok" | "io" | "corrupt";

interface SettingsReadResult {
  settings: Settings;
  health: SettingsReadHealth;
}

/**
 * La forma PC de clasificar una lectura que LANZÓ (divergencia
 * probada contra el móvil, con su causa): en el móvil la hoja
 * devuelve el texto crudo y es el JSON quien juzga, así que allí
 * «la lectura lanzó» siempre es «io». En PC la hoja
 * (fileSystem.ts) desella al leer: un fichero dañado no llega
 * como texto roto, llega como un lanzamiento de `unseal` (la
 * cabecera no casa o la etiqueta de autenticación falla), y ese
 * lanzamiento SÍ juzgó el contenido: los bytes se leyeron y el
 * sello los rechazó, es decir, daño («corrupt»). Sin esta
 * distinción, todo daño real caería en «io», la mutación
 * abortaría para siempre y la salida de H-10 (guardar la lista
 * completa) quedaría cerrada: el fallo cerrado sería un callejón
 * sin salida (lo cazó la batería de cableado de la carcasa).
 * El resto de lanzamientos de la hoja no juzga nada: los errores
 * del sistema de ficheros (con su `code`: ENOENT, EACCES, EIO…)
 * son el fallo pasajero («io»), y AppStoreLockedError dice que
 * no hay clave con la que juzgar (también «io»: sin sesión no se
 * afirma daño alguno). El conjunto de lanzamientos de la hoja
 * es cerrado y es este; un lanzamiento desconocido se trata
 * como daño, porque en esta hoja lo que no es E/S ni falta de
 * clave es el sello rechazando el contenido.
 */
function healthOfReadError(e: unknown): SettingsReadHealth {
  if (e instanceof AppStoreLockedError) return "io";
  const code = (e as { code?: unknown } | null)?.code;
  if (typeof code === "string" && code.length > 0) return "io";
  return "corrupt";
}

async function readSettingsDetailed(): Promise<SettingsReadResult> {
  // Curas de la auditoría profunda de #117 (G-6): la
  // cabeza distingue las suertes de la lectura, y ninguna
  // degradación queda muda en lo servido (siempre defaults
  // degradados, falla cerrado). Lo que la cura de H-1 cambia
  // es el rastro y la escritura: antes la muerte de la
  // comprobación dejaba el marcador de «dañados» (G-6) porque
  // su peligro era que una mutación posterior sobrescribiera
  // un fichero real sin rastro; ese peligro queda cerrado
  // ahora de forma más fuerte, porque la mutación con salud
  // «io» aborta sin escribir. Sin ese peligro, el marcador
  // sobra en ese caso: el fichero no se juzgó y el aviso de
  // daño sería falso. La hoja (fileSystem.ts) no se toca: en
  // la hoja real la distinción ya está en su forma (devuelve
  // exists:false sin lanzar cuando el fichero no está, y
  // solo lanza con el fichero presente), y quien la hace es
  // esta lectura.
  let info: { exists: boolean };
  try {
    info = await FileSystem.getInfoAsync(SETTINGS_PATH);
  } catch {
    return { settings: degradedDefaults(), health: "io" };
  }
  if (!info.exists) return { settings: freshDefaults(), health: "ok" };
  const sawFile = true;
  let text: string;
  try {
    text = await FileSystem.readAsStringAsync(SETTINGS_PATH);
  } catch (e) {
    // En PC la hoja desella al leer, así que un lanzamiento no
    // siempre es «sin juzgar»: healthOfReadError separa el fallo
    // pasajero (E/S o sin clave: «io», sin marcador) del sello
    // que rechazó el contenido (daño: «corrupt», con su marcador
    // de F3-10, como el JSON roto de abajo). (La versión se
    // chequea FUERA de estos try: un format_version desconocido
    // o más nuevo nunca degrada en silencio — falla cerrado con
    // SettingsVersionError.)
    const health = healthOfReadError(e);
    if (health === "corrupt") await noteSettingsRecovered();
    return { settings: degradedDefaults(), health };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    // Fichero ilegible de verdad (JSON corrupto): degradar a
    // defaults, como antes.
    // Auditoría completa 2026-10-31 (F3-10): la degradación ya no es
    // muda. Los defaults cambian cosas de seguridad (una herramienta
    // apagada vuelve encendida), así que si el fichero EXISTÍA y su
    // contenido no sirve, se deja un marcador durable que la pantalla
    // principal consume una sola vez para avisar al usuario.
    await noteSettingsRecovered();
    return { settings: degradedDefaults(), health: "corrupt" };
  }
  // G-6: lo que no sea un objeto plano (null, un número,
  // un array) degrada como el JSON ilegible a efectos del
  // marcador, y sin correr la cadena, como aquella vía.
  // Desaparece el objeto sustituto silencioso de antes.
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    await noteSettingsRecovered();
    return { settings: degradedDefaults(), health: "corrupt" };
  }
  const parsed = raw as Settings;
  if (parsed.format_version !== undefined) {
    checkFormatVersion({
      formatId: "settings.json",
      found: parsed.format_version,
      supportedMajor: SETTINGS_FORMAT_VERSION,
      ErrorClass: SettingsVersionError,
    });
  }
  // #117: la cadena de migración corre AQUÍ, tras el
  // chequeo de versión y antes de componer lo servido.
  // Como toda lectura del árbol pasa por readSettings y
  // todo accesor lee a través de ella, la migración corre
  // antes de la primera lectura servida por construcción
  // (la forma de PC de la guarda de la adopción #117: migrar antes de
  // la primera lectura, en un sitio por el que toda
  // lectura pase). Con el fichero ilegible la cadena no
  // corre: esa lectura ya volvió por la degradación de
  // arriba, sin escribir nada.
  // G-3: la foto previa a la cadena, en su forma
  // serializada (el objeto es dato JSON: la comparación
  // es exacta). La escritura de vuelta de fuera de la
  // cola se re-valida contra ella.
  const preMigrationJson = JSON.stringify(parsed);
  const migration = runSettingsMigrations(parsed as unknown as Record<string, unknown>, {
    fileExisted: sawFile,
  });
  // Claves desconocidas (p. ej. de un futuro) se toleran: spread sobre
  // defaults, solo la versión es exigida.
  // activeModelId is always a fresh object: it used to be DEFAULT_SETTINGS's
  // own object when the file was missing or lacked it, so setActiveModelId
  // mutated the defaults and a model chosen before "Clear all data" came back
  // in memory until the next restart.
  const served: Settings = { ...DEFAULT_SETTINGS, ...parsed, activeModelId: { ...(parsed.activeModelId ?? {}) } };
  if (migration.touched) {
    // La escritura de vuelta, solo si un paso tocó el
    // objeto: la de siempre (atómica, con su estampa de
    // versión), directa y no por mutateSettings (esta
    // lectura corre también dentro de su cola: encolarla
    // otra vez sería un abrazo mortal). Sin pasos o sin
    // cambios, cero escrituras nuevas: leer nunca escribe.
    // Si esta escritura fallara, lo servido ya va migrado
    // en memoria y la cadena, idempotente, re-correrá en
    // la próxima lectura — la envuelta de abajo es quien
    // hace verdad esta frase (G-2).
    // G-3: si esta lectura corre DENTRO de una tarea de
    // la cola (una mutación), la cola ya serializa y la
    // foto acaba de leerse dentro de ella: la escritura
    // es directa. Fuera de la cola, la escritura se
    // re-valida dentro de ella antes de asentar, para no
    // pisar una mutación que haya asentado mientras la
    // cadena corría (la carrera H1).
    if (settingsQueueDepth > 0) {
      await writeBackSettings(served);
    } else {
      await revalidateMigrationWriteBack(served, preMigrationJson);
    }
  }
  return { settings: served, health: "ok" };
}

async function readSettings(): Promise<Settings> {
  return (await readSettingsDetailed()).settings;
}

/**
 * Curas de la auditoría profunda de #117 (G-2): la
 * escritura de vuelta de la migración, envuelta. Si
 * escribir lo migrado falla (el movimiento del temporal
 * muere a mitad, un E/S), la lectura NO se rompe: sirve
 * lo migrado en memoria, el fallo queda asentado en el
 * diagnóstico una vez (G-4) y, como nada quedó asentado
 * en el fichero, la cadena re-correrá entera en la
 * próxima lectura. Es la única vía de escritura de
 * vuelta: también la de la re-validación bajo la cola
 * de G-3 pasa por aquí.
 */
async function writeBackSettings(served: Settings): Promise<void> {
  try {
    await writeSettings(served);
  } catch {
    noteMigrationDiagnostic(
      "settings-migration: la escritura de vuelta falló; lo servido va migrado y la cadena re-correrá en la próxima lectura",
    );
  }
}

/**
 * Curas de la auditoría profunda de #117 (G-3): la
 * escritura de vuelta de una lectura que corre FUERA de
 * la cola se re-valida dentro de ella. La foto de la
 * lectura puede nacer vieja: mientras la cadena corría,
 * una mutación pudo asentar su cambio, y escribir la
 * foto tal cual lo pisaba (la carrera H1 de la
 * auditoría). La tarea encolada re-lee el fichero crudo
 * y decide: si nadie se movió (su forma serializada es
 * la foto previa a la cadena), escribe lo servido por
 * la lectura sin re-correr la cadena — los contadores
 * de los pasos quedan como la lectura los dejó; si el
 * fichero se movió, corre la cadena sobre el objeto
 * fresco y solo escribe si toca, componiendo lo servido
 * desde el fresco con la fórmula de siempre: la
 * mutación concurrente viaja dentro del objeto fresco
 * y sobrevive. Si el fichero desapareció, dejó de ser
 * un objeto plano o su versión falla cerrado, no
 * escribe nada: no resucita un fichero borrado ni pisa
 * una degradación. La tarea nunca lanza hacia la
 * lectura: la lectura sirve su objeto migrado en
 * memoria en todos los casos.
 */
async function revalidateMigrationWriteBack(
  served: Settings,
  preMigrationJson: string,
): Promise<void> {
  await enqueueSettingsTask(async () => {
    let freshRaw: unknown;
    try {
      const info = await FileSystem.getInfoAsync(SETTINGS_PATH);
      if (!info.exists) return;
      freshRaw = JSON.parse(await FileSystem.readAsStringAsync(SETTINGS_PATH));
    } catch {
      noteMigrationDiagnostic(
        "settings-migration: la re-validación de la escritura de vuelta no pudo re-leer el fichero; no se escribió nada",
      );
      return;
    }
    if (typeof freshRaw !== "object" || freshRaw === null || Array.isArray(freshRaw)) return;
    const fresh = freshRaw as Settings;
    if (fresh.format_version !== undefined) {
      try {
        checkFormatVersion({
          formatId: "settings.json",
          found: fresh.format_version,
          supportedMajor: SETTINGS_FORMAT_VERSION,
          ErrorClass: SettingsVersionError,
        });
      } catch {
        // La versión manda también aquí: sobre una forma
        // que falla cerrado no se escribe nada.
        return;
      }
    }
    if (JSON.stringify(fresh) === preMigrationJson) {
      await writeBackSettings(served);
      return;
    }
    const freshMigration = runSettingsMigrations(
      fresh as unknown as Record<string, unknown>,
      { fileExisted: true },
    );
    if (!freshMigration.touched) return;
    const composed: Settings = {
      ...DEFAULT_SETTINGS,
      ...fresh,
      activeModelId: { ...(fresh.activeModelId ?? {}) },
    };
    await writeBackSettings(composed);
  }).catch(() => {
    // La re-validación nunca rompe la lectura que la
    // encargó: lo servido ya va migrado en memoria.
  });
}

/**
 * Offensive audit (0.1.18): atomic write. writeAsStringAsync over the live
 * file could leave it half written if the app is killed mid-write; the next
 * read then fell back to defaults and silently re-enabled every tool the user
 * had switched off (Agent permissions), reset the language, etc. Now: write a
 * temp file, then rename over the old one. Without moveAsync (test fakes)
 * it writes in place as before.
 */
async function writeSettings(s: Settings): Promise<void> {
  const json = JSON.stringify({ ...s, format_version: SETTINGS_FORMAT_VERSION });
  let move: typeof FileSystem.moveAsync | undefined;
  try {
    move = typeof FileSystem.moveAsync === "function" ? FileSystem.moveAsync : undefined;
  } catch {
    move = undefined;
  }
  if (!move) {
    await FileSystem.writeAsStringAsync(SETTINGS_PATH, json);
    return;
  }
  const tmp = `${SETTINGS_PATH}.tmp`;
  await FileSystem.writeAsStringAsync(tmp, json);
  try {
    await move({ from: tmp, to: SETTINGS_PATH });
  } catch (err) {
    // G-2: un movimiento que muere a mitad no deja el
    // temporal huérfano junto al fichero. El barrido
    // nunca tapa el error original, que sigue
    // propagándose como siempre para quien escribe.
    try {
      await FileSystem.deleteAsync(tmp, { idempotent: true });
    } catch {
      // Ni el barrido puede romper la escritura.
    }
    throw err;
  }
}

/**
 * Offensive audit (0.1.18): every change is read → modify → write, one at a
 * time. Before, two changes close together (typing the custom prompt, which
 * saves on every keystroke, while a tool is switched off, or the guide marks a
 * lesson) each read the old file and the last write erased the other change —
 * e.g. a tool the user had just disabled came back enabled.
 */
let settingsQueue: Promise<unknown> = Promise.resolve();
/**
 * Curas de la auditoría profunda de #117 (G-3): la cola,
 * factorizada, con su contador de profundidad. La
 * profundidad dice si el código que corre está dentro
 * de una tarea de la cola: la lectura de ajustes la usa
 * para decidir cómo escribe de vuelta cuando la
 * migración toca (directo dentro de la cola;
 * re-validado fuera, ver revalidateMigrationWriteBack).
 */
let settingsQueueDepth = 0;
function enqueueSettingsTask<T>(task: () => Promise<T>): Promise<T> {
  const run = settingsQueue.then(async () => {
    settingsQueueDepth++;
    try {
      return await task();
    } finally {
      settingsQueueDepth--;
    }
  });
  settingsQueue = run.catch(() => {});
  return run;
}

function mutateSettings(change: (s: Settings) => void): Promise<void> {
  return enqueueSettingsTask(async () => {
    const { settings: s, health } = await readSettingsDetailed();
    if (health === "io") {
      // Espejo de la cura de H-1 del móvil (su PR #485): el
      // fichero no se pudo leer por un fallo pasajero y su
      // contenido no se juzgó: lo leído son los defaults
      // degradados, y escribirlos encima destruiría un fichero
      // que puede estar sano (modelos, idioma, tema y la lista
      // de herramientas se perderían por un tropiezo de
      // lectura). El cambio se aborta con error y el fichero
      // queda intacto. Con «corrupt» se escribe como siempre:
      // el daño es real y el comportamiento sellado
      // (degradados, marca y aviso) se conserva entero.
      throw new SettingsIoError();
    }
    change(s);
    await writeSettings(s);
  });
}

/** Borra el fichero de ajustes entero (la usa `appReset.ts`): la próxima lectura cae a los valores por defecto. */
export async function clearSettings(): Promise<void> {
  // Queued like every change, so a write already on its way can't recreate
  // the file right after the reset.
  const run = settingsQueue.then(async () => {
    // m-63: también el prompt que solo vivía en memoria.
    volatileCustomPrompt = null;
    await FileSystem.deleteAsync(SETTINGS_PATH, { idempotent: true });
    // También el marcador de recuperación (F3-10): si sobreviviera a
    // este borrado, el primer montaje mostraría el aviso «tus ajustes
    // estaban dañados» sobre un estado que no viene de ningún daño,
    // viene del borrado (revisión de la 0.1.67, F-REV-2).
    await FileSystem.deleteAsync(RECOVERY_MARKER_PATH, { idempotent: true });
    // También el ajuste privado cifrado (prompt personalizado).
    const km = await import("../privacy/keyManager.js").catch(() => null);
    await km?.writePrivateSetting(CUSTOM_PROMPT_KEY, null).catch(() => false);
  });
  settingsQueue = run.catch(() => {});
  return run;
}

/**
 * Auditoría completa 2026-10-31 (F2-03): ¿sigue guardado el prompt
 * privado? clearSettings lo borra sin comprobar el resultado (su
 * false se ignora), así que el borrado total lo verifica con esta
 * lectura cruda, sin el efecto lateral de migración de
 * getCustomSystemPrompt. Si la lectura no se puede hacer, devuelve
 * true: lo no comprobable se trata como superviviente (fail-closed).
 */
export async function customPromptStillStored(): Promise<boolean> {
  // m-63: el slot volátil también cuenta como «sigue guardado»
  // (fail-closed: el borrado total lo limpia en clearSettings).
  if (volatileCustomPrompt !== null && volatileCustomPrompt.length > 0) return true;
  try {
    const km = await import("../privacy/keyManager.js");
    const v = await km.readPrivateSetting(CUSTOM_PROMPT_KEY);
    return typeof v === "string" && v.length > 0;
  } catch {
    return true;
  }
}

/** El modelo que el usuario eligió para esta clase, o null si no eligió ninguno y manda el de por defecto. */
export async function getActiveModelId(kind: AssetKind): Promise<string | null> {
  const s = await readSettings();
  // N-1: solo una cadena no vacía nombra un modelo; lo demás
  // sirve null, el defecto, y el tipo servido no miente.
  const v = s.activeModelId[kind];
  return typeof v === "string" && v.length > 0 ? v : null;
}

export async function setActiveModelId(kind: AssetKind, id: string): Promise<void> {
  return mutateSettings((s) => {
    s.activeModelId[kind] = id;
  });
}

/**
 * Olvida el modelo activo de un tipo solo si es el dado:
 * lo llama el borrado de un modelo, para que el ajuste no
 * nombre un fichero que ya no existe.
 */
export async function clearActiveModelId(kind: AssetKind, id: string): Promise<void> {
  return mutateSettings((s) => {
    if (s.activeModelId[kind] === id) delete s.activeModelId[kind];
  });
}

/** La preferencia de «no volver a mostrar» del carrusel de ideas de prompts del onboarding. */
export async function getHidePromptIdeas(): Promise<boolean> {
  const s = await readSettings();
  return boolOr(s.hidePromptIdeas, false);
}

export async function setHidePromptIdeas(hide: boolean): Promise<void> {
  return mutateSettings((s) => {
    s.hidePromptIdeas = hide;
  });
}

export async function getPersonalityId(): Promise<PersonalityId> {
  const s = await readSettings();
  // N-1: la unión de PersonalityId de constants/personalities,
  // repetida junto al accesor; fuera de ella, el defecto.
  return enumOr(s.personalityId, ["succinct", "detailed", "summary", "custom"] as const, DEFAULT_PERSONALITY_ID);
}

export async function setPersonalityId(id: PersonalityId): Promise<void> {
  return mutateSettings((s) => {
    s.personalityId = id;
  });
}

/**
 * Blindaje 0.1.44: el prompt personalizado es texto del usuario, así que se
 * guarda cifrado en SecureStore y no en `settings.json` en claro.
 *
 * T-03 de la 0.1.99 (m-63): si SecureStore falla al escribir, el texto
 * caía al fichero EN CLARO y sin aviso — la ventana que el blindaje
 * vino a cerrar quedaba abierta justo cuando el Keystore fallaba.
 * Ahora un valor que no se pudo cifrar vive SOLO en memoria (el slot
 * volátil de abajo), con reintento de cifrado en cada lectura y cada
 * escritura; el fichero no lo recibe nunca. Precio declarado: si el
 * Keystore sigue caído y el proceso muere, ese valor no persistió —
 * es el coste correcto de no escribir en claro un texto que el
 * usuario escribió como privado. La migración del valor legado que
 * ya vivía en el fichero sigue intacta (getCustomSystemPrompt).
 */
const CUSTOM_PROMPT_KEY = "nido_private_custom_prompt";

/** Último prompt que no se pudo guardar cifrado; solo memoria. */
let volatileCustomPrompt: string | null = null;

async function privateStore() {
  return import("../privacy/keyManager.js");
}

export async function getCustomSystemPrompt(): Promise<string> {
  const km = await privateStore();
  if (volatileCustomPrompt !== null) {
    // m-63: hay un valor que solo vive en memoria porque el Keystore
    // falló al guardarlo. Es el valor vigente (el último que el
    // usuario escribió): se reintenta el cifrado y, si ahora sí, sale
    // de la memoria y queda en SecureStore.
    if (await km.writePrivateSetting(CUSTOM_PROMPT_KEY, volatileCustomPrompt)) {
      const value = volatileCustomPrompt;
      volatileCustomPrompt = null;
      return value;
    }
    return volatileCustomPrompt;
  }
  const secure = await km.readPrivateSetting(CUSTOM_PROMPT_KEY);
  if (typeof secure === "string") return secure;
  const s = await readSettings();
  // N-1: la vía legada mira el tipo como la cifrada ya mira
  // el suyo; un no-texto guardado no entra a la composición
  // del prompt de sistema.
  const legacy = typeof s.customSystemPrompt === "string" ? s.customSystemPrompt : "";
  if (secure === null && legacy) {
    // Migración: mover el valor viejo del archivo a SecureStore y quitarlo
    // del archivo solo si la escritura cifrada funcionó.
    if (await km.writePrivateSetting(CUSTOM_PROMPT_KEY, legacy)) {
      await mutateSettings((x) => {
        delete x.customSystemPrompt;
      }).catch(() => {});
    }
  }
  return legacy;
}

export async function setCustomSystemPrompt(prompt: string): Promise<void> {
  // C2-2026-10-06: cap para que un prompt personalizado gigante no rompa el
  // presupuesto de contexto del modelo.
  const value = (prompt ?? "").slice(0, MAX_CUSTOM_SYSTEM_PROMPT_CHARS);
  // En la misma cola que el resto de cambios: se guarda en cada tecla, y dos
  // escrituras seguidas no deben poder llegar al revés. Corre sobre el
  // ayudante de la cola (G-3) porque su cuerpo LEE los ajustes: esa
  // lectura debe saber que corre dentro de la cola, para que una
  // migración que tocara ahí escriba de vuelta directo y no encargue
  // una re-validación encolada tras esta misma tarea.
  return enqueueSettingsTask(async () => {
    const km = await privateStore();
    const secured = await km.writePrivateSetting(CUSTOM_PROMPT_KEY, value);
    // m-63: cifrado o memoria, nunca el fichero en claro. El campo
    // legado sale del fichero en ambos caminos: si se cifró, porque
    // ya vive en SecureStore; si no, porque el valor vigente es el
    // volátil y el viejo no debe quedar escrito en claro.
    volatileCustomPrompt = secured ? null : value;
    const { settings: s, health } = await readSettingsDetailed();
    if (health === "io") {
      // Espejo de la cura de H-1 del móvil: la misma regla que
      // en mutateSettings (esta función escribe el fichero por
      // su cuenta dentro de la cola): con la lectura muerta por
      // E/S no se toca el fichero. El valor vigente ya vive
      // cifrado o en el slot volátil, y el campo legado, si lo
      // había, se queda como está hasta que una lectura buena
      // lo retire.
      throw new SettingsIoError();
    }
    delete s.customSystemPrompt;
    await writeSettings(s);
  });
}

export async function getMaxTokens(): Promise<number> {
  const s = await readSettings();
  // N-1: el rango del setter de m-32 (256–2048), repetido
  // junto al accesor; un tope texto o negativo entraba como
  // tope de generación del turno. En rango pasa intacto,
  // también fuera de las píldoras de la vista.
  return cappedOr(s.maxTokens, (n) => n >= 256 && n <= 2048, DEFAULT_MAX_TOKENS);
}

export async function setMaxTokens(maxTokens: number): Promise<void> {
  return mutateSettings((s) => {
    // m-32 (T-10, 0.1.99): el setter persistía cualquier número tal
    // cual (un -5 o un 1e9 llegaban al fichero y de ahí al tope de la
    // generación). La UI solo ofrece 256–2048 (MAX_TOKENS_OPTIONS en
    // constants/personalities; el rango se repite aquí para no crear
    // un ciclo de imports): fuera de rango se recorta al extremo y un
    // valor no finito cae al defecto.
    s.maxTokens = !Number.isFinite(maxTokens)
      ? DEFAULT_MAX_TOKENS
      : Math.min(2048, Math.max(256, Math.round(maxTokens)));
  });
}

export async function getVoiceInputEnabled(): Promise<boolean> {
  const s = await readSettings();
  return boolOr(s.voiceInputEnabled, true);
}

export async function setVoiceInputEnabled(enabled: boolean): Promise<void> {
  return mutateSettings((s) => {
    s.voiceInputEnabled = enabled;
  });
}

/**
 * E9 paso 5 (D-1 forma C): la oferta de la voz del sistema
 * como reserva de lectura. La voz del sistema suena en la
 * propia máquina y se enseña con su nombre (H-5); apagarla
 * deja la lectura solo con la voz de la casa. Default true.
 */
export async function getVoiceSystemReserveEnabled(): Promise<boolean> {
  const s = await readSettings();
  return boolOr(s.voiceSystemReserveEnabled, true);
}

export async function setVoiceSystemReserveEnabled(enabled: boolean): Promise<void> {
  return mutateSettings((s) => {
    s.voiceSystemReserveEnabled = enabled;
  });
}

/** Whether NIDO reads its answers aloud (offline system TTS). Default off. */
export async function getReadAloudEnabled(): Promise<boolean> {
  const s = await readSettings();
  return boolOr(s.readAloudEnabled, false);
}

export async function setReadAloudEnabled(enabled: boolean): Promise<void> {
  return mutateSettings((s) => {
    s.readAloudEnabled = enabled;
  });
}

/**
 * E8 (§5.3): el ajuste «enseñar el texto en las
 * notificaciones». Encendido por defecto (paridad con el
 * móvil, donde la notificación lleva el recordatorio); al
 * apagarlo, el canal del SO recibe siempre el genérico, sin
 * texto ni nombres, también con la bóveda abierta.
 */
export async function getNoticesShowText(): Promise<boolean> {
  const s = await readSettings();
  return boolOr(s.noticesShowText, true);
}

export async function setNoticesShowText(show: boolean): Promise<void> {
  return mutateSettings((s) => {
    s.noticesShowText = show;
  });
}

/**
 * E8 (paso 6): el residente es un opt-in expreso y revocable
 * (AVISOS §4.2): sin campo, la persona aún no ha decidido y la
 * tarjeta del primer aviso se lo ofrece; con campo, su valor
 * manda y la carcasa lo obedece al cerrar la ventana y al
 * enseñar (o no) la bandeja.
 */
export async function getNoticesResident(): Promise<boolean | undefined> {
  const s = await readSettings();
  // N-1: su defecto honesto es undefined (aún no decidido);
  // un no-booleano guardado no es una decisión.
  return typeof s.noticesResident === "boolean" ? s.noticesResident : undefined;
}

export async function setNoticesResident(on: boolean): Promise<void> {
  return mutateSettings((s) => {
    s.noticesResident = on;
  });
}

export async function getNoticesAutostart(): Promise<boolean> {
  const s = await readSettings();
  return boolOr(s.noticesAutostart, false);
}

export async function setNoticesAutostart(on: boolean): Promise<void> {
  return mutateSettings((s) => {
    s.noticesAutostart = on;
  });
}

export async function getMemorySettings(): Promise<MemorySettings> {
  const s = await readSettings();
  // N-1: los conjuntos son los que el canal valida antes de
  // escribir ({4, 6, 8, 10} y {0, 10, 25, 50}; el censo de
  // escritores cobró que ningún escritor legítimo produce un
  // finito fuera de ellos). Con "muchos" en maxSavedSessions,
  // la poda hacía slice(0, NaN) y borraba todas las sesiones
  // guardadas menos la en curso. El 0 pasa: es el sin tope.
  return {
    autoSummarize: boolOr(s.autoSummarize, DEFAULT_MEMORY_SETTINGS.autoSummarize),
    historyTurnThreshold: cappedOr(
      s.historyTurnThreshold,
      (n) => [4, 6, 8, 10].includes(n),
      DEFAULT_MEMORY_SETTINGS.historyTurnThreshold,
    ),
    maxSavedSessions: cappedOr(
      s.maxSavedSessions,
      (n) => [0, 10, 25, 50].includes(n),
      DEFAULT_MEMORY_SETTINGS.maxSavedSessions,
    ),
    autoGenerateTitles: boolOr(s.autoGenerateTitles, DEFAULT_MEMORY_SETTINGS.autoGenerateTitles),
  };
}

export async function setMemorySettings(patch: Partial<MemorySettings>): Promise<void> {
  return mutateSettings((s) => {
    Object.assign(s, patch);
  });
}

/**
 * El modo Deep Research: una tubería secuencial de varias pasadas sobre
 * un solo modelo (descomponer, investigar cada sub-pregunta y
 * sintetizar), no varios modelos a la vez. Su motor vive en
 * `src/services/orchestrator.ts`.
 */
export async function getDeepResearchMode(): Promise<boolean> {
  const s = await readSettings();
  return boolOr(s.deepResearchMode, false);
}

export async function setDeepResearchMode(enabled: boolean): Promise<void> {
  return mutateSettings((s) => {
    s.deepResearchMode = enabled;
  });
}

/**
 * E11 (paso 1): la posición del ajuste de envío. Por
 * defecto Intro envía (true), como quedó sellado en la
 * apertura de la etapa; el ajuste lo invierte la persona
 * en Ajustes y persiste entre arranques en este almacén.
 */
export async function getSendOnEnter(): Promise<boolean> {
  const s = await readSettings();
  return boolOr(s.sendOnEnter, true);
}

export async function setSendOnEnter(enabled: boolean): Promise<void> {
  return mutateSettings((s) => {
    s.sendOnEnter = enabled;
  });
}

export async function getFontScale(): Promise<FontScale> {
  const s = await readSettings();
  // N-1: la unión de FontScale de este mismo módulo; fuera
  // de ella, el defecto que ya se servía sin campo.
  return enumOr(s.fontScale, ["small", "compact", "standard", "large", "extra-large"] as const, "standard");
}

export async function setFontScale(scale: FontScale): Promise<void> {
  return mutateSettings((s) => {
    s.fontScale = scale;
  });
}

/**
 * Language used when the user hasn't picked one explicitly.
 * H7-2026-10-06: detect the device locale via Intl (no native dependency);
 * default to Spanish on es-* devices, Portuguese on pt-*, English otherwise.
 * The user can still override via Settings → Language (persisted).
 */
export function deviceDefaultLanguage(): LanguageId {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
    if (locale.startsWith("es")) return "es";
    if (locale.startsWith("pt")) return "pt";
  } catch {
    // Intl unavailable: fall through to English default.
  }
  return "en";
}

/** Country code from the device locale ("es-CL" → "CL"), or null. */
export function deviceRegion(): string | null {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    const m = /[-_]([A-Za-z]{2})(?:$|[-_])/.exec(locale);
    return m ? m[1].toUpperCase() : null;
  } catch {
    return null;
  }
}

/** 0.1.55: the Emergency tab's country; the device's region until the user picks one. */
export async function getEmergencyRegion(): Promise<string | null> {
  const s = await readSettings();
  // N-1: la forma es la regex de su propio setter
  // (setEmergencyRegion, /^[A-Z]{2}$/), repetida junto al
  // accesor; una región con otra forma no casa con la tabla
  // de países y caía a su reserva enseñando el valor crudo
  // en el espejo de la superficie bloqueada.
  const v = s.emergencyRegion;
  return typeof v === "string" && /^[A-Z]{2}$/.test(v) ? v : deviceRegion();
}

/**
 * Auditoría final (H-4, la forma del móvil en su lote
 * 0.1.130): solo la región ELEGIDA, sin la caída al
 * dispositivo. Es el accesor del chat: sin elección
 * guardada devuelve null y el turno pregunta el país en
 * vez de componer el número del país del sistema como
 * si alguien lo hubiera elegido. La pestaña de
 * Emergencia sigue con getEmergencyRegion, que
 * preselecciona la del dispositivo a la vista.
 */
export async function getChosenEmergencyRegion(): Promise<string | null> {
  const s = await readSettings();
  const v = s.emergencyRegion;
  return typeof v === "string" && /^[A-Z]{2}$/.test(v) ? v : null;
}

export async function setEmergencyRegion(code: string): Promise<void> {
  if (!/^[A-Z]{2}$/.test(code)) return;
  return mutateSettings((s) => {
    s.emergencyRegion = code;
  });
}

export async function getLanguageId(): Promise<LanguageId> {
  const s = await readSettings();
  // N-1: la unión de LanguageId de este mismo módulo; un
  // "fr" guardado le pedía a tesseract un idioma que la app
  // no trae. Fuera de la unión, el idioma del dispositivo.
  return enumOr(s.languageId, ["en", "pt", "es"] as const, deviceDefaultLanguage());
}

export async function setLanguageId(language: LanguageId): Promise<void> {
  return mutateSettings((s) => {
    s.languageId = language;
  });
}

/**
 * El preset por defecto, cuando nadie ha fijado otro. Hoy tiene un
 * solo llamante (`runAdaptiveChat`, en `src/services/adaptiveChat.ts`)
 * y solo se lee con `adaptiveRoutingEnabled` encendido — que es el
 * defecto —, así que es el preset de todo usuario que no apague el
 * enrutado adaptativo.
 *
 * Vale "balanced" y no "simple" de forma temporal, por las pruebas
 * de Phase 9 en aparato real: "simple" solo declara el rol general
 * (las definiciones de `routing/profiles.ts`) y con él el enrutado
 * adaptativo nunca cambiaría de modelo; "balanced" es el preset más
 * pequeño que abre el rol rápido, sin inventar un preset nuevo ni
 * tocar las reglas de enrutado. Cuando las pruebas en aparato ya no
 * lo necesiten, vuelve a "simple" o lo sustituye un selector de verdad.
 */
export async function getRoutingPreset(): Promise<RoutingPreset> {
  const s = await readSettings();
  // N-1: la unión de RoutingPreset de routing/types; fuera
  // de ella, el defecto (un valor desconocido dejaba
  // PRESET_DEFINITIONS en undefined y el enrutado adaptativo
  // apagado en silencio).
  return enumOr(s.routingPreset, ["simple", "balanced", "research", "custom"] as const, "balanced");
}

export async function setRoutingPreset(preset: RoutingPreset): Promise<void> {
  return mutateSettings((s) => {
    s.routingPreset = preset;
  });
}

export async function getModelRoleAssignments(): Promise<Partial<Record<ModelRole, string>>> {
  const s = await readSettings();
  // N-1: el registro se reconstruye al servir, en el espejo
  // exacto de su escritor del canal: solo los cinco roles
  // de ModelRole (routing/types) y solo cadenas no vacías;
  // las claves desconocidas y los valores no cadena quedan
  // fuera de lo servido, y lo que no es un objeto sirve {}.
  const raw = s.modelRoleAssignments;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Partial<Record<ModelRole, string>> = {};
  for (const role of ["fast", "general", "reasoning", "verifier", "embedding"] as const) {
    const v = (raw as Record<string, unknown>)[role];
    if (typeof v === "string" && v.length > 0) out[role] = v;
  }
  return out;
}

export async function setModelRoleAssignment(role: ModelRole, modelId: string | undefined): Promise<void> {
  return mutateSettings((s) => {
    const assignments = { ...(s.modelRoleAssignments ?? {}) };
    if (modelId) {
      assignments[role] = modelId;
    } else {
      delete assignments[role];
    }
    s.modelRoleAssignments = assignments;
  });
}

/**
 * Phase 9 (docs/ADAPTIVE_ROUTING.md): mete `planRoute()` y
 * `executeRoutingPlan()` en el chat ordinario; el modo Deep Research
 * no se toca. Nace apagada, como bandera real y reversible, hasta que
 * las pruebas en aparato real pasen: no es un cambio de
 * comportamiento encendido por defecto. Apagada, o si la vía
 * adaptativa lanza, ChatScreen cae a la vía de siempre del modelo
 * activo fijo: un fallo de enrutado nunca deja al usuario sin
 * respuesta.
 */
export async function getAdaptiveRoutingEnabled(): Promise<boolean> {
  const s = await readSettings();
  return boolOr(s.adaptiveRoutingEnabled, true);
}

export async function setAdaptiveRoutingEnabled(enabled: boolean): Promise<void> {
  return mutateSettings((s) => {
    s.adaptiveRoutingEnabled = enabled;
  });
}

/**
 * Decodificación especulativa (src/inference/speculative.ts), la
 * forma del móvil (speculativeEnabled de la 0.1.127): apagada por
 * defecto y experimental. Encendida, la próxima carga de un
 * modelo con pareja medida lleva su borrador si la máquina tiene
 * 8 GiB o más, el borrador está descargado y los dos caben sin
 * quitar contexto. Un valor que no sea booleano cuenta como
 * apagado.
 */
export async function getSpeculativeEnabled(): Promise<boolean> {
  const s = await readSettings();
  return boolOr(s.speculativeEnabled, false);
}

export async function setSpeculativeEnabled(enabled: boolean): Promise<void> {
  return mutateSettings((s) => {
    s.speculativeEnabled = enabled;
  });
}

/** Herramientas del agente que el usuario apagó (permisos del agente). */
export async function getDisabledToolNames(): Promise<string[]> {
  const { settings: s, health } = await readSettingsDetailed();
  if (s.disabledToolsUnconfirmed === true) {
    // Espejo de H-3 del móvil (su PR #485): anota el tipo de
    // bloqueo para que los textos distingan el caso dañado del
    // pasajero. Dañado: el contenido se juzgó y está roto, o la
    // marca quedó escrita en el fichero; bloquear y desbloquear
    // lee lo mismo y no arregla nada. Pasajero: la lectura murió
    // por E/S sin juzgar el fichero («io»); un nuevo desbloqueo
    // sí puede salir del bloqueo. toolPermissions lo recoge al
    // marcar la lista como ilegible.
    noteToolPermissionsBlockKind(health === "io" ? "transient" : "damaged");
    throw new DisabledToolsUnconfirmedError();
  }
  return Array.isArray(s.disabledTools)
    ? s.disabledTools.filter((n): n is string => typeof n === "string")
    : [];
}

export async function setDisabledToolNames(names: string[]): Promise<void> {
  return mutateSettings((s) => {
    s.disabledTools = [...new Set(names)].sort();
    // Una lista que el usuario confirma: ya se sabe qué está apagado.
    delete s.disabledToolsUnconfirmed;
  });
}

// ------------------------------------------------------------ guía (0.1.14)

// ------------------------------------------------- términos del relevo

/** ¿Aceptó ya el usuario las condiciones del relevo entre amigos? */
export async function getP2pTermsAccepted(): Promise<boolean> {
  const s = await readSettings();
  return s.p2pTermsAccepted === true;
}

export async function setP2pTermsAccepted(accepted = true): Promise<void> {
  return mutateSettings((s) => {
    s.p2pTermsAccepted = accepted;
  });
}

/** Lessons the user opened ("module.lesson"). Losing it is harmless. */
export async function getGuideVisited(): Promise<string[]> {
  const s = await readSettings();
  return Array.isArray(s.guideVisited) ? s.guideVisited.filter((x) => typeof x === "string") : [];
}

export async function markGuideVisited(id: string): Promise<void> {
  return mutateSettings((s) => {
    const list = Array.isArray(s.guideVisited) ? s.guideVisited : [];
    if (list.includes(id)) return;
    s.guideVisited = [...list, id].slice(-200);
  });
}

// ------------------------------------------------------- API local

export interface LocalApiSettings {
  enabled: boolean;
  port: number;
  /** "" mientras no se haya creado ninguna. */
  token: string;
}

/** Apagada por defecto, en el puerto 11470 y sin clave. */
export const DEFAULT_LOCAL_API_SETTINGS: LocalApiSettings = { enabled: false, port: 11470, token: "" };

function validPort(p: unknown): p is number {
  return typeof p === "number" && Number.isInteger(p) && p >= 1024 && p <= 65535;
}

export async function getLocalApiSettings(): Promise<LocalApiSettings> {
  const s = await readSettings();
  return {
    enabled: s.localApiEnabled === true,
    port: validPort(s.localApiPort) ? s.localApiPort : DEFAULT_LOCAL_API_SETTINGS.port,
    token: typeof s.localApiToken === "string" && /^[0-9a-f]{64}$/.test(s.localApiToken) ? s.localApiToken : "",
  };
}

export async function setLocalApiSettings(patch: Partial<LocalApiSettings>): Promise<void> {
  return mutateSettings((s) => {
    if (patch.enabled !== undefined) s.localApiEnabled = patch.enabled === true;
    if (patch.port !== undefined) {
      if (!validPort(patch.port)) throw new Error("Invalid local API port.");
      s.localApiPort = patch.port;
    }
    if (patch.token !== undefined) {
      if (!/^[0-9a-f]{64}$/.test(patch.token)) throw new Error("Invalid local API key.");
      s.localApiToken = patch.token;
    }
  });
}

// ---------------------------------------------------------------------
// Herramientas MCP (pieza 7)
// ---------------------------------------------------------------------

export async function getMcpServers(): Promise<McpServerConfig[]> {
  const s = await readSettings();
  return sanitizeMcpServers(s.mcpServers);
}

/** Guarda la lista entera; lanza si alguna entrada no vale (nada se escribe). */
export async function setMcpServers(servers: readonly McpServerConfig[]): Promise<void> {
  if (servers.length > MCP_MAX_SERVERS) throw new Error("Too many MCP servers.");
  const clean: McpServerConfig[] = [];
  const seen = new Set<string>();
  for (const raw of servers) {
    const v = validateMcpServer(raw);
    if (!v.ok) throw new Error(`Invalid MCP server: ${v.error}`);
    if (seen.has(v.server.id)) throw new Error("Invalid MCP server: duplicate-id");
    seen.add(v.server.id);
    clean.push(v.server);
  }
  return mutateSettings((s) => {
    s.mcpServers = clean;
  });
}
