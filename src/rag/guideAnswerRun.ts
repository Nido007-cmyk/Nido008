/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * 0.1.59 — Reads the guide for guideAnswer.ts: retrieval, the whole guide
 * from the pack, and the sources to show (only that guide's parts, so an
 * unrelated section never appears as source 1). Never throws.
 */
import { retrieve, activeRetrievalProfile } from "./retrieve.js";
import { fieldGuideEnds, guideOfChunk, readPackSource, resolvePackGuideByKey } from "./packs.js";
import { petIsThePatient } from "../routing/petPatient.js";
import { PET_GUIDE_KEY, sourcesForPet } from "./petSources.js";
import { foldText } from "./packFacts.js";
import { crisisGuideFor, guideForStatement, namesChild, withoutGuide } from "./saidGuide.js";
import { guideTitleOf, parsePackChunkId } from "./packSource.js";
import { ANSWER_CONTEXT_CHUNKS, buildLexicalQuery, countMatchedTerms, requiredTermMatches } from "./pure.js";
import { GUIDE_PICK_CHUNKS, buildGuidePickCandidates } from "./guidePickCandidates.js";
import type { RetrievedChunk } from "./retrieve.types.js";
import type { GroundingLang, GroundingResult } from "./grounding.js";
import type { SentenceProvenance } from "./provenance.js";
import { ADULT_GUIDE, CHILD_IF_NO_SIGNS, CHILD_SIGNS_FIRST, composeGuideAnswer, isEssentialsChunk, isKidsGuideForAdult, isOwnQuestion, isLiteralGuideChunk, pickGuideChunk, pickIsSignDenied, stripShortRequest, wantsShortGuide, WITHOUT_GUIDE, type LiteralRouteContext } from "./guideAnswer.js";
import { verifiedImportedPacks } from "../services/packImporter.js";
import { isEmergencySituation } from "../routing/emergencyGate.js";

export interface GuideAnswer {
  text: string;
  /** Sources to show: the parts of the guide that matched. */
  chunks: RetrievedChunk[];
}

/**
 * CR-1 (2026-12-29): la guía de primeros auxilios que va debajo del texto fijo
 * de crisis cuando alguien está en peligro físico ahora (la toma, el corte, el
 * veneno). La elige crisisGuideFor (saidGuide.ts) y se sirve tal cual, por su
 * clave. null si no hay herida que atender o la guía no está.
 */
export async function crisisFirstAid(query: string, lang: GroundingLang): Promise<GuideAnswer | null> {
  const key = crisisGuideFor(query);
  return key ? answerFromGuideKey(key, lang) : null;
}

/**
 * Retrieves once. Returns the guide answer when a NIDO Essentials guide is
 * the clear best match, else null plus the retrieved chunks so the normal
 * path can reuse them instead of searching again.
 *
 * `retrievalQuery` (R-03) is the conversation-contextualized form of
 * `query` built by the caller (contextualizeQuery in pure.ts): retrieval
 * runs with it, while guide picking and the short-guide rewrite keep
 * working on the question as asked.
 */
export async function answerFromGuide(
  query: string,
  lang: GroundingLang,
  retrievalQuery?: string,
): Promise<{ answer: GuideAnswer | null; retrieved: RetrievedChunk[] | null }> {
  let retrieved: RetrievedChunk[] | null = null;
  try {
    // 0.1.60: «resúmeme la guía de RCP» busca por «la guía de RCP».
    const short = wantsShortGuide(query);
    // A un perro o a un gato no se le enseña una guía de personas, ni la lee el
    // modelo como fuente, ni un artículo de una enfermedad de personas; la de
    // NIDO Campo sí va (petSources.ts).
    if (!short && petIsThePatient(foldText(query))) {
      retrieved = await retrieve(retrievalQuery ?? query, ANSWER_CONTEXT_CHUNKS);
      return { answer: null, retrieved: await sourcesForPet(retrieved, () => fieldGuideEnds(PET_GUIDE_KEY, lang), lang, ANSWER_CONTEXT_CHUNKS) };
    }
    retrieved = await retrieve(short ? stripShortRequest(query) : (retrievalQuery ?? query), ANSWER_CONTEXT_CHUNKS);
    // 0.1.86: packs the signed door imported and verified also travel the
    // literal route (their text passed the door's signature check, the same
    // trust bar as the built-in list). Read fresh each turn: the registry
    // is the only origin mark, and a pack removed since the last turn must
    // stop being literal at once. An unreadable registry degrades to the
    // built-in list only — never to opening the route.
    const imported = await verifiedImportedPacks().catch(() => null);
    const route: LiteralRouteContext | undefined = imported && imported.size > 0
      ? {
          importedVerifiedPackIds: new Set(imported.keys()),
          importedPackNames: new Map([...imported].map(([id, v]) => [id, v.name])),
        }
      : undefined;
    // Quien dice lo que le pasa a alguien va derecho a su guía (saidGuide.ts).
    const first = short ? null : guideForStatement(query, true);
    const answer = first ? await answerFromGuideOrTwin(first, lang) : null;
    if (answer) return { answer, retrieved };
    // Una molestia de la que no habla ninguna guía: se dice, y se enseña cuándo no hay que esperar.
    const none = short ? null : withoutGuide(query);
    if (none === "health") {
      const child = namesChild(query);
      const signs = await answerFromGuideOrTwin(child ? "ninos-cuando-ir-a-urgencias" : "esencial-signos-de-alarma", lang, true);
      // Con un niño, los signos de peligro van primero y la cita si no mejora, al final.
      if (signs && child) return { answer: { ...signs, text: withChildTail(`${CHILD_SIGNS_FIRST[lang]}\n\n${signs.text}`, lang) }, retrieved };
      if (signs) return { answer: { ...signs, text: `${WITHOUT_GUIDE[lang]}\n\n${signs.text}` }, retrieved };
    }
    // Ni se enseña la que más se parece ni se le da al modelo.
    if (none) return { answer: null, retrieved: retrieved.filter((c) => !isEssentialsChunk(c.chunkId)) };
    // 0.1.87: la elección juzga con la vara del perfil que puntuó de
    // verdad (retrieve la deja leída) y sobre la pregunta tal cual.
    const pickOpts = { profile: activeRetrievalProfile(), query };
    let candidates = retrieved;
    let pick = pickGuideChunk(candidates, lang, route, pickOpts);
    if (pick && pickIsSignDenied(candidates, pick, query)) {
      // 0.1.89: la primera lista puede traer solo a la vecina que
      // niega el signo de la pregunta (la guía del monóxido, que
      // declara que su gas no se huele, a quien SÍ huele gas): esa
      // guía no se sirve sola sin mirar la lista ancha, donde la
      // guía del signo puede estar esperando su turno de elección.
      // Si al ensanchar no aparece rival, se sirve la misma.
      const wide = await retrieve(short ? stripShortRequest(query) : (retrievalQuery ?? query), GUIDE_PICK_CHUNKS).catch(() => null);
      if (wide && wide.length > 0) {
        candidates = buildGuidePickCandidates(candidates, wide);
        pick = pickGuideChunk(candidates, lang, route, pickOpts) ?? pick;
      }
    }
    if (!pick) {
      // La elección mira más ancho que el contexto del prompt: una
      // segunda recuperación con el topK de elección, solo para
      // elegir. El `retrieved` devuelto no cambia: la ruta del
      // modelo sigue reutilizando la lista de 4 de siempre.
      const wide = await retrieve(short ? stripShortRequest(query) : (retrievalQuery ?? query), GUIDE_PICK_CHUNKS).catch(() => null);
      if (wide && wide.length > retrieved.length) {
        candidates = buildGuidePickCandidates(retrieved, wide);
        pick = pickGuideChunk(candidates, lang, route, pickOpts);
      }
    }
    // 0.1.106 (carril atragantamiento-01106): la elección sobre la
    // pregunta tal cual, calculada como mucho una vez y solo cuando
    // hubo arrastre. Es la MISMA elección que el bloque de la
    // 0.1.105 de abajo usa para mandar sobre el ancla; aquí se
    // comparte porque también es el rescate cuando el flujo
    // arrastrado no eligió nada (ver el `if (!pick)` siguiente).
    const askedQuery = short ? stripShortRequest(query) : query;
    const searchedQuery = short ? askedQuery : (retrievalQuery ?? query);
    let askedTried = false;
    let askedResult: { pick: RetrievedChunk; candidates: RetrievedChunk[] } | null = null;
    const electOnAsked = async (): Promise<{ pick: RetrievedChunk; candidates: RetrievedChunk[] } | null> => {
      if (askedTried) return askedResult;
      askedTried = true;
      if (searchedQuery === askedQuery) return null;
      const rawWide = await retrieve(askedQuery, GUIDE_PICK_CHUNKS).catch(() => null);
      if (!rawWide || rawWide.length === 0) return null;
      const rawPick = pickGuideChunk(rawWide, lang, route, pickOpts);
      if (!rawPick || pickIsSignDenied(rawWide, rawPick, query)) return null;
      askedResult = { pick: rawPick, candidates: rawWide };
      return askedResult;
    };
    if (!pick) {
      // 0.1.106 (foto del dueño, 07:39): el hueco que dejaba caer el
      // turno al texto seguro. El bloque de la 0.1.105 solo corre
      // con un pick arrastrado en la mano; con el pick en null este
      // return salía ANTES de elegir sobre la pregunta tal cual. Y
      // el pick puede ser null con la guía correcta empatada arriba:
      // un fragmento no literal como mejor global veta a todas las
      // integradas (la regla sellada de pickGuideChunk) y la vía
      // léxica de reserva las excluye por diseño. Si la pregunta tal
      // cual SÍ elige con claridad (su lista no trae el veto), se
      // sirve su guía; si tampoco elige, null como siempre: el suelo
      // no baja jamás.
      const rescued = await electOnAsked();
      if (!rescued) {
        // Una urgencia dicha en cuatro palabras no destaca en la búsqueda (saidGuide.ts).
        const said = guideForStatement(query);
        return { answer: said ? await answerFromGuideOrTwin(said, lang) : null, retrieved };
      }
      pick = rescued.pick;
      candidates = rescued.candidates;
    }
    // 0.1.105 (carril atragantamiento-01105, foto del dueño en su
    // Tab A9+ a las 05:31): la elección de la pregunta manda sobre
    // la del arrastre. La elección de arriba juzga sobre la lista
    // que trajo la búsqueda, y la búsqueda corre con la pregunta
    // contextualizada de R-03: una pregunta fina (la del
    // atragantamiento tiene 2 términos de contenido) hereda la
    // pregunta anterior como ancla, y tras un bloque de RCP la guía
    // coronada fue la del ANCLA, servida tal cual («sin modelo»)
    // sin que ninguna puerta mirara la pregunta que el usuario
    // hizo. Cuando la pregunta buscada difiere de la hecha, se
    // elige TAMBIÉN sobre la pregunta tal cual, con su propia
    // búsqueda (sus puntuaciones son de su escala: no se mezclan
    // con las de la lista arrastrada), y si esa elección clara es
    // OTRA guía, es la que se sirve: la misma pregunta no puede
    // cambiar de guía por el tema anterior. Si la pregunta tal cual
    // no elige guía (el caso legítimo de R-03: la continuación
    // elíptica que solo se entiende con el ancla), se sirve la
    // elección arrastrada como siempre. Sin arrastre no hay
    // segunda búsqueda ni cambio alguno. R-03/H-08 no se tocan: lo
    // que se acota es el efecto del arrastre sobre la única vía
    // que servía sin juez.
    if (searchedQuery !== askedQuery) {
      const raw = await electOnAsked();
      if (raw) {
        const otherGuide =
          (parsePackChunkId(raw.pick.chunkId)?.packId ?? "") !== (parsePackChunkId(pick.chunkId)?.packId ?? "") ||
          guideTitleOf(raw.pick.title) !== guideTitleOf(pick.title);
        if (otherGuide) {
          pick = raw.pick;
          candidates = raw.candidates;
        }
      }
    }
    // Porte de la tanda de precedencia de la guía del móvil (pieza 1;
    // F-14 de la auditoría n.º 3 de Claude a PC): bajo una
    // emergencia DECLARADA por la puerta sobre la pregunta tal
    // cual, si la elección por IDENTIDAD (la misma que la
    // puerta de coherencia juzga, electGuideByIdentity) corona
    // a OTRA guía distinta de la que el coseno eligió, se
    // sirve la coronada: la identidad trae la señal de tema
    // que el coseno no trae. La foto del dueño (0.1.114 y
    // 0.1.115): «Mi hijo se esta ahogando con un pedazo de
    // comida» sirvió la guía de fiebre de NIDO Niños al 86 % —
    // la capa B no la excluye porque la pregunta nombra a un
    // niño, y la guía de atragantamiento SÍ estaba entre las
    // candidatas, fuera de la banda del coseno.
    //
    // La pieza NO veta: si la identidad no corona a ninguna
    // guía, la vía sigue exactamente como siempre. La vara
    // léxica no puede arbitrar las preguntas finas de la
    // morfología española («Que hago si un niño se esta
    // atragantando» cubre 0 de sus 2 términos por palabras
    // contra las guías reales), y esas preguntas ya tienen su
    // maquinaria gobernada — la elección limpia sobre la
    // pregunta tal cual y el rescate de la 0.1.106, con sus
    // baterías (cascara01105, secuencia01106) — que un veto
    // aquí rompía: medido en la CI de esta tanda (6 casos).
    // Sin emergencia declarada, este bloque no corre.
    if (isEmergencySituation(query)) {
      const elected = electGuideByIdentity(candidates, query, route);
      if (elected) {
        const pickGuideKey = `${parsePackChunkId(pick.chunkId)?.packId ?? ""}|${guideTitleOf(pick.title)}`;
        if (`${elected.packId}|${elected.title}` !== pickGuideKey) {
          pick = elected.best;
        }
      }
    }
    // Nadie nombra a un niño: la guía de adultos sobre lo mismo, salvo que la
    // pregunta sea una de las que la de niños lleva apuntadas.
    if (!short && isKidsGuideForAdult(pick, query)) {
      const kids = await guideOfChunk(pick.chunkId);
      const twin = kids && !isOwnQuestion(query, kids.questions) ? ADULT_GUIDE[kids.key] : undefined;
      const forAdults = twin ? await answerFromGuideKey(twin, lang) : null;
      if (forAdults) return { answer: forAdults, retrieved };
    }
    const doc = await readPackSource(pick.chunkId);
    if (!doc) return { answer: null, retrieved };
    const sameGuide = candidates.filter((c) => c !== pick && guideTitleOf(c.title) === doc.title);
    return {
      answer: { text: composeGuideAnswer(doc, lang, { short, packId: parsePackChunkId(pick.chunkId)?.packId, route }), chunks: [pick, ...sameGuide] },
      retrieved,
    };
  } catch (e) {
    console.warn("[guideAnswer]", e instanceof Error ? e.message : String(e));
    return { answer: null, retrieved };
  }
}

/**
 * §1 pieza A del bloque del loop: la guía forzada por su clave.
 * El botón de Emergencia ya dijo su tema: la guía se resuelve
 * por su clave en el pack instalado y se sirve literal, sin
 * recuperación ni elección — con o sin motor de embeddings,
 * que es el estado en que la elección no puede elegir y la
 * pasada en vivo sirvió la guía vecina. null si la clave no
 * resuelve (pack ausente o guía retirada): el turno sigue su
 * camino normal, que es la degradación declarada de la pieza.
 * Nunca lanza, como answerFromGuide.
 */
export async function answerFromGuideKey(guideKey: string, lang: GroundingLang, firstPart = false): Promise<GuideAnswer | null> {
  try {
    const resolved = await resolvePackGuideByKey(guideKey, lang);
    if (!resolved) return null;
    return {
      text: composeGuideAnswer(resolved.doc, lang, { firstPart, packId: resolved.packId }),
      chunks: resolved.chunks,
    };
  } catch (e) {
    console.warn("[guideAnswer]", e instanceof Error ? e.message : String(e));
    return null;
  }
}

/** La de niños viaja en una colección que se descarga: sin ella, su gemela de NIDO Esencial. */
async function answerFromGuideOrTwin(guideKey: string, lang: GroundingLang, firstPart = false): Promise<GuideAnswer | null> {
  const twin = ADULT_GUIDE[guideKey];
  return (await answerFromGuideKey(guideKey, lang, firstPart)) ?? (twin ? answerFromGuideKey(twin, lang, firstPart) : null);
}

/** La cita si no mejora, al final de la guía y antes de la línea de fuentes. */
function withChildTail(text: string, lang: GroundingLang): string {
  const paras = text.split("\n\n");
  const src = paras.findIndex((p) => /^(?:Fuentes de la guía|Guide sources|Fontes do guia): /.test(p));
  paras.splice(src < 0 ? paras.length : src, 0, CHILD_IF_NO_SIGNS[lang]);
  return paras.join("\n\n");
}

interface GuideIdentityGroup {
  packId: string;
  title: string;
  chunks: RetrievedChunk[];
  identity: number;
  chunkCoverage: number;
  best: RetrievedChunk;
}

/**
 * Elección de una guía por su IDENTIDAD (título + claves v2,
 * cobertura de términos): la corona la única guía cuyo título
 * o claves cubren los términos de la pregunta por encima del
 * mínimo exigido (la mitad de los términos, mínimo 2), con
 * desempate por cobertura de fragmento y SIN corona en un
 * empate exacto en identidad y cobertura. Nació para la
 * puerta de coherencia (coherenceSubstitute) y la comparten
 * dos juicios: ella, sobre la guía ya entregada, y la pieza 1
 * de la tanda de precedencia (2026-11-25), que la corre ANTES
 * de servir bajo una emergencia declarada: un solo criterio
 * de «cuál es la guía de esta pregunta» para las dos puertas,
 * para que no puedan divergir.
 */
function electGuideByIdentity(
  candidates: RetrievedChunk[],
  query: string,
  route?: LiteralRouteContext,
): GuideIdentityGroup | null {
  const lexical = buildLexicalQuery(query);
  if (!lexical || lexical.terms.length === 0) return null;
  const required = requiredTermMatches(lexical.terms.length);
  const groups = new Map<string, GuideIdentityGroup>();
  for (const c of candidates) {
    if (!isLiteralGuideChunk(c.chunkId, route)) continue;
    const parsed = parsePackChunkId(c.chunkId);
    if (!parsed) continue;
    const title = guideTitleOf(c.title);
    const key = `${parsed.packId}|${title}`;
    let g = groups.get(key);
    if (!g) {
      g = { packId: parsed.packId, title, chunks: [], identity: 0, chunkCoverage: 0, best: c };
      groups.set(key, g);
    }
    g.chunks.push(c);
    const cov = countMatchedTerms(c.keys ? `${c.title} ${c.body} ${c.keys}` : `${c.title} ${c.body}`, lexical.terms);
    if (cov > g.chunkCoverage) {
      g.chunkCoverage = cov;
      g.best = c;
    }
  }
  if (groups.size === 0) return null;
  for (const g of groups.values()) {
    const identityText = `${g.title} ${g.chunks.map((c) => c.keys ?? "").join(" ")}`;
    g.identity = countMatchedTerms(identityText, lexical.terms);
  }
  const ranked = [...groups.values()].sort((a, b) => b.identity - a.identity || b.chunkCoverage - a.chunkCoverage);
  const winner = ranked[0];
  if (!winner || winner.identity < required) return null;
  const runnerUp = ranked[1];
  if (runnerUp && runnerUp.identity === winner.identity && runnerUp.chunkCoverage === winner.chunkCoverage) return null;
  return winner;
}

/**
 * §1 pieza B del bloque del loop: la puerta de coherencia de guía.
 * La elección no eligió (sin pata semántica no puede) y el modelo
 * compuso su respuesta DESDE LA GUÍA VECINA: cada frase descansa
 * en una fuente de verdad, pero en la guía equivocada, y el juez
 * la deja pasar porque su vara es el respaldo, no la pertinencia
 * (la pasada en vivo: la aspirina del dolor de pecho servida para
 * la pregunta de RCP; la nariz para la del sangrado). Esta puerta
 * corre tras el juez, sobre su procedencia, y solo cuando el
 * texto servido es exactamente la composición que el juez dejó
 * («grounded» o «partial»):
 *
 * - La pregunta tiene guía ganadora por su IDENTIDAD: el título
 *   de la guía más las preguntas que sus claves v2 declaran
 *   responder, con la cobertura de pure.ts sobre la lista ancha
 *   de candidatas (la cobertura por fragmento de la elección
 *   empata en este clúster — el título de la vecina ES la palabra
 *   de la pregunta — y el rango prefiere a la vecina: medido en
 *   la apertura de la pieza). Máximo único estricto sobre el
 *   umbral de requiredTermMatches, con la cobertura por
 *   fragmento como desempate; empate final = sin ganadora clara.
 * - TODAS las frases que el juez dejó con origen «source»
 *   descansan en fragmentos de guía literal (integrada o
 *   importada verificada), y ninguna en la ganadora.
 *
 * Cumplido eso, se sirve la ganadora tal cual, con la composición
 * del paso 6 y sus propios fragmentos como fuentes. En cualquier
 * otro caso devuelve null y el turno sirve lo que el modelo y el
 * juez dejaron. Nunca lanza, como answerFromGuide.
 */
export async function coherenceSubstitute(input: {
  query: string;
  lang: GroundingLang;
  sources: readonly RetrievedChunk[];
  sentences: readonly SentenceProvenance[];
  status: GroundingResult["status"];
}): Promise<GuideAnswer | null> {
  try {
    if (input.status !== "grounded" && input.status !== "partial") return null;
    // Las frases con respaldo y el fragmento que cada una cita
    // (la misma indexación de shouldSubstituteSafeText: [n] es
    // sources[n-1]).
    const cited: RetrievedChunk[] = [];
    for (const s of input.sentences) {
      if (s.origin.kind !== "source") continue;
      const c = input.sources[s.origin.n - 1];
      if (c) cited.push(c);
    }
    if (cited.length === 0) return null;

    const imported = await verifiedImportedPacks().catch(() => null);
    const route: LiteralRouteContext | undefined = imported && imported.size > 0
      ? {
          importedVerifiedPackIds: new Set(imported.keys()),
          importedPackNames: new Map([...imported].map(([id, v]) => [id, v.name])),
        }
      : undefined;
    // La puerta solo gobierna composiciones hechas enteras de
    // guías literales: una sola frase apoyada fuera de ellas y
    // la respuesta ya no es «la vecina servida como la pedida».
    if (!cited.every((c) => isLiteralGuideChunk(c.chunkId, route))) return null;

    const lexical = buildLexicalQuery(input.query);
    if (!lexical || lexical.terms.length === 0) return null;

    // Las candidatas de la ganadora: las fuentes del turno más la
    // lista ancha de la elección (la guía pedida puede no estar
    // entre las citadas: en la pasada ni siquiera fue citada).
    const wide = await retrieve(input.query, GUIDE_PICK_CHUNKS).catch(() => null);
    const candidates = buildGuidePickCandidates([...input.sources], wide ?? []);
    const winner = electGuideByIdentity(candidates, input.query, route);
    if (!winner) return null;

    const guideKeyOf = (c: RetrievedChunk): string => `${parsePackChunkId(c.chunkId)?.packId ?? ""}|${guideTitleOf(c.title)}`;
    if (cited.some((c) => guideKeyOf(c) === `${winner.packId}|${winner.title}`)) return null;

    const doc = await readPackSource(winner.best.chunkId);
    if (!doc) return null;
    return {
      text: composeGuideAnswer(doc, input.lang, { packId: winner.packId, route }),
      chunks: winner.chunks,
    };
  } catch (e) {
    console.warn("[guideAnswer]", e instanceof Error ? e.message : String(e));
    return null;
  }
}
