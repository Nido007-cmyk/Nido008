/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Guarda de la cadena (F-06, segunda auditoría de Claude a PC):
 * ningún comentario ni cadena del árbol puede volver a nombrar a
 * la app de la que este código se separó — ni por su hash de
 * commit, ni por su versión en la forma de adopción, ni por el
 * sintagma que la nombraba. La historia interna de la casa (la
 * cola de adopciones #115-#118-B, los hashes de los repos de la
 * casa, las anécdotas de fallo que cada guarda previene) no es
 * la cadena y se queda; esta batería solo caza la cadena, por
 * construcción: los hashes exigen ser de la lista cerrada, la
 * versión exige la compañía de «adopci» o del sintagma, y el
 * sintagma exige una palabra de dirección en la misma línea.
 * «La referencia» como nombre común (la fecha de referencia, la
 * referencia en memoria, la guía como referencia) no la firma
 * ningún patrón: medido sede a sede en el censo del barrido.
 * Este fichero se excluye a sí mismo del barrido: guarda la
 * lista cerrada como dato.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..");
const APP = join(HERE, "..", "..", "app");
const SELF = join(HERE, "boarChain.contract.test.ts");

const REFERENCE_HASHES = [
  "e66e0c23", "f090410e", "44bb63d0", "4795e282", "8d84f71c",
  "bd43ca90", "0f7ba39c", "53829087", "adfbfb04",
];
const DIRECTION_WORDS = [
  "guarda", "invariante", "pagó", "quitado", "novedades",
  "DrawRequestTest", "estudió", "PR #",
];

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.tsx?$/.test(name)) yield p;
  }
}

function treeFiles(): string[] {
  return [...walk(SRC), ...walk(join(APP, "src")), ...walk(join(APP, "electron"))]
    .filter((p) => p !== SELF);
}

describe("la cadena no vuelve (F-06)", () => {
  it("ningún hash de la lista cerrada aparece en el árbol", () => {
    const hits: string[] = [];
    for (const f of treeFiles()) {
      const text = readFileSync(f, "utf8");
      for (const h of REFERENCE_HASHES) {
        if (text.includes(h)) hits.push(`${relative(SRC, f)}: ${h}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("la versión de la otra app no aparece pegada a una adopción ni al sintagma", () => {
    const hits: string[] = [];
    for (const f of treeFiles()) {
      const text = readFileSync(f, "utf8");
      let idx = text.indexOf("2.1.0");
      while (idx >= 0) {
        const around = text.slice(Math.max(0, idx - 80), idx + 85);
        if (/adopci|la referencia/i.test(around)) hits.push(`${relative(SRC, f)}: …${around.replace(/\s+/g, " ")}…`);
        idx = text.indexOf("2.1.0", idx + 1);
      }
    }
    expect(hits).toEqual([]);
  });

  it("el sintagma no nombra a nadie: sin palabra de dirección en su línea", () => {
    const hits: string[] = [];
    for (const f of treeFiles()) {
      const lines = readFileSync(f, "utf8").split("\n");
      lines.forEach((line, i) => {
        if (!/la referencia/i.test(line)) return;
        if (DIRECTION_WORDS.some((w) => line.includes(w))) hits.push(`${relative(SRC, f)}:${i + 1}`);
        if (/la referencia que la línea móvil estudió|la referencia 2\.1\.0/.test(line)) hits.push(`${relative(SRC, f)}:${i + 1}`);
      });
    }
    expect(hits).toEqual([]);
  });

  it("la palabra prohibida no aparece en comentarios ni cadenas", () => {
    const hits: string[] = [];
    for (const f of treeFiles()) {
      const lines = readFileSync(f, "utf8").split("\n");
      lines.forEach((line, i) => {
        if (/\bboar\b/i.test(line)) hits.push(`${relative(SRC, f)}:${i + 1}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
