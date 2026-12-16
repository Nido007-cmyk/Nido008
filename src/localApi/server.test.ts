/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */
import { request as httpRequest } from "node:http";
import { createServer } from "node:net";
import { networkInterfaces } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import type { ParsedChatRequest } from "./chatRequest.js";
import {
  LOCAL_API_HOST,
  LocalApiPortInUseError,
  MAX_BODY_BYTES,
  isValidLocalApiPort,
  startLocalApiServer,
  tokenMatches,
  type LocalApiChatOutcome,
  type LocalApiServerDeps,
  type LocalApiServerHandle,
} from "./server.js";

const TOKEN = "a".repeat(64);
const NIDO_INFO = { route: "general", judge_status: "grounded", judge_mode: "full", stopped: false, timed_out: false, sources: [] };

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const addr = s.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      s.close(() => resolve(port));
    });
  });
}

interface CallResult {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  json(): any;
}

function call(
  port: number,
  opts: { method?: string; path?: string; headers?: Record<string, string>; body?: string; host?: string; onSocket?: (abort: () => void) => void },
): Promise<CallResult> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: opts.host ?? "127.0.0.1",
        port,
        method: opts.method ?? "GET",
        path: opts.path ?? "/v1/models",
        headers: opts.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve({ status: res.statusCode ?? 0, headers: res.headers, text, json: () => JSON.parse(text) });
        });
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    opts.onSocket?.(() => req.destroy());
    if (opts.body !== undefined) req.write(opts.body);
    req.end();
  });
}

const auth = { authorization: `Bearer ${TOKEN}` };
const chatHeaders = { ...auth, "content-type": "application/json" };
const chatBody = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ model: "nido", messages: [{ role: "user", content: "hola" }], ...extra });

let handle: LocalApiServerHandle | null = null;
afterEach(async () => {
  await handle?.close();
  handle = null;
});

async function start(over: Partial<LocalApiServerDeps> = {}): Promise<{ port: number; seen: ParsedChatRequest[]; notes: { kind: string; status: number }[] }> {
  const seen: ParsedChatRequest[] = [];
  const notes: { kind: string; status: number }[] = [];
  const port = await freePort();
  handle = await startLocalApiServer(
    {
      token: () => TOKEN,
      runChat: async (req) => {
        seen.push(req);
        return { ok: true, text: "respuesta juzgada", nido: NIDO_INFO };
      },
      onRequest: (n) => notes.push(n),
      now: () => 1_700_000_000_000,
      ...over,
    },
    { port },
  );
  return { port, seen, notes };
}

describe("servidor de la API local", () => {
  it("escucha solo en 127.0.0.1", async () => {
    const { port } = await start();
    expect(LOCAL_API_HOST).toBe("127.0.0.1");
    const ok = await call(port, { headers: auth });
    expect(ok.status).toBe(200);
    // Por cualquier otra dirección del equipo, nadie contesta.
    const other = Object.values(networkInterfaces())
      .flat()
      .find((i) => i && i.family === "IPv4" && !i.internal);
    if (other) {
      await expect(call(port, { host: other.address, headers: { ...auth, host: `127.0.0.1:${port}` } })).rejects.toThrow();
    }
  });

  it("anuncia un solo modelo, nido", async () => {
    const { port } = await start();
    const r = await call(port, { headers: auth });
    expect(r.json()).toEqual({ object: "list", data: [{ id: "nido", object: "model", created: 0, owned_by: "nido" }] });
  });

  it("un rechazo cierra su conexión: sin clave no se pueden retener las conexiones del tope (auditoría en solo lectura, 2026-12-16)", async () => {
    const { port } = await start();
    for (const opts of [{}, { headers: { authorization: "Bearer nope" } }, { headers: { ...auth, origin: "https://ejemplo.com" } }]) {
      const r = await call(port, opts);
      expect([401, 403]).toContain(r.status);
      expect(r.headers.connection).toBe("close");
    }
    const ok = await call(port, { headers: auth });
    expect(ok.status).toBe(200);
    expect(ok.headers.connection).not.toBe("close");
  });

  it("sin la clave buena no atiende nada", async () => {
    const { port, seen } = await start();
    expect((await call(port, {})).status).toBe(401);
    expect((await call(port, { headers: { authorization: "Bearer nope" } })).status).toBe(401);
    const r = await call(port, { method: "POST", path: "/v1/chat/completions", headers: { "content-type": "application/json" }, body: chatBody() });
    expect(r.status).toBe(401);
    expect(r.json().error.code).toBe("invalid_api_key");
    expect(seen).toHaveLength(0);
  });

  it("sin clave guardada tampoco atiende, ni con una clave vacía", async () => {
    const { port } = await start({ token: () => null });
    expect((await call(port, { headers: auth })).status).toBe(401);
    expect(tokenMatches("", "")).toBe(false);
    expect(tokenMatches(TOKEN, TOKEN)).toBe(true);
  });

  it("rechaza páginas web (cabecera Origin) aunque traigan la clave", async () => {
    const { port, seen } = await start();
    const r = await call(port, {
      method: "POST",
      path: "/v1/chat/completions",
      headers: { ...chatHeaders, origin: "https://example.com" },
      body: chatBody(),
    });
    expect(r.status).toBe(403);
    expect(r.json().error.code).toBe("origin_not_allowed");
    expect(r.headers["access-control-allow-origin"]).toBeUndefined();
    const pre = await call(port, { method: "OPTIONS", path: "/v1/chat/completions", headers: { origin: "https://example.com" } });
    expect(pre.status).toBe(403);
    expect(seen).toHaveLength(0);
  });

  it("rechaza un Host que no es este ordenador (cambio de nombre de una web)", async () => {
    const { port } = await start();
    const r = await call(port, { headers: { ...auth, host: `evil.example:${port}` } });
    expect(r.status).toBe(403);
    expect(r.json().error.code).toBe("host_not_allowed");
    expect((await call(port, { headers: { ...auth, host: `localhost:${port}` } })).status).toBe(200);
    expect((await call(port, { headers: { ...auth, host: `127.0.0.1:${port + 1}` } })).status).toBe(403);
  });

  it("corre el turno con la pregunta leída y devuelve la respuesta en la forma de OpenAI", async () => {
    const { port, seen } = await start();
    const r = await call(port, { method: "POST", path: "/v1/chat/completions", headers: chatHeaders, body: chatBody() });
    expect(r.status).toBe(200);
    expect(seen[0]).toEqual({ query: "hola", history: [], systemNote: null, stream: false });
    const j = r.json();
    expect(j.object).toBe("chat.completion");
    expect(j.model).toBe("nido");
    expect(j.created).toBe(1_700_000_000);
    expect(j.choices).toEqual([{ index: 0, message: { role: "assistant", content: "respuesta juzgada" }, finish_reason: "stop" }]);
    expect(j.nido).toEqual(NIDO_INFO);
    expect(j.usage).toBeUndefined();
  });

  it("en stream, el texto viaja entero en un solo trozo cuando el turno ha terminado", async () => {
    const { port } = await start();
    const r = await call(port, { method: "POST", path: "/v1/chat/completions", headers: chatHeaders, body: chatBody({ stream: true }) });
    expect(r.status).toBe(200);
    expect(String(r.headers["content-type"])).toMatch(/^text\/event-stream/);
    const events = r.text
      .split("\n\n")
      .filter((e) => e.startsWith("data: "))
      .map((e) => e.slice(6));
    expect(events[events.length - 1]).toBe("[DONE]");
    const chunks = events.slice(0, -1).map((e) => JSON.parse(e));
    expect(chunks[0].choices[0].delta).toEqual({ role: "assistant" });
    const contents = chunks.map((c) => c.choices[0].delta.content).filter((c) => c !== undefined);
    expect(contents).toEqual(["respuesta juzgada"]);
    expect(chunks[chunks.length - 1].choices[0].finish_reason).toBe("stop");
    expect(chunks[chunks.length - 1].nido).toEqual(NIDO_INFO);
  });

  it("los errores del turno salen con su código y sin texto inventado", async () => {
    const outcome: LocalApiChatOutcome = { ok: false, status: 503, code: "nido_locked", message: "NIDO is locked." };
    const { port } = await start({ runChat: async () => outcome });
    const r = await call(port, { method: "POST", path: "/v1/chat/completions", headers: chatHeaders, body: chatBody() });
    expect(r.status).toBe(503);
    expect(r.headers["retry-after"]).toBe("5");
    expect(r.json().error.code).toBe("nido_locked");
    expect(r.json().choices).toBeUndefined();
  });

  it("un fallo del turno no deja la conexión colgada", async () => {
    const { port } = await start({
      runChat: async () => {
        throw new Error("boom");
      },
    });
    const r = await call(port, { method: "POST", path: "/v1/chat/completions", headers: chatHeaders, body: chatBody() });
    expect(r.status).toBe(500);
    expect(r.json().error.code).toBe("nido_error");
  });

  it("solo acepta JSON, con tope de tamaño", async () => {
    const { port } = await start();
    const notJson = await call(port, { method: "POST", path: "/v1/chat/completions", headers: { ...auth, "content-type": "text/plain" }, body: "hola" });
    expect(notJson.status).toBe(415);
    const broken = await call(port, { method: "POST", path: "/v1/chat/completions", headers: chatHeaders, body: "{" });
    expect(broken.status).toBe(400);
    expect(broken.json().error.code).toBe("invalid_json");
    const big = await call(port, {
      method: "POST",
      path: "/v1/chat/completions",
      headers: chatHeaders,
      body: JSON.stringify({ messages: [{ role: "user", content: "a".repeat(MAX_BODY_BYTES) }] }),
    }).catch(() => ({ status: 413 }) as CallResult);
    expect(big.status).toBe(413);
  });

  it("dice en llano lo que no hace (herramientas de la app que llama)", async () => {
    const { port, seen } = await start();
    const r = await call(port, {
      method: "POST",
      path: "/v1/chat/completions",
      headers: chatHeaders,
      body: chatBody({ tools: [{ type: "function", function: { name: "borrar_todo" } }] }),
    });
    expect(r.status).toBe(400);
    expect(r.json().error).toMatchObject({ code: "unsupported_parameter", param: "tools" });
    expect(seen).toHaveLength(0);
  });

  it("un turno a la vez: el segundo recibe 503 mientras el primero trabaja", async () => {
    let release: (() => void) | null = null;
    const { port } = await start({
      runChat: () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, text: "uno", nido: NIDO_INFO });
        }),
    });
    const first = call(port, { method: "POST", path: "/v1/chat/completions", headers: chatHeaders, body: chatBody() });
    await new Promise((r) => setTimeout(r, 100));
    const second = await call(port, { method: "POST", path: "/v1/chat/completions", headers: chatHeaders, body: chatBody() });
    expect(second.status).toBe(503);
    expect(second.json().error.code).toBe("nido_busy");
    release!();
    expect((await first).status).toBe(200);
  });

  it("el «ocupado» se decide antes de leer el cuerpo: ni JSON roto ni cuerpo grande lo retrasan (A-2)", async () => {
    let release: (() => void) | null = null;
    const { port } = await start({
      runChat: () =>
        new Promise((resolve) => {
          release = () => resolve({ ok: true, text: "uno", nido: NIDO_INFO });
        }),
    });
    const first = call(port, { method: "POST", path: "/v1/chat/completions", headers: chatHeaders, body: chatBody() });
    await new Promise((r) => setTimeout(r, 100));
    // Con el orden viejo, este cuerpo roto se leía y se parseaba y la
    // respuesta era 400 invalid_json; con el ocupado primero, es 503
    // sin tocar el cuerpo.
    const broken = await call(port, { method: "POST", path: "/v1/chat/completions", headers: chatHeaders, body: "{esto no es json" });
    expect(broken.status).toBe(503);
    expect(broken.json().error.code).toBe("nido_busy");
    release!();
    expect((await first).status).toBe(200);
    // Y soltado el turno, el mismo cuerpo roto vuelve a ser un 400.
    const after = await call(port, { method: "POST", path: "/v1/chat/completions", headers: chatHeaders, body: "{esto no es json" });
    expect(after.status).toBe(400);
    expect(after.json().error.code).toBe("invalid_json");
  });

  it("si la app que llama cierra la conexión, el turno se para", async () => {
    let signal: AbortSignal | null = null;
    const { port, notes } = await start({
      runChat: (_req, s) =>
        new Promise((resolve) => {
          signal = s;
          s.addEventListener("abort", () => resolve({ ok: false, status: 499, code: "x", message: "x" }));
        }),
    });
    let abortReq: () => void = () => undefined;
    const pending = call(port, {
      method: "POST",
      path: "/v1/chat/completions",
      headers: chatHeaders,
      body: chatBody(),
      onSocket: (a) => (abortReq = a),
    }).catch(() => null);
    await new Promise((r) => setTimeout(r, 100));
    abortReq();
    await pending;
    await new Promise((r) => setTimeout(r, 100));
    expect(signal!.aborted).toBe(true);
    expect(notes.some((n) => n.kind === "chat" && n.status === 499)).toBe(true);
  });

  it("rutas y métodos desconocidos", async () => {
    const { port } = await start();
    expect((await call(port, { path: "/v1/embeddings", headers: auth })).status).toBe(404);
    expect((await call(port, { path: "/v1/chat/completions", headers: auth })).status).toBe(405);
    expect((await call(port, { method: "POST", path: "/v1/models", headers: auth })).status).toBe(405);
  });

  it("el modelo suelto también exige GET (A-1)", async () => {
    const { port } = await start();
    const ok = await call(port, { path: "/v1/models/nido", headers: auth });
    expect(ok.status).toBe(200);
    expect(ok.json().id).toBe("nido");
    const post = await call(port, { method: "POST", path: "/v1/models/nido", headers: auth });
    expect(post.status).toBe(405);
    expect(post.headers.allow).toBe("GET");
    expect(post.json().error.code).toBe("method_not_allowed");
    expect((await call(port, { method: "DELETE", path: "/v1/models/nido", headers: auth })).status).toBe(405);
  });

  it("el aviso de cada petición no lleva contenido", async () => {
    const { port, notes } = await start();
    await call(port, { method: "POST", path: "/v1/chat/completions", headers: chatHeaders, body: chatBody() });
    expect(notes).toEqual([{ kind: "chat", status: 200 }]);
  });

  it("un puerto ocupado se dice como tal, y un puerto fuera de rango no arranca", async () => {
    const { port } = await start();
    await expect(startLocalApiServer({ token: () => TOKEN, runChat: async () => ({ ok: true, text: "", nido: NIDO_INFO }) }, { port })).rejects.toBeInstanceOf(
      LocalApiPortInUseError,
    );
    expect(isValidLocalApiPort(80)).toBe(false);
    expect(isValidLocalApiPort(70000)).toBe(false);
    expect(isValidLocalApiPort(11470)).toBe(true);
    await expect(startLocalApiServer({ token: () => TOKEN, runChat: async () => ({ ok: true, text: "", nido: NIDO_INFO }) }, { port: 80 })).rejects.toThrow();
  });

  it("al cerrar deja de escuchar", async () => {
    const { port } = await start();
    await handle!.close();
    handle = null;
    await expect(call(port, { headers: auth })).rejects.toThrow();
  });
});
