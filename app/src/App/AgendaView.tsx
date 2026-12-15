/**
 * La agenda (calendario, contactos y avisos) y las pestañas de memoria.
 * Salieron de App.tsx sin cambios.
 */
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Icon } from "../icons.tsx";
import { Button } from "../kit/index.ts";
import { type AgendaContactRow, type AgendaEventRow, type AgendaImportNamedGroup, type AgendaImportSummary, type AgendaNoticeRow, type Boot } from "./appTypes.ts";
import { type Strings, ToastContext, fill, lookup } from "./appShared.tsx";

// ---------------------------------------------------------------------
// Memoria
// ---------------------------------------------------------------------

export type MemoryTab = "facts" | "notes" | "people" | "reminders";
export const MEMORY_TABS: MemoryTab[] = ["facts", "notes", "people", "reminders"];

// ---------------------------------------------------------------------
// E7 (paso 6): la sección Agenda. Dos pestañas sobre los
// canales `nido:agenda-*`, que despachan a los mismos
// almacenes que el chat usa: Calendario (el mes en rejilla
// sencilla y la lista, con su editor) y Contactos (las fichas
// con su cumpleaños y su próximo aviso, con su editor). La
// ficha se abre por su id estable: la ruta interna
// `#/agenda/contacto/<id>` la trae abierta (App la escucha).
// ---------------------------------------------------------------------

export const pad2 = (n: number) => String(n).padStart(2, "0");
export function agendaDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
export function agendaTime(ms: number): string {
  const d = new Date(ms);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
export function agendaWhen(ms: number, allDay: boolean): string {
  return allDay ? agendaDay(ms) : `${agendaDay(ms)} · ${agendaTime(ms)}`;
}
export function parseLocalDay(date: string, time: string): number {
  const [y, m, dd] = date.split("-").map(Number);
  const [hh, mm] = (time || "00:00").split(":").map(Number);
  return new Date(y || 1970, (m || 1) - 1, dd || 1, hh || 0, mm || 0).getTime();
}

export type AgendaTab = "calendar" | "contacts" | "notices";

export interface EventDraft {
  id: string | null;
  title: string;
  date: string;
  start: string;
  end: string;
  allDay: boolean;
  place: string;
  notes: string;
  alert: string; // "none" o los minutos en texto
}

export interface ContactDraft {
  id: string | null;
  name: string;
  relation: string;
  month: string;
  day: string;
  year: string;
  phone: string;
  phoneLabel: string;
  email: string;
  emailLabel: string;
  /** Cargo 4 · P-G2: los teléfonos y correos secundarios de la ficha, como texto; guardarlos dejó de destruirlos. */
  morePhones: string[];
  moreEmails: string[];
  lead: string;
  notes: string;
}

export function AgendaView({ boot, contactId, noticesSignal }: { boot: Boot; contactId: string | null; noticesSignal?: number }) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const AG = (k: string) => lookup(s, "agenda", k);
  const AM = (k: string) => lookup(s, "agenda", `months.${k}`);
  const AW = (k: string) => lookup(s, "agenda", `weekdays.${k}`);
  const NV = (k: string) => lookup(s, "noticesView", k);
  const ND = (k: string) => lookup(s, "noticesDispatch", k);
  const [tab, setTab] = useState<AgendaTab>("calendar");
  const [data, setData] = useState<{ events: AgendaEventRow[]; contacts: AgendaContactRow[]; notices: AgendaNoticeRow[] } | null>(null);
  // E-EST-3: la bandera de fallo de la carga. Sin ella, un
  // canal que falla dejaba las tres pestañas derivando
  // listas vacías de un dato que nunca llegó, y pintaban
  // sus vacíos como un hecho («no tienes eventos») sobre
  // datos personales. La bandera solo manda antes de la
  // primera carga buena: con dato presente, una releída
  // que falla conserva la pintura del dato.
  const [loadFailed, setLoadFailed] = useState(false);
  const [snoozeFor, setSnoozeFor] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [eventDraft, setEventDraft] = useState<EventDraft | null>(null);
  const [contactDraft, setContactDraft] = useState<ContactDraft | null>(null);
  // Cargo 4 · P-G1: la consulta de buscar en los contactos.
  const [contactQuery, setContactQuery] = useState("");
  // Puerta .ics/.vcf: la vista previa de una importación
  // espera la confirmación de la persona (la regla R4:
  // nada se guarda sin ver el resumen y aprobarlo).
  const [importPreview, setImportPreview] = useState<{
    kind: "ics" | "vcf";
    token: string | null;
    summary: AgendaImportSummary;
  } | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);
  // UI B · UI-5: el hecho cumplido (la importación)
  // avisa por el toast de la raíz; la nota local queda
  // para los fallos de importar y exportar.
  const notify = useContext(ToastContext);
  // El vuelo de la importación (cargo del censo de la
  // repetición 2 del barrido): las dos esperas de la puerta
  // .ics/.vcf lo levantan y lo liberan en finally; mientras
  // dura, la vista lo dice y Guardar no acepta el segundo
  // clic que el testigo de un solo uso castigaba con la
  // nota de fallo tras una importación buena.
  const [importBusy, setImportBusy] = useState(false);
  // T-UI-C (UI-12): la nota de fallo de la propia vista.
  // Los gestos de guardar, borrar y actuar sobre un
  // aviso dejaban su desenlace en silencio cuando la
  // respuesta no era `ok`; ahora lo nombran aquí, en
  // la forma de la nota de documentos de la Biblioteca.
  const [agendaNote, setAgendaNote] = useState<string | null>(null);
  // E-EST-14 (menor): el vuelo de los guardados de la
  // vista (evento y contacto comparten la palabra).
  const [saving, setSaving] = useState(false);
  const icsInputRef = useRef<HTMLInputElement>(null);
  const vcfInputRef = useRef<HTMLInputElement>(null);
  const now = new Date();
  const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await window.nido.agendaData();
      if (r.ok) {
        setData({ events: r.events ?? [], contacts: r.contacts ?? [], notices: r.notices ?? [] });
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  // E8: la vista de Avisos se relee cada 30 s mientras la
  // Agenda está abierta (el patrón de la tarjeta del móvil):
  // lo que dispara con la app abierta aparece sin tocar nada.
  useEffect(() => {
    const t = setInterval(() => void load(), 30_000);
    return () => clearInterval(t);
  }, [load]);

  const actOnNotice = async (args: { id: string; action: string; snoozeMinutes?: number; at?: number }) => {
    // T-UI-C (UI-12): la hoja de posponer no se cierra
    // antes de la llamada; se cierra con el desenlace.
    // Si el desenlace es fallo, la nota lo nombra y el
    // aviso queda como estaba, con su hoja abierta.
    setAgendaNote(null);
    const r = await window.nido.noticeAct(args);
    if (r.ok) {
      setSnoozeFor(null);
      await load();
    } else {
      setAgendaNote(P("agendaNoticeFailed"));
    }
  };

  // E8 (paso 6): la carcasa pidió la vista de Avisos (el clic
  // de la notificación): la pestaña se abre y la lista se
  // relee.
  useEffect(() => {
    if (!noticesSignal) return;
    setTab("notices");
    void load();
  }, [noticesSignal, load]);

  // La tarjeta del primer aviso: hay avisos armados y el
  // residente aún no está decidido.
  const RC = (k: string) => lookup(s, "noticesResidentCard", k);
  const [residentChoice, setResidentChoice] = useState<boolean | null>(boot.noticesResident ?? null);
  const [residentDecidedLocal, setResidentDecidedLocal] = useState<boolean>(boot.noticesResident !== null && boot.noticesResident !== undefined);
  const chooseResident = async (on: boolean) => {
    const r = await window.nido.settingsSet({ noticesResident: on });
    if (r.ok) {
      setResidentChoice(on);
      setResidentDecidedLocal(true);
    }
  };

  // La ruta de la ficha: con los datos cargados, la pestaña de
  // contactos se abre con esa ficha en su editor.
  useEffect(() => {
    if (!contactId || !data) return;
    const c = data.contacts.find((x) => x.id === contactId);
    if (c) {
      setTab("contacts");
      setContactDraft(contactToDraft(c));
    }
  }, [contactId, data]);

  function contactToDraft(c: AgendaContactRow): ContactDraft {
    return {
      id: c.id,
      name: c.name,
      relation: c.relation,
      month: c.birthdayMonth != null ? String(c.birthdayMonth) : "",
      day: c.birthdayDay != null ? String(c.birthdayDay) : "",
      year: c.birthdayYear != null ? String(c.birthdayYear) : "",
      phone: c.phones[0]?.number ?? "",
      phoneLabel: c.phones[0]?.label ?? "",
      email: c.emails[0]?.address ?? "",
      emailLabel: c.emails[0]?.label ?? "",
      morePhones: c.phones.slice(1).map((p) => p.number),
      moreEmails: c.emails.slice(1).map((e) => e.address),
      lead: String(c.alertLeadDays),
      notes: c.notes,
    };
  }

  const saveEvent = async () => {
    if (!eventDraft || eventDraft.title.trim() === "") return;
    const startsAt = eventDraft.allDay
      ? parseLocalDay(eventDraft.date, "00:00")
      : parseLocalDay(eventDraft.date, eventDraft.start);
    const endsAt = eventDraft.allDay
      ? parseLocalDay(eventDraft.date, "23:59")
      : parseLocalDay(eventDraft.date, eventDraft.end);
    setAgendaNote(null);
    setSaving(true);
    try {
      const r = await window.nido.agendaEventSave({
        id: eventDraft.id ?? undefined,
        title: eventDraft.title.trim(),
        notes: eventDraft.notes,
        location: eventDraft.place,
        startsAt,
        endsAt: Math.max(endsAt, startsAt),
        allDay: eventDraft.allDay,
        alertOffsetMin: eventDraft.alert === "none" ? null : Number(eventDraft.alert),
      });
      if (r.ok) {
        setEventDraft(null);
        await load();
      } else {
        setAgendaNote(P("agendaSaveFailed"));
      }
    } finally {
      setSaving(false);
    }
  };

  const saveContact = async () => {
    if (!contactDraft || contactDraft.name.trim() === "") return;
    const month = contactDraft.month === "" ? null : Number(contactDraft.month);
    const day = contactDraft.day === "" ? null : Number(contactDraft.day);
    setAgendaNote(null);
    setSaving(true);
    try {
      const r = await window.nido.agendaContactSave({
        id: contactDraft.id ?? undefined,
        name: contactDraft.name.trim(),
        relation: contactDraft.relation,
        birthdayMonth: month,
        birthdayDay: day,
        birthdayYear: contactDraft.year === "" ? null : Number(contactDraft.year),
        phones: [
          ...(contactDraft.phone.trim() === ""
            ? []
            : [{ label: contactDraft.phoneLabel, number: contactDraft.phone.trim() }]),
          ...contactDraft.morePhones
            .filter((n) => n.trim() !== "")
            .map((n) => ({ label: "", number: n.trim() })),
        ],
        emails: [
          ...(contactDraft.email.trim() === ""
            ? []
            : [{ label: contactDraft.emailLabel, address: contactDraft.email.trim() }]),
          ...contactDraft.moreEmails
            .filter((a) => a.trim() !== "")
            .map((a) => ({ label: "", address: a.trim() })),
        ],
        notes: contactDraft.notes,
        alertLeadDays: Math.max(0, Number(contactDraft.lead) || 0),
      });
      if (r.ok) {
        setContactDraft(null);
        await load();
      } else {
        setAgendaNote(P("agendaSaveFailed"));
      }
    } finally {
      setSaving(false);
    }
  };

  // Puerta .ics/.vcf: elegir el fichero enseña primero
  // el resumen; Guardar es la confirmación que guarda
  // exactamente lo anunciado. Exportar compone el
  // fichero entero de la clase y lo guarda donde la
  // persona diga, por los canales de guardado de la casa.
  const pickImportFile = async (kind: "ics" | "vcf", files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setImportNote(null);
    const p = window.nido.docFilePath(f);
    if (!p) return;
    setImportBusy(true);
    try {
      const r = await window.nido.agendaImportPreview(kind, p);
      if (!r.ok || !r.summary) {
        setImportPreview(null);
        setImportNote(AG("importUnreadable"));
        return;
      }
      setImportPreview({ kind, token: r.token ?? null, summary: r.summary });
    } finally {
      setImportBusy(false);
    }
  };

  const confirmImport = async () => {
    if (!importPreview || !importPreview.token) return;
    // §10.6: el ok falso y la caída escriben su nota; el
    // panel se cierra igual, pero ya no en silencio.
    setImportBusy(true);
    try {
      const r = await window.nido.agendaImportCommit(importPreview.kind, importPreview.token);
      setImportPreview(null);
      if (r.ok) {
        notify(fill(AG("importDone"), { n: r.inserted ?? 0 }));
        await load();
      } else {
        setImportNote(AG("importFailed"));
      }
    } catch {
      setImportNote(AG("importFailed"));
    } finally {
      setImportBusy(false);
    }
  };

  const exportAgendaFile = async (kind: "ics" | "vcf") => {
    // §10.7: cada caída (canal, diálogo, escritura) fija
    // su nota; ninguna devuelve ya en silencio.
    try {
      const r = await window.nido.agendaExport(kind);
      if (!r.ok || r.content === undefined) {
        setImportNote(AG("exportFailed"));
        return;
      }
      const d = await window.nido.exportSaveDialog({
        defaultName: r.defaultName ?? (kind === "ics" ? "nido-calendario.ics" : "nido-contactos.vcf"),
      });
      if (!d.ok || !d.path) {
        setImportNote(AG("exportFailed"));
        return;
      }
      const w = await window.nido.exportWrite({ path: d.path, content: r.content });
      if (!w.ok) {
        setImportNote(AG("exportFailed"));
        return;
      }
      setImportNote(fill(AG("exportDone"), { path: d.path }));
    } catch {
      setImportNote(AG("exportFailed"));
    }
  };

  const importSummaryLines = (sp: { kind: "ics" | "vcf"; summary: AgendaImportSummary }): string[] => {
    const sm = sp.summary;
    const lines: string[] = [];
    if (sm.rejectedCode || sm.rejectedText) {
      const key =
        sm.rejectedCode === "too-large"
          ? "importRejectedTooLarge"
          : sm.rejectedCode === "line-too-long"
            ? "importRejectedLineTooLong"
            : sm.rejectedCode === "too-many"
              ? "importRejectedTooMany"
              : sm.rejectedCode === "undecodable"
                ? "importRejectedUndecodable"
                : null;
      // H-8: sin código, el rechazo se nombra con la letra
      // de no legible: la prosa cruda del núcleo que el
      // resumen trae es registro interno del principal y
      // ya no se pinta.
      lines.push(key ? AG(key) : AG("importUnreadable"));
      return lines;
    }
    lines.push(
      fill(AG(sp.kind === "ics" ? "importCountsEvents" : "importCountsContacts"), {
        enter: sm.enter,
        total: sm.total,
        already: sm.alreadyPresent,
      }),
    );
    // Cura 3 de la ronda 5: las fichas que ya estaban y
    // se completaron con los datos que traía el fichero
    // se nombran con su conteo, tras la de conteos.
    if (sm.merged > 0) lines.push(fill(AG("importMerged"), { n: sm.merged }));
    if (sp.kind === "ics" && sm.recurring > 0) lines.push(fill(AG("importRecurring"), { n: sm.recurring }));
    const namedLine = (group: AgendaImportNamedGroup, key: string) => {
      if (group.count <= 0) return;
      const shown = group.names.slice(0, 3).join(", ");
      const rest = group.count - Math.min(3, group.names.length);
      lines.push(fill(AG(key), { names: rest > 0 ? `${shown} +${rest}` : shown }));
    };
    if (sm.named) {
      namedLine(sm.named.exdate, "importNamedExdate");
      namedLine(sm.named.valarm, "importNamedValarm");
      namedLine(sm.named.unboundedRrule, "importNamedUnbounded");
      namedLine(sm.named.tzid, "importNamedTzid");
      if (sm.named.withoutUid > 0) lines.push(fill(AG("importWithoutUid"), { n: sm.named.withoutUid }));
      if (sm.named.truncatedFields > 0) lines.push(fill(AG("importTruncated"), { n: sm.named.truncatedFields }));
    }
    for (const d of sm.discarded) {
      const key =
        d.code === "property-too-large"
          ? "importDiscardProperty"
          : d.code === "event-no-start"
            ? "importDiscardNoStart"
            : d.code === "event-start-out-of-subset"
              ? "importDiscardBadStart"
              : d.code === "event-too-many-occurrences"
                ? "importDiscardTooManyOccurrences"
                : d.code === "recurrence-out-of-subset"
                  ? "importDiscardRecurrence"
                  : d.code === "photo-not-stored"
                    ? "importDiscardPhoto"
                    : d.code === "card-no-name"
                      ? "importDiscardNoName"
                      : d.code === "card-bad-birthday"
                        ? "importDiscardBadBirthday"
                        : d.code === "block-unclosed"
                          ? "importDiscardUnclosed"
                          : "importDiscardOther";
      // H-8: todo código tiene su letra, incluido el de
      // caída "other" del DTO: el texto compuesto del
      // núcleo (d.text) ya no se empuja tal cual.
      if (key === "importDiscardProperty") {
        lines.push(fill(AG(key), { prop: d.prop ?? "", name: d.label ?? "" }));
      } else if (key === "importDiscardNoName" || key === "importDiscardUnclosed") {
        // La de bloque sin cerrar no trae nombre: su
        // letra se empuja sin relleno, como la de sin
        // nombre (curas 5 y 9 de la ronda 5).
        lines.push(AG(key));
      } else {
        lines.push(fill(AG(key), { name: d.label ?? "" }));
      }
    }
    return lines;
  };

  const importPanel = importPreview && (
    <div className="card">
      <h3>{AG(importPreview.kind === "ics" ? "importTitleEvents" : "importTitleContacts")}</h3>
      <ul className="lib-docs-files">
        {importSummaryLines(importPreview).map((l, i) => (
          <li key={`${i}-${l}`}>{l}</li>
        ))}
      </ul>
      <div className="row-tight">
        {importPreview.token && (
          <Button label={AG("importSave")} icon="check" disabled={importBusy} onClick={() => void confirmImport()} />
        )}
        <Button label={AG("importCancel")} icon="close" variant="secondary" onClick={() => setImportPreview(null)} />
      </div>
    </div>
  );

  const remove = async (kind: "ev" | "ct", id: string) => {
    setAgendaNote(null);
    const r = kind === "ev" ? await window.nido.agendaEventDelete(id) : await window.nido.agendaContactDelete(id);
    if (r.ok) {
      setConfirmDelete(null);
      await load();
    } else {
      setAgendaNote(P("agendaDeleteFailed"));
    }
  };

  const deleteButton = (kind: "ev" | "ct", id: string) => {
    const key = `${kind}:${id}`;
    return confirmDelete === key ? (
      <Button label={AG("confirmDelete")} icon="delete" variant="danger" onClick={() => void remove(kind, id)} />
    ) : (
      <button title={AG("delete")} onClick={() => setConfirmDelete(key)}>
        <Icon name="delete" size={16} />
      </button>
    );
  };

  const events = data?.events ?? [];
  const contacts = data?.contacts ?? [];
  // Cargo 4 · P-G1: buscar en los contactos, en el cliente
  // y con el plegado de la casa (sin mayúsculas ni acentos):
  // la lista pintada sale del filtrado; la guarda del vacío
  // sigue mandando sobre la lista real.
  const foldContactText = (t: string): string =>
    t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const contactNeedle = foldContactText(contactQuery.trim());
  const shownContacts =
    contactNeedle === ""
      ? contacts
      : contacts.filter(
          (c) =>
            foldContactText(c.name).includes(contactNeedle) ||
            foldContactText(c.relation).includes(contactNeedle) ||
            c.phones.some((p) => foldContactText(p.number).includes(contactNeedle)) ||
            c.emails.some((e) => foldContactText(e.address).includes(contactNeedle)),
        );
  const todayStr = agendaDay(Date.now());
  const visibleEvents = events
    .filter((e) => (selectedDay ? agendaDay(e.startsAt) === selectedDay : e.endsAt >= parseLocalDay(todayStr, "00:00")))
    .sort((a, b) => a.startsAt - b.startsAt);
  const firstOfMonth = new Date(cursor.y, cursor.m, 1);
  const offset = (firstOfMonth.getDay() + 6) % 7;
  const cells: (number | null)[] = [];
  const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate();
  for (let i = 0; i < offset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const eventsOn = (dayNum: number) =>
    events.filter((e) => agendaDay(e.startsAt) === `${cursor.y}-${pad2(cursor.m + 1)}-${pad2(dayNum)}`);
  // CARGO-2: la etiqueta de repetición de una serie, con
  // las claves que el principal declara en cada fila.
  const repeatLabel = (key: string | null | undefined): string | null => {
    switch (key) {
      case "repeatDay":
        return AG("repeatDay");
      case "repeatWeek":
        return AG("repeatWeek");
      case "repeatMonth":
        return AG("repeatMonth");
      case "repeatYear":
        return AG("repeatYear");
      default:
        return null;
    }
  };

  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="card">
          <h2>{P("navAgenda")}</h2>
          <p>{AG("intro")}</p>
          <div className="row-tight">
            <button className={`chip-toggle${tab === "calendar" ? " on" : ""}`} onClick={() => setTab("calendar")}>
              {AG("tabCalendar")}
            </button>
            <button className={`chip-toggle${tab === "contacts" ? " on" : ""}`} onClick={() => setTab("contacts")}>
              {AG("tabContacts")}
            </button>
            <button className={`chip-toggle${tab === "notices" ? " on" : ""}`} onClick={() => setTab("notices")}>
              {NV("tab")}
            </button>
          </div>
        </div>

        {data === null && (
          <p className="muted">{loadFailed ? AG("loadFailed") : AG("loading")}</p>
        )}
        {importPanel}
        {importBusy && <p>{AG("importing")}</p>}
        {importNote && <p>{importNote}</p>}
        {agendaNote && <p className="muted">{agendaNote}</p>}
        <input
          hidden
          ref={icsInputRef}
          type="file"
          accept=".ics"
          onChange={(e) => {
            void pickImportFile("ics", e.target.files);
            e.target.value = "";
          }}
        />
        <input
          hidden
          ref={vcfInputRef}
          type="file"
          accept=".vcf"
          onChange={(e) => {
            void pickImportFile("vcf", e.target.files);
            e.target.value = "";
          }}
        />

        {!residentDecidedLocal &&
          (data?.notices ?? []).some((n) => n.state === "armed" || n.state === "snoozed") && (
            <div className="card">
              <h3>{RC("title")}</h3>
              <p>{RC("body")}</p>
              <div className="row-tight">
                <Button label={RC("enable")} icon="check" onClick={() => void chooseResident(true)} />
                <Button label={RC("dismiss")} icon="close" variant="secondary" onClick={() => void chooseResident(false)} />
              </div>
            </div>
          )}

        {tab === "calendar" && (
          <>
            <div className="card">
              <div className="row-line">
                <button
                  title={AG("monthPrev")}
                  onClick={() => setCursor((c) => ({ y: c.m === 0 ? c.y - 1 : c.y, m: c.m === 0 ? 11 : c.m - 1 }))}
                >
                  <Icon name="back" size={16} />
                </button>
                <span>
                  {AM(`m${cursor.m + 1}`)} {cursor.y}
                </span>
                <span className="row-tight">
                  <button
                    className="chip-toggle"
                    onClick={() => {
                      const t = new Date();
                      setCursor({ y: t.getFullYear(), m: t.getMonth() });
                      setSelectedDay(null);
                    }}
                  >
                    {AG("today")}
                  </button>
                  <button
                    title={AG("monthNext")}
                    onClick={() => setCursor((c) => ({ y: c.m === 11 ? c.y + 1 : c.y, m: c.m === 11 ? 0 : c.m + 1 }))}
                  >
                    <Icon name="chev-right" size={16} />
                  </button>
                </span>
              </div>
              <div className="month-grid">
                {[1, 2, 3, 4, 5, 6, 7].map((w) => (
                  <span className="muted small" key={w}>
                    {AW(`wd${w}`)}
                  </span>
                ))}
                {cells.map((d, i) => {
                  if (d === null) return <span key={i} />;
                  const dayStr = `${cursor.y}-${pad2(cursor.m + 1)}-${pad2(d)}`;
                  const count = eventsOn(d).length;
                  return (
                    <button
                      key={i}
                      className={`chip-toggle${selectedDay === dayStr ? " on" : ""}`}
                      style={dayStr === todayStr ? { fontWeight: 700 } : undefined}
                      onClick={() => setSelectedDay(selectedDay === dayStr ? null : dayStr)}
                    >
                      {d}
                      {count > 0 ? ` ·${count}` : ""}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="card">
              <div className="row-line">
                <h3>{AG("tabCalendar")}</h3>
                <Button
                  label={AG("newEvent")}
                  icon="add"
                  onClick={() =>
                    setEventDraft({
                      id: null,
                      title: "",
                      date: selectedDay ?? todayStr,
                      start: "10:00",
                      end: "11:00",
                      allDay: false,
                      place: "",
                      notes: "",
                      alert: "none",
                    })
                  }
                />
                <span className="row-tight">
                  <Button label={AG("importEvents")} icon="upload" variant="secondary" onClick={() => icsInputRef.current?.click()} />
                  <Button label={AG("exportFile")} icon="download" variant="secondary" onClick={() => void exportAgendaFile("ics")} />
                </span>
              </div>
              {eventDraft && (
                <div>
                  <div className="field">
                    <label htmlFor="agenda-ev-title">{AG("fieldTitle")}</label>
                    <input id="agenda-ev-title" value={eventDraft.title} onChange={(e) => setEventDraft({ ...eventDraft, title: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor="agenda-ev-date">{AG("fieldDate")}</label>
                    <input id="agenda-ev-date" type="date" value={eventDraft.date} onChange={(e) => setEventDraft({ ...eventDraft, date: e.target.value })} />
                  </div>
                  <label className="row-line">
                    <span>{AG("allDay")}</span>
                    <input
                      type="checkbox"
                      checked={eventDraft.allDay}
                      onChange={(e) => setEventDraft({ ...eventDraft, allDay: e.target.checked })}
                    />
                  </label>
                  {!eventDraft.allDay && (
                    <>
                      <div className="field">
                        <label htmlFor="agenda-ev-start">{AG("fieldStart")}</label>
                        <input id="agenda-ev-start" type="time" value={eventDraft.start} onChange={(e) => setEventDraft({ ...eventDraft, start: e.target.value })} />
                      </div>
                      <div className="field">
                        <label htmlFor="agenda-ev-end">{AG("fieldEnd")}</label>
                        <input id="agenda-ev-end" type="time" value={eventDraft.end} onChange={(e) => setEventDraft({ ...eventDraft, end: e.target.value })} />
                      </div>
                    </>
                  )}
                  <div className="field">
                    <label htmlFor="agenda-ev-place">{AG("fieldPlace")}</label>
                    <input id="agenda-ev-place" value={eventDraft.place} onChange={(e) => setEventDraft({ ...eventDraft, place: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor="agenda-ev-notes">{AG("fieldNotes")}</label>
                    <input id="agenda-ev-notes" value={eventDraft.notes} onChange={(e) => setEventDraft({ ...eventDraft, notes: e.target.value })} />
                  </div>
                  <div className="field">
                    <label htmlFor="agenda-ev-alert">{AG("fieldAlert")}</label>
                    <select id="agenda-ev-alert" value={eventDraft.alert} onChange={(e) => setEventDraft({ ...eventDraft, alert: e.target.value })}>
                      <option value="none">{AG("alertNone")}</option>
                      <option value="0">{AG("alertAtStart")}</option>
                      <option value="15">{AG("alert15")}</option>
                      <option value="30">{AG("alert30")}</option>
                      <option value="60">{AG("alert60")}</option>
                      <option value="1440">{AG("alertDay")}</option>
                    </select>
                  </div>
                  <div className="row-tight">
                    <Button label={saving ? P("agendaSaving") : AG("save")} icon="check" loading={saving} disabled={saving} onClick={() => void saveEvent()} />
                    <button onClick={() => setEventDraft(null)}>{AG("cancel")}</button>
                  </div>
                </div>
              )}
              {data !== null && visibleEvents.length === 0 && <p className="muted">{AG("emptyEvents")}</p>}
              {visibleEvents.map((e) => (
                <div key={`${e.id}@${e.startsAt}`} className="row-line">
                  <span>
                    {e.title}
                    <span className="hint-line">
                      {agendaWhen(e.startsAt, e.allDay)}
                      {e.location ? ` · ${e.location}` : ""}
                      {repeatLabel(e.repeatKey) ? ` · ${repeatLabel(e.repeatKey)}` : ""}
                    </span>
                  </span>
                  {!e.occurrence && (
                    <span className="row-tight">
                      <button
                        title={AG("edit")}
                        onClick={() =>
                          setEventDraft({
                            id: e.id,
                            title: e.title,
                            date: agendaDay(e.startsAt),
                            start: agendaTime(e.startsAt),
                            end: agendaTime(e.endsAt),
                            allDay: e.allDay,
                            place: e.location,
                            notes: e.notes,
                            alert: e.alertOffsetMin == null ? "none" : String(e.alertOffsetMin),
                          })
                        }
                      >
                        {AG("edit")}
                      </button>
                      {deleteButton("ev", e.id)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {tab === "contacts" && (
          <div className="card">
            <div className="row-line">
              <h3>{AG("tabContacts")}</h3>
              <input
                value={contactQuery}
                onChange={(e) => setContactQuery(e.target.value)}
                placeholder={AG("searchContacts")}
                aria-label={AG("searchContacts")}
              />
              <Button
                label={AG("newContact")}
                icon="add"
                onClick={() =>
                  setContactDraft({ id: null, name: "", relation: "", month: "", day: "", year: "", phone: "", phoneLabel: "", email: "", emailLabel: "", morePhones: [], moreEmails: [], lead: "0", notes: "" })
                }
              />
              <span className="row-tight">
                <Button label={AG("importContacts")} icon="upload" variant="secondary" onClick={() => vcfInputRef.current?.click()} />
                <Button label={AG("exportFile")} icon="download" variant="secondary" onClick={() => void exportAgendaFile("vcf")} />
              </span>
            </div>
            {contactDraft && (
              <div>
                <div className="field">
                  <label htmlFor="agenda-ct-name">{AG("fieldName")}</label>
                  <input id="agenda-ct-name" value={contactDraft.name} onChange={(e) => setContactDraft({ ...contactDraft, name: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor="agenda-ct-relation">{AG("fieldRelation")}</label>
                  <input id="agenda-ct-relation" value={contactDraft.relation} onChange={(e) => setContactDraft({ ...contactDraft, relation: e.target.value })} />
                </div>
                {/* Auditoría 2026-12-15 (PF17): los tres campos forman un
                    grupo con su título, y la pista de cada uno sale del
                    idioma de la persona (antes «DD/MM/AAAA» en todos). */}
                <div className="field" role="group" aria-labelledby="agenda-ct-birthday">
                  <label id="agenda-ct-birthday">{AG("fieldBirthday")}</label>
                  <span className="row-tight">
                    <input
                      type="number"
                      min={1}
                      max={31}
                      placeholder={AG("birthDay")}
                      aria-label={AG("birthDay")}
                      value={contactDraft.day}
                      onChange={(e) => setContactDraft({ ...contactDraft, day: e.target.value })}
                    />
                    <input
                      type="number"
                      min={1}
                      max={12}
                      placeholder={AG("birthMonth")}
                      aria-label={AG("birthMonth")}
                      value={contactDraft.month}
                      onChange={(e) => setContactDraft({ ...contactDraft, month: e.target.value })}
                    />
                    <input
                      type="number"
                      placeholder={AG("birthYear")}
                      aria-label={AG("birthYear")}
                      value={contactDraft.year}
                      onChange={(e) => setContactDraft({ ...contactDraft, year: e.target.value })}
                    />
                  </span>
                </div>
                <div className="field">
                  <label htmlFor="agenda-ct-phone">{AG("fieldPhone")}</label>
                  <input id="agenda-ct-phone" value={contactDraft.phone} onChange={(e) => setContactDraft({ ...contactDraft, phone: e.target.value })} />
                </div>
                {contactDraft.morePhones.map((n, i) => (
                  <div className="field" key={`more-phone-${i}`}>
                    <label htmlFor={`agenda-ct-phone-x-${i}`}>{AG("fieldPhone")}</label>
                    <input
                      id={`agenda-ct-phone-x-${i}`}
                      value={n}
                      onChange={(e) =>
                        setContactDraft({
                          ...contactDraft,
                          morePhones: contactDraft.morePhones.map((x, j) => (j === i ? e.target.value : x)),
                        })
                      }
                    />
                  </div>
                ))}
                <div>
                  <button
                    onClick={() =>
                      setContactDraft({ ...contactDraft, morePhones: [...contactDraft.morePhones, ""] })
                    }
                  >
                    + {AG("fieldPhone")}
                  </button>
                </div>
                <div className="field">
                  <label htmlFor="agenda-ct-email">{AG("fieldEmail")}</label>
                  <input id="agenda-ct-email" value={contactDraft.email} onChange={(e) => setContactDraft({ ...contactDraft, email: e.target.value })} />
                </div>
                {contactDraft.moreEmails.map((a, i) => (
                  <div className="field" key={`more-email-${i}`}>
                    <label htmlFor={`agenda-ct-email-x-${i}`}>{AG("fieldEmail")}</label>
                    <input
                      id={`agenda-ct-email-x-${i}`}
                      value={a}
                      onChange={(e) =>
                        setContactDraft({
                          ...contactDraft,
                          moreEmails: contactDraft.moreEmails.map((x, j) => (j === i ? e.target.value : x)),
                        })
                      }
                    />
                  </div>
                ))}
                <div>
                  <button
                    onClick={() =>
                      setContactDraft({ ...contactDraft, moreEmails: [...contactDraft.moreEmails, ""] })
                    }
                  >
                    + {AG("fieldEmail")}
                  </button>
                </div>
                <div className="field">
                  <label htmlFor="agenda-ct-lead">{AG("fieldLead")}</label>
                  <input
                    id="agenda-ct-lead"
                    type="number"
                    min={0}
                    max={30}
                    value={contactDraft.lead}
                    onChange={(e) => setContactDraft({ ...contactDraft, lead: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="agenda-ct-notes">{AG("fieldNotes")}</label>
                  <input id="agenda-ct-notes" value={contactDraft.notes} onChange={(e) => setContactDraft({ ...contactDraft, notes: e.target.value })} />
                </div>
                <div className="row-tight">
                  <Button label={saving ? P("agendaSaving") : AG("save")} icon="check" loading={saving} disabled={saving} onClick={() => void saveContact()} />
                  <button onClick={() => setContactDraft(null)}>{AG("cancel")}</button>
                </div>
              </div>
            )}
            {data !== null && contacts.length === 0 && <p className="muted">{AG("emptyContacts")}</p>}
            {shownContacts.map((c) => (
              <div key={c.id} className="row-line">
                <span>
                  {c.name}
                  <span className="hint-line">
                    {c.relation ? `${c.relation} · ` : ""}
                    {c.birthdayMonth != null && c.birthdayDay != null
                      ? fill(AG("birthdayLine"), {
                          date: `${c.birthdayYear != null ? `${c.birthdayYear}-` : ""}${pad2(c.birthdayMonth)}-${pad2(c.birthdayDay)}`,
                        })
                      : ""}
                    {c.nextNoticeAt != null ? ` · ${fill(AG("nextNotice"), { date: agendaDay(c.nextNoticeAt) })}` : ""}
                    {c.birthdayMonth === 2 && c.birthdayDay === 29 ? (
                      <span className="block">{AG("birthdayLeapNote")}</span>
                    ) : null}
                  </span>
                </span>
                <span className="row-tight">
                  <button title={AG("edit")} onClick={() => setContactDraft(contactToDraft(c))}>
                    {AG("edit")}
                  </button>
                  {deleteButton("ct", c.id)}
                </span>
              </div>
            ))}
          </div>
        )}

        {tab === "notices" && (
          <div className="card">
            {(() => {
              const notices = data?.notices ?? [];
              const fmtTime = (ms: number) => {
                const d = new Date(ms);
                const p = (n: number) => String(n).padStart(2, "0");
                return `${p(d.getHours())}:${p(d.getMinutes())}`;
              };
              const ageText = (ms: number) => {
                const diff = Date.now() - ms;
                if (diff < 60 * 60_000) return NV("ageMinutes").replace("{count}", String(Math.max(1, Math.floor(diff / 60_000))));
                if (diff < 24 * 3600_000) return NV("ageHours").replace("{count}", String(Math.floor(diff / 3600_000)));
                return NV("ageDays").replace("{count}", String(Math.floor(diff / (24 * 3600_000))));
              };
              const waiting = notices.filter((n) => n.state === "fired" || n.state === "missed");
              const upcoming = notices.filter((n) => n.state === "armed" || n.state === "snoozed");
              const kindLabel = (k: string) => ND(`${k}Title`);
              const row = (n: AgendaNoticeRow) => (
                <div key={n.id} className="row-line row-top">
                  <div className="flex-1">
                    <div>
                      <strong>{kindLabel(n.kind)}</strong>
                      {n.text ? <span>{` · ${n.text}`}</span> : null}
                    </div>
                    <div className="muted">
                      {n.state === "missed" && (
                        <span>{`${NV("lateLine").replace("{time}", fmtTime(n.nextFireAt))} · ${ageText(n.nextFireAt)}`}</span>
                      )}
                      {n.state === "fired" && (
                        <span>{NV("firedLine").replace("{time}", fmtTime(n.lastFiredAt ?? n.nextFireAt))}</span>
                      )}
                      {n.kind === "timer" && n.state === "armed" && (
                        <span>{NV("endsLine").replace("{time}", fmtTime(n.endsAt ?? n.nextFireAt))}</span>
                      )}
                      {n.kind !== "timer" && n.state === "armed" && (
                        <span>{NV("firesLine").replace("{time}", fmtTime(n.nextFireAt))}</span>
                      )}
                      {n.kind === "timer" && n.state === "snoozed" && <span>{NV("paused")}</span>}
                      {n.kind !== "timer" && n.state === "snoozed" && (
                        <span>{NV("snoozedUntil").replace("{time}", fmtTime(n.snoozeUntil ?? n.nextFireAt))}</span>
                      )}
                      {n.pending ? <span>{` · ${NV("pendingLocked")}`}</span> : null}
                      {n.snoozeCount === 1 ? <span>{` · ${NV("snoozedOnce")}`}</span> : null}
                      {n.snoozeCount > 1 ? (
                        <span>{` · ${NV("snoozedTimes").replace("{count}", String(n.snoozeCount))}`}</span>
                      ) : null}
                    </div>
                    {snoozeFor === n.id && (
                      <div className="row-tight notice-actions">
                        <button className="chip-toggle" onClick={() => void actOnNotice({ id: n.id, action: "snooze", snoozeMinutes: 10 })}>
                          {NV("snooze10")}
                        </button>
                        <button className="chip-toggle" onClick={() => void actOnNotice({ id: n.id, action: "snooze", snoozeMinutes: 60 })}>
                          {NV("snooze60")}
                        </button>
                        <button
                          className="chip-toggle"
                          onClick={() => {
                            const t = new Date(n.nextFireAt);
                            t.setDate(t.getDate() + 1);
                            void actOnNotice({ id: n.id, action: "snooze", at: t.getTime() });
                          }}
                        >
                          {NV("snoozeTomorrow")}
                        </button>
                      </div>
                    )}
                  </div>
                  <span className="row-tight">
                    {n.kind === "timer" ? (
                      <>
                        {n.state === "armed" && (
                          <button className="chip-toggle" onClick={() => void actOnNotice({ id: n.id, action: "timer-pause" })}>
                            {NV("pause")}
                          </button>
                        )}
                        {n.state === "snoozed" && (
                          <button className="chip-toggle" onClick={() => void actOnNotice({ id: n.id, action: "timer-resume" })}>
                            {NV("resume")}
                          </button>
                        )}
                        <button className="chip-toggle" onClick={() => void actOnNotice({ id: n.id, action: "discard" })}>
                          {NV("discard")}
                        </button>
                      </>
                    ) : (
                      <>
                        {(n.state === "fired" || n.state === "missed" || n.state === "snoozed") && (
                          <button className="chip-toggle" onClick={() => setSnoozeFor(snoozeFor === n.id ? null : n.id)}>
                            {NV("snooze")}
                          </button>
                        )}
                        {!(n.state === "armed" && n.repeat) && (
                          <button className="chip-toggle" onClick={() => void actOnNotice({ id: n.id, action: "done" })}>
                            {NV("done")}
                          </button>
                        )}
                      </>
                    )}
                  </span>
                </div>
              );
              if (data !== null && notices.length === 0) return <p>{NV("empty")}</p>;
              return (
                <>
                  {waiting.length > 0 && (
                    <>
                      <h3>{NV("waiting")}</h3>
                      {waiting.map(row)}
                    </>
                  )}
                  {upcoming.length > 0 && (
                    <>
                      <h3>{NV("upcoming")}</h3>
                      {upcoming.map(row)}
                    </>
                  )}
                </>
              );
            })()}
          </div>
        )}
      </div>
    </div>
  );
}
