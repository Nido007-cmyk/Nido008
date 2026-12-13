/**
 * UI B · el contrato transversal de la tanda: recientes
 * agrupados y sellos de turno (UI-2/UI-8), el título en
 * la cabecera del chat (UI-3), el buscador de Memoria
 * (UI-7), el hallazgo en la búsqueda global (UI-9) y el
 * aterrizaje del buscador de Ajustes (UI-10). Los
 * módulos puros cobran su conducta en sus baterías
 * propias; este contrato cobra el cableado en la
 * superficie, en la forma de la casa.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";

const appSrc = readAppSource();
const cssSrc = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
const searchSrc = readFileSync(
  new URL("../src/App/settingsSearch.ts", import.meta.url),
  "utf8",
);

function cut(src: string, from: string, to: string): string {
  const a = src.indexOf(from);
  expect(a, `ancla no encontrada: ${from}`).toBeGreaterThanOrEqual(0);
  const b = to === "" ? -1 : indexOfTopLevel(src, to, a + from.length);
  return src.slice(a, b === -1 ? undefined : b);
}
const count = (haystack: string, needle: string): number =>
  haystack.split(needle).length - 1;

const sidebar = () => cut(appSrc, "function Sidebar(", "\nconst TurnRow");
const turnRow = () =>
  cut(appSrc, "const TurnRow = React.memo(function TurnRow(", "\nfunction ChatView(");
const chatView = () => cut(appSrc, "function ChatView(", "\nfunction ");
const globalSearch = () => cut(appSrc, "function GlobalSearch(", "\nfunction ");
const memoryView = () => cut(appSrc, "function MemoryView(", "\nfunction ");
const settingsView = () => cut(appSrc, "function SettingsView(", "\nfunction ");

describe("UI B · UI-2/UI-8/UI-3 · recientes, sellos y título", () => {
  it("UI-2: los recientes se pintan agrupados por el módulo, con la tabla de meses de la clave, y la rodaja ISO desaparece (R)", () => {
    const s = sidebar();
    expect(s).toContain("recentGroup(");
    expect(s).toContain("recentStamp(");
    expect(s).toContain('className="recents-group"');
    expect(s).toContain('P("recentMonths")');
    expect(s).toContain('P("recentGroupToday")');
    expect(s).toContain('P("recentGroupYesterday")');
    expect(s).toContain('P("recentGroupEarlier")');
    expect(appSrc).not.toContain("c.updatedAt.slice(0, 10)");
  });

  it("UI-8: la fila del turno enseña su sello al final de los metadatos y la burbuja de la persona lo lleva solo en su title; los meses bajan por prop (R)", () => {
    const row = turnRow();
    expect(row).toContain('className="turn-time"');
    expect(row).toContain("turnStamp(t.at, months");
    expect(row).toContain("title={turnStamp(t.at, months");
    expect(chatView()).toContain("months={months}");
  });

  it("UI-3: la cabecera del chat abre con el título de la conversación abierta, con su sucedáneo y el título entero en su title (R)", () => {
    const chat = chatView();
    expect(chat).toContain('className="chat-title"');
    expect(chat).toContain('title={conv.title || P("untitledChat")}');
    expect(chat).toContain('{conv.title || P("untitledChat")}');
  });

  it("UI-3 (CSS): el título del chat es una línea con elipsis (R)", () => {
    const rule = cut(cssSrc, ".chat-title {", "}");
    expect(rule).toContain("white-space: nowrap");
    expect(rule).toContain("overflow: hidden");
    expect(rule).toContain("text-overflow: ellipsis");
  });
});

describe("UI B · UI-7/UI-9 · las búsquedas de la persona", () => {
  it("UI-7: la vista de Memoria busca por el módulo puro, con su campo y su vacío nombrados, y los aciertos se etiquetan por su clase (R)", () => {
    const mem = memoryView();
    expect(mem).toContain("filterMemoryRows(");
    expect(mem).toContain('MM("searchPlaceholder")');
    expect(mem).toContain('MM("searchEmpty")');
    expect(mem).toContain("tabs.${hit.kind}");
    expect(mem).toContain("deleteButton(hit.kind, hit.row.id)");
  });

  it("UI-9: la búsqueda global pinta el fragmento del módulo con la coincidencia en fuerte (R)", () => {
    const gs = globalSearch();
    expect(gs).toContain("snippetAround(");
    expect(gs).toContain("<strong>");
    expect(gs).not.toContain("text.slice(0, 90)");
  });
});

describe("UI B · UI-10 · el aterrizaje en Ajustes", () => {
  it("UI-10: cada tarjeta gobernada pinta su lista de anclas y el módulo del buscador gana el resolvedor de aterrizaje (R)", () => {
    expect(count(appSrc, "data-search-anchor=")).toBeGreaterThanOrEqual(15);
    expect(searchSrc).toContain("export function settingsSearchLanding");
    expect(appSrc).toContain("settingsSearchLanding(");
  });

  it("UI-10: el efecto de aterrizaje desplaza a la tarjeta y la marca un instante, suave salvo movimiento reducido, y la CSS pinta la marca (R)", () => {
    const sv = settingsView();
    expect(sv).toContain("scrollIntoView");
    expect(sv).toContain("search-hit");
    expect(sv).toContain("prefers-reduced-motion");
    const rule = cut(cssSrc, ".search-hit {", "}");
    expect(rule.length).toBeGreaterThan(0);
  });
});
