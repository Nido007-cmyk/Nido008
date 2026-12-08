/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * placesRouter.ts — la vía determinista de «buscar ayuda cerca
 * de» (E14), en la forma de contactRouter.ts: extracción pura
 * del texto y ejecución con dependencias inyectadas. La
 * petición que trae categoría del conjunto sellado y origen
 * nombrado en su forma se enruta a la herramienta sin modelo;
 * lo que la vía no resuelve (sin categoría del conjunto, sin
 * origen en el texto) no se fuerza: sigue su camino ordinario.
 *
 * El origen es un lugar nombrado por la persona, resuelto
 * contra el índice de poblaciones del paquete instalado, o la
 * población que guardó en su memoria local («cerca de casa»).
 * Sin lugar nombrado y sin población guardada, la vía no sirve
 * inventando una posición: pide el lugar. NIDO no detecta la
 * ubicación en ninguna forma.
 *
 * La salida es un bloque de datos cerrado: la lista ordenada
 * por distancia en línea recta (declarada como tal, sin
 * promesa de ruta), con su rumbo aproximado, y la línea de
 * datos ODbL con la fecha del paquete leída al servir. La capa
 * nunca dice «el más cercano» sin su fecha.
 */
import {
  PLACES_DEFAULT_RADIUS_KM,
  cardinalIndex,
  closePlacesPacks,
  openInstalledPlacesPacks,
  resolveOrigin,
  searchNearby,
  type PlacesPackHandle,
  type PlacesSettlement,
} from "../../rag/places.js";
import { PLACES_CATEGORIES, type PlacesCategory } from "../../models/placesPack.js";

export type PlacesLang = "es" | "en" | "pt";

/** La categoría pedida: una del conjunto, las dos de refugio, o cualquiera. */
export type PlacesCategoryAsk = PlacesCategory | "shelters" | "any";

export interface PlacesAction {
  kind: "nearby";
  category: PlacesCategoryAsk;
  origin: { type: "named"; name: string } | { type: "home" } | { type: "me" };
  radiusKm: number;
  lang: PlacesLang;
}

export interface PlacesOutcome {
  response: string;
  toolUses: { name: string; result: string }[];
}

export interface PlacesDeps {
  /** Los paquetes instalados y abiertos (el llamante los cierra). */
  packs: () => PlacesPackHandle[];
  /** La población guardada en la memoria local, si la hay. */
  homePlace: () => Promise<string | null>;
  isDisabled?: (toolName: string) => boolean;
}

const TOOL_NAME = "find_help_nearby";

// ---------------------------------------------------------------------
// La letra, por idioma: escrita para sonar en su idioma, no
// calcada. La línea de datos lleva la letra sellada en español
// y sus gemelas naturales.
// ---------------------------------------------------------------------

const M = {
  dataLine: {
    es: "Datos de OpenStreetMap del {date}. Un lugar puede haber cerrado o cambiado de sitio: si es una urgencia, llama primero al número de emergencias de tu zona.",
    en: "OpenStreetMap data from {date}. A place may have closed or moved: if it is an emergency, call your local emergency number first.",
    pt: "Dados do OpenStreetMap de {date}. Um lugar pode ter fechado ou mudado de endereço: se for uma urgência, ligue primeiro para o número de emergências da sua região.",
  },
  disabled: {
    es: "La herramienta «find_help_nearby» está desactivada. Puedes activarla en Ajustes, en los permisos del agente.",
    en: "The “find_help_nearby” tool is turned off. You can turn it on in Settings, in the agent permissions.",
    pt: "A ferramenta «find_help_nearby» está desativada. Você pode ativá-la nos Ajustes, nas permissões do agente.",
  },
  noPack: {
    es: "Todavía no tienes instalado un paquete de lugares, así que no puedo buscar ayuda cerca por ahora. Los paquetes de lugares se instalan desde la sección de paquetes de Ajustes, como los demás paquetes de NIDO, y funcionan sin conexión.",
    en: "You don't have a places pack installed yet, so I can't look for help nearby for now. Places packs are installed from the packages section in Settings, like NIDO's other packs, and they work offline.",
    pt: "Você ainda não tem um pacote de lugares instalado, então por enquanto não consigo buscar ajuda por perto. Os pacotes de lugares são instalados na seção de pacotes das Configurações, como os outros pacotes do NIDO, e funcionam sem conexão.",
  },
  askPlace: {
    es: "No sé dónde estás y NIDO no detecta tu ubicación. Dime cerca de qué población busco y lo hago enseguida.",
    en: "I don't know where you are, and NIDO doesn't detect your location. Tell me which town to search near and I'll do it right away.",
    pt: "Não sei onde você está e o NIDO não detecta a sua localização. Diga-me perto de qual localidade devo buscar e faço isso na hora.",
  },
  homeNotSaved: {
    es: "No tengo guardada tu población en tu memoria local, así que «cerca de casa» no resuelve a ningún lugar. Dime el nombre de tu población y busco desde ahí.",
    en: "I don't have your town saved in your local memory, so “near home” doesn't resolve to any place. Tell me the name of your town and I'll search from there.",
    pt: "Não tenho a sua localidade guardada na sua memória local, então «perto de casa» não resolve para lugar nenhum. Diga-me o nome da sua localidade e busco a partir daí.",
  },
  unresolved: {
    es: "No encuentro «{name}» en el índice de poblaciones del paquete de lugares (datos del {date}), así que no puedo buscar desde ahí. Si se escribe con otro nombre, dímelo y lo intento con ese.",
    en: "I can't find “{name}” in the places pack's index of settlements (data from {date}), so I can't search from there. If it is spelled another way, tell me and I'll try that name.",
    pt: "Não encontro «{name}» no índice de localidades do pacote de lugares (dados de {date}), então não consigo buscar a partir daí. Se o nome se escreve de outra forma, diga-me e tento com esse nome.",
  },
  ambiguous: {
    es: "Hay varias poblaciones llamadas «{name}» en los datos del {date}: {candidates}. Dime cuál es y busco desde ahí.",
    en: "There are several settlements called “{name}” in the data from {date}: {candidates}. Tell me which one and I'll search from there.",
    pt: "Há várias localidades chamadas «{name}» nos dados de {date}: {candidates}. Diga-me qual é e busco a partir dela.",
  },
  header: {
    es: "{category} cerca de {origin} (distancias en línea recta):",
    en: "{category} near {origin} (straight-line distances):",
    pt: "{category} perto de {origin} (distâncias em linha reta):",
  },
  headerAny: {
    es: "La ayuda más cercana a {origin}, por tipo (distancias en línea recta):",
    en: "The nearest help to {origin}, by type (straight-line distances):",
    pt: "A ajuda mais próxima de {origin}, por tipo (distâncias em linha reta):",
  },
  noResults: {
    es: "No hay {category} dentro de {radius} km de {origin} en los datos del {date}. No amplío el radio por mi cuenta: si quieres, dime otra población cercana y busco desde ahí.",
    en: "There are no {category} within {radius} km of {origin} in the data from {date}. I don't widen the radius on my own: if you like, name another nearby town and I'll search from there.",
    pt: "Não há {category} dentro de {radius} km de {origin} nos dados de {date}. Não amplio o raio por conta própria: se quiser, diga outra localidade próxima e busco a partir dela.",
  },
  noneInRadius: {
    es: "ninguno dentro de {radius} km en estos datos",
    en: "none within {radius} km in this data",
    pt: "nenhum dentro de {radius} km nestes dados",
  },
  noResultsAny: {
    es: "No hay ayuda de ningún tipo dentro de {radius} km de {origin} en los datos del {date}. No amplío el radio por mi cuenta: si quieres, dime otra población cercana y busco desde ahí.",
    en: "There is no help of any kind within {radius} km of {origin} in the data from {date}. I don't widen the radius on my own: if you like, name another nearby town and I'll search from there.",
    pt: "Não há ajuda de nenhum tipo dentro de {radius} km de {origin} nos dados de {date}. Não amplio o raio por conta própria: se quiser, diga outra localidade próxima e busco a partir dela.",
  },
  savedOriginNote: {
    es: "Busco desde tu población guardada, {origin}.",
    en: "Searching from your saved town, {origin}.",
    pt: "Busco a partir da sua localidade guardada, {origin}.",
  },
} as const;

type MsgKey = keyof typeof M;

function say(key: MsgKey, lang: PlacesLang, vars: Record<string, string> = {}): string {
  let text: string = M[key][lang];
  for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, v);
  return text;
}

const CATEGORY_LABEL: Record<PlacesCategory, Record<PlacesLang, string>> = {
  water: { es: "Puntos de agua potable", en: "Drinking water points", pt: "Pontos de água potável" },
  hospital: { es: "Hospitales", en: "Hospitals", pt: "Hospitais" },
  clinic: { es: "Clínicas", en: "Clinics", pt: "Clínicas" },
  pharmacy: { es: "Farmacias", en: "Pharmacies", pt: "Farmácias" },
  fire_station: { es: "Estaciones de bomberos", en: "Fire stations", pt: "Quartéis de bombeiros" },
  police: { es: "Comisarías", en: "Police stations", pt: "Delegacias" },
  shelter_assistance: {
    es: "Refugios de asistencia (albergues)",
    en: "Assistance shelters",
    pt: "Abrigos de assistência",
  },
  shelter_weather: {
    es: "Refugios contra la intemperie",
    en: "Weather shelters",
    pt: "Abrigos contra intempéries",
  },
};

const UNNAMED_LABEL: Record<PlacesCategory, Record<PlacesLang, string>> = {
  water: { es: "Punto de agua potable", en: "Drinking water point", pt: "Ponto de água potável" },
  hospital: { es: "Hospital sin nombre", en: "Unnamed hospital", pt: "Hospital sem nome" },
  clinic: { es: "Clínica sin nombre", en: "Unnamed clinic", pt: "Clínica sem nome" },
  pharmacy: { es: "Farmacia sin nombre", en: "Unnamed pharmacy", pt: "Farmácia sem nome" },
  fire_station: {
    es: "Estación de bomberos sin nombre",
    en: "Unnamed fire station",
    pt: "Quartel de bombeiros sem nome",
  },
  police: { es: "Comisaría sin nombre", en: "Unnamed police station", pt: "Delegacia sem nome" },
  shelter_assistance: {
    es: "Refugio de asistencia sin nombre",
    en: "Unnamed assistance shelter",
    pt: "Abrigo de assistência sem nome",
  },
  shelter_weather: {
    es: "Refugio contra la intemperie sin nombre",
    en: "Unnamed weather shelter",
    pt: "Abrigo contra intempéries sem nome",
  },
};

const CARDINAL: Record<PlacesLang, string[]> = {
  es: ["al norte", "al noreste", "al este", "al sureste", "al sur", "al suroeste", "al oeste", "al noroeste"],
  en: ["to the north", "to the northeast", "to the east", "to the southeast", "to the south", "to the southwest", "to the west", "to the northwest"],
  pt: ["ao norte", "a nordeste", "a leste", "a sudeste", "ao sul", "a sudoeste", "a oeste", "a noroeste"],
};

function formatDistance(km: number, lang: PlacesLang): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  const fixed = km.toFixed(1);
  return `${lang === "en" ? fixed : fixed.replace(".", ",")} km`;
}

function formatPlaceLine(
  place: { name: string | null; cat: PlacesCategory; distanceKm: number; bearingDeg: number },
  lang: PlacesLang,
): string {
  const name = place.name ?? UNNAMED_LABEL[place.cat][lang];
  const cardinal = CARDINAL[lang][cardinalIndex(place.bearingDeg)];
  return `• ${name} · ${formatDistance(place.distanceKm, lang)} ${cardinal} (${Math.round(place.bearingDeg)}°)`;
}

// ---------------------------------------------------------------------
// La extracción: categoría del conjunto sellado + origen
// nombrado, por la forma de la petición, en los tres idiomas.
// ---------------------------------------------------------------------

function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

interface LangShape {
  lang: PlacesLang;
  nearMarker: string;
  homeWords: string[];
  meWords: string[];
  helpPhrases: string[];
  categories: Array<[string, PlacesCategoryAsk]>;
}

const SHAPES: LangShape[] = [
  {
    lang: "es",
    nearMarker: "cerca de",
    homeWords: ["casa"],
    meWords: ["mi", "mí"],
    helpPhrases: ["buscar ayuda", "ayuda"],
    categories: [
      ["refugio contra la tormenta", "shelter_weather"],
      ["refugio para tormentas", "shelter_weather"],
      ["refugio de asistencia", "shelter_assistance"],
      ["punto de agua", "water"],
      ["agua potable", "water"],
      ["estacion de bomberos", "fire_station"],
      ["albergue", "shelter_assistance"],
      ["refugio", "shelters"],
      ["hospital", "hospital"],
      ["clinica", "clinic"],
      ["farmacia", "pharmacy"],
      ["bomberos", "fire_station"],
      ["policia", "police"],
      ["agua", "water"],
    ],
  },
  {
    lang: "en",
    nearMarker: "near",
    homeWords: ["home"],
    meWords: ["me"],
    helpPhrases: ["find help", "help"],
    categories: [
      ["assistance shelter", "shelter_assistance"],
      ["storm shelter", "shelter_weather"],
      ["weather shelter", "shelter_weather"],
      ["drinking water", "water"],
      ["water point", "water"],
      ["fire station", "fire_station"],
      ["firefighters", "fire_station"],
      ["shelter", "shelters"],
      ["hospital", "hospital"],
      ["clinic", "clinic"],
      ["pharmacy", "pharmacy"],
      ["drugstore", "pharmacy"],
      ["police", "police"],
      ["water", "water"],
    ],
  },
  {
    lang: "pt",
    nearMarker: "perto de",
    homeWords: ["casa"],
    meWords: ["mim"],
    helpPhrases: ["buscar ajuda", "ajuda"],
    categories: [
      ["abrigo de assistencia", "shelter_assistance"],
      ["abrigo contra tempestade", "shelter_weather"],
      ["ponto de agua", "water"],
      ["agua potavel", "water"],
      ["albergue", "shelter_assistance"],
      ["abrigo", "shelters"],
      ["hospital", "hospital"],
      ["clinica", "clinic"],
      ["farmacia", "pharmacy"],
      ["bombeiros", "fire_station"],
      ["policia", "police"],
      ["agua", "water"],
    ],
  },
];

function extractWithShape(text: string, shape: LangShape): PlacesAction | null {
  const folded = fold(text);
  const markerAt = folded.indexOf(shape.nearMarker);
  if (markerAt < 0) return null;
  // La categoría se busca en todo el texto (suele ir antes del
  // marcador: «una farmacia cerca de Tucson»).
  let category: PlacesCategoryAsk | null = null;
  for (const [phrase, cat] of shape.categories) {
    if (new RegExp(`\\b${phrase}\\b`).test(folded)) {
      category = cat;
      break;
    }
  }
  if (category === null) {
    const before = folded.slice(0, markerAt);
    if (shape.helpPhrases.some((h) => before.includes(h))) category = "any";
    else return null;
  }
  // El origen es lo que sigue al marcador, limpio de cierre.
  let originText = text.slice(markerAt + shape.nearMarker.length).trim();
  originText = originText.replace(/(?<![?.!…])[?.!…]+\s*$/, "").trim();
  originText = originText.replace(/(?<!\s)\s+(por favor|please|por gentileza)$/i, "").trim();
  if (!originText) return null;
  const foldedOrigin = fold(originText);
  if (shape.meWords.some((w) => foldedOrigin === fold(w))) {
    return { kind: "nearby", category, origin: { type: "me" }, radiusKm: PLACES_DEFAULT_RADIUS_KM, lang: shape.lang };
  }
  if (shape.homeWords.some((w) => foldedOrigin === fold(w))) {
    return { kind: "nearby", category, origin: { type: "home" }, radiusKm: PLACES_DEFAULT_RADIUS_KM, lang: shape.lang };
  }
  return {
    kind: "nearby",
    category,
    origin: { type: "named", name: originText },
    radiusKm: PLACES_DEFAULT_RADIUS_KM,
    lang: shape.lang,
  };
}

/**
 * La extracción pura: la acción de lugares que el texto trae,
 * o null si la petición no es de esta vía (sin marcador de
 * cercanía, sin categoría del conjunto ni petición de ayuda, o
 * sin origen en el texto).
 */
export function extractPlacesAction(text: string): PlacesAction | null {
  for (const shape of SHAPES) {
    const action = extractWithShape(text, shape);
    if (action) return action;
  }
  return null;
}

// ---------------------------------------------------------------------
// La ejecución: las conductas gobernadas, en su orden.
// ---------------------------------------------------------------------

const MAX_SERVED_PER_CATEGORY = 10;

export async function runPlacesAction(action: PlacesAction, deps: PlacesDeps): Promise<PlacesOutcome> {
  const lang = action.lang;
  const done = (response: string, result: string): PlacesOutcome => ({
    response,
    toolUses: [{ name: TOOL_NAME, result }],
  });
  if (deps.isDisabled?.(TOOL_NAME)) {
    return done(say("disabled", lang), "find_help_nearby desactivada por la persona.");
  }
  const handles = deps.packs();
  if (handles.length === 0) {
    return done(say("noPack", lang), "Sin paquete de lugares instalado: abstención dicha, sin inventar.");
  }
  // El origen, en su forma: nombrado, o la población guardada
  // para «casa» y para «mí» (nunca una posición detectada).
  let originName: string | null = null;
  let fromSaved = false;
  if (action.origin.type === "named") {
    originName = action.origin.name;
  } else if (action.origin.type === "home") {
    originName = await deps.homePlace();
    if (!originName) return done(say("homeNotSaved", lang), "«Cerca de casa» sin población guardada: se pide el lugar.");
    fromSaved = true;
  } else {
    originName = await deps.homePlace();
    if (!originName) return done(say("askPlace", lang), "«Cerca de mí» sin lugar nombrado ni guardado: se pide el lugar.");
    fromSaved = true;
  }
  // La resolución corre sobre los paquetes instalados en su
  // orden: el primero que resuelve o declara ambigüedad manda;
  // si ninguno resuelve, la abstención nombra el índice del
  // primer paquete, con su fecha.
  let handle: PlacesPackHandle | null = null;
  let settlement: PlacesSettlement | null = null;
  let ambiguous: { handle: PlacesPackHandle; candidates: PlacesSettlement[] } | null = null;
  for (const h of handles) {
    const r = resolveOrigin(h, originName);
    if (r.kind === "resolved") {
      handle = h;
      settlement = r.settlement;
      break;
    }
    if (r.kind === "ambiguous" && !ambiguous) {
      ambiguous = { handle: h, candidates: r.candidates };
    }
  }
  if (ambiguous && !settlement) {
    const candidates = ambiguous.candidates
      .map(
        (c) =>
          `${c.name}${c.population != null ? ` (${c.population.toLocaleString("en-US")} hab.)` : ""} (${c.lat.toFixed(2)}, ${c.lon.toFixed(2)})`,
      )
      .join("; ");
    return done(
      say("ambiguous", lang, {
        name: originName,
        date: ambiguous.handle.summary.dataDate,
        candidates,
      }),
      "Origen ambiguo declarado con sus candidatos: la búsqueda no corre.",
    );
  }
  if (!handle || !settlement) {
    return done(
      say("unresolved", lang, { name: originName, date: handles[0].summary.dataDate }),
      "Origen no resuelto, declarado sin sustituirlo por el más parecido.",
    );
  }
  const date = handle.summary.dataDate;
  const dataLine = say("dataLine", lang, { date });
  const cats: PlacesCategory[] =
    action.category === "any"
      ? [...PLACES_CATEGORIES]
      : action.category === "shelters"
        ? ["shelter_assistance", "shelter_weather"]
        : [action.category];
  const lines: string[] = [];
  if (fromSaved) lines.push(say("savedOriginNote", lang, { origin: settlement.name }));
  if (action.category === "any") {
    lines.push(say("headerAny", lang, { origin: settlement.name }));
    let anyFound = false;
    for (const cat of cats) {
      const found = searchNearby(handle, settlement, cat, action.radiusKm);
      if (found.length > 0) {
        anyFound = true;
        lines.push(`${CATEGORY_LABEL[cat][lang]}: ${formatPlaceLine(found[0], lang).slice(2)}`);
      }
    }
    if (!anyFound) {
      lines.push(
        say("noResultsAny", lang, {
          radius: String(action.radiusKm),
          origin: settlement.name,
          date,
        }),
      );
    }
  } else if (action.category === "shelters") {
    for (const cat of cats) {
      const found = searchNearby(handle, settlement, cat, action.radiusKm);
      lines.push(say("header", lang, { category: CATEGORY_LABEL[cat][lang], origin: settlement.name }));
      if (found.length === 0) {
        lines.push(`• ${say("noneInRadius", lang, { radius: String(action.radiusKm) })}`);
      } else {
        for (const place of found.slice(0, MAX_SERVED_PER_CATEGORY)) {
          lines.push(formatPlaceLine(place, lang));
        }
      }
    }
  } else {
    const cat = cats[0];
    const found = searchNearby(handle, settlement, cat, action.radiusKm);
    if (found.length === 0) {
      const label = CATEGORY_LABEL[cat][lang];
      lines.push(
        say("noResults", lang, {
          category: label.charAt(0).toLowerCase() + label.slice(1),
          radius: String(action.radiusKm),
          origin: settlement.name,
          date,
        }),
      );
    } else {
      lines.push(say("header", lang, { category: CATEGORY_LABEL[cat][lang], origin: settlement.name }));
      for (const place of found.slice(0, MAX_SERVED_PER_CATEGORY)) {
        lines.push(formatPlaceLine(place, lang));
      }
    }
  }
  lines.push(dataLine);
  return done(lines.join("\n"), `Lugares servidos desde el paquete instalado (datos del ${date}).`);
}

/**
 * La forma que el pipeline consume: el texto del bloque de
 * lugares para este turno, o null si el texto no es una
 * petición de esta vía. Los paquetes se abren y se cierran
 * dentro de la llamada.
 */
export async function placesTurnText(
  query: string,
  deps: Omit<PlacesDeps, "packs"> & { packs?: PlacesDeps["packs"] },
): Promise<string | null> {
  const action = extractPlacesAction(query);
  if (!action) return null;
  const handles = (deps.packs ?? openInstalledPlacesPacks)();
  try {
    const outcome = await runPlacesAction(action, { ...deps, packs: () => handles });
    return outcome.response;
  } finally {
    if (!deps.packs) closePlacesPacks(handles);
  }
}

// ---------------------------------------------------------------------
// Las dependencias de producción.
// ---------------------------------------------------------------------

/**
 * La población guardada en la memoria local: los hechos del
 * dueño que dicen dónde vive, en las formas selladas de los
 * tres idiomas. Sin hecho de residencia, no hay población
 * guardada y manda la conducta de pedir el lugar.
 */
const HOME_PATTERNS: RegExp[] = [
  /\bvivo en\s+(.+?)(?:[.,;]|\s+desde\s|\s+con\s|$)/i,
  /\bmi casa (?:está|esta) en\s+(.+?)(?:[.,;]|$)/i,
  /\bi live in\s+(.+?)(?:[.,;]|$)/i,
  /\bmy home is in\s+(.+?)(?:[.,;]|$)/i,
  /\bmoro em\s+(.+?)(?:[.,;]|$)/i,
  /\bminha casa fica em\s+(.+?)(?:[.,;]|$)/i,
];

export async function savedHomePlace(): Promise<string | null> {
  try {
    const { getOwnerFacts } = await import("../memory/memoryStore.js");
    const facts = await getOwnerFacts(50);
    for (const fact of facts) {
      for (const pattern of HOME_PATTERNS) {
        const m = pattern.exec(fact.content);
        if (m) {
          const name = m[1].trim().replace(/\s+/g, " ");
          if (name) return name;
        }
      }
    }
  } catch {
    // Sin memoria legible no hay población guardada: la
    // conducta honesta es pedir el lugar, no suponerlo.
  }
  return null;
}

