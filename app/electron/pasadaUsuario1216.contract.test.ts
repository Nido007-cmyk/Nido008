/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Pasada como usuario del 2026-12-16 sobre la API local y las
 * herramientas MCP: contratos sobre el código de la carcasa y la tarjeta.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..", "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const services = read("app/electron/services.ts");
const mcpCard = read("app/src/App/McpCard.tsx");

function body(src: string, head: string): string {
  const at = src.indexOf(head);
  expect(at, head).toBeGreaterThan(0);
  const next = src.indexOf("\nasync function ", at + head.length);
  return src.slice(at, next > 0 ? next : undefined);
}

describe("la persona delante de NIDO va primero (API local)", () => {
  const oneTurn = body(services, "async function runOneTurn(");
  const apiTurn = body(services, "async function runLocalApiTurn(");

  it("el turno de la ventana para el de la API y espera a que suelte la guarda", () => {
    const pre = oneTurn.indexOf("if (currentAbort && currentAbort === apiTurnAbort) {");
    const guard = oneTurn.indexOf('if (currentAbort) return { ok: false, reason: "turn-in-flight" };');
    expect(pre).toBeGreaterThan(0);
    expect(guard).toBeGreaterThan(pre);
    const block = oneTurn.slice(pre, guard);
    expect(block).toContain("currentAbort.abort();");
    expect(block).toContain("drainPendingConfirms();");
    expect(block).toContain("if (apiTurnSettled) await apiTurnSettled;");
    expect(block).toContain('if (!session) return { ok: false, reason: "locked" };');
  });

  it("la guarda va antes de crear la conversación: un envío rechazado no deja una vacía en la lista", () => {
    const guard = oneTurn.indexOf('if (currentAbort) return { ok: false, reason: "turn-in-flight" };');
    expect(guard).toBeLessThan(oneTurn.indexOf("conversations.unshift(created)"));
    expect(guard).toBeLessThan(oneTurn.indexOf("await getMemorySettings()"));
  });

  it("solo el turno de la API se marca como suyo, y se suelta en su finally", () => {
    expect(apiTurn).toContain("apiTurnAbort = abort;");
    const fin = apiTurn.slice(apiTurn.lastIndexOf("} finally {"));
    expect(fin).toContain("if (apiTurnAbort === abort) apiTurnAbort = null;");
    expect(fin).toContain("settle();");
    expect(fin.indexOf("if (currentAbort === abort) currentAbort = null;")).toBeLessThan(fin.indexOf("settle();"));
    expect(oneTurn).not.toContain("apiTurnAbort = abort");
  });
});

describe("la tarjeta de MCP", () => {
  it("dice cuando la lista de herramientas llegó cortada", () => {
    expect(mcpCard).toContain('{x.toolsTruncated && <p className="muted">{M("toolsTruncated")}</p>}');
    expect(read("app/src/App/appTypes.ts")).toMatch(/toolsTruncated\?: boolean;/);
  });

  it("no sustituye en silencio un programa con el mismo nombre", () => {
    const at = mcpCard.indexOf('if (st.servers.some((x) => x.id === id.trim())) {');
    expect(at).toBeGreaterThan(0);
    expect(mcpCard.indexOf('setNote(M("errDuplicateId"));', at)).toBeGreaterThan(at);
    expect(at).toBeLessThan(mcpCard.indexOf("window.nido.mcpSave("));
  });

  it("una sola herramienta se dice en singular", () => {
    expect(mcpCard).toMatch(/x\.tools\.length === 1\s*\?\s*M\("statusReadyOne"\)/);
  });

  it("las cadenas nuevas existen en los tres idiomas y el español dice «computadora», como el resto de PC", () => {
    for (const lang of ["es", "en", "pt"]) {
      const j = JSON.parse(read(`src/i18n/locales/${lang}.json`)) as { pcMcp: Record<string, string> };
      for (const k of ["statusReadyOne", "toolsTruncated", "errDuplicateId"]) expect(j.pcMcp[k], `${lang} ${k}`).toBeTruthy();
      expect(j.pcMcp.statusReadyOne).not.toContain("{{");
    }
    expect(read("src/i18n/locales/es.json")).not.toMatch(/ordenador/);
  });
});
