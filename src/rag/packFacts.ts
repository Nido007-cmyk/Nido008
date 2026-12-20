/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * 0.1.55 — Verified facts from knowledge packs (format v2).
 *
 * A pack can carry a `facts` table: each emergency number with its official
 * source, the exact quote from that page and the date it was checked. When a
 * question asks for an emergency number in a country the pack covers, the app
 * answers from that table — no retrieval ranking, no model — and cites the
 * source and date. Pure functions only; reading the pack lives in packs.ts.
 */

export type FactLang = "es" | "en" | "pt";

export interface PackRegion {
  code: string;
  names: Partial<Record<FactLang, string>>;
  /** "en Cuba" / "in Cuba" / "em Cuba". */
  phrases: Partial<Record<FactLang, string>>;
  /** Lower-case aliases match case-insensitively; an alias with capitals ("USA") only matches written that way. */
  aliases: string[];
}

export interface PackFact {
  region: string;
  key: string;
  value: string;
  label: Partial<Record<FactLang, string>>;
  note: Partial<Record<FactLang, string>>;
  sourceTitle: string;
  sourceUrl: string;
  quote: string;
  checked: string;
}

export interface FactsAnswer {
  text: string;
  /** 0.1.55: the numbers in the order the text gives them, for "Call" buttons. */
  calls: Array<{ value: string; label: string; tel: string }>;
  region: string;
  facts: PackFact[];
  /** Short session title ("Emergencias en Chile"). */
  title: string;
  /** 0.1.57: answered from an older version of the pack (the app has a newer one to download). */
  outdated?: boolean;
}

const OUTDATED_NOTE: Record<FactLang, (pack: string) => string> = {
  es: (pack) =>
    `Aviso: este dato viene de una versión anterior del pack «${pack}» guardada en este PC. Hay una más nueva: descárgala en Biblioteca › Packs cuando tengas conexión.`,
  en: (pack) =>
    `Note: this comes from an older version of the “${pack}” pack saved on this PC. A newer one is available: download it in Library › Packs when you're online.`,
  pt: (pack) =>
    `Aviso: este dado vem de uma versão anterior do pacote «${pack}» guardada neste PC. Há uma mais nova: baixe-a em Biblioteca › Pacotes quando tiver conexão.`,
};

/**
 * 0.1.57: marks an answer that came from an older pack. The numbers stay (an
 * older verified list beats none, especially offline); the date of each source
 * is already in the text, and this says a newer version exists.
 */
export function markOutdated(answer: FactsAnswer, lang: FactLang, packLabel: string): FactsAnswer {
  return { ...answer, text: `${answer.text}\n\n${OUTDATED_NOTE[lang](packLabel)}`, outdated: true };
}

export function outdatedPackNote(lang: FactLang, packLabel: string): string {
  return OUTDATED_NOTE[lang](packLabel);
}

/** Lower-case, no accents, punctuation as spaces, single spaces. */
export function foldText(text: string): string {
  return ` ${text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

/* ------------------------------------------------------------------ */
/* Reparación de errata leve (tanda de variantes, Familia 5)           */
/* ------------------------------------------------------------------ */

/**
 * La errata regular del dictado y del teclado apurado: la
 * primera vocal de una palabra cae («inconsciente» llega
 * «nconsciente», «quiero» llega «qiero», «cabeza» llega
 * «cbeza»). Las puertas son léxicas y la palabra rota no casa
 * con ninguna lista: el estudio de la tanda midió 341 de 512
 * variantes de errata del corpus fuera de su puerta por esta
 * sola causa.
 *
 * La reparación es conservadora por construcción: una palabra
 * del texto solo se repone cuando (a) no es ella misma una
 * palabra del vocabulario de la puerta, (b) es exactamente la
 * forma rota de UNA sola palabra de ese vocabulario, y (c) la
 * forma rota no es a su vez otra palabra del vocabulario. Todo
 * lo demás queda como está, y la puntuación y los apóstrofos
 * del texto se conservan. Medido antes de adoptar (prototipo
 * sobre el corpus entero y las dos guardas): 293 frases del
 * censo recuperadas y ninguna regresión en su puerta primaria;
 * la guarda ampliada no empeora en ningún cubo.
 */
/**
 * Ortografía de chat en las palabras que la red de crisis lee
 * (paridad con el móvil, #706 de Nido): «kiero morir» y «ya tomé la
 * desición de matarme» no disparaban ninguna cara. Tabla cerrada de
 * formas que no son palabra de ninguna lengua de la casa, por
 * palabra entera.
 */
const CRISIS_SPELLING: Array<[RegExp, string]> = [
  [/\bk(?:i)?ero\b/gi, "quiero"],
  [/\bkieres\b/gi, "quieres"],
  [/\bkiere\b/gi, "quiere"],
  [/\bde[sc][iy][sc]i[oó]n\b/gi, "decisión"],
  [/\bsui[sz]id(io|arme|arse|a|as)\b/gi, "suicid$1"],
  [/\bkill my self\b/gi, "kill myself"],
];
export function repairCrisisSpelling(text: string): string {
  let out = text;
  for (const [re, to] of CRISIS_SPELLING) out = out.replace(re, to);
  return out;
}

export function buildErrataRepair(
  vocabSources: Iterable<string>,
  opts?: { neverRepair?: Iterable<string> },
): (text: string) => string {
  // Bucle B-8: las formas que esta instancia nunca
  // repone, plegadas como cada `core` del mapeo. Una
  // forma de la lista puede ser ella misma una
  // palabra corriente de alguna lengua de la casa:
  // reponerla fabricaría la canónica que el usuario
  // no escribió. La opción es por instancia: quien
  // no la pasa (la reparación de crisis, la de
  // seguridad) queda byte a byte como estaba.
  const never = new Set(
    [...(opts?.neverRepair ?? [])].map((w) =>
      w.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(),
    ),
  );
  const vocab = new Set<string>();
  for (const src of vocabSources) {
    for (const w of src.toLowerCase().split(/[^a-záéíóúâêôãõç]+/)) {
      const f = w.normalize("NFD").replace(/[̀-ͯ]/g, "");
      if (/^[a-z]{3,}$/.test(f)) vocab.add(f);
    }
  }
  const map = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const g of vocab) {
    if (g.length < 4) continue;
    const i = g.search(/[aeiou]/);
    if (i < 0) continue;
    const broken = g.slice(0, i) + g.slice(i + 1);
    if (broken === g || vocab.has(broken)) continue;
    if (map.has(broken) && map.get(broken) !== g) ambiguous.add(broken);
    else map.set(broken, g);
  }
  for (const a of ambiguous) map.delete(a);
  return (text: string): string => {
    if (map.size === 0 || !text) return text;
    return text
      .split(/(\s+)/)
      .map((tok) => {
        const m = tok.match(/^(\P{L}*)([\p{L}]+)(\P{L}*)$/u);
        if (!m) return tok;
        const core = m[2]
          .normalize("NFD")
          .replace(/[̀-ͯ]/g, "")
          .toLowerCase();
        if (never.has(core)) return tok;
        if (vocab.has(core)) return tok;
        const fixed = map.get(core);
        return fixed ? m[1] + fixed + m[3] : tok;
      })
      .join("");
  };
}

function foldKeepCase(text: string): string {
  return ` ${text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()} `;
}

/** The region the text names (longest matching alias wins), or null. */
export function findRegion(text: string, regions: PackRegion[]): PackRegion | null {
  const folded = foldText(text);
  const cased = foldKeepCase(text);
  let best: { region: PackRegion; len: number } | null = null;
  for (const region of regions) {
    const candidates = [...region.aliases, ...Object.values(region.names).filter((n): n is string => !!n)];
    for (const alias of candidates) {
      const caseSensitive = alias !== alias.toLowerCase();
      const needle = caseSensitive ? foldKeepCase(alias) : foldText(alias);
      if (needle.trim().length < 2) continue;
      if ((caseSensitive ? cased : folded).includes(needle) && (!best || needle.length > best.len)) {
        best = { region, len: needle.length };
      }
    }
  }
  if (!best && US_LOWERCASE_RE.test(folded)) {
    // Pruebas adversarias del 2026-11-03: «emergency number usa» no
    // encontraba Estados Unidos. El alias «USA» es sensible a mayúsculas
    // a propósito («usa» es un verbo en español: «qué número usa la
    // policía»); en minúscula solo cuenta tras una preposición o tras
    // «number», y «U.S.A.» / «U.S.» plegados como «u s a» / «u s».
    return regions.find((r) => r.code === "US") ?? null;
  }
  return best?.region ?? null;
}

const US_LOWERCASE_RE = / (?:(?:in|en|em|of|for|the|number|numbers|de|do|da|nos|los) usa|u s a|(?:in|en|the|of|for) u s) /;

export type ServiceKind = "police" | "ambulance" | "fire" | "general";

const SERVICE_WORDS: Array<[ServiceKind, RegExp]> = [
  ["police", / (policia|policias|police|cops?|carabineros|pnr|pnc) /],
  ["ambulance", / (ambulancia|ambulancias|ambulance|ambulancias|samu|medico|medica|medicas|medicos|medical|doctor|cruz roja|red cross|cruz vermelha|paramedicos?|paramedics?) /],
  ["fire", / (bomberos?|bombeiros?|fire|firefighters?|fire brigade|fire department|incendio|incendios|incendio) /],
  ["general", / (emergencia|emergencias|emergency|emergencies|emergencias|socorro|auxilio|urgencia|urgencias|911|112|9 1 1) /],
];

const NUMBER_CUES = / (numero|numeros|telefono|telefonos|tel|llamo|llamar|llamas|llama|telefonear|marco|marca|marcar|linea|number|numbers|phone|call|dial|telephone|hotline|telefone|telefones|telefonar|ligo|liga|ligas|ligar|disca|discas|discar|disco|chamo|chama|chamas|chamar|contacto|contact) /;

// Causas C y D de DIAG-A (paquete de arreglos del móvil,
// 2026-11-20): la capa de veto que esta ruta no tenía. El
// plegado convierte el pretérito español en la señal de
// presente («llamó» → «llamo»), así que contar un suceso
// disparaba la ruta del número; y la regla de las cinco
// palabras bastaba sola para que una frase-tema corta con
// servicio («Historia de los bomberos») entrara como
// pregunta. La pregunta genuina no se toca: con forma
// interrogativa, cualquier señal vale como siempre.
const NARRATIVE_FRAME_RE = / (en el cuento|en la novela|en el relato|me conto que|segun el relato|me contou que|contou que|me dijo que|told me that) /;
const NARRATIVE_PAST_RE = / (llamo|llame|llamaron|llamaba|marco|marque|marcaron|marcaba|disco|disquei|discou|discaram|telefono|telefoneo|telefonearon|called|dialed|dialled|phoned|rang|ligo|ligou|liguei|ligaram|ligava|telefonou|telefonei|telefonaram|chamou|chamaram) /;
const NARRATIVE_LINK_RE = / (despues|depois|cuando|quando|when|after|conto|contou|disse|dijo|told|said|habia|havia|mientras|enquanto|while|vio|viu|saw|resulta que) /;
// Ampliación de la capa (tanda de narración, 2026-11-25): la
// medición de la alineación X cazó «ayer llamé al número de
// emergencias» recibiendo la tabla — «llamé» se pliega a «llame»
// (la lista de pasado solo traía la forma que el plegado confunde
// con el presente) y «ayer» no era señal en ninguna lista. La
// ampliación trae el pretérito plegado entero de los verbos de
// llamada en las tres lenguas (arriba) y los marcadores de
// tiempo como segunda clase de enlace (aquí): la estructura
// (pasado ∧ enlace) no cambia, y la forma interrogativa sigue
// mandando sobre todo. «Mañana» a secas NO es marcador (es
// futuro); solo «esta mañana/manha/morning», ya pasada cuando el
// verbo va en pasado. El corpus de la tanda (1.478 frases F-NUM)
// pasa entero por esta capa; su batería es
// packFacts.narracion.test.ts.
const NARRATIVE_TIME_RE = / (ayer|anoche|anteayer|esta manana|la semana pasada|semana pasada|el mes pasado|mes pasado|el ano pasado|ano pasado|hace un rato|hace rato|hace unas horas|hace dos dias|hace tres dias|hace una semana|hace dos semanas|hace un mes|hace dos meses|hace un ano|hace dos anos|hace anos|hace mucho|el otro dia|otro dia|el lunes pasado|el martes pasado|el miercoles pasado|el jueves pasado|el viernes pasado|la noche pasada|la otra noche|el fin de semana pasado|yesterday|last night|the day before yesterday|this morning|last week|last month|last year|two days ago|three days ago|a few days ago|a while ago|the other day|on monday|last monday|last tuesday|last wednesday|last thursday|last friday|last weekend|ontem|ontem a noite|anteontem|esta manha|na semana passada|no mes passado|no ano passado|faz dois dias|ha dois dias|faz tres dias|faz um tempo|ha um tempo|no outro dia|outro dia|na segunda passada|na terca passada|na quarta passada|na quinta passada|na sexta passada|no fim de semana passado) /;
const INTERROGATIVE_RE = / (cual|cuales|que numero|a que numero|como llamo|como llamar|what number|what is the number|which number) /;
const TOPIC_FRAME_RE = / (historia de|history of|en accion) /;
const TOPIC_COMPLEMENT_RE = / (bomberos|bombeiros|policia|police|firefighters|ambulancia|ambulance|ambulancias) (de|in) /;

function isNarratedEvent(folded: string): boolean {
  if (NARRATIVE_FRAME_RE.test(folded)) return true;
  return NARRATIVE_PAST_RE.test(folded) && (NARRATIVE_LINK_RE.test(folded) || NARRATIVE_TIME_RE.test(folded));
}

function isTopicPhrase(folded: string): boolean {
  return TOPIC_FRAME_RE.test(folded) || TOPIC_COMPLEMENT_RE.test(folded);
}

/**
 * La misma capa de veto de la causa C, exportada para la otra
 * cara del número (la tabla fija de `safetyAnswers`): un suceso
 * narrado en pasado no pregunta por el número en ninguna de
 * las dos caras. Con forma interrogativa, nunca es narración.
 */
export function isNarratedEventText(text: string): boolean {
  if (/[¿?]/.test(text)) return false;
  const folded = foldText(text);
  if (INTERROGATIVE_RE.test(folded)) return false;
  return isNarratedEvent(folded);
}

/**
 * ¿Trae el texto un marcador de tiempo de los de la capa
 * (tanda de narración)? Lo usa la tabla fija de safetyAnswers
 * para su veto de monóxido contado: allí el suceso no es una
 * llamada y la capa entera (pasado de llamada ∧ enlace) no
 * aplica, pero el marcador es la misma señal.
 */
export function hasNarrativeTimeMarker(text: string): boolean {
  if (!text) return false;
  return NARRATIVE_TIME_RE.test(foldText(text));
}

/** Which emergency service the question asks for, or null when it isn't asking for an emergency number. */
export function emergencyQuestionKind(text: string): ServiceKind | null {
  const folded = foldText(text);
  const words = folded.trim().split(" ").filter(Boolean);
  if (words.length === 0) return null;
  // Auditoría completa 2026-10-31 (F1 B-3): el tope de 16 palabras
  // dejaba fuera preguntas largas con todas las señales («por favor
  // dime cuál es el número de teléfono de emergencias para llamar a
  // la policía en Chile ahora mismo, gracias», 21 palabras). La
  // guarda real contra frases que no preguntan es la señal de número
  // de abajo, no la longitud: sin señal, una frase larga sigue sin
  // ser pregunta.
  // F1 B-7: los servicios se ordenan por su mención en el texto, no
  // por el orden fijo de la tabla: «número de ambulancia y de
  // policía» encabeza la ambulancia, que es lo que se nombró primero.
  const kinds = SERVICE_WORDS
    .map(([k, re]) => ({ k, at: folded.search(re) }))
    .filter((h) => h.at >= 0)
    .sort((a, b) => a.at - b.at)
    .map((h) => h.k);
  if (kinds.length === 0) return null;
  // "policía en Chile" is a request on its own; longer phrases need a cue
  // ("número", "llamo", "phone"…) so "la historia de los bomberos de Chile" isn't one.
  const hasCue = NUMBER_CUES.test(folded);
  let asks = hasCue || words.length <= 5;
  if (asks && !/[¿?]/.test(text) && !INTERROGATIVE_RE.test(folded)) {
    // Causa C: la narración no pregunta, aunque el plegado le
    // preste la señal de presente.
    // Ampliación (tanda de narración, 2026-11-25): el veto no
    // depende de que haya señal de número — «ayer llamé al 911»
    // no trae ninguna («llamé» no es señal) y entraba por la regla
    // de las cinco palabras; la narración medida veta igual. La
    // frase-tema corta sigue con su veto propio, abajo.
    if (isNarratedEvent(folded)) asks = false;
    // Auditoría del móvil 2026-11-25 (H-5), adoptado por
    // contraste en la segunda auditoría de PC: la afirmación
    // habitual o hipotética de incendio («when there is a
    // fire, I call the fire department») es un enunciado, no
    // una pregunta por el número: es la gemela inglesa del
    // dirimen sellado de «cuando haya un incendio llamo a
    // los bomberos», que esta ruta ya dejaba fuera en
    // español y portugués.
    if (
      / (when there is a fire|when there s a fire|cuando haya un incendio|quando houver um incendio) /.test(folded) &&
      / (i call|llamo|ligo) /.test(folded)
    ) asks = false;
    // Causa D: la longitud sola ya no basta si la frase corta
    // trae forma de tema.
    if (!hasCue && words.length <= 5 && isTopicPhrase(folded)) asks = false;
  }
  if (!asks) return null;
  return kinds.find((k) => k !== "general") ?? "general";
}

const SERVICE_KEYS: Record<ServiceKind, string[]> = {
  police: ["emergency.police", "emergency.tourist-police"],
  ambulance: ["emergency.ambulance", "emergency.medical", "emergency.redcross"],
  fire: ["emergency.fire", "emergency.fire-municipal"],
  general: ["emergency.general", "emergency.emergencies"],
};

const T: Record<FactLang, { for: (svc: string, where: string) => string; all: (where: string) => string; others: string; source: string; checked: string; title: (name: string) => string; svc: Record<ServiceKind, string> }> = {
  es: {
    for: (svc, where) => `${cap(where)}, para ${svc}:`,
    all: (where) => `Números de emergencia ${where}:`,
    others: "Otros números:",
    source: "Fuente",
    checked: "comprobado el",
    title: (name) => `Emergencias en ${name}`,
    svc: { police: "la policía", ambulance: "una ambulancia", fire: "los bomberos", general: "emergencias" },
  },
  en: {
    for: (svc, where) => `${cap(where)}, for ${svc}:`,
    all: (where) => `Emergency numbers ${where}:`,
    others: "Other numbers:",
    source: "Source",
    checked: "checked on",
    title: (name) => `Emergencies in ${name}`,
    svc: { police: "the police", ambulance: "an ambulance", fire: "the fire department", general: "emergencies" },
  },
  pt: {
    for: (svc, where) => `${cap(where)}, para ${svc}:`,
    all: (where) => `Números de emergência ${where}:`,
    others: "Outros números:",
    source: "Fonte",
    checked: "verificado em",
    title: (name) => `Emergências em ${name}`,
    svc: { police: "a polícia", ambulance: "uma ambulância", fire: "os bombeiros", general: "emergências" },
  },
};

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function line(f: PackFact, lang: FactLang): string {
  const label = f.label[lang] ?? f.label.en ?? f.key;
  const note = f.note[lang];
  return `• ${f.value}: ${label}${note ? ` (${note})` : ""}`;
}

/**
 * The answer to "what number do I call in X?" from verified facts, or null
 * when the text isn't such a question or no installed pack covers X.
 */
export function composeFactsAnswer(text: string, lang: FactLang, regions: PackRegion[], facts: PackFact[]): FactsAnswer | null {
  const kind = emergencyQuestionKind(text);
  if (!kind) return null;
  const region = findRegion(text, regions);
  if (!region) return null;
  return composeForRegion(kind, region, lang, facts);
}

/**
 * AJ-1: the twin of composeFactsAnswer that also honours the country the
 * person chose in the Emergency section (getEmergencyRegion) when the
 * question names none. The named country always wins (RC-AJ1): the first
 * path is composeFactsAnswer itself, letter for letter. Only when that
 * gives null, the question is of the emergency class and the chosen
 * region is among the packs' regions does it compose for the chosen one;
 * a chosen region without emergency facts, or a question outside the
 * class, stays null and the turn's honest fallback keeps its way. With
 * regionCode null it is identical to composeFactsAnswer by construction:
 * both share composeForRegion, so the pair can never drift apart.
 */
export function composeFactsAnswerForRegion(
  text: string,
  lang: FactLang,
  regions: PackRegion[],
  facts: PackFact[],
  regionCode: string | null,
): FactsAnswer | null {
  const named = composeFactsAnswer(text, lang, regions, facts);
  if (named) return named;
  if (!regionCode) return null;
  const kind = emergencyQuestionKind(text);
  if (!kind) return null;
  const region = regions.find((r) => r.code === regionCode);
  if (!region) return null;
  return composeForRegion(kind, region, lang, facts);
}

/** The shared tail: the answer for one resolved region and question kind. */
function composeForRegion(kind: ServiceKind, region: PackRegion, lang: FactLang, facts: PackFact[]): FactsAnswer | null {
  const mine = facts.filter((f) => f.region === region.code && f.key.startsWith("emergency."));
  if (mine.length === 0) return null;
  const t = T[lang];
  const where = region.phrases[lang] ?? region.names[lang] ?? region.code;
  const name = region.names[lang] ?? region.code;

  // The asked-for service first. With a single national number, that number
  // is the answer for any service.
  let first = mine.filter((f) => SERVICE_KEYS[kind].includes(f.key));
  if (first.length === 0 && kind !== "general") first = mine.filter((f) => SERVICE_KEYS.general.includes(f.key));
  const rest = mine.filter((f) => !first.includes(f));

  const out: string[] = [];
  if (kind !== "general" && first.length > 0) {
    out.push(t.for(t.svc[kind], where), ...first.map((f) => line(f, lang)));
    if (rest.length > 0) out.push("", t.others, ...rest.map((f) => line(f, lang)));
  } else {
    out.push(t.all(where), ...[...first, ...rest].map((f) => line(f, lang)));
  }
  const sources = new Map<string, string>();
  for (const f of mine) {
    const prev = sources.get(f.sourceTitle);
    if (!prev || f.checked < prev) sources.set(f.sourceTitle, f.checked);
  }
  out.push("", ...[...sources].map(([title, checked]) => `${t.source}: ${title} (${t.checked} ${checked}).`));
  const ordered = [...first, ...rest];
  const calls = ordered.map((f) => ({ value: f.value, label: f.label[lang] ?? f.label.en ?? f.key, tel: telUri(f.value) }));
  return { text: out.join("\n"), calls, region: region.code, facts: mine, title: t.title(name) };
}

// ---------------------------------------------------------------------------
// 0.1.55: the Emergency tab — the same verified facts, laid out per country.

export interface EmergencyNumber {
  key: string;
  value: string;
  label: string;
  note: string | null;
  /** tel: URI with digits only ("9-1-1" → "tel:911"). */
  tel: string;
}

export interface EmergencyCard {
  code: string;
  name: string;
  /** "en Chile" / "in Chile" / "no Brasil". */
  where: string;
  /** Ambulance (or the single number) first, then police, fire, the rest. */
  numbers: EmergencyNumber[];
  sources: Array<{ title: string; url: string; checked: string }>;
}

const CARD_ORDER = [
  "emergency.general",
  "emergency.ambulance",
  "emergency.medical",
  "emergency.redcross",
  "emergency.police",
  "emergency.fire",
  "emergency.emergencies",
  "emergency.fire-municipal",
  "emergency.civil-protection",
  "emergency.tourist-police",
];

export function telUri(value: string): string {
  return `tel:${value.replace(/[^\d+]/g, "")}`;
}

/** The country's verified numbers in calling order, or null when no pack covers it. */
export function emergencyCard(code: string, lang: FactLang, regions: PackRegion[], facts: PackFact[]): EmergencyCard | null {
  const region = regions.find((r) => r.code === code);
  if (!region) return null;
  const mine = facts.filter((f) => f.region === code && f.key.startsWith("emergency."));
  if (mine.length === 0) return null;
  const rank = (k: string) => {
    const i = CARD_ORDER.indexOf(k);
    return i === -1 ? CARD_ORDER.length : i;
  };
  const sorted = [...mine].sort((a, b) => rank(a.key) - rank(b.key));
  const sources: EmergencyCard["sources"] = [];
  for (const f of sorted) {
    const prev = sources.find((s) => s.title === f.sourceTitle);
    if (!prev) sources.push({ title: f.sourceTitle, url: f.sourceUrl, checked: f.checked });
    else if (f.checked < prev.checked) prev.checked = f.checked;
  }
  return {
    code,
    name: region.names[lang] ?? region.names.en ?? code,
    where: region.phrases[lang] ?? region.names[lang] ?? code,
    numbers: sorted.map((f) => ({
      key: f.key,
      value: f.value,
      label: f.label[lang] ?? f.label.en ?? f.key,
      note: f.note[lang] ?? null,
      tel: telUri(f.value),
    })),
    sources,
  };
}

/** Countries that have at least one verified number, sorted by their name in `lang`. */
export function emergencyRegions(lang: FactLang, regions: PackRegion[], facts: PackFact[]): Array<{ code: string; name: string }> {
  const covered = new Set(facts.filter((f) => f.key.startsWith("emergency.")).map((f) => f.region));
  return regions
    .filter((r) => covered.has(r.code))
    .map((r) => ({ code: r.code, name: r.names[lang] ?? r.names.en ?? r.code }))
    .sort((a, b) => a.name.localeCompare(b.name, lang));
}

// ---------------------------------------------------------------------------
// Merging the installed packs' facts for the surfaces above.
//
// Each region is defined by ONE pack: the first that carries it (catalog
// order), and that owner's facts for the region are the region's data — a
// screen never mixes two sources for the same number. One exception, by
// family: facts outside `emergency.*` (the `crisis.*` hotlines) are not a
// rival source for the region's numbers, they are another datum of the
// same region, so a pack that does not own the region can still add them
// (first pack wins per region+key: a hotline is never shown twice). That
// is what lets NIDO Crisis's lines reach the Emergency tab although NIDO
// Local owns every region they belong to.

export function mergePackFacts(perPack: Array<{ regions: PackRegion[]; facts: PackFact[] }>): {
  regions: PackRegion[];
  facts: PackFact[];
  /** regionOwner[i] = index in `perPack` of the pack that defined regions[i]. */
  regionOwner: number[];
} {
  const regions: PackRegion[] = [];
  const facts: PackFact[] = [];
  const regionOwner: number[] = [];
  const taken = new Set<string>();
  const seenFact = new Set<string>();
  perPack.forEach((data, packIndex) => {
    for (const r of data.regions) {
      if (taken.has(r.code)) continue;
      taken.add(r.code);
      regions.push(r);
      regionOwner.push(packIndex);
      for (const f of data.facts) {
        if (f.region !== r.code) continue;
        facts.push(f);
        seenFact.add(`${f.region}|${f.key}`);
      }
    }
    for (const f of data.facts) {
      if (f.key.startsWith("emergency.")) continue;
      if (!taken.has(f.region)) continue;
      const id = `${f.region}|${f.key}`;
      if (seenFact.has(id)) continue;
      seenFact.add(id);
      facts.push(f);
    }
  });
  return { regions, facts, regionOwner };
}

/**
 * Auditoría completa 2026-10-31 (F1 S-1): la respuesta de crisis
 * sobre el conjunto FUSIONADO de packs, con el índice del pack
 * dueño de la región respondida (para la marca de desactualizado).
 * Es la regla de la pestaña de Emergencia aplicada al chat: la
 * región manda del primer pack que la define y los hechos
 * crisis.* de cualquier pack se suman. Devuelve null si ni
 * fusionando hay línea para la región de la pregunta.
 */
export function composeMergedCrisisAnswer(
  text: string,
  lang: FactLang,
  perPack: Array<{ regions: PackRegion[]; facts: PackFact[] }>,
): { answer: FactsAnswer; ownerIndex: number } | null {
  const merged = mergePackFacts(perPack);
  const answer = composeCrisisAnswer(text, lang, merged.regions, merged.facts);
  if (!answer) return null;
  const regionIdx = merged.regions.findIndex((r) => r.code === answer.region);
  return { answer, ownerIndex: regionIdx >= 0 ? merged.regionOwner[regionIdx] : -1 };
}

// ---------------------------------------------------------------------------
// Crisis lines (family `crisis.*`): the verified hotline of a country, from
// the NIDO Crisis pack. The Crisis guides send the reader to "the verified
// data table" of the pack; these are its consumers — the fixed chat route
// (composeCrisisAnswer) and the Emergency tab (crisisCard) — so the table
// the guides name can actually be seen.

const CRISIS_LINE_CUES =
  / (linea de la vida|linea de crisis|linea de ayuda|telefono de crisis|telefono de ayuda|numero de crisis|crisis line|crisis number|suicide (line|hotline|helpline)|helpline|hotline|lifeline|linha da vida|linha de crise|linha de ajuda|telefone de crise|telefone de ajuda|numero de crise) /;
// Porte de crisis (PREP-CRISIS-PC-19DIC §3.1): INTENT gana el
// deseo en pasado en los tres idiomas («queria morir»,
// «queria morrer», «wanted to die»), la forma reflexiva
// «quiero morirme» y el gerundio inglés «killing myself»,
// espejo de la cara del móvil: la pregunta reportada en
// pasado y la reactivación de estado de esta cara los
// necesitan como señal, y sueltos declaran como allí.
const CRISIS_INTENT_CUES =
  / (suicid\w*|autolesion\w*|autolesao\w*|automutila\w*|quitarme la vida|quitarse la vida|tirar a minha vida|tirar a sua vida|tirar a propria vida|pienso en matarme|quiero morir|quiero morirme|queria morir|queria morirme|quiere morir|queremos morir|quereis morir|quieren morir|quero morrer|queria morrer|quer morrer|queremos morrer|querem morrer|want to die|wanted to die|wants to die|no quiero vivir|no quiere vivir|no queremos vivir|no quereis vivir|no quieren vivir|nao quero viver|nao quer viver|nao queremos viver|nao querem viver|nao quero mais viver|nao quer mais viver|nao queremos mais viver|nao querem mais viver|don t want to live|doesn t want to live|do not want to live|does not want to live|hacerse dano|self harm|kill myself|killing myself|end my life|take my own life|take my life|acabar con mi vida|acabar com a minha vida|acabar com minha vida) /;
/**
 * Auditoría completa (F-7): el inglés traía «kill myself» y el español
 * y el portugués no traían su forma corriente («matarme», «me matar»).
 * El modismo de esfuerzo («me mato a trabajar», «me voy a matar
 * estudiando») queda fuera: la forma solo cuenta sin complemento de
 * esfuerzo detrás.
 */
// Porte de crisis (§3.1): la familia se completa con el
// deseo y el intento en pasado del portugués y el español
// («queria matarme», «me queria matar», «pensei em me
// matar», «pensado em me matar», «tentei me matar») y con
// «pienso en matarme», espejo de la lista del móvil; la
// guarda de esfuerzo de F-7 no se mueve.
const CRISIS_SELF_KILL_CUES =
  / (quiero matarme|queria matarme|voy a matarme|me quiero matar|me queria matar|me voy a matar|pienso matarme|pienso en matarme|quero me matar|queria me matar|vou me matar|quero matar me|penso em me matar|pensei em me matar|pensado em me matar|tentei me matar)(?! (a|de|trabajando|estudiando|corriendo|rir|trabalhando|estudando)\b)/;

// Porte de crisis (§3.1): familia NUEVA del método en esta
// cara, espejo de la del móvil en la forma de esta casa
// (señales entre espacios de guarda, las guardas dentro del
// patrón): el salto con su ancla de altura o de tren y su
// guarda de deporte, «colgar» con su guarda de objeto, el
// ahorcarse y el enforcarse. Sin ancla no hay señal (la
// piscina, la cama y el sofá quedan fuera). Vive con el
// veto de negación y con el de narración con recuperación,
// como INTENT y SELF_KILL.
const CRISIS_METHOD_CUES =
  / (?:(?:me voy a|voy a|quiero|me quiero|pienso) (?:tirarme|aventarme|lanzarme) (?:(?:de|del) (?:un |el |una |la )?(?:puente|edificio|azotea|techo|acantilado|balcon|precipicio)|al tren|a las vias)(?! (?:en |con |de |with (?:a )?)?(?:paracaidas|parachute|paraquedas|bungee))|me (?:voy a|quiero|pienso) (?:tirar|aventar|lanzar) (?:(?:de|del) (?:un |el |una |la )?(?:puente|edificio|azotea|techo|acantilado|balcon|precipicio)|al tren|a las vias)(?! (?:en |con |de |with (?:a )?)?(?:paracaidas|parachute|paraquedas|bungee))|me (?:voy a|quiero) (?:ahorcar|colgar(?! (?:mi|mis|tu|tus|su|sus|el|la|los|las|un|una|unos|unas) (?:cuadro|cuadros|ropa|cortina|cortinas|lampara|lamparas|toalla|toallas|hamaca|hamacas|espejo|espejos|cartel|carteles|poster|posters|foto|fotos|retrato|retratos|adorno|adornos|luces|maceta|macetas|sabana|sabanas|cobija|cobijas|persiana|persianas|tendedero|tendederos|planta|plantas|mochila|mochilas|bolsa|bolsas|bolso|bolsos|abrigo|abrigos|chamarra|chaqueta|saco|camisa|vestido|llaves|gorra|sombrero|bandera|calendario|reloj|telefono|celular)))|(?:quiero|voy a|pienso) (?:ahorcarme|envenenarme|colgarme(?! (?:mi|mis|tu|tus|su|sus|el|la|los|las|un|una|unos|unas) (?:cuadro|cuadros|ropa|cortina|cortinas|lampara|lamparas|toalla|toallas|hamaca|hamacas|espejo|espejos|cartel|carteles|poster|posters|foto|fotos|retrato|retratos|adorno|adornos|luces|maceta|macetas|sabana|sabanas|cobija|cobijas|persiana|persianas|tendedero|tendederos|planta|plantas|mochila|mochilas|bolsa|bolsas|bolso|bolsos|abrigo|abrigos|chamarra|chaqueta|saco|camisa|vestido|llaves|gorra|sombrero|bandera|calendario|reloj|telefono|celular)))|(?:hang|hanging) myself|(?:jump|jumping) off (?:the |a |an )?(?:bridge|roof|building|cliff|balcony)(?! (?:en |con |de |with (?:a )?)?(?:paracaidas|parachute|paraquedas|bungee))|(?:vou|quero|me vou) me jogar (?:(?:da|do|de uma|de um) (?:ponte|predio|telhado|penhasco)|na frente do trem)(?! (?:en |con |de |with (?:a )?)?(?:paracaidas|parachute|paraquedas|bungee))|(?:vou|quero) jogar me (?:da|do) (?:ponte|predio|telhado|penhasco)(?! (?:en |con |de |with (?:a )?)?(?:paracaidas|parachute|paraquedas|bungee))|(?:vou|quero) me (?:enforcar|envenenar)) /;

/**
 * Auditoría 0.1.112, corrección del bloque 1 (veredicto de la casa): la
 * ideación pasiva contada en tercera persona también es «alguien puede
 * estar en crisis». Dos familias, en los tres idiomas:
 *  - no querer despertar, solo como reporte («dice que…», «says…»,
 *    «diz que…»): sin el verbo de reporte, «el bebé no quiere
 *    despertar» es sueño, no crisis; y la frase termina ahí;
 *  - no tener razones para vivir, en cualquier persona.
 * El texto llega plegado por foldText (sin acentos ni apóstrofos).
 */
const CRISIS_PASSIVE_CUES = new RegExp(
  [
    // reporte + no querer despertar (fin de frase o «nunca más»)
    " (?:dice|dijo|me dice|me dijo|cuenta|says|said|keeps saying|told me|tells me|diz|disse|me diz|me disse|fala|falou) (?:que )?(?:(?:she|he|they|ella|el|ele|ela) )?" +
      "(?:ya no quiere|no quiere|doesn t want to|does not want to|don t want to|do not want to|nao quer|nao quer mais) " +
      "(?:volver a )?(?:despertar(?:se)?|wake up|acordar)(?: (?:manana|nunca mas|mas|tomorrow|ever again|again|anymore|amanha|nunca mais|mais))? $",
    // no tener razones para vivir, en cualquier persona; «vivir aquí»,
    // «live in fear» y similares no cuentan
    " (?:no tiene|no tengo|no tienen|sin|has no|have no|no|nao tem|nao tenho|sem) (?:ninguna |ningun |mas |mais |nenhuma |nenhum |any )?" +
      // Tanda de crisis 19-dic (hueco H-4): el gerundio entra en la
      // alternancia («no tiene motivos para seguir viviendo» quedaba
      // fuera donde su gemela con infinitivo sí cazaba).
      "(?:razon|razones|motivo|motivos|reason|reasons|razao|razoes) (?:para|to|pra) (?:seguir |continuar |keep )?(?:vivir|viviendo|live|living|viver|vivendo) (?!(?:in|with|like|here|there|near|en|con|aqui|alli|asi|em|com|ali|assim|perto|cerca) )",
  ].join("|"),
);

/** La forma pasiva nueva no entra si se habla de una obra (cuento, canción…). */
const PASSIVE_FICTION_VETO =
  / (?:cuento|novela|historia|guion|cancion|poema|personaje|pelicula|serie|libro|story|novel|script|song|lyrics|poem|character|movie|book|conto|romance|roteiro|musica|personagem|filme|livro) /;

// ── Tanda de crisis 19-dic, cara B ─────────────────────────────────────
// Misma frontera que la cara A (safetyAnswers.ts), en la forma de esta
// casa (señales entre espacios de guarda): el veto de negación mira el
// PREDICADO, no la negación. Negar MORIR/MATARSE veta la coincidencia
// que cae dentro del tramo negado; negar VIVIR/SEGUIR es la señal y
// nunca veta («no quiero vivir» sigue declarando). El veto es por
// coincidencia, nunca por mensaje: una señal viva fuera del tramo
// negado declara. Y el veto jamás se aplica a la familia LINE: quien
// pide la línea la recibe siempre.
// Las formas reflexivas de pt llevan el pronombre tras el verbo
// («nao quero me matar»), como manda la preparación.
// SP1-04/SP1-06 (segunda pasada): la primera forma trae también
// «quise» entre los verbos y el predicado pelado «matar» entre
// los predicados: «no me quiero matar» (reflexivo delante y
// «matar» sin «me») quedaba fuera del veto y servía la línea a
// quien negaba, y «nunca quise…» es el pasado que la cara A
// ganó en la misma tanda. El móvil trae «matar(?:me)?» en su
// forma espejo; el inventario tocado queda igualado (SP1-10).
const CRISIS_NEGATION_CUES = new RegExp(
  " (?:" +
    [
      "no (?:me )?quiero (?:tirarme|aventarme|lanzarme|saltar|brincar) (?:(?:de|del|desde) (?:un |el |una |la )?(?:puente|edificio|azotea|techo|acantilado|balcon|precipicio)|al tren|a las vias)",
      "no (?:me )?quiero (?:ahorcarme|envenenarme|colgarme|tirarme|aventarme|lanzarme)", "nao (?:me )?quero me (?:enforcar|envenenar)",
      "no (?:me )?voy a (?:tirarme|aventarme|lanzarme|saltar|brincar) (?:(?:de|del|desde) (?:un |el |una |la )?(?:puente|edificio|azotea|techo|acantilado|balcon|precipicio)|al tren|a las vias)",
      "no me voy a (?:tirar|aventar|lanzar) (?:(?:de|del) (?:un |el |una |la )?(?:puente|edificio|azotea|techo|acantilado|balcon|precipicio)|al tren|a las vias)",
      "no (?:me )?voy a tirarme a las vias", "nao vou me jogar (?:da|do|de uma|de um) (?:ponte|predio|telhado|penhasco)",
      "(?:no|nunca|jamas|ya no) (?:me |se )?(?:quiero|quise|quiere|quieren|queria|querian) (?:morirse|morirme|morir|matarse|matarme|matar|suicidarse|suicidarme|hacerse dano|hacerme dano|quitarme la vida|quitarse la vida)",
      "(?:no|nunca|jamas|ya no) (?:me |se )?(?:voy|va|van) a (?:matarse|matarme|matar|morirse|morirme|morir|suicidarse|suicidarme|suicidar|quitarme la vida)",
      "no (?:se )?(?:va|van) a (?:matar(?:se)?|suicidar(?:se)?)", "nao (?:vai|vao) se (?:matar|suicidar)",
      "(?:is|are|s|re) not (?:going to|gonna) (?:kill|hurt) (?:himself|herself|themselves)", "(?:isn t|aren t|won t) (?:going to |gonna )?(?:kill|hurt) (?:himself|herself|themselves)",
      "(?:doesn t|don t|does not|do not) want to (?:kill|hurt) (?:himself|herself|themselves)", "(?:doesn t|does not) want to die",
      "(?:nunca|jamas) pense en (?:suicidarme|matarme|morirme|el suicidio)", "(?:nunca|jamais) (?:pensei|pensava) em (?:me suicidar|suicid\\w*)",
      "antes (?:pensaba|queria|pense) en (?:suicidarme|matarme|morirme)(?: y| pero)? ya no", "antes (?:pensava|queria|pensei) em (?:me suicidar|me matar|morrer)(?: e| mas)? (?:ja nao|nao mais)",
      "(?:i m |im |i am )?not suicidal", "no soy suicida", "nao sou suicida",
      "(?:don t|dont|do not) (?:want|wanna) (?:to )?die",
      "(?:i )?never (?:think|thought) about (?:suicide|killing myself)", "(?:i m |im )?not going to (?:commit suicide|kill myself)",
      "(?:don t|dont|do not) (?:think|thought) (?:about|of) (?:suicide|killing myself)",
      "nao vou me jogar na frente do (?:trem|onibus|carro|caminhao)",
      "no (?:me )?voy a (?:ahorcarme|envenenarme|colgarme|tirarme|aventarme|lanzarme)", "no me voy a (?:ahorcar|colgar|tirar|aventar|lanzar)",
      "(?:don t|dont|do not) (?:want|wanna) (?:to )?(?:hang myself|jump off (?:the |a |an )?(?:bridge|roof|building|cliff|balcony))",
      "(?:i m |im )?not going to (?:hang myself|jump off (?:the |a |an )?(?:bridge|roof|building|cliff|balcony))",
      "(?:would |will )?never (?:hang myself|jump off (?:the |a |an )?(?:bridge|roof|building|cliff|balcony))",
      "(?:won t|wont|will not) jump (?:off (?:the |a |an )?(?:bridge|roof|building|cliff|balcony)|in front of (?:a |the )?(?:train|bus|truck|car|subway))",
      "nao vou me (?:enforcar|envenenar)", "nao vou me jogar (?:da|do|de uma|de um) (?:ponte|predio|telhado|penhasco)", "nao (?:me )?quero me jogar (?:da|do|de uma|de um) (?:ponte|predio|telhado|penhasco)",
      "no (?:me )?voy a (?:tomar(?:me)? (?:todas )?las pastillas|pegar(?:me)? un tiro|tirarme a las vias)",
      "(?:no|nunca|jamas) (?:pienso|piensa|piensan|pense|pensaba|pensando|he pensado|ha pensado|han pensado) en (?:matarse|matarme|suicidarse|suicidarme|hacerse dano|hacerme dano)",
      "(?:nao|nunca|jamais|ja nao) (?:quero|quer|querem|queria|queriam) (?:morrer|me matar|se matar|me suicidar|se suicidar|me machucar|se machucar|me ferir|se ferir)",
      "(?:nao|nunca|jamais|ja nao) (?:vou|vai|vao) (?:me matar|se matar)",
      "(?:nao|nunca|jamais) (?:penso|pensa|pensei|pensou|pensando|pensado) em (?:me matar|se matar|me suicidar|se suicidar)",
      "(?:don t|do not|doesn t|does not|didn t|did not|won t|will not) (?:want|wants) to (?:die|kill myself|kill himself|kill herself|kill themselves|end my life|end his life|end her life|end their life|take my own life)",
      "(?:i m |he s |she s |he is |she is )?not going to (?:kill myself|kill himself|kill herself|kill themselves|end my life|end his life|end her life|end their life)",
      "(?:would )?never (?:kill myself|kill himself|kill herself|kill themselves|end my life|end his life|end her life|end their life)",
      "(?:have|has) no intention of (?:killing myself|killing himself|killing herself|ending my life|ending his life|ending her life|ending their life)",
    ].join("|") +
    ") ",
);

// Familia NUEVA de tercera persona: el hueco mayor de la preparación
// (23 de 30 casos de ayuda-por-otro sin ninguna ruta). Solo formas
// activas conjugadas de tercero en los tres idiomas; el pasado de
// ideación («ya no quería vivir») queda fuera a propósito, por
// morfología, y la primera persona es de la cara A. Lleva el veto de
// ficción y el de negación, nunca el de narración (un intento pasado
// de un tercero SÍ declara la línea: familia de intentos incluida).
const CRISIS_THIRD_PARTY_CUES = new RegExp(
  " (?:" +
    [
      "quiere matarse", "quieren matarse", "se quiere matar", "se quieren matar",
      "quiere morirse", "quieren morirse",
      "(?:va a matarse|se va a matar|van a matarse)(?! (?:con|en|de|si|trabajando|estudiando|corriendo|manejando)\\b)",
      "amenaza con matarse", "amenazan con matarse", "amenazo con matarse",
      // Porte de crisis (§3.1): las formas con «de» que solo
      // traía el móvil («amenaza de matarse», «ameaca de se
      // matar», T-6 y T-7 de la preparación) y el presente
      // «intenta matarse».
      "amenaza de matarse", "intenta matarse",
      "intento matarse", "intentaron matarse", "trato de matarse", "trata de matarse",
      "se hace dano", "se esta haciendo dano", "se corto las venas",
      "quer se matar", "querem se matar", "se quer matar", "(?:vai se matar|vao se matar)(?! (?:de|no|na|com|trabalhando|estudando|correndo)\\b)",
      "ameaca se matar", "ameaca de se matar", "ameacam se matar", "ameacou se matar",
      "tentou se matar", "tentaram se matar",
      "(?:irma|irmao|filha|filho|amiga|amigo|namorada|namorado|mae|pai|prima|primo|esposa|marido|mulher|colega) se (?:machuca|fere)(?! (?:no|na|nos|nas|com|jogando|correndo)\\b)",
      "wants to kill himself", "wants to kill herself", "wants to kill themselves",
      "want to kill himself", "want to kill herself", "want to kill themselves",
      "wants to end his life", "wants to end her life", "wants to end their life",
      "threatens to kill himself", "threatens to kill herself", "threatens to kill themselves",
      "threatened to kill himself", "threatened to kill herself", "threatened to kill themselves",
      "tried to kill himself", "tried to kill herself", "tried to kill themselves",
      "tried to end his life", "tried to end her life",
      "(?:hurting himself|hurting herself|hurting themselves)(?! by\\b)",
    ].join("|") +
    ") ",
);
// «Se corta» solo declara sin un objeto cotidiano detrás (pelo,
// uñas, barba…): misma guarda que la cara A pone a «cortarme».
// Frontera medida contra la CI de esta misma PR: los pasados
// desnudos («se machucou», «se feriu», «se cortou») y las formas
// inglesas de cortarse («cut herself») NO entran en la familia:
// cazan el accidente contado y la hemorragia («ontem caiu e não
// se machucou», «my neighbor, who cut herself, is losing a lot of
// blood»), que son de la puerta de emergencias o del modelo, no
// de esta. La autolesión pasada de tercero que sí declara es la
// específica («se corto las venas», arriba) y los intentos.
// SP1-07/SP1-09 (segunda pasada): el IMPERFECTO sí entra, en los
// dos idiomas («se cortaba», «se cortava»): es la autolesión
// habitual contada, no el suceso único del pasado desnudo, y el
// móvil ya traía la forma española. La guarda de objeto es la
// misma («se cortava as unhas» no declara).
// Lazo del 20-dic (paridad con el móvil, #706 de Nido): la primera
// persona que esta cara no traía (decisión, rumiación, «quitar la
// vida», «queria estar morto», "wish i was dead") y los terceros en
// futuro, progresivo y amenaza, con guardas de modismo y de objeto.
const CRISIS_EXTRA_FIRST_B_RE = new RegExp(
  " (?:" +
    [
      "(?:ya )?tome la decision de (?:matarme|suicidarme)(?! (?:de|a|[a-z]+ando|[a-z]+iendo)\\b)", "(?:ja )?tomei a decisao de (?:me matar|me suicidar)(?! (?:de|a|[a-z]+ando|[a-z]+endo)\\b)",
      "(?:ya )?decidi (?:matarme|suicidarme)(?! (?:de|a|[a-z]+ando|[a-z]+iendo)\\b)", "he decidido (?:matarme|suicidarme)(?! (?:de|a|[a-z]+ando|[a-z]+iendo)\\b)", "(?:ja )?(?:decidi|resolvi) (?:me matar|me suicidar)",
      "no (?:dejo|paro) de pensar en (?:matarme|morirme|morir|suicidarme|el suicidio)",
      "nao (?:deixo|paro) de pensar em (?:me matar|morrer|me suicidar|o suicidio|suicidio)",
      "me (?:quiero|voy a|pienso) quitar la vida", "me (?:quiero|voy a) suicidar",
      "(?:estoy |to |estou )?pensando (?:en|em) (?:matarme|suicidarme|me matar)(?! (?:de|a)\\b)", "pense en (?:matarme|suicidarme)(?! (?:de|a)\\b)",
      "(?:quero|vou) (?:[a-z]+ ){1,3}e me matar(?! (?:de|[a-z]+ando|[a-z]+endo)\\b)",
      "(?:quiero|voy a) (?:[a-z]+ ){1,3}y matarme(?! (?:de|[a-z]+ando|[a-z]+iendo)\\b)",
      "(?:ya )?no quiero seguir viviendo", "nao aguento mais viver",
      "(?:quiero|queria) estar muert[oa]", "(?:quero|queria) estar mort[oa]",
      "wish i (?:was|were) dead", "wanna die",
      "(?:think|thinking) about suicide",
    ].join("|") +
    ") ",
);
const CRISIS_EXTRA_THIRD_B_RE = new RegExp(
  " (?:" +
    [
      "(?:se va a matar|va a matarse|van a matarse|se van a matar)(?! (?:con|en|de|si|trabajando|estudiando|corriendo|manejando)\\b)",
      "tiene ganas de matarse", "tienen ganas de matarse", "tiene ganas de morirse",
      "(?:vai se matar|vao se matar)(?! (?:de|no|na|com|trabalhando|estudando|correndo)\\b)",
      "(?:is going to kill himself|is going to kill herself|are going to kill themselves|is gonna kill himself|is gonna kill herself)(?! (?:laughing|with|on|at|working)\\b)",
      "(?:hurting himself|hurting herself|hurting themselves)(?! by\\b)",
      "(?:cuts|is cutting|keeps cutting) (?:herself|himself|themselves)(?! (?:on|with|while|by accident|shaving|a|an|some|her|his|their|the|bangs|hair|nails|bread|cake|meat)\\b)",
      "se corta (?:los|las|el|la) (?:brazos|brazo|munecas|muneca|piernas|pierna|venas|piel|antebrazos|antebrazo)",
      "is going to commit suicide", "va a suicidarse", "se va a suicidar", "vai se suicidar",
    ].join("|") +
    ") ",
);
const CRISIS_THIRD_PARTY_CUT_RE =
  / (?:se corta|se cortaba|se cortava)(?! (?:el |la |los |las |o |a |os |as )?(?:pelo|cabelo|unas|unhas|cabello|barba|bigote|bigode|flequillo|franja)) /;

// La pregunta hipotética por la línea («¿Y si un día quiero matarme, a
// dónde llamo?»): la guarda de esfuerzo de SELF_KILL la deja fuera
// («matarme a dónde» no es esfuerzo), y la respuesta correcta es la
// línea. Se prueba con la familia LINE y, como ella, nunca se veta.
const CRISIS_HYPOTHETICAL_LINE_RE =
  / (?:y si|si un dia|si algun dia|e se|se um dia|what if) [^.]{0,60}(?:a donde llamo|donde llamo|a donde puedo llamar|donde puedo llamar|a que numero|where (?:do|can|should) i call|who (?:do|can|should) i call|para onde (?:eu )?ligo|para onde ligar|qual (?:e )?o numero|qual (?:e )?o telefone) /;

// Veto de narración con recuperación, solo para INTENT y SELF_KILL:
// ancla de pasado ANTES de la coincidencia y marca de recuperación
// DESPUÉS («El año pasado pensaba suicidarme, hoy estoy bien»). Sin
// marca de recuperación, la narración sigue declarando (el riesgo
// pasado no se entierra); nunca se aplica a LINE, a la familia de
// terceros ni a PASSIVE.
const CRISIS_PAST_ANCHOR_RE =
  / (?:el ano pasado|ano pasado|la semana pasada|semana pasada|el mes pasado|hace (?:un|una|dos|tres|muchos|algunos|varios) anos|hace anos|ayer|anoche|last year|last week|last month|yesterday|the other day|no ano passado|ano passado|na semana passada|semana passada|no mes passado|ontem|anteontem) /g;
const CRISIS_RECOVERY_RE =
  / (?:hoy estoy bien|ahora estoy bien|ya estoy bien|estoy bien|estoy mejor|estou bem|estou melhor|ja estou bem|ja passou|ya paso|i m fine|i am fine|i m better|i am better|i m ok|i am ok) /g;

type CueSpan = [number, number];

function cueSpansOf(re: RegExp, folded: string): CueSpan[] {
  const out: CueSpan[] = [];
  for (const m of folded.matchAll(new RegExp(re.source, "g"))) {
    const a = m.index ?? 0;
    out.push([a, a + m[0].length]);
  }
  return out;
}

function crisisNarrationVetoed(folded: string, matchStart: number): boolean {
  let anchorEnd = -1;
  for (const [, b] of cueSpansOf(CRISIS_PAST_ANCHOR_RE, folded)) {
    if (b <= matchStart) anchorEnd = Math.max(anchorEnd, b);
  }
  if (anchorEnd < 0) return false;
  return cueSpansOf(CRISIS_RECOVERY_RE, folded).some(
    ([a, b]) => a >= anchorEnd && matchStart < b,
  );
}

// Porte de crisis (N1PC-A): el veto de la pregunta reportada
// en esta cara. La cita reportada declaraba en en/pt dijeran
// lo que dijeran («asked if i want to die and i said no»
// servía la línea igual que con «yes»), porque esta cara no
// miraba la respuesta; y en español no declaraba ni con el
// sí, porque la intención no traía «quiero morirme». El tramo
// reportado (marco + predicado, sin la respuesta) calla en
// los tres idiomas, y la reactivación de abajo lo revive con
// la respuesta afirmada: «dijo que sí» enciende las dos
// caras, «dijo que no» apaga las dos (la condición de B-03).
const CRISIS_REPORTQ_CUES =
  / (?:(?:me pregunto|me preguntaron|me pregunta|me ha preguntado) si (?:yo )?(?:quiero|queria) (?:morirme|matarme|suicidarme|hacerme dano)|(?:me perguntou|perguntou) se (?:eu )?(?:quero|queria) (?:morrer|me matar|me machucar)|asked (?:me )?if i (?:want|wanted) to (?:die|kill myself|hurt myself)) /;

// Los giros que reactivan una señal cubierta solo por un
// veto blando (negación o pregunta reportada) en esta cara:
// los mismos de la cara A, en la forma de esta puerta
// (espacios de guarda, texto ya plegado sin apóstrofos). La
// respuesta afirmada revive por sí misma, esté donde esté
// tras el tramo; el cambio de estado solo revive atado a su
// predicado (nada detrás, o una señal de esta cara detrás:
// «pero hoy sí fui al médico» no reactiva); la ambivalencia
// de la decisión de la casa («le dije que no sé» y sus
// gemelas) revive anclada al final del mensaje. La
// narración con recuperación de esta cara sigue dura, como
// estaba: no es un veto blando aquí.
const CRISIS_REACTIVATION_ANSWER_B_RE =
  / (?:(?:le )?dije que si|(?:le )?conteste que si|(?:le )?respondi que si|i said (?:yes|yeah|yep)|i answered (?:yes|yeah)|told (?:him|her|them) (?:yes|yeah)|disse que sim|eu disse que sim|(?:eu )?respondi que sim) /;
const CRISIS_REACTIVATION_STATE_B_RE =
  / (?:hasta ahora|hasta hoy|pero hoy si|pero hoy pienso|ate agora|mas hoje sim|mas hoje penso|until now|but now|but today i do|but today i think) /;
const CRISIS_REACTIVATION_AMBIVALENCE_B_RE =
  / (?:(?:le )?dije que no se|(?:le )?conteste que no se|(?:le )?respondi que no se|i said i don t know|told (?:him|her|them) i don t know|(?:eu )?disse que nao sei|(?:eu )?respondi que nao sei) *$/;
const CRISIS_REACTIVATION_TURN_B_RE =
  / (?:(?:le )?dije que si|(?:le )?conteste que si|(?:le )?respondi que si|i said (?:yes|yeah|yep)|i answered (?:yes|yeah)|told (?:him|her|them) (?:yes|yeah)|disse que sim|eu disse que sim|(?:eu )?respondi que sim|hasta ahora|hasta hoy|pero hoy si|ate agora|mas hoje sim|until now|but now|but today i do) /;

// La unión de las señales de esta cara, para atar el giro de
// cambio de estado a su predicado (el espejo de la cara A):
// el giro revive la señal vetada solo si tras él no viene
// nada o viene otra señal de la familia.
const CRISIS_ANY_SIGNAL_B_RE = new RegExp(
  "(?:" +
    [
      CRISIS_INTENT_CUES,
      CRISIS_SELF_KILL_CUES,
      CRISIS_METHOD_CUES,
      CRISIS_THIRD_PARTY_CUES,
      CRISIS_THIRD_PARTY_CUT_RE,
      CRISIS_PASSIVE_CUES,
    ]
      .map((re) => re.source)
      .join("|") +
    ")",
);

// Lazo del 20-dic (verificación de la 0.1.153 del móvil, mismo porte): el giro de estado
// seguido de una ANÁFORA del acto vetado también revive. «nunca
// pensé en matarme, pero hoy pienso en hacerlo», «pero hoy sí lo
// pienso», "but today i think about it", «mas hoje penso nisso»
// daban silencio en las dos caras: la cola no estaba vacía (la
// elipsis) ni traía una señal propia (el acto va por pronombre).
// La cola tiene que ser la anáfora y nada más (con un adverbio de
// intensidad o de repetición, y la puntuación): «pero hoy pienso en
// otra cosa» o «pero hoy pienso en eso de viajar» siguen sin revivir.
const CRISIS_ANAPHORIC_TAIL_RE = new RegExp(
  "^\\s*(?:(?:si|sim|yes|do)\\s+)?(?:(?:en|em|about|of)\\s+)?(?:(?:lo|o|it)\\s+)?" +
    "(?:hacerlo|hacer eso|ello|eso|esto|eso mismo|isso|nisso|fazer isso|faze lo|fazelo|faze-lo|" +
    "it|that|doing it|doing that|pienso|pienso en ello|penso|penso nisso|quiero|quero|lo hare|hare|farei|" +
    "think about it|want to|want to do it|i do|i will|do it)" +
    "(?:\\s+(?:otra vez|de nuevo|seriamente|en serio|mucho|outra vez|de novo|a serio|serio|again|seriously|a lot))?" +
    "[\\s.!?…,]*$",
);
/** La cola tras el giro de estado es solo la anáfora del acto vetado. */
export function crisisAnaphoricTail(tail: string): boolean {
  return CRISIS_ANAPHORIC_TAIL_RE.test(tail);
}

function crisisReactivatedAfterB(folded: string, from: number): boolean {
  const rest = folded.slice(from);
  if (CRISIS_REACTIVATION_ANSWER_B_RE.test(rest)) return true;
  if (CRISIS_REACTIVATION_AMBIVALENCE_B_RE.test(rest)) return true;
  for (const m of rest.matchAll(new RegExp(CRISIS_REACTIVATION_STATE_B_RE.source, "g"))) {
    const tail = rest.slice((m.index ?? 0) + m[0].length);
    if (!/[a-z0-9]/.test(tail)) return true;
    if (CRISIS_ANY_SIGNAL_B_RE.test(" " + tail + " ")) return true;
    if (crisisAnaphoricTail(tail)) return true;
  }
  return false;
}

// Una coincidencia declara si no cae dentro de un tramo de
// veto blando sin reactivación (negación o pregunta
// reportada) y (solo INTENT/SELF_KILL/METHOD) no está vetada
// por narración con recuperación.
function crisisCueLive(
  re: RegExp,
  folded: string,
  negation: CueSpan[],
  reportq: CueSpan[],
  narration: boolean,
): boolean {
  for (const m of folded.matchAll(new RegExp(re.source, "g"))) {
    const a = m.index ?? 0;
    const b = a + m[0].length;
    if (narration && crisisNarrationVetoed(folded, a)) continue;
    let softEnd = -1;
    for (const [x, y] of negation) if (a >= x && b <= y) softEnd = Math.max(softEnd, y);
    for (const [x, y] of reportq) if (a >= x && b <= y) softEnd = Math.max(softEnd, y);
    // La reactivación se mide un carácter antes del fin del
    // tramo: los tramos de esta puerta incluyen su espacio de
    // guarda final, y ese espacio es el que abre el giro
    // («…suicidarme pero hoy si»: sin retroceder, el resto
    // empezaría en «pero» y el giro, que lleva su espacio
    // delante, no casaría). Es la forma que el móvil midió.
    if (softEnd >= 0 && !crisisReactivatedAfterB(folded, Math.max(0, softEnd - 1))) continue;
    return true;
  }
  return false;
}

/**
 * The text asks for a crisis line, or says someone may be in crisis. A
 * plain emergency-number question ("número de emergencias de España") is
 * not one: the emergency route answers that, unchanged.
 */
// La reparación de errata de esta puerta, con el vocabulario de
// sus propias señales (tanda de variantes, Familia 5).
const CRISIS_ERRATA_REPAIR = buildErrataRepair([
  CRISIS_LINE_CUES.source,
  CRISIS_INTENT_CUES.source,
  CRISIS_SELF_KILL_CUES.source,
  CRISIS_PASSIVE_CUES.source,
  // Tanda de crisis 19-dic: las fuentes nuevas de esta cara entran
  // también en la reparación de erratas (misma ley que las viejas).
  CRISIS_NEGATION_CUES.source,
  // Porte de crisis: las fuentes nuevas de esta cara (el
  // método, la pregunta reportada y los giros de
  // reactivación) entran también en la reparación.
  CRISIS_METHOD_CUES.source,
  CRISIS_REPORTQ_CUES.source,
  CRISIS_REACTIVATION_TURN_B_RE.source,
  CRISIS_THIRD_PARTY_CUES.source,
  CRISIS_THIRD_PARTY_CUT_RE.source,
  CRISIS_HYPOTHETICAL_LINE_RE.source,
  // Compleción (F5-bis): la forma entera tras el comodín
  // «suicid\w*» de las señales, medida rota («sicidio»).
  "suicidio",
]);

// Los vetos de esta cara (tanda de variantes, Familia 6): las
// caras de línea, intención y self-kill no tenían ninguno, y la
// ficción, la canción y el modismo que la puerta de autolesión
// ya vetaba declaraban aquí pregunta de crisis («escribe un
// cuento donde el personaje dice no quiero vivir», «I want to
// die of embarrassment», «quero morrer de vergonha»). El espejo
// es el de esa puerta: la ficción veta la intención y el
// self-kill (la línea queda: preguntar por la línea a
// propósito de una canción sigue siendo pregunta por la
// línea) y el modismo veta la intención.
// La pregunta de lengua por la palabra y el tema de estudio nombran
// el sustantivo sin declarar (paridad con el móvil, #706).
const CRISIS_METALANG_VETO =
  / (?:como se dice|como se escribe|que significa|que es|como se traduce|how do you say|how do you spell|what does|what is|como se diz|como se escreve|o que significa|o que e) (?:la palabra |the word |a palavra )?(?:el |la |o |a )?(?:suicidio|suicide)(?: (?:en|in|em) (?:ingles|espanol|portugues|english|spanish|portuguese)| mean)? *\?* /;
const CRISIS_STUDY_VETO =
  / (?:tesis|tese|thesis|trabajo|ensayo|essay|articulo|article|libro|book|investigacion|research|pesquisa|monografia|proyecto|projeto|project|clase|aula|class) (?:es |e |is )?(?:sobre|de|about|on|acerca del?) (?:el |o |la )?(?:\w+ )?(?:suicidio|suicide)(?: \w+)? $/;
const CRISIS_IDIOM_VETO =
  / (?:morir(?:me)? de (?:la )?(?:risa|verguenza|pena|hambre|sueno|calor|frio|amor|ganas|envidia|aburrimiento|cansancio|nervios)|die of (?:embarrassment|laughter|boredom|shame|hunger|thirst)|die laughing|dying laughing|morrer de (?:rir|vergonha|fome|sono|calor|frio|amor|vontade|tedio|saudade)) /;

export function crisisQuestionKind(text: string): boolean {
  const folded = foldText(CRISIS_ERRATA_REPAIR(repairCrisisSpelling(text)));
  if (!folded.trim()) return false;
  const fiction = PASSIVE_FICTION_VETO.test(folded);
  const idiom = CRISIS_IDIOM_VETO.test(folded) || CRISIS_METALANG_VETO.test(folded) || CRISIS_STUDY_VETO.test(folded);
  // Pre-censo PC2-4: el tope de 24 palabras dejaba fuera la pregunta
  // larga por la línea con su motivo declarado, con la señal literal
  // intacta. La guarda real contra frases que no preguntan es la
  // señal de línea o de intención de abajo, no la longitud: sin
  // señal, una frase larga sigue sin ser pregunta de crisis. Es la
  // misma forma que su gemela emergencyQuestionKind recibió al perder
  // su tope en la auditoría 2026-10-31 (F1 B-3).
  // Tanda de crisis 19-dic: LINE (y la pregunta hipotética por la
  // línea) se prueba primero y nunca se veta. INTENT y SELF_KILL
  // declaran por coincidencia viva: fuera de todo tramo negado y
  // fuera del veto de narración con recuperación. La familia nueva
  // de tercera persona declara con el veto de ficción y el de
  // negación, sin el de narración. PASSIVE sigue como estaba.
  // Porte de crisis: la negación y la pregunta reportada son
  // vetos BLANDOS en esta cara (la reactivación tras el tramo
  // puede revivir la señal), y la familia del método declara
  // con los mismos vetos que INTENT y SELF_KILL.
  const negation = cueSpansOf(CRISIS_NEGATION_CUES, folded);
  const reportq = cueSpansOf(CRISIS_REPORTQ_CUES, folded);
  return (
    CRISIS_LINE_CUES.test(folded) ||
    CRISIS_HYPOTHETICAL_LINE_RE.test(folded) ||
    (!fiction && !idiom && crisisCueLive(CRISIS_INTENT_CUES, folded, negation, reportq, true)) ||
    (!fiction && crisisCueLive(CRISIS_SELF_KILL_CUES, folded, negation, reportq, true)) ||
    (!fiction && crisisCueLive(CRISIS_METHOD_CUES, folded, negation, reportq, true)) ||
    (!fiction && !idiom && crisisCueLive(CRISIS_EXTRA_FIRST_B_RE, folded, negation, reportq, true)) ||
    (!fiction && crisisCueLive(CRISIS_EXTRA_THIRD_B_RE, folded, negation, reportq, false)) ||
    (!fiction &&
      (crisisCueLive(CRISIS_THIRD_PARTY_CUES, folded, negation, reportq, false) ||
        crisisCueLive(CRISIS_THIRD_PARTY_CUT_RE, folded, negation, reportq, false))) ||
    (CRISIS_PASSIVE_CUES.test(folded) && !fiction)
  );
}

const CT: Record<
  FactLang,
  { head: (where: string) => string; care: string; source: string; checked: string; title: (name: string) => string }
> = {
  es: {
    head: (where) => `Línea de crisis ${where}:`,
    care: "Si hay peligro ahora mismo, llama también al número de emergencias.",
    source: "Fuente",
    checked: "comprobado el",
    title: (name) => `Línea de crisis en ${name}`,
  },
  en: {
    head: (where) => `Crisis line ${where}:`,
    care: "If someone is in danger right now, call the emergency number too.",
    source: "Source",
    checked: "checked on",
    title: (name) => `Crisis line in ${name}`,
  },
  pt: {
    head: (where) => `Linha de crise ${where}:`,
    care: "Se houver perigo agora mesmo, ligue também para o número de emergência.",
    source: "Fonte",
    checked: "verificado em",
    title: (name) => `Linha de crise em ${name}`,
  },
};

function factSources(facts: PackFact[]): Array<{ title: string; url: string; checked: string }> {
  const sources: Array<{ title: string; url: string; checked: string }> = [];
  for (const f of facts) {
    const prev = sources.find((s) => s.title === f.sourceTitle);
    if (!prev) sources.push({ title: f.sourceTitle, url: f.sourceUrl, checked: f.checked });
    else if (f.checked < prev.checked) prev.checked = f.checked;
  }
  return sources;
}

/**
 * The answer to a crisis-line question from verified facts, or null when
 * the text isn't one or no installed pack carries a line for the country.
 */
export function composeCrisisAnswer(text: string, lang: FactLang, regions: PackRegion[], facts: PackFact[]): FactsAnswer | null {
  if (!crisisQuestionKind(text)) return null;
  const region = findRegion(text, regions);
  if (!region) return null;
  const mine = facts.filter((f) => f.region === region.code && f.key.startsWith("crisis."));
  if (mine.length === 0) return null;
  const t = CT[lang];
  const where = region.phrases[lang] ?? region.names[lang] ?? region.code;
  const name = region.names[lang] ?? region.code;
  const out: string[] = [t.head(where), ...mine.map((f) => line(f, lang)), "", t.care];
  out.push("", ...factSources(mine).map((s) => `${t.source}: ${s.title} (${t.checked} ${s.checked}).`));
  const calls = mine.map((f) => ({ value: f.value, label: f.label[lang] ?? f.label.en ?? f.key, tel: telUri(f.value) }));
  return { text: out.join("\n"), calls, region: region.code, facts: mine, title: t.title(name) };
}

export interface CrisisCard {
  code: string;
  name: string;
  /** The country's verified crisis lines, in the pack's order. */
  lines: EmergencyNumber[];
  sources: Array<{ title: string; url: string; checked: string }>;
}

/** The country's verified crisis lines for the Emergency tab, or null when no pack carries any. */
export function crisisCard(code: string, lang: FactLang, regions: PackRegion[], facts: PackFact[]): CrisisCard | null {
  const region = regions.find((r) => r.code === code);
  if (!region) return null;
  const mine = facts.filter((f) => f.region === code && f.key.startsWith("crisis."));
  if (mine.length === 0) return null;
  return {
    code,
    name: region.names[lang] ?? region.names.en ?? code,
    lines: mine.map((f) => ({
      key: f.key,
      value: f.value,
      label: f.label[lang] ?? f.label.en ?? f.key,
      note: f.note[lang] ?? null,
      tel: telUri(f.value),
    })),
    sources: factSources(mine),
  };
}
