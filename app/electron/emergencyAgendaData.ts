/**
 * La foto de emergencia, el disco, la lista de enlaces externos permitidos
 * y la importación de agenda. Salieron de services.ts sin cambios;
 * services.ts los sigue reexportando.
 */
import { app } from "electron";
import { loadAllPackFacts } from "../../src/rag/packs.js";
import { crisisCard, emergencyCard, emergencyRegions, type FactLang } from "../../src/rag/packFacts.js";
import { lockedEmergencyTable, unknownCountryText, EMERGENCY_NUMBERS, emergencyFallbackEntries } from "../../src/agent/loop/safetyAnswers.js";
import { deviceRegion, getEmergencyRegion } from "../../src/models/settings.js";
import { prefs } from "./services.ts";

/**
 * H-3: la foto de la superficie de emergencias con la
 * bóveda bloqueada. Se compone sin sesión y sin tocar
 * ningún fichero sellado: la región gobernada es el
 * espejo de las prefs y, sin espejo, la del dispositivo
 * (la misma cadena de gobierno que la sección viva, con
 * el espejo en el lugar de la elección que no se puede
 * leer); las caras fijas salen de la tabla sellada del
 * núcleo; y la tarjeta del número sigue la bifurcación
 * de siempre: el pack que cubre la región manda, sin
 * pack manda la tabla de código, y sin ninguna de las
 * dos el suelo honesto que no inventa números. Los
 * packs son contenido público: se leen por su pin, sin
 * clave.
 */
export async function lockedEmergencyPhoto(lang: FactLang) {
  const region = prefs.emergencyRegion ?? deviceRegion();
  const { regions, facts } = await loadAllPackFacts();
  const table = lockedEmergencyTable(lang, region);
  const card = region ? emergencyCard(region, lang, regions, facts) : null;
  const crisis = region ? crisisCard(region, lang, regions, facts) : null;
  let numberText: string | null = null;
  if (!card) {
    if (table.number) {
      numberText = table.number;
    } else {
      const packNames = emergencyRegions(lang, regions, facts).map((r) => r.name);
      const names =
        packNames.length > 0
          ? packNames
          : EMERGENCY_NUMBERS.map((x) =>
              lang === "pt" ? x.label.pt.replace(/^(nos|no|na|em) /, "") : x.label[lang],
            );
      numberText = unknownCountryText(lang, false, names);
    }
  }
  return {
    region,
    selfHarm: table.selfHarm,
    coSymptoms: table.coSymptoms,
    coHazard: table.coHazard,
    numberText,
    card,
    crisis,
  };
}

export async function emergencyPhoto(lang: FactLang) {
  // getEmergencyRegion ya cae a la región del dispositivo
  // cuando no hay elección guardada; su null es honesto
  // (ni elección ni región legible en la configuración).
  const region = await getEmergencyRegion().catch(() => null);
  // Auditoría 0.1.146 del móvil (B-1), traída a PC: si los packs no se
  // pueden leer, la sección ya no se queda sin un solo número. Sirve la
  // tabla fija comprobada (8 países, la misma del chat) y lo avisa.
  let packs: Awaited<ReturnType<typeof loadAllPackFacts>> | null = null;
  try {
    packs = await loadAllPackFacts();
  } catch (e) {
    console.warn("[emergency] loadAllPackFacts:", e instanceof Error ? e.message : String(e));
  }
  const regions = packs?.regions ?? [];
  const facts = packs?.facts ?? [];
  const countries = emergencyRegions(lang, regions, facts);
  return {
    region,
    countries,
    card: region && packs ? emergencyCard(region, lang, regions, facts) : null,
    crisis: region && packs ? crisisCard(region, lang, regions, facts) : null,
    // Sin ningún pack con números, la tabla fija de respaldo.
    fallback: countries.length === 0 ? emergencyFallbackEntries(lang) : [],
    packsUnreadable: packs === null,
  };
}

export async function diskStats(): Promise<{ diskUsedBytes: number | null; diskTotalBytes: number | null }> {
  try {
    const { statfs } = await import("node:fs/promises");
    const st = await statfs(app.getPath("userData"));
    const total = Number(st.blocks) * Number(st.bsize);
    const free = Number(st.bfree) * Number(st.bsize);
    return { diskUsedBytes: total - free, diskTotalBytes: total };
  } catch {
    return { diskUsedBytes: null, diskTotalBytes: null };
  }
}

export const EXTERNAL_ALLOWLIST = [
  "https://github.com/Nido007-cmyk/Nido008",
  "https://github.com/Nido007-cmyk/Nido/releases",
  "https://salvorapacks.com",
];

// ---------------------------------------------------------------------
// Instalación de los canales
// ---------------------------------------------------------------------

// Puerta .ics/.vcf: la forma común de los dos resúmenes
// del núcleo, para viajar al renderizador como DTO con
// códigos. El núcleo describe en español; la superficie
// compone en el idioma de la persona, así que cada
// descarte conocido se clasifica por su razón exacta y
// solo el desconocido viaja con el texto del núcleo
// como caída. Los conteos viajan como números y los
// grupos nombrados como cuenta entera con los primeros
// 50 nombres: el núcleo los trae como listas sin
// cortar, y el corte vive en este DTO.
export interface AgendaImportRawSummary {
  rejected: string | null;
  total: number;
  enterCount: number;
  recurring: number;
  alreadyPresent: number;
  merged: number;
  discarded: Array<{ what: string; reason: string }>;
  named: {
    exdate: string[];
    valarm: string[];
    unboundedRrule: string[];
    tzid: string[];
    withoutUid: number;
    truncatedFields: number;
  } | null;
}

// H-8: los dos DTO de la importación se exportan para
// su batería (agendaImportDto.test.ts), en la forma de
// las exportaciones para batería que este fichero ya
// tiene: el vocabulario entero del núcleo queda cobrado
// código a código y una prosa nueva o cambiada rompe la
// batería en vez de llegar a la pantalla.
export function agendaDiscardedDto(what: string, reason: string): {
  code: string;
  label: string | null;
  prop: string | null;
  text: string;
} {
  const label = /«([^»]*)»/.exec(what)?.[1] ?? null;
  let code = "other";
  let prop: string | null = null;
  if (reason === "sin DTSTART") code = "event-no-start";
  else if (reason === "DTSTART fuera del subconjunto de v1") code = "event-start-out-of-subset";
  else if (reason.startsWith("su recurrencia pasa de 2.000")) code = "event-too-many-occurrences";
  else if (reason.startsWith("RRULE fuera del subconjunto")) code = "recurrence-out-of-subset";
  else if (reason === "pasa de 64 KB desplegada") {
    code = "property-too-large";
    prop = /^la propiedad (\S+) de/.exec(what)?.[1] ?? null;
  } else if (reason === "la ficha de NIDO no guarda fotos en v1") code = "photo-not-stored";
  else if (reason === "sin FN") code = "card-no-name";
  // Curas 5 y 9 de la ronda 5: las dos razones nuevas
  // de los importadores ganan su código en la misma
  // pasada en que nacen en el núcleo.
  else if (reason === "fecha imposible") code = "card-bad-birthday";
  else if (reason === "el fichero termina a mitad de bloque") code = "block-unclosed";
  return { code, label, prop, text: `${what}: ${reason}` };
}

export function agendaImportSummaryDto(raw: AgendaImportRawSummary): {
  rejectedCode: string | null;
  rejectedText: string | null;
  total: number;
  enter: number;
  alreadyPresent: number;
  recurring: number;
  merged: number;
  discarded: ReturnType<typeof agendaDiscardedDto>[];
  named: {
    exdate: { count: number; names: string[] };
    valarm: { count: number; names: string[] };
    unboundedRrule: { count: number; names: string[] };
    tzid: { count: number; names: string[] };
    withoutUid: number;
    truncatedFields: number;
  } | null;
} {
  let rejectedCode: string | null = null;
  let rejectedText: string | null = null;
  if (raw.rejected) {
    if (raw.rejected.includes("25 MB")) rejectedCode = "too-large";
    else if (raw.rejected.includes("línea física")) rejectedCode = "line-too-long";
    else if (raw.rejected.includes("20.000")) rejectedCode = "too-many";
    else rejectedText = raw.rejected;
  }
  const capGroup = (names: string[]) => ({ count: names.length, names: names.slice(0, 50) });
  return {
    rejectedCode,
    rejectedText,
    total: raw.total,
    enter: raw.enterCount,
    alreadyPresent: raw.alreadyPresent,
    recurring: raw.recurring,
    merged: raw.merged,
    discarded: raw.discarded.map((d) => agendaDiscardedDto(d.what, d.reason)),
    named: raw.named
      ? {
          exdate: capGroup(raw.named.exdate),
          valarm: capGroup(raw.named.valarm),
          unboundedRrule: capGroup(raw.named.unboundedRrule),
          tzid: capGroup(raw.named.tzid),
          withoutUid: raw.named.withoutUid,
          truncatedFields: raw.named.truncatedFields,
        }
      : null,
  };
}

// La vista previa y el commit comparten el motor: el
// núcleo con `confirmed: false` no escribe nada (su
// resumen R4), y con `confirmed: true` guarda y arma
// los avisos en la misma transacción de cada almacén.
export async function runAgendaImport(
  kind: "ics" | "vcf",
  text: string,
  confirmed: boolean,
): Promise<{ raw: AgendaImportRawSummary; inserted: number }> {
  if (kind === "ics") {
    const { importIcs } = await import("../../src/agent/memory/calendarIcs.js");
    const { summary, inserted } = await importIcs(text, { confirmed });
    return {
      inserted,
      raw: {
        rejected: summary.rejected,
        total: summary.totalEvents,
        enterCount: summary.enter.length,
        recurring: summary.enter.filter((d) => d.rrule !== null).length,
        alreadyPresent: summary.alreadyPresent,
        merged: 0,
        discarded: summary.discarded,
        named: summary.named,
      },
    };
  }
  const { importVcf } = await import("../../src/agent/memory/contactVcf.js");
  const { summary, inserted } = await importVcf(text, { confirmed });
  return {
    inserted,
    raw: {
      rejected: summary.rejected,
      total: summary.totalCards,
      enterCount: summary.enter.length,
      recurring: 0,
      alreadyPresent: summary.alreadyPresent,
      // Cura 3 de la ronda 5: el conteo de fusionadas
      // viaja al renderizador, y con él los grupos de
      // la cura 10 (la .vcf solo trae el de campos
      // recortados; los demás viajan vacíos).
      merged: summary.merged,
      discarded: summary.discarded,
      named: {
        exdate: [],
        valarm: [],
        unboundedRrule: [],
        tzid: [],
        withoutUid: 0,
        truncatedFields: summary.truncatedFields,
      },
    },
  };
}
