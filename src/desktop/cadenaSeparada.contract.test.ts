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
 * Desde la auditoría n.º 3 de Claude a PC (F-05) la lista cerrada se
 * guarda como HUELLAS sha256 y no en claro, igual que
 * heritageTextCensus: los hashes de commit y la palabra prohibida no
 * aparecen escritos en este fichero ni en su nombre. El barrido
 * calcula la huella de cada candidato del texto (cada corrida de 8
 * cifras hexadecimales, cada palabra de 4 letras) y la compara con la
 * lista. Este fichero se excluye a sí mismo del barrido.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..");
const APP = join(HERE, "..", "..", "app");
const SELF = join(HERE, "cadenaSeparada.contract.test.ts");

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
/** Huellas sha256 de los nueve hashes de commit de la lista cerrada. */
const REFERENCE_HASH_PRINTS = new Set([
  "dca3401b825a5dc013c3ac84affd210f9c3a786ccbdb7c99df99d25426525fea",
  "cce9e1a13bffe72842831aa358d31560beb0dfa8f5e3e8f79eb5629b0a02267c",
  "3c29a4cf3acae1d610f6fe3e1f9f0406ea5fd3eaee72c9c1fdf7f3cb8425bc34",
  "53f15889a472b7b5149e425cb411970a799dd6f8cd36f07a6eae12b7ec1b908e",
  "8518e04e2bd33981a36a88f5269fa021bb75490b37284b9ad8322b34fd8b4857",
  "25c7932400640093805b0717aa0d9a6e9c2ecbd1749e08c920330c9167bbffa8",
  "3f9b28fcf3225336a0c6247cfe7a47660193d7cb79969b5ff9a36dbbd0629ed7",
  "6eeb4906377852e6c0a802771e21cd1ee2e93b6ec5ff934cb6c9b35f18919acc",
  "85d4da406e69b20b2117288418868c713ac09290222b5d9c724209f2650218b5",
]);
/** Huella sha256 de la palabra prohibida (en minúsculas). */
const FORBIDDEN_WORD_PRINT = "5d790795330b9003623dd05d7a63e9bd00806273ce3a033ebee49bbaa52f090b";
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
  // La pasada lee el árbol entero buscando hashes: en una máquina
  // lenta supera los 5 s por defecto de vitest sin que nada esté roto
  // (medido en la casa al fusionar las PR #80-#82). Plazo de la prueba.
  it("ningún hash de la lista cerrada aparece en el árbol", { timeout: 120_000 }, () => {
    const hits: string[] = [];
    for (const f of treeFiles()) {
      const text = readFileSync(f, "utf8");
      for (const m of text.matchAll(/[0-9a-f]{8}/gi)) {
        const h = m[0].toLowerCase();
        if (REFERENCE_HASH_PRINTS.has(sha256(h))) hits.push(`${relative(SRC, f)}: huella ${sha256(h).slice(0, 12)}`);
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
        for (const m of line.matchAll(/\b\p{L}{4}\b/gu)) {
          if (sha256(m[0].toLowerCase()) === FORBIDDEN_WORD_PRINT) hits.push(`${relative(SRC, f)}:${i + 1}`);
        }
      });
    }
    expect(hits).toEqual([]);
  });
});
