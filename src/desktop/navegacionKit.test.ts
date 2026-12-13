/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */
/**
 * UI común (2026-12-12): la barra lateral de PC con el kit. El renderer
 * no tiene arnés DOM en la raíz, así que esta batería lee el fuente real
 * de la barra y de su hoja de estilos: secciones en un nav con nombre,
 * la abierta marcada con aria-current, nombre accesible en cada botón
 * del riel y en el de borrar, iconos nuevos, alto de toque, la pastilla
 * con filete dorado, Emergencia en rojo y el anillo de foco en su token.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import es from "../i18n/locales/es.json" with { type: "json" };
import en from "../i18n/locales/en.json" with { type: "json" };
import pt from "../i18n/locales/pt.json" with { type: "json" };

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const shell = read("../../app/src/App/Shell.tsx");
const shared = read("../../app/src/App/appShared.tsx");
const css = read("../../app/src/index.css");
const icons = read("../../app/src/icons.tsx");

function rule(selector: string): string {
  const i = css.indexOf(`\n${selector} {`);
  expect(i, `falta la regla ${selector}`).toBeGreaterThan(-1);
  return css.slice(i, css.indexOf("}", i));
}

describe("barra lateral de PC con el kit", () => {
  it("usa los iconos nuevos de emergencia, biblioteca y nido, y existen", () => {
    for (const [id, icon] of [["emergency", "emergency"], ["library", "library"], ["nido", "nest"]]) {
      expect(shared).toContain(`{ id: "${id}", icon: "${icon}"`);
      expect(icons).toContain(`"${icon}": "`);
    }
  });

  it("las secciones van en un nav con nombre, en es, en y pt, en las dos formas", () => {
    expect(shell.match(/<nav className="nav-group" aria-label=\{P\("navLandmark"\)\}>/g)?.length).toBe(2);
    for (const l of [es, en, pt]) expect((l as { pcSurface: Record<string, string> }).pcSurface.navLandmark).toBeTruthy();
    expect(shell.match(/aria-current=\{section === n\.id \? "page" : undefined\}/g)?.length).toBe(2);
  });

  it("cada botón del riel y el de borrar tienen nombre accesible", () => {
    expect(shell).toContain("aria-label={P(n.key)}");
    expect(shell).toContain('title={guideTitle} aria-label={guideTitle}');
    expect(shell).toContain('aria-label={P("expandRail")}');
    expect(shell).toContain('aria-label={P("deleteChat")}');
  });

  it("plegar lleva la flecha hacia la izquierda, no hacia abajo", () => {
    const i = shell.indexOf('P("collapse")');
    expect(shell.slice(i - 260, i)).toContain("icon-flip-x");
    expect(shell.slice(i - 260, i)).not.toContain("chev-down");
  });

  it("alto de toque, pastilla verde con filete dorado y Emergencia en rojo", () => {
    expect(rule(".nav-item")).toContain("min-height: var(--touch-target)");
    expect(rule(".nav-item.active")).toContain("background: var(--accent-soft)");
    expect(rule(".nav-item.active")).toContain("color: var(--accent-text)");
    expect(rule(".nav-item.active::before")).toContain("background: var(--gold)");
    expect(rule(".nav-item.nav-emergency > svg")).toContain("color: var(--danger)");
    expect(rule(".nav-item.nav-emergency.active")).toContain("background: var(--danger-soft)");
    expect(rule(".recent-item .recent-delete")).toContain("min-height: var(--touch-target)");
    // El dorado nunca es color de texto.
    expect(css).not.toMatch(/(^|[^-])color:\s*var\(--gold\)/m);
  });

  it("el anillo de foco usa su propio token", () => {
    const i = css.indexOf("button:focus-visible, input:focus-visible");
    expect(css.slice(i, css.indexOf("}", i))).toContain("outline: 2px solid var(--focus-ring)");
  });
});
