/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * stylesheetGuard.test.ts — la guarda permanente de la hoja
 * (bloque T-UI, sub-tanda T-UI-A: UI-1, UI-3, UI-4, UI-5,
 * UI-7 y la pintura de UI-2).
 *
 * La clase que cobra: la hoja de estilos y el renderizador
 * pueden prometer pintura que no existe — una variable
 * usada y no definida cae en silencio a su valor heredado,
 * y una clase usada sin selector pinta como si no
 * estuviera. La auditoría de UI cobró las dos cosas vivas
 * (UI-1 y UI-3) y esta guarda es la batería que impide que
 * la familia vuelva: lee los ficheros reales (la hoja y
 * los dos tsx del renderizador) y cobra cinco cosas:
 *
 * 1. Toda variable var(--x) usada en la hoja y en los tsx
 *    está definida: en la hoja, o fijada en tiempo de
 *    ejecución por el propio renderizador (setProperty
 *    sobre la raíz, que es la forma verdadera de
 *    --font-scale y --sidebar-width). Una sola exención
 *    escrita, abajo: la variable de la carcasa de
 *    widgets, que no es token de la casa.
 * 2. Todo nombre de clase usado en className de los dos
 *    tsx tiene su selector en la hoja. La extracción es
 *    por AST y solo cobra posición de clase (literales,
 *    partes estáticas de plantillas y ramas de
 *    condicionales; los operandos de comparación no son
 *    clases, y un token que toca una expresión en una
 *    plantilla puede ser parcial y no se cobra). Las
 *    exenciones nacen del censo del acto 0 de T-UI-A,
 *    cada una con su causa escrita; una exención solo
 *    sigue viva mientras su token siga sin selector —
 *    si una tanda futura le da regla, la exención sobra
 *    y esta guarda lo dice.
 * 3. Los pares sellados de contraste, computados desde
 *    los dos bloques de tema de la propia hoja con la
 *    fórmula WCAG (la cura de UI-4 y UI-5: la tinta sobre
 *    peligro de noche medía 3,27 con el blanco fijado a
 *    mano; los tokens --danger-ink y --amber-ink son la
 *    forma que lo impide).
 * 4. .send-box.voice.on existe y su fondo difiere del de
 *    .send-box a secas en los dos temas (UI-2: el disco
 *    dictando no puede ser idéntico al de enviar).
 * 5. Ningún var() de la hoja lleva fallback con color
 *    literal: el fallback de un token de la casa es un
 *    valor cableado a mano que la hoja esconde (UI-5).
 *    Los fallbacks que no son color (una escala, un
 *    ancho) no son de esta clase y no se cobran. Una
 *    sola exención escrita, abajo: el fondo de reserva
 *    del contrato de la carcasa de widgets.
 *
 * Es lectura de ficheros, sin carcasa ni red: sin
 * territorio de flakes conocido.
 *
 * El parser es TypeScript 5.9.3, fijado con el alias
 * typescript-5 SOLO para esta guarda (carril T11, la
 * subida del compilador a 7.0.2): TS 7 no publica API
 * JS estable y su superficie typescript/unstable/* no
 * trae parser (su createSourceFile es la fábrica de
 * nodos; parsear exige el cliente sync/async que
 * levanta el binario nativo como proceso aparte). La
 * guarda cobra lo mismo que cobraba: la extracción
 * por AST y cada afirmación quedan intactas, con el
 * mismo parser que las ha cobrado siempre; el
 * compilador que verifica el resto del árbol es el 7.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript-5";

const cssPath = fileURLToPath(new URL("../../app/src/index.css", import.meta.url));
const appPath = fileURLToPath(new URL("../../app/src/App/App.tsx", import.meta.url));
const cardPath = fileURLToPath(
  new URL("../../app/src/App/ScheduledTasksCard.tsx", import.meta.url),
);
const css = readFileSync(cssPath, "utf8");
const tsxSources = [readFileSync(appPath, "utf8"), readFileSync(cardPath, "utf8")];

// ------------------------------------------------------------------
// Extracción compartida
// ------------------------------------------------------------------

/** Variables definidas en la hoja: `--x:` en cualquier bloque. */
function sheetDefinedVars(sheet: string): Set<string> {
  const out = new Set<string>();
  for (const m of sheet.matchAll(/(--[\w-]+)\s*:/g)) out.add(m[1]);
  return out;
}

/** Variables fijadas en tiempo de ejecución por el renderizador. */
function runtimeSetVars(sources: string[]): Set<string> {
  const out = new Set<string>();
  for (const src of sources) {
    for (const m of src.matchAll(/setProperty\(\s*["'](--[\w-]+)["']/g)) out.add(m[1]);
  }
  return out;
}

/** Variables usadas con var(--x) en un texto. */
function usedVars(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/var\(\s*(--[\w-]+)/g)) out.add(m[1]);
  return out;
}

/** Tokens de clase que aparecen en cualquier selector de la hoja. */
function selectorClassTokens(sheet: string): Set<string> {
  const out = new Set<string>();
  const noComments = sheet.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const chunk of noComments.split("{")) {
    const sel = chunk.slice(chunk.lastIndexOf("}") + 1);
    for (const m of sel.matchAll(/\.(-?[_a-zA-Z][_a-zA-Z0-9-]*)/g)) out.add(m[1]);
  }
  return out;
}

/** Tokens de clase en posición de clase dentro de una expresión. */
function tokensFromExpr(node: ts.Node, out: Set<string>): void {
  if (ts.isStringLiteral(node)) {
    for (const t of node.text.split(/\s+/)) if (t) out.add(t);
    return;
  }
  if (ts.isTemplateExpression(node)) {
    const parts = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)];
    parts.forEach((p, i) => {
      const toks = p.split(/\s+/).filter(Boolean);
      toks.forEach((t, j) => {
        const touchesLeft = i > 0 && !/^\s/.test(p) && j === 0;
        const touchesRight = i < parts.length - 1 && !/\s$/.test(p) && j === toks.length - 1;
        if (!touchesLeft && !touchesRight) out.add(t);
      });
    });
    for (const s of node.templateSpans) tokensFromExpr(s.expression, out);
    return;
  }
  if (ts.isConditionalExpression(node)) {
    tokensFromExpr(node.whenTrue, out);
    tokensFromExpr(node.whenFalse, out);
    return;
  }
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
      tokensFromExpr(node.right, out);
      return;
    }
    if (op === ts.SyntaxKind.BarBarToken) {
      tokensFromExpr(node.left, out);
      tokensFromExpr(node.right, out);
      return;
    }
    return; // comparaciones y aritmética: no son posición de clase
  }
  if (ts.isParenthesizedExpression(node)) {
    tokensFromExpr(node.expression, out);
    return;
  }
  // Identificadores, llamadas y accesos: dinámicos, no enumerables.
}

/** Todo nombre de clase usado en className de los dos tsx. */
function usedClassTokens(sources: string[]): Set<string> {
  const out = new Set<string>();
  for (const src of sources) {
    const sf = ts.createSourceFile("tsx", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: ts.Node): void => {
      if (ts.isJsxAttribute(node) && node.name.getText() === "className" && node.initializer) {
        tokensFromExpr(node.initializer, out);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return out;
}

/** Reglas de la hoja por selector exacto: selector → cuerpo. */
function rulesBySelector(sheet: string): Map<string, string> {
  const out = new Map<string, string>();
  const noComments = sheet.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of noComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const sel of m[1].split(",").map((s) => s.trim())) {
      if (sel && !out.has(sel)) out.set(sel, m[2]);
    }
  }
  return out;
}

/** Declaraciones --x: valor de un bloque de tema. */
function themeTokens(body: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(m[1], m[2].trim());
  return out;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [
    parseInt(full.slice(0, 2), 16) / 255,
    parseInt(full.slice(2, 4), 16) / 255,
    parseInt(full.slice(4, 6), 16) / 255,
  ];
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4),
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// ------------------------------------------------------------------
// Exenciones, cada una con su causa (censo del acto 0 de T-UI-A)
// ------------------------------------------------------------------

const EXEMPT_VARS = new Map<string, string>([
  [
    "--hatch-widget-surface",
    "variable de la carcasa de widgets: su contrato de temas la expone la carcasa, no la casa; la hoja solo la consume en .research-claim",
  ],
]);

const EXEMPT_CLASSES = new Map<string, string>([
  [
    "vault-backup-card",
    "gancho semántico: acompaña siempre a .card, que gobierna toda su pintura",
  ],
  [
    "vault-wipe-card",
    "gancho semántico: acompaña siempre a .card, que gobierna toda su pintura",
  ],
  [
    "vault-memory-card",
    "gancho semántico: acompaña siempre a .card, que gobierna toda su pintura",
  ],
  [
    "research-receipt",
    "contenedor cuyas hijas tienen todas su regla (.research-receipt-title, .research-claims, .research-receipt-toggle); no gobierna pintura propia",
  ],
  [
    "research-plan-run",
    "botón dentro de .research-plan-actions cuya pintura es la regla base de button, como los demás botones sin clase de la superficie; darle forma propia sería inventar diseño sin forma sellada",
  ],
  [
    "row-actions",
    "hijo flex de .row-line (space-between), que gobierna su posición; el token no gobierna pintura propia",
  ],
]);

const EXEMPT_FALLBACKS = new Map<string, string>([
  [
    "--hatch-widget-surface",
    "no es token de la casa: es la variable de la carcasa de widgets, y transparent es el fondo de reserva de su contrato (si la carcasa no la define, la tarjeta se funde con el fondo en vez de pintar un color ajeno)",
  ],
]);

const COLOR_KEYWORDS = new Set([
  "black", "white", "red", "green", "blue", "yellow", "orange", "purple",
  "pink", "brown", "gray", "grey", "transparent", "currentcolor",
]);

function fallbackIsColorLiteral(fallback: string): boolean {
  const f = fallback.trim().toLowerCase();
  return (
    /^#[0-9a-f]{3,8}$/.test(f) ||
    /^(rgb|hsl)a?\(/.test(f) ||
    COLOR_KEYWORDS.has(f)
  );
}

// ------------------------------------------------------------------
// La guarda
// ------------------------------------------------------------------

describe("stylesheetGuard · la hoja y el renderizador no prometen pintura que no existe", () => {
  it("toda variable usada está definida en la hoja o fijada por el renderizador", () => {
    const defined = new Set([...sheetDefinedVars(css), ...runtimeSetVars(tsxSources)]);
    const used = new Set<string>([...usedVars(css), ...tsxSources.flatMap((s) => [...usedVars(s)])]);
    const missing = [...used].filter((v) => !defined.has(v) && !EXEMPT_VARS.has(v)).sort();
    expect(missing).toEqual([]);
    // Una exención solo sigue viva mientras su causa lo está.
    for (const v of EXEMPT_VARS.keys()) {
      expect(used.has(v), `exención muerta: ${v}`).toBe(true);
      expect(defined.has(v), `exención muerta: ${v}`).toBe(false);
    }
  });

  it("todo nombre de clase usado en los tsx tiene su selector en la hoja", () => {
    const selectors = selectorClassTokens(css);
    const used = usedClassTokens(tsxSources);
    const missing = [...used].filter((t) => !selectors.has(t) && !EXEMPT_CLASSES.has(t)).sort();
    expect(missing).toEqual([]);
    for (const t of EXEMPT_CLASSES.keys()) {
      expect(used.has(t), `exención muerta: ${t}`).toBe(true);
      expect(selectors.has(t), `exención muerta: ${t}`).toBe(false);
    }
  });

  it("los pares sellados de contraste pasan en los dos temas, computados de la hoja", () => {
    const rules = rulesBySelector(css);
    const day = themeTokens(rules.get(":root") ?? "");
    const night = themeTokens(rules.get(':root[data-theme="night"]') ?? "");
    const pairs: Array<[string, string, number]> = [
      ["--danger-ink", "--danger", 4.5],
      ["--amber-ink", "--card", 4.5],
      ["--amber-ink", "--bg", 4.5],
      ["--muted", "--card", 4.5],
      ["--text", "--accent-soft", 4.5],
      ["--accent", "--accent-soft", 3],
    ];
    const failures: string[] = [];
    for (const [themeName, theme] of [["día", day], ["noche", night]] as const) {
      for (const [ink, surface, min] of pairs) {
        const a = theme.get(ink);
        const b = theme.get(surface);
        if (!a || !b) {
          failures.push(`${themeName}: falta ${!a ? ink : surface}`);
          continue;
        }
        const ratio = contrast(a, b);
        if (ratio < min) failures.push(`${themeName}: ${ink} sobre ${surface} = ${ratio.toFixed(2)} < ${min}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it(".send-box.voice.on existe y su fondo difiere del de .send-box en los dos temas", () => {
    const rules = rulesBySelector(css);
    const plain = rules.get(".send-box") ?? "";
    const on = rules.get(".send-box.voice.on") ?? "";
    const bgOf = (body: string) =>
      body.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+);/)?.[1]?.trim();
    const resolve = (value: string | undefined, theme: Map<string, string>) => {
      if (!value) return undefined;
      const varName = value.match(/^var\(\s*(--[\w-]+)\s*\)$/)?.[1];
      return varName ? theme.get(varName) : value;
    };
    const day = themeTokens(rules.get(":root") ?? "");
    const night = themeTokens(rules.get(':root[data-theme="night"]') ?? "");
    expect(bgOf(plain)).toBeDefined();
    expect(bgOf(on)).toBeDefined();
    expect(resolve(bgOf(on), day)).not.toBe(resolve(bgOf(plain), day));
    expect(resolve(bgOf(on), night)).not.toBe(resolve(bgOf(plain), night));
  });

  it("ningún var() de la hoja lleva fallback con color literal", () => {
    const offenders: string[] = [];
    for (const m of css.matchAll(/var\(\s*(--[\w-]+)\s*,\s*([^)]+)\)/g)) {
      if (!fallbackIsColorLiteral(m[2])) continue;
      if (EXEMPT_FALLBACKS.has(m[1])) continue;
      const line = css.slice(0, m.index).split("\n").length;
      offenders.push(`:${line} var(${m[1]}, ${m[2].trim()})`);
    }
    expect(offenders).toEqual([]);
  });
});

// ------------------------------------------------------------------
// Las transiciones selladas (hueco C-1 de la cadena pre-E12;
// la vara es UI-PREMIUM-1 §7.3 «Transiciones sobrias», citada
// como §8.3 en las remisiones internas del propio papel).
//
// La familia que cobra: sin transiciones, todo aparece y
// desaparece de golpe (panel, raíl, paleta, hojas, fondos al
// pasar el ratón), y es invisible en fotos. La batería firma
// la cadena — los tokens con su valor sellado, cada
// superficie nombrada consumiéndolos en su regla, ninguna
// duración sobre el techo de 240 ms, la guarda de movimiento
// reducido apagándolo todo y los cableados del renderizador
// en su punto de estrangulamiento —; la suavidad real la
// firma la pasada final sobre el paquete instalado
// (UI-PREMIUM-1 §10, punto 4), no esta guarda.
//
// Una lectura declarada, en el caso 2: una declaración
// `transition: none` (las supresiones de arrastre y de
// cambio de tema, hermanas del bloque de movimiento
// reducido) no lleva duración ni curva que tokenizar; el
// caso cobra que ningún TIEMPO ni ninguna CURVA se escriba
// literal en las declaraciones que sí mueven.
// ------------------------------------------------------------------

const appTsxSource = tsxSources[0];
const cssBare = css.replace(/\/\*[\s\S]*?\*\//g, "");

/** Todas las reglas de un texto de hoja: selectores y cuerpo. */
function allRules(text: string): Array<{ selectors: string[]; body: string }> {
  const out: Array<{ selectors: string[]; body: string }> = [];
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    out.push({
      selectors: m[1].split(",").map((s) => s.trim()).filter(Boolean),
      body: m[2],
    });
  }
  return out;
}

/** El bloque @media de movimiento reducido, entero y con su cierre. */
function reducedMotionBlockOf(text: string): string {
  const start = text.indexOf("@media (prefers-reduced-motion: reduce)");
  if (start < 0) return "";
  let depth = 0;
  for (let j = text.indexOf("{", start); j < text.length; j++) {
    if (text[j] === "{") depth++;
    else if (text[j] === "}") {
      depth--;
      if (depth === 0) return text.slice(start, j + 1);
    }
  }
  return "";
}

const reducedBlock = reducedMotionBlockOf(cssBare);
/** La hoja viva: todo menos el bloque de movimiento reducido. */
const cssLive = reducedBlock ? cssBare.replace(reducedBlock, "") : cssBare;

/** Las declaraciones de movimiento (transition/animation) de un texto. */
function motionDecls(text: string): Array<{ prop: string; value: string }> {
  const out: Array<{ prop: string; value: string }> = [];
  for (const m of text.matchAll(/\b(transition|animation)\s*:\s*([^;]+);/g)) {
    out.push({ prop: m[1], value: m[2].trim() });
  }
  return out;
}

/** El nombre del @keyframes que consume una declaración animation. */
function animationNameOf(body: string): string {
  const value = body.match(/animation\s*:\s*([^;]+);/)?.[1]?.trim() ?? "";
  return value.split(/\s+/)[0] ?? "";
}

function keyframesDefined(name: string): boolean {
  return name !== "" && new RegExp(`@keyframes\\s+${name}\\b`).test(cssBare);
}

describe("stylesheetGuard · las transiciones selladas de §7.3 (hueco C-1)", () => {
  const rules = rulesBySelector(css);

  it("caso 1 · los tokens de movimiento viven una sola vez en :root, con su valor sellado, y la noche no los redefine", () => {
    const root = themeTokens(rules.get(":root") ?? "");
    const night = themeTokens(rules.get(':root[data-theme="night"]') ?? "");
    const sealed: Array<[string, string]> = [
      ["--motion-hover", "120ms"],
      ["--motion-surface", "200ms"],
      ["--motion-ceiling", "240ms"],
      ["--motion-curve", "ease-out"],
    ];
    for (const [token, value] of sealed) {
      expect(root.get(token), token).toBe(value);
      expect(
        [...cssBare.matchAll(new RegExp(`${token}\\s*:`, "g"))].length,
        `${token} definido una sola vez`,
      ).toBe(1);
      expect(night.has(token), `${token} sin redefinición de noche`).toBe(false);
    }
  });

  it("caso 2 · toda transición viva usa los tokens de duración y la curva única, sin tiempos ni curvas literales", () => {
    const decls = motionDecls(cssLive).filter((d) => d.prop === "transition");
    expect(decls.length).toBeGreaterThan(0);
    const offenders: string[] = [];
    for (const d of decls) {
      // Un apagado (`none`) no lleva duración ni curva: es la
      // familia de supresiones, no una transición que mueva.
      if (d.value.replace(/!important/g, "").trim() === "none") continue;
      if (/\d+(?:\.\d+)?\s*(ms|s)\b/.test(d.value)) offenders.push(`tiempo literal: ${d.value}`);
      if (d.value.includes("cubic-bezier")) offenders.push(`cubic-bezier: ${d.value}`);
      if (!d.value.includes("var(--motion-curve)")) offenders.push(`sin la curva única: ${d.value}`);
      if (!d.value.includes("var(--motion-hover)") && !d.value.includes("var(--motion-surface)")) {
        offenders.push(`sin token de duración: ${d.value}`);
      }
      const bare = d.value.replace(/var\(--motion-curve\)/g, "");
      if (/\b(ease-in-out|ease-in|ease-out|ease|linear)\b/.test(bare)) {
        offenders.push(`curva literal: ${d.value}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("caso 3 · ninguna transición cuelga del universal ni de html/body, y ninguna usa la propiedad all", () => {
    const offenders: string[] = [];
    for (const r of allRules(cssLive)) {
      if (!/\btransition\s*:/.test(r.body)) continue;
      for (const sel of r.selectors) {
        if (sel === "*" || sel === "html" || sel === "body") offenders.push(`selector prohibido: ${sel}`);
      }
      for (const d of motionDecls(r.body)) {
        if (d.prop !== "transition") continue;
        for (const part of d.value.split(",")) {
          const first = part.replace(/!important/g, "").trim().split(/\s+/)[0];
          if (first === "all") offenders.push(`propiedad all: ${d.value}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("caso 4 · ninguna duración de transición o animación pasa del techo de 240 ms (exento el pulso sellado de 1,2 s)", () => {
    const offenders: string[] = [];
    for (const d of motionDecls(cssLive)) {
      // El pulso es el único movimiento continuo sellado y no
      // es una transición: su ciclo de 1,2 s queda exento aquí.
      if (d.value.includes("nido-pulse")) continue;
      for (const m of d.value.matchAll(/(\d+(?:\.\d+)?)(ms|s)\b/g)) {
        const ms = m[2] === "s" ? parseFloat(m[1]) * 1000 : parseFloat(m[1]);
        if (ms > 240) offenders.push(`${d.prop}: ${d.value}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("caso 5 · el conjunto de hover consume --motion-hover y la curva en su regla base", () => {
    const hoverSet = [
      ".nav-item",
      ".recent-item",
      ".btn",
      ".source-chip",
      ".idea-chip",
      ".palette-item",
      ".chip-toggle",
      ".lib-docs-item",
      ".export-menu button",
    ];
    for (const sel of hoverSet) {
      const body = rules.get(sel) ?? "";
      expect(body, sel).toContain("transition");
      expect(body, sel).toContain("var(--motion-hover)");
      expect(body, sel).toContain("var(--motion-curve)");
    }
  });

  it("caso 6 · el panel consume el movimiento de superficie al entrar y al salir", () => {
    const panel = rules.get(".sources-panel") ?? "";
    expect(panel).toContain("animation:");
    expect(panel).toContain("var(--motion-surface)");
    expect(panel).toContain("var(--motion-curve)");
    expect(keyframesDefined(animationNameOf(panel)), "el @keyframes de entrada del panel existe").toBe(true);
    const leaving = rules.get(".sources-panel.leaving") ?? "";
    expect(leaving).toContain("var(--motion-surface)");
    expect(leaving).toContain("var(--motion-curve)");
  });

  it("caso 7 · la barra consume el movimiento de superficie en su ancho y la hoja suprime la transición durante el arrastre", () => {
    const sidebar = rules.get(".sidebar") ?? "";
    expect(sidebar).toMatch(/transition\s*:[^;]*\bwidth\b/);
    expect(sidebar).toContain("var(--motion-surface)");
    expect(sidebar).toContain("var(--motion-curve)");
    const suppression = allRules(cssLive).some(
      (r) =>
        r.selectors.some((s) => s.includes("dragging-sidebar") && s.includes(".sidebar")) &&
        /transition\s*:\s*none/.test(r.body),
    );
    expect(suppression, "la supresión bajo la clase de arrastre").toBe(true);
  });

  it("caso 8 · el botón de ir al final consume el movimiento de superficie y tiene su estado oculto", () => {
    const goEnd = rules.get(".go-end") ?? "";
    expect(goEnd).toContain("transition");
    expect(goEnd).toContain("opacity");
    expect(goEnd).toContain("transform");
    expect(goEnd).toContain("var(--motion-surface)");
    expect(goEnd).toContain("var(--motion-curve)");
    const hidden = rules.get(".go-end.is-hidden") ?? "";
    expect(hidden).toMatch(/opacity\s*:\s*0/);
    expect(hidden).toContain("pointer-events: none");
  });

  it("caso 9 · el velo y sus dos hojas consumen el movimiento de superficie sobre sus @keyframes", () => {
    for (const sel of [".palette-veil", ".palette", ".shortcut-sheet"]) {
      const body = rules.get(sel) ?? "";
      expect(body, sel).toContain("animation:");
      expect(body, sel).toContain("var(--motion-surface)");
      expect(body, sel).toContain("var(--motion-curve)");
      expect(keyframesDefined(animationNameOf(body)), `el @keyframes de ${sel} existe`).toBe(true);
    }
  });

  it("caso 10 · la fila que sale al confirmar el borrado consume el movimiento de superficie", () => {
    const leaving = rules.get(".recent-item.leaving") ?? "";
    expect(leaving).toContain("opacity");
    expect(leaving).toContain("var(--motion-surface)");
    expect(leaving).toContain("var(--motion-curve)");
  });

  it("caso 11 · con movimiento reducido todo muere entero: transiciones y el pulso en sus dos consumidores", () => {
    expect(reducedBlock).toContain("transition: none !important");
    const reducedRules = allRules(reducedBlock);
    for (const sel of [".phase-dots span", ".send-box.voice.on"]) {
      const stopped = reducedRules.some(
        (r) => r.selectors.includes(sel) && /animation\s*:\s*none/.test(r.body),
      );
      expect(stopped, `el pulso detenido en ${sel}`).toBe(true);
    }
  });

  it("caso 12 · el cambio de tema seco tiene su supresión en la hoja", () => {
    const suppression = allRules(cssLive).some(
      (r) =>
        r.selectors.some((s) => s.includes("theme-switching")) &&
        /transition\s*:\s*none\s*!important/.test(r.body),
    );
    expect(suppression, "la supresión bajo la clase de cambio de tema").toBe(true);
  });

  it("caso 13 · el cierre del panel pasa por el estado de salida antes de vaciar, y el aside compone su clase con él", () => {
    const close = appTsxSource.slice(
      appTsxSource.indexOf("const closeSplitSurface"),
      appTsxSource.indexOf("const [noModelTurn"),
    );
    const setLeaving = close.indexOf("setSplitLeaving(true)");
    const emptying = close.indexOf("setSplit(closeSplit(split))");
    expect(setLeaving, "el estado de cierre se fija en closeSplitSurface").toBeGreaterThanOrEqual(0);
    expect(setLeaving, "el estado de cierre precede al vaciado").toBeLessThan(emptying);
    const aside = appTsxSource.match(/className=\{`sources-panel[^`]*`\}/)?.[0] ?? "";
    expect(aside, "el aside compone su clase con el estado de salida").toContain("leaving");
  });

  it("caso 14 · el arrastre de la barra aplica la supresión al bajar el ratón y la retira al soltar", () => {
    const drag = appTsxSource.slice(
      appTsxSource.indexOf("const onResizeDown"),
      appTsxSource.indexOf("if (collapsed)"),
    );
    expect(drag).toContain('classList.add("dragging-sidebar")');
    const removeAt = drag.indexOf('classList.remove("dragging-sidebar")');
    expect(removeAt, "la clase de arrastre se retira").toBeGreaterThanOrEqual(0);
    expect(removeAt, "la retirada cuelga del mismo up que retira los escuchadores").toBeGreaterThan(
      drag.indexOf("const up"),
    );
  });

  it("caso 15 · el cambio de tema aplica la supresión antes de fijar data-theme y la retira tras el pintado", () => {
    const themeAt = appTsxSource.indexOf('root.dataset.theme = "night"');
    expect(themeAt).toBeGreaterThan(0);
    expect(
      appTsxSource.slice(Math.max(0, themeAt - 800), themeAt),
      "la clase de cambio de tema se añade antes de fijar el tema",
    ).toContain('classList.add("theme-switching")');
    expect(
      appTsxSource.slice(themeAt, themeAt + 1600),
      "la clase de cambio de tema se retira tras el pintado",
    ).toContain('classList.remove("theme-switching")');
  });

  it("caso 16 · el botón de ir al final queda montado y su clase se compone con el estado", () => {
    const goAt = appTsxSource.indexOf("className={`go-end");
    expect(goAt, "el botón se pinta con su clase compuesta").toBeGreaterThan(0);
    expect(appTsxSource.slice(goAt, goAt + 120)).toContain("is-hidden");
    expect(
      appTsxSource.slice(Math.max(0, goAt - 200), goAt),
      "su pintado ya no cuelga de showGoEnd &&",
    ).not.toContain("showGoEnd &&");
  });
});

// ------------------------------------------------------------------
// El régimen estrecho (UI-16, DISENO-PC §8.1): las tres
// guardas de la tanda sobre el corte de 799. La familia
// que cobran: el régimen es cascada y composición — si
// el corte se mueve antes del de 1199, la forma media
// gana en la banda y el estrecho nace muerto sin que
// ninguna foto lo note; si dentro del corte nace un
// token, el régimen deja de ser composición y pasa a
// ser un tercer tema; y si una clase del régimen se
// usa sin selector, pinta como si no estuviera, que es
// la clase entera que esta guarda nació para impedir.
// El comportamiento del cajón lo cobra su contrato
// (narrowRegime.contract.test.ts); aquí, la hoja.
// ------------------------------------------------------------------

/** Un bloque @media entero, con su cierre cobrado por llaves. */
function mediaBlockOf(text: string, query: string): string {
  const start = text.indexOf(query);
  if (start < 0) return "";
  let depth = 0;
  for (let j = text.indexOf("{", start); j < text.length; j++) {
    if (text[j] === "{") depth++;
    else if (text[j] === "}") {
      depth--;
      if (depth === 0) return text.slice(start, j + 1);
    }
  }
  return "";
}

describe("stylesheetGuard · el régimen estrecho de UI-16", () => {
  const narrowBlock = mediaBlockOf(cssBare, "@media (max-width: 799px)");

  it("caso 17 · el orden de cortes, cobrado: el de 1199 va antes que el de 799 en la hoja", () => {
    const mediumAt = cssBare.indexOf("@media (max-width: 1199px)");
    const narrowAt = cssBare.indexOf("@media (max-width: 799px)");
    expect(mediumAt, "el corte de 1199 existe").toBeGreaterThanOrEqual(0);
    expect(narrowAt, "el corte de 799 existe").toBeGreaterThan(mediumAt);
  });

  it("caso 18 · composición, no tema: dentro del bloque estrecho no se define ni se redefine ningún token", () => {
    expect(narrowBlock, "el bloque estrecho existe").not.toBe("");
    const defined = [...narrowBlock.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]);
    expect(defined).toEqual([]);
  });

  it("caso 19 · las clases del régimen están en la biyección vigente y cobran su selector", () => {
    const used = usedClassTokens(tsxSources);
    const selectors = selectorClassTokens(css);
    for (const cls of ["narrow-bar", "narrow-toggle", "drawer-veil", "sidebar-collapse"]) {
      expect(used.has(cls), `${cls} se usa en el renderizador`).toBe(true);
      expect(selectors.has(cls), `${cls} tiene su selector en la hoja`).toBe(true);
    }
    // drawer-open se compone con el estado en la clase
    // del aside (una expresión: el caso dinámico que el
    // extractor declara no enumerable), así que su uso
    // se cobra sobre el texto del renderizador y su
    // selector sobre la hoja, como los demás.
    expect(appTsxSource, "drawer-open se compone en el aside").toContain('" drawer-open"');
    expect(selectors.has("drawer-open"), "drawer-open tiene su selector en la hoja").toBe(true);
  });
});
