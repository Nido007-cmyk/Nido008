/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI-16 · el contrato del régimen estrecho (DISENO-PC
 * §8.1, la rama (a) de la palabra del dueño del
 * 2026-11-26): bajo 800 px la app va en una sola
 * columna, como el móvil, y la navegación vive en un
 * cajón que es la barra entera sacada del flujo.
 *
 * La forma decidida en la prep, con su causa: cajón y
 * no barra inferior, porque el inventario de la barra
 * (8 destinos, la guía, nueva conversación, las
 * recientes con su borrado y el pie de cifras) no cabe
 * en una barra inferior y el cajón conserva entero el
 * componente que ya es la navegación.
 *
 * Este contrato cobra el cableado en la superficie,
 * en la forma de la casa: lee la hoja y el
 * renderizador reales. Los casos del paso 1 (el cajón
 * y la tira) y los del paso 2 (las superficies) nacen
 * rojos; el último del paso 2 y los tres de la guarda
 * extendida de la hoja (stylesheetGuard, casos 17 a
 * 19) son verdes de guarda.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";

const appSrc = readAppSource();
const cssSrc = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
const cssBare = cssSrc.replace(/\/\*[\s\S]*?\*\//g, "");

function cut(src: string, from: string, to: string): string {
  const a = src.indexOf(from);
  expect(a, `ancla no encontrada: ${from}`).toBeGreaterThanOrEqual(0);
  const b = to === "" ? -1 : indexOfTopLevel(src, to, a + from.length);
  return src.slice(a, b === -1 ? undefined : b);
}
const count = (haystack: string, needle: string): number =>
  haystack.split(needle).length - 1;

/** Un bloque @media entero, con su cierre cobrado por llaves. */
function mediaBlock(query: string): string {
  const start = cssBare.indexOf(query);
  expect(start, `bloque no encontrado: ${query}`).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let j = cssBare.indexOf("{", start); j < cssBare.length; j++) {
    if (cssBare[j] === "{") depth++;
    else if (cssBare[j] === "}") {
      depth--;
      if (depth === 0) return cssBare.slice(start, j + 1);
    }
  }
  return "";
}

/** Las reglas de un texto de hoja: selector exacto → cuerpo. */
function rulesOf(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const sel of m[1].split(",").map((s) => s.trim())) {
      if (sel && !out.has(sel)) out.set(sel, m[2]);
    }
  }
  return out;
}

/** Los selectores que un texto de hoja nombra, en orden. */
function selectorsOf(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/([^{}]+)\{/g)) {
    for (const sel of m[1].split(",").map((s) => s.trim())) if (sel) out.push(sel);
  }
  return out;
}

const narrow = () => mediaBlock("@media (max-width: 799px)");
const narrowRules = () => rulesOf(narrow());
const baseRules = () => rulesOf(cssBare);
const sidebarFn = () => cut(appSrc, "function Sidebar(", "\nfunction WelcomeView(");

describe("UI-16 · paso 1 · el cajón y la tira", () => {
  it("1 · el corte existe una sola vez y manda en su banda: va tras el de 1199 (R)", () => {
    expect(count(cssBare, "@media (max-width: 799px)")).toBe(1);
    expect(cssBare.indexOf("@media (max-width: 799px)")).toBeGreaterThan(
      cssBare.indexOf("@media (max-width: 1199px)"),
    );
  });

  it("2 · la barra sale del flujo: fija a la izquierda, grampada a 320, con su sombra y su z-index; cerrada fuera de la vista y la clase de abierto la trae a 0 (R)", () => {
    const bar = narrowRules().get(".sidebar") ?? "";
    expect(bar).toContain("position: fixed");
    expect(bar).toContain("left: 0");
    expect(bar).toContain("width: min(var(--sidebar-width, 280px), 320px)");
    expect(bar).toContain("box-shadow: var(--lifted)");
    expect(bar).toMatch(/z-index:\s*\d+/);
    expect(bar).toContain("transform: translateX(-100%)");
    const open = narrowRules().get(".sidebar.drawer-open") ?? "";
    expect(open).toContain("transform: translateX(0)");
  });

  it("3 · el estado nace como el del medio: matchMedia de 799 con su efecto y su limpieza, el estado del cajón, y nada se persiste (R)", () => {
    expect(appSrc).toContain('window.matchMedia("(max-width: 799px)").matches');
    expect(appSrc).toContain('const mq = window.matchMedia("(max-width: 799px)")');
    expect(appSrc).toContain('mq.addEventListener("change"');
    expect(appSrc).toContain('mq.removeEventListener("change"');
    expect(appSrc).toContain("const [drawerOpen, setDrawerOpen] = useState(false)");
    expect(/prefsSet\(\{[^}]*([Dd]rawer|[Nn]arrow)/.test(appSrc)).toBe(false);
  });

  it("4 · la tira se pinta solo en estrecho y su botón lleva el glifo de menú y la etiqueta de la sección vigente tomada de NAV (R)", () => {
    expect(appSrc).toContain("narrowRegime && (");
    expect(appSrc).toContain('className="narrow-bar"');
    expect(appSrc).toContain('className="narrow-toggle"');
    expect(appSrc).toContain('name="menu"');
    expect(appSrc).toContain("NAV.find((n) => n.id === section)");
    expect(appSrc).toContain("P(currentNav.key)");
    expect(appSrc).toContain("ref={drawerButtonRef}");
  });

  it("5 · la forma completa dentro del cajón: la rama del riel queda supeditada a no-estrecho (R)", () => {
    expect(appSrc).toContain("if (collapsed && !narrow)");
    expect(sidebarFn()).toContain("narrow");
  });

  it("6 · el par de foco: abrir guarda a quien abrió y enfoca dentro del cajón; cerrar devuelve el foco al botón de la tira (R)", () => {
    expect(appSrc).toContain("drawerOpenerRef.current = document.activeElement");
    expect(appSrc).toContain('querySelector<HTMLElement>(".sidebar .btn.primary")?.focus()');
    expect(appSrc).toContain("drawerButtonRef.current?.focus()");
  });

  it("7 · elegir cierra: los manejadores de sección, de reciente, de nueva conversación y de la guía pasan por el cierre, y el atajo de sección también (R)", () => {
    const s = sidebarFn();
    expect(count(s, "onNavigate();")).toBeGreaterThanOrEqual(4);
    expect(s).toContain("setSection(n.id)");
    const sectionCase = cut(appSrc, 'case "section":', "break;");
    expect(sectionCase).toContain("setDrawerOpen(false)");
  });

  it("8 · el velo se compone solo con el cajón abierto y su toque cierra; Esc cierra el cajón tras la detención de la generación y tras las hojas, sin adelantarlas (R)", () => {
    expect(appSrc).toContain("narrowRegime && drawerOpen && (");
    expect(appSrc).toContain('className="drawer-veil"');
    expect(appSrc).toContain("onClick={() => setDrawerOpen(false)}");
    const esc = 'e.key === "Escape" && drawerOpen && !sending && !paletteOpen && !shortcutSheetOpen && !searchOpen';
    expect(appSrc).toContain(esc);
    expect(appSrc.indexOf(esc)).toBeLessThan(appSrc.indexOf("const action = resolveShortcut("));
  });

  it("9 · el borde cierra: al cruzar a no-estrecho el cajón nace cerrado (R)", () => {
    expect(appSrc).toContain("if (!mq.matches) setDrawerOpen(false);");
  });

  it("10 · los gestos ajenos, fuera: el redimensionador y el botón de plegar del pie llevan display: none en el corte, y el botón lleva su clase (R)", () => {
    expect(narrowRules().get(".sidebar-resizer") ?? "").toContain("display: none");
    expect(narrowRules().get(".sidebar-collapse") ?? "").toContain("display: none");
    expect(appSrc).toContain("nav-item sidebar-collapse");
  });
});

describe("UI-16 · paso 2 · las superficies a una columna", () => {
  it("11 · el chat ocupa el ancho: el desplazamiento y la zona del composer bajan su relleno lateral a 16 y las dos columnas conservan su tope de 740 (R)", () => {
    const rules = narrowRules();
    expect(rules.get(".chat-scroll") ?? "").toContain("padding: 8px 16px 24px");
    expect(rules.get(".composer-zone") ?? "").toContain("padding: 8px 16px 16px");
    expect(baseRules().get(".chat-column") ?? "").toContain("max-width: 740px");
    expect(baseRules().get(".composer-column") ?? "").toContain("max-width: 740px");
    expect(rules.has(".chat-column")).toBe(false);
    expect(rules.has(".composer-column")).toBe(false);
  });

  it("12 · el panel, a pantalla completa: el 100 % del ancho en el corte, sin el ancho de su variable (R)", () => {
    const panel = narrowRules().get(".sources-panel") ?? "";
    expect(panel).toContain("position: absolute");
    expect(panel).toContain("left: 0");
    expect(panel).toContain("width: 100%");
    expect(panel).not.toContain("--sources-panel-width");
  });

  it("13 · Ajustes apilado: la carcasa en columna y la navegación como banda, sin su flex de 240 ni su borde derecho, con el inferior y su fila desplazable; el cuerpo conserva su desplazamiento (R)", () => {
    const rules = narrowRules();
    expect(rules.get(".settings-shell") ?? "").toContain("flex-direction: column");
    const nav = rules.get(".settings-nav") ?? "";
    expect(nav).toContain("flex-direction: row");
    expect(nav).toContain("overflow-x: auto");
    expect(nav).toContain("border-right: none");
    expect(nav).toContain("border-bottom: 1px solid var(--border)");
    expect(nav).not.toContain("240px");
    expect(baseRules().get(".settings-body") ?? "").toContain("overflow-y: auto");
  });

  it("14 · Modelos a una columna: la rejilla del régimen ancho no existe en el corte y la ficha queda bajo la lista en el flujo (R)", () => {
    // Re-medido al ejecutar: la forma de dos columnas
    // vive solo dentro del bloque de 1200, así que en
    // el corte no hay rejilla que deshacer: la caída a
    // una columna es por construcción, y este caso la
    // cobra en su forma estructural (ninguna regla de
    // la rejilla en el bloque, y la única de la hoja es
    // la del régimen ancho, como la guarda de UI-6
    // firma desde su tanda).
    expect(narrowRules().has(".models-grid")).toBe(false);
    const gridRules: string[] = [];
    for (const m of cssBare.matchAll(/\.models-grid\s*\{([^{}]*)\}/g)) gridRules.push(m[1]);
    expect(gridRules.length).toBe(1);
    expect(gridRules[0]).toContain("display: grid");
    expect(cssBare.indexOf(".models-grid")).toBeGreaterThan(
      cssBare.indexOf("@media (min-width: 1200px)"),
    );
    expect(cssBare.indexOf(".models-grid")).toBeLessThan(
      cssBare.indexOf("@media (max-width: 1199px)"),
    );
  });

  it("15 · paleta, atajos y toast: las hojas cobran el ancho útil y el toast pasa a banda inferior con márgenes (R)", () => {
    const rules = narrowRules();
    expect(rules.get(".palette") ?? "").toContain("width: calc(100vw - 24px)");
    expect(rules.get(".shortcut-sheet") ?? "").toContain("width: calc(100vw - 24px)");
    const toast = rules.get(".toast") ?? "";
    expect(toast).toContain("left: 12px");
    expect(toast).toContain("right: 12px");
  });

  it("16 · el corte es cerrado: ninguna regla del bloque nombra un selector fuera de la lista de superficies de la tanda, y los bloques de 1199 y de movimiento reducido conservan su forma (V)", () => {
    const allowed = new Set([
      "sidebar", "drawer-open", "sidebar-resizer", "sidebar-collapse", "sidebar-footer",
      "drawer-veil", "narrow-bar", "narrow-toggle",
      "chat-scroll", "composer-zone", "sources-panel", "leaving",
      "settings-shell", "settings-nav", "settings-body", "field", "nav-item",
      "palette", "shortcut-sheet", "toast",
    ]);
    const offenders: string[] = [];
    for (const sel of selectorsOf(narrow())) {
      for (const m of sel.matchAll(/\.(-?[_a-zA-Z][_a-zA-Z0-9-]*)/g)) {
        if (!allowed.has(m[1])) offenders.push(`${sel} → .${m[1]}`);
      }
    }
    expect(offenders).toEqual([]);
    const medium = mediaBlock("@media (max-width: 1199px)");
    expect(medium).toContain("width: 220px");
    expect(medium).toContain(".sidebar-footer > span");
    const reduced = mediaBlock("@media (prefers-reduced-motion: reduce)");
    expect(reduced).toContain("transition: none !important");
  });
});
