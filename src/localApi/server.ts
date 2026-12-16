/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * server.ts: el servidor de la API local de NIDO PC, compatible con la
 * forma de OpenAI (`GET /v1/models` y `POST /v1/chat/completions`).
 *
 * Las garantías viven aquí y no en quien lo llama:
 *
 * - Escucha solo en 127.0.0.1, la dirección de este ordenador. Nada de la
 *   red local ni de fuera puede llegar a él.
 * - Cada petición trae la clave (`Authorization: Bearer …`), comparada en
 *   tiempo constante. Sin clave guardada no se atiende nada.
 * - Una petición con cabecera `Origin` (una página web en un navegador)
 *   se rechaza, y el `Host` tiene que ser 127.0.0.1 o localhost con el
 *   puerto de la API: así una web no puede usar el navegador para hablar
 *   con NIDO, ni con el truco de cambiar a qué apunta su nombre.
 * - El cuerpo tiene tope de tamaño y de tiempo, y solo se acepta JSON.
 * - Una respuesta solo sale entera y ya juzgada. En modo `stream`, el
 *   texto viaja en un único trozo cuando el juez de NIDO ha terminado
 *   (hasta entonces solo viajan comentarios para que la conexión no se
 *   corte), nunca token a token sin juzgar.
 * - Si la app que llama cierra la conexión, el turno se para.
 * - El registro no guarda contenido: ni preguntas ni respuestas.
 *
 * El turno lo corre quien lo inyecta (`runChat`), con el juez, las
 * respuestas de seguridad y las confirmaciones de NIDO intactas.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { parseChatRequest, type ParsedChatRequest } from "./chatRequest.js";

/** La única dirección donde escucha. Literal a propósito. */
export const LOCAL_API_HOST = "127.0.0.1";
/** El puerto por defecto. 11434 es de Ollama, 1234 de LM Studio y 1337 de Jan. */
export const DEFAULT_LOCAL_API_PORT = 11470;
export const MIN_LOCAL_API_PORT = 1024;
export const MAX_LOCAL_API_PORT = 65535;
/** El nombre del modelo que la API anuncia: NIDO entero, no un GGUF suelto. */
export const LOCAL_API_MODEL_ID = "nido";

export const MAX_BODY_BYTES = 1024 * 1024;
export const BODY_TIMEOUT_MS = 30_000;
/** Conexiones a la vez como mucho: la API es para una app de este ordenador, no para una multitud. */
export const MAX_LOCAL_API_CONNECTIONS = 32;
/** Cada cuánto viaja un comentario en un `stream` mientras el turno trabaja. */
export const STREAM_KEEPALIVE_MS = 15_000;

export function isValidLocalApiPort(port: unknown): port is number {
  return typeof port === "number" && Number.isInteger(port) && port >= MIN_LOCAL_API_PORT && port <= MAX_LOCAL_API_PORT;
}

/** Lo que NIDO añade a la respuesta, fuera de la forma de OpenAI. */
export interface LocalApiNidoInfo {
  route: string;
  judge_status: string | null;
  judge_mode: string | null;
  stopped: boolean;
  timed_out: boolean;
  sources: string[];
}

export type LocalApiChatOutcome =
  | { ok: true; text: string; nido: LocalApiNidoInfo }
  | { ok: false; status: number; code: string; message: string };

export type LocalApiRequestKind = "models" | "chat" | "rejected";

export interface LocalApiServerDeps {
  /** La clave vigente; null o vacía = no se atiende nada. Se lee en cada petición. */
  token(): string | null;
  runChat(request: ParsedChatRequest, signal: AbortSignal): Promise<LocalApiChatOutcome>;
  /** Aviso sin contenido: tipo de petición y código de estado. */
  onRequest?(info: { kind: LocalApiRequestKind; status: number }): void;
  now?(): number;
}

export interface LocalApiServerHandle {
  readonly port: number;
  close(): Promise<void>;
}

export class LocalApiPortInUseError extends Error {
  constructor(port: number) {
    super(`Port ${port} is already in use.`);
    this.name = "LocalApiPortInUseError";
  }
}

function digest(s: string): Buffer {
  return createHash("sha256").update(s, "utf8").digest();
}

/** Comparación en tiempo constante (sobre los resúmenes, de largo fijo). */
export function tokenMatches(expected: string | null, given: string | null): boolean {
  if (!expected || !given) return false;
  return timingSafeEqual(digest(expected), digest(given));
}

/**
 * Un rechazo sin clave (o de una página, o de otro Host) cierra su
 * conexión al responder. Con keep-alive, quien no tiene la clave podía
 * tener abiertas las 32 conexiones del tope sin pasar nunca de la
 * puerta y dejar fuera a la app legítima (auditoría en solo lectura,
 * 2026-12-16).
 */
function reject(res: ServerResponse, status: number, body: unknown, extraHeaders: Record<string, string> = {}): void {
  res.shouldKeepAlive = false;
  sendJson(res, status, body, { ...extraHeaders, Connection: "close" });
}

function sendJson(res: ServerResponse, status: number, body: unknown, extraHeaders: Record<string, string> = {}): void {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(data),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    ...extraHeaders,
  });
  res.end(data);
}

export function errorBody(code: string, message: string, param: string | null = null, type = "invalid_request_error") {
  return { error: { message, type, param, code } };
}

function bearer(req: IncomingMessage): string | null {
  const h = req.headers.authorization;
  if (typeof h !== "string") return null;
  const m = /^Bearer\s+(\S+)\s*$/i.exec(h);
  return m ? m[1] : null;
}

function hostAllowed(req: IncomingMessage, port: number): boolean {
  const host = req.headers.host;
  if (typeof host !== "string") return false;
  const h = host.trim().toLowerCase();
  return h === `127.0.0.1:${port}` || h === `localhost:${port}`;
}

type BodyResult = { ok: true; value: unknown } | { ok: false; status: number; code: string; message: string };

function readJsonBody(req: IncomingMessage): Promise<BodyResult> {
  return new Promise((resolve) => {
    let size = 0;
    const chunks: Buffer[] = [];
    let done = false;
    const finish = (r: BodyResult) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => {
      finish({ ok: false, status: 408, code: "request_timeout", message: "The request body took too long to arrive." });
      req.destroy();
    }, BODY_TIMEOUT_MS);
    const declared = Number(req.headers["content-length"]);
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      finish({ ok: false, status: 413, code: "payload_too_large", message: `The request body is larger than ${MAX_BODY_BYTES} bytes.` });
      req.resume();
      return;
    }
    req.on("data", (chunk: Buffer) => {
      if (done) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        finish({ ok: false, status: 413, code: "payload_too_large", message: `The request body is larger than ${MAX_BODY_BYTES} bytes.` });
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (done) return;
      try {
        finish({ ok: true, value: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
      } catch {
        finish({ ok: false, status: 400, code: "invalid_json", message: "The request body is not valid JSON." });
      }
    });
    req.on("error", () => finish({ ok: false, status: 400, code: "invalid_request", message: "The request could not be read." }));
  });
}

export function startLocalApiServer(deps: LocalApiServerDeps, opts: { port: number }): Promise<LocalApiServerHandle> {
  const port = opts.port;
  if (!isValidLocalApiPort(port)) return Promise.reject(new Error(`Invalid port ${String(port)}.`));
  const now = deps.now ?? (() => Date.now());
  /** Un turno a la vez también aquí: NIDO tiene un solo motor. */
  let chatBusy = false;

  const note = (kind: LocalApiRequestKind, status: number) => {
    try {
      deps.onRequest?.({ kind, status });
    } catch {
      // El aviso es un extra: nunca rompe la respuesta.
    }
  };

  async function handleChat(req: IncomingMessage, res: ServerResponse): Promise<void> {
    // El «ocupado» se decide ANTES de leer nada (hallazgo A-2 de la
    // caza de errores del 2026-12-16): antes se bufferaba y se
    // parseaba el cuerpo entero de cada petición en vuelo y el 503
    // llegaba al final, con su pico de memoria y de CPU en el proceso
    // principal. La comprobación y la marca van juntas y sin await
    // entre ellas: quien llega segundo ve la marca y sale ya, sin
    // que su cuerpo se lea (el tope de tamaño de readJsonBody, con
    // su corte por Content-Length declarado, solo corre para la
    // petición que sí se atiende).
    if (chatBusy) {
      req.resume();
      note("chat", 503);
      return sendJson(res, 503, errorBody("nido_busy", "NIDO is answering another question. Try again in a moment.", null, "server_error"), {
        "Retry-After": "5",
      });
    }
    chatBusy = true;
    const abort = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) abort.abort();
    };
    res.on("close", onClose);
    const id = `chatcmpl-${randomUUID()}`;
    const created = Math.floor(now() / 1000);
    let keepalive: ReturnType<typeof setInterval> | null = null;
    try {
      const ctype = String(req.headers["content-type"] ?? "").toLowerCase();
      if (!/^application\/json\b/.test(ctype)) {
        req.resume();
        note("chat", 415);
        return sendJson(res, 415, errorBody("unsupported_media_type", "Send the request as application/json."));
      }
      const body = await readJsonBody(req);
      if (!body.ok) {
        note("chat", body.status);
        return sendJson(res, body.status, errorBody(body.code, body.message));
      }
      const parsed = parseChatRequest(body.value);
      if (!parsed.ok) {
        note("chat", parsed.error.status);
        return sendJson(res, parsed.error.status, errorBody(parsed.error.code, parsed.error.message, parsed.error.param));
      }
      const stream = parsed.request.stream;
      if (stream) {
        res.writeHead(200, {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-store",
          Connection: "keep-alive",
          "X-Content-Type-Options": "nosniff",
        });
        res.write(
          `data: ${JSON.stringify({
            id,
            object: "chat.completion.chunk",
            created,
            model: LOCAL_API_MODEL_ID,
            choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }],
          })}\n\n`,
        );
        keepalive = setInterval(() => {
          if (!res.writableEnded) res.write(": nido is working\n\n");
        }, STREAM_KEEPALIVE_MS);
      }
      let outcome: LocalApiChatOutcome;
      try {
        outcome = await deps.runChat(parsed.request, abort.signal);
      } catch {
        outcome = { ok: false, status: 500, code: "nido_error", message: "NIDO could not answer this request." };
      }
      if (keepalive) clearInterval(keepalive);
      keepalive = null;
      if (abort.signal.aborted || res.destroyed) {
        note("chat", 499);
        return;
      }
      if (!outcome.ok) {
        note("chat", outcome.status);
        if (stream) {
          res.write(`data: ${JSON.stringify(errorBody(outcome.code, outcome.message, null, "server_error"))}\n\n`);
          res.end("data: [DONE]\n\n");
          return;
        }
        const headers: Record<string, string> = outcome.status === 503 ? { "Retry-After": "5" } : {};
        return sendJson(res, outcome.status, errorBody(outcome.code, outcome.message, null, outcome.status >= 500 ? "server_error" : "invalid_request_error"), headers);
      }
      note("chat", 200);
      if (stream) {
        const chunk = (delta: Record<string, unknown>, finish: string | null, extra: Record<string, unknown> = {}) =>
          `data: ${JSON.stringify({
            id,
            object: "chat.completion.chunk",
            created,
            model: LOCAL_API_MODEL_ID,
            choices: [{ index: 0, delta, finish_reason: finish }],
            ...extra,
          })}\n\n`;
        if (outcome.text.length > 0) res.write(chunk({ content: outcome.text }, null));
        res.write(chunk({}, "stop", { nido: outcome.nido }));
        res.end("data: [DONE]\n\n");
        return;
      }
      return sendJson(res, 200, {
        id,
        object: "chat.completion",
        created,
        model: LOCAL_API_MODEL_ID,
        choices: [{ index: 0, message: { role: "assistant", content: outcome.text }, finish_reason: "stop" }],
        nido: outcome.nido,
      });
    } finally {
      if (keepalive) clearInterval(keepalive);
      res.off("close", onClose);
      chatBusy = false;
    }
  }

  const server: Server = createServer((req, res) => {
    // Una página web en un navegador manda Origin; una app de este
    // ordenador, no. Las páginas no pasan.
    if (req.headers.origin !== undefined) {
      req.resume();
      note("rejected", 403);
      return reject(res, 403, errorBody("origin_not_allowed", "Browser pages cannot use NIDO's local API."));
    }
    if (!hostAllowed(req, port)) {
      req.resume();
      note("rejected", 403);
      return reject(res, 403, errorBody("host_not_allowed", "Use 127.0.0.1 or localhost with NIDO's local API port."));
    }
    if (!tokenMatches(deps.token(), bearer(req))) {
      req.resume();
      note("rejected", 401);
      return reject(res, 401, errorBody("invalid_api_key", "Missing or wrong key. Copy the key from NIDO's settings."), {
        "WWW-Authenticate": 'Bearer realm="NIDO"',
      });
    }
    const url = (req.url ?? "/").split("?")[0].replace(/\/+$/, "") || "/";
    if (url === "/v1/models") {
      req.resume();
      if (req.method !== "GET") {
        note("models", 405);
        return sendJson(res, 405, errorBody("method_not_allowed", "Use GET."), { Allow: "GET" });
      }
      note("models", 200);
      return sendJson(res, 200, {
        object: "list",
        data: [{ id: LOCAL_API_MODEL_ID, object: "model", created: 0, owned_by: "nido" }],
      });
    }
    if (url === `/v1/models/${LOCAL_API_MODEL_ID}`) {
      req.resume();
      // Como su hermana /v1/models: solo GET (hallazgo A-1 de la caza
      // de errores del 2026-12-16; sin esto, un POST recibía un 200
      // que parecía el éxito de otra cosa).
      if (req.method !== "GET") {
        note("models", 405);
        return sendJson(res, 405, errorBody("method_not_allowed", "Use GET."), { Allow: "GET" });
      }
      note("models", 200);
      return sendJson(res, 200, { id: LOCAL_API_MODEL_ID, object: "model", created: 0, owned_by: "nido" });
    }
    if (url === "/v1/chat/completions") {
      if (req.method !== "POST") {
        req.resume();
        note("chat", 405);
        return sendJson(res, 405, errorBody("method_not_allowed", "Use POST."), { Allow: "POST" });
      }
      handleChat(req, res).catch(() => {
        if (!res.headersSent) sendJson(res, 500, errorBody("nido_error", "NIDO could not answer this request.", null, "server_error"));
        else res.end();
      });
      return;
    }
    req.resume();
    note("rejected", 404);
    return sendJson(res, 404, errorBody("not_found", "NIDO's local API has /v1/models and /v1/chat/completions."));
  });
  server.headersTimeout = 20_000;
  // Tope de conexiones a la vez (la otra mitad de A-2): sin él, un
  // cliente con la clave podía abrir sockets sin fin contra el
  // proceso principal aunque cada turno se rechazara barato.
  server.maxConnections = MAX_LOCAL_API_CONNECTIONS;
  server.requestTimeout = 0; // un turno largo no se corta; el cuerpo tiene su propio tope

  return new Promise((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      server.off("listening", onListening);
      reject(err.code === "EADDRINUSE" || err.code === "EACCES" ? new LocalApiPortInUseError(port) : err);
    };
    const onListening = () => {
      server.off("error", onError);
      server.on("error", () => undefined);
      resolve({
        port,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
            server.closeAllConnections();
          }),
      });
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen({ host: LOCAL_API_HOST, port, exclusive: true });
  });
}
