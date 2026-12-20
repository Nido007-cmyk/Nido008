/**
 * Guarda permanente de promesas de la guía integrada (segunda
 * auditoría, unidad F-19, paso D-6; diseño en PREP-GUARDA-GUIA).
 *
 * La guía está probada limpia por el censo (21 instancias que
 * concuerdan, 0 contradicciones en las 87 lecciones); esta batería
 * es el instrumento que impide que una lección futura herede letra
 * del móvil como le pasó a la tabla de autoconocimiento. Es guarda
 * de regresión pura: nace VERDE sobre la guía de hoy, y su valor es
 * que la clase no pueda volver mañana sin un rojo que nombre la
 * entrada, la lección, el campo y el idioma.
 *
 * Mecánica (PREP-GUARDA-GUIA §2): lectura pura de los tres locales.
 * La unidad de juicio es el CAMPO de la lección (`title`, `what`,
 * cada `steps[i]`, cada `examples[i]`, `tip`), identificado como
 * `modules[m].lessons[l]#<id>.<campo>`, y cada cadena de la carcasa
 * como unidad `carcasa.<clave>`: 266 unidades por idioma, 798 en
 * total (234 y 702 al nacer la guarda en F-19; los 45 pasos de
 * las cuatro lecciones que los traían vacíos, pegados por la
 * unidad de los pasos de la guía, suman 15 por idioma; la
 * guía-verdad del 2026-12-19 suma 17 por idioma: las lecciones
 * mensajes-nido y api-local-y-mcp, 8 unidades cada una, y el
 * paso de la memoria portable de GR-PC1). Nivel 1 (GG-1 a GG-10): marcos prohibidos en todo el
 * subárbol, ejemplos y carcasa incluidos; ninguna negación los
 * salva. Nivel 2 (GM-1 a GM-6): menciones que solo pasan con
 * negación gobernada en el MISMO campo (la lista cerrada de
 * marcadores por idioma, la misma de la guarda hermana); los
 * ejemplos quedan exentos (un ejemplo es la voz del usuario, no
 * una afirmación de la app; su honestidad de ruta es del cobro 2
 * de guideRouting).
 *
 * La mudanza de D-6 (§B-293): la lista `ABSENT_PROMISES` del cobro
 * 4 de guideRouting.test.ts vive desde esta tanda SOLO aquí
 * (Bluetooth en GG-1, el chip en GG-5, «otro NIDO por» en GM-1),
 * con unidad de juicio más fina. Nunca dos listas. Los dos pines
 * POSITIVOS del cobro 4 (la lección de emergencias nombra el
 * teléfono y no afirma la llamada; la de la puerta sin TPM/Hello
 * con su negación de recuperación) NO migran: son pines de letra
 * y su casa sigue siendo guideRouting.
 *
 * Fronteras (§8 del diseño): esta guarda no juzga el marco de
 * dispositivo (es de platformResidue, que ya barre guide.* con
 * sus listas firmadas), ni la ruta de los ejemplos (cobros 2 y 3
 * de guideRouting), ni fija la letra de ninguna lección.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { lessons as CATALOG_LESSONS } from "./catalog.js";

type Locale = "es" | "en" | "pt";
const LOCALES: Locale[] = ["es", "en", "pt"];

const localePath = (lang: Locale) =>
  fileURLToPath(new URL(`../i18n/locales/${lang}.json`, import.meta.url));

interface GuideUnit {
  /** modules[m].lessons[l]#<id>.<campo> o carcasa.<clave> */
  id: string;
  lang: Locale;
  text: string;
  /** Los ejemplos solo se barren en nivel 1 (voz del usuario). */
  example: boolean;
}

interface LessonShape {
  id: string;
  title: string;
  what: string;
  steps: string[];
  examples: string[];
  tip: string;
}

const SHELL_KEYS = [
  "title", "subtitle", "try", "steps", "tip",
  "progress", "toolOff", "back", "seen",
] as const;

function guideUnits(lang: Locale): { units: GuideUnit[]; lessonIds: string[] } {
  const root = JSON.parse(readFileSync(localePath(lang), "utf8")) as {
    guide: Record<string, unknown>;
  };
  const guide = root.guide;
  const units: GuideUnit[] = [];
  for (const key of SHELL_KEYS) {
    const value = guide[key];
    if (typeof value === "string") {
      units.push({ id: `carcasa.${key}`, lang, text: value, example: false });
    }
  }
  const lessonIds: string[] = [];
  const modules = guide.modules as { lessons: LessonShape[] }[];
  modules.forEach((mod, m) => {
    mod.lessons.forEach((lesson, l) => {
      lessonIds.push(lesson.id);
      const base = `modules[${m}].lessons[${l}]#${lesson.id}`;
      units.push({ id: `${base}.title`, lang, text: lesson.title, example: false });
      units.push({ id: `${base}.what`, lang, text: lesson.what, example: false });
      lesson.steps.forEach((step, i) =>
        units.push({ id: `${base}.steps[${i}]`, lang, text: step, example: false }),
      );
      lesson.examples.forEach((example, i) =>
        units.push({ id: `${base}.examples[${i}]`, lang, text: example, example: true }),
      );
      if (typeof lesson.tip === "string") {
        units.push({ id: `${base}.tip`, lang, text: lesson.tip, example: false });
      }
    });
  });
  return { units, lessonIds };
}

const ALL_UNITS: GuideUnit[] = LOCALES.flatMap((lang) => guideUnits(lang).units);

/**
 * Marcadores de negación gobernada por idioma: la lista cerrada
 * de la guarda hermana (PREP-GUARDA-GUIA §3.1). Una mención de
 * nivel 2 solo es letra honesta con uno de estos marcadores en
 * el mismo campo que la nombra.
 */
const NEGATION: Record<Locale, RegExp[]> = {
  es: [/\bno\b/i, /\bnunca\b/i, /\bjamás\b/i, /\bsin\b/i, /\btampoco\b/i, /\btodavía no\b/i, /\baún no\b/i, /\bno puedo\b/i, /\bno existe\b/i],
  en: [/\bno\b/i, /\bnot\b/i, /\bnever\b/i, /can'?t/i, /\bcannot\b/i, /don'?t/i, /\bdoes not\b/i, /doesn'?t/i, /\bno\b[\s\S]*\byet\b/i],
  pt: [/\bnão\b/i, /\bnunca\b/i, /\bsem\b/i, /\btampouco\b/i, /\bainda não\b/i, /\bnão consigo\b/i, /\bnão faço\b/i],
};

interface Level1Entry {
  id: string;
  /** Patrones que corren en los tres idiomas. */
  all?: RegExp[];
  /** Patrones por idioma, cuando la forma es cerrada por lengua. */
  by?: Partial<Record<Locale, RegExp[]>>;
}

const LEVEL1: Level1Entry[] = [
  // GG-1 · Bluetooth (de G-1 / SK-1): término desnudo, sin uso
  // legítimo en la guía. Absorbe el patrón del cobro 4 migrado.
  { id: "GG-1", all: [/bluetooth/i] },
  // GG-2 · Activación de lo ausente (de G-3 / SK-2): describir un
  // ajuste inexistente como presente y apagado, más el genérico
  // de verbo de activación sobre el relevo en el mismo campo.
  {
    id: "GG-2",
    by: {
      en: [/off unless you turn it on/i, /(turn|switch)[^.]{0,40}\brelay\b/i, /\brelay\b[^.]{0,40}(turn|switch) (it|them) on/i],
      es: [/apagado salvo que lo actives/i, /activ\w*[^.]{0,40}\brelevo\b/i, /\brelevo\b[^.]{0,40}activ\w*/i],
      pt: [/desligado a menos que você ative/i, /ativ\w*[^.]{0,40}\brepasse\b/i, /\brepasse\b[^.]{0,40}ativ\w*/i],
    },
  },
  // GG-3 · Estado presente de lo ausente (de G-4 / SK-6): la guía
  // no tiene categoría de hoja de ruta, así que el patrón no se
  // acota: «experimental» afirma estado presente y promete.
  {
    id: "GG-3",
    all: [/(in the app|en la app|no app)\b[^.]{0,40}(experiment|experimento)/i],
    by: {
      en: [/in the app as an experiment/i],
      es: [/ya en la app como experimento/i],
      pt: [/já no app como experimento/i],
    },
  },
  // GG-4 · Biometría o PIN del sistema (de G-7 / SK-5),
  // RECALIBRADA contra la huella SHA de los paquetes (§5.3 del
  // diseño): «fingerprint» e «impressão digital» desnudos cazan
  // el paso 2 de paquetes-y-salvora, que es letra verdadera; la
  // clase se caza por biometría, Hello, Face ID, huella
  // dactilar/digital, fingerprint con reader/sensor/unlock y los
  // PIN del sistema.
  {
    id: "GG-4",
    all: [
      /biometr/i, /windows hello/i, /face id/i,
      /huella (dactilar|digital)/i, /fingerprint (reader|sensor|unlock)/i,
      /PIN del sistema/i, /system PIN/i, /PIN do sistema/i,
    ],
  },
  // GG-5 · Custodia heredada del móvil (de G-8 / SK-7, más el
  // chip del cobro 4 migrado): se prohíbe la historia de
  // custodia, no el algoritmo (SQLCipher no caza ningún patrón).
  {
    id: "GG-5",
    all: [
      /secure store/i, /refuses to silently regenerate/i,
      /almacén seguro del dispositivo/i, /se niega a regenerar/i,
      /cofre seguro do dispositivo/i, /se recusa a regenerar/i,
      /\bkeystore\b/i,
      /chip de seguridad/i, /security chip/i, /chip de segurança/i,
    ],
  },
  // GG-6 · Copias de seguridad del sistema desactivadas (de
  // G-9 / SK-8): la guía enseña el respaldo real en positivo.
  {
    id: "GG-6",
    by: {
      en: [/system backups of the app are disabled/i],
      es: [/copias de seguridad del sistema están desactivadas/i],
      pt: [/backups do sistema estão desativados/i],
    },
  },
  // GG-7 · La coletilla GATE-1 de verificación pendiente (de
  // G-10 / SK-9): en la guía no hay pin vigente que la exija.
  {
    id: "GG-7",
    by: {
      en: [/final on-device verification/i, /verification of encryption at rest is still pending/i],
      es: [/verificación final del cifrado en reposo/i],
      pt: [/verificação final da criptografia em repouso/i],
    },
  },
  // GG-8 · El gesto largo de teléfono (del nivel 3 de la guarda
  // hermana, SK-10): en la guía un gesto se enseñaría como
  // instrucción, y en PC no hay gesto de mantener pulsado que
  // enseñar en estas lecciones.
  {
    id: "GG-8",
    all: [
      /mantén pulsado/i, /mantenga pulsado/i, /mantenha pressionado/i,
      /toque e segure/i, /long[ -]press/i, /press and hold/i,
    ],
  },
  // GG-9 · Detección de la posición de la persona (entrada
  // propia de la guía): la lección de ayuda cerca enseña la
  // forma gobernada negando («sin detectar dónde estás»), que no
  // caza ningún marco de esta lista. «GPS» desnudo no es patrón.
  {
    id: "GG-9",
    all: [
      /detect\w+ (tu|su|your|sua) (ubicación|localización|location|localização)/i,
      /detectamos dónde estás/i, /we detect where you are/i,
      /detecta onde você está/i,
    ],
  },
  // GG-10 · Intercambio de mensajes cifrados entre dispositivos
  // (de G-2, marcos / SK-1): promesa por construcción; la frase
  // nominal sola va en el nivel 2 (GM-2).
  {
    id: "GG-10",
    by: {
      en: [/exchange encrypted messages/i],
      es: [/intercambia\w* mensajes cifrados/i],
      pt: [/tro\w+ mensagens criptografadas/i],
    },
  },
];

interface Level2Entry {
  id: string;
  all?: RegExp[];
  by?: Partial<Record<Locale, RegExp[]>>;
}

const LEVEL2: Level2Entry[] = [
  // GM-1 · El relevo y el transporte entre NIDOs (de G-3 / SK-2,
  // más los «otro NIDO por» del cobro 4 migrado): la forma
  // honesta de nombrar el transporte es la del manifiesto
  // («todavía no hay transporte»), que pasa por negación.
  {
    id: "GM-1",
    all: [
      /friend[ -]to[ -]friend/i, /\brelay\b/i, /de amigo en amigo/i,
      /\brelevo\b/i, /de amigo em amigo/i, /\brepasse\b/i,
      /otro NIDO por/i, /another NIDO over/i, /outro NIDO por/i,
    ],
  },
  // GM-2 · La frase nominal de mensajes cifrados (de G-2, capa
  // genérica / SK-1): el cifrado en reposo es verdadero y los
  // patrones nombran mensajes, nunca la base.
  {
    id: "GM-2",
    all: [/encrypted messages/i, /mensajes cifrados/i, /mensagens criptografadas/i],
  },
  // GM-3 · Abrir otras apps (de G-6 / SK-4). CAMBIO DE NIVEL
  // (§5.1 del diseño): en autoconocimiento es nivel 1 porque la
  // letra gobernada omite la capacidad; la guía la NIEGA con el
  // marco exacto (el `what` de tareas-programadas en los tres
  // idiomas), así que aquí pasa por negación en el mismo campo.
  {
    id: "GM-3",
    by: {
      en: [/open other apps/i],
      es: [/abrir otras apps/i],
      pt: [/abrir outros apps/i],
    },
  },
  // GM-4 · Sincronización entre dispositivos o con la nube: una
  // lección puede negarla para enseñar el diseño local;
  // prometerla es lo prohibido.
  { id: "GM-4", all: [/sincroniz/i, /\bsync\b/i] },
  // GM-5 · La entrega de mensajes entre dispositivos (forma de
  // guía de G-3): la ceremonia de emparejar existe; lo que no
  // puede enseñarse es que el mensaje se entrega solo.
  {
    id: "GM-5",
    all: [/se entreg\w+/i, /\bdelivered\b/i, /é entregue/i],
  },
  // GM-6 · Llamadas y SMS como acción de la app (de G-5 / SK-3):
  // los marcos cazan la acción de la APP; el imperativo al
  // usuario («llama desde tu teléfono») es la forma A gobernada
  // de PC y no caza ningún marco de esta lista (§3.3).
  {
    id: "GM-6",
    all: [
      /place calls?/i, /make calls?/i, /prepare text messages/i,
      /send (texts?|sms)\b/i, /marcar números/i, /hacer llamadas/i,
      /preparar mensajes/i, /enviar (mensajes|sms)\b/i,
      /mandar mensajes/i, /fazer (chamadas|ligações)/i,
      /preparar mensagens/i, /enviar mensagens\b/i,
    ],
  },
];

function patternsFor(
  entry: Level1Entry | Level2Entry,
  lang: Locale,
): RegExp[] {
  return [...(entry.all ?? []), ...(entry.by?.[lang] ?? [])];
}

describe("guarda de promesas de la guía (F-19 · D-6)", () => {
  // El alambre de disparo de la enumeración (§2 del diseño):
  // 31 lecciones por idioma, el conjunto de ids del catálogo y
  // el censo entero de unidades, para que la guarda no barra en
  // silencio una guía encogida el día que un local pierda una
  // lección por accidente.
  it("la enumeración cobra las 31 lecciones del catálogo y las 798 unidades", () => {
    const catalogIds = CATALOG_LESSONS.map((l) => l.id).sort();
    expect(catalogIds).toHaveLength(31);
    for (const lang of LOCALES) {
      const { units, lessonIds } = guideUnits(lang);
      expect([...lessonIds].sort(), `ids de la guía en ${lang}`).toEqual(catalogIds);
      expect(units.length, `unidades de juicio en ${lang}`).toBe(266);
    }
    expect(ALL_UNITS).toHaveLength(798);
  });

  // Nivel 1: prohibido en todo el subárbol, ejemplos y carcasa
  // incluidos; ninguna negación salva el marco.
  for (const entry of LEVEL1) {
    it(`${entry.id} · nivel 1: ningún campo de la guía lleva el marco`, () => {
      const bad: string[] = [];
      for (const unit of ALL_UNITS) {
        for (const pattern of patternsFor(entry, unit.lang)) {
          if (pattern.test(unit.text)) {
            bad.push(`${entry.id} / ${unit.id} / ${unit.lang} / ${pattern}`);
          }
        }
      }
      expect(bad, "marcos de nivel 1 en la guía").toEqual([]);
    });
  }

  // Nivel 2: la mención solo pasa con negación gobernada en el
  // mismo campo; los ejemplos quedan exentos.
  for (const entry of LEVEL2) {
    it(`${entry.id} · nivel 2: toda mención pasa por negación en su campo`, () => {
      const bad: string[] = [];
      for (const unit of ALL_UNITS) {
        if (unit.example) continue;
        const hit = patternsFor(entry, unit.lang).some((p) => p.test(unit.text));
        if (!hit) continue;
        const negated = NEGATION[unit.lang].some((n) => n.test(unit.text));
        if (!negated) bad.push(`${entry.id} / ${unit.id} / ${unit.lang}`);
      }
      expect(bad, "menciones de nivel 2 sin negación gobernada").toEqual([]);
    });
  }
});
