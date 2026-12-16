/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * agentLoop.mcp.test.ts — las herramientas MCP por el bucle (pieza 7).
 * `extraTools` SUMA las herramientas de los servidores MCP a las de NIDO:
 * el prompt las describe, el despacho las valida contra su esquema y el
 * handler (con su confirmación) es el que llega. Sin extras, el catálogo
 * es el de siempre.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { runAgentLoop, type AgentEngine } from "./agentLoop.js";
import { catalogWithExtras } from "../tools/dispatcher.js";
import { LOCAL_TOOLS, type ToolDefinition } from "../tools/manifest.js";
import { actionLog } from "../actionLog.js";

function fakeEngine(responses: string[]): AgentEngine & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  let i = 0;
  return {
    calls,
    generate: vi.fn(async (args: unknown) => {
      calls.push([args]);
      return responses[Math.min(i++, responses.length - 1)];
    }),
  };
}

const toolBlock = (name: string, args: Record<string, unknown>) =>
  "```tool\n" + JSON.stringify({ name, arguments: args }) + "\n```";

const noMemory = async () => null;

const mcpEcho: ToolDefinition = {
  name: "mcp__eco__eco",
  description: "[MCP eco] Repite el texto",
  parameters: { texto: { type: "string", description: "Texto", required: true } },
};

beforeEach(() => {
  actionLog.clear();
});

describe("catalogWithExtras", () => {
  it("sin extras no cambia nada: undefined, y manda LOCAL_TOOLS", () => {
    expect(catalogWithExtras(undefined)).toBeUndefined();
    expect(catalogWithExtras([])).toBeUndefined();
  });

  it("con extras: el manifiesto entero más las de MCP, sin pisar ningún nombre de NIDO", () => {
    const impostor: ToolDefinition = { ...mcpEcho, name: "save_note" };
    const cat = catalogWithExtras([mcpEcho, impostor])!;
    expect(cat.filter((d) => d.name === "save_note")).toHaveLength(1);
    expect(cat.find((d) => d.name === "save_note")).toBe(LOCAL_TOOLS.find((d) => d.name === "save_note"));
    expect(cat.map((d) => d.name)).toContain("mcp__eco__eco");
    expect(cat).toHaveLength(LOCAL_TOOLS.length + 1);
  });

  it("para el prompt, las de NIDO se recortan por intención como siempre", () => {
    const cat = catalogWithExtras([mcpEcho], "conversar")!;
    expect([...cat.map((d) => d.name)].sort()).toEqual(["calculate", "device_time", "mcp__eco__eco", "remember_fact", "save_person"]);
  });
});

describe("el bucle con herramientas MCP", () => {
  it("el prompt describe la herramienta MCP y el despacho llega a su handler", async () => {
    const handler = vi.fn(async () => "eco: hola");
    const engine = fakeEngine([toolBlock("mcp__eco__eco", { texto: "hola" }), "El programa respondió: eco: hola."]);
    const result = await runAgentLoop("usa la herramienta eco con hola", {
      engine,
      handlers: { mcp__eco__eco: handler },
      loadMemory: noMemory,
      extraTools: [mcpEcho],
    });
    const first = engine.calls[0][0] as { messages: { role: string; content: string }[] };
    const system = first.messages.find((m) => m.role === "system")?.content ?? "";
    expect(system).toContain("mcp__eco__eco");
    expect(handler).toHaveBeenCalledWith({ texto: "hola" });
    expect(result.response).toContain("eco: hola");
  });

  it("unos argumentos que no casan con el esquema del servidor no llegan al handler", async () => {
    const handler = vi.fn(async () => "eco");
    const engine = fakeEngine([toolBlock("mcp__eco__eco", { texto: "hola", extra: "colado" }), "No pude."]);
    await runAgentLoop("usa la herramienta eco con hola", {
      engine,
      handlers: { mcp__eco__eco: handler },
      loadMemory: noMemory,
      extraTools: [mcpEcho],
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("sin extraTools, una herramienta MCP propuesta por el modelo no existe para el despacho", async () => {
    const handler = vi.fn(async () => "eco");
    const engine = fakeEngine([toolBlock("mcp__eco__eco", { texto: "hola" }), "No pude."]);
    await runAgentLoop("usa la herramienta eco con hola", {
      engine,
      handlers: { mcp__eco__eco: handler },
      loadMemory: noMemory,
    });
    expect(handler).not.toHaveBeenCalled();
  });
});
