/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * El cableado de la decodificación especulativa en PC
 * (src/inference/speculative.ts): el ajuste viaja por el
 * canal de siempre, la carcasa registra quién lo lee para la
 * fachada del motor, la foto sirve lo que la pantalla pinta y
 * la fila vive en el grupo Motor de la casa Evaluation, solo
 * en máquinas de 8 GiB o más (la forma del móvil: la fila no
 * se pinta en aparatos pequeños), bloqueada con un turno en
 * vuelo y con su letra en es/en/pt.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const app = readAppSource();
const services = readServicesSource();
const ipcVault = read("./ipcVault.ts");
const appTypes = read("../src/App/appTypes.ts");

function evaluationSlice(): string {
  const start = app.indexOf("function EvaluationView");
  if (start < 0) return "";
  const rest = app.slice(start + 10);
  const next = indexOfTopLevel(rest, "\nfunction ");
  return next < 0 ? app.slice(start) : app.slice(start, start + 10 + next);
}

function settingsSlice(): string {
  const start = app.indexOf("function SettingsView");
  if (start < 0) return "";
  const rest = app.slice(start + 10);
  const next = indexOfTopLevel(rest, "\nfunction ");
  return next < 0 ? app.slice(start) : app.slice(start, start + 10 + next);
}

const KEYS = [
  "evalSpeculativeActive",
  "evalSpeculativeEffect",
  "evalSpeculativeLabel",
  "evalSpeculativePair",
  "evalSpeculativePairs",
  "evalSpeculativeStats",
] as const;

describe("decodificación especulativa: el cableado de PC", () => {
  it("la carcasa registra el lector del ajuste para la fachada, apagado sin sesión", () => {
    expect(services).toContain("setSpeculativeSettingReader(");
    expect(services).toMatch(/setSpeculativeSettingReader\(async \(\) => \(session \? await getSpeculativeEnabled\(\) : false\)\)/);
  });

  it("el canal de ajustes escribe el ajuste solo si es booleano", () => {
    expect(services).toContain("speculativeEnabled?: boolean");
    expect(services).toContain('if (typeof args?.speculativeEnabled === "boolean")');
    expect(services).toContain("await setSpeculativeEnabled(args.speculativeEnabled)");
  });

  it("la foto sirve si se ofrece, el ajuste, el borrador residente, la aceptación y las parejas", () => {
    expect(ipcVault).toContain("speculativeOffered: speculativeOffered(totalmem(), DESKTOP_CATALOG)");
    // ARR-P2: la lectura del ajuste se lanza en paralelo
    // con los demás getters de la foto (sin await en el
    // literal) y el campo se sirve desde la variable
    // desestructurada; la expresión gobernada es la misma:
    // bajo sesión, con su defecto en falso si la lectura cae.
    expect(ipcVault).toContain("session ? getSpeculativeEnabled().catch(() => false) : false");
    expect(ipcVault).toContain("speculativeDraftId: session ? llamaEngine.getSpeculativeState().draftId : null");
    expect(ipcVault).toContain("speculativeStats: session ? llamaEngine.lastSpeculativeStats : null");
    expect(ipcVault).toContain("speculativePairs: speculativePairNames(DESKTOP_CATALOG)");
    for (const field of [
      "speculativeOffered?: boolean",
      "speculativeEnabled?: boolean",
      "speculativeDraftId?: string | null",
      "speculativeStats?:",
      "speculativePairs?:",
    ]) {
      expect(appTypes).toContain(field);
    }
  });

  it("la fila vive en el grupo Motor, solo si se ofrece, bloqueada con un turno en vuelo, y escribe por el canal", () => {
    const ev = evaluationSlice();
    const motor = ev.indexOf('P("evalGroupMotor")');
    const answer = ev.indexOf('P("evalGroupAnswer")');
    const row = ev.indexOf('P("evalSpeculativeLabel")');
    expect(motor).toBeGreaterThan(-1);
    expect(row).toBeGreaterThan(motor);
    expect(row).toBeLessThan(answer);
    const gate = ev.indexOf("boot.speculativeOffered &&");
    expect(gate).toBeGreaterThan(motor);
    expect(gate).toBeLessThan(row);
    const block = ev.slice(gate, answer);
    expect(block).toContain("checked={boot.speculativeEnabled ?? false}");
    expect(block).toContain("disabled={locked}");
    expect(block).toContain("settingsSet({ speculativeEnabled: e.target.checked })");
    for (const k of KEYS) expect(block).toContain(`P("${k}")`);
    // La línea de aceptación sale de la foto, nunca de un número fijo.
    expect(block).toContain("boot.speculativeStats.accepted");
    expect(block).toContain("boot.speculativeStats.proposed");
  });

  it("una sola casa: Ajustes no pinta la fila", () => {
    expect(settingsSlice()).not.toContain("speculativeEnabled");
  });

  it("la letra existe en es, en y pt con sus marcadores", () => {
    for (const lang of ["es", "en", "pt"]) {
      const json = JSON.parse(read(`../../src/i18n/locales/${lang}.json`)) as {
        pcSurface: Record<string, string>;
      };
      for (const k of KEYS) {
        expect(typeof json.pcSurface[k], `${lang}.${k}`).toBe("string");
        expect(json.pcSurface[k]!.length).toBeGreaterThan(0);
      }
      expect(json.pcSurface.evalSpeculativeStats).toContain("{{accepted}}");
      expect(json.pcSurface.evalSpeculativeStats).toContain("{{proposed}}");
      expect(json.pcSurface.evalSpeculativePair).toContain("{{target}}");
      expect(json.pcSurface.evalSpeculativePair).toContain("{{draft}}");
      expect(json.pcSurface.evalSpeculativePairs).toContain("{{pairs}}");
      // Sin guiones largos en la letra pública.
      for (const k of KEYS) expect(json.pcSurface[k]).not.toContain("—");
    }
  });
});
