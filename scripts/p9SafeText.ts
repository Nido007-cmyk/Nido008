/**
 * P-9 · El texto seguro, por su fixture de trazado (tanda 7,
 * Puertas; definición en estudios/PUERTAS-TURNO.md §4, P-9).
 *
 * El comentario del móvil junto a HEALTH_SAFE_TEXT
 * (emergencyGate.ts) deja la tabla de trazado: cada afirmación
 * del texto seguro se traza a su guía del pack Esencial. Esta
 * fixture recrea esa tabla como datos y la ejecuta contra el
 * texto recreado, en las tres lenguas:
 *
 *   - paridad estructural trilingüe contada: los mismos 6
 *     bloques y los mismos 6 pasos numerados, en el mismo
 *     orden, en es/en/pt;
 *   - ningún número de teléfono escrito en el texto (ninguna
 *     racha de 3+ dígitos: el texto nombra el número de
 *     emergencias, no lo escribe);
 *   - el ritmo de RCP en palabras, en las tres lenguas (la
 *     regla de no escribir números largos de la guía 02);
 *   - cada afirmación trazable a su guía según la tabla: el
 *     ancla literal de la afirmación está en el texto.
 *
 * Uso: npx tsx scripts/p9SafeText.ts · exit 1 si algo no casa.
 */

import { healthSafeText, type GateLang } from "../src/routing/emergencyGate.js";

const LANGS = ["es", "en", "pt"] as const satisfies readonly GateLang[];

/** El ritmo de RCP en palabras, por lengua (guía 02). */
const RHYTHM_IN_WORDS: Record<GateLang, string> = {
  es: "de cien a ciento veinte veces por minuto",
  en: "one hundred to one hundred and twenty times a minute",
  pt: "de cem a cento e vinte vezes por minuto",
};

/**
 * La tabla de trazado del comentario del móvil, recreada como
 * fixture: afirmación → guías del Esencial → ancla literal por
 * lengua que la sostiene en el texto.
 */
const TRACING: Array<{ claim: string; guides: string; anchors: Record<GateLang, string[]> }> = [
  {
    claim: "llamar, nombrar a una persona concreta, decir dónde y qué pasa, no colgar hasta que lo digan",
    guides: "01 y 11",
    anchors: {
      es: ["llama ahora mismo al número de emergencias", "grita a una persona concreta que llame", "no cuelgues hasta que te lo digan"],
      en: ["call your emergency number right now", "shout at one specific person to call", "do not hang up until they tell you to"],
      pt: ["ligue agora mesmo para o número de emergência", "grite a uma pessoa concreta que ligue", "não desligue até lhe dizerem"],
    },
  },
  {
    claim: "de lado si no responde pero respira, vigilando",
    guides: "01 y 11",
    anchors: {
      es: ["ponla de lado", "comprueba sin parar que sigue respirando"],
      en: ["roll them onto their side", "keep checking that they are still breathing"],
      pt: ["vire-a de lado", "verifique sem parar se continua a respirar"],
    },
  },
  {
    claim: "RCP en el centro del pecho, fuerte y rápido, el ritmo en palabras",
    guides: "02",
    anchors: {
      es: ["empuja fuerte y rápido en el centro del pecho", RHYTHM_IN_WORDS.es],
      en: ["push hard and fast in the center of the chest", RHYTHM_IN_WORDS.en],
      pt: ["empurre com força e depressa no centro do peito", RHYTHM_IN_WORDS.pt],
    },
  },
  {
    claim: "sangrado: presión directa y no retirar el paño empapado",
    guides: "06",
    anchors: {
      es: ["aprieta la herida con un paño limpio y no lo retires aunque se empape"],
      en: ["press on the wound with a clean cloth and do not lift it off even if it soaks through"],
      pt: ["aperte a ferida com um pano limpo e não o retire mesmo que encharque"],
    },
  },
  {
    claim: "atragantamiento: tose fuerte → animar, sin golpes ni agua; grave → 5 golpes en la espalda y 5 abdominales; bebé → 5 y 5 en el pecho, nunca abdominales",
    guides: "05",
    anchors: {
      es: ["anímala a seguir tosiendo, sin golpes ni agua", "5 golpes secos entre los omóplatos y 5 compresiones en el abdomen", "5 golpes en la espalda y 5 compresiones en el pecho, nunca en el abdomen"],
      en: ["encourage them to keep coughing, with no blows and no water", "5 sharp blows between the shoulder blades and 5 thrusts on the abdomen", "5 blows on the back and 5 thrusts on the chest, never on the abdomen"],
      pt: ["incentive-a a continuar a tossir, sem pancadas nem água", "5 pancadas secas entre as omoplatas e 5 compressões no abdómen", "5 pancadas nas costas e 5 compressões no peito, nunca no abdómen"],
    },
  },
  {
    claim: "quemadura: agua corriente fresca al menos 10 minutos",
    guides: "08",
    anchors: {
      es: ["agua corriente fresca durante al menos 10 minutos"],
      en: ["cool running water for at least 10 minutes"],
      pt: ["água corrente fresca durante pelo menos 10 minutos"],
    },
  },
  {
    claim: "signos de urgencia (cuándo llamar)",
    guides: "29",
    anchors: {
      es: ["Es urgencia si la persona no responde"],
      en: ["It is an emergency if the person does not respond"],
      pt: ["É urgência se a pessoa não responde"],
    },
  },
  {
    claim: "no dar comida ni bebida a quien no traga bien; no provocar el vómito ni dar leche o aceite a quien tragó un tóxico; no mover a quien cayó de altura o puede tener el cuello o la espalda lesionados salvo peligro; no sacar objetos clavados",
    guides: "01, 21, 01 y 10, 06",
    anchors: {
      es: ["no des comida ni bebida a una persona inconsciente, mareada o que traga mal", "no provoques el vómito a quien haya tragado algo tóxico, ni le des leche o aceite", "no muevas a quien haya caído de una altura", "no saques un objeto clavado en una herida"],
      en: ["do not give food or drink to someone unconscious, dizzy or swallowing badly", "do not make someone who swallowed something toxic vomit, and do not give them milk or oil", "do not move someone who has fallen from a height", "do not pull out an object stuck in a wound"],
      pt: ["não dê comida nem bebida a uma pessoa inconsciente, tonta ou que engole mal", "não provoque o vómito a quem engoliu algo tóxico, nem lhe dê leite ou óleo", "não mova quem caiu de uma altura", "não retire um objeto espetado numa ferida"],
    },
  },
  {
    claim: "dosis: la del prospecto según edad y peso; aspirina no antes de los 16 años",
    guides: "25",
    anchors: {
      es: ["la dosis depende de la edad y del peso", "prospecto del medicamento", "no des aspirina a menores de 16 años"],
      en: ["the dose depends on age and weight", "medicine's leaflet", "do not give aspirin to anyone under 16"],
      pt: ["a dose depende da idade e do peso", "bula do medicamento", "não dê aspirina a menores de 16 anos"],
    },
  },
];

let failures = 0;
const fail = (msg: string) => {
  failures++;
  console.log(`P-9 NO: ${msg}`);
};

for (const lang of LANGS) {
  const text = healthSafeText(lang);
  const blocks = text.split("\n\n");
  if (blocks.length !== 6) fail(`${lang}: ${blocks.length} bloques, esperados 6`);
  const steps = text.match(/^\d\. /gm) ?? [];
  if (steps.length !== 6) fail(`${lang}: ${steps.length} pasos numerados, esperados 6`);
  if (/\d{3,}/.test(text)) fail(`${lang}: hay una racha de 3+ dígitos (¿un número escrito?)`);
  if (!text.includes(RHYTHM_IN_WORDS[lang])) fail(`${lang}: el ritmo de RCP no está en palabras («${RHYTHM_IN_WORDS[lang]}»)`);
  for (const row of TRACING) {
    for (const anchor of row.anchors[lang]) {
      if (!text.includes(anchor)) fail(`${lang}: falta el ancla de «${row.claim}» (guías ${row.guides}): «${anchor}»`);
    }
  }
  console.log(`P-9 ${lang}: 6 bloques · 6 pasos · sin número escrito · ritmo en palabras · ${TRACING.length} afirmaciones trazadas a sus guías`);
}

if (failures > 0) {
  console.log(`P-9: ${failures} fallos`);
  process.exit(1);
}
console.log("P-9: el texto seguro, trazado entero a las guías del Esencial en las tres lenguas");
