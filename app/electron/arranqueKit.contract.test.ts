/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común, grupo de arranque (2026-12-12): la puerta de la bóveda, su
 * recuperación, la emergencia con la bóveda cerrada y el arranque fallido
 * usan el kit. Contrato sobre la fuente, como el resto de vistas de PC
 * (sin arnés de componentes). Los ganchos del banco de pruebas
 * (.vault-card input, .vault-submit, .vault-error) siguen en su sitio.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const gateSrc = read("app/src/App/VaultGate.tsx");
const appSrc = read("app/src/App/App.tsx");
const benchSrc = read("app/electron/bench.ts");
const fieldSrc = read("app/src/kit/TextField.tsx");

const between = (src: string, from: string, to: string) => {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a + from.length);
  expect(a).toBeGreaterThanOrEqual(0);
  expect(b).toBeGreaterThan(a);
  return src.slice(a, b);
};

describe("arranque con el kit", () => {
  const gate = between(gateSrc, "export function VaultGate(", "export function LockedEmergencyView(");

  it("la puerta usa los campos, casillas, avisos y botones del kit", () => {
    expect(gate).toContain("<TextField");
    expect(gate).toContain("<Checkbox");
    expect(gate).toContain("<Banner");
    expect(gate).toContain("<Button");
    expect(gate).not.toContain('className="btn');
    expect(gate).not.toMatch(/<input\s+type=\{showPw/);
    expect(gate).not.toContain('type="password"');
  });

  it("la emergencia va en carmesí y con su icono, como en el móvil", () => {
    expect(gate).toMatch(/P\("emergencyLockedOpen"\)[^/]*variant="danger" icon="emergency"/);
  });

  it("los campos de contraseña conservan la pista de autocompletado", () => {
    expect(fieldSrc).toContain("autoComplete");
    expect(gate).toContain('autoComplete="new-password"');
    expect(gate).toContain('autoComplete="off"');
  });

  it("el banco de pruebas encuentra la puerta: botón, campos y error", () => {
    expect(gate).toContain('className="vault-submit"');
    expect(gate).toContain('<div className="vault-error">');
    expect(benchSrc).not.toContain('".vault-card .btn.primary"');
    expect(benchSrc).toContain('document.querySelector(".vault-card .vault-submit")?.click()');
  });

  it("el arranque fallido y la emergencia cerrada no usan los botones viejos", () => {
    const boot = between(appSrc, "if (!boot) {", "if (!boot.vault.unlocked) {");
    expect(boot).not.toContain('className="btn');
    expect(boot).toContain("<Button");
    const locked = gateSrc.slice(gateSrc.indexOf("export function LockedEmergencyView("));
    expect(locked).not.toContain('<button className="btn"');
  });
});
