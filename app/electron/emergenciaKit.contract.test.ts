/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común, grupo de emergencia (2026-12-12): la vista de Emergencia y la
 * emergencia con la bóveda cerrada abren con la cabecera roja, enseñan los
 * temas en fichas con su icono y los números en fichas, como el móvil, y
 * usan los botones del kit. Contrato sobre la fuente, como el resto de
 * vistas de PC (sin arnés de componentes).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const viewSrc = read("app/src/App/EmergencyView.tsx");
const gateSrc = read("app/src/App/VaultGate.tsx");
const sharedSrc = read("app/src/App/appShared.tsx");
const css = read("app/src/index.css");
const locked = gateSrc.slice(gateSrc.indexOf("export function LockedEmergencyView("));

const rule = (selector: string) => {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
};

describe("emergencia con el kit", () => {
  it("las dos vistas abren con la cabecera roja y su icono", () => {
    for (const src of [viewSrc, locked]) {
      expect(src).toContain('<div className="emergency-hero">');
      expect(src).toContain('<Icon name="emergency" size={28} />');
    }
    expect(rule(".emergency-hero")).toContain("background: var(--danger)");
    expect(rule(".emergency-hero")).toContain("color: var(--danger-ink)");
  });

  it("cada tema lleva su icono y los urgentes van en rojo sobre peligro suave", () => {
    expect(viewSrc).toContain('<div className="emergency-topics">');
    expect(viewSrc).toContain("<Icon name={t.icon} size={20} />");
    expect(viewSrc).not.toContain('<Icon name="warning" size={20} /> {t.label}');
    expect(viewSrc).toContain('icon: "heart-pulse"');
    expect(viewSrc).toContain('icon: "phone"');
    expect(rule(".emergency-topic-icon.urgent")).toContain("color: var(--danger-text)");
    expect(rule(".emergency-topic-icon.urgent")).toContain("background: var(--danger-soft)");
  });

  it("los números van en fichas, sin raya larga, en las dos vistas", () => {
    expect(sharedSrc).toContain("export function EmergencyNumberList(");
    for (const src of [viewSrc, locked]) {
      expect(src).toContain("<EmergencyNumberList");
      expect(src).not.toContain("</strong> — ");
    }
    expect(rule(".emergency-first")).toContain("color: var(--danger-text)");
  });

  it("enviar y la confirmación usan los botones del kit, sin estilos sueltos", () => {
    expect(viewSrc).toMatch(/<Button label=\{P\("send"\)\} icon="send"/);
    expect(viewSrc).toMatch(/label=\{P\("confirmApprove"\)\}\s+icon="check"/);
    expect(viewSrc).toMatch(/label=\{P\("confirmReject"\)\}\s+icon="close"\s+variant="secondary"/);
    expect(viewSrc).not.toContain('className="btn primary"');
    expect(viewSrc).not.toContain("style={{");
    expect(viewSrc).toContain('className="emergency-sending"');
  });

  it("la tarjeta de la vista sigue siendo .card para el banco de pruebas", () => {
    expect(viewSrc).toContain('<div className="card emergency-view">');
  });
});
