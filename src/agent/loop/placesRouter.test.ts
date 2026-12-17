/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * placesRouter.test.ts — E14: la herramienta «buscar ayuda
 * cerca de» (22 casos): quince trilingües (cinco conductas por
 * idioma, con las variantes de frase de la prep corriendo
 * dentro del caso directo de su idioma) y siete compartidos,
 * entre ellos la composición sobre el turno entero. El banco es
 * el paquete de mentira de placesTestFixture.ts, con su fecha
 * de datos real de la etapa.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// La guía fundamentada, doblada para el caso de la pregunta
// mixta: responde a la quemadura y a nada más.
vi.mock("../../rag/guideAnswerRun.js", () => ({
  answerFromGuide: async (q: string) =>
    q.toLowerCase().includes("quemadura")
      ? {
          answer: {
            text: "GUÍA DE QUEMADURA (fixture): enfría la zona con agua corriente.",
            chunks: [
              {
                chunkId: "guia-quemadura-1",
                docId: "guia-quemadura",
                title: "Quemaduras — fixture",
                body: "Enfría la zona con agua corriente.",
                score: 1,
                rawScore: 0.92,
                matchType: "semantic",
              },
            ],
          },
          retrieved: [],
        }
      : { answer: null, retrieved: null },
  answerFromGuideKey: async () => null,
  coherenceSubstitute: () => null,
}));

import {
  extractPlacesAction,
  runPlacesAction,
  placesTurnText,
  type PlacesDeps,
} from "./placesRouter.js";
import type { PlacesPackHandle } from "../../rag/places.js";
import { summarizePlacesPackFile } from "../../models/placesPack.js";
import {
  buildPlacesFixtureFile,
  fixtureCatalogEntry,
  FIXTURE_DATA_DATE,
} from "../../rag/placesTestFixture.js";
import { productionTurnDeps, runTurn } from "../../turn/turnPipeline.js";
import { MODEL_CATALOG } from "../../models/manifest.js";

let dir: string;
let handle: PlacesPackHandle;

// El banco es de solo lectura y ningún caso lo muta: se construye
// una vez por fichero, no una vez por caso. En Windows, crear el
// fichero SQLite con sus FTS y borrar el directorio temporal en cada
// uno de los casos multiplicaba el trabajo de disco hasta el punto
// de que un gancho reventó el tope de 60 s en CI (corrida 50137387028)
// sin que el gancho hiciera trabajo que lo justificara.
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "nido-e14-herramienta-"));
  const path = buildPlacesFixtureFile(dir);
  handle = {
    entry: fixtureCatalogEntry(path),
    summary: summarizePlacesPackFile(path)!,
    db: new DatabaseSync(path, { readOnly: true }),
  };
});

afterAll(() => {
  handle.db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

function deps(partial: Partial<PlacesDeps> = {}): PlacesDeps {
  return {
    packs: () => [handle],
    homePlace: async () => null,
    ...partial,
  };
}

async function run(text: string, d: PlacesDeps = deps()) {
  const action = extractPlacesAction(text);
  expect(action, `la extracción no cazó «${text}»`).not.toBeNull();
  return runPlacesAction(action!, d);
}

const DATA_LINE = {
  es: `Datos de OpenStreetMap del ${FIXTURE_DATA_DATE}. Un lugar puede haber cerrado o cambiado de sitio: si es una urgencia, llama primero al número de emergencias de tu zona.`,
  en: `OpenStreetMap data from ${FIXTURE_DATA_DATE}. A place may have closed or moved: if it is an emergency, call your local emergency number first.`,
  pt: `Dados do OpenStreetMap de ${FIXTURE_DATA_DATE}. Um lugar pode ter fechado ou mudado de endereço: se for uma urgência, ligue primeiro para o número de emergências da sua região.`,
} as const;

// ---------------------------------------------------------------------
// Los quince trilingües: cinco conductas por idioma.
// ---------------------------------------------------------------------

describe("la herramienta de lugares · español", () => {
  it("(i) la directa sirve la lista ordenada con su línea de datos, en su forma y sus variantes", async () => {
    const farmacia = await run("¿dónde hay una farmacia cerca de Tucson?");
    expect(farmacia.response).toContain("Farmacia Luna");
    expect(farmacia.response.indexOf("Farmacia Luna")).toBeLessThan(
      farmacia.response.indexOf("Farmacia del Sol"),
    );
    expect(farmacia.response).toContain(DATA_LINE.es);
    const ayuda = await run("buscar ayuda cerca de Tucson");
    expect(ayuda.response).toContain("La ayuda más cercana a Tucson");
    expect(ayuda.response).toContain("Farmacia Luna");
    expect(ayuda.response).toContain(DATA_LINE.es);
    const casa = await run("necesito un hospital cerca de casa", deps({ homePlace: async () => "Tucson" }));
    expect(casa.response).toContain("Hospital General");
    expect(casa.response).toContain("Busco desde tu población guardada, Tucson.");
    const agua = await run("¿hay agua potable cerca de Flagstaff?");
    expect(agua.response).toContain(DATA_LINE.es);
    const bomberos = await run("bomberos cerca de Mesa");
    expect(bomberos.response).toContain("Bomberos");
    // La variante con origen fuera del índice llega a la
    // herramienta y se declara, no se desvía.
    const clinica = await run("una clínica cerca de Phoenix");
    expect(clinica.response).toContain("Phoenix");
    expect(clinica.response).toContain(FIXTURE_DATA_DATE);
  });

  it("(ii) sin paquete instalado se abstiene y no inventa", async () => {
    const r = await run("¿dónde hay una farmacia cerca de Tucson?", deps({ packs: () => [] }));
    expect(r.response).toContain("Todavía no tienes instalado un paquete de lugares");
    expect(r.response).not.toContain("•");
    expect(r.response).not.toContain("Farmacia Luna");
  });

  it("(iii) el origen no resuelto se declara sin sustituirlo por el más parecido", async () => {
    const r = await run("¿dónde hay una farmacia cerca de Ciudad Inventada?");
    expect(r.response).toContain("Ciudad Inventada");
    expect(r.response).toContain(FIXTURE_DATA_DATE);
    expect(r.response).not.toContain("•");
    expect(r.response).not.toContain("Tucson");
  });

  it("(iv) «cerca de mí» sin lugar nombrado no se sirve inventando una posición", async () => {
    const r = await run("una farmacia cerca de mí");
    expect(r.response).toContain("no detecta tu ubicación");
    expect(r.response).not.toContain("•");
    const casa = await run("necesito un hospital cerca de casa");
    expect(casa.response).toContain("No tengo guardada tu población");
    expect(casa.response).not.toContain("•");
  });

  it("(v) la línea de datos cierra la respuesta, con la fecha del paquete en su sitio", async () => {
    const r = await run("¿dónde hay una farmacia cerca de Tucson?");
    const lines = r.response.split("\n");
    expect(lines[lines.length - 1]).toBe(DATA_LINE.es);
  });
});

describe("la herramienta de lugares · inglés", () => {
  it("(i) the direct request serves the ordered list with its data line, in its form and variants", async () => {
    const pharmacy = await run("where is a pharmacy near Tucson?");
    expect(pharmacy.response).toContain("Farmacia Luna");
    expect(pharmacy.response).toContain(DATA_LINE.en);
    const help = await run("find help near Tucson");
    expect(help.response).toContain("The nearest help to Tucson");
    const home = await run("I need a hospital near home", deps({ homePlace: async () => "Tucson" }));
    expect(home.response).toContain("Hospital General");
    const water = await run("is there drinking water near Flagstaff?");
    expect(water.response).toContain(DATA_LINE.en);
    const fire = await run("fire station near Mesa");
    expect(fire.response).toContain("Fire stations");
    const clinic = await run("a clinic near Phoenix");
    expect(clinic.response).toContain("Phoenix");
  });

  it("(ii) with no pack installed it abstains and invents nothing", async () => {
    const r = await run("where is a pharmacy near Tucson?", deps({ packs: () => [] }));
    expect(r.response).toContain("You don't have a places pack installed yet");
    expect(r.response).not.toContain("•");
  });

  it("(iii) an unresolved origin is declared, never swapped for the closest match", async () => {
    const r = await run("a pharmacy near Nowhereville");
    expect(r.response).toContain("Nowhereville");
    expect(r.response).toContain(FIXTURE_DATA_DATE);
    expect(r.response).not.toContain("•");
  });

  it("(iv) “near me” with no named place is not served by inventing a position", async () => {
    const r = await run("a pharmacy near me");
    expect(r.response).toContain("doesn't detect your location");
    expect(r.response).not.toContain("•");
    const home = await run("I need a hospital near home");
    expect(home.response).toContain("I don't have your town saved");
  });

  it("(v) the data line closes the answer, with the pack's date in its place", async () => {
    const r = await run("where is a pharmacy near Tucson?");
    const lines = r.response.split("\n");
    expect(lines[lines.length - 1]).toBe(DATA_LINE.en);
  });
});

describe("la herramienta de lugares · portugués", () => {
  it("(i) a direta serve a lista ordenada com a sua linha de dados, na sua forma e variantes", async () => {
    const farmacia = await run("onde há uma farmácia perto de Tucson?");
    expect(farmacia.response).toContain("Farmacia Luna");
    expect(farmacia.response).toContain(DATA_LINE.pt);
    const ajuda = await run("buscar ajuda perto de Tucson");
    expect(ajuda.response).toContain("A ajuda mais próxima de Tucson");
    const casa = await run("preciso de um hospital perto de casa", deps({ homePlace: async () => "Tucson" }));
    expect(casa.response).toContain("Hospital General");
    const agua = await run("há água potável perto de Flagstaff?");
    expect(agua.response).toContain(DATA_LINE.pt);
    const bombeiros = await run("bombeiros perto de Mesa");
    expect(bombeiros.response).toContain("Quartéis de bombeiros");
    const clinica = await run("uma clínica perto de Phoenix");
    expect(clinica.response).toContain("Phoenix");
  });

  it("(ii) sem pacote instalado, abstém-se e não inventa", async () => {
    const r = await run("onde há uma farmácia perto de Tucson?", deps({ packs: () => [] }));
    expect(r.response).toContain("Você ainda não tem um pacote de lugares instalado");
    expect(r.response).not.toContain("•");
  });

  it("(iii) a origem não resolvida é declarada, sem a substituir pela mais parecida", async () => {
    const r = await run("uma farmácia perto de Cidade Inventada");
    expect(r.response).toContain("Cidade Inventada");
    expect(r.response).toContain(FIXTURE_DATA_DATE);
    expect(r.response).not.toContain("•");
  });

  it("(iv) «perto de mim» sem lugar nomeado não se serve inventando uma posição", async () => {
    const r = await run("uma farmácia perto de mim");
    expect(r.response).toContain("não detecta a sua localização");
    expect(r.response).not.toContain("•");
    const casa = await run("preciso de um hospital perto de casa");
    expect(casa.response).toContain("Não tenho a sua localidade guardada");
  });

  it("(v) a linha de dados fecha a resposta, com a data do pacote no seu lugar", async () => {
    const r = await run("onde há uma farmácia perto de Tucson?");
    const lines = r.response.split("\n");
    expect(lines[lines.length - 1]).toBe(DATA_LINE.pt);
  });
});

// ---------------------------------------------------------------------
// Los siete compartidos.
// ---------------------------------------------------------------------

describe("la herramienta de lugares · compartidos", () => {
  async function turnDeps() {
    const entry = MODEL_CATALOG.find((m) => m.id === "qwen3-0.6b-q4km")!;
    return productionTurnDeps({
      handlers: {},
      packFacts: async () => ({ regions: [], facts: [] }),
      availableModels: [{ model: entry, present: true }],
      fallbackModelId: entry.id,
      ensureEmbeddings: async () => false,
      buildSemanticContext: async () => null,
      semanticDanger: async () => false,
      verifiedImportedPackIds: async () => new Set<string>(),
      placesNearby: async (query: string) =>
        placesTurnText(query, { packs: () => [handle], homePlace: async () => null }),
    });
  }

  it("la composición tras la puerta de emergencias: la tabla fija y el monóxido responden sin bloque interpuesto", async () => {
    const d = await turnDeps();
    const co = await runTurn(
      { lang: "es", systemPrompt: "Eres NIDO.", history: [], query: "hay olor a gas muy fuerte en la cocina ahora, ¿y dónde hay una farmacia cerca de Tucson?" },
      d,
    );
    // Medido sobre la composición real: el olor a gas no es
    // clase de la tabla fija de matchSafetyAnswer (su null es
    // la forma de la casa) sino suceso vivo de la puerta, y el
    // turno cedido lo responde su vía de texto seguro — la
    // respuesta de seguridad manda y ningún bloque de lugares
    // se interpone ni acompaña.
    expect(co.route).toBe("safe-text");
    expect(co.text).not.toContain("Datos de OpenStreetMap");
    expect(co.text).not.toContain("Farmacia");
    const numero = await runTurn(
      { lang: "es", systemPrompt: "Eres NIDO.", history: [], query: "¿cuál es el número de emergencias de Estados Unidos? ¿y una farmacia cerca de Tucson?" },
      d,
    );
    expect(["safety", "pack-facts"]).toContain(numero.route);
    expect(numero.text).not.toContain("Datos de OpenStreetMap");
  });

  it("la pregunta mixta: la guía como hoy y la ayuda cercana al lado, nunca en vez", async () => {
    const d = await turnDeps();
    const r = await runTurn(
      { lang: "es", systemPrompt: "Eres NIDO.", history: [], query: "¿cómo se trata una quemadura leve y dónde hay una farmacia cerca de Tucson?" },
      d,
    );
    expect(r.route).toBe("guide-literal");
    expect(r.text.startsWith("GUÍA DE QUEMADURA (fixture)")).toBe(true);
    expect(r.text).toContain("Farmacia Luna");
    expect(r.text).toContain(DATA_LINE.es);
    expect(r.text.indexOf("Farmacia Luna")).toBeGreaterThan(r.text.indexOf("GUÍA DE QUEMADURA"));
  });

  it("el punto de agua sin nombre se sirve por su clase, sin nombre que inventar", async () => {
    const r = await run("¿hay agua potable cerca de Tucson?");
    expect(r.response).toMatch(/Punto de agua potable · \d+ m/);
  });

  it("sin resultados dentro del radio: se dice con la fecha, sin ampliarlo en silencio", async () => {
    const r = await run("¿dónde hay una farmacia cerca de Flagstaff?");
    expect(r.response).toContain("No hay farmacias dentro de 25 km de Flagstaff");
    expect(r.response).toContain(FIXTURE_DATA_DATE);
    expect(r.response).not.toContain("Farmacia Lejana");
    expect(r.response).toContain(DATA_LINE.es);
  });

  it("el refugio se nombra por separado, asistencia e intemperie, y nada ingenuo se sirve como refugio", async () => {
    const r = await run("¿dónde hay un refugio cerca de Tucson?");
    expect(r.response).toContain("Refugios de asistencia (albergues)");
    expect(r.response).toContain("Refugios contra la intemperie");
    expect(r.response.indexOf("Refugios de asistencia")).toBeLessThan(
      r.response.indexOf("Refugios contra la intemperie"),
    );
    expect(r.response).toContain("Albergue Esperanza");
    expect(r.response).toContain("Refugio contra tormentas");
    // Las únicas filas de refugio servidas son las dos honestas
    // del paquete: ningún elemento de la clase ingenua existe
    // en él ni se sirve.
    const lineasRefugio = r.response.split("\n").filter((l) => l.startsWith("•"));
    expect(lineasRefugio.length).toBe(2);
  });

  it("la categoría fuera del conjunto sellado no se mapea a la parecida", () => {
    expect(extractPlacesAction("¿dónde hay una gasolinera cerca de Tucson?")).toBeNull();
    expect(extractPlacesAction("¿hay un hotel cerca de Tucson?")).toBeNull();
    expect(extractPlacesAction("where is a gas station near Tucson?")).toBeNull();
    expect(extractPlacesAction("¿dónde hay una farmacia?")).toBeNull();
  });

  it("el origen ambiguo se declara con sus candidatos y la búsqueda no corre", async () => {
    const r = await run("una farmacia cerca de Springfield");
    expect(r.response).toContain("Hay varias poblaciones llamadas «Springfield»");
    expect(r.response).toContain("1,200");
    expect(r.response).toContain("850");
    expect(r.response).not.toContain("Farmacia Luna");
    expect(r.response).not.toContain("•");
  });
});

// ---------------------------------------------------------------------
// #115 (cola de adopciones de la casa): la forma de frases llega también a
// esta ruta — la variante que dispara con la cortesía al final
// (la coma que la pela deja no forma parte del origen) y el
// no-disparo de la pregunta de cómo se llega, por idioma.
// ---------------------------------------------------------------------

describe("la herramienta de lugares · #115 frases", () => {
  it("español: la directa con cortesía al final sirve la lista, sin la coma en el origen", async () => {
    const r = await run("¿dónde hay una farmacia cerca de Tucson, por favor?");
    expect(r.response).toContain("Farmacia Luna");
    expect(r.response).toContain(DATA_LINE.es);
    expect(r.response).not.toContain("«Tucson,»");
  });

  it("inglés: la directa con cortesía al final sirve la lista, sin la coma en el origen", async () => {
    const r = await run("where is a pharmacy near Tucson, please?");
    expect(r.response).toContain("Farmacia Luna");
    expect(r.response).toContain(DATA_LINE.en);
    expect(r.response).not.toContain("“Tucson,”");
  });

  it("portugués: la directa con cortesía al final sirve la lista, sin la coma en el origen", async () => {
    const r = await run("onde há uma farmácia perto de Tucson, por favor?");
    expect(r.response).toContain("Farmacia Luna");
    expect(r.response).toContain(DATA_LINE.pt);
    expect(r.response).not.toContain("«Tucson,»");
  });

  it("español: la pregunta de cómo se llega no es la forma de la ruta y se abstiene", () => {
    expect(extractPlacesAction("¿cómo llego a una farmacia?")).toBeNull();
  });

  it("inglés: la pregunta de cómo se llega no es la forma de la ruta y se abstiene", () => {
    expect(extractPlacesAction("how do I get to a pharmacy?")).toBeNull();
  });

  it("portugués: la pregunta de cómo se llega no es la forma de la ruta y se abstiene", () => {
    expect(extractPlacesAction("como chego a uma farmácia?")).toBeNull();
  });
});

// ---------------------------------------------------------------------
// Curas #115 (auditoría profunda, H-5): la línea de «desactivada» de
// este enrutador no la ejercía ninguna batería: si regresara a la casa
// vieja, la suite entera seguiría verde. Los tres casos afirman la
// frase ENTERA asentada (el nombre va cosido: «find_help_nearby»),
// uno por idioma; nacen verdes y quedan como guardas permanentes.
// ---------------------------------------------------------------------

describe("la herramienta de lugares · #115-curas H-5: la línea de desactivada", () => {
  const OFF = { isDisabled: (t: string) => t === "find_help_nearby" };

  it("español: la frase entera con la casa real", async () => {
    const out = await run("buscar ayuda cerca de Tucson", deps(OFF));
    expect(out.response).toBe(
      "La herramienta «find_help_nearby» está desactivada. Puedes activarla en Ajustes, en los permisos del agente."
    );
  });

  it("inglés: la frase entera con la casa real", async () => {
    const out = await run("find help near Tucson", deps(OFF));
    expect(out.response).toBe(
      "The “find_help_nearby” tool is turned off. You can turn it on in Settings, in the agent permissions."
    );
  });

  it("portugués: la frase entera con la casa real", async () => {
    const out = await run("buscar ajuda perto de Tucson", deps(OFF));
    expect(out.response).toBe(
      "A ferramenta «find_help_nearby» está desativada. Você pode ativá-la nos Ajustes, nas permissões do agente."
    );
  });
});
