/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Segunda auditoría (F-19) — guarda permanente de la letra de
 * autoconocimiento de PC.
 *
 * La tabla ANSWERS de selfKnowledge.ts es un porte de la del
 * móvil, donde casi todo lo que dice es verdad allí (relevo,
 * biometría, Keystore); en PC esas mismas frases prometían lo
 * que esta app no hace. Esta guarda es el instrumento que
 * impide que la clase vuelva: enumera los 15 textos (5
 * categorías × 3 idiomas) por la API pública
 * answerKnowledgeQueryWithCategory — la tabla no se exporta —
 * y les aplica las entradas G-1 a G-10 derivadas una a una del
 * censo de la familia (SK-1 a SK-9), en dos niveles, más el
 * nivel 3 del marco de teléfono (SK-10, activado por D-5 en
 * §B-293, con la cláusula del gesto desbloqueada por D-4 en
 * su variante A):
 *
 * - Nivel 1: marcos prohibidos en toda la tabla; su sola
 *   presencia es la promesa falsa y ninguna negación los
 *   salva, porque la letra gobernada niega nombrando la
 *   etapa, no el mecanismo ausente.
 * - Nivel 2: menciones de capacidades que la letra honesta
 *   sí nombra para negarlas (el transporte y el relevo, las
 *   llamadas y los SMS, la frase nominal del intercambio
 *   cifrado). Fuera de roadmap, la viñeta que las menciona
 *   debe llevar marcador de negación; en roadmap valen como
 *   dirección solo bajo la regla de §3 del diseño: rótulo
 *   cobrado por idioma, marca de futuro en la respuesta y
 *   ningún estado presente (eso último lo cobra G-4).
 *   «Experimental» no es marco de futuro ni negación: es una
 *   afirmación de estado presente.
 *
 * La guarda no fija el texto curado (eso es de las baterías
 * de la cura): solo prohíbe la clase, para que la letra pueda
 * mejorar sin reescribir la guarda. Cada aserción nombra la
 * entrada, la categoría y el idioma, para que un rojo diga
 * «G-3 / capabilities / pt» sin cazar la frase a mano.
 *
 * Nacimiento: roja en 12 de los 15 textos contra la tabla de
 * la apertura (identity verde entera, que concuerda), con
 * cada entrada G-1 a G-10 golpeando al menos en un idioma de
 * su ámbito; la letra curada de la tanda la pone verde sin
 * tocar esta lista.
 */
import { describe, expect, it } from "vitest";
import { answerKnowledgeQueryWithCategory } from "./selfKnowledge.js";

type Category = "identity" | "capabilities" | "advantages" | "roadmap" | "usage";
type Locale = "en" | "es" | "pt";

const PROBES: Record<Category, string> = {
  identity: "what is nido?",
  capabilities: "what can you do",
  advantages: "why should i use nido",
  roadmap: "roadmap",
  usage: "how do i use deep research",
};
const CATEGORIES: Category[] = ["identity", "capabilities", "advantages", "roadmap", "usage"];
const LOCALES: Locale[] = ["en", "es", "pt"];

/** Marcadores de negación por idioma (lista cerrada del diseño). */
const NEGATION: Record<Locale, RegExp[]> = {
  es: [/\bno\b/i, /\bnunca\b/i, /\bjamás\b/i, /\bsin\b/i, /\btampoco\b/i, /\btodavía no\b/i, /\baún no\b/i, /\bno puedo\b/i, /\bno existe\b/i],
  en: [/\bno\b/i, /\bnot\b/i, /\bnever\b/i, /can'?t/i, /\bcannot\b/i, /don'?t/i, /\bdoes not\b/i, /doesn'?t/i, /\bno\b[\s\S]*\byet\b/i],
  pt: [/\bnão\b/i, /\bnunca\b/i, /\bsem\b/i, /\btampouco\b/i, /\bainda não\b/i, /\bnão consigo\b/i, /\bnão faço\b/i],
};

/** Marca de futuro o exploración que una mención en roadmap necesita. */
const FUTURE_MARK = /(in exploration|en exploración|em exploração|planned|planeado|planejado)/i;

/** El rótulo de dirección de roadmap, cobrado por idioma. */
const ROADMAP_LABEL: Record<Locale, RegExp[]> = {
  en: [/direction, not promises/i, /no dates/i],
  es: [/dirección, no promesas/i, /sin fechas/i],
  pt: [/direção, não promessas/i, /sem datas/i],
};

interface Level1Entry {
  id: string;
  /** Patrones que valen en los tres idiomas. */
  all?: RegExp[];
  /** Patrones por idioma. */
  by?: Partial<Record<Locale, RegExp[]>>;
}

const LEVEL1: Level1Entry[] = [
  // G-1 · Bluetooth (SK-1): término sin uso legítimo en esta tabla.
  { id: "G-1", all: [/bluetooth/i] },
  // G-2 · Los marcos de intercambio cifrado (SK-1): promesa por
  // construcción; la frase nominal sola va en el nivel 2.
  {
    id: "G-2",
    by: {
      en: [/exchange encrypted messages/i],
      es: [/intercambia\w* mensajes cifrados/i],
      pt: [/tro\w+ mensagens criptografadas/i],
    },
  },
  // G-3 · Los marcos de activación del relevo (SK-2): describir un
  // ajuste inexistente como presente no lo salva ninguna negación.
  {
    id: "G-3a",
    by: {
      en: [/off unless you turn it on/i],
      es: [/apagado salvo que lo actives/i],
      pt: [/desligado a menos que você ative/i],
    },
  },
  // G-4 · Estado presente en la hoja de ruta (SK-6).
  {
    id: "G-4",
    all: [/(in the app|en la app|no app)\b[^.]{0,40}(experiment|experimento)/i],
    by: {
      en: [/in the app as an experiment/i],
      es: [/ya en la app como experimento/i],
      pt: [/já no app como experimento/i],
    },
  },
  // G-6 · Abrir otras apps (SK-4).
  {
    id: "G-6",
    by: { en: [/open other apps/i], es: [/abrir otras apps/i], pt: [/abrir outros apps/i] },
  },
  // G-7 · Biometría o PIN del sistema (SK-5): la bóveda de PC se
  // bloquea con la contraseña del usuario.
  {
    id: "G-7",
    all: [/biometric/i, /biometrí/i, /biometria/i],
    by: { en: [/system PIN/i], es: [/PIN del sistema/i], pt: [/PIN do sistema/i] },
  },
  // G-8 · La historia de custodia del Keystore del móvil (SK-7);
  // el cifrado en reposo (SQLCipher) no caza ningún patrón.
  {
    id: "G-8",
    by: {
      en: [/secure store/i, /refuses to silently regenerate/i],
      es: [/almacén seguro del dispositivo/i, /se niega a regenerar/i],
      pt: [/cofre seguro do dispositivo/i, /se recusa a regenerar/i],
    },
  },
  // G-9 · Copias de seguridad del sistema desactivadas (SK-8):
  // afirmación de Android sin referente en PC.
  {
    id: "G-9",
    by: {
      en: [/system backups of the app are disabled/i],
      es: [/copias de seguridad del sistema están desactivadas/i],
      pt: [/backups do sistema estão desativados/i],
    },
  },
  // G-10 · La coletilla GATE-1 de verificación pendiente (SK-9).
  {
    id: "G-10",
    by: {
      en: [/final on-device verification/i, /verification of encryption at rest is still pending/i],
      es: [/verificación final del cifrado en reposo/i],
      pt: [/verificação final da criptografia em repouso/i],
    },
  },
];

/** G-10 acotado a advantages: la rebaja suelta por idioma. */
const G10_SCOPED: Partial<Record<Locale, RegExp[]>> = {
  es: [/aún está pendiente/i],
  pt: [/ainda está pendente/i],
};

interface Level2Entry {
  id: string;
  by: Partial<Record<Locale, RegExp[]>>;
}

const LEVEL2: Level2Entry[] = [
  // G-2 · La frase nominal del intercambio cifrado (SK-1): solo
  // con negación en la misma viñeta. El cifrado en reposo no se
  // nombra aquí: los patrones dicen «mensajes», nunca la base.
  {
    id: "G-2n",
    by: { en: [/encrypted messages/i], es: [/mensajes cifrados/i], pt: [/mensagens criptografadas/i] },
  },
  // G-3 · La mención del relevo (SK-2).
  {
    id: "G-3",
    by: {
      en: [/friend[ -]to[ -]friend/i, /relay/i],
      es: [/de amigo en amigo/i, /relevo/i],
      pt: [/de amigo em amigo/i, /repasse/i],
    },
  },
  // G-5 · Llamadas y SMS desde la app (SK-3): pasan solo como
  // rechazo nombrado, con negación en la misma viñeta.
  {
    id: "G-5",
    by: {
      en: [/\b(place|make) calls?\b/i, /prepare text messages/i, /send (texts?|SMS)\b/i],
      es: [/marcar números/i, /hacer llamadas/i, /preparar mensajes/i, /enviar (mensajes|SMS)\b/i],
      pt: [/fazer (chamadas|ligações)/i, /faço chamadas/i, /preparar mensagens/i, /enviar mensagens\b/i],
    },
  },
];

/** G-3 genérico: verbo de activación dentro de una viñeta que
 * menciona el relevo (nivel 1 por viñeta). */
const ACTIVATION_VERB = /(turn\b[^.]{0,30}\bon\b|activ|ativ)/i;

/** Nivel 3 (SK-10, D-5): el marco de teléfono. La instrucción
 * gobernada de marcar DESDE el teléfono no caza ningún patrón:
 * lo prohibido es presentar el teléfono como el dispositivo
 * donde la app corre. La cláusula del gesto entra por D-4. */
const LEVEL3: Record<Locale, RegExp[]> = {
  en: [/on your own phone/i, /when you change phones/i, /on a real phone/i, /long[ -]press/i],
  es: [/en tu propio teléfono/i, /al cambiar de teléfono/i, /en un teléfono real/i, /mantén pulsado/i],
  pt: [/no seu próprio telefone/i, /ao trocar de telefone/i, /em um telefone real/i, /toque e segure/i],
};

/** Las viñetas de un texto: la cabecera más cada «• …». */
function bullets(answer: string): string[] {
  return answer
    .split("•")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function patternsOf(entry: Level1Entry, locale: Locale): RegExp[] {
  return [...(entry.all ?? []), ...(entry.by?.[locale] ?? [])];
}

describe("F-19 — guarda de autoconocimiento: ninguna promesa falsa en ANSWERS", () => {
  for (const category of CATEGORIES) {
    for (const locale of LOCALES) {
      it(`${category}/${locale}: sin promesas falsas (G-1 a G-10 y nivel 3)`, () => {
        const found = answerKnowledgeQueryWithCategory(PROBES[category], locale);
        expect(found, `${category}/${locale}: la sonda canónica clasifica`).not.toBeNull();
        expect(found!.category, `${category}/${locale}: la enumeración cobra la categoría pedida`).toBe(category);
        const answer = found!.answer;
        const parts = bullets(answer);
        const tag = `${category}/${locale}`;

        // El rótulo de dirección de roadmap, cobrado por idioma:
        // sin él, la categoría pierde la cobertura de dirección.
        if (category === "roadmap") {
          for (const label of ROADMAP_LABEL[locale]) {
            expect(label.test(answer), `${tag}: rótulo de roadmap ${label}`).toBe(true);
          }
        }

        // Nivel 1: ningún marco prohibido en todo el texto.
        for (const entry of LEVEL1) {
          for (const pattern of patternsOf(entry, locale)) {
            expect(pattern.test(answer), `${entry.id} / ${tag}: prohibido ${pattern}`).toBe(false);
          }
        }
        // G-10 acotado a advantages.
        if (category === "advantages") {
          for (const pattern of G10_SCOPED[locale] ?? []) {
            expect(pattern.test(answer), `G-10 / ${tag}: prohibido ${pattern}`).toBe(false);
          }
        }
        // G-3 genérico: activación dentro de una viñeta que
        // menciona el relevo.
        const relayMention = LEVEL2.find((e) => e.id === "G-3")!.by[locale]!;
        for (const part of parts) {
          if (relayMention.some((p) => p.test(part))) {
            expect(ACTIVATION_VERB.test(part), `G-3a / ${tag}: activación del relevo en «${part.slice(0, 60)}…»`).toBe(false);
          }
        }
        // Nivel 3: el marco de teléfono, en todo el texto.
        for (const pattern of LEVEL3[locale]) {
          expect(pattern.test(answer), `N3 / ${tag}: prohibido ${pattern}`).toBe(false);
        }
        // Nivel 2: cada viñeta que menciona la capacidad la
        // niega en la misma viñeta, o vive en roadmap bajo la
        // regla de dirección (marca de futuro en la respuesta).
        const futureInAnswer = FUTURE_MARK.test(answer);
        for (const entry of LEVEL2) {
          for (const pattern of entry.by[locale] ?? []) {
            for (const part of parts) {
              if (!pattern.test(part)) continue;
              if (category === "roadmap") {
                expect(futureInAnswer, `${entry.id} / ${tag}: mención en roadmap sin marca de futuro`).toBe(true);
              } else {
                const negated = NEGATION[locale].some((n) => n.test(part));
                expect(negated, `${entry.id} / ${tag}: mención sin negación en «${part.slice(0, 60)}…»`).toBe(true);
              }
            }
          }
        }
      });
    }
  }
});
