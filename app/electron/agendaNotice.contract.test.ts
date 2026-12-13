/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * T-UI-C · UI-12 — la Agenda nombra sus fallos.
 *
 * La forma es la de la casa para las superficies del
 * renderizador (`panelFocus.contract`, `chatWiring.
 * contract`: PC no tiene arnés de componentes, cero
 * .test.tsx y sin jsdom; los cargos de vista se cobran
 * como contratos sobre la fuente, con su fragilidad
 * declarada: cobran la cadena, no el gesto en vivo, que
 * firma RC-UI-C en la pasada final sobre el paquete
 * instalado).
 *
 * Los casos:
 *  1. Guardar (evento o contacto): si la respuesta no
 *     es `ok`, la vista deja la nota de guardar con su
 *     clave, pintada en la forma de la nota de
 *     documentos de la Biblioteca; la letra es la
 *     fijada en la prep, al carácter, en los tres
 *     idiomas.
 *  2. Borrar: el mismo desenlace con la nota de
 *     borrar y su letra ×3.
 *  3. Actuar sobre un aviso: la hoja de posponer NO se
 *     cierra antes de la llamada (el cierre va tras el
 *     desenlace, en la rama de éxito) y el fallo deja
 *     la nota del aviso con su letra ×3.
 *
 * Nacimiento sin la cura: los cuatro gestos actúan
 * solo cuando la respuesta es `ok`, en silencio, y
 * `actOnNotice` cierra la hoja antes de llamar y no
 * mira el resultado; no existe nota de Agenda ni
 * ninguna de las tres claves en los locales.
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

const window_ = (marker: string, length: number): string => {
  const i = appSource.indexOf(marker);
  expect(i, `ancla no encontrada: ${marker}`).toBeGreaterThanOrEqual(0);
  return appSource.slice(i, i + length);
};

const pcSurface = (lang: string): Record<string, string> =>
  locales[lang]["pcSurface"] as Record<string, string>;

const LETTERS: Record<string, Record<string, string>> = {
  agendaSaveFailed: {
    es: "No se pudo guardar. Nada cambió; inténtalo de nuevo.",
    en: "It could not be saved. Nothing changed; try again.",
    pt: "Não foi possível salvar. Nada mudou; tente de novo.",
  },
  agendaDeleteFailed: {
    es: "No se pudo borrar. Sigue como estaba.",
    en: "It could not be deleted. It stays as it was.",
    pt: "Não foi possível apagar. Continua como estava.",
  },
  agendaNoticeFailed: {
    es: "No se pudo hacer eso con el aviso. El aviso sigue como estaba.",
    en: "That could not be done with the notice. The notice stays as it was.",
    pt: "Não foi possível fazer isso com o aviso. O aviso continua como estava.",
  },
};

const expectLetters = (key: string) => {
  for (const lang of ["es", "en", "pt"]) {
    expect(pcSurface(lang)[key], `${key} en ${lang}`).toBe(LETTERS[key][lang]);
  }
};

describe("T-UI-C · UI-12 — la Agenda nombra sus fallos", () => {
  it("caso 1 · guardar un evento o un contacto: el fallo deja la nota de guardar, pintada en la forma de la Biblioteca, con su letra ×3", () => {
    const saveEvent = window_("const saveEvent = async () => {", 1500);
    const saveContact = window_("const saveContact = async () => {", 1700);
    expect(saveEvent).toContain('setAgendaNote(P("agendaSaveFailed"))');
    expect(saveContact).toContain('setAgendaNote(P("agendaSaveFailed"))');
    expect(appSource).toContain("const [agendaNote, setAgendaNote]");
    expect(appSource).toContain(
      '{agendaNote && <p className="muted">{agendaNote}</p>}',
    );
    expectLetters("agendaSaveFailed");
  });

  it("caso 2 · borrar: el fallo deja la nota de borrar, con su letra ×3", () => {
    const remove = window_(
      'const remove = async (kind: "ev" | "ct", id: string) => {',
      500,
    );
    expect(remove).toContain('setAgendaNote(P("agendaDeleteFailed"))');
    expectLetters("agendaDeleteFailed");
  });

  it("caso 3 · actuar sobre un aviso: la hoja no se cierra antes de la llamada y el fallo deja la nota del aviso, con su letra ×3", () => {
    const act = window_("const actOnNotice = async (args:", 700);
    const call = act.indexOf("window.nido.noticeAct(args)");
    const close = act.indexOf("setSnoozeFor(null)");
    expect(call).toBeGreaterThanOrEqual(0);
    expect(close, "el cierre de la hoja va tras la llamada").toBeGreaterThan(
      call,
    );
    expect(act).toContain('setAgendaNote(P("agendaNoticeFailed"))');
    expectLetters("agendaNoticeFailed");
  });
});
