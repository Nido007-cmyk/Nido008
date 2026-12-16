/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * config.test.ts — lo que se acepta como servidor MCP (pieza 7): un
 * nombre corto, un programa en una línea, argumentos acotados y nunca un
 * .cmd ni un .bat (necesitarían la consola de comandos de Windows, que
 * interpreta lo que lleven los argumentos).
 */
import { describe, it, expect } from "vitest";
import { MCP_MAX_ARGS, MCP_MAX_SERVERS, isShellScript, parseArgsText, sanitizeMcpServers, validateMcpServer } from "./config.js";

const ok = { id: "github", command: "node", args: ["server.js"], enabled: true };

describe("validateMcpServer", () => {
  it("acepta un servidor bien formado tal cual", () => {
    expect(validateMcpServer(ok)).toEqual({ ok: true, server: ok });
  });

  it.each([
    ["", "invalid-id"],
    ["GitHub", "invalid-id"],
    ["1abc", "invalid-id"],
    ["con espacio", "invalid-id"],
    ["a".repeat(25), "invalid-id"],
  ])("rechaza el nombre «%s»", (id, error) => {
    expect(validateMcpServer({ ...ok, id })).toEqual({ ok: false, error });
  });

  it("rechaza un programa vacío o con saltos de línea", () => {
    expect(validateMcpServer({ ...ok, command: "" })).toEqual({ ok: false, error: "invalid-command" });
    expect(validateMcpServer({ ...ok, command: "node\nrm" })).toEqual({ ok: false, error: "invalid-command" });
  });

  it.each(["npx.cmd", "C:\\tools\\run.BAT", "algo.cmd "])("rechaza %s: NIDO no abre la consola de comandos", (command) => {
    expect(validateMcpServer({ ...ok, command })).toEqual({ ok: false, error: "shell-script" });
  });

  it("rechaza argumentos de más, largos o que no son texto", () => {
    expect(validateMcpServer({ ...ok, args: Array(MCP_MAX_ARGS + 1).fill("a") })).toEqual({ ok: false, error: "invalid-args" });
    expect(validateMcpServer({ ...ok, args: [3] })).toEqual({ ok: false, error: "invalid-args" });
    expect(validateMcpServer({ ...ok, args: ["a\nb"] })).toEqual({ ok: false, error: "invalid-args" });
  });

  it("lo que no es un objeto no pasa", () => {
    expect(validateMcpServer(null).ok).toBe(false);
    expect(validateMcpServer("node").ok).toBe(false);
  });
});

describe("isShellScript", () => {
  it("solo marca .cmd y .bat", () => {
    expect(isShellScript("node")).toBe(false);
    expect(isShellScript("C:\\Program Files\\nodejs\\node.exe")).toBe(false);
    expect(isShellScript("run.cmd")).toBe(true);
    expect(isShellScript("RUN.Bat")).toBe(true);
  });
});

describe("sanitizeMcpServers", () => {
  it("de lo guardado se queda con lo válido, sin repetidos y con tope", () => {
    const many = Array.from({ length: MCP_MAX_SERVERS + 3 }, (_, i) => ({ ...ok, id: `s${i}` }));
    expect(sanitizeMcpServers(many)).toHaveLength(MCP_MAX_SERVERS);
    expect(sanitizeMcpServers([ok, { ...ok, command: "otro" }, { id: "MAL" }, "x"])).toEqual([ok]);
    expect(sanitizeMcpServers(undefined)).toEqual([]);
    expect(sanitizeMcpServers({})).toEqual([]);
  });
});

describe("parseArgsText", () => {
  it("un argumento por línea, sin vacías, sin interpretar comillas", () => {
    expect(parseArgsText('  -y\n\n"@org/servidor"\r\n--dir /tmp/a b ')).toEqual(["-y", '"@org/servidor"', "--dir /tmp/a b"]);
  });
});
