/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * chatRequest.ts: la lectura de una petición de chat de la API local
 * (la forma de `POST /v1/chat/completions` de OpenAI) a lo que el turno
 * de NIDO entiende: la pregunta (el último mensaje de la persona), la
 * historia previa y, si la app que llama manda mensajes de sistema, una
 * nota aparte.
 *
 * Lo que NIDO no hace se rechaza en llano, con su parámetro nombrado,
 * en vez de fingir que se hizo (R7): herramientas de la app que llama,
 * imágenes, varias respuestas a la vez y respuestas en JSON forzado. Los
 * ajustes de generación (temperatura, tope de tokens y similares) se
 * aceptan y no se aplican: el tono, el modelo y el juez los decide NIDO,
 * y la documentación lo dice.
 */

export type LocalApiHistoryTurn = { role: "user" | "assistant"; content: string };

export interface ParsedChatRequest {
  /** El último mensaje de la persona: la pregunta del turno. */
  query: string;
  /** Los mensajes anteriores, solo de persona y de asistente, en orden. */
  history: LocalApiHistoryTurn[];
  /** Los mensajes de sistema de la app que llama, juntos; null si no hay. */
  systemNote: string | null;
  stream: boolean;
}

export interface ChatRequestError {
  status: number;
  /** Código corto de la forma de error de OpenAI. */
  code: string;
  /** El parámetro culpable, si lo hay. */
  param: string | null;
  message: string;
}

export type ChatRequestParse = { ok: true; request: ParsedChatRequest } | { ok: false; error: ChatRequestError };

/** Topes de la petición: una pregunta enorme no tumba el equipo. */
export const MAX_MESSAGES = 200;
export const MAX_TOTAL_CHARS = 200_000;

function fail(code: string, param: string | null, message: string, status = 400): ChatRequestParse {
  return { ok: false, error: { status, code, param, message } };
}

/**
 * El texto de un mensaje: una cadena, o la lista de partes de OpenAI con
 * solo partes de texto. Una imagen o un audio se rechazan: la API local
 * aún no los lee.
 */
function messageText(content: unknown, idx: number): { ok: true; text: string } | { ok: false; error: ChatRequestParse } {
  if (typeof content === "string") return { ok: true, text: content };
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const part of content) {
      if (!part || typeof part !== "object") {
        return { ok: false, error: fail("invalid_value", `messages[${idx}].content`, "Each content part must be an object.") };
      }
      const p = part as Record<string, unknown>;
      if (p.type !== "text") {
        return {
          ok: false,
          error: fail(
            "unsupported_content",
            `messages[${idx}].content`,
            `NIDO's local API only reads text; a "${String(p.type)}" part is not supported.`,
          ),
        };
      }
      if (typeof p.text !== "string") {
        return { ok: false, error: fail("invalid_value", `messages[${idx}].content`, "A text part needs a text string.") };
      }
      parts.push(p.text);
    }
    return { ok: true, text: parts.join("\n") };
  }
  if (content === null || content === undefined) return { ok: true, text: "" };
  return { ok: false, error: fail("invalid_value", `messages[${idx}].content`, "Message content must be a string or a list of text parts.") };
}

export function parseChatRequest(body: unknown): ChatRequestParse {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return fail("invalid_request", null, "The request body must be a JSON object.");
  }
  const b = body as Record<string, unknown>;

  // Lo que NIDO no hace, dicho en llano.
  if (b.tools !== undefined && !(Array.isArray(b.tools) && b.tools.length === 0)) {
    return fail(
      "unsupported_parameter",
      "tools",
      "NIDO's local API does not run tools sent by the calling app. NIDO's own tools still ask for confirmation in NIDO's window.",
    );
  }
  if (b.functions !== undefined) {
    return fail("unsupported_parameter", "functions", "NIDO's local API does not run functions sent by the calling app.");
  }
  if (b.tool_choice !== undefined && b.tool_choice !== "none") {
    return fail("unsupported_parameter", "tool_choice", "NIDO's local API does not run tools sent by the calling app.");
  }
  if (b.n !== undefined && b.n !== 1) {
    return fail("unsupported_parameter", "n", "NIDO's local API returns one answer per request.");
  }
  if (b.response_format !== undefined && b.response_format !== null) {
    const t = (b.response_format as Record<string, unknown>)?.type;
    if (t !== "text") {
      return fail("unsupported_parameter", "response_format", "NIDO's local API only returns plain text answers.");
    }
  }
  if (b.stream !== undefined && typeof b.stream !== "boolean") {
    return fail("invalid_type", "stream", "stream must be true or false.");
  }
  if (b.model !== undefined && typeof b.model !== "string") {
    return fail("invalid_type", "model", "model must be a string.");
  }

  const messages = b.messages;
  if (!Array.isArray(messages) || messages.length === 0) {
    return fail("invalid_value", "messages", "messages must be a non-empty list.");
  }
  if (messages.length > MAX_MESSAGES) {
    return fail("invalid_value", "messages", `At most ${MAX_MESSAGES} messages per request.`);
  }

  const system: string[] = [];
  const turns: LocalApiHistoryTurn[] = [];
  let total = 0;
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (!m || typeof m !== "object" || Array.isArray(m)) {
      return fail("invalid_value", `messages[${i}]`, "Each message must be an object.");
    }
    const msg = m as Record<string, unknown>;
    const role = msg.role;
    if (role === "tool" || role === "function") {
      return fail("unsupported_parameter", `messages[${i}].role`, "NIDO's local API does not take tool results from the calling app.");
    }
    if (role !== "system" && role !== "developer" && role !== "user" && role !== "assistant") {
      return fail("invalid_value", `messages[${i}].role`, `Unknown role "${String(role)}".`);
    }
    if (role === "assistant" && msg.tool_calls !== undefined && !(Array.isArray(msg.tool_calls) && msg.tool_calls.length === 0)) {
      return fail("unsupported_parameter", `messages[${i}].tool_calls`, "NIDO's local API does not take tool calls from the calling app.");
    }
    const text = messageText(msg.content, i);
    if (!text.ok) return text.error;
    total += text.text.length;
    if (total > MAX_TOTAL_CHARS) {
      return fail("invalid_value", "messages", `The messages add up to more than ${MAX_TOTAL_CHARS} characters.`);
    }
    if (role === "system" || role === "developer") {
      if (text.text.trim()) system.push(text.text.trim());
    } else {
      turns.push({ role, content: text.text });
    }
  }

  const last = turns[turns.length - 1];
  if (!last || last.role !== "user" || last.content.trim() === "") {
    return fail("invalid_value", "messages", "The last message must be a non-empty user message.");
  }
  if (messages[messages.length - 1] && (messages[messages.length - 1] as Record<string, unknown>).role !== "user") {
    return fail("invalid_value", "messages", "The last message must be a non-empty user message.");
  }

  return {
    ok: true,
    request: {
      query: last.content,
      history: turns.slice(0, -1),
      systemNote: system.length > 0 ? system.join("\n\n") : null,
      stream: b.stream === true,
    },
  };
}
