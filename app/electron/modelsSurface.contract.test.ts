/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI A (paso 16) — los contratos de la superficie de
 * modelos: lo que el renderizador pinta y cómo, cobrado
 * sobre la fuente y la hoja de estilos (la forma de la
 * casa para la vista, que no tiene arnés DOM:
 * `panelFocus.contract.test.ts`, `modelRedSurface`).
 *
 * Gobierno: estudios/PREP-UI-TANDAS.md §TANDA A. Este
 * fichero nace con UI-4 (+3 casos) y crece en su propia
 * tanda: UI-1 suma +2 y UI-6 +4, en sus pasos.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";

const appSrc = readAppSource();
const cssSrc = readFileSync(
  path.join(process.cwd(), "app", "src", "index.css"),
  "utf8",
);

function cut(src: string, from: string, to: string): string {
  const a = src.indexOf(from);
  expect(a, `ancla no encontrada: ${from}`).toBeGreaterThanOrEqual(0);
  const b = to === "" ? -1 : indexOfTopLevel(src, to, a + from.length);
  return src.slice(a, b === -1 ? undefined : b);
}

const modelsTab = cut(appSrc, "function ModelsTab", "\nfunction ");
const searchFn = cut(modelsTab, "const searchActionButton", "const actionButton");
const actionFn = cut(modelsTab, "const actionButton", "\n  return (");
const detailCard = cut(modelsTab, "{detail && (", "{loadError && (");
const count = (haystack: string, needle: string): number =>
  haystack.split(needle).length - 1;

describe("UI A · contratos de la superficie de modelos", () => {
  it("UI-4 · la ficha pinta el borrado solo en los tres estados con fichero (R)", () => {
    // La puerta de estados, nombrada una sola vez: los
    // tres con fichero completo en disco. partial/paused
    // conservan su descarte y downloading su pausa.
    expect(modelsTab).toContain(
      'm.state === "on-disk" || m.state === "active" || m.state === "mismatch"',
    );
    // La ficha lo cobra por esa puerta y por el bloque
    // compartido, y en ningún otro sitio: el bloque nace
    // una vez y lo llaman la ficha y la fila de búsqueda;
    // la fila de conversación (actionButton) no lo toca.
    expect(detailCard).toContain("hasFileOnDisk(detail)");
    expect(detailCard).toContain("deleteBlock(detail)");
    expect(count(modelsTab, "deleteBlock(m)")).toBe(2);
    expect(count(modelsTab, "deleteBlock(detail)")).toBe(1);
    expect(actionFn).not.toContain("deleteBlock");
    // Ni la fila de búsqueda lo ofrece en los estados de
    // transferencia a medias: su tramo paused/partial
    // sigue siendo Continuar + Descartar, sin borrado.
    const pausedBlock = cut(searchFn, 'case "paused":', 'case "checking":');
    expect(pausedBlock).not.toContain("deleteBlock");
  });

  it("UI-4 · la confirmación nombra el GB exacto y la línea del residente sale solo si lo es (R)", () => {
    const block = cut(modelsTab, "const deleteBlock", "const searchActionButton");
    // El GB exacto del modelo, con la forma de la
    // superficie: gb() sobre sus bytes contados.
    expect(block).toContain('fill(P("deleteDiskWarn"), { gb: gb(m.sizeBytes) })');
    // La línea de «es el modelo en uso» solo existe tras
    // la guarda del residente, y una sola vez en la vista.
    expect(block).toContain("m.resident &&");
    expect(block).toContain('P("deleteDiskFreesResident")');
    expect(count(appSrc, "deleteDiskFreesResident")).toBe(1);
    // El armado es en su sitio: un estado propio de la
    // pestaña y el botón que se arma con su clave.
    expect(modelsTab).toContain("confirmDeleteModel");
    expect(block).toContain('P("actionDeleteDisk")');
    expect(block).toContain('P("deleteDiskConfirm")');
  });

  it("UI-4 · la fila del modelo de búsqueda ofrece la misma acción por el mismo manejador (R)", () => {
    // Los dos estados que hoy no devolvían nada ganan la
    // acción, y mismatch la suma a la suya: el bloque es
    // el mismo de la ficha.
    expect(searchFn).toContain('case "on-disk":');
    expect(searchFn).toContain('case "active":');
    expect(searchFn).toContain("deleteBlock(m)");
    // Un solo manejador y una sola llamada al puente en
    // toda la vista: las dos superficies son el mismo gesto.
    expect(modelsTab).toContain("const deleteInstalled = async");
    expect(count(appSrc, "window.nido.modelDelete(")).toBe(1);
    // Y tras el borrado la barra cobra el disco
    // recuperado: el refresco del bootstrap acompaña a la
    // foto del gestor, como en la carga.
    const handler = cut(modelsTab, "const deleteInstalled = async", "const load = async");
    expect(handler).toContain("applyModels(r, seq)");
    expect(handler).toContain("void refresh()");
    // El rechazo vive en su línea llana con su clave, en
    // el propio bloque del gesto.
    expect(handler).toContain('P("deleteDiskFailed")');
  });

  it("UI-1 · las barras pintan la línea desde el mismo ayudante (R)", () => {
    // Un solo ayudante para las dos barras: ningún sitio
    // calcula su tasa por su cuenta, y el módulo se
    // invoca una sola vez en la vista, dentro de él.
    // La tercera barra, la de los modelos de foto (preguntar
    // sobre fotos), usa el mismo ayudante: 3 líneas, 6 llamadas.
    expect(count(modelsTab, 'className="progress-rate"')).toBe(3);
    expect(count(modelsTab, "rateLine(m)")).toBe(6);
    expect(count(appSrc, "rateFromSamples(")).toBe(1);
    expect(appSrc).toContain('from "./downloadRate.ts"');
    // La hoja cobra la línea junto a la del progreso.
    expect(cssSrc).toContain(".progress-rate");
  });

  it("UI-1 · la línea nace guardada por tasa no nula: sin tasa no hay línea ni cero de relleno (R)", () => {
    const helper = cut(modelsTab, "const rateLine", "const deleteBlock");
    expect(helper).toContain("if (!r) return null;");
    // El registro de muestras lee la foto, no la altera:
    // se alimenta en un efecto sobre la foto vigente.
    expect(modelsTab).toContain("rateSamples");
    // Ningún cero inventado en la superficie: la fuente
    // no contiene la tasa de relleno.
    expect(appSrc).not.toContain("0,0 MB/s");
  });

  it("UI-6 · la envoltura existe: lista y ficha viven dentro de .models-grid (R)", () => {
    const view = cut(appSrc, "function ModelsView", "function ModelsTab");
    expect(view).toContain('className="view-column models-column"');
    // La rejilla envuelve la tarjeta de la lista y la
    // ficha; la cabecera de la máquina queda antes y la
    // tarjeta de error de carga después, fuera de ella.
    const grid = cut(modelsTab, '<div className="models-grid">', "{loadError && (");
    expect(grid).toContain('P("models")');
    expect(grid).toContain("{detail && (");
    expect(grid).toContain('className="card model-detail"');
    expect(modelsTab.indexOf('P("machineTitle")')).toBeLessThan(
      modelsTab.indexOf('<div className="models-grid">'),
    );
  });

  it("UI-6 · el régimen ancho cobra la forma: columna ensanchada, rejilla y ficha fija (R)", () => {
    // Los bloques de régimen ancho de la hoja, cortados
    // por conteo de llaves desde cada @media de 1200px.
    let wide = "";
    let idx = 0;
    for (;;) {
      const at = cssSrc.indexOf("@media (min-width: 1200px)", idx);
      if (at === -1) break;
      let depth = 0;
      let end = at;
      for (; end < cssSrc.length; end++) {
        if (cssSrc[end] === "{") depth++;
        else if (cssSrc[end] === "}") {
          depth--;
          if (depth === 0) break;
        }
      }
      wide += cssSrc.slice(at, end + 1);
      idx = end + 1;
    }
    expect(wide).toContain(".models-column { max-width: 1180px; }");
    expect(wide).toContain("grid-template-columns: minmax(0, 1fr) 400px;");
    expect(wide).toContain(".models-grid .model-detail { position: sticky; top: 0; }");
  });

  it("UI-6 · bajo el régimen, la forma de hoy: ninguna regla de rejilla fuera del bloque ancho (V, guarda)", () => {
    // La hoja sin sus bloques de régimen ancho no conoce
    // la rejilla: bajo 1.200 px manda el flujo de hoy.
    let stripped = "";
    let idx = 0;
    for (;;) {
      const at = cssSrc.indexOf("@media (min-width: 1200px)", idx);
      if (at === -1) {
        stripped += cssSrc.slice(idx);
        break;
      }
      stripped += cssSrc.slice(idx, at);
      let depth = 0;
      let end = at;
      for (; end < cssSrc.length; end++) {
        if (cssSrc[end] === "{") depth++;
        else if (cssSrc[end] === "}") {
          depth--;
          if (depth === 0) break;
        }
      }
      idx = end + 1;
    }
    expect(stripped).not.toContain("models-grid");
    expect(stripped).not.toContain("models-column");
  });

  it("UI-6 · una sola ficha: no nace una copia para el régimen ancho que pueda divergir (V, guarda)", () => {
    expect(count(modelsTab, "{detail && (")).toBe(1);
    expect(count(modelsTab, "model-detail")).toBe(1);
  });

  it("F-26 F1 · la ficha pinta la nota localizada y la URL oficial bajo la fila de licencia, como texto que no se abre", () => {
    // Bajo la fila: el bloque de la licencia va después de
    // la fila detailLicense dentro de la ficha.
    const rowAt = detailCard.indexOf('P("detailLicense")');
    const noteAt = detailCard.indexOf("lookupPath(s, detail.licenseNoteKey)");
    expect(rowAt).toBeGreaterThanOrEqual(0);
    expect(noteAt).toBeGreaterThan(rowAt);
    // La URL viaja como texto junto a su etiqueta, y el
    // bloque no abre nada: ningún openExternal en la ficha.
    expect(detailCard).toContain('lookup(s, "licenses", "licenseLink")');
    expect(detailCard).toContain("detail.licenseUrl");
    expect(detailCard).not.toContain("openExternal");
  });

  it("F-26 F2 · la línea «Built with Llama» se pinta solo desde el dato de la tarjeta", () => {
    // La ficha pinta la atribución desde el dato servido,
    // y la cadena no aparece como letra suelta en ninguna
    // región de la superficie: vive en el registro y en
    // el DTO, no en la vista.
    expect(detailCard).toContain("detail.licenseAttribution");
    expect(appSrc).not.toContain("Built with Llama");
  });

  it("F-26 F3 · guarda: el bloque nace tras la puerta de la nota; una permisiva no gana bloque", () => {
    // La pintura de la nota y de la URL vive dentro de la
    // guarda de la clave: sin nota en la tarjeta, la ficha
    // pinta su fila de licencia de siempre y nada más.
    const gateAt = detailCard.indexOf("detail.licenseNoteKey &&");
    const noteAt = detailCard.indexOf("lookupPath(s, detail.licenseNoteKey)");
    expect(gateAt).toBeGreaterThanOrEqual(0);
    expect(noteAt).toBeGreaterThan(gateAt);
  });
});
