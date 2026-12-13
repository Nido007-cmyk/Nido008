/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común, grupo de la biblioteca (2026-12-12): la Biblioteca, el lector
 * de guías, los documentos personales y Aprender usan los botones del kit
 * y clases en vez de estilos sueltos. El botón de volver de Aprender sigue
 * siendo «button.btn» porque el banco de pruebas vuelve por él, y las
 * lecciones siguen siendo «button.row-line» dentro de una «.card».
 * Contrato sobre la fuente, como el resto de vistas de PC.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const src = read("app/src/App/LibraryView.tsx");
const css = read("app/src/index.css");
const bench = read("app/electron/bench.ts");

const rule = (selector: string) => {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
};

describe("biblioteca con el kit", () => {
  it("sin estilos sueltos", () => {
    expect(src).not.toContain("style={{");
    expect(rule(".guide-body")).toContain("white-space: pre-wrap");
    expect(rule(".lib-note-failed")).toContain("color: var(--danger-text)");
  });

  it("abrir, volver y las acciones de los documentos usan el botón del kit con icono", () => {
    expect(src).toContain('<Button label={G("open")} icon="library" variant="secondary"');
    expect(src.match(/<Button label=\{G\("back"\)\} icon="back" variant="tertiary"/g)?.length).toBe(2);
    expect(src).toContain('<Button label={P("libDocsExport")} icon="download" variant="secondary"');
    expect(src).toContain('icon={selected.active ? "eye-off" : "eye"}');
    expect(src).toContain('<Button label={P("libDocsDelete")} icon="delete" variant="danger" onClick={doDelete} />');
    expect(src).not.toContain('className="btn danger"');
    expect(src).not.toContain('className="btn primary"');
  });

  it("Aprender enseña su progreso en barra y las lecciones vistas con su marca", () => {
    expect(src).toContain('<progress className="learn-progress" max={total} value={done}');
    expect(src).toContain('<Icon name="check" size={14} /> {guide.seen}');
    expect(rule("button.row-line")).toContain("min-height: 44px");
  });

  it("el banco de pruebas sigue encontrando Aprender", () => {
    expect(bench).toContain('learn?.querySelector("button.btn")');
    expect(src).toContain('<button className="btn learn-back"');
    expect(src).toContain('className="row-line" onClick={() => openLesson(m.id, lesson.id)}');
  });
});
