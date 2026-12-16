/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * config.ts — los servidores MCP que la persona añade en Ajustes.
 *
 * Ninguno viene de serie. Cada uno es un programa de este ordenador con
 * sus argumentos, que NIDO arranca sin consola de comandos. Se guardan
 * con los ajustes, sellados con la bóveda.
 */

export interface McpServerConfig {
  /** Nombre corto, en minúsculas: forma parte del nombre de sus herramientas. */
  id: string;
  /** El programa a arrancar (ruta o nombre que el sistema encuentra). */
  command: string;
  /** Sus argumentos, uno por elemento, tal cual. */
  args: string[];
  enabled: boolean;
}

export const MCP_MAX_SERVERS = 10;
export const MCP_MAX_ARGS = 32;
const MAX_COMMAND = 1024;
const MAX_ARG = 2048;
const ID_RE = /^[a-z][a-z0-9-]{0,23}$/;

export type McpConfigError =
  | "invalid-id"
  | "invalid-command"
  | "shell-script"
  | "invalid-args"
  | "too-many";

/**
 * Un .cmd o .bat de Windows solo corre dentro de la consola de comandos,
 * y NIDO no la usa (las comillas y los símbolos de la consola convertirían
 * los argumentos en órdenes). Se rechaza con su razón, para que la persona
 * apunte al programa real (por ejemplo, node.exe con la ruta del script).
 */
export function isShellScript(command: string): boolean {
  return /\.(cmd|bat)$/i.test(command.trim());
}

export function validateMcpServer(raw: unknown): { ok: true; server: McpServerConfig } | { ok: false; error: McpConfigError } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "invalid-id" };
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === "string" ? r.id.trim() : "";
  if (!ID_RE.test(id)) return { ok: false, error: "invalid-id" };
  const command = typeof r.command === "string" ? r.command.trim() : "";
  if (!command || command.length > MAX_COMMAND || /[\r\n\0]/.test(command)) return { ok: false, error: "invalid-command" };
  if (isShellScript(command)) return { ok: false, error: "shell-script" };
  const argsRaw = r.args ?? [];
  if (!Array.isArray(argsRaw) || argsRaw.length > MCP_MAX_ARGS) return { ok: false, error: "invalid-args" };
  const args: string[] = [];
  for (const a of argsRaw) {
    if (typeof a !== "string" || a.length > MAX_ARG || /[\r\n\0]/.test(a)) return { ok: false, error: "invalid-args" };
    args.push(a);
  }
  return { ok: true, server: { id, command, args, enabled: r.enabled === true } };
}

/** Limpia una lista leída de los ajustes: lo inválido o repetido se descarta. */
export function sanitizeMcpServers(raw: unknown): McpServerConfig[] {
  if (!Array.isArray(raw)) return [];
  const out: McpServerConfig[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= MCP_MAX_SERVERS) break;
    const v = validateMcpServer(item);
    if (!v.ok || seen.has(v.server.id)) continue;
    seen.add(v.server.id);
    out.push(v.server);
  }
  return out;
}

/** Los argumentos tal como la persona los escribe: uno por línea. */
export function parseArgsText(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}
