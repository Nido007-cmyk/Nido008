/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * a11yNames.contract.test.ts — los patrones B y C de
 * F-25 (accesibilidad) como contrato sobre la fuente,
 * en la forma de la casa: el escáner del censo
 * convertido en batería. Cobra la asociación entre
 * rótulo y control, no el gesto; su fragilidad queda
 * declarada aquí como en los contratos vecinos (lee
 * las fuentes con apertura de etiquetas tolerante a
 * `>` dentro de expresiones JSX y a comillas).
 *
 * El defecto: 51 asientos de rótulo+control no asocian
 * su rótulo con su control (contenedores `.field` con
 * el rótulo en un `<span>` o en una `<label>` sin
 * `htmlFor`, y filas `.row-line` que son un `<div>`),
 * así que un lector de pantalla oye «campo de
 * contraseña» y «casilla» sin saber de qué son.
 *
 * Nombre programático vale: el control lleva
 * `aria-label` o `aria-labelledby`, o su `id` lo cobra
 * algún `htmlFor` del fichero, o el contenedor es un
 * `<label>` o un `<label>` lo envuelve.
 *
 * Lo que cobra, caso a caso:
 *   · Un caso por superficie (8): AgendaView,
 *     VaultGate, VaultBackupCard, VaultWipeCard,
 *     SettingsView, VoiceSection, MemoryView y
 *     EvaluationView — cero controles visibles dentro
 *     de `.field`/`.row-line` sin nombre. El de
 *     EvaluationView cobra también la perilla del
 *     enrutado adaptativo, cuya envoltura es de la
 *     tanda de F-20 y no de esta (§2.2 de la apertura):
 *     su verde completo espera a las dos tandas, y su
 *     rojo residual mientras tanto tiene nombre y sede
 *     (la fila de `evalAdaptiveLabel`), no es un rojo
 *     nuevo ni deja esta tanda incompleta.
 *   · Dos guardas que nacen verdes: ScheduledTasksCard
 *     entera y las asociaciones de Emergencias, la
 *     forma buena que la migración extiende.
 *   · El techo global: los controles sin nombre fuera
 *     de patrón en App.tsx. Eran 8 (el compositor, la
 *     paleta, la búsqueda global, el plan de
 *     investigación, el editor de respuesta, el buscador
 *     según contenedor y las dos contraseñas de la
 *     puerta); la revisión senior del 2026-12-08 les dio
 *     aria-label a los 8 y el techo bajó a 0. Que la
 *     clase reaparezca por cualquier puerta es el fallo
 *     que esta guarda caza.
 *   · La guarda de duplicados: ningún `id` de control
 *     se repite en el fichero, la propiedad que hace
 *     seguros los ids literales de la forma B1.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readAppSource } from "../src/App/appSource.testkit.js";

const appSrc = readAppSource();
const tasksSrc = readFileSync(
  fileURLToPath(new URL("../src/App/ScheduledTasksCard.tsx", import.meta.url)),
  "utf8",
);
const nidoPanelSrc = readFileSync(
  fileURLToPath(new URL("../src/App/NidoPanel.tsx", import.meta.url)),
  "utf8",
);

/* ---------- el escáner ---------- */

type Tag = {
  closing: boolean;
  name: string;
  attrs: string;
  selfClosing: boolean;
  start: number;
};

/** Etiquetas de la fuente, tolerante a `>` en expresiones y comillas. */
function tokenize(src: string): Tag[] {
  const tags: Tag[] = [];
  let i = 0;
  while (i < src.length) {
    const lt = src.indexOf("<", i);
    if (lt < 0) break;
    const next = src[lt + 1];
    if (!next || !/[A-Za-z/]/.test(next)) {
      i = lt + 1;
      continue;
    }
    let j = lt + 1;
    let depth = 0;
    let quote = "";
    while (j < src.length) {
      const c = src[j];
      if (quote) {
        if (c === quote && src[j - 1] !== "\\") quote = "";
      } else if (c === '"' || c === "'" || c === "`") quote = c;
      else if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
      j++;
    }
    const raw = src.slice(lt, j + 1);
    const m = raw.match(/^<\s*(\/?)\s*([A-Za-z][A-Za-z0-9.]*)/);
    if (m) {
      tags.push({
        closing: m[1] === "/",
        name: m[2],
        attrs: raw,
        selfClosing: /\/\s*>$/.test(raw),
        start: lt,
      });
    }
    i = j + 1;
  }
  return tags;
}

function classTokens(attrs: string): string[] {
  const m =
    attrs.match(/className\s*=\s*"([^"]*)"/) ??
    attrs.match(/className\s*=\s*'([^']*)'/) ??
    attrs.match(/className\s*=\s*\{\s*`([^`]*)`\s*\}/);
  return m ? m[1].split(/\s+/).filter(Boolean) : [];
}

/** La forma comparable de un id o htmlFor: literal o plantilla. */
function idPattern(attrs: string, attr: "id" | "htmlFor"): string | null {
  const lit = attrs.match(new RegExp(`[\\s]${attr}\\s*=\\s*"([^"]*)"`));
  if (lit) return lit[1];
  const tpl = attrs.match(new RegExp(`[\\s]${attr}\\s*=\\s*\\{\\s*\`([^\`]*)\`\\s*\\}`));
  if (tpl) return tpl[1].replace(/\$\{[^}]*\}/g, "{}");
  return null;
}

type Control = {
  desc: string;
  inPattern: boolean;
  named: boolean;
};

const VOID = new Set(["input", "br", "img", "hr", "meta", "link"]);
const CONTROLS = new Set(["input", "select", "textarea"]);

/** Los controles de una fuente, con su patrón y su nombre. */
function scanControls(src: string, htmlFors: Set<string>): Control[] {
  const controls: Control[] = [];
  const stack: { name: string; classes: string[] }[] = [];
  for (const tag of tokenize(src)) {
    if (tag.closing) {
      // Cierre tolerante: desenrolla hasta el nombre que casa.
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k].name === tag.name) {
          stack.length = k;
          break;
        }
      }
      continue;
    }
    if (CONTROLS.has(tag.name)) {
      const type = tag.attrs.match(/type\s*=\s*"([^"]*)"/)?.[1] ?? "";
      // Visibles: el censo contó controles visibles. Un
      // `type="file"` no lo es en esta app: vive oculto
      // tras su botón, que es quien lleva el nombre.
      if (type !== "hidden" && type !== "file") {
        const containerAt = (() => {
          for (let k = stack.length - 1; k >= 0; k--) {
            if (stack[k].classes.includes("field") || stack[k].classes.includes("row-line")) return k;
          }
          return -1;
        })();
        const id = idPattern(tag.attrs, "id");
        const wrappedByLabel = stack.some((el) => el.name === "label");
        const named =
          /\saria-label\s*=/.test(tag.attrs) ||
          /\saria-labelledby\s*=/.test(tag.attrs) ||
          (id !== null && htmlFors.has(id)) ||
          wrappedByLabel;
        controls.push({
          desc: `${tag.name}${type ? `[type=${type}]` : ""}${id ? `#${id}` : ""} @${tag.start}`,
          inPattern: containerAt >= 0,
          named,
        });
      }
    }
    if (!tag.selfClosing && !VOID.has(tag.name)) {
      stack.push({ name: tag.name, classes: classTokens(tag.attrs) });
    }
  }
  return controls;
}

/** Los htmlFor del fichero, literales y plantillas comparables. */
function htmlForSet(src: string): Set<string> {
  const set = new Set<string>();
  for (const tag of tokenize(src)) {
    const v = idPattern(tag.attrs, "htmlFor");
    if (v !== null) set.add(v);
  }
  return set;
}

/** La región entre dos anclas de la fuente. */
function region(src: string, from: string, to: string): string {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a + from.length);
  expect(a).toBeGreaterThanOrEqual(0);
  expect(b).toBeGreaterThan(a);
  return src.slice(a, b);
}

const appHtmlFors = htmlForSet(appSrc);
const tasksHtmlFors = htmlForSet(tasksSrc);

function unnamedInPattern(src: string, htmlFors: Set<string>): string[] {
  return scanControls(src, htmlFors)
    .filter((c) => c.inPattern && !c.named)
    .map((c) => c.desc);
}

const SURFACES: { name: string; from: string; to: string }[] = [
  { name: "VaultGate", from: "function VaultGate(", to: "function LockedEmergencyView(" },
  { name: "AgendaView", from: "function AgendaView(", to: "function MemoryView(" },
  { name: "VaultBackupCard", from: "function VaultBackupCard(", to: "function VaultWipeCard(" },
  { name: "VaultWipeCard", from: "function VaultWipeCard(", to: "function AgentHistory(" },
  { name: "SettingsView", from: "function SettingsView(", to: "function DocumentsCard(" },
  { name: "VoiceSection", from: "function VoiceSection(", to: "function VaultBackupCard(" },
  { name: "MemoryView", from: "function MemoryView(", to: "function VoiceSection(" },
  { name: "EvaluationView", from: "function EvaluationView(", to: "function AboutTab(" },
];

describe("F-25 · patrones B y C: los rótulos asociados, por superficie", () => {
  for (const s of SURFACES) {
    it(`superficie ${s.name} · cero controles en patrón sin nombre`, () => {
      expect(unnamedInPattern(region(appSrc, s.from, s.to), appHtmlFors)).toEqual([]);
    });
  }

  it("guarda · ScheduledTasksCard entera, la forma B4 viva", () => {
    expect(unnamedInPattern(tasksSrc, tasksHtmlFors)).toEqual([]);
  });

  it("guarda · el panel de Mensajes NIDO: ningún control sin nombre", () => {
    const controls = scanControls(nidoPanelSrc, htmlForSet(nidoPanelSrc));
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.filter((c) => !c.named).map((c) => c.desc)).toEqual([]);
  });

  it("guarda · Emergencias, la forma buena que B1 extiende", () => {
    const reg = region(appSrc, "function EmergencyView(", "function useReading(");
    expect(unnamedInPattern(reg, appHtmlFors)).toEqual([]);
  });

  it("techo global · ningún control sin nombre fuera de patrón (techo bajado de 8 a 0)", () => {
    const loose = scanControls(appSrc, appHtmlFors).filter((c) => !c.inPattern && !c.named);
    expect(loose.map((c) => c.desc)).toEqual([]);
  });

  it("guarda de duplicados · ningún id de control se repite en App.tsx", () => {
    const ids: string[] = [];
    for (const tag of tokenize(appSrc)) {
      if (CONTROLS.has(tag.name)) {
        const id = idPattern(tag.attrs, "id");
        if (id !== null) ids.push(id);
      }
    }
    expect(ids.filter((v, i) => ids.indexOf(v) !== i)).toEqual([]);
  });
});
