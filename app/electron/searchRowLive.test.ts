/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * searchRowLive.test.ts — la batería de superficie de la
 * tanda A-U4 (piezas 4 y M-1 de la forma D): la fila del
 * modelo de búsqueda en la sección de Modelos. Hoy la fila
 * es una línea de solo lectura («no descargado» y nada
 * más): sin gesto para bajar el fichero que la
 * importación degradada pide, sin el veredicto de ajuste
 * que la pieza M-1 cobra pintado ANTES de descargar
 * (dirimido contra el móvil en PREP-CURA-AU4 §2: su fila
 * de embeddings tampoco lo enseña; el espejo nace para la
 * siguiente versión del móvil) y sin el error por su
 * clase localizada (el hueco nº 3 de rivales, cobrado y
 * cubierto por esta misma fila).
 *
 * Lo que esta batería cobra, sobre el corte de ModelsTab
 * en App.tsx leído como texto (la forma de
 * memorySettingsLive.test.ts):
 *   · la fila trae el juego reducido de transferencia
 *     (Descargar / Reintentar / Continuar / Descartar /
 *     Pausar) tras una función propia, y ningún control
 *     de «Usar» ni de elección bge/e5 en el bloque de
 *     búsqueda: el conmutador de embeddings queda dormido
 *     en su módulo y la fila jamás lo despierta;
 *   · la fila pinta la insignia de ajuste con su fitText,
 *     el error por errorText y la pista de progreso, y su
 *     fuente es la lista del gestor (el montaje pide
 *     pull(true) y pull(false)), no la del bootstrap;
 *   · el freno de M-1: con el ajuste en rojo, los gestos
 *     que inician transferencia nacen desactivados (el
 *     aviso es la propia letra del veredicto en la
 *     insignia); Descartar no se frena, porque libera.
 *
 * Nacimiento esperado: los tres casos rojos (la fila no
 * trae contenedor de acción, ni veredicto, ni gesto que
 * desactivar).
 *
 * Sucesión (tanda del rojo de modelos, paso 3 · CM-1):
 * esta batería se re-apunta a la forma nueva del freno.
 * Con la fuente del rojo en la tarjeta, el freno de
 * M-1 cobra solo el rojo de aparato
 * (`m.fit === "red" && m.redSource !== "moment"`: en
 * rojo de momento el botón vive, porque reanudar es
 * el remedio) y la insignia parte su letra por la
 * fuente (`fitText(m.fit, m.redSource, P)`). Los
 * casos no cambian de número ni de sustancia: la
 * fila, su juego reducido y su freno, ahora selectivo
 * por la fuente como en el móvil desde la 0.1.116.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appSrc = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src", "App", "App.tsx"),
  "utf8",
);

function cut(src: string, from: string, to: string): string {
  const a = src.indexOf(from);
  const b = to === "" ? -1 : src.indexOf(to, a + from.length);
  return a === -1 ? "" : src.slice(a, b === -1 ? undefined : b);
}

const tab = cut(appSrc, "function ModelsTab", "\nfunction ");
const searchBlock = cut(tab, 'P("searchNote")', "{detail &&");
const searchFn = cut(tab, "const searchActionButton", "const actionButton");

describe("A-U4 · la fila del modelo de búsqueda en Modelos (piezas 4 y M-1)", () => {
  it("caso 9 · la fila trae el juego reducido de transferencia y ningún control de «Usar» ni de elección bge/e5", () => {
    // La fila invoca su función de acción propia…
    expect(searchBlock).toContain("{searchActionButton(m)}");
    // …con los gestos de transferencia del gestor, en la
    // forma de la casa (los manejadores van por id y la
    // pausa es la llamada del puente)…
    expect(searchFn).toContain("void download(m.id)");
    expect(searchFn).toContain("void discard(m.id)");
    expect(searchFn).toContain("modelDownloadPause(m.id)");
    // …y ninguno de «Usar»: ni la etiqueta del gesto de
    // residencia de los LLM ni la carga directa del motor.
    expect(searchFn).not.toContain("actionUse");
    expect(searchFn).not.toContain("void load(");
    // El bloque de búsqueda no hereda el botón de los LLM
    // ni el interruptor de elección de embeddings: la fila
    // sirve a la entrada activa, y el conmutador sigue
    // dormido en su módulo, sin llamador nuevo.
    expect(searchBlock).not.toContain("{actionButton(m)}");
    expect(searchBlock).not.toContain('type="radio"');
    expect(searchBlock).not.toContain("activeEmbeddingOptions");
  });

  it("caso 10 · la fila pinta el veredicto de ajuste, el error por su clase y la pista de progreso, desde la lista del gestor", () => {
    // La insignia con el fit de su tarjeta y su letra
    // localizada, como en las filas de LLM.
    expect(searchBlock).toContain("fit-badge fit-${m.fit}");
    expect(searchBlock).toContain("fitText(m.fit, m.redSource, P)");
    // El error por errorText: la clase localizada, no un
    // mensaje crudo (el hueco nº 3 de rivales, cobrado).
    expect(searchBlock).toContain("errorText(m.error)");
    // La pista de progreso de la transferencia.
    expect(searchBlock).toContain("m.transfer");
    // La fuente de la fila es la lista del gestor: el
    // montaje de la pestaña pide la foto ligera y la
    // entera (pull(true) y pull(false)), no la del
    // bootstrap.
    expect(tab).toContain("pull(true)");
    expect(tab).toContain("pull(false)");
    expect(searchBlock).toContain("search.map((m)");
  });

  it("caso 11 · el freno de M-1: con el ajuste en rojo de aparato, los gestos que inician transferencia nacen desactivados", () => {
    // La condición sobre el fit de la propia tarjeta se
    // define una sola vez, en el freno de la función, y
    // desde la tanda del rojo cobra la fuente: solo el
    // rojo de aparato frena…
    const condition = searchFn.match(/m\.fit === "red"/g) ?? [];
    expect(condition).toHaveLength(1);
    expect(searchFn).toContain('const brake = disabled || (m.fit === "red" && m.redSource !== "moment")');
    // …y los cuatro gestos que inician transferencia
    // (Descargar, Reintentar, Volver a descargar y
    // Continuar) nacen con el freno puesto. Descartar y
    // Pausar no lo llevan: uno libera espacio y el otro
    // detiene una transferencia ya en curso.
    const braked = searchFn.match(/disabled=\{brake\}/g) ?? [];
    expect(braked).toHaveLength(4);
  });
});
