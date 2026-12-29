/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * El cableado de las herramientas MCP en la carcasa, leído como texto (la
 * forma de las baterías de cableado de la casa): el gestor vive con la
 * bóveda (arranca al desbloquear, cierra al bloquear y al salir), sus
 * herramientas entran en el turno del chat con la MISMA confirmación que
 * las de NIDO, el plan de investigación mira los mismos servidores, y la
 * tarjeta de Ajustes está en la pestaña de permisos del agente.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { readServicesSource } from "./servicesSource.testkit.js";

const src = readServicesSource();
const research = readFileSync(new URL("./ipcResearch.ts", import.meta.url), "utf8");
const settingsView = readFileSync(new URL("../src/App/SettingsView.tsx", import.meta.url), "utf8");
const preload = readFileSync(new URL("./preload.ts", import.meta.url), "utf8");

describe("MCP · el gestor y la bóveda", () => {
  it("se crea con la lista sellada en los ajustes y la bóveda como llave", () => {
    expect(src).toContain("export const mcp = createMcpManager({");
    expect(src).toContain("unlocked: () => session != null,");
    expect(src).toContain("readServers: () => getMcpServers(),");
    expect(src).toContain("writeServers: (servers) => setMcpServers(servers),");
  });

  it("instala sus canales, arranca al desbloquear, cierra al bloquear y al salir", () => {
    expect(src).toContain("mcp.install();");
    expect(src).toContain('runInBackground("MCP al desbloquear", mcp.onUnlocked());');
    expect(src).toContain('runInBackground("MCP al bloquear", mcp.onLocked());');
    expect(src).toMatch(/app\.on\("before-quit", \(\) => \{[\s\S]*?mcp\.shutdown\(\);[\s\S]*?\}\);/);
  });

  it("leer el estado no rearma el bloqueo por inactividad", () => {
    expect(src).toContain("...NIDO_MCP_QUIET_CHANNELS,");
  });
});

describe("MCP · el turno del chat", () => {
  const start = src.indexOf("async function runOneTurn(");
  const turn = src.slice(start, src.indexOf("\nasync function ", start + 10));

  it("sus herramientas usan la misma confirmación que las de NIDO, en la conversación", () => {
    expect(turn).toContain("const requestConfirm = (req: ConfirmRequest) =>\n    askConfirm(event, {");
    expect(turn).toContain("handlers: buildToolHandlers({ requestConfirm }),");
    expect(turn).toContain("mcpTools: mcp.turnTools(requestConfirm, mcpString, abort.signal),");
    expect(turn).not.toMatch(/turnTools\(\s*async\s*\(\)\s*=>\s*true/);
  });

  it("el plan de investigación mira los mismos servidores, sin poder llamar a ninguno", () => {
    expect(research).toContain("mcpTools: mcp.turnTools(async () => false, mcpString),");
  });

  it("el plan de investigación recibe lo que la persona dijo antes en esa conversación", () => {
    expect(research).toContain("history: conversations.find((c) => c.id === args.conversationId)?.turns");
    const chatView = readFileSync(new URL("../src/App/ChatView.tsx", import.meta.url), "utf8");
    expect(chatView).toContain("researchPlan({ text: clean, conversationId: currentId })");
  });

  it("los textos de la pregunta salen de pcMcpConfirm, en el idioma de la persona", () => {
    expect(src).toMatch(/export function mcpString[\s\S]*?\.pcMcpConfirm/);
  });
});

describe("MCP · la tarjeta y el puente", () => {
  it("la tarjeta vive en la pestaña de permisos del agente, con la bóveda abierta", () => {
    expect(settingsView).toContain('{shownTab === "tone" && boot.vault.unlocked && (\n            <div className="card" data-search-anchor="pcMcp">\n              <McpCard s={s} />');
  });

  it("el puente expone los cinco canales y nada más de MCP", () => {
    const mcpInvokes = [...preload.matchAll(/ipcRenderer\.invoke\("(nido:mcp-[^"]+)"/g)].map((m) => m[1]).sort();
    expect(mcpInvokes).toEqual(["nido:mcp-reconnect", "nido:mcp-remove", "nido:mcp-save", "nido:mcp-set-enabled", "nido:mcp-state"]);
  });
});
