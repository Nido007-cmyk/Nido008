/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * mcp.test.ts — el gestor de los servidores MCP en la carcasa (pieza 7).
 * Ninguno de serie; viven con la bóveda abierta y mueren al bloquearla o
 * al salir; con la bóveda bloqueada no se cambia nada; un arranque viejo
 * que termina tarde no pisa al nuevo; y las herramientas que llegan al
 * turno son solo las de los servidores listos, cada una con su pregunta.
 */
import { describe, it, expect, vi } from "vitest";
import { createMcpManager, NIDO_MCP_CHANNELS, NIDO_MCP_QUIET_CHANNELS, type McpStateDto } from "./mcp.ts";
import { McpError, type McpClient, type McpLaunch } from "../../src/mcp/client.js";
import type { McpServerConfig } from "../../src/mcp/config.js";

type Handler = (e: unknown, args: never) => unknown;

function fakeClient(tools: { name: string; inputSchema?: unknown }[], name = "falso") {
  const client = {
    serverName: name,
    closed: false,
    listTools: vi.fn(async () => ({
      tools: tools.map((t) => ({ name: t.name, description: `herramienta ${t.name}`, inputSchema: t.inputSchema ?? {} })),
      truncated: false,
    })),
    callTool: vi.fn(async (tool: string) => ({ text: `hecho ${tool}`, isError: false, skippedParts: 0 })),
    close: vi.fn(() => {
      client.closed = true;
    }),
  };
  return client;
}

function harness(initial: McpServerConfig[] = [], connectImpl?: (launch: McpLaunch, onExit: () => void) => Promise<McpClient>) {
  const handlers = new Map<string, Handler>();
  let stored = [...initial];
  let unlocked = true;
  const clients: ReturnType<typeof fakeClient>[] = [];
  const launches: McpLaunch[] = [];
  const exits: (() => void)[] = [];
  const connect =
    connectImpl ??
    (async (launch: McpLaunch, onExit: () => void) => {
      launches.push(launch);
      exits.push(onExit);
      const c = fakeClient([{ name: "busca" }, { name: "lista", inputSchema: { properties: { x: { type: "array" } }, required: ["x"] } }]);
      clients.push(c);
      return c as unknown as McpClient;
    });
  const writeServers = vi.fn(async (next: readonly McpServerConfig[]) => {
    stored = [...next];
  });
  const mgr = createMcpManager({
    handle: (ch, fn) => handlers.set(ch, fn),
    unlocked: () => unlocked,
    readServers: async () => [...stored],
    writeServers,
    clientVersion: "0.1.7",
    connect,
  });
  mgr.install();
  const call = async (ch: string, args?: unknown) => (await handlers.get(ch)!(null, args as never)) as McpStateDto | { ok: false; reason: string };
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return {
    mgr,
    handlers,
    call,
    settle,
    clients,
    launches,
    exits,
    writeServers,
    stored: () => stored,
    lock: () => (unlocked = false),
  };
}

const gh: McpServerConfig = { id: "github", command: "node", args: ["gh.js"], enabled: true };

describe("los canales", () => {
  it("instala los cinco canales, y solo leer el estado es silencioso", () => {
    const h = harness();
    expect([...h.handlers.keys()].sort()).toEqual([...NIDO_MCP_CHANNELS].sort());
    expect(NIDO_MCP_QUIET_CHANNELS).toEqual(["nido:mcp-state"]);
  });
});

describe("la vida de los servidores", () => {
  it("ninguno de serie: sin lista guardada, nada arranca", async () => {
    const h = harness();
    await h.mgr.onUnlocked();
    expect(h.launches).toHaveLength(0);
    const st = (await h.call("nido:mcp-state")) as McpStateDto;
    expect(st.servers).toEqual([]);
  });

  it("al desbloquear arranca los encendidos, y no los apagados", async () => {
    const h = harness([gh, { id: "notas", command: "node", args: [], enabled: false }]);
    await h.mgr.onUnlocked();
    await h.settle();
    expect(h.launches).toEqual([{ command: "node", args: ["gh.js"] }]);
    const st = (await h.call("nido:mcp-state")) as McpStateDto;
    expect(st.servers.map((s) => [s.id, s.status])).toEqual([
      ["github", "ready"],
      ["notas", "off"],
    ]);
    expect(st.servers[0].tools.map((t) => t.name)).toEqual(["busca"]);
    expect(st.servers[0].skipped).toEqual([{ name: "lista", reason: "unsupported-params" }]);
    expect(st.servers[0].toolsTruncated).toBe(false);
  });

  it("una lista cortada en el servidor se ve en el estado, no se presenta como entera (C-3)", async () => {
    const h = harness([gh], async () => {
      const c = fakeClient([{ name: "busca" }]);
      c.listTools = vi.fn(async () => ({
        tools: [{ name: "busca", description: "herramienta busca", inputSchema: {} }],
        truncated: true,
      }));
      return c as unknown as McpClient;
    });
    await h.mgr.onUnlocked();
    await h.settle();
    const st = (await h.call("nido:mcp-state")) as McpStateDto;
    expect(st.servers[0].status).toBe("ready");
    expect(st.servers[0].toolsTruncated).toBe(true);
  });

  it("al bloquear cierra todos los programas, y con la bóveda bloqueada no se cambia nada", async () => {
    const h = harness([gh]);
    await h.mgr.onUnlocked();
    await h.settle();
    h.lock();
    await h.mgr.onLocked();
    expect(h.clients[0].close).toHaveBeenCalled();
    for (const ch of ["nido:mcp-save", "nido:mcp-remove", "nido:mcp-set-enabled", "nido:mcp-reconnect"]) {
      expect(await h.call(ch, { ...gh })).toEqual({ ok: false, reason: "locked" });
    }
    expect(h.writeServers).not.toHaveBeenCalled();
  });

  it("al salir de NIDO se cierran al momento", async () => {
    const h = harness([gh]);
    await h.mgr.onUnlocked();
    await h.settle();
    h.mgr.shutdown();
    expect(h.clients[0].close).toHaveBeenCalled();
  });

  it("un programa que se cierra solo queda en error con su razón", async () => {
    const h = harness([gh]);
    await h.mgr.onUnlocked();
    await h.settle();
    h.exits[0]();
    const st = (await h.call("nido:mcp-state")) as McpStateDto;
    expect(st.servers[0]).toMatchObject({ status: "error", error: "exited", tools: [] });
  });

  it("un programa que no arranca dice por qué", async () => {
    const h = harness([gh], async () => {
      throw new McpError("spawn-failed", "ENOENT");
    });
    await h.mgr.onUnlocked();
    await h.settle();
    const st = (await h.call("nido:mcp-state")) as McpStateDto;
    expect(st.servers[0]).toMatchObject({ status: "error", error: "spawn-failed" });
  });

  it("un arranque viejo que termina tarde no pisa al nuevo y su programa se cierra", async () => {
    let release!: (c: McpClient) => void;
    const slow = fakeClient([{ name: "vieja" }]);
    const fresh = fakeClient([{ name: "nueva" }]);
    let n = 0;
    const h = harness([gh], async () => {
      n++;
      if (n === 1) return new Promise<McpClient>((r) => (release = r));
      return fresh as unknown as McpClient;
    });
    await h.mgr.onUnlocked();
    await h.call("nido:mcp-reconnect", { id: "github" });
    await h.settle();
    release(slow as unknown as McpClient);
    await h.settle();
    expect(slow.close).toHaveBeenCalled();
    const st = (await h.call("nido:mcp-state")) as McpStateDto;
    expect(st.servers[0].tools.map((t) => t.name)).toEqual(["nueva"]);
  });
});

describe("los cambios desde Ajustes", () => {
  it("añadir guarda y arranca; un .cmd se rechaza sin guardar nada", async () => {
    const h = harness();
    await h.mgr.onUnlocked();
    const r = (await h.call("nido:mcp-save", gh)) as McpStateDto;
    expect(r.ok).toBe(true);
    expect(h.stored()).toEqual([gh]);
    await h.settle();
    expect(h.launches).toHaveLength(1);
    expect(await h.call("nido:mcp-save", { ...gh, id: "otro", command: "npx.cmd" })).toEqual({ ok: false, reason: "shell-script" });
    expect(h.stored()).toEqual([gh]);
  });

  it("no pasa del máximo de diez", async () => {
    const ten = Array.from({ length: 10 }, (_, i) => ({ ...gh, id: `s${i}`, enabled: false }));
    const h = harness(ten);
    await h.mgr.onUnlocked();
    expect(await h.call("nido:mcp-save", { ...gh, id: "once" })).toEqual({ ok: false, reason: "too-many" });
  });

  it("apagar cierra el programa; quitar lo cierra y lo borra de la lista", async () => {
    const h = harness([gh]);
    await h.mgr.onUnlocked();
    await h.settle();
    await h.call("nido:mcp-set-enabled", { id: "github", enabled: false });
    expect(h.clients[0].close).toHaveBeenCalled();
    expect(h.stored()[0].enabled).toBe(false);
    await h.call("nido:mcp-set-enabled", { id: "github", enabled: true });
    await h.settle();
    await h.call("nido:mcp-remove", { id: "github" });
    expect(h.clients[1].close).toHaveBeenCalled();
    expect(h.stored()).toEqual([]);
    expect(await h.call("nido:mcp-remove", { id: "github" })).toEqual({ ok: false, reason: "not-found" });
  });

  it("si guardar falla, lo dice y nada cambia", async () => {
    const h = harness();
    await h.mgr.onUnlocked();
    h.writeServers.mockRejectedValueOnce(new Error("disco"));
    expect(await h.call("nido:mcp-save", gh)).toEqual({ ok: false, reason: "save-failed" });
    await h.settle();
    expect(h.launches).toHaveLength(0);
  });
});

describe("las herramientas del turno", () => {
  it("sin servidores listos no hay nada que sumar al turno", () => {
    const h = harness();
    expect(h.mgr.turnTools(async () => true, (k) => k)).toBeUndefined();
  });

  it("solo las de los listos, y cada llamada pregunta antes de llegar al programa", async () => {
    const h = harness([gh]);
    await h.mgr.onUnlocked();
    await h.settle();
    const confirm = vi.fn(async () => false);
    const tools = h.mgr.turnTools(confirm, (k) => k)!;
    expect(tools.definitions.map((d) => d.name)).toEqual(["mcp__github__busca"]);
    expect(tools.servers).toEqual([{ id: "github", toolNames: ["busca"] }]);
    await tools.handlers.mcp__github__busca({});
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(h.clients[0].callTool).not.toHaveBeenCalled();
    confirm.mockResolvedValueOnce(true);
    expect(await tools.handlers.mcp__github__busca({})).toBe("hecho busca");
    expect(h.clients[0].callTool).toHaveBeenCalledWith("busca", {}, undefined);
  });

  it("la señal del turno llega hasta el programa: parar el turno le avisa (C-1)", async () => {
    const h = harness([gh]);
    await h.mgr.onUnlocked();
    await h.settle();
    const ctrl = new AbortController();
    const tools = h.mgr.turnTools(async () => true, (k) => k, ctrl.signal)!;
    expect(await tools.handlers.mcp__github__busca({})).toBe("hecho busca");
    expect(h.clients[0].callTool).toHaveBeenCalledWith("busca", {}, ctrl.signal);
  });

  it("un programa caído deja de aportar herramientas", async () => {
    const h = harness([gh]);
    await h.mgr.onUnlocked();
    await h.settle();
    h.exits[0]();
    expect(h.mgr.turnTools(async () => true, (k) => k)).toBeUndefined();
  });
});
