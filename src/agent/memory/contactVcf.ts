/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * contactVcf.ts — la `.vcf` por la mano (paso 4 de E7;
 * AGENDA-PC §4.2): el mismo trato que la `.ics` del paso 3.
 * Resumen previo con confirmación R4, deduplicación por
 * nombre normalizado y teléfono, y los topes hostiles de la
 * firma 3 (los mismos números, importados de calendarIcs).
 *
 * Subconjunto v1: FN, TEL, EMAIL, BDAY, NOTE y X-RELATION.
 * La ficha de AGENDA §4.1 no tiene campo de foto: una PHOTO
 * se descarta siempre y el resumen lo nombra, pase o no del
 * tope de propiedad. El contenido es dato, nunca orden (R5).
 *
 * Ronda 5: la puerta aprende lo que las exportaciones
 * reales traen — el quoted-printable de vCard 2.1 se
 * decodifica y el `tel:` de las URI no se guarda (cura 2),
 * el duplicado que aporta FUSIONA en vez de descartarse
 * (cura 3, la fusión honesta: las listas se unen y los
 * escalares solo rellenan huecos), el mismo número con y
 * sin prefijo de país casa (cura 4, `phoneNumbersMatch`),
 * el cumpleaños se valida y admite los guiones de vCard
 * 4.0 (cura 5), el bloque sin cerrar cuenta y se nombra
 * (cura 9), el resumen es lineal por nombre con sus
 * recortes contados (cura 10) y el commit es el lote del
 * almacén (cura 6).
 */

import { ICS_LIMITS } from "./calendarIcs.js";
import {
  importContactsBatch,
  isValidBirthday,
  listContacts,
  type Contact,
  type ContactInput,
} from "./contactStore.js";
import {
  normalizeForContactSearch,
  phoneNumbersMatch,
} from "../tools/contactSearch.js";

export interface VcfImportSummary {
  rejected: string | null;
  totalCards: number;
  enter: ContactInput[];
  alreadyPresent: number;
  merged: number;
  merges: Array<{ contactId: string; patch: Partial<ContactInput> }>;
  discarded: Array<{ what: string; reason: string }>;
  truncatedFields: number;
}

/** Una ficha ya guardada, la entrada de la vista previa (cura 3). */
export interface ExistingCard {
  contact: Contact;
}

const byteLen = (s: string) => Buffer.byteLength(s, "utf8");
const digits = (s: string) => s.replace(/\D/g, "");

function unescapeText(v: string): string {
  return v.replace(/\\(.)/g, (_m, c: string) => (c === "n" || c === "N" ? "\n" : c));
}

function escapeText(v: string): string {
  return v
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/**
 * El mapa de parámetros de una propiedad, en una sola
 * pasada: `labelOf` lee el TYPE de él (cura 2) y la
 * decodificación lee ENCODING y CHARSET. Un parámetro
 * desnudo sin `=` (la forma de vCard 2.1: `TEL;CELL:`)
 * vale como TYPE si la propiedad no trae otro.
 */
function paramsOf(paramParts: string[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of paramParts) {
    const eq = p.indexOf("=");
    if (eq > 0) {
      const key = p.slice(0, eq).toUpperCase();
      if (!map.has(key)) map.set(key, p.slice(eq + 1));
    } else if (p && !map.has("TYPE")) {
      map.set("TYPE", p);
    }
  }
  return map;
}

function labelOf(params: Map<string, string>): string {
  const type = params.get("TYPE");
  return type ? type.split(",")[0].toLowerCase() : "";
}

/**
 * El quoted-printable de vCard 2.1 (cura 2): las
 * secuencias `=XX` a bytes y los bytes por TextDecoder
 * con el CHARSET declarado (`utf-8` si falta; una
 * etiqueta desconocida cae a `utf-8`). Corre DESPUÉS
 * del despliegue de líneas del parser, así que las
 * secuencias llegan enteras; el corte blando de QP
 * (un `=` al final de línea física sin plegar) no se
 * une: unir a nivel físico chocaría con el PHOTO en
 * base64 plegado, que se descarta pero se recorre
 * (residuo nombrado de la prep de la ronda 5).
 */
function decodeQuotedPrintable(value: string, params: Map<string, string>): string {
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === "=" && /^[0-9A-Fa-f]{2}$/.test(value.slice(i + 1, i + 3))) {
      bytes.push(Number.parseInt(value.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      for (const b of encoder.encode(ch)) bytes.push(b);
    }
  }
  const charset =
    (params.get("CHARSET") ?? "utf-8").trim().replace(/^"|"$/g, "").toLowerCase() || "utf-8";
  try {
    return new TextDecoder(charset).decode(new Uint8Array(bytes));
  } catch {
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  }
}

/** La ficha tal como va quedando en el índice: la guardada con sus fusiones plegadas, o el borrador que entra. */
interface IndexEntry {
  relation: string;
  notes: string;
  birthdayMonth: number | null;
  birthdayDay: number | null;
  birthdayYear: number | null;
  phones: Array<{ label: string; number: string }>;
  emails: Array<{ label: string; address: string }>;
  storedId: string | null;
  draft: ContactInput | null;
  dirty: boolean;
}

interface NameGroup {
  entries: IndexEntry[];
  byDigits: Map<string, IndexEntry>;
}

function indexPhone(group: NameGroup, entry: IndexEntry, number: string): void {
  const d = digits(number);
  if (d && !group.byDigits.has(d)) group.byDigits.set(d, entry);
}

function indexEntry(group: NameGroup, entry: IndexEntry): void {
  group.entries.push(entry);
  for (const p of entry.phones) indexPhone(group, entry, p.number);
}

/**
 * ¿De quién es duplicada esta ficha? (curas 3, 4 y 10).
 * Sin teléfonos, de la primera ficha de su nombre; con
 * teléfonos, de la que comparta un número que case por
 * `phoneNumbersMatch` (el mapa de dígitos del grupo la
 * encuentra sin recorrer el fichero) o, si ninguna
 * casa, de la ficha de su nombre que no tenga
 * teléfonos — la regla de siempre: si alguna de las
 * dos no tiene teléfonos, el nombre manda.
 */
function findDuplicate(
  group: NameGroup | undefined,
  phones: Array<{ number: string }>,
): IndexEntry | null {
  if (!group || group.entries.length === 0) return null;
  if (phones.length === 0) return group.entries[0];
  for (const p of phones) {
    for (const [d, entry] of group.byDigits) {
      if (phoneNumbersMatch(p.number, d)) return entry;
    }
  }
  return group.entries.find((e) => e.phones.length === 0) ?? null;
}

interface ParsedCard {
  name: string;
  relation: string;
  notes: string;
  birthdayMonth: number | null;
  birthdayDay: number | null;
  birthdayYear: number | null;
  phones: Array<{ label: string; number: string }>;
  emails: Array<{ label: string; address: string }>;
}

interface Contribution {
  phones: Array<{ label: string; number: string }>;
  emails: Array<{ label: string; address: string }>;
  fillRelation: boolean;
  fillNotes: boolean;
  fillBirthday: boolean;
}

/**
 * Lo que la entrante aporta a la ficha que queda, o
 * null si no aporta nada (la fusión honesta de la
 * cura 3): teléfonos y correos que la otra no tenga,
 * y los escalares que la otra tenga vacíos. Nada de
 * lo guardado se pisa jamás.
 */
function contributionOf(entry: IndexEntry, card: ParsedCard): Contribution | null {
  const phones = card.phones.filter(
    (p) => !entry.phones.some((q) => phoneNumbersMatch(q.number, p.number)),
  );
  const emailKey = (a: string) => a.trim().toLowerCase();
  const emails = card.emails.filter(
    (e) => !entry.emails.some((q) => emailKey(q.address) === emailKey(e.address)),
  );
  const fillRelation = entry.relation === "" && card.relation !== "";
  const fillNotes = entry.notes === "" && card.notes !== "";
  const fillBirthday = entry.birthdayMonth == null && card.birthdayMonth != null;
  if (
    phones.length === 0 &&
    emails.length === 0 &&
    !fillRelation &&
    !fillNotes &&
    !fillBirthday
  ) {
    return null;
  }
  return { phones, emails, fillRelation, fillNotes, fillBirthday };
}

/** Pliega el aporte sobre la ficha que queda: la foto del índice y, si es un borrador, el propio borrador que entra. */
function applyContribution(
  entry: IndexEntry,
  card: ParsedCard,
  c: Contribution,
): void {
  entry.phones.push(...c.phones);
  entry.emails.push(...c.emails);
  if (c.fillRelation) entry.relation = card.relation;
  if (c.fillNotes) entry.notes = card.notes;
  if (c.fillBirthday) {
    entry.birthdayMonth = card.birthdayMonth;
    entry.birthdayDay = card.birthdayDay;
    entry.birthdayYear = card.birthdayYear;
  }
  if (entry.draft) {
    entry.draft.phones = entry.phones;
    entry.draft.emails = entry.emails;
    entry.draft.relation = entry.relation;
    entry.draft.notes = entry.notes;
    entry.draft.birthdayMonth = entry.birthdayMonth;
    entry.draft.birthdayDay = entry.birthdayDay;
    entry.draft.birthdayYear = entry.birthdayYear;
  } else {
    entry.dirty = true;
  }
}

/** El resumen previo de la importación de fichas (R4). No escribe nada. */
export function previewVcfImport(
  text: string,
  existing: ExistingCard[],
): VcfImportSummary {
  const summary: VcfImportSummary = {
    rejected: null,
    totalCards: 0,
    enter: [],
    alreadyPresent: 0,
    merged: 0,
    merges: [],
    discarded: [],
    truncatedFields: 0,
  };
  if (byteLen(text) > ICS_LIMITS.maxBytes) {
    summary.rejected =
      "El fichero pasa de 25 MB: no se importó nada. Parte la agenda en ficheros más pequeños y vuelve a intentarlo.";
    return summary;
  }
  const physical = text.split(/\r\n|\r|\n/);
  for (const line of physical) {
    if (byteLen(line) > ICS_LIMITS.maxLineBytes) {
      summary.rejected =
        "El fichero trae una línea física que pasa de 1 MB: no se importó nada (un fichero .vcf sano no trae líneas así).";
      return summary;
    }
  }
  const lines: string[] = [];
  for (const line of physical) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && lines.length > 0) {
      lines[lines.length - 1] += line.slice(1);
    } else {
      lines.push(line);
    }
  }
  // Cura 9: los marcadores se comparan recortados y en
  // mayúsculas (la apertura en minúsculas o con espacio
  // final abre igual), y el bloque que el fichero deja
  // sin cerrar cuenta en el total y se nombra en lo
  // descartado en vez de perderse en silencio.
  const blocks: string[][] = [];
  let current: string[] | null = null;
  for (const line of lines) {
    const marker = line.trim().toUpperCase();
    if (marker === "BEGIN:VCARD") current = [];
    else if (marker === "END:VCARD") {
      if (current) blocks.push(current);
      current = null;
    } else if (current) current.push(line);
  }
  const unclosed = current !== null;
  summary.totalCards = blocks.length + (unclosed ? 1 : 0);
  if (summary.totalCards > ICS_LIMITS.maxEvents) {
    summary.rejected =
      "El fichero trae más de 20.000 fichas: no se importó nada. Parte la agenda y vuelve a intentarlo.";
    return summary;
  }

  // El índice de vistos de la cura 10: un mapa por
  // nombre normalizado y, dentro de cada nombre, un
  // mapa de dígitos a su ficha. El coste por ficha
  // depende del grupo de su propio nombre, no del
  // tamaño del fichero.
  const index = new Map<string, NameGroup>();
  const groupOf = (name: string): NameGroup => {
    const key = normalizeForContactSearch(name);
    let group = index.get(key);
    if (!group) {
      group = { entries: [], byDigits: new Map() };
      index.set(key, group);
    }
    return group;
  };
  for (const { contact } of existing) {
    indexEntry(groupOf(contact.name), {
      relation: contact.relation,
      notes: contact.notes,
      birthdayMonth: contact.birthdayMonth,
      birthdayDay: contact.birthdayDay,
      birthdayYear: contact.birthdayYear,
      phones: [...contact.phones],
      emails: [...contact.emails],
      storedId: contact.id,
      draft: null,
      dirty: false,
    });
  }

  const cap = (v: string) => {
    if (v.length <= ICS_LIMITS.fieldMax) return v;
    summary.truncatedFields += 1;
    return v.slice(0, ICS_LIMITS.fieldMax);
  };
  const capPart = (v: string) => {
    if (v.length <= 100) return v;
    summary.truncatedFields += 1;
    return v.slice(0, 100);
  };

  for (const block of blocks) {
    let name = "";
    let relation = "";
    let notes = "";
    let birthdayMonth: number | null = null;
    let birthdayDay: number | null = null;
    let birthdayYear: number | null = null;
    let badBirthday = false;
    const phones: Array<{ label: string; number: string }> = [];
    const emails: Array<{ label: string; address: string }> = [];
    for (const line of block) {
      const colon = line.indexOf(":");
      if (colon < 0) continue;
      const head = line.slice(0, colon);
      const value = line.slice(colon + 1);
      const [propName, ...paramParts] = head.split(";");
      const prop = propName.toUpperCase();
      const params = paramsOf(paramParts);
      const label = labelOf(params);
      if (prop === "PHOTO") {
        summary.discarded.push({
          what: `la PHOTO de «${name || "(sin nombre)"}»`,
          reason: "la ficha de NIDO no guarda fotos en v1",
        });
        continue;
      }
      if (byteLen(value) > ICS_LIMITS.maxPropertyBytes) {
        summary.discarded.push({
          what: `la propiedad ${prop} de «${name || "(sin nombre)"}»`,
          reason: "pasa de 64 KB desplegada",
        });
        continue;
      }
      // El tope corre sobre el valor crudo; la
      // decodificación de la cura 2 va después.
      const textValue = (raw: string) =>
        params.get("ENCODING")?.toUpperCase() === "QUOTED-PRINTABLE"
          ? decodeQuotedPrintable(raw, params)
          : raw;
      switch (prop) {
        case "FN":
          name = unescapeText(textValue(value)).trim();
          break;
        case "X-RELATION":
          relation = unescapeText(textValue(value)).trim();
          break;
        case "NOTE":
          notes = unescapeText(textValue(value)).trim();
          break;
        case "TEL": {
          let number = value.trim();
          // Cura 2: el `tel:` de la URI no se guarda, ni
          // sus parámetros (`;ext=` y familia).
          if (params.get("VALUE")?.toLowerCase() === "uri" || /^tel:/i.test(number)) {
            if (/^tel:/i.test(number)) number = number.slice(4);
            const semi = number.indexOf(";");
            if (semi >= 0) number = number.slice(0, semi);
            number = number.trim();
          }
          phones.push({ label, number });
          break;
        }
        case "EMAIL":
          emails.push({ label, address: value.trim() });
          break;
        case "BDAY": {
          // Cura 5: entran también las formas con
          // guiones de vCard 4.0, y lo parseado se
          // valida — la forma que casa con fecha
          // imposible se nombra en lo descartado (abajo,
          // con el nombre ya resuelto) y la ficha entra
          // sin cumpleaños.
          const v = value.trim();
          const full =
            /^(\d{4})(\d{2})(\d{2})$/.exec(v) ?? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
          const noYear = /^--(\d{2})(\d{2})$/.exec(v) ?? /^--(\d{2})-(\d{2})$/.exec(v);
          if (full) {
            const y = Number(full[1]);
            const m = Number(full[2]);
            const d = Number(full[3]);
            if (isValidBirthday(m, d, y)) {
              birthdayYear = y;
              birthdayMonth = m;
              birthdayDay = d;
            } else {
              badBirthday = true;
            }
          } else if (noYear) {
            const m = Number(noYear[1]);
            const d = Number(noYear[2]);
            if (isValidBirthday(m, d, null)) {
              birthdayMonth = m;
              birthdayDay = d;
            } else {
              badBirthday = true;
            }
          }
          break;
        }
        default:
          break;
      }
    }
    if (!name) {
      summary.discarded.push({ what: "una ficha sin nombre", reason: "sin FN" });
      continue;
    }
    if (badBirthday) {
      summary.discarded.push({
        what: `el cumpleaños de «${name}»`,
        reason: "fecha imposible",
      });
    }
    const card: ParsedCard = {
      name,
      relation,
      notes,
      birthdayMonth,
      birthdayDay,
      birthdayYear,
      phones,
      emails,
    };
    const group = groupOf(name);
    const dup = findDuplicate(group, phones);
    if (dup) {
      const contribution = contributionOf(dup, card);
      if (!contribution) {
        summary.alreadyPresent += 1;
        continue;
      }
      // Lo que la fusión asienta respeta los mismos
      // topes que lo que entra nuevo (cura 10).
      contribution.phones = contribution.phones.map((p) => ({
        label: capPart(p.label),
        number: capPart(p.number),
      }));
      contribution.emails = contribution.emails.map((e) => ({
        label: capPart(e.label),
        address: capPart(e.address),
      }));
      if (contribution.fillRelation) card.relation = cap(card.relation);
      if (contribution.fillNotes) card.notes = cap(card.notes);
      applyContribution(dup, card, contribution);
      for (const p of contribution.phones) indexPhone(group, dup, p.number);
      summary.merged += 1;
      continue;
    }
    const draft: ContactInput = {
      name: cap(name),
      relation: cap(relation),
      birthdayMonth,
      birthdayDay,
      birthdayYear,
      phones: phones.map((p) => ({ label: capPart(p.label), number: capPart(p.number) })),
      emails: emails.map((e) => ({ label: capPart(e.label), address: capPart(e.address) })),
      notes: cap(notes),
      origin: "vcf",
    };
    summary.enter.push(draft);
    indexEntry(group, {
      relation: draft.relation ?? "",
      notes: draft.notes ?? "",
      birthdayMonth: draft.birthdayMonth ?? null,
      birthdayDay: draft.birthdayDay ?? null,
      birthdayYear: draft.birthdayYear ?? null,
      phones: draft.phones ?? [],
      emails: draft.emails ?? [],
      storedId: null,
      draft,
      dirty: false,
    });
  }
  if (unclosed) {
    summary.discarded.push({
      what: "una ficha sin cerrar",
      reason: "el fichero termina a mitad de bloque",
    });
  }
  // Las fusiones contra fichas guardadas se expresan
  // como parches ya compuestos contra la ficha real:
  // las listas completas fusionadas, porque
  // `updateContact` sustituye listas.
  for (const group of index.values()) {
    for (const entry of group.entries) {
      if (entry.storedId && entry.dirty) {
        summary.merges.push({
          contactId: entry.storedId,
          patch: {
            relation: entry.relation,
            notes: entry.notes,
            birthdayMonth: entry.birthdayMonth,
            birthdayDay: entry.birthdayDay,
            birthdayYear: entry.birthdayYear,
            phones: entry.phones,
            emails: entry.emails,
          },
        });
      }
    }
  }
  return summary;
}

/** Importa con la confirmación R4: sin ella no se guarda nada. */
export async function importVcf(
  text: string,
  opts: { confirmed: boolean },
): Promise<{ summary: VcfImportSummary; inserted: number }> {
  const existing = (await listContacts()).map((contact) => ({ contact }));
  const summary = previewVcfImport(text, existing);
  if (summary.rejected || !opts.confirmed) return { summary, inserted: 0 };
  // Cura 6 de la ronda 5: el commit es el lote del
  // almacén (una transacción, una sincronización), con
  // las altas y las fusiones del resumen.
  const { inserted } = await importContactsBatch(summary.enter, summary.merges);
  return { summary, inserted };
}

/** Exporta las fichas como .vcf (ida y vuelta por nombre y teléfono). */
export function exportVcf(contacts: Contact[]): string {
  const out: string[] = [];
  for (const c of contacts) {
    out.push("BEGIN:VCARD");
    out.push("VERSION:3.0");
    out.push(`FN:${escapeText(c.name)}`);
    if (c.relation) out.push(`X-RELATION:${escapeText(c.relation)}`);
    for (const p of c.phones) {
      out.push(`TEL${p.label ? `;TYPE=${p.label.toUpperCase()}` : ""}:${p.number}`);
    }
    for (const e of c.emails) {
      out.push(`EMAIL${e.label ? `;TYPE=${e.label.toUpperCase()}` : ""}:${e.address}`);
    }
    if (c.birthdayMonth != null && c.birthdayDay != null) {
      const p2 = (n: number) => String(n).padStart(2, "0");
      out.push(
        c.birthdayYear != null
          ? `BDAY:${c.birthdayYear}${p2(c.birthdayMonth)}${p2(c.birthdayDay)}`
          : `BDAY:--${p2(c.birthdayMonth)}${p2(c.birthdayDay)}`,
      );
    }
    if (c.notes) out.push(`NOTE:${escapeText(c.notes)}`);
    out.push("END:VCARD");
  }
  return out.join("\r\n");
}
