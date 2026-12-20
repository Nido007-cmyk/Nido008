/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * settingsSearchWordLanding.test.ts — la guarda de la
 * cura B-2 del bucle de auditorías: el aterrizaje del
 * buscador de Ajustes en dos pasadas, palabra completa
 * primero.
 *
 * La clase: el resolvedor de aterrizaje casaba por
 * subcadena pura y servía el primer dueño en el orden
 * declarado, así que una consulta que es palabra
 * completa de una tarjeta aterrizaba en otra que solo
 * la contiene como prefijo o interior de otra palabra
 * (148 colisiones engañosas medidas: es 50, en 43,
 * pt 55), y la misma primitiva robaba entre pestañas
 * en la derivación del cuerpo (es 165, en 124,
 * pt 161 pares). La cura: la pasada 1 exige cada
 * palabra de la consulta como palabra entera del
 * dueño (tokens de letras y dígitos sobre el texto
 * plegado); la pasada 2 es la de siempre, para que
 * la escritura parcial siga aterrizando donde
 * aterriza hoy.
 *
 * Las tablas son el censo entero, re-cobrado en el
 * acto 0 de la ronda contra la función real y el
 * árbol posterior a B-3 (256 filas con 0 desajustes;
 * la fila pt «ocupa» de benignas fuera por la
 * retirada de B-3, con su aterrizaje superviviente
 * guardado por la 1V de aquella ronda). Cada caso
 * itera su tabla con el idioma y la consulta en el
 * mensaje de fallo: un rojo nombra su fila.
 *
 * Partición de nacimiento firmada: 13R/7V.
 *
 * Nota de sucesión (2026-11-29, bucle · huérfanas,
 * §4.3 de su prep): las tablas se re-derivaron sobre
 * los locales ya curados de las 553 huérfanas. Del
 * censo de nacimiento (256 filas): 168 intactas, 26
 * con dueño de palabra completa nuevo y 62 sin dueño
 * entero ya (salen de las tablas: su palabra solo
 * vivía en letra retirada). Las engañosas quedan en
 * 123, las benignas en 69 (63 por tarjeta y 6 por
 * ancla exacta a pc:vault, cuyo ancla nombra dos
 * tarjetas), el robo entre pestañas en 278 pares y
 * 4 parciales cambian de ancla con su causa. El
 * centinela R-12 se re-firmó: su dueño entero era
 * personalDocumentsManager, sección retirada, y
 * «doc» aterriza hoy por la pasada de subcadena. Los
 * casos no se mueven: 20, con la misma partición.
 *
 * Nota de sucesión (2026-12-03, circuito · unidad
 * 25, completar C-1): las tablas se re-derivaron
 * sobre el árbol tras la herencia, cuya C-1 retiró
 * la sección `backup` de los locales por el acto 0
 * de E11 sin re-derivar este censo (la foto de
 * cierre del circuito lo cazó: 9 casos en rojo,
 * confirmados en solitario). La sección era letra
 * del respaldo del móvil que ningún código de PC
 * lee; la tarjeta de respaldo de Seguridad pinta
 * su letra de `pcSurface` (dueño `pc:vault`). Del
 * censo anterior (479 filas): 442 intactas, 10
 * engañosas con dueño de palabra completa nuevo
 * (8 a `pc:vault` y 2 a `networkLog`), 2 parciales
 * con ancla nueva (a `pc:vault`) y 25 retiradas:
 * 2 engañosas sin dueño entero ya («pon» de es y
 * «sai» de pt, cuyo único dueño era la sección
 * retirada) y 23 pares de robo cuyo único portador
 * en la pestaña ladrona (security, en los 23) era
 * la misma letra, así que la ladrona ya ni casa
 * por subcadena en la lista. La re-derivación se
 * cobró con sonda contra la función real, con
 * deriva cero entre la réplica de dueños y la
 * función. Los casos no se mueven: 20, con la
 * misma partición.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { readAppSource } from "../src/App/appSource.testkit.js";

const readSource = (rel: string) =>
  readFile(path.join(process.cwd(), rel), "utf8");

let appSource = "";
const locales: Record<string, Record<string, unknown>> = {};

beforeAll(async () => {
  appSource = await readAppSource();
  for (const lang of ["es", "en", "pt"]) {
    locales[lang] = JSON.parse(
      await readSource(path.join("src", "i18n", "locales", `${lang}.json`)),
    ) as Record<string, unknown>;
  }
});

type SearchModule = {
  buildSettingsSearchIndex: (
    strings: Record<string, unknown>,
  ) => Record<string, string>;
  settingsSearchMatches: (
    index: Record<string, string>,
    tab: string,
    query: string,
  ) => boolean;
  settingsSearchLanding: (
    strings: Record<string, unknown>,
    tab: string,
    query: string,
  ) => string | null;
  settingsSearchWholeWordMatches?: (
    index: Record<string, string>,
    tab: string,
    query: string,
  ) => boolean;
};

const loadModule = async (): Promise<SearchModule> => {
  const mod = (await import("../src/App/settingsSearch.ts").catch(
    () => null,
  )) as SearchModule | null;
  expect(mod, "el módulo del buscador existe").not.toBeNull();
  return mod!;
};

// es · engañosas por prefijo (29 tras la re-derivación de la unidad 25; 33 al nacer)
const MIS_ES_PREFIX: [string, string, string][] = [
  ["fue", "security", "networkLog"],
  ["haya", "security", "pc:vault"],
  ["nota", "tone", "agentPermissions"],
  ["todo", "security", "pc:vault"],
  ["trae", "security", "pc:vault"],
  ["borra", "security", "pc:vault"],
  ["cifra", "security", "pc:vault"],
  ["hacer", "security", "pc:vault"],
  ["listo", "knowledge", "pc:lib"],
  ["local", "security", "networkLog"],
  ["pedir", "security", "pc:vault"],
  ["sigue", "security", "pc:vault"],
  ["actual", "security", "pc:vault"],
  ["borrar", "security", "pc:vault"],
  ["contra", "knowledge", "library"],
  ["estaba", "security", "pc:vault"],
  ["guarda", "memory", "pc:memory"],
  ["pagina", "knowledge", "pc:docs"],
  ["pierde", "security", "pc:vault"],
  ["primer", "security", "pc:vault"],
  ["ultimo", "security", "pc:vault"],
  ["cambian", "tone", "agentPermissions"],
  ["legible", "knowledge", "pc:docs"],
  ["descarga", "security", "networkLog"],
  ["necesita", "security", "pc:vault"],
  ["restaura", "security", "pc:vault"],
  ["aparecera", "knowledge", "pc:lib"],
  ["documento", "knowledge", "pc:docs"],
  ["desbloquear", "security", "pc:vault"],
];

// es · engañosas por interior (10 tras la re-derivación de la unidad 25; 16 al nacer, sin el centinela «hora»)
const MIS_ES_INTERIOR: [string, string, string][] = [
  ["dos", "security", "pc:vault"],
  ["esa", "security", "pc:vault"],
  ["las", "tone", "agentPermissions"],
  // «pon» sale en la re-derivación de la unidad
  // 25: su único dueño de palabra completa era la
  // sección `backup` retirada por C-1 («Pon un
  // bloqueo de pantalla…») y hoy no aterriza en
  // ningún dueño. Sin dueño entero, la fila sale,
  // como en la ronda de huérfanas.
  ["ella", "security", "pc:vault"],
  ["nada", "knowledge", "pc:packs"],
  ["carga", "knowledge", "guideLibrary"],
  ["hacer", "knowledge", "pc:docs"],
  ["aparece", "security", "networkLog"],
  ["bloquea", "security", "pc:security"],
  ["bloquear", "security", "pc:vault"],
];

// en · engañosas por prefijo (18 tras la re-derivación de la unidad 25; 23 al nacer, sin el centinela «doc»)
const MIS_EN_PREFIX: [string, string, string][] = [
  ["can", "security", "pc:vault"],
  ["day", "security", "pc:vault"],
  ["for", "knowledge", "pc:packs"],
  ["off", "knowledge", "pc:lib"],
  ["too", "security", "pc:vault"],
  ["back", "security", "pc:vault"],
  ["know", "security", "pc:vault"],
  ["page", "knowledge", "pc:docs"],
  // Auditoría UI 2026-12-15: los permisos del agente nombran ya cada
  // herramienta para personas («Save a note»), en la misma pestaña; la
  // primera tarjeta con «save» como palabra entera es la de permisos.
  ["save", "tone", "agentPermissions"],
  ["stop", "security", "pc:vault"],
  ["could", "security", "pc:vault"],
  ["under", "security", "pc:vault"],
  ["change", "tone", "agentPermissions"],
  ["delete", "security", "pc:vault"],
  ["delete", "knowledge", "pc:lib"],
  ["origin", "knowledge", "pc:packs"],
  ["update", "knowledge", "pc:packs"],
  ["document", "knowledge", "pc:docs"],
];

// en · engañosas por interior (18 tras la re-derivación de la unidad 25; 19 al nacer)
const MIS_EN_INTERIOR: [string, string, string][] = [
  ["are", "security", "networkLog"],
  ["don", "memory", "memorySettings"],
  ["now", "knowledge", "pc:docs"],
  ["old", "security", "pc:vault"],
  ["one", "knowledge", "pc:lib"],
  ["own", "security", "networkLog"],
  ["two", "security", "pc:vault"],
  ["use", "knowledge", "pc:packs"],
  ["able", "security", "pc:vault"],
  ["card", "security", "pc:vault"],
  ["ever", "knowledge", "pc:docs"],
  ["here", "security", "networkLog"],
  ["move", "security", "pc:vault"],
  ["older", "security", "pc:vault"],
  ["where", "security", "networkLog"],
  ["appear", "security", "networkLog"],
  ["loaded", "tone", "agentPermissions"],
  ["support", "knowledge", "pc:packs"],
];

// pt · engañosas por prefijo (26 tras la re-derivación de la unidad 25; 30 al nacer, sin el centinela «rede»)
const MIS_PT_PREFIX: [string, string, string][] = [
  ["com", "memory", "memorySettings"],
  ["faz", "security", "networkLog"],
  // «sai» sale en la re-derivación de la unidad
  // 25: su único dueño de palabra completa era la
  // sección `backup` retirada por C-1 y hoy no
  // aterriza en ningún dueño. Sin dueño entero,
  // la fila sale, como en la ronda de huérfanas.
  ["sob", "security", "pc:vault"],
  ["tem", "security", "pc:vault"],
  ["ter", "knowledge", "guideLibrary"],
  ["pode", "security", "pc:vault"],
  ["apaga", "security", "pc:vault"],
  ["atual", "security", "pc:vault"],
  ["perde", "security", "pc:vault"],
  ["poder", "security", "pc:vault"],
  ["volta", "security", "pc:vault"],
  ["aceito", "knowledge", "pc:docs"],
  ["antigo", "security", "pc:vault"],
  ["deixar", "security", "pc:vault"],
  ["estava", "security", "pc:vault"],
  ["guarda", "security", "pc:vault"],
  ["pagina", "knowledge", "pc:docs"],
  ["pronto", "knowledge", "pc:lib"],
  ["ultimo", "security", "pc:vault"],
  ["conclui", "security", "pc:vault"],
  ["adiciona", "knowledge", "pc:docs"],
  ["bloquear", "security", "pc:vault"],
  ["continua", "security", "pc:vault"],
  ["guardado", "memory", "pc:memory"],
  ["aparecera", "knowledge", "pc:lib"],
  ["documento", "knowledge", "pc:docs"],
];

// pt · engañosas por interior (20 tras la re-derivación de la unidad 25; 24 al nacer)
const MIS_PT_INTERIOR: [string, string, string][] = [
  ["das", "security", "pc:vault"],
  ["das", "knowledge", "pc:lib"],
  ["ela", "security", "pc:vault"],
  ["que", "knowledge", "guideLibrary"],
  ["sao", "security", "pc:vault"],
  ["sao", "tone", "agentPermissions"],
  ["acao", "tone", "agentPermissions"],
  ["essa", "security", "pc:vault"],
  ["esse", "security", "pc:vault"],
  ["este", "security", "pc:vault"],
  ["este", "knowledge", "guideLibrary"],
  ["fica", "security", "networkLog"],
  ["fica", "tone", "agentPermissions"],
  ["name", "security", "pc:vault"],
  ["acoes", "tone", "agentPermissions"],
  ["porta", "security", "pc:vault"],
  ["porta", "knowledge", "pc:packs"],
  ["tiver", "security", "pc:vault"],
  ["contra", "knowledge", "library"],
  ["ficado", "security", "pc:vault"],
];

// El robo entre pestañas en es: [palabra, pestaña suya, pestaña ladrona] (85 pares tras la re-derivación de la unidad 25; 98 en la ronda de huérfanas, menos los retirados por §B-178 y §B-183; menos los 7 que retira la tarjeta de la API local).
const THEFT_ES: [string, string, string][] = [
  // API local: 7 pares salen («deja» (knowledge), «desbloquea» (about), «guardar» (tone), «modelo» (models), «modelo» (knowledge), «modelo» (voice), «modelo» (about)): la
  // tarjeta nueva de la API local de Seguridad enseña esas palabras
  // enteras, así que security ya casa por palabra completa con razón.
  // Unidad 25 (completar C-1): 10 pares salen en
  // esta re-derivación («apaga», «chat» ×2,
  // «funcionan» ×2, «herramienta», «paquete», «ves»
  // ×2 y «viaja», todos con ladrona security): su
  // único portador por subcadena en el índice de
  // security era la sección `backup` retirada por
  // C-1, así que la ladrona ya ni enseña la pestaña
  // en la lista para esas palabras. Sin portador,
  // el par no existe, como en §B-178 y §B-183.
  ["acepta", "knowledge", "security"],
  // Auditoría final (§B-178): el par [«activar», knowledge,
  // security] salió de la tabla al re-derivarla contra las
  // cadenas vivas, como en la ronda de huérfanas: su único
  // portador en los espacios de Seguridad era la promesa
  // falsa de la nota de custodia («Puedes reactivarla en
  // Ajustes, en Seguridad», un control que no existe), y
  // curada la letra el censo de esos espacios trae cero
  // portadores de «activar». La palabra sigue casando su
  // pestaña propia (knowledge) por sus cadenas verdaderas.
  ["alta", "voice", "security"],
  ["ano", "memory", "security"],
  ["aprende", "about", "knowledge"],
  ["base", "knowledge", "security"],
  ["base", "notices", "security"],
  ["base", "about", "security"],
  ["bien", "models", "security"],
  ["carga", "models", "security"],
  ["carga", "knowledge", "security"],
  ["cargar", "tone", "security"],
  ["cargar", "models", "security"],
  ["cargar", "knowledge", "security"],
  ["cargar", "voice", "security"],
  ["cargar", "memory", "security"],
  ["casa", "notices", "knowledge"],
  ["cifrada", "knowledge", "security"],
  ["cifrada", "notices", "security"],
  ["coincide", "memory", "security"],
  ["contra", "knowledge", "security"],
  ["cual", "models", "security"],
  ["cualquier", "tone", "security"],
  ["cualquier", "knowledge", "security"],
  ["cualquier", "voice", "security"],
  ["curso", "models", "tone"],
  ["curso", "knowledge", "tone"],
  ["dejar", "voice", "security"],
  ["des", "voice", "security"],
  ["dias", "notices", "security"],
  ["documento", "knowledge", "security"],
  ["ensena", "notices", "models"],
  ["ensena", "about", "models"],
  ["ensenar", "notices", "models"],
  ["entras", "notices", "security"],
  ["entro", "knowledge", "security"],
  // Auditoría final (§B-183): los pares [«estas», voice,
  // models] y [«estas», about, models] salen al re-derivar:
  // su único portador en los espacios de Modelos era la
  // subcadena «estas» dentro de «respuestas» en
  // measuredBasis, y la partida 11 del censo de paridad
  // curó esa letra a «generaciones» (la cuenta es de
  // generaciones). Sin portador, el par no existe.
  ["exportacion", "knowledge", "security"],
  ["firma", "knowledge", "tone"],
  ["guarde", "memory", "security"],
  ["hizo", "tone", "security"],
  ["instala", "about", "security"],
  ["intentar", "models", "security"],
  ["lee", "knowledge", "security"],
  ["lee", "voice", "security"],
  ["legible", "knowledge", "security"],
  ["mes", "memory", "security"],
  ["min", "notices", "security"],
  ["mis", "knowledge", "security"],
  ["mit", "about", "security"],
  ["nombra", "memory", "models"],
  ["nota", "tone", "security"],
  ["nota", "memory", "security"],
  // Auditoría UI 2026-12-15: «persona» y «pregunta» salen de esta tabla.
  // Los permisos del agente (pestaña tone) dicen ya «Guardar una
  // persona» y «Siempre te pregunta antes»: tone es dueña legítima de
  // las dos palabras enteras y deja de ser ladrona.
  ["prepara", "about", "security"],
  ["procesa", "about", "models"],
  ["prueba", "knowledge", "security"],
  ["recordatorio", "tone", "security"],
  ["recordatorio", "notices", "security"],
  ["sabe", "models", "security"],
  ["son", "voice", "tone"],
  ["sus", "knowledge", "security"],
  ["sus", "notices", "security"],
  ["tal", "models", "security"],
  ["termina", "voice", "security"],
  ["termina", "notices", "security"],
  ["termine", "models", "security"],
  ["termine", "knowledge", "security"],
  ["tok", "models", "tone"],
  ["token", "about", "tone"],
  ["usa", "notices", "tone"],
  ["uso", "tone", "security"],
  ["uso", "models", "security"],
  ["uso", "knowledge", "security"],
  ["uso", "about", "security"],
  ["ver", "about", "security"],
  ["verifica", "about", "knowledge"],
  ["vive", "about", "security"],
];

// El robo entre pestañas en en: [palabra, pestaña suya, pestaña ladrona] (84 pares tras la re-derivación de la unidad 25; 90 en la ronda de huérfanas; menos los 20 que retira la tarjeta de la API local).
const THEFT_EN: [string, string, string][] = [
  // API local: 20 pares salen («ask» (knowledge), «ask» (memory), «change» (tone), «change» (knowledge), «every» (tone), «every» (memory), «every» (about), «how» (tone), «how» (notices), «how» (about), «model» (models), «model» (knowledge), «model» (voice), «model» (about), «other» (about), «use» (tone), «use» (models), «use» (knowledge), «use» (voice), «use» (about)): la
  // tarjeta nueva de la API local de Seguridad enseña esas palabras
  // enteras, así que security ya casa por palabra completa con razón.
  // Unidad 25 (completar C-1): 6 pares salen en
  // esta re-derivación («chat» ×2, «pack»,
  // «remove», «sign» y «tool», todos con ladrona
  // security): su único portador por subcadena en
  // el índice de security era la sección `backup`
  // retirada por C-1. Sin portador, el par no
  // existe, como en §B-178 y §B-183.
  ["action", "tone", "security"],
  ["away", "notices", "tone"],
  ["base", "knowledge", "security"],
  ["base", "about", "security"],
  ["close", "notices", "security"],
  ["database", "knowledge", "security"],
  ["database", "notices", "security"],
  ["document", "knowledge", "security"],
  ["don", "memory", "security"],
  ["ends", "voice", "appearance"],
  ["ends", "notices", "appearance"],
  ["ever", "knowledge", "security"],
  ["exact", "notices", "models"],
  ["form", "about", "security"],
  ["install", "knowledge", "security"],
  ["late", "notices", "security"],
  ["late", "about", "security"],
  ["load", "models", "security"],
  ["load", "knowledge", "security"],
  ["loaded", "tone", "security"],
  ["loaded", "models", "security"],
  ["loaded", "knowledge", "security"],
  ["loaded", "voice", "security"],
  ["loaded", "memory", "security"],
  ["lose", "memory", "security"],
  ["min", "notices", "security"],
  ["mit", "about", "tone"],
  ["note", "tone", "security"],
  ["note", "memory", "security"],
  ["org", "about", "security"],
  ["out", "memory", "security"],
  ["per", "models", "security"],
  ["places", "knowledge", "security"],
  ["places", "about", "security"],
  ["process", "notices", "models"],
  ["process", "about", "models"],
  ["readable", "knowledge", "security"],
  ["ready", "models", "security"],
  ["ready", "knowledge", "security"],
  ["ready", "voice", "security"],
  ["reason", "models", "tone"],
  ["reason", "knowledge", "tone"],
  ["release", "about", "voice"],
  ["remind", "memory", "security"],
  ["reminder", "tone", "security"],
  ["reminder", "notices", "security"],
  ["request", "tone", "security"],
  ["rest", "voice", "security"],
  ["rest", "notices", "security"],
  ["sent", "about", "notices"],
  ["short", "about", "knowledge"],
  ["size", "appearance", "security"],
  ["some", "knowledge", "security"],
  ["source", "knowledge", "tone"],
  ["source", "about", "tone"],
  ["starts", "appearance", "security"],
  ["starts", "notices", "security"],
  ["tok", "models", "tone"],
  ["token", "about", "tone"],
  ["top", "tone", "security"],
  ["undo", "tone", "security"],
  ["very", "knowledge", "security"],
  ["work", "voice", "security"],
  ["work", "notices", "security"],
];

// El robo entre pestañas en pt: [palabra, pestaña suya, pestaña ladrona] (83 pares tras la re-derivación de la unidad 25; 90 en la ronda de huérfanas; menos los 10 que retira la tarjeta de la API local).
const THEFT_PT: [string, string, string][] = [
  // API local: 10 pares salen («ate» (notices), «cada» (tone), «cada» (voice), «cada» (about), «deixa» (knowledge), «fazer» (about), «modelo» (models), «modelo» (knowledge), «modelo» (voice), «modelo» (about)): la
  // tarjeta nueva de la API local de Seguridad enseña esas palabras
  // enteras, así que security ya casa por palabra completa con razón.
  // Unidad 25 (completar C-1): 7 pares salen en
  // esta re-derivación («ativo», «ferramenta»,
  // «pacote», «viaja», «voltar» ×2 y «vou», todos
  // con ladrona security): su único portador por
  // subcadena en el índice de security era la
  // sección `backup` retirada por C-1. Sin
  // portador, el par no existe, como en §B-178 y
  // §B-183.
  ["acao", "tone", "security"],
  ["acoes", "tone", "security"],
  ["alta", "voice", "security"],
  ["ano", "memory", "language"],
  ["apagada", "tone", "security"],
  ["baixa", "voice", "security"],
  ["base", "knowledge", "security"],
  ["base", "memory", "security"],
  ["base", "about", "security"],
  ["bem", "models", "security"],
  ["carrega", "knowledge", "tone"],
  ["cifrada", "knowledge", "security"],
  ["cita", "knowledge", "security"],
  ["comeco", "notices", "security"],
  ["conta", "about", "security"],
  ["curso", "models", "tone"],
  ["curto", "about", "tone"],
  ["der", "voice", "security"],
  ["documento", "knowledge", "security"],
  // IDIOMA-05 (2026-12-19): el par «download» sale: la
  // prosa pt de la voz y la del registro de red ya no lo
  // dicen (dicen «baixar», «transferência»,
  // «transferências») y sin portador el par no existe.
  // Su sitio lo toma «soa», verificado por derivación
  // mecánica sobre el índice curado con los predicados de
  // esta misma batería: palabra completa de voice
  // (voiceSettings.listenMissing, «ouça como ela soa») y
  // en security solo subcadena (dentro de «pessoais»).
  // El conteo de la tabla no cambia.
  ["soa", "voice", "security"],
  ["entra", "notices", "security"],
  ["era", "notices", "security"],
  ["escreve", "voice", "models"],
  ["espera", "about", "notices"],
  ["fecha", "notices", "security"],
  ["fez", "tone", "security"],
  ["ficar", "notices", "security"],
  ["ficar", "about", "security"],
  ["fora", "notices", "knowledge"],
  ["fora", "about", "knowledge"],
  ["instala", "about", "security"],
  ["isto", "knowledge", "tone"],
  ["lembrete", "tone", "security"],
  ["lembrete", "notices", "security"],
  ["lido", "knowledge", "tone"],
  ["lido", "voice", "tone"],
  ["ligado", "appearance", "tone"],
  ["ligado", "notices", "tone"],
  ["logo", "voice", "models"],
  ["menor", "voice", "tone"],
  ["mes", "memory", "security"],
  ["min", "notices", "security"],
  ["mit", "about", "tone"],
  ["mostra", "notices", "security"],
  ["mostra", "about", "security"],
  ["nos", "knowledge", "security"],
  ["nota", "tone", "security"],
  ["nota", "memory", "security"],
  ["parar", "voice", "knowledge"],
  // Auditoría UI 2026-12-15: «pergunta» sale de esta tabla; los
  // permisos del agente (pestaña tone) dicen «Sempre pergunta antes».
  ["prepara", "about", "security"],
  ["processa", "about", "models"],
  ["quer", "tone", "security"],
  ["quer", "notices", "security"],
  ["sabe", "models", "security"],
  ["salvo", "memory", "tone"],
  ["soa", "voice", "security"],
  ["tal", "models", "security"],
  ["tempo", "about", "notices"],
  ["ter", "knowledge", "security"],
  ["termina", "knowledge", "security"],
  ["termina", "voice", "security"],
  ["termina", "notices", "security"],
  ["toca", "notices", "security"],
  ["toda", "about", "memory"],
  ["tok", "models", "tone"],
  ["token", "about", "tone"],
  ["usa", "notices", "tone"],
  ["uso", "knowledge", "tone"],
  ["uso", "about", "tone"],
  ["ver", "about", "security"],
  ["vir", "notices", "security"],
  ["vive", "about", "security"],
];

// Las benignas de es: [consulta, pestaña, tarjeta común] (17 tras la re-derivación)
const BEN_ES: [string, string, string][] = [
  ["app", "models", "MOD-1"],
  ["asi", "models", "MOD-1"],
  ["con", "tone", "TON-1"],
  ["con", "appearance", "APA-1"],
  ["lee", "knowledge", "CON-1"],
  ["org", "about", "SOB-2"],
  ["tal", "models", "MOD-1"],
  ["uno", "notices", "AVI-1"],
  ["otra", "models", "MOD-1"],
  ["otro", "knowledge", "CON-2"],
  ["carga", "models", "MOD-1"],
  ["curso", "models", "MOD-1"],
  ["envia", "appearance", "APA-1"],
  ["queda", "models", "MOD-1"],
  ["esperan", "notices", "AVI-1"],
  ["intentar", "models", "MOD-1"],
  ["respuesta", "models", "MOD-1"],
];

// Las benignas de en: [consulta, pestaña, tarjeta común] (30 tras la re-derivación)
const BEN_EN: [string, string, string][] = [
  ["any", "knowledge", "CON-1"],
  ["app", "models", "MOD-1"],
  ["but", "knowledge", "CON-2"],
  ["fit", "models", "MOD-1"],
  ["off", "appearance", "APA-1"],
  ["one", "notices", "AVI-1"],
  ["own", "tone", "TON-1"],
  ["use", "models", "MOD-1"],
  ["does", "models", "MOD-1"],
  ["here", "models", "MOD-1"],
  ["here", "knowledge", "CON-1"],
  ["here", "notices", "AVI-1"],
  ["here", "about", "SOB-2"],
  ["line", "appearance", "APA-1"],
  ["load", "knowledge", "CON-1"],
  ["send", "appearance", "APA-1"],
  ["tell", "notices", "AVI-1"],
  ["wait", "notices", "AVI-1"],
  ["with", "tone", "TON-1"],
  ["could", "models", "MOD-1"],
  ["large", "appearance", "APA-1"],
  ["ready", "models", "MOD-1"],
  ["ready", "knowledge", "CON-1"],
  ["small", "appearance", "APA-1"],
  ["cancel", "knowledge", "CON-2"],
  ["change", "knowledge", "CON-2"],
  ["finish", "models", "MOD-1"],
  ["loaded", "models", "MOD-1"],
  ["loaded", "knowledge", "CON-1"],
  ["portugues", "language", "IDI-1"],
];

// Las benignas de pt: [consulta, pestaña, tarjeta común] (16 tras la re-derivación)
const BEN_PT: [string, string, string][] = [
  ["app", "models", "MOD-1"],
  ["com", "tone", "TON-1"],
  ["com", "appearance", "APA-1"],
  ["ele", "models", "MOD-1"],
  ["era", "notices", "AVI-1"],
  ["mas", "models", "MOD-1"],
  ["mas", "knowledge", "CON-2"],
  ["ser", "models", "MOD-1"],
  ["sob", "about", "SOB-2"],
  ["tal", "models", "MOD-1"],
  ["fica", "models", "MOD-1"],
  ["quer", "tone", "TON-1"],
  ["curso", "models", "MOD-1"],
  ["envia", "appearance", "APA-1"],
  ["termina", "knowledge", "CON-2"],
  ["resposta", "models", "MOD-1"],
];

// Benignas de es cuyo dueño superviviente es pc:vault: su
// tarjeta no se resuelve por el mapa (el ancla nombra dos
// tarjetas en el DOM), así que se guarda el ancla exacta.
const BEN_VAULT_ES: [string, string][] = [

];

// Benignas de en cuyo dueño superviviente es pc:vault: su
// tarjeta no se resuelve por el mapa (el ancla nombra dos
// tarjetas en el DOM), así que se guarda el ancla exacta.
const BEN_VAULT_EN: [string, string][] = [
  ["but", "security"],
  ["way", "security"],
  ["start", "security"],
];

// Benignas de pt cuyo dueño superviviente es pc:vault: su
// tarjeta no se resuelve por el mapa (el ancla nombra dos
// tarjetas en el DOM), así que se guarda el ancla exacta.
const BEN_VAULT_PT: [string, string][] = [
  ["salva", "security"],
  ["tente", "security"],
  ["substitui", "security"],
];

// El mapa ancla → tarjeta en el dominio de las benignas
// (ninguna ancla nombra dos tarjetas en estas filas;
// pc:vault, que nombra dos, va en su tabla propia).
const ANCHOR_CARD: Record<string, string> = {
  "guideLibrary": "CON-1",
  "licenses": "SOB-2",
  "noticesDispatch": "AVI-1",
  "noticesResidentCard": "AVI-1",
  "noticesView": "AVI-1",
  "pc:docs": "CON-2",
  "pc:font": "APA-1",
  "pc:language": "IDI-1",
  "pc:lib": "CON-2",
  "pc:licensesOpenNote": "SOB-2",
  "pc:load": "MOD-1",
  "pc:measured": "MOD-1",
  "pc:model": "MOD-1",
  "pc:packs": "CON-2",
  "pc:recommendation": "MOD-1",
  "pc:sendWithEnter": "APA-1",
  "pc:sendWithEnterHint": "APA-1",
  "pc:toneCustomPlaceholder": "TON-1",
  "personalities": "TON-1",
};

const PARTIALS: Record<string, [string, string, string][]> = {
  es: [
    ["contrase", "security", "pc:vault"],
    ["segurid", "security", "settingsMore"],
    ["contrasen", "security", "pc:vault"],
    ["docume", "knowledge", "knowledgeBaseScreen"],
  ],
  en: [
    ["passw", "security", "pc:vault"],
    ["netw", "security", "networkLog"],
  ["backu", "security", "pc:vault"],
    ["docum", "knowledge", "knowledgeBaseScreen"],
  ],
  pt: [
    ["senh", "security", "pc:vault"],
    ["copi", "security", "pc:vault"],
  ["chav", "security", "pc:vault"],
    ["docum", "knowledge", "knowledgeBaseScreen"],
  ],
};

describe("B-2 · el aterrizaje en dos pasadas, palabra completa primero", () => {
  const misleading: [string, string, [string, string, string][]][] = [
    ["R-1", "es · prefijo", MIS_ES_PREFIX],
    ["R-2", "es · interior", MIS_ES_INTERIOR],
    ["R-3", "en · prefijo", MIS_EN_PREFIX],
    ["R-4", "en · interior", MIS_EN_INTERIOR],
    ["R-5", "pt · prefijo", MIS_PT_PREFIX],
    ["R-6", "pt · interior", MIS_PT_INTERIOR],
  ];
  for (const [id, label, table] of misleading) {
    it(`caso ${id} · B-2: las engañosas de ${label} aterrizan en su dueño de palabra completa`, async () => {
      const mod = await loadModule();
      const lang = label.slice(0, 2);
      for (const [query, tab, suya] of table) {
        expect(
          mod.settingsSearchLanding(locales[lang], tab, query),
          `${lang} «${query}» en ${tab}`,
        ).toBe(suya);
      }
    });
  }

  const theft: [string, string, [string, string, string][]][] = [
    ["R-7", "es", THEFT_ES],
    ["R-8", "en", THEFT_EN],
    ["R-9", "pt", THEFT_PT],
  ];
  for (const [id, lang, table] of theft) {
    it(`caso ${id} · B-2: en ${lang}, la ladrona no casa por palabra completa y la suya sí (el robo entre pestañas)`, async () => {
      const mod = await loadModule();
      expect(
        mod.settingsSearchWholeWordMatches,
        "el predicado de palabra completa existe",
      ).toBeTypeOf("function");
      const index = mod.buildSettingsSearchIndex(locales[lang]);
      for (const [word, hers, thiefTab] of table) {
        expect(
          mod.settingsSearchWholeWordMatches!(index, thiefTab, word),
          `${lang} «${word}» no es palabra completa de ${thiefTab}`,
        ).toBe(false);
        expect(
          mod.settingsSearchWholeWordMatches!(index, hers, word),
          `${lang} «${word}» es palabra completa de ${hers}`,
        ).toBe(true);
      }
    });
  }

  it("caso R-10 · B-2 · centinela pt: «rede» aterriza en networkLog, no en keyStore por «redefina»", async () => {
    const mod = await loadModule();
    const index = mod.buildSettingsSearchIndex(locales["pt"]);
    expect(mod.settingsSearchMatches(index, "security", "rede")).toBe(true);
    expect(mod.settingsSearchLanding(locales["pt"], "security", "rede")).toBe(
      "networkLog",
    );
  });

  it("caso R-11 · B-2 · centinela es: «hora» aterriza en networkLog, no en la tarjeta de borrado de la bóveda por «ahora»", async () => {
    const mod = await loadModule();
    const index = mod.buildSettingsSearchIndex(locales["es"]);
    expect(mod.settingsSearchMatches(index, "security", "hora")).toBe(true);
    expect(mod.settingsSearchLanding(locales["es"], "security", "hora")).toBe(
      "networkLog",
    );
  });

  it("caso R-12 · B-2 · centinela en, re-firmado por la ronda de huérfanas: «doc» aterriza en knowledgeBaseScreen por la pasada de subcadena, porque su dueño de palabra completa salió con su sección", async () => {
    const mod = await loadModule();
    const index = mod.buildSettingsSearchIndex(locales["en"]);
    expect(mod.settingsSearchMatches(index, "knowledge", "doc")).toBe(true);
    // Al nacer esta batería, «doc» era palabra
    // completa de personalDocumentsManager y la
    // pasada 1 lo aterrizaba allí. La ronda de
    // huérfanas retiró esa sección entera (letra del
    // gestor de documentos del móvil): «doc» ya no
    // es palabra completa de ningún dueño de la
    // pestaña y la pasada 2, la de siempre, lo deja
    // en knowledgeBaseScreen por «documents», que es
    // letra pintada de esa tarjeta.
    expect(
      mod.settingsSearchLanding(locales["en"], "knowledge", "doc"),
    ).toBe("knowledgeBaseScreen");
  });

  it("caso R-13 · B-2: la derivación de shownTab prefiere la palabra completa y conserva el respaldo; la lista visible no se filtra por ella", () => {
    const i = appSource.indexOf("const shownTab");
    expect(i, "la derivación de shownTab existe").toBeGreaterThanOrEqual(0);
    const shownWindow = appSource.slice(i, i + 600);
    expect(shownWindow).toContain("settingsSearchWholeWordMatches");
    expect(shownWindow).toContain("visible[0]");
    const v = appSource.indexOf("const visible = SETTINGS_TABS.filter(");
    expect(v, "la derivación de visible existe").toBeGreaterThanOrEqual(0);
    const visibleWindow = appSource.slice(v, i);
    expect(visibleWindow).not.toContain("settingsSearchWholeWordMatches");
    expect(visibleWindow).toContain("settingsSearchMatches");
  });

  const benign: [string, string, [string, string, string][], [string, string][]][] = [
    ["V-1", "es", BEN_ES, BEN_VAULT_ES],
    ["V-2", "en", BEN_EN, BEN_VAULT_EN],
    ["V-3", "pt", BEN_PT, BEN_VAULT_PT],
  ];
  for (const [id, lang, table, vaultTable] of benign) {
    it(`caso ${id} · B-2: las benignas de ${lang} no se mueven de tarjeta`, async () => {
      const mod = await loadModule();
      for (const [query, tab, card] of table) {
        const anchor = mod.settingsSearchLanding(locales[lang], tab, query);
        expect(anchor, `${lang} «${query}» en ${tab} aterriza`).not.toBeNull();
        expect(
          ANCHOR_CARD[anchor!],
          `${lang} «${query}» en ${tab} → ${anchor}`,
        ).toBe(card);
      }
      for (const [query, tab] of vaultTable) {
        expect(
          mod.settingsSearchLanding(locales[lang], tab, query),
          `${lang} «${query}» en ${tab} aterriza en pc:vault`,
        ).toBe("pc:vault");
      }
    });
  }

  const partialLangs: [string, string][] = [
    ["V-4", "es"],
    ["V-5", "en"],
    ["V-6", "pt"],
  ];
  for (const [id, lang] of partialLangs) {
    it(`caso ${id} · B-2: la escritura parcial de ${lang} conserva su aterrizaje (la pasada 2 manda)`, async () => {
      const mod = await loadModule();
      const index = mod.buildSettingsSearchIndex(locales[lang]);
      for (const [query, tab, anchor] of PARTIALS[lang]) {
        expect(
          mod.settingsSearchMatches(index, tab, query),
          `${lang} «${query}» sigue encontrando ${tab}`,
        ).toBe(true);
        expect(
          mod.settingsSearchLanding(locales[lang], tab, query),
          `${lang} «${query}» en ${tab}`,
        ).toBe(anchor);
      }
    });
  }

  it("caso V-7 · B-2: el casado de pestaña no se mueve: la lista lateral sigue enseñando la suya y la ladrona", async () => {
    const mod = await loadModule();
    const tables: [string, [string, string, string][]][] = [
      ["es", THEFT_ES],
      ["en", THEFT_EN],
      ["pt", THEFT_PT],
    ];
    for (const [lang, table] of tables) {
      const index = mod.buildSettingsSearchIndex(locales[lang]);
      for (const [word, hers, thiefTab] of table) {
        expect(
          mod.settingsSearchMatches(index, thiefTab, word),
          `${lang} «${word}» sigue casando ${thiefTab} en la lista`,
        ).toBe(true);
        expect(
          mod.settingsSearchMatches(index, hers, word),
          `${lang} «${word}» sigue casando ${hers} en la lista`,
        ).toBe(true);
      }
    }
  });
});
