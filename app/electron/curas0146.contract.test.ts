/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Curas de la auditoría 0.1.146 del móvil traídas a PC (zonas B y C),
 * cobradas sobre el código de la carcasa como los demás contratos.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");

describe("B-1: Emergencia con la tabla fija de respaldo", () => {
  const data = read("app/electron/emergencyAgendaData.ts");
  const photo = data.slice(data.indexOf("export async function emergencyPhoto("));
  const view = read("app/src/App/EmergencyView.tsx");
  it("si los packs no se leen, la foto no muere: sirve la tabla y lo marca", () => {
    expect(photo).toMatch(/try \{\s*packs = await loadAllPackFacts\(\);/);
    expect(photo).toContain("fallback: countries.length === 0 ? emergencyFallbackEntries(lang) : []");
    expect(photo).toContain("packsUnreadable: packs === null");
  });
  it("la vista pinta el respaldo con su aviso y su selector", () => {
    expect(view).toContain('data-testid="emergency-fallback"');
    expect(view).toContain('E("fallbackUnreadable")');
    expect(view).toContain('id="emergency-fallback-country"');
  });
});

describe("C-01: el chat pinta los turnos por tandas", () => {
  const view = read("app/src/App/ChatView.tsx");
  it("la lista sale de la ventana, no de todos los turnos", () => {
    expect(view).toContain("turns.slice(firstShown).map(");
    expect(view).not.toMatch(/\{turns\.map\(\(t, i\) => \(\s*<TurnRow/);
    expect(view).toMatch(/<Button\s+label=\{P\("loadEarlier"\)\}[^>]*className="chat-earlier"/);
  });
});

describe("C-05: el resumen descartado o fallido deja rastro", () => {
  const services = read("app/electron/services.ts");
  const fn = services.slice(services.indexOf("async function maybeSummarize("), services.indexOf("function noteSummaryOutcome("));
  it("descarte y fallo apuntan su evento de telemetría", () => {
    expect(fn).toMatch(/if \(summary === null\) \{\s*\/\/[^]*?noteSummaryOutcome\("stopped"\);/);
    expect(fn).toContain('noteSummaryOutcome("error")');
    expect(fn).not.toMatch(/\} catch \{\s*\/\* el resumen es una mejora/);
  });
});
