/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * client.ts — cliente MCP por stdio (Model Context Protocol).
 *
 * NIDO arranca el programa que la persona añadió en Ajustes, SIN
 * consola de comandos (sin shell: no se interpretan comillas, tuberías
 * ni variables), y habla con él por su entrada y salida estándar con
 * JSON-RPC 2.0, un mensaje por línea. Solo usa tres métodos del
 * protocolo: initialize, tools/list y tools/call. NIDO no declara
 * ninguna capacidad de cliente: si el servidor pide algo (muestreo,
 * raíces, preguntas), se le contesta que no existe. Un ping se
 * contesta vacío, como manda el protocolo.
 *
 * Todo lo que el servidor devuelve es contenido no confiable: aquí se
 * acota en tamaño y se pasa como texto; quién lo puede usar y con qué
 * confirmación lo decide quien llama.
 */

import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

export const MCP_PROTOCOL_VERSION = "2025-06-18";
/** Tope de una línea del servidor: una respuesta mayor se descarta y cierra la conexión. */
export const MCP_MAX_LINE_BYTES = 4 * 1024 * 1024;
export const MCP_INIT_TIMEOUT_MS = 20_000;
export const MCP_LIST_TIMEOUT_MS = 20_000;
export const MCP_CALL_TIMEOUT_MS = 55_000;
/** Páginas de tools/list que se piden como mucho. Al llegar al tope
 * con más páginas por venir, la lista va cortada y el resultado lo dice. */
const MAX_LIST_PAGES = 10;

export interface McpToolInfo {
  name: string;
  description: string;
  inputSchema: unknown;
}

/** El resultado de pedir la lista de herramientas. */
export interface McpListResult {
  tools: McpToolInfo[];
  /** El servidor seguía ofreciendo páginas al llegar al tope: hay herramientas que no se ven. */
  truncated: boolean;
}

export interface McpCallResult {
  /** El texto del resultado, unido y sin acotar (lo acota quien lo usa). */
  text: string;
  /** El servidor marcó el resultado como error de la herramienta. */
  isError: boolean;
  /** Partes que no eran texto (imágenes, audio, recursos): se cuentan, no se pasan. */
  skippedParts: number;
}

export class McpError extends Error {
  constructor(
    readonly code:
      | "spawn-failed"
      | "exited"
      | "timeout"
      | "protocol"
      | "server-error"
      | "too-large"
      | "closed",
    message: string,
  ) {
    super(message);
    this.name = "McpError";
  }
}

/** Lo mínimo de un proceso hijo que el cliente usa (inyectable en pruebas). */
export interface McpProcess {
  stdin: { write(chunk: string): boolean; end(): void };
  stdout: { on(event: "data", fn: (chunk: Buffer | string) => void): unknown };
  stderr: { on(event: "data", fn: (chunk: Buffer | string) => void): unknown };
  on(event: "exit", fn: (code: number | null, signal: string | null) => void): unknown;
  on(event: "error", fn: (err: Error) => void): unknown;
  kill(): boolean;
}

export interface McpLaunch {
  command: string;
  args: readonly string[];
}

/**
 * El entorno que hereda el programa: solo lo que hace falta para que
 * arranque (dónde están los programas, la carpeta de la persona, la
 * carpeta temporal, el idioma). Nada más del entorno de NIDO.
 */
const ENV_ALLOWLIST = [
  "PATH",
  "Path",
  "PATHEXT",
  "HOME",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "SystemRoot",
  "SYSTEMROOT",
  "ComSpec",
  "TEMP",
  "TMP",
  "TMPDIR",
  "LANG",
  "LC_ALL",
  "USER",
  "USERNAME",
  "LOGNAME",
  "SHELL",
  "XDG_RUNTIME_DIR",
];

export function mcpChildEnv(source: Record<string, string | undefined> = process.env): Record<string, string> {
  const env: Record<string, string> = {};
  for (const k of ENV_ALLOWLIST) {
    const v = source[k];
    if (typeof v === "string") env[k] = v;
  }
  return env;
}

/** Lanza sin shell. En Windows, un .cmd o .bat necesitaría la consola: se rechaza antes (config.ts). */
export function spawnMcpProcess(launch: McpLaunch): McpProcess {
  const child: ChildProcessWithoutNullStreams = spawn(launch.command, [...launch.args], {
    shell: false,
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
    env: mcpChildEnv() as NodeJS.ProcessEnv,
  });
  return child;
}

interface Pending {
  resolve(v: unknown): void;
  reject(e: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

export interface McpClientOptions {
  clientVersion: string;
  /** Para pruebas: el proceso ya lanzado. */
  spawnProcess?: (launch: McpLaunch) => McpProcess;
  onExit?: () => void;
}

export interface McpClient {
  readonly serverName: string;
  listTools(): Promise<McpListResult>;
  callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<McpCallResult>;
  close(): void;
  readonly closed: boolean;
}

function textOf(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

/** Conecta: lanza el programa, saluda y espera su respuesta. */
export async function connectMcp(launch: McpLaunch, opts: McpClientOptions): Promise<McpClient> {
  let proc: McpProcess;
  try {
    proc = (opts.spawnProcess ?? spawnMcpProcess)(launch);
  } catch (e) {
    throw new McpError("spawn-failed", e instanceof Error ? e.message : String(e));
  }
  let nextId = 1;
  let closed = false;
  let closeReason: McpError | null = null;
  const pending = new Map<number, Pending>();
  let buffer = "";
  let bufferBytes = 0;

  const failAll = (err: McpError) => {
    if (!closeReason) closeReason = err;
    for (const [id, p] of pending) {
      clearTimeout(p.timer);
      pending.delete(id);
      p.reject(err);
    }
  };

  const close = () => {
    if (closed) return;
    closed = true;
    failAll(closeReason ?? new McpError("closed", "MCP connection closed"));
    try {
      proc.stdin.end();
    } catch {
      // el proceso ya no acepta nada: se mata igual abajo
    }
    try {
      proc.kill();
    } catch {
      // ya había salido
    }
    opts.onExit?.();
  };

  const send = (msg: unknown) => {
    if (closed) throw closeReason ?? new McpError("closed", "MCP connection closed");
    proc.stdin.write(`${JSON.stringify(msg)}\n`);
  };

  const handleMessage = (msg: Record<string, unknown>) => {
    const hasId = typeof msg.id === "number" || typeof msg.id === "string";
    if (typeof msg.method === "string") {
      if (!hasId) return; // notificación del servidor: no hace falta nada
      if (msg.method === "ping") {
        send({ jsonrpc: "2.0", id: msg.id, result: {} });
      } else {
        send({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "Method not found" } });
      }
      return;
    }
    if (typeof msg.id !== "number") return;
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.error && typeof msg.error === "object") {
      const err = msg.error as { message?: unknown };
      p.reject(new McpError("server-error", textOf(err.message, 500) || "MCP server error"));
    } else {
      p.resolve(msg.result);
    }
  };

  // Un decodificador con memoria entre trozos (hallazgo C-2 de la
  // caza de errores del 2026-12-16): los trozos del pipe cortan
  // donde cortan, y un carácter de varios bytes partido entre dos
  // trozos salía como U+FFFD en cada mitad al decodificar trozo a
  // trozo. Con { stream: true } la mitad partida se guarda y se
  // recompone al llegar la otra. La cuenta del búfer mide los
  // bytes que llegaron, no la cadena ya decodificada.
  const decoder = new TextDecoder("utf-8");
  proc.stdout.on("data", (chunk) => {
    const s = typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
    buffer += s;
    bufferBytes += typeof chunk === "string" ? Buffer.byteLength(chunk) : chunk.length;
    let nl: number;
    while ((nl = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      bufferBytes = Buffer.byteLength(buffer);
      if (!line) continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        // una línea que no es JSON (un servidor que escribe registros por
        // la salida estándar): se ignora, no tumba la conexión
        continue;
      }
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        try {
          handleMessage(parsed as Record<string, unknown>);
        } catch {
          // contestar a un ping con la conexión cerrándose: nada que hacer
        }
      }
    }
    if (bufferBytes > MCP_MAX_LINE_BYTES) {
      closeReason = new McpError("too-large", "MCP message too large");
      close();
    }
  });
  // La salida de errores del servidor no se guarda ni se enseña: solo se
  // consume para que el programa no se bloquee al llenarla.
  proc.stderr.on("data", () => undefined);
  proc.on("exit", () => {
    if (!closeReason) closeReason = new McpError("exited", "MCP server exited");
    close();
  });
  proc.on("error", (err) => {
    if (!closeReason) closeReason = new McpError("spawn-failed", err.message);
    close();
  });

  const request = (method: string, params: unknown, timeoutMs: number, signal?: AbortSignal): Promise<unknown> =>
    new Promise((resolve, reject) => {
      if (closed) {
        reject(closeReason ?? new McpError("closed", "MCP connection closed"));
        return;
      }
      const id = nextId++;
      const onAbort = () => {
        const p = pending.get(id);
        if (!p) return;
        pending.delete(id);
        clearTimeout(p.timer);
        try {
          send({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: id, reason: "cancelled" } });
        } catch {
          // la conexión ya se cerró: la cancelación no hace falta
        }
        p.reject(new McpError("closed", "cancelled"));
      };
      const timer = setTimeout(() => {
        pending.delete(id);
        signal?.removeEventListener("abort", onAbort);
        try {
          send({ jsonrpc: "2.0", method: "notifications/cancelled", params: { requestId: id, reason: "timeout" } });
        } catch {
          // la conexión ya se cerró: la cancelación no hace falta
        }
        reject(new McpError("timeout", `${method} timed out`));
      }, timeoutMs);
      pending.set(id, {
        resolve: (v) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(v);
        },
        reject: (e) => {
          signal?.removeEventListener("abort", onAbort);
          reject(e);
        },
        timer,
      });
      if (signal) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      }
      try {
        send({ jsonrpc: "2.0", id, method, params });
      } catch (e) {
        pending.delete(id);
        clearTimeout(timer);
        reject(e instanceof Error ? e : new McpError("closed", String(e)));
      }
    });

  let serverName = launch.command;
  try {
    const init = (await request(
      "initialize",
      {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: "nido-pc", version: opts.clientVersion },
      },
      MCP_INIT_TIMEOUT_MS,
    )) as { serverInfo?: { name?: unknown } } | undefined;
    if (!init || typeof init !== "object") throw new McpError("protocol", "initialize returned nothing");
    serverName = textOf(init.serverInfo?.name, 100) || serverName;
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
  } catch (e) {
    close();
    throw e instanceof McpError ? e : new McpError("protocol", String(e));
  }

  return {
    serverName,
    get closed() {
      return closed;
    },
    async listTools(): Promise<McpListResult> {
      const out: McpToolInfo[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < MAX_LIST_PAGES; page++) {
        const res = (await request("tools/list", cursor ? { cursor } : {}, MCP_LIST_TIMEOUT_MS)) as
          | { tools?: unknown; nextCursor?: unknown }
          | undefined;
        const tools = Array.isArray(res?.tools) ? res.tools : [];
        for (const t of tools) {
          if (!t || typeof t !== "object") continue;
          const r = t as Record<string, unknown>;
          if (typeof r.name !== "string" || !r.name) continue;
          out.push({ name: r.name.slice(0, 200), description: textOf(r.description, 2000), inputSchema: r.inputSchema });
        }
        cursor = typeof res?.nextCursor === "string" && res.nextCursor ? res.nextCursor : undefined;
        if (!cursor) break;
      }
      // Si aún queda cursor, el servidor tenía más páginas y la
      // lista va cortada: el resultado lo dice, para que el estado
      // del servidor no se presente como completo (hallazgo C-3 de
      // la caza de errores del 2026-12-16).
      return { tools: out, truncated: cursor !== undefined };
    },
    async callTool(name, args, signal): Promise<McpCallResult> {
      const res = (await request("tools/call", { name, arguments: args }, MCP_CALL_TIMEOUT_MS, signal)) as
        | { content?: unknown; isError?: unknown; structuredContent?: unknown }
        | undefined;
      const parts = Array.isArray(res?.content) ? res.content : [];
      const texts: string[] = [];
      let skipped = 0;
      for (const p of parts) {
        if (p && typeof p === "object" && (p as { type?: unknown }).type === "text" && typeof (p as { text?: unknown }).text === "string") {
          texts.push((p as { text: string }).text);
        } else {
          skipped++;
        }
      }
      if (texts.length === 0 && res?.structuredContent !== undefined) {
        try {
          texts.push(JSON.stringify(res.structuredContent));
        } catch {
          skipped++;
        }
      }
      return { text: texts.join("\n"), isError: res?.isError === true, skippedParts: skipped };
    },
    close,
  };
}
