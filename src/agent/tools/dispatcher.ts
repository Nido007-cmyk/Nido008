/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * dispatcher.ts - NIDO: validación y despacho puros de llamadas a herramientas.
 *
 * Un modelo pequeño (1.5B–8B) alucina argumentos: tipos mal, parámetros
 * inventados, herramientas que no existen. Este módulo es la compuerta
 * determinista entre lo que el modelo *dice* y lo que la app *hace*:
 *
 * 1. La herramienta debe existir en LOCAL_TOOLS.
 * 2. Los parámetros requeridos deben estar presentes.
 * 3. Cada parámetro debe coincidir en tipo con el manifiesto.
 * 4. Sin parámetros desconocidos (estricto: el modelo no inventa flags).
 *
 * Todo puro y testeable - los handlers reales (notas, alarmas, intents)
 * los inyecta la app, así esta capa no toca nada nativo.
 */

import { LOCAL_TOOLS, type ToolDefinition } from "./manifest.js";
import { TOOL_DESCRIPTIONS_I18N } from "./toolDescriptions.js";
import {
  evaluateAction,
  type LabeledContent,
  type PolicyDecision,
} from "../policy/policyEngine.js";
import { SENSITIVE_TOOLS, confirmCancelledMessage } from "./confirm.js";
import {
  composeToolPolicy,
  type ToolPolicyTable,
} from "../policy/toolPolicy.js";

import { actionLog } from "../actionLog.js";
import {
  getToolPermissionsUnreadableKind,
  isToolDisabled,
  toolOffReason,
} from "./toolPermissions.js";

export interface ToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export type ToolHandler = (args: Record<string, unknown>) => Promise<string>;

export type ValidationResult =
  | { ok: true; tool: ToolDefinition; args: Record<string, unknown> }
  | { ok: false; error: string };

export interface DispatchOptions {
  /**
   * Untrusted context that influenced this call (tool results, retrieval,
   * file contents). Used by the Policy Engine to detect prompt injection.
   * If omitted, the call is evaluated with empty context.
   */
  policyContext?: LabeledContent[];
  /**
   * Callback invoked when the Policy Engine requires human confirmation
   * for an irreversible action. Should return true if the user confirmed.
   * If omitted and confirmation is required, the call is blocked.
   */
  onConfirm?: (
    decision: PolicyDecision,
    /**
     * TOOLS-AUDIT 2026-10-11: qué se va a ejecutar exactamente, para que el
     * diálogo muestre el número / texto en vez de un motivo genérico.
     * Opcional para no romper llamadores existentes.
     */
    action?: { tool: string; args: Record<string, unknown> }
  ) => Promise<boolean>;
  /**
   * T-10 (0.1.99, M-20): señal de aborto del turno. Si aborta mientras
   * el handler está en vuelo, el despacho se asienta como cancelado en
   * vez de esperar a que el handler termine. La espera humana de
   * confirmación NO se interrumpe: pensar no es un cuelgue.
   */
  signal?: AbortSignal;
  /**
   * T-10 (0.1.99, M-15): plazo máximo del handler, en ms. Al vencer, el
   * despacho se da por fallido con resultado DESCONOCIDO (la acción
   * puede completar tarde). Por defecto, DEFAULT_TOOL_TIMEOUT_MS.
   */
  toolTimeoutMs?: number;
  /**
   * Pieza «política» (tanda 13, acto 7): política configurable por
   * herramienta. Viaja como dato inmutable del turno; se compone
   * con la decisión del Policy Engine de forma solo restrictiva
   * (ver toolPolicy.ts). Sin ella, el despacho es el de siempre.
   * Ninguna superficie de producción la pasa hoy: su primer
   * consumidor es el arnés de escenarios.
   */
  toolPolicy?: ToolPolicyTable;
  /**
   * Pieza «política» (tanda 13, acto 7): catálogo de herramientas
   * contra el que validar y describir, EN SUSTITUCIÓN de
   * LOCAL_TOOLS (nunca sumado a él). Sin él, manda LOCAL_TOOLS.
   */
  catalog?: readonly ToolDefinition[];
  /**
   * Curas #115 (auditoría profunda, H-1): la lengua del turno. El
   * texto del resultado «disabled» es una instrucción al modelo, que
   * la traslada al usuario como ruta: va en su idioma. Opcional para
   * no romper llamadores; sin ella manda «es», la lengua de la casa
   * (el mismo fallo cerrado que describeToolCompact).
   */
  lang?: "es" | "en" | "pt";
}

/**
 * T-10 (0.1.99, M-15): plazo por defecto de un handler. Los handlers
 * tocan E/S real (Linking, SQLCipher, notificaciones): generoso para
 * no matar trabajo legítimo lento, finito para que un handler colgado
 * no deje el turno (y la batería) esperando para siempre.
 */
export const DEFAULT_TOOL_TIMEOUT_MS = 60_000;

export function validateToolCall(
  call: {
    name: string;
    arguments?: Record<string, unknown> | null;
  },
  catalog: readonly ToolDefinition[] = LOCAL_TOOLS
): ValidationResult {
  if (!call || typeof call.name !== "string" || !call.name) {
    return { ok: false, error: "llamada sin nombre de herramienta" };
  }
  const tool = catalog.find((t) => t.name === call.name);
  if (!tool) {
    return { ok: false, error: `herramienta desconocida: "${call.name}"` };
  }
  const rawArgs = call.arguments ?? {};
  if (typeof rawArgs !== "object" || Array.isArray(rawArgs)) {
    return { ok: false, error: `argumentos inválidos para "${call.name}"` };
  }
  // TOOLS-AUDIT 2026-10-11: el 0.5B suele mandar números entre comillas
  // ({"value": "5"}) y la validación estricta lo rechazaba. Se convierte
  // SOLO un string que sea un número decimal completo; cualquier otra
  // cosa sigue fallando igual que antes.
  const args: Record<string, unknown> = { ...(rawArgs as Record<string, unknown>) };
  for (const [paramName, def] of Object.entries(tool.parameters)) {
    const v = args[paramName];
    if (def.type === "number" && typeof v === "string" && NUMERIC_STRING_RE.test(v.trim())) {
      args[paramName] = Number(v.trim().replace(",", "."));
    }
  }

  for (const [paramName, def] of Object.entries(tool.parameters)) {
    const value = args[paramName];
    if (value === undefined || value === null) {
      if (def.required) {
        return { ok: false, error: `"${call.name}" requiere el parámetro "${paramName}"` };
      }
      continue;
    }
    const actual = typeof value;
    if (actual !== def.type) {
      return {
        ok: false,
        error: `"${call.name}".${paramName} debe ser ${def.type}, llegó ${actual}`,
      };
    }
    // T-10 (0.1.99, M-17): la validación central ya no mira solo tipos.
    // Un number debe ser FINITO: el JSON del modelo admite 1e999, que
    // parsea a Infinity, y una cadena numérica de cientos de dígitos
    // coercionada en el bucle anterior también. Y las restricciones
    // que la descripción del parámetro ya promete (enum, formato,
    // topes) se imponen aquí, en el centro, con un error que el modelo
    // puede corregir, en vez de degradar en silencio en cada handler.
    if (def.type === "number" && typeof value === "number" && !Number.isFinite(value)) {
      return { ok: false, error: `"${call.name}".${paramName} debe ser un número finito` };
    }
    if (def.enum && (typeof value !== "string" || !def.enum.includes(value))) {
      return {
        ok: false,
        error: `"${call.name}".${paramName} debe ser uno de: ${def.enum.join(", ")}`,
      };
    }
    if (def.maxLength !== undefined && typeof value === "string" && value.length > def.maxLength) {
      return {
        ok: false,
        error: `"${call.name}".${paramName} supera el máximo de ${def.maxLength} caracteres`,
      };
    }
    if (def.min !== undefined && typeof value === "number" && value < def.min) {
      return { ok: false, error: `"${call.name}".${paramName} debe ser ≥ ${def.min}` };
    }
    if (def.max !== undefined && typeof value === "number" && value > def.max) {
      return { ok: false, error: `"${call.name}".${paramName} debe ser ≤ ${def.max}` };
    }
    if (def.format === "iso-datetime" && (typeof value !== "string" || !isIsoDateTime(value))) {
      return {
        ok: false,
        error: `"${call.name}".${paramName} debe ser una fecha/hora ISO-8601 (p. ej. 2026-11-20T09:00)`,
      };
    }
  }

  for (const key of Object.keys(args)) {
    if (!(key in tool.parameters)) {
      return { ok: false, error: `"${call.name}" no acepta el parámetro "${key}"` };
    }
  }

  return { ok: true, tool, args };
}

/**
 * T-10 (0.1.99, M-17): ISO-8601 con fecha y hora (la «T» es obligatoria:
 * «2026-11-20 09:00» no lo es). Los rangos se comprueban a mano porque
 * Date.parse no es igual de estricto en todos los motores JS; el
 * Date.parse final es solo una segunda red.
 *
 * T-30 (0.1.99, H-Z5-1): los rangos sueltos no bastan: el día tiene que
 * EXISTIR en su mes. Date.parse no puede ser la red de eso: en V8
 * normaliza el desborde (2027-02-30 pasa a ser 2027-03-02) en vez de
 * devolver NaN, y el recordatorio o el evento se creaba en la fecha
 * corrida, en silencio. La tabla de días por mes, con la regla
 * gregoriana de bisiestos (÷4 sí, ÷100 no, ÷400 sí), se comprueba
 * aquí, sin fiarse del motor.
 */
const ISO_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?$/;

const DIAS_POR_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isIsoDateTime(value: string): boolean {
  const m = ISO_DATETIME_RE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = m[6] === undefined ? 0 : Number(m[6]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return false;
  }
  const bisiesto = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const diasDelMes = month === 2 && bisiesto ? 29 : DIAS_POR_MES[month - 1]!;
  if (day > diasDelMes) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

/** Número decimal completo: "5", "-2.5", "3,75". Nada de "5 km" ni "0x10". */
const NUMERIC_STRING_RE = /^-?\d+(?:[.,]\d+)?$/;

/**
 * Valida, aplica la política de seguridad y ejecuta. Si la validación falla,
 * devuelve el error como observación de texto (el modelo lo ve y puede
 * corregirse) en vez de lanzar - el loop nunca muere por una herramienta
 * mal formada. Si el Policy Engine bloquea la acción, se devuelve el
 * motivo del bloqueo. Si requiere confirmación humana y no se confirma,
 * se devuelve un mensaje de cancelación.
 */
export async function dispatchToolCall(
  call: { name: string; arguments?: Record<string, unknown> | null },
  handlers: Record<string, ToolHandler>,
  options: DispatchOptions = {}
): Promise<string> {
  return (await dispatchToolCallDetailed(call, handlers, options)).text;
}

/**
 * Curas #115 (auditoría profunda, H-1): la instrucción al modelo
 * cuando invoca una herramienta apagada. Es la cuarta copia de la
 * línea de «desactivada»: su cláusula de ruta es la asentada de los
 * enrutadores («en Ajustes, en los permisos del agente» y gemelas,
 * la casa que guarda el interruptor), en la lengua del turno. La
 * letra entera la afirman los casos de dispatcher.test.ts.
 */
const DISABLED_TEXT: Record<"es" | "en" | "pt", (name: string) => string> = {
  es: (name) =>
    `La herramienta "${name}" está desactivada por el usuario en los permisos del agente. No la uses; dile al usuario que puede activarla en Ajustes, en los permisos del agente.`,
  en: (name) =>
    `The "${name}" tool is turned off by the user in the agent permissions. Do not use it; tell the user they can turn it on in Settings, in the agent permissions.`,
  pt: (name) =>
    `A ferramenta "${name}" está desativada pelo usuário nas permissões do agente. Não a uses; diz ao usuário que pode ativá-la nos Ajustes, nas permissões do agente.`,
};

/**
 * Auditoría 0.1.138 (H-10): con la lista del usuario sin leer, todas las
 * herramientas cuentan como apagadas (falla cerrado). El texto no dice
 * «desactivada por el usuario», que sería falso: dice por qué.
 */
const PERMISSIONS_NOT_READ_TEXT: Record<
  "pending" | "unreadable",
  Record<"es" | "en" | "pt", (name: string) => string>
> = {
  pending: {
    es: (name) =>
      `La herramienta "${name}" no está disponible todavía: los permisos del agente aún se están cargando. No la uses; dile al usuario que lo intente de nuevo en un momento.`,
    en: (name) =>
      `The "${name}" tool is not available yet: the agent permissions are still loading. Do not use it; tell the user to try again in a moment.`,
    pt: (name) =>
      `A ferramenta "${name}" ainda não está disponível: as permissões do agente ainda estão carregando. Não a uses; diz ao usuário que tente de novo em um momento.`,
  },
  unreadable: {
    es: (name) =>
      `La herramienta "${name}" está apagada por seguridad: no se pudieron leer los permisos del agente, así que todas las herramientas quedan apagadas. No la uses; dile al usuario que puede reintentarlo en Ajustes, en los permisos del agente, o cerrando y abriendo la app.`,
    en: (name) =>
      `The "${name}" tool is off for safety: the agent permissions could not be read, so every tool stays off. Do not use it; tell the user they can retry in Settings, in the agent permissions, or by closing and reopening the app.`,
    pt: (name) =>
      `A ferramenta "${name}" está desligada por segurança: não foi possível ler as permissões do agente, então todas as ferramentas ficam desligadas. Não a uses; diz ao usuário que pode tentar de novo nos Ajustes, nas permissões do agente, ou fechando e abrindo o app.`,
  },
};

/**
 * H-3 (auditoría de Claude sobre la 0.1.141): si el bloqueo es porque
 * los ajustes están DAÑADOS, reintentar o reabrir la app lee lo mismo
 * y no arregla nada; ofrecerlo era un consejo inútil. Este texto solo
 * ofrece la salida que sí funciona: empezar con todas apagadas en los
 * permisos del agente. El texto «unreadable» de arriba queda para el
 * bloqueo pasajero (la lectura murió por un fallo de E/S sin juzgar
 * el fichero), donde un reintento sí puede salir.
 */
const PERMISSIONS_DAMAGED_TEXT: Record<"es" | "en" | "pt", (name: string) => string> = {
  es: (name) =>
    `La herramienta "${name}" está apagada por seguridad: los ajustes están dañados y no se pudieron leer los permisos del agente, así que todas las herramientas quedan apagadas. No la uses; dile al usuario que reintentar no lo arregla, y que la salida es empezar con todas apagadas en Ajustes, en los permisos del agente.`,
  en: (name) =>
    `The "${name}" tool is off for safety: the settings are damaged and the agent permissions could not be read, so every tool stays off. Do not use it; tell the user that retrying will not fix it, and that the way out is to start with every tool off in Settings, in the agent permissions.`,
  pt: (name) =>
    `A ferramenta "${name}" está desligada por segurança: as configurações estão danificadas e não foi possível ler as permissões do agente, então todas as ferramentas ficam desligadas. Não a uses; diz ao usuário que tentar de novo não resolve, e que a saída é começar com todas desligadas nos Ajustes, nas permissões do agente.`,
};

/** Resultado de un despacho con su estado (para rutas deterministas). */
export interface DispatchOutcome {
  status: "executed" | "invalid" | "disabled" | "blocked" | "cancelled" | "failed" | "denied";
  text: string;
}

/**
 * Igual que dispatchToolCall (misma compuerta, mismo orden: validación →
 * interruptor del usuario → política → confirmación → handler), pero
 * devuelve también el estado, para que los pre-routers deterministas
 * respondan al usuario en su idioma sin interpretar el texto.
 */
export async function dispatchToolCallDetailed(
  call: { name: string; arguments?: Record<string, unknown> | null },
  handlers: Record<string, ToolHandler>,
  options: DispatchOptions = {}
): Promise<DispatchOutcome> {
  const validated = validateToolCall(call, options.catalog);
  if (!validated.ok) {
    actionLog.record(typeof call?.name === "string" && call.name ? call.name : "?", "invalid");
    return { status: "invalid", text: `Error de herramienta: ${validated.error}.` };
  }

  // Permisos del usuario: una herramienta apagada no se ejecuta nunca.
  if (isToolDisabled(validated.tool.name)) {
    actionLog.record(validated.tool.name, "disabled");
    // H-10/H-3 (gemela del móvil): con la lista sin leer el texto dice
    // por qué; nunca «la apagó el usuario» si no fue así.
    const why = toolOffReason(validated.tool.name);
    const lang = options.lang ?? "es";
    return {
      status: "disabled",
      text:
        why === "pending"
          ? PERMISSIONS_NOT_READ_TEXT.pending[lang](validated.tool.name)
          : why === "unreadable"
            ? getToolPermissionsUnreadableKind() === "damaged"
              ? PERMISSIONS_DAMAGED_TEXT[lang](validated.tool.name)
              : PERMISSIONS_NOT_READ_TEXT.unreadable[lang](validated.tool.name)
            : DISABLED_TEXT[lang](validated.tool.name),
    };
  }

  // Policy Engine: evaluar antes de ejecutar.
  const decision = evaluateAction({
    tool: validated.tool.name,
    args: validated.args,
    context: options.policyContext ?? [],
  });

  if (!decision.allowed) {
    actionLog.record(validated.tool.name, "blocked", false, undefined, decision.injectionOrigin);
    return { status: "blocked", text: `Bloqueado por política de seguridad: ${decision.reason}` };
  }

  // Pieza «política» (tanda 13, acto 7): composición con la política
  // configurada, solo restrictiva (toolPolicy.ts). El bloqueo de
  // seguridad de arriba ya mandó en su registro; aquí, un DENY
  // configurado deniega lo que el motor habría dejado ejecutar —con
  // o sin confirmación pendiente— y un ASK añade su confirmación a
  // la decisión que la rama siguiente consume.
  const composed = composeToolPolicy(validated.tool.name, decision, options.toolPolicy);
  if (composed.deniedByConfig) {
    actionLog.record(validated.tool.name, "denied", false, undefined, decision.injectionOrigin);
    return {
      status: "denied",
      text: `La herramienta "${validated.tool.name}" está denegada por la política configurada para este turno. No la uses; continúa sin ella.`,
    };
  }

  if (composed.decision.requiresConfirmation) {
    // T-11 (0.1.99, m-11): UNA sola pregunta por acción, y que sea la
    // informada. Las herramientas auto-confirmadas (SENSITIVE_TOOLS:
    // su handler va envuelto en withConfirmation y pregunta con el
    // payload exacto, con paridad N2 describir/ejecutar) NO reciben
    // además la pregunta genérica de esta capa: hasta hoy el usuario
    // veía dos diálogos por envío/emparejamiento/aprobación, el
    // primero sin destinatario ni texto. La política se sigue
    // evaluando igual (los bloqueos de arriba no cambian); lo que se
    // omite es solo la pregunta duplicada. La puerta del handler sigue
    // siendo ineludible y fail-closed: sin canal de confirmación el
    // handler no ejecuta.
    //
    // Excepción medida: si la decisión trae `injectionOrigin`, esta
    // capa SÍ pregunta primero. Su diálogo es el único que puede
    // llevar el aviso de procedencia sospechosa (RED TEAM 2026-11-08);
    // omitirlo aquí silenciaría la señal justo en las herramientas
    // más peligrosas. Confirmada esta pregunta, pregunta la del
    // handler con el payload.
    const selfConfirmed =
      SENSITIVE_TOOLS.has(validated.tool.name) && !composed.decision.injectionOrigin;
    if (!selfConfirmed) {
      const confirmed = options.onConfirm
        ? await options
            .onConfirm(composed.decision, { tool: validated.tool.name, args: validated.args })
            .catch(() => false)
        : false;
      if (!confirmed) {
        actionLog.record(validated.tool.name, "cancelled", false, undefined, composed.decision.injectionOrigin);
        return {
          status: "cancelled",
          text: `Acción "${validated.tool.name}" cancelada: requiere confirmación del usuario.`,
        };
      }
    }
  }

  const handler = handlers[validated.tool.name];
  if (!handler) {
    actionLog.record(validated.tool.name, "invalid");
    return {
      status: "invalid",
      text: `Error de herramienta: "${validated.tool.name}" no está implementada en este dispositivo.`,
    };
  }
  // T-10 (0.1.99, M-15 + M-20): el handler corre con plazo y con la
  // señal del turno, en la ÚNICA costura por la que pasa todo despacho
  // (modelo, rutas deterministas y tareas programadas). La espera
  // humana de confirmación de arriba queda FUERA de la carrera a
  // propósito. Si el plazo vence, el resultado es DESCONOCIDO — la
  // acción puede completar tarde — y el rechazo tardío del handler
  // queda atrapado para que no flote una promesa sin manejar.
  const timeoutMs = options.toolTimeoutMs ?? DEFAULT_TOOL_TIMEOUT_MS;
  const handlerPromise = (async () => handler(validated.args))();
  void handlerPromise.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const racers: Array<Promise<{ kind: "done"; result: string } | { kind: "error"; error: unknown } | { kind: "timeout" } | { kind: "aborted" }>> = [
    handlerPromise.then(
      (result) => ({ kind: "done" as const, result }),
      (error: unknown) => ({ kind: "error" as const, error })
    ),
    new Promise<{ kind: "timeout" }>((resolve) => {
      timer = setTimeout(() => resolve({ kind: "timeout" }), timeoutMs);
    }),
  ];
  if (options.signal) {
    const signal = options.signal;
    racers.push(
      new Promise<{ kind: "aborted" }>((resolve) => {
        if (signal.aborted) {
          resolve({ kind: "aborted" });
          return;
        }
        onAbort = () => resolve({ kind: "aborted" });
        signal.addEventListener("abort", onAbort, { once: true });
      })
    );
  }
  const outcome = await Promise.race(racers);
  if (timer) clearTimeout(timer);
  if (options.signal && onAbort) options.signal.removeEventListener("abort", onAbort);

  if (outcome.kind === "timeout") {
    actionLog.record(validated.tool.name, "failed", false, undefined, decision.injectionOrigin);
    return {
      status: "failed",
      text: `Error ejecutando "${validated.tool.name}": tardó más de ${Math.round(timeoutMs / 1000)} s y se dio por fallida. Su resultado es DESCONOCIDO: puede haber completado tarde. No la reintentes a ciegas.`,
    };
  }
  if (outcome.kind === "aborted") {
    actionLog.record(validated.tool.name, "cancelled", false, undefined, decision.injectionOrigin);
    return {
      status: "cancelled",
      // Curas de la auditoría de #116 (V-3): el aborto lleva
      // la misma cláusula de desconocido que el plazo. Ningún
      // handler recibe la señal, así que su efecto puede
      // completar tarde igual que tras un plazo vencido;
      // afirmar solo la interrupción era afirmar de menos.
      text: `Ejecución de "${validated.tool.name}" interrumpida: el usuario detuvo el turno. Su resultado es DESCONOCIDO: puede haber completado tarde. No la reintentes a ciegas.`,
    };
  }
  if (outcome.kind === "error") {
    const e = outcome.error as { message?: string } | undefined;
    actionLog.record(validated.tool.name, "failed", false, undefined, decision.injectionOrigin);
    return { status: "failed", text: `Error ejecutando "${validated.tool.name}": ${e?.message ?? String(outcome.error)}` };
  }
  // CONF-2: si el handler envuelto devolvió el mensaje de
  // cancelación de withConfirmation (la persona rechazó en su
  // puerta), nada se ejecutó: la entrada del registro dice
  // «cancelled». El resultado que el despacho devuelve (estado
  // y texto) no cambia, como el acto 0 de la pieza asentó: lo
  // que mentía era solo la entrada del registro.
  const rechazadaEnSuPuerta =
    typeof outcome.result === "string" && outcome.result === confirmCancelledMessage();
  actionLog.record(validated.tool.name, rechazadaEnSuPuerta ? "cancelled" : "executed", decision.requiresConfirmation, undefined, decision.injectionOrigin);
  return { status: "executed", text: typeof outcome.result === "string" ? outcome.result : JSON.stringify(outcome.result) };
}

/** Describe las herramientas para el system prompt (compacto, en español).
 *
 * Formato por herramienta: `- nombre: descripción (param*:tipo: hint; ...)`.
 * El `*` marca parámetros requeridos. Se conserva TODA la información
 * necesaria para construir llamadas correctas (nombre, descripción,
 * parámetros, tipos, requeridos y hints de formato); solo se comprime la
 * estructura (sin la etiqueta "Parámetros:" ni "(requerido)" verboso).
 * El prompt del sistema con las 24 herramientas debe mantenerse acotado:
 * con n_ctx pequeños el prompt desbordaba antes de generar
 * ("Context is full", T-contexto-2026-10-06).
 *
 * P1.3-2026-10-08: intent-gated lists. The full list costs ~360 tokens
 * every turn; most intents need only a few. Pass the agent intent to get
 * the trimmed list; omit it for the full list (backwards compatible).
 */
export function describeToolsForPrompt(
  intent?: "recordar" | "actuar" | "conversar",
  catalog?: readonly ToolDefinition[],
  // Bloque 4 (auditoría de la 0.1.112): el idioma del turno, para que
  // el catálogo entre en su lengua. Va tras el catálogo inyectado de
  // la tanda 13, que se conserva: los llamadores de la política
  // (intent, catálogo) no se mueven.
  lang: "es" | "en" | "pt" = "es"
): string {
  const tools =
    catalog ??
    (intent ? LOCAL_TOOLS.filter((t) => TOOLS_BY_INTENT[intent].includes(t.name)) : LOCAL_TOOLS);
  return tools.map((t) => describeToolCompact(t, lang)).join("\n");
}

/** La descripción de la herramienta en el idioma del turno (bloque 4, 0.1.112). */
export function toolDescriptionFor(t: ToolDefinition, lang: "es" | "en" | "pt"): string {
  if (lang === "es") return t.description;
  return TOOL_DESCRIPTIONS_I18N[t.name]?.[lang] ?? t.description;
}

/**
 * P1.3-2026-10-08: compact one-line tool rendering for the system prompt.
 * Keeps the full description (the model needs it to choose) plus param
 * names, types and required markers (the T-contexto-2026-10-06 contract:
 * "conserva la información necesaria para llamadas correctas") — but
 * drops the verbose per-param prose descriptions, which were the bulk of
 * the ~1,790-token old prompt. The dispatcher still validates full args
 * at call time.
 */
function describeToolCompact(t: ToolDefinition, lang: "es" | "en" | "pt" = "es"): string {
  const params = Object.entries(t.parameters)
    .map(([n, p]) => `${n}${p.required ? "*" : ""}:${p.type}`)
    .join(", ");
  return `- ${t.name}${params ? `(${params})` : ""}: ${toolDescriptionFor(t, lang)}`;
}

/**
 * 0.1.106 (Defecto E): nivel MÍNIMO del catálogo para la graduación
 * de presupuesto del bucle del agente. Cuando la ventana no admite
 * el catálogo compacto (con descripciones), el turno no muere: el
 * catálogo cede a nombre + firma de parámetros, sin descripciones.
 * El modelo conserva con qué formar llamadas correctas (la
 * validación del despachador sigue imponiendo el manifiesto entero)
 * y el turno responde; las rutas deterministas ya atendieron antes
 * las herramientas que el usuario pidió en claro.
 */
export function describeToolsForPromptMinimal(
  intent?: "recordar" | "actuar" | "conversar",
  catalog?: readonly ToolDefinition[]
): string {
  const tools =
    catalog ??
    (intent ? LOCAL_TOOLS.filter((t) => TOOLS_BY_INTENT[intent].includes(t.name)) : LOCAL_TOOLS);
  return tools.map(describeToolMinimal).join("\n");
}

function describeToolMinimal(t: ToolDefinition): string {
  const params = Object.entries(t.parameters)
    .map(([n, p]) => `${n}${p.required ? "*" : ""}:${p.type}`)
    .join(", ");
  return `- ${t.name}${params ? `(${params})` : ""}`;
}

/**
 * P1.3-2026-10-08: which tools each intent may use. Explicit allowlists
 * (not denylists) so a new tool never leaks into a trimmed prompt by
 * accident. If LOCAL_TOOLS gains a tool, add it here deliberately.
 */
const TOOLS_BY_INTENT: Record<"recordar" | "actuar" | "conversar", string[]> = {
  // Memory intent: the hint already says "usa remember_fact".
  // T-11 (P-09): save_person es espejo de remember_fact en las listas de
  // memoria y conversación (NO en «actuar»: su presupuesto de prompt es
  // el justo y una herramienta más lo desborda).
  recordar: ["remember_fact", "save_person"],
  // Action intent: everything that does something in the world or reads
  // local data. remember_fact is reachable via conversar if needed.
  actuar: [
    "create_reminder",
    "device_time",
    "calculate",
    "convert_units",
    "create_calendar_event",
    "list_calendar_events",
    "find_contact",
    "find_help_nearby",
    "read_picked_file",
    "use_skill",
    "analyze_table",
    "save_note",
    "list_notes",
    "read_note",
    "nido_send_message",
    "nido_read_inbox",
    "nido_my_code",
    "nido_pair",
    "nido_review_tasks",
    "nido_approve_task",
    "nido_reject_task",
  ],
  // Chat intent: the 3 most common tools; the hint says tools only "si
  // aportan algo concreto".
  conversar: ["device_time", "calculate", "remember_fact", "save_person"],
};

/**
 * Herramientas MCP (pieza 7): el catálogo del turno con las de NIDO de
 * siempre más las que añaden los servidores MCP de la persona. Para el
 * prompt, las de NIDO se recortan por intención como siempre; para la
 * validación del despacho entra el manifiesto entero. Sin extras, el
 * resultado es undefined y manda LOCAL_TOOLS, como hasta ahora.
 */
export function catalogWithExtras(
  extras: readonly ToolDefinition[] | undefined,
  intent?: "recordar" | "actuar" | "conversar",
): readonly ToolDefinition[] | undefined {
  if (!extras || extras.length === 0) return undefined;
  const local = intent ? LOCAL_TOOLS.filter((t) => TOOLS_BY_INTENT[intent].includes(t.name)) : LOCAL_TOOLS;
  const names = new Set(local.map((t) => t.name));
  return [...local, ...extras.filter((t) => !names.has(t.name))];
}
