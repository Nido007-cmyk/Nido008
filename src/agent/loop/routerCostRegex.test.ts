/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Cura de la familia de regex de coste cuadrático (espejo del móvil,
 * sus PR #471 y #473, publicados en su 0.1.141): toda regex con un
 * prefijo de clase cuantificado sin anclar y sin guarda — una poda de
 * cola `[…]+$`, una poda `\s+(signo)`, una alternancia de recorte
 * `^A+|B+$` en un solo replace, un alcance `\s+(frase)$` — reintenta
 * la coincidencia en cada posición de cada corrida del signo, y su
 * coste crece con el cuadrado de la corrida. La guarda `(?<!C)` (o la
 * división de la alternancia en dos replaces) la deja lineal: la
 * coincidencia válida más a la izquierda nunca empieza dentro de una
 * corrida, así que prohibir ese comienzo no cambia ningún resultado.
 *
 * Esta batería lo prueba en los dos sentidos:
 *
 * 1. EQUIVALENCIA: cada forma vieja y su forma guardada producen el
 *    mismo resultado (replace, split, exec y matchAll, con índices y
 *    grupos) sobre una batería de textos normales y hostiles. Si un
 *    par difiriera, la guarda sería un defecto nuevo, no una cura.
 * 2. COSTE: las formas guardadas, y las funciones reales que las
 *    usan, quedan bajo presupuesto con las entradas hostiles del
 *    tamaño máximo de cada superficie (4.000 caracteres de mensaje;
 *    20.000 de respuesta o documento, que no tienen ese tope).
 *
 * Honestidad de motor: PC corre en Node (V8), donde la mayoría de
 * estas formas no explotan igual (V8 optimiza varias); la poda de
 * espacio ante signo sí medía ~30 ms con 4.000 espacios antes de la
 * cura y ~0 ms después. La prueba dura de la familia es la del
 * móvil en Hermes (~285 ms por mensaje con 4.000 espacios; peor caso
 * 34 ms tras la cura): el código es el mismo y la cura es paridad
 * con él, además de seguro si este código corre algún día en otro
 * motor. Aquí se afirma solo lo que esta batería mide en V8: que la
 * forma guardada es lineal y queda bajo presupuesto.
 */
import { describe, expect, it } from "vitest";
import { peelTrailingCourtesy, hasTrailingCourtesy } from "./courtesy.js";
import { extractPeople } from "./rememberRouter.js";
import { extractPlacesAction } from "./placesRouter.js";
import { cleanCitations } from "../../services/citations.js";

const BUDGET_MS = 60;

function medianMs(fn: () => void): number {
  fn(); // calentamiento
  const runs: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    fn();
    runs.push(performance.now() - t0);
  }
  return runs.sort((a, b) => a - b)[1];
}

const BASE: string[] = [
  "", " ", "  ", "a", "hola", "hola.", "hola...", "hola!", "hola ?", "hola  ", "hola. ",
  ".", "...", "....", "a.b.c", "¿qué?", "¡sí!", "hola, por favor", "hola por favor",
  "hola,por favor", "por favor", ", por favor", "  por favor", "gracias", "hola gracias.",
  "hola 🙏", "🙏", " 🙏", "a🙏", "hola  🙏", "hola 🙏🙏", "hola 🙏.", "hola 🙂",
  "toma 5 mg", "5mg", "55 mg", "toma 2,5 mg.", "123456789 mg", "una dosis de 10 ml.",
  "línea uno\nlínea dos", "palabra \n otra", "hoy", "para hoy", "de hoy", "para mañana",
  "x hoy", "lista de hoy", "guárdalo en mis contactos", "búscalo en mis contactos",
  "pan, leche y huevos", "Ana, Luis y Marta", "a , b", " , ", ",,", ";a;", ";",
  "'hola'", "«hola»", '"hola"', "''hola''", "texto [1] y [n] más [12] y [3]",
  "hola , qué tal ; sí : vale . bien ! ok ?", "qué día es hoy ???", "cuánto es 2+2??",
  "por nido", "mándalo por nido", "búscalo de la memoria", "borra eso de la memoria",
  "a" + "!".repeat(50), "a" + " ".repeat(50), " ".repeat(100), "!".repeat(100),
  "a" + "!".repeat(200) + "b", "1".repeat(200), "a" + " ".repeat(200) + "!",
  "a" + " ".repeat(200) + "🙏", "🙏".repeat(50), "1".repeat(100) + " mg",
  "x" + " ".repeat(300) + "por favor", "palabra" + ".".repeat(300),
  "recuerda a Ana y mi hermano Luis", "e a minha mãe Maria", "and my mom Mary",
  "vivo en Tucson y mi perro se llama Rocky", "sí;vale,bueno.", "a,;:!?¡¿",
  "texto con  espacios   múltiples y\t tabuladores\t", "[n]", " [n]", "\t[12]",
  "fin del texto [2].", "¿¿¿qué???", "...¿y ahora?", "mañana.", "de mañana",
];
// Hostiles de equivalencia: corridas largas de un mismo signo, del
// tamaño en que la forma vieja ya paga su cuadrado en cualquier motor
// con retroceso, sin disparar el tiempo de la batería en V8.
const HOSTILE_EQ: string[] = [
  "a" + " ".repeat(1500),
  "a" + "!".repeat(1500),
  " ".repeat(1500) + "x",
  "a" + " ".repeat(1499) + "🙏",
  "1".repeat(1500),
  "a" + ".".repeat(1499) + "b",
  "🙏".repeat(800),
];
const ALL: string[] = [...BASE, ...HOSTILE_EQ];

type ExecInfo = { index: number; whole: string; groups: Array<string | undefined> } | null;
const execInfo = (re: RegExp, s: string): ExecInfo => {
  const m = re.exec(s);
  return m ? { index: m.index, whole: m[0], groups: m.slice(1) } : null;
};
const allInfo = (re: RegExp, s: string) =>
  [...s.matchAll(re)].map((m) => ({ index: m.index, whole: m[0], groups: m.slice(1) }));

// Plazo propio: cada caso ejecuta también la forma VIEJA (cuadrática a
// propósito) sobre los hostiles de 1.500 caracteres. En un runner de CI
// cargado eso pasó de los 5 s por defecto (PR #61, «replace … » a 5000
// ms) sin que la forma guardada tuviera nada que ver: el presupuesto de
// coste de la forma NUEVA lo cobra el bloque de abajo, no este plazo.
describe("equivalencia de la cura: cada forma guardada da lo mismo que la vieja", { timeout: 30_000 }, () => {
  // Pares de replace con «» (podas de cola y alcances): la misma
  // clase con su guarda. Cada par cubre todos los sitios del repo
  // con esa forma exacta (censo en el checkpoint de la cura).
  const REPLACE_PAIRS: Array<[string, RegExp, RegExp]> = [
    ["cola [?!.¡¿]", /[?!.¡¿]+$/, /(?<![?!.¡¿])[?!.¡¿]+$/],
    ["cola [.!]", /[.!]+$/, /(?<![.!])[.!]+$/],
    ["cola [.!;]", /[.!;]+$/, /(?<![.!;])[.!;]+$/],
    ["cola [?.!]", /[?.!]+$/, /(?<![?.!])[?.!]+$/],
    ["cola [.!?]", /[.!?]+$/, /(?<![.!?])[.!?]+$/],
    ["cola [?.!¿¡]", /[?.!¿¡]+$/, /(?<![?.!¿¡])[?.!¿¡]+$/],
    ["cola [,:;]", /[,:;]+$/, /(?<![,:;])[,:;]+$/],
    ["cola [\\s.,;:]", /[\s.,;:]+$/, /(?<![\s.,;:])[\s.,;:]+$/],
    ["cola [\\s,;:]", /[\s,;:]+$/, /(?<![\s,;:])[\s,;:]+$/],
    ["cola [\\s,;.!?]", /[\s,;.!?]+$/, /(?<![\s,;.!?])[\s,;.!?]+$/],
    ["cola [\\s,;:!.?]", /[\s,;:!.?]+$/, /(?<![\s,;:!.?])[\s,;:!.?]+$/],
    ["cola [.,;:!?¡¿]", /[.,;:!?¡¿]+$/, /(?<![.,;:!?¡¿])[.,;:!?¡¿]+$/],
    ["cola [.,;:!?]", /[.,;:!?]+$/, /(?<![.,;:!?])[.,;:!?]+$/],
    ["cola [.?!\\s]", /[.?!\s]+$/, /(?<![.?!\s])[.?!\s]+$/],
    ["cola [.\\s] (u)", /[.\s]+$/u, /(?<![.\s])[.\s]+$/u],
    ["cola [?.!…]+\\s*", /[?.!…]+\s*$/, /(?<![?.!…])[?.!…]+\s*$/],
    ["cola \\s+ final", /\s+$/, /(?<!\s)\s+$/],
    ["cola \\s*\\?+", /\s*\?+$/, /(?<!\s)\s*\?+$/],
    ["alcance por favor de contactos",
      /\s*,?\s*(por favor|please|pls|por favor\.?)$/i,
      /(?:(?<!\s)\s*,?|,)\s*(por favor|please|pls|por favor\.?)$/i],
    ["alcance en mis contactos",
      /\s+(en|in|nos|no) (mis |my |meus )?(contactos|contacts|contatos)$/i,
      /(?<!\s)\s+(en|in|nos|no) (mis |my |meus )?(contactos|contacts|contatos)$/i],
    ["alcance por nido",
      /\s+(?:por|con|en|v[ií]a|on|via|through|by|pelo|no)\s+(?:nido|la app)$/i,
      /(?<!\s)\s+(?:por|con|en|v[ií]a|on|via|through|by|pelo|no)\s+(?:nido|la app)$/i],
    ["alcance de la memoria",
      /\s+(?:de|from|da)\s+(?:la\s+|tu\s+|mi\s+|your\s+|the\s+|sua\s+)?(?:memoria|memory|mem[oó]ria)$/i,
      /(?<!\s)\s+(?:de|from|da)\s+(?:la\s+|tu\s+|mi\s+|your\s+|the\s+|sua\s+)?(?:memoria|memory|mem[oó]ria)$/i],
    ["alcance por favor de lugares",
      /\s+(por favor|please|por gentileza)$/i,
      /(?<!\s)\s+(por favor|please|por gentileza)$/i],
  ];
  for (const [name, oldRe, newRe] of REPLACE_PAIRS) {
    it(`replace «${name}»`, () => {
      for (const s of ALL) expect(s.replace(newRe, ""), name).toBe(s.replace(oldRe, ""));
    });
  }

  const REPLACE_SUB_PAIRS: Array<[string, RegExp, RegExp, string]> = [
    ["poda \\s+([,;:.!?])", /\s+([,;:.!?])/g, /(?<!\s)\s+([,;:.!?])/g, "$1"],
    ["poda \\s+([,.!?])", /\s+([,.!?])/g, /(?<!\s)\s+([,.!?])/g, "$1"],
    ["poda [ \\t]+([.,;:!?])", /[ \t]+([.,;:!?])/g, /(?<![ \t])[ \t]+([.,;:!?])/g, "$1"],
    ["poda \\s+([?!.]+)$", /\s+([?!.]+)$/, /(?<!\s)\s+([?!.]+)$/, "$1"],
    ["poda \\s+\\n", /\s+\n/g, /(?<!\s)\s+\n/g, "\n"],
    ["cita [ \\t]*\\[n\\]", /[ \t]*\[n\]/gi, /(?<![ \t])[ \t]*\[n\]/gi, ""],
  ];
  for (const [name, oldRe, newRe, sub] of REPLACE_SUB_PAIRS) {
    it(`replace «${name}»`, () => {
      for (const s of ALL) expect(s.replace(newRe, sub), name).toBe(s.replace(oldRe, sub));
    });
  }

  it("cadena de memoryQuery: poda de signo y cola, en orden", () => {
    for (const s of ALL) {
      const oldOut = s.replace(/\s+([?!.]+)$/, "$1").replace(/[.!]+$/, "");
      const newOut = s.replace(/(?<!\s)\s+([?!.]+)$/, "$1").replace(/(?<![.!])[.!]+$/, "");
      expect(newOut).toBe(oldOut);
    }
  });

  // Pares partidos: la alternancia `^A+|B+$` en un replace pasa a dos
  // replaces con la guarda en la pierna de cola.
  const SPLIT_PAIRS: Array<[string, RegExp, RegExp, RegExp]> = [
    ["comillas de contacto",
      /^["'«“]+|["'»”]+$/g, /^["'«“]+/, /(?<![\"'»”])[\"'»”]+$/],
    ["recorte de memoria [\\s,;]",
      /^[\s,;]+|[\s,;]+$/g, /^[\s,;]+/, /(?<![\s,;])[\s,;]+$/],
    ["tira de día de semana",
      /^[¿\s]+|[?\s.]+$/g, /^[¿\s]+/, /(?<![?\s.])[?\s.]+$/],
    ["palabra del portero de emergencias",
      /^[^a-z0-9]+|[^a-z0-9]+$/g, /^[^a-z0-9]+/, /(?<![^a-z0-9])[^a-z0-9]+$/],
  ];
  for (const [name, oldRe, headRe, tailRe] of SPLIT_PAIRS) {
    it(`par partido «${name}»`, () => {
      for (const s of ALL) {
        expect(s.replace(headRe, "").replace(tailRe, ""), name).toBe(s.replace(oldRe, ""));
      }
    });
  }
  it("la pierna de cabeza de la tira de seguridad no cambia (solo se guarda la de cola)", () => {
    for (const s of ALL) {
      const oldOut = s.replace(/^[¿?¡!.,;:()"'«»]+/g, "").replace(/[.,;:!?)"'»]+$/g, "");
      const newOut = s.replace(/^[¿?¡!.,;:()"'«»]+/g, "").replace(/(?<![.,;:!?)"'»])[.,;:!?)"'»]+$/g, "");
      expect(newOut).toBe(oldOut);
    }
  });

  it("split de listas de rememberRouter", () => {
    for (const s of ALL) {
      expect(s.split(/(?<!\s)\s*,\s*|,\s*|(?<!\s)\s+y\s+/)).toEqual(s.split(/\s*,\s*|\s+y\s+/));
    }
  });

  const EXEC_PAIRS: Array<[string, RegExp, RegExp]> = [
    ["cortesía por palabra",
      /(^|[\s,;]+)(por favor|gracias|please|obrigado)[\s.!?,;]*$/iu,
      /(^|(?<![\s,;])[\s,;]+)(por favor|gracias|please|obrigado)[\s.!?,;]*$/iu],
    ["cortesía por emoji",
      /\s*(?:🙏|😊|❤️)(?:\uFE0F)?[\s.!?,;]*$/u,
      /(?<!\s)\s*(?:🙏|😊|❤️)(?:\uFE0F)?[\s.!?,;]*$/u],
    ["cortesía educada de toolRouter",
      /(?:^|[\s,]+)(?:por favor|porfavor|porfa|thank you|thanks|se faz favor|faz favor|por gentileza|please|pls|plz|gracias|pfv)(?:\s*\p{Extended_Pictographic}\uFE0F?)?\s*$/iu,
      /(?:^|(?<![\s,])[\s,]+)(?:por favor|porfavor|porfa|thank you|thanks|se faz favor|faz favor|por gentileza|please|pls|plz|gracias|pfv)(?:\s*\p{Extended_Pictographic}\uFE0F?)?\s*$/iu],
    ["emoji desnudo de toolRouter",
      /\s*(?:🙏|😊|🙂)(?:\uFE0F)?\s*$/u,
      /(?<!\s)\s*(?:🙏|😊|🙂)(?:\uFE0F)?\s*$/u],
    ["alcance hoy/mañana",
      /\s+(?:(?:de|para|for)\s+)?(hoy|ma[ñn]ana|hoje|amanh[ãa]|today|tomorrow)$/i,
      /(?<!\s)\s+(?:(?:de|para|for)\s+)?(hoy|ma[ñn]ana|hoje|amanh[ãa]|today|tomorrow)$/i],
    ["dosis de grounding",
      /\d+(?:[.,]\d+)?\s*(ml|mg|mcg|kg|g|gramos?|pastillas?|gotas|tablets?|units?)\b/,
      /(?<!\d)\d+(?:[.,]\d+)?\s*(ml|mg|mcg|kg|g|gramos?|pastillas?|gotas|tablets?|units?)\b/],
    ["sufijo de routingText",
      /[.,;:!?]+$/,
      /(?<![.,;:!?])[.,;:!?]+$/],
  ];
  for (const [name, oldRe, newRe] of EXEC_PAIRS) {
    it(`exec «${name}» (índice, texto y grupos)`, () => {
      for (const s of ALL) expect(execInfo(newRe, s), name).toEqual(execInfo(oldRe, s));
    });
  }

  it("cita numerada de citations, con su callback de rango", () => {
    const cb = (whole: string, digits: string): string => {
      const n = Number(digits);
      return n >= 1 && n <= 3 ? whole : "";
    };
    for (const s of ALL) {
      expect(s.replace(/(?<![ \t])[ \t]*\[(\d+)\]/g, cb)).toBe(s.replace(/[ \t]*\[(\d+)\]/g, cb));
    }
  });

  it("finales de frase de pure (matchAll con índices)", () => {
    for (const s of ALL) {
      expect(allInfo(/(?<![.!?…])[.!?…]+["»”')\]]*(?:\s+|$)/g, s)).toEqual(
        allInfo(/[.!?…]+["»”')\]]*(?:\s+|$)/g, s),
      );
    }
  });

  it("plantillas de rememberRouter: cabecera y continuaciones de nombres", () => {
    const leadOld = "(?:^|[,.;]\\s*|\\s+(?:y|e|and)\\s+|(hola)[,.\\s]+)";
    const leadNew = "(?:^|[,.;]\\s*|(?<!\\s)\\s+(?:y|e|and)\\s+|(hola)[,.\\s]+)";
    const NAME = "[A-Z][A-Za-z]+(?: [A-Z][A-Za-z]+){0,2}";
    const REL = "hermano|madre|padre";
    for (const s of ALL) {
      expect(allInfo(new RegExp(leadNew + "(\\w+)", "gi"), s)).toEqual(
        allInfo(new RegExp(leadOld + "(\\w+)", "gi"), s),
      );
      expect(allInfo(new RegExp(`(?<!\\s)\\s+(?:y|e)\\s+mi (${REL}) (${NAME})`, "gi"), s)).toEqual(
        allInfo(new RegExp(`\\s+(?:y|e)\\s+mi (${REL}) (${NAME})`, "gi"), s),
      );
      expect(allInfo(new RegExp(`(?<!\\s)\\s+e\\s+(?:[ao]\\s+)?(?:meu|minha) (${REL}) (${NAME})`, "gi"), s)).toEqual(
        allInfo(new RegExp(`\\s+e\\s+(?:[ao]\\s+)?(?:meu|minha) (${REL}) (${NAME})`, "gi"), s),
      );
      expect(allInfo(new RegExp(`(?<!\\s)\\s+and\\s+my (mom|dad|mother|father|brother|sister|son|daughter) (${NAME})`, "gi"), s)).toEqual(
        allInfo(new RegExp(`\\s+and\\s+my (mom|dad|mother|father|brother|sister|son|daughter) (${NAME})`, "gi"), s),
      );
    }
  });
});

describe("coste de las formas guardadas con entradas hostiles", () => {
  const HOSTILE_4000: Array<[string, string]> = [
    ["espacios", "a" + " ".repeat(4000)],
    ["espacios sin letra", " ".repeat(4000) + "x"],
    ["signos", "a" + "!".repeat(4000)],
    ["espacios y emoji", "a" + " ".repeat(3999) + "🙏"],
    ["dígitos", "1".repeat(4000)],
    ["puntos con letra al final", "a" + ".".repeat(3999) + "b"],
  ];
  const CURED_OPS: Array<[string, (s: string) => unknown]> = [
    ["poda de grounding", (s) => s.replace(/(?<!\s)\s+([,;:.!?])/g, "$1")],
    ["poda de tidy", (s) => s.replace(/(?<!\s)\s+([,.!?])/g, "$1")],
    ["cola [.!]", (s) => s.replace(/(?<![.!])[.!]+$/, "")],
    ["cola [\\s,;.!?]", (s) => s.replace(/(?<![\s,;.!?])[\s,;.!?]+$/, "")],
    ["par partido de memoria", (s) => s.replace(/^[\s,;]+/, "").replace(/(?<![\s,;])[\s,;]+$/, "")],
    ["emoji de cortesía", (s) => /(?<!\s)\s*(?:🙏|😊|❤️)(?:\uFE0F)?[\s.!?,;]*$/u.exec(s)],
    ["dosis", (s) => /(?<!\d)\d+(?:[.,]\d+)?\s*(ml|mg|mcg|kg|g|gramos?|pastillas?|gotas|tablets?|units?)\b/.exec(s)],
    ["finales de frase", (s) => [...s.matchAll(/(?<![.!?…])[.!?…]+["»”')\]]*(?:\s+|$)/g)].length],
    ["split de listas", (s) => s.split(/(?<!\s)\s*,\s*|,\s*|(?<!\s)\s+y\s+/)],
  ];
  for (const [opName, op] of CURED_OPS) {
    for (const [inName, text] of HOSTILE_4000) {
      it(`«${opName}» con ${inName} (${text.length} caracteres) queda bajo presupuesto`, () => {
        const ms = medianMs(() => op(text));
        expect(ms, `${opName} tardó ${ms.toFixed(1)} ms`).toBeLessThan(BUDGET_MS);
      });
    }
  }

  it("las funciones reales de las superficies sin tope de 600 quedan bajo presupuesto", () => {
    // La respuesta del modelo y los documentos no pasan por el tope
    // de 600 del enrutador: cleanCitations trabaja sobre la respuesta
    // entera (aquí, 20.000 caracteres con marcas y espacios).
    const answer = "Texto con citas [1] y [n],  espacios   y signos . ".repeat(500);
    expect(answer.length).toBeGreaterThan(20_000);
    const msCitations = medianMs(() => cleanCitations(answer, 3));
    expect(msCitations, `cleanCitations tardó ${msCitations.toFixed(1)} ms`).toBeLessThan(BUDGET_MS);
    // La pela de cortesía sobre el mensaje máximo del chat.
    const msg = "recuérdame comprar pan" + " ".repeat(3900) + "por favor";
    const msPeel = medianMs(() => peelTrailingCourtesy(msg));
    expect(msPeel, `peelTrailingCourtesy tardó ${msPeel.toFixed(1)} ms`).toBeLessThan(BUDGET_MS);
    const msHas = medianMs(() => hasTrailingCourtesy("hola" + " ".repeat(3990) + "🙏"));
    expect(msHas, `hasTrailingCourtesy tardó ${msHas.toFixed(1)} ms`).toBeLessThan(BUDGET_MS);
    // La extracción de personas sobre una lista hostil.
    const people = "mi hermano Luis, mi madre Ana y mi padre Juan ".repeat(90);
    const msPeople = medianMs(() => extractPeople(people));
    expect(msPeople, `extractPeople tardó ${msPeople.toFixed(1)} ms`).toBeLessThan(BUDGET_MS);
    // El origen de lugares sobre un texto con cola de signos.
    const places = "desde mi casa" + "!".repeat(3900);
    const msPlaces = medianMs(() => extractPlacesAction(places));
    expect(msPlaces, `extractPlacesAction tardó ${msPlaces.toFixed(1)} ms`).toBeLessThan(BUDGET_MS);
  });
});
