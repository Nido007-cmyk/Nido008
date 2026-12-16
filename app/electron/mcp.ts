/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * mcp.ts — los servidores MCP de la persona, vivos solo con la bóveda
 * abierta (pieza 7).
 *
 * Ninguno viene de serie. La persona añade el programa en Ajustes; al
 * desbloquear, NIDO arranca los que estén encendidos y pide su lista de
 * herramientas. Al bloquear, los cierra todos. Las herramientas solo
 * entran en los turnos del chat y cada llamada pregunta antes (tools.ts).
 * NIDO no abre red para esto: habla con el programa por su entrada y
 * salida estándar. Lo que el programa haga por su cuenta (incluida la
 * red) es cosa suya, y Ajustes lo dice.
 */

import { connectMcp, McpError, type McpClient, type McpLaunch } from "../../src/mcp/client.js";
import { validateMcpServer, MCP_MAX_SERVERS, type McpConfigError, type McpServerConfig } from "../../src/mcp/config.js";
import {
  buildMcpHandlers,
  buildMcpToolEntries,
  type McpT,
  type McpToolEntry,
  type McpToolSkipped,
} from "../../src/mcp/tools.js";
import type { RequestConfirm } from "../../src/agent/tools/confirm.js";
import type { TurnDeps } from "../../src/turn/turnPipeline.js";

export const NIDO_MCP_CHANNELS = [
  "nido:mcp-state",
  "nido:mcp-save",
  "nido:mcp-remove",
  "nido:mcp-set-enabled",
  "nido:mcp-reconnect",
] as const;

/** Leer el estado no rearma el bloqueo por inactividad. */
export const NIDO_MCP_QUIET_CHANNELS = ["nido:mcp-state"] as const;

export type McpServerStatus = "off" | "starting" | "ready" | "error";

export interface McpServerStateDto {
  id: string;
  command: string;
  args: string[];
  enabled: boolean;
  status: McpServerStatus;
  error: McpError["code"] | null;
  serverName: string | null;
  tools: { name: string; description: string }[];
  skipped: { name: string; reason: McpToolSkipped["reason"] }[];
  /** La lista llegó cortada del servidor (tope de páginas): hay herramientas que no se ven. */
  toolsTruncated: boolean;
}

export interface McpStateDto {
  ok: true;
  unlocked: boolean;
  servers: McpServerStateDto[];
}

export type McpFailure = { ok: false; reason: "locked" | "not-found" | "too-many" | "read-failed" | "save-failed" | McpConfigError };

export interface McpManagerDeps {
  handle(channel: string, fn: (e: unknown, args: never) => unknown): void;
  unlocked(): boolean;
  readServers(): Promise<McpServerConfig[]>;
  writeServers(servers: readonly McpServerConfig[]): Promise<void>;
  clientVersion: string;
  /** Para pruebas. */
  connect?: (launch: McpLaunch, onExit: () => void) => Promise<McpClient>;
}

interface Live {
  config: McpServerConfig;
  status: McpServerStatus;
  error: McpError["code"] | null;
  client: McpClient | null;
  serverName: string | null;
  entries: McpToolEntry[];
  skipped: McpToolSkipped[];
  toolsTruncated: boolean;
  /** Cada arranque tiene su número: un arranque viejo que termina tarde no pisa al nuevo. */
  generation: number;
}

export function createMcpManager(deps: McpManagerDeps) {
  const connect =
    deps.connect ??
    ((launch: McpLaunch, onExit: () => void) => connectMcp(launch, { clientVersion: deps.clientVersion, onExit }));
  let servers: McpServerConfig[] | null = null;
  const live = new Map<string, Live>();
  let generation = 0;
  let queue: Promise<unknown> = Promise.resolve();

  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined); // silencio-justificado: el error ya le llega a quien llamó por `run`; la cola solo sigue
    return run;
  }

  function stop(id: string): void {
    const l = live.get(id);
    if (!l) return;
    live.delete(id);
    l.generation = -1;
    l.client?.close();
  }

  function stopAll(): void {
    for (const id of [...live.keys()]) stop(id);
  }

  /** Arranca en segundo plano; el estado se ve en la tarjeta. */
  function start(config: McpServerConfig): Promise<void> {
    stop(config.id);
    const gen = ++generation;
    const l: Live = {
      config,
      status: "starting",
      error: null,
      client: null,
      serverName: null,
      entries: [],
      skipped: [],
      toolsTruncated: false,
      generation: gen,
    };
    live.set(config.id, l);
    const current = () => live.get(config.id) === l && l.generation === gen;
    return (async () => {
      try {
        const client = await connect({ command: config.command, args: config.args }, () => {
          if (!current()) return;
          l.status = "error";
          l.error = l.error ?? "exited";
          l.client = null;
          l.entries = [];
          l.toolsTruncated = false;
        });
        if (!current()) {
          client.close();
          return;
        }
        l.client = client;
        l.serverName = client.serverName;
        const listed = await client.listTools();
        if (!current()) return;
        // El corte de páginas viaja al estado: el servidor se marca
        // listo, pero no como si su lista fuera la entera (C-3).
        l.toolsTruncated = listed.truncated;
        const built = buildMcpToolEntries(config.id, listed.tools);
        l.entries = built.entries;
        l.skipped = built.skipped;
        l.status = "ready";
      } catch (e) {
        if (!current()) return;
        l.status = "error";
        l.error = e instanceof McpError ? e.code : "spawn-failed";
        l.client?.close();
        l.client = null;
        l.entries = [];
      }
    })();
  }

  function stateDto(): McpStateDto {
    return {
      ok: true,
      unlocked: deps.unlocked(),
      servers: (servers ?? []).map((c) => {
        const l = live.get(c.id);
        return {
          id: c.id,
          command: c.command,
          args: [...c.args],
          enabled: c.enabled,
          status: l?.status ?? "off",
          error: l?.error ?? null,
          serverName: l?.serverName ?? null,
          tools: (l?.entries ?? []).map((e) => ({ name: e.serverToolName, description: e.definition.description })),
          skipped: (l?.skipped ?? []).map((s) => ({ name: s.serverToolName, reason: s.reason })),
          toolsTruncated: l?.toolsTruncated ?? false,
        };
      }),
    };
  }

  async function load(): Promise<void> {
    servers = await deps.readServers();
  }

  async function persist(next: McpServerConfig[]): Promise<boolean> {
    try {
      await deps.writeServers(next);
      servers = next;
      return true;
    } catch {
      return false;
    }
  }

  return {
    install(): void {
      deps.handle("nido:mcp-state", () =>
        serial(async (): Promise<McpStateDto | McpFailure> => {
          if (deps.unlocked() && servers === null) {
            try {
              await load();
            } catch {
              return { ok: false, reason: "read-failed" };
            }
          }
          return stateDto();
        }),
      );
      deps.handle("nido:mcp-save", (_e, args: never) =>
        serial(async (): Promise<McpStateDto | McpFailure> => {
          if (!deps.unlocked()) return { ok: false, reason: "locked" };
          if (servers === null) await load();
          const v = validateMcpServer(args);
          if (!v.ok) return { ok: false, reason: v.error };
          const list = servers ?? [];
          const at = list.findIndex((s) => s.id === v.server.id);
          if (at === -1 && list.length >= MCP_MAX_SERVERS) return { ok: false, reason: "too-many" };
          const next = at === -1 ? [...list, v.server] : list.map((s, i) => (i === at ? v.server : s));
          if (!(await persist(next))) return { ok: false, reason: "save-failed" };
          stop(v.server.id);
          if (v.server.enabled) void start(v.server);
          return stateDto();
        }),
      );
      deps.handle("nido:mcp-remove", (_e, args: never) =>
        serial(async (): Promise<McpStateDto | McpFailure> => {
          if (!deps.unlocked()) return { ok: false, reason: "locked" };
          if (servers === null) await load();
          const id = (args as { id?: unknown } | undefined)?.id;
          const list = servers ?? [];
          if (typeof id !== "string" || !list.some((s) => s.id === id)) return { ok: false, reason: "not-found" };
          stop(id);
          if (!(await persist(list.filter((s) => s.id !== id)))) return { ok: false, reason: "save-failed" };
          return stateDto();
        }),
      );
      deps.handle("nido:mcp-set-enabled", (_e, args: never) =>
        serial(async (): Promise<McpStateDto | McpFailure> => {
          if (!deps.unlocked()) return { ok: false, reason: "locked" };
          if (servers === null) await load();
          const a = (args ?? {}) as { id?: unknown; enabled?: unknown };
          const list = servers ?? [];
          const cur = list.find((s) => s.id === a.id);
          if (!cur) return { ok: false, reason: "not-found" };
          const updated = { ...cur, enabled: a.enabled === true };
          if (!(await persist(list.map((s) => (s.id === cur.id ? updated : s))))) return { ok: false, reason: "save-failed" };
          stop(cur.id);
          if (updated.enabled) void start(updated);
          return stateDto();
        }),
      );
      deps.handle("nido:mcp-reconnect", (_e, args: never) =>
        serial(async (): Promise<McpStateDto | McpFailure> => {
          if (!deps.unlocked()) return { ok: false, reason: "locked" };
          if (servers === null) await load();
          const id = (args as { id?: unknown } | undefined)?.id;
          const cur = (servers ?? []).find((s) => s.id === id);
          if (!cur) return { ok: false, reason: "not-found" };
          if (cur.enabled) void start(cur);
          return stateDto();
        }),
      );
    },

    /** Al desbloquear: lee la lista y arranca los encendidos. */
    onUnlocked(): Promise<void> {
      return serial(async () => {
        await load();
        for (const c of servers ?? []) if (c.enabled) void start(c);
      });
    },

    /** Al bloquear: cierra todos los programas y olvida la lista. */
    onLocked(): Promise<void> {
      stopAll();
      return serial(async () => {
        stopAll();
        servers = null;
      });
    },

    /** Al salir de la app: cierra todos los programas al momento. */
    shutdown(): void {
      stopAll();
      servers = null;
    },

    /**
     * Las herramientas de los servidores listos para un turno del chat,
     * cada una detrás de su confirmación. Sin ninguno listo, undefined
     * y el turno es el de siempre. La señal del turno, si viene, llega
     * hasta cada llamada al programa (C-1).
     */
    turnTools(requestConfirm: RequestConfirm, t: McpT, signal?: AbortSignal): TurnDeps["mcpTools"] {
      const ready = [...live.values()].filter((l) => l.status === "ready" && l.client && !l.client.closed && l.entries.length > 0);
      if (ready.length === 0) return undefined;
      const definitions = ready.flatMap((l) => l.entries.map((e) => e.definition));
      const handlers = Object.assign(
        {},
        ...ready.map((l) => {
          const client = l.client!;
          return buildMcpHandlers(
            l.config.id,
            l.entries,
            { callTool: (name, args, sig) => client.callTool(name, args, sig) },
            requestConfirm,
            t,
            signal,
          );
        }),
      );
      return {
        definitions,
        handlers,
        servers: ready.map((l) => ({ id: l.config.id, toolNames: l.entries.map((e) => e.serverToolName) })),
      };
    },
  };
}
