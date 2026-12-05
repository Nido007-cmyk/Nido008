/**
 * Avisos §D (repetición 2 del barrido pre-E12): la capa de
 * texto de los avisos del turno, contra la función real y
 * los tres locales reales. El censo (CENSO-AVISOS-PC,
 * verificado en VERIF-AVISOS) cerró el universo: cinco
 * códigos nacen en el ejecutor y el pipeline, y cada uno
 * merece su frase en llano o su exención nombrada.
 *
 * El defecto que esta batería nace a cazar: el nº 4
 * («embeddings-not-loaded», la garantía de residencia del
 * e5 que no cargó) caía en el genérico «El turno terminó
 * con un aviso interno», y el nº 2 nacido junto al nº 1
 * componía la pareja contradictoria (no cargó + no hubo
 * modelo). La forma dirimida es el plegado: el nº 2 no
 * gana frase propia; se pliega sobre el nº 1.
 *
 * Nacimientos predichos por la prep: (a), (b) y (e) en
 * rojo por su causa; (c) y (d) en verde, guardas de lo
 * que ya está bien.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { warningText } from "../src/App/warningText.ts";

const readSource = (rel: string) => readFile(path.join(process.cwd(), rel), "utf8");

const LANGS = ["es", "en", "pt"] as const;
const locales: Record<string, Record<string, string>> = {};

beforeAll(async () => {
  for (const lang of LANGS) {
    const parsed = JSON.parse(
      await readSource(path.join("src", "i18n", "locales", `${lang}.json`)),
    ) as Record<string, unknown>;
    locales[lang] = parsed["pcSurface"] as Record<string, string>;
  }
});

const P = (lang: string) => (k: string): string => locales[lang][k] ?? k;

// La letra gobernada de la clave nueva (PREP §1.2,
// verificada en VERIF-AVISOS cobro 5).
const SEARCH_NOT_LOADED: Record<string, string> = {
  es: "Sin búsqueda por significado en este turno: el modelo de búsqueda no está cargado.",
  en: "No meaning-based search in this turn: the search model isn't loaded.",
  pt: "Sem busca por significado neste turno: o modelo de busca não está carregado.",
};

describe("avisos §D · warningText contra los locales reales", () => {
  it("(a) el nº 4 (embeddings-not-loaded) pinta su frase propia en los tres idiomas", () => {
    for (const lang of LANGS) {
      expect(locales[lang]["warnSearchNotLoaded"], lang).toBe(SEARCH_NOT_LOADED[lang]);
      expect(warningText(["embeddings-not-loaded"], P(lang)), lang).toBe(
        SEARCH_NOT_LOADED[lang],
      );
    }
  });

  it("(b) el par nº 1 + nº 2 compone una sola frase: la del nº 1 (el plegado)", () => {
    for (const lang of LANGS) {
      expect(
        warningText(["model-unavailable:qwen3-4b", "generate-step-failed-no-model"], P(lang)),
        lang,
      ).toBe(locales[lang]["warnModelUnavailable"]);
    }
  });

  it("(c) el nº 3 sigue pintando warnNoModel", () => {
    for (const lang of LANGS) {
      expect(warningText(["no-generate-step:no-model-available"], P(lang)), lang).toBe(
        locales[lang]["warnNoModel"],
      );
    }
  });

  it("(d) un código desconocido sigue cayendo en el genérico", () => {
    for (const lang of LANGS) {
      expect(warningText(["un-codigo-que-no-existe"], P(lang)), lang).toBe(
        locales[lang]["warnGeneric"],
      );
    }
  });

  it("(f) ronda 10 · cura 4: el desborde de la ventana pinta su frase propia en los tres idiomas", () => {
    for (const lang of LANGS) {
      expect(warningText(["context-overflow"], P(lang)), lang).toBe(
        locales[lang]["warnContextOverflow"],
      );
      expect(locales[lang]["warnContextOverflow"], lang).not.toBe(locales[lang]["warnGeneric"]);
    }
  });

  it("(e) guarda-censo: todo código nacido tiene su rama en llano o su exención nombrada", async () => {
    const executor = await readSource(path.join("src", "routing", "executor.ts"));
    const pipeline = await readSource(path.join("src", "turn", "turnPipeline.ts"));
    const capa = await readSource(path.join("app", "src", "App", "warningText.ts"));

    // Los nacimientos: literales empujados a warnings en el
    // ejecutor y el pipeline, con la plantilla reducida a su
    // cabeza («model-unavailable:<id>» → «model-unavailable»).
    const born = new Set<string>();
    for (const src of [executor, pipeline]) {
      for (const m of src.matchAll(/warnings\.push\(([`"])(.*?)\1\)/g)) {
        born.add(m[2].split(":")[0] === m[2] ? m[2] : m[2].slice(0, m[2].indexOf(":")));
      }
    }
    // El nº 3 no nace en un push: entra en el array del
    // resultado del pipeline como literal.
    if (pipeline.includes('"no-generate-step:no-model-available"')) {
      born.add("no-generate-step");
    }

    // La única exención nombrada, con su causa (CENSO-AVISOS
    // §3.5): «unhandled-step-type:<tipo>» nace en el ejecutor
    // para un tipo de paso que el enrutador no conoce; hoy no
    // tiene alcance de usuario (el plan que lo trae no llega
    // a turno visible) y su frase sería la del genérico.
    const EXEMPT = new Set(["unhandled-step-type"]);

    // La rama en llano de cada código: el literal que la capa
    // debe contener para decirlo con palabras.
    const BRANCH_LITERAL: Record<string, string> = {
      "model-unavailable": "model-unavailable",
      "generate-step-failed-no-model": "generate-step-failed-no-model",
      "embeddings-not-loaded": "embeddings-not-loaded",
      "no-generate-step": "no-model",
    };

    expect([...born].sort()).toEqual([
      "embeddings-not-loaded",
      "generate-step-failed-no-model",
      "model-unavailable",
      "no-generate-step",
      "unhandled-step-type",
    ]);
    for (const code of born) {
      if (EXEMPT.has(code)) continue;
      const literal = BRANCH_LITERAL[code];
      expect(literal, `código nacido sin rama conocida: ${code}`).toBeDefined();
      expect(capa.includes(literal), `la capa no nombra ${code}`).toBe(true);
    }
  });
});
