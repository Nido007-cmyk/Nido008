/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * RowHomes · El inventario de filas de Ajustes contra
 * sus dos fuentes vivas (adopción #118, pieza A;
 * nace en el ACTO 0 de la auditoría final).
 *
 * La declaración de qué pinta cada pestaña vive una
 * sola vez, en `OWNERSHIP` de
 * `app/src/App/settingsSearch.ts` (junto a
 * `SETTINGS_SEARCH_TABS`), y la vista la pinta con
 * sus atributos `data-search-anchor` de
 * `app/src/App/App.tsx`. Si una tarjeta nace sin
 * entrar en la declaración, el buscador de Ajustes
 * no la encuentra y nadie lo nota; si un dueño se
 * declara sin ancla que lo pinte, el índice promete
 * una fila que no existe. Este fichero afirma el
 * inventario entero en los dos sentidos:
 *
 * (a) todo dueño declarado aparece en al menos un
 *     ancla de su pestaña;
 * (b) todo token de ancla es un dueño declarado de
 *     esa pestaña (ninguna fila huérfana), y cada
 *     ancla cuelga de exactamente una pestaña;
 * (c) cada pestaña tiene al menos un ancla;
 * (d) las duplicidades son exactamente las
 *     declaradas y ninguna más.
 *
 * La lista de excepciones de (d) tiene una sola
 * entrada, cobrada por el inventario
 * (`cadena-prep/INVENTARIO-ROWHOMES.md` §4): el
 * token `pc:vault` vive en dos anclas de la
 * pestaña de seguridad (la tarjeta de estado y la
 * de respaldo), porque las dos hablan de la
 * bóveda. CPC-3 suma la tercera: la tarjeta de la
 * memoria portable, que vive en la misma pestaña
 * y habla de la misma bóveda (2 → 3). La segunda excepción que la prep de la
 * adopción contaba (el espacio `vault` en dos) no
 * existe medida: el token desnudo `vault` vive en
 * una sola ancla (la tarjeta de borrado).
 *
 * Y diez casos de completitud, uno por pestaña:
 * el conjunto de dueños que sus anclas cubren es
 * exactamente su declaración, ni uno menos.
 *
 * La forma de la casa para la vista: contratos
 * sobre la fuente, con su fragilidad declarada;
 * el gesto en vivo (el aterrizaje del buscador
 * sobre cada fila) lo firma la auditoría final
 * sobre el instalado. `OWNERSHIP` no se exporta:
 * se lee de su fuente, que es su única sede.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { readAppSource } from "../src/App/appSource.testkit.js";

const settingsSearchSrc = readFileSync(
  path.join(process.cwd(), "app", "src", "App", "settingsSearch.ts"),
  "utf8",
);
const appSrc = readAppSource();

/** Las pestañas, en su orden declarado. */
const TABS: string[] = [
  ...settingsSearchSrc
    .slice(
      settingsSearchSrc.indexOf("SETTINGS_SEARCH_TABS"),
      settingsSearchSrc.indexOf("] as const"),
    )
    .matchAll(/"(\w+)"/g),
].map((m) => m[1]);

interface Ownership {
  spaces: string[];
  pcPrefixes: string[];
  pcKeys: string[];
  /** Espacios que el buscador mira al final (la API local o las herramientas MCP). */
  trailingSpaces: string[];
}

function readArray(block: string, name: string): string[] {
  const at = block.indexOf(`${name}:`);
  if (at === -1) return [];
  const seg = block.slice(at);
  const arr = /\[([\s\S]*?)\]/.exec(seg);
  if (!arr) return [];
  return [...arr[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

/** La declaración, leída de su fuente por pestaña. */
function readOwnership(): Record<string, Ownership> {
  const start = settingsSearchSrc.indexOf("const OWNERSHIP");
  const block = settingsSearchSrc.slice(start);
  const out: Record<string, Ownership> = {};
  for (let i = 0; i < TABS.length; i++) {
    const tab = TABS[i];
    const from = block.indexOf(`  ${tab}: {`);
    const to =
      i + 1 < TABS.length ? block.indexOf(`  ${TABS[i + 1]}: {`) : block.indexOf("\n};");
    const seg = block.slice(from, to === -1 ? undefined : to);
    out[tab] = {
      spaces: readArray(seg, "spaces"),
      pcPrefixes: readArray(seg, "pcPrefixes"),
      pcKeys: readArray(seg, "pcKeys"),
      trailingSpaces: readArray(seg, "trailingSpaces"),
    };
  }
  return out;
}

const OWNERSHIP = readOwnership();

/** Los dueños de una pestaña en su forma de token de ancla. */
function ownerTokens(tab: string): string[] {
  const own = OWNERSHIP[tab];
  return [
    ...own.spaces,
    ...own.pcPrefixes.map((p) => `pc:${p}`),
    ...own.pcKeys.map((k) => `pc:${k}`),
    ...own.trailingSpaces,
  ];
}

/** Las anclas de la vista: cada atributo, partido en tokens. */
const ANCHORS: string[][] = [
  ...appSrc.matchAll(/data-search-anchor="([^"]+)"/g),
].map((m) => m[1].split(/\s+/).filter(Boolean));

/** Las pestañas cuyos dueños cubren todos los tokens del ancla. */
function coveringTabs(tokens: string[]): string[] {
  return TABS.filter((tab) =>
    tokens.every((tok) => ownerTokens(tab).includes(tok)),
  );
}

const ATTRIBUTION: string[][] = ANCHORS.map((tokens) => coveringTabs(tokens));

/** Los dueños de una pestaña cubiertos por sus anclas. */
function coveredOwners(tab: string): Set<string> {
  const covered = new Set<string>();
  ANCHORS.forEach((tokens, i) => {
    if (ATTRIBUTION[i].length === 1 && ATTRIBUTION[i][0] === tab) {
      for (const tok of tokens) covered.add(tok);
    }
  });
  return covered;
}

/** Las duplicidades declaradas: token y número de anclas. */
const DECLARED_DUPLICATES: Record<string, number> = { "pc:vault": 3 };

describe("RowHomes · el inventario de filas de Ajustes", () => {
  it("(a) todo dueño declarado aparece en al menos un ancla de su pestaña", () => {
    const missing: string[] = [];
    for (const tab of TABS) {
      const covered = coveredOwners(tab);
      for (const tok of ownerTokens(tab)) {
        if (!covered.has(tok)) missing.push(`${tab}:${tok}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("(b) todo token de ancla es un dueño declarado de su pestaña, y cada ancla cuelga de una sola", () => {
    const bad: string[] = [];
    ANCHORS.forEach((tokens, i) => {
      if (ATTRIBUTION[i].length !== 1) {
        bad.push(`ancla ${i} (${tokens.join(" ")}): ${ATTRIBUTION[i].length} pestañas la cubren`);
      }
    });
    expect(bad).toEqual([]);
  });

  it("(c) cada pestaña tiene al menos un ancla", () => {
    const empty = TABS.filter(
      (tab) => !ATTRIBUTION.some((a) => a.length === 1 && a[0] === tab),
    );
    expect(empty).toEqual([]);
  });

  it("(d) las duplicidades son exactamente las declaradas", () => {
    const counts = new Map<string, number>();
    for (const tokens of ANCHORS) {
      for (const tok of tokens) counts.set(tok, (counts.get(tok) ?? 0) + 1);
    }
    const duplicates: Record<string, number> = {};
    for (const [tok, n] of counts) if (n > 1) duplicates[tok] = n;
    expect(duplicates).toEqual(DECLARED_DUPLICATES);
  });

  for (const tab of TABS) {
    it(`completitud · ${tab}: sus anclas cubren exactamente su declaración`, () => {
      const covered = coveredOwners(tab);
      expect([...covered].sort()).toEqual([...ownerTokens(tab)].sort());
    });
  }
});
