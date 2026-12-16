/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común, grupo de agenda y modelos (2026-12-12): la agenda y la vista
 * de modelos usan los botones del kit con icono y clases en vez de estilos
 * sueltos. Guardar un evento o un contacto es el botón principal. La barra
 * de descarga de un modelo se anuncia como barra de progreso con su
 * porcentaje; su ancho es el único estilo en línea que queda, porque
 * depende de los bytes. Contrato sobre la fuente, como el resto de vistas
 * de PC.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const agenda = read("app/src/App/AgendaView.tsx");
const models = read("app/src/App/ModelsView.tsx");
const css = read("app/src/index.css");

const rule = (selector: string) => {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
};

describe("agenda y modelos con el kit", () => {
  it("sin botones .btn nativos", () => {
    for (const src of [agenda, models]) expect(src).not.toMatch(/className="btn[ "]/);
  });

  it("la agenda no lleva estilos sueltos y la rejilla del mes es una clase", () => {
    expect(agenda).not.toContain("style={{");
    expect(agenda).toContain('<div className="month-grid">');
    expect(rule(".month-grid")).toContain("grid-template-columns: repeat(7, 1fr)");
  });

  it("guardar un evento o un contacto es el botón principal, con su carga", () => {
    expect(agenda.match(/label=\{saving \? P\("agendaSaving"\) : AG\("save"\)\} icon="check" loading=\{saving\}/g)?.length).toBe(2);
  });

  it("en modelos solo queda el ancho de la barra, que depende de los bytes", () => {
    const styles = models.match(/style=\{\{/g)?.length ?? 0;
    // Tres barras: la de los modelos de chat, la del modelo de
    // búsqueda y la de los modelos de foto (preguntar sobre fotos).
    expect(styles).toBe(3);
    expect(models.match(/role="progressbar"/g)?.length).toBe(3);
  });

  it("borrar un modelo del disco pide confirmación con el botón de peligro", () => {
    expect(models).toContain('<Button label={P("deleteDiskConfirm")} icon="delete" variant="danger"');
    expect(models).toContain('<Button label={P("actionDeleteDisk")} icon="delete" variant="tertiary" className="danger-text-btn"');
  });

  it("los selectores de fichero ocultos de la agenda usan el atributo hidden", () => {
    expect(agenda.match(/<input\s+hidden\s/g)?.length).toBe(agenda.match(/type="file"/g)?.length);
  });
});
