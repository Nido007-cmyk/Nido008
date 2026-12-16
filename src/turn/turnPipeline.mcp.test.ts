/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * turnPipeline.mcp.test.ts — las herramientas MCP por el turno entero
 * (pieza 7). Una pregunta que nombra un servidor MCP activo va al bucle
 * de herramientas aunque el clasificador la viera como charla; la
 * herramienta llega con su handler, y ese handler pregunta antes de
 * tocar el programa. Sin servidores, el turno es el de siempre. El plan
 * de investigación espeja la regla en turnPipeline.plan.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const facade = vi.hoisted(() => ({
  generate: vi.fn(async (args: { messages?: unknown; prompt?: unknown }) => {
    // La fachada real registra el prompt en cada generación; el
    // doble hace lo mismo para que promptSent se cobre de verdad:
    // registra los argumentos REALES de la llamada (antes registraba
    // un texto fijo, y ningún caso podía cobrar lo que el prompt
    // llevaba de verdad — lo cobró el caso del recordatorio de
    // estilo de A-4).
    facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
    return "La capital de Francia es París.";
  }),
  isLoaded: true,
  modelInfo: { filename: "models/qwen3-0.6b-q4km.gguf", nCtx: 4096 } as { filename: string; nCtx: number } | null,
  lastPrompt: null as string | null,
  modelsDir: null as string | null,
  load: vi.fn(async (_filename: string) => undefined),
}));

vi.mock("../inference/LlamaEngine.js", () => ({
  llamaEngine: {
    generate: facade.generate,
    get isLoaded() {
      return facade.isLoaded;
    },
    getModelInfo: () => facade.modelInfo,
    get lastPromptSent() {
      return facade.lastPrompt;
    },
    countTokens: (text: string) => Math.max(1, Math.round(text.length / 4)),
    hasEmbeddedChatTemplate: () => true,
    load: facade.load,
    stop: () => undefined,
  },
  setLlamaModelsDir: () => undefined,
  llamaModelsDir: () => facade.modelsDir,
}));

const retrieval = vi.hoisted(() => ({
  chunks: [] as unknown[],
}));

vi.mock("../rag/retrieve.js", () => ({
  retrieve: vi.fn(async () => retrieval.chunks),
  activeRetrievalProfile: () => null,
}));

import { MODEL_CATALOG } from "../models/manifest.js";
import { productionTurnDeps, runTurn, type TurnDeps } from "./turnPipeline.js";
import { buildMcpHandlers, buildMcpToolEntries } from "../mcp/tools.js";
import type { AgentEngine } from "../agent/loop/agentLoop.js";
import { beginUserTurn, resetConversationState } from "../agent/loop/toolRouter.js";

const entry = MODEL_CATALOG.find((m) => m.id === "qwen3-0.6b-q4km")!;

async function deps(partial: Partial<TurnDeps> = {}): Promise<TurnDeps> {
  return await productionTurnDeps({
    handlers: {},
    packFacts: async () => ({ regions: [], facts: [] }),
    availableModels: [{ model: entry, present: true }],
    fallbackModelId: entry.id,
    ensureEmbeddings: async () => false,
    buildSemanticContext: async () => null,
    semanticDanger: async () => false,
    verifiedImportedPackIds: async () => new Set<string>(),
    ...partial,
  });
}

const baseInput = {
  lang: "es" as const,
  systemPrompt: "Eres NIDO.",
  history: [],
};



const toolBlock = (name: string, args: Record<string, unknown>) =>
  "```tool\n" + JSON.stringify({ name, arguments: args }) + "\n```";

function scriptedEngine(responses: string[]): AgentEngine {
  let i = 0;
  return { generate: vi.fn(async () => responses[Math.min(i++, responses.length - 1)]) };
}

const echoSchema = { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] };

function mcpFor(confirm: () => Promise<boolean>, callTool = vi.fn(async () => ({ text: "eco: hola", isError: false, skippedParts: 0 }))) {
  const { entries } = buildMcpToolEntries("eco", [{ name: "repite", description: "Repite el texto", inputSchema: echoSchema }]);
  const handlers = buildMcpHandlers("eco", entries, { callTool }, confirm, (k) => k);
  return {
    callTool,
    mcpTools: {
      definitions: entries.map((e) => e.definition),
      handlers,
      servers: [{ id: "eco", toolNames: entries.map((e) => e.serverToolName) }],
    },
  };
}

beforeEach(() => {
  facade.generate.mockClear();
  facade.isLoaded = true;
  facade.modelInfo = { filename: "models/qwen3-0.6b-q4km.gguf", nCtx: 4096 };
  retrieval.chunks = [];
  resetConversationState();
  beginUserTurn();
});

describe("las herramientas MCP por el turno", () => {
  it("una charla que nombra el servidor va al bucle, pregunta, y solo con el sí llama al programa", async () => {
    const confirm = vi.fn(async () => true);
    const { callTool, mcpTools } = mcpFor(confirm);
    const r = await runTurn(
      { ...baseInput, query: "pídele a eco que repita hola" },
      await deps({
        engine: scriptedEngine([toolBlock("mcp__eco__repite", { texto: "hola" }), "El programa dijo: eco: hola."]),
        mcpTools,
      }),
    );
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(callTool).toHaveBeenCalledWith("repite", { texto: "hola" }, undefined);
    expect(r.route).toBe("agent-loop");
    expect(r.text).toContain("eco: hola");
  });

  it("con un no, el programa no recibe nada", async () => {
    const { callTool, mcpTools } = mcpFor(async () => false);
    await runTurn(
      { ...baseInput, query: "pídele a eco que repita hola" },
      await deps({
        engine: scriptedEngine([toolBlock("mcp__eco__repite", { texto: "hola" }), "De acuerdo, no lo hago."]),
        mcpTools,
      }),
    );
    expect(callTool).not.toHaveBeenCalled();
  });

  it("sin servidores MCP, la misma charla sigue su camino de siempre y nada se despacha", async () => {
    const engine = scriptedEngine([toolBlock("mcp__eco__repite", { texto: "hola" }), "Hola."]);
    const r = await runTurn({ ...baseInput, query: "pídele a eco que repita hola" }, await deps({ engine }));
    expect(r.route).not.toBe("agent-loop");
  });
});
