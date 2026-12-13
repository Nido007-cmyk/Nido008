/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común · el kit de PC (app/src/kit). Guardas:
 * 1. Cada clase k-* que usa un componente tiene su regla en kit.css, y
 *    las clases que se arman con una variante tienen todas sus variantes.
 * 2. kit.css solo usa variables que existen en index.css (tokens).
 * 3. La altura táctil sale de --touch-target y en estrecho de
 *    --touch-target-narrow; el foco usa --focus-ring; hay bloque de
 *    movimiento reducido.
 * 4. Los mismos nombres de pieza que el kit del móvil.
 * 5. El botón de icono exige su nombre y lo da a aria-label y title.
 * 6. La lógica pura (teclas del segmentado, progreso) hace lo que dice.
 * 7. index.tsx carga la hoja del kit.
 * 8. Aviso y peligro van sobre sus fondos suaves y el dorado no se usa
 *    como color de texto.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { nextSegment, clampProgress } from "../../app/src/kit/logic.js";

const KIT = new URL("../../app/src/kit/", import.meta.url);
const tsx = readdirSync(KIT).filter((f) => f.endsWith(".tsx"));
const src = (f: string) => readFileSync(new URL(f, KIT), "utf8");
const css = src("kit.css");
const indexCss = readFileSync(new URL("../../app/src/index.css", import.meta.url), "utf8");

const VARIANTS: Record<string, string[]> = {
  "k-btn-": ["primary", "secondary", "tertiary", "danger"],
  "k-card-": ["flat", "raised", "warning"],
  "k-pill-": ["neutral", "ok", "warning", "danger"],
  "k-banner-": ["info", "warning", "danger"],
  "k-toast-": ["info", "success", "error"],
};

describe("UI común · kit de PC", () => {
  it("cada clase k-* usada tiene su regla en kit.css", () => {
    const used = new Set<string>();
    for (const f of tsx) for (const m of src(f).matchAll(/\bk-[a-z0-9-]*[a-z0-9]\b/g)) used.add(m[0]);
    const missing = [...used].filter((c) => !new RegExp(`\\.${c}(?![a-z0-9-])`).test(css));
    expect(missing).toEqual([]);
  });

  it("las clases con variante tienen una regla por variante", () => {
    for (const [prefix, list] of Object.entries(VARIANTS)) {
      for (const v of list) {
        const cls = `${prefix}${v}`;
        if (cls === "k-card-flat" || cls === "k-toast-info") continue; // la base ya es la variante plana
        expect(css, cls).toMatch(new RegExp(`\\.${cls}(?![a-z0-9-])`));
      }
    }
  });

  it("kit.css solo usa variables que existen", () => {
    const defined = new Set([...indexCss.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
    const used = new Set([...css.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]));
    expect([...used].filter((v) => !defined.has(v))).toEqual([]);
  });

  it("altura táctil, foco y movimiento reducido", () => {
    expect(css).toContain("min-height: var(--touch-target)");
    expect(css).toMatch(/@media \(max-width: 799px\)[\s\S]*var\(--touch-target-narrow\)/);
    expect(css).toContain("outline: 2px solid var(--focus-ring)");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });

  it("aviso y peligro sobre sus fondos suaves; el dorado nunca es texto", () => {
    for (const cls of ["k-card-warning", "k-pill-warning", "k-banner-warning"]) expect(css, cls).toMatch(new RegExp(`\\.${cls} \\{[^}]*var\\(--warning-soft\\)`));
    for (const cls of ["k-pill-danger", "k-banner-danger"]) expect(css, cls).toMatch(new RegExp(`\\.${cls} \\{[^}]*var\\(--danger-soft\\)`));
    expect(css).not.toMatch(/(?:^|[;{\s])color:\s*var\(--gold\)/m);
  });

  it("mismas piezas que el kit del móvil", () => {
    const index = src("index.ts");
    for (const name of [
      "Button", "IconButton", "TopBar", "SegmentedControl", "Card", "ListRow", "SectionHeader", "TextField",
      "Switch", "Checkbox", "Chip", "StatusPill", "Banner", "Dialog", "Sheet", "Toast", "EmptyState",
      "ProgressBar", "Spinner", "Skeleton",
    ]) {
      expect(index, name).toMatch(new RegExp(`export \\{[^}]*\\b${name}\\b`));
    }
  });

  it("el botón de icono exige su nombre accesible", () => {
    const s = src("IconButton.tsx");
    expect(s).toMatch(/\blabel: string;/);
    expect(s).toContain("aria-label={label}");
    expect(s).toContain("title={label}");
  });

  it("teclas del segmentado y progreso", () => {
    expect(nextSegment(3, 2, "ArrowRight")).toBe(0);
    expect(nextSegment(3, 0, "ArrowLeft")).toBe(2);
    expect(nextSegment(3, 1, "Home")).toBe(0);
    expect(nextSegment(3, 1, "End")).toBe(2);
    expect(nextSegment(3, 1, "a")).toBe(1);
    expect(nextSegment(0, 0, "ArrowRight")).toBe(0);
    expect(clampProgress(1.4)).toBe(1);
    expect(clampProgress(-1)).toBe(0);
    expect(clampProgress(Number.NaN)).toBe(0);
    expect(clampProgress(0.25)).toBe(0.25);
  });

  it("index.tsx carga la hoja del kit", () => {
    const idx = readFileSync(new URL("../../app/src/index.tsx", import.meta.url), "utf8");
    expect(idx).toContain('import "./kit/kit.css";');
  });
});
