/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común, resto de vistas (2026-12-12): la evaluación, el Acerca de y la
 * paleta de órdenes usan los botones del kit con icono y clases en vez de
 * estilos sueltos. El aviso breve de la raíz lleva la cara del kit (la
 * pastilla .k-toast) y el icono de cerrar del juego en vez de una equis
 * escrita. Contrato sobre la fuente, como el resto de vistas de PC.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const evaluation = read("app/src/App/EvaluationView.tsx");
const about = read("app/src/App/AboutTab.tsx");
const palette = read("app/src/App/Palette.tsx");
const shared = read("app/src/App/appShared.tsx");
const css = read("app/src/index.css");

describe("resto de vistas con el kit", () => {
  it("evaluación, Acerca de y paleta no llevan estilos en línea", () => {
    for (const [name, src] of [["evaluación", evaluation], ["acerca de", about], ["paleta", palette]] as const) {
      expect(src, name).not.toContain("style={{");
    }
  });

  it("los botones de acción son del kit, con icono", () => {
    expect(evaluation).not.toContain('className="btn');
    expect(about).not.toContain('className="btn');
    expect(palette).not.toContain('className="btn');
    expect(evaluation).toContain('icon="play"');
    expect(evaluation).toContain("loading={benchBusy}");
    expect(evaluation).toContain('label={P("evalBenchStop")} icon="stop"');
    expect(about).toContain('label={P("updatesCheck")} icon="refresh"');
    expect(about).toContain('label={A("reportOpen")} icon="external"');
    expect(palette).toContain('label={P("goToWrite")}');
  });

  it("los selectores de enrutado siguen marcando su estado", () => {
    expect(evaluation).toContain('aria-pressed={(boot.routingPreset ?? "balanced") === preset}');
  });

  it("el aviso breve tiene la cara del kit y cierra con el icono", () => {
    const host = shared.slice(shared.indexOf("export function ToastHost"), shared.indexOf("export function lookup"));
    expect(host).toContain('<div className="k-toast">');
    expect(host).toContain('<Icon name="close" size={16} />');
    expect(host).not.toContain("×");
    expect(host).toContain('aria-label={P("toastDismiss")}');
    expect(css).not.toContain("background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: 10px");
  });

  it("las clases nuevas existen en la hoja", () => {
    expect(css).toContain("\n.card-centered {");
    expect(css).toContain("\n.mono-box.pre-wrap {");
  });
});
