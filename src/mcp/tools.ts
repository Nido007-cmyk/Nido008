/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * tools.ts — las herramientas de un servidor MCP, en la forma de NIDO.
 *
 * Cada herramienta se llama `mcp__<servidor>__<herramienta>` y entra en
 * el catálogo del turno junto a las de NIDO. Reglas:
 *
 * - Cada llamada pregunta antes, siempre, con el servidor, la
 *   herramienta y los argumentos exactos (withConfirmation, con la
 *   paridad N2: si los argumentos cambian tras el sí, no se ejecuta).
 *   No hay «permitir siempre»: NIDO no sabe qué hace el programa.
 * - La descripción y el resultado vienen del servidor: son contenido no
 *   confiable. Se acotan, se aplanan a una línea y el bucle los etiqueta
 *   como resultado de herramienta (la puerta de inyección los mira).
 * - Solo entran parámetros de texto, número o sí/no. Una herramienta
 *   que exige otro tipo no se ofrece al modelo y la tarjeta lo dice.
 */

import type { ToolDefinition, ToolParameter } from "../agent/tools/manifest.js";
import type { ToolHandler } from "../agent/tools/dispatcher.js";
import { withConfirmation, type ConfirmRequest, type RequestConfirm } from "../agent/tools/confirm.js";
import type { McpCallResult, McpToolInfo } from "./client.js";

export const MCP_TOOL_PREFIX = "mcp__";
export const MCP_MAX_TOOLS_PER_SERVER = 40;
export const MCP_MAX_DESCRIPTION = 300;
export const MCP_MAX_RESULT_CHARS = 12_000;
const MAX_TOOL_SEGMENT = 48;

export interface McpToolEntry {
  /** Nombre en NIDO: mcp__<servidor>__<herramienta>. */
  nidoName: string;
  /** Nombre original en el servidor (el que se manda en tools/call). */
  serverToolName: string;
  definition: ToolDefinition;
}

export interface McpToolSkipped {
  serverToolName: string;
  reason: "unsupported-params" | "bad-name" | "too-many";
}

function flat(text: string, max: number): string {
  const s = text.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

export function mcpToolName(serverId: string, toolName: string): string | null {
  const seg = toolName
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, MAX_TOOL_SEGMENT);
  if (!seg) return null;
  return `${MCP_TOOL_PREFIX}${serverId.replace(/-/g, "_")}__${seg}`;
}

export function isMcpToolName(name: string): boolean {
  return name.startsWith(MCP_TOOL_PREFIX);
}

/** Convierte el esquema de entrada (JSON Schema) a parámetros de NIDO, o null si no cabe. */
export function paramsFromSchema(schema: unknown): Record<string, ToolParameter> | null {
  if (schema === undefined || schema === null) return {};
  if (typeof schema !== "object") return null;
  const s = schema as { properties?: unknown; required?: unknown };
  const props = s.properties && typeof s.properties === "object" ? (s.properties as Record<string, unknown>) : {};
  const required = new Set(Array.isArray(s.required) ? s.required.filter((x): x is string => typeof x === "string") : []);
  const out: Record<string, ToolParameter> = {};
  for (const [name, raw] of Object.entries(props)) {
    const p = (raw && typeof raw === "object" ? raw : {}) as { type?: unknown; description?: unknown; enum?: unknown };
    const t = Array.isArray(p.type) ? p.type.find((x) => x !== "null") : p.type;
    const type: ToolParameter["type"] | null =
      t === "string" ? "string" : t === "number" || t === "integer" ? "number" : t === "boolean" ? "boolean" : null;
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name)) {
      if (required.has(name)) return null;
      continue;
    }
    if (!type) {
      // Un parámetro opcional de otro tipo se deja fuera; uno obligatorio
      // hace la herramienta imposible de llamar bien.
      if (required.has(name)) return null;
      continue;
    }
    const param: ToolParameter = {
      type,
      description: flat(typeof p.description === "string" ? p.description : "", 120),
      ...(required.has(name) ? { required: true } : {}),
    };
    if (type === "string" && Array.isArray(p.enum) && p.enum.every((e) => typeof e === "string") && p.enum.length > 0) {
      param.enum = (p.enum as string[]).slice(0, 50);
    }
    out[name] = param;
  }
  for (const r of required) if (!(r in out)) return null;
  return out;
}

export function buildMcpToolEntries(
  serverId: string,
  tools: readonly McpToolInfo[],
): { entries: McpToolEntry[]; skipped: McpToolSkipped[] } {
  const entries: McpToolEntry[] = [];
  const skipped: McpToolSkipped[] = [];
  const seen = new Set<string>();
  for (const t of tools) {
    const nidoName = mcpToolName(serverId, t.name);
    if (!nidoName || seen.has(nidoName)) {
      skipped.push({ serverToolName: t.name, reason: "bad-name" });
      continue;
    }
    const params = paramsFromSchema(t.inputSchema);
    if (!params) {
      skipped.push({ serverToolName: t.name, reason: "unsupported-params" });
      continue;
    }
    if (entries.length >= MCP_MAX_TOOLS_PER_SERVER) {
      skipped.push({ serverToolName: t.name, reason: "too-many" });
      continue;
    }
    seen.add(nidoName);
    const desc = flat(t.description, MCP_MAX_DESCRIPTION);
    entries.push({
      nidoName,
      serverToolName: t.name,
      definition: {
        name: nidoName,
        // La descripción la escribió el servidor: se marca como suya.
        description: `[MCP ${serverId}] ${desc || t.name}`,
        parameters: params,
      },
    });
  }
  return { entries, skipped };
}

/** Textos de la tarjeta (sección pcMcpConfirm). */
export type McpT = (key: string, vars?: Record<string, string>) => string;

/**
 * Lo más largo que la tarjeta enseña entero. Una llamada con más datos no
 * se pregunta ni se hace: la tarjeta promete los datos exactos que se
 * enviarían, y un resumen recortado no lo es (auditoría en solo lectura,
 * 2026-12-16: antes cada valor se recortaba a 160 caracteres, el total a
 * 600, y los saltos de línea se aplanaban).
 */
export const MCP_MAX_CONFIRM_ARGS_CHARS = 8_000;

/**
 * Los datos exactos de la llamada, como JSON legible. JSON ya escapa los
 * caracteres de control (un salto de línea dentro de un valor no puede
 * fingir otra línea de la tarjeta); además se escapan los de formato y
 * dirección (U+200B–U+200F, U+202A–U+202E, U+2060–U+2069, U+FEFF), que
 * podrían dar la vuelta a lo que se lee.
 */
export function exactArgsText(args: Record<string, unknown>): string {
  if (Object.keys(args).length === 0) return "";
  return JSON.stringify(args, null, 2).replace(
    /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

export function describeMcpCall(serverId: string, serverToolName: string, args: Record<string, unknown>, t: McpT): ConfirmRequest {
  const summary = exactArgsText(args);
  const tool = flat(serverToolName, 80);
  const message = summary
    ? t("callMessage", { server: serverId, tool, args: summary })
    : t("callMessageNoArgs", { server: serverId, tool });
  return {
    tool: mcpToolName(serverId, serverToolName) ?? `${MCP_TOOL_PREFIX}${serverId}`,
    title: t("callTitle", { server: serverId }),
    message,
    scope: t("callScope", { server: serverId, tool }),
  };
}

export function formatMcpResult(result: McpCallResult, t: McpT): string {
  let text = result.text;
  if (text.length > MCP_MAX_RESULT_CHARS) text = `${text.slice(0, MCP_MAX_RESULT_CHARS)}\n${t("resultCut")}`;
  if (!text.trim()) text = t("resultEmpty");
  if (result.skippedParts > 0) text += `\n${t("resultSkipped", { count: String(result.skippedParts) })}`;
  return result.isError ? `${t("resultError")}\n${text}` : text;
}

/** Lo que el turno necesita de una conexión viva. */
export interface McpCaller {
  callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<McpCallResult>;
}

/**
 * Handlers de las herramientas de un servidor, cada uno detrás de su
 * confirmación. Sin canal de confirmación, withConfirmation bloquea.
 * La señal del turno, si viene, viaja hasta la llamada: parar el
 * turno le dice al programa que se canceló (notifications/cancelled)
 * en vez de dejarlo terminar la acción por su cuenta (hallazgo C-1
 * de la caza de errores del 2026-12-16). La espera de la
 * confirmación no se interrumpe: la señal solo entra en la llamada,
 * que es lo que corre después del sí.
 */
export function buildMcpHandlers(
  serverId: string,
  entries: readonly McpToolEntry[],
  caller: McpCaller,
  requestConfirm: RequestConfirm | undefined,
  t: McpT,
  signal?: AbortSignal,
): Record<string, ToolHandler> {
  const out: Record<string, ToolHandler> = {};
  for (const e of entries) {
    const confirmed = withConfirmation(
      e.nidoName,
      async (args) => {
        try {
          return formatMcpResult(await caller.callTool(e.serverToolName, args, signal), t);
        } catch {
          return t("callFailed", { server: serverId, tool: flat(e.serverToolName, 80) });
        }
      },
      requestConfirm,
      (args) => describeMcpCall(serverId, e.serverToolName, args, t),
    );
    // Datos demasiado largos para enseñarlos enteros: ni se pregunta ni se envía.
    out[e.nidoName] = async (args) =>
      exactArgsText(args).length > MCP_MAX_CONFIRM_ARGS_CHARS
        ? t("callTooLarge", { server: serverId, tool: flat(e.serverToolName, 80), max: String(MCP_MAX_CONFIRM_ARGS_CHARS) })
        : confirmed(args);
  }
  return out;
}

function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * ¿La pregunta nombra un servidor MCP activo o una de sus herramientas?
 * Entonces el turno va al bucle de herramientas aunque el clasificador
 * la viera como conversación: sin eso, «busca en github…» nunca vería
 * las herramientas que la persona añadió.
 */
export function queryMentionsMcp(query: string, servers: readonly { id: string; toolNames: readonly string[] }[]): boolean {
  if (servers.length === 0) return false;
  const words = new Set(fold(query).split(/[^a-z0-9]+/).filter(Boolean));
  if (words.has("mcp")) return true;
  for (const s of servers) {
    for (const part of s.id.split("-")) if (part.length >= 3 && words.has(part)) return true;
    for (const name of s.toolNames) {
      const n = fold(name);
      if (n.length >= 4 && words.has(n)) return true;
      const pieces = n.split(/[^a-z0-9]+/).filter((p) => p.length >= 4);
      if (pieces.length >= 2 && pieces.every((p) => words.has(p))) return true;
    }
  }
  return false;
}
