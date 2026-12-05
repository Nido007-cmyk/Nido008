/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * prensa.ts — Press: la conversación compuesta como
 * documento imprimible. Pieza nacida en PC, desde cero
 * (la especificación de la reserva, PREP-SUPERFICIE-PRESS):
 * un módulo puro que recibe el mismo DTO de la
 * exportación de hoy (extendido con las fuentes de cada
 * respuesta) y devuelve el modelo del documento, su HTML
 * y las opciones de impresión. El proceso principal solo
 * renderiza ese HTML con printToPDF, dialoga y mueve
 * ficheros: la forma no vive en la carcasa.
 *
 * La maquetación firmada: cuerpo a 12 pt, interlineado
 * 1,15, 6 pt de hueco entre párrafos (los ítems de lista
 * no lo llevan), página A4 con márgenes de 40 pt y pie
 * con el título y la numeración en el idioma de la
 * interfaz. El partido del texto parte por líneas en
 * blanco y cierra los bloques de lista cuyos ítems
 * vienen separados por líneas en blanco, como los
 * escriben los modelos; los saltos simples dentro del
 * párrafo se conservan. Las caras son las genéricas de
 * CSS, que Chromium resuelve con las fuentes que la
 * computadora ya trae: ninguna fuente se descarga y el
 * documento compuesto no contiene ninguna referencia
 * externa. Componer no muta la conversación de origen:
 * el DTO solo se lee.
 */

import { cleanCitations } from "../services/citations.js";
import { exportFileSlug } from "./exportacion.js";

export type PressFace = "serif" | "sans" | "mono";
export type PressLang = "es" | "en" | "pt";

export interface PressMessage {
  role: string;
  text: string;
  /** Los títulos de las fuentes de la respuesta, en su orden. */
  sources?: string[];
}

export interface PressConversation {
  title: string;
  messages: PressMessage[];
}

export interface PressLabels {
  user: string;
  assistant: string;
  sources: string;
}

export type PressBlock =
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[]; ordered: boolean };

export interface PressDocumentMessage {
  role: string;
  label: string;
  blocks: PressBlock[];
  /** El bloque de fuentes de la respuesta (vacío si no trae). */
  sources: string[];
}

export interface PressPrintOptions {
  pageSize: "A4";
  margins: { top: number; bottom: number; left: number; right: number };
  displayHeaderFooter: true;
  headerTemplate: string;
  footerTemplate: string;
  printBackground: boolean;
}

export interface PressDocument {
  title: string;
  face: PressFace;
  messages: PressDocumentMessage[];
  html: string;
  printOptions: PressPrintOptions;
  defaultName: string;
}

const FACE_STACKS: Record<PressFace, string> = {
  serif: 'Georgia, "Times New Roman", serif',
  sans: 'system-ui, "Segoe UI", sans-serif',
  mono: 'Consolas, "Courier New", monospace',
};

const PAGE_NUMBER_WORD: Record<PressLang, (n: string, m: string) => string> = {
  es: (n, m) => `Página ${n} de ${m}`,
  en: (n, m) => `Page ${n} of ${m}`,
  pt: (n, m) => `Página ${n} de ${m}`,
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const BULLET_ITEM_RE = /^[-•*]\s+/;
const NUMBER_ITEM_RE = /^\d{1,3}[.)]\s+/;

function itemOf(line: string): { text: string; ordered: boolean } | null {
  if (BULLET_ITEM_RE.test(line)) return { text: line.replace(BULLET_ITEM_RE, ""), ordered: false };
  if (NUMBER_ITEM_RE.test(line)) return { text: line.replace(NUMBER_ITEM_RE, ""), ordered: true };
  return null;
}

/**
 * El partido: parte por líneas en blanco y cierra los
 * bloques de lista cuyos ítems vienen separados por
 * líneas en blanco. Los blancos múltiples y los bordes
 * colapsan; los saltos simples se conservan.
 */
export function splitPressBlocks(text: string): PressBlock[] {
  const blocks: PressBlock[] = [];
  const chunks = text
    .split(/\n[ \t]*\n/)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
  for (const chunk of chunks) {
    const lines = chunk
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    const items = lines.map(itemOf);
    if (lines.length > 0 && items.every((i) => i !== null)) {
      const texts = items.map((i) => i!.text);
      const ordered = items.every((i) => i!.ordered);
      const last = blocks[blocks.length - 1];
      if (last && last.kind === "list" && last.ordered === ordered) {
        last.items.push(...texts);
      } else {
        // Una lista de viñetas y una numerada no se funden:
        // cada una cierra en su propio bloque.
        blocks.push({ kind: "list", items: texts, ordered });
      }
    } else {
      blocks.push({ kind: "paragraph", text: chunk });
    }
  }
  return blocks;
}

/**
 * La plantilla del pie: una regla ligera, el título a la
 * izquierda y la numeración a 7,5 pt en el idioma de la
 * interfaz. Viaja en la plantilla de printToPDF, no en el
 * cuerpo: ninguna página lo pierde.
 */
export function pressFooterTemplate(lang: PressLang, title: string): string {
  const numbering = PAGE_NUMBER_WORD[lang](
    '<span class="pageNumber"></span>',
    '<span class="totalPages"></span>',
  );
  return (
    `<div style="width: 100%; font-size: 7.5pt; margin: 0 40pt; ` +
    `padding-top: 4pt; border-top: 0.5pt solid #bbbbbb; color: #444444;">` +
    `<span style="float: left;">${escapeHtml(title)}</span>` +
    `<span style="float: right;">${numbering}</span></div>`
  );
}

function pressCss(face: PressFace): string {
  return [
    `body { font-family: ${FACE_STACKS[face]}; font-size: 12pt; line-height: 1.15; margin: 0; color: #000000; }`,
    `h1 { font-size: 16pt; margin: 0 0 12pt 0; }`,
    `p { margin: 0 0 6pt 0; }`,
    `p.role { font-weight: bold; }`,
    `ul, ol { margin: 0 0 6pt 0; padding-left: 18pt; }`,
    `li { margin: 0; }`,
  ].join("\n");
}

function blockToHtml(block: PressBlock): string {
  if (block.kind === "list") {
    const tag = block.ordered ? "ol" : "ul";
    return `<${tag}>${block.items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</${tag}>`;
  }
  return `<p>${escapeHtml(block.text).replace(/\n/g, "<br>")}</p>`;
}

export function composePressDocument(
  conv: PressConversation,
  opts: { face: PressFace; lang: PressLang; labels: PressLabels },
): PressDocument {
  const face = opts.face;
  const messages: PressDocumentMessage[] = conv.messages.map((m) => {
    const sources = m.sources ? [...m.sources] : [];
    // Sin fuentes, ningún marcador de cita queda colgando;
    // con fuentes, los marcadores válidos se quedan y los
    // inventados caen, por la limpieza de la casa.
    const text =
      m.role === "user" ? m.text : cleanCitations(m.text, sources.length);
    return {
      role: m.role,
      label: m.role === "user" ? opts.labels.user : opts.labels.assistant,
      blocks: splitPressBlocks(text),
      sources,
    };
  });

  const parts: string[] = [`<h1>${escapeHtml(conv.title)}</h1>`];
  for (const m of messages) {
    parts.push(`<p class="role">${escapeHtml(m.label)}</p>`);
    for (const b of m.blocks) parts.push(blockToHtml(b));
    if (m.sources.length > 0) {
      const lines = m.sources.map((t, i) => `[${i + 1}] ${escapeHtml(t)}`);
      parts.push(
        `<p class="sources">${escapeHtml(opts.labels.sources)}:<br>${lines.join("<br>")}</p>`,
      );
    }
  }

  const footerTemplate = pressFooterTemplate(opts.lang, conv.title);
  const html =
    `<!DOCTYPE html><html><head><meta charset="utf-8">` +
    `<style>${pressCss(face)}</style></head><body>${parts.join("")}</body></html>`;

  return {
    title: conv.title,
    face,
    messages,
    html,
    printOptions: {
      pageSize: "A4",
      margins: { top: 40 / 72, bottom: 40 / 72, left: 40 / 72, right: 40 / 72 },
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate,
      printBackground: true,
    },
    defaultName: `${exportFileSlug(conv.title)}.pdf`,
  };
}
