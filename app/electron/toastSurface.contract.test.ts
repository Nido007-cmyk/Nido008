/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI B · B1 (paso 17) — UI-5: los contratos de la
 * superficie del toast con deshacer (§8.3 de DISENO-PC),
 * cobrados sobre la fuente y la hoja de estilos (la
 * forma de la casa para el renderizador, que no tiene
 * arnés DOM: `modelsSurface.contract.test.ts`).
 *
 * Gobierno: estudios/PREP-UI-TANDAS.md §B·UI-5
 * (nacimiento firmado: +5 casos, 4R/1V, en este fichero;
 * los otros +8 de la pieza viven en
 * `conversationDeleteUndoWiring.test.ts`).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";

const appSrc = readAppSource();
const cssSrc = readFileSync(
  path.join(process.cwd(), "app", "src", "index.css"),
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

const sidebar = cut(appSrc, "function Sidebar(", "\nfunction ");
const exportControl = cut(appSrc, "function ExportControl(", "\nfunction ");
const researchExtras = cut(appSrc, "function ResearchTurnExtras(", "\nfunction ");
const libraryDocs = cut(appSrc, "function LibraryDocsSection(", "\nfunction ");
const agendaView = cut(appSrc, "function AgendaView(", "\nfunction ");
const aboutTab = cut(appSrc, "function AboutTab(", "\nfunction ");
const chatView = cut(appSrc, "function ChatView(", "\nfunction ");

describe("UI B · UI-5 · contratos del toast con deshacer", () => {
  it("la región del toast existe una sola vez y su estado vive en la raíz (R)", () => {
    // El anfitrión se pinta una vez, en la raíz de App,
    // con su región de estado; el contexto se provee en
    // la raíz y ningún componente declara el suyo.
    expect(count(appSrc, "<ToastHost")).toBe(1);
    expect(count(appSrc, "function ToastHost")).toBe(1);
    const host = cut(appSrc, "function ToastHost", "\nfunction ");
    expect(host).toContain('className="toast"');
    expect(host).toContain('role="status"');
    expect(appSrc).toContain("ToastContext.Provider");
    expect(count(appSrc, "= createContext")).toBe(1);
    expect(appSrc).toContain("const [toast, setToast] = useState");
    // El descarte es un botón de verdad con su etiqueta.
    expect(host).toContain('P("toastDismiss")');
    expect(host).toContain("aria-label");
  });

  it("el borrado de recientes pasa por el pendiente y la acción del toast deshace (R)", () => {
    // La fila ya no llama al canal inmediato: pide el
    // pendiente y, si el principal lo cobra, avisa con
    // la acción de deshacer, que llama al canal de
    // deshacer y refresca.
    expect(sidebar).toContain("conversationDeletePending(c.id)");
    expect(sidebar).not.toContain("window.nido.conversationDelete(");
    expect(sidebar).toContain('P("conversationDeleted")');
    expect(sidebar).toContain('label: P("undoAction")');
    expect(sidebar).toContain("conversationDeleteUndo(c.id)");
    // El canal inmediato sigue existiendo en el
    // renderizador solo como tipo del puente: su único
    // llamante de gesto era la fila, y ya no lo es.
    expect(count(appSrc, "window.nido.conversationDelete(")).toBe(0);
    // Auditoría de cableado (2026-12-05): el puente ya ni
    // siquiera expone el borrado inmediato.
    const preloadSrc = readFileSync(path.join(process.cwd(), "app", "electron", "preload.ts"), "utf8");
    expect(preloadSrc).not.toContain("conversationDelete:");
    expect(preloadSrc).not.toContain('"nido:conversation-delete"');
  });

  it("el censo de migración: las cinco notas de hecho llaman a notify con su mismo texto y ya no pintan su nota local (R)", () => {
    // 1 · El exportado del control de exportación.
    expect(exportControl).toContain('notify(fill(P("exportedTo")');
    expect(exportControl).not.toContain("export-note");
    // 2 · El copiado del Acerca de (sus dos textos).
    expect(aboutTab).toContain('notify(A("developmentCopied"))');
    expect(aboutTab).toContain('notify(A("reportCopied"))');
    expect(aboutTab).not.toContain("copied ===");
    expect(aboutTab).not.toContain("{copied &&");
    // 3 · El exportado de los extras de investigación.
    expect(researchExtras).toContain("notify(");
    expect(researchExtras).toContain('P("researchExported")');
    expect(researchExtras).not.toContain("setExported");
    // 4 · El documento exportado de la Biblioteca: el
    // éxito avisa; la nota local queda para los fallos.
    expect(libraryDocs).toContain('notify(fill(P("libDocsExported")');
    // 5 · La importación cumplida de la Agenda.
    expect(agendaView).toContain('notify(fill(AG("importDone")');
    // Y el chat no es una sexta migración escondida: el
    // dropNote se queda junto a su composer (caso V).
    expect(chatView).toContain("drop-note");
  });

  it("los errores se quedan junto a su control (V, guarda)", () => {
    // Las variantes de fallo de las notas migradas
    // siguen pintándose en su sitio, con su nota local:
    // el toast es «hecho, deshecho», no el sitio de un
    // remedio.
    expect(libraryDocs).toContain('setNote(P("libDocsActivateFailed"))');
    expect(libraryDocs).toContain('setNote(P("libDocsExportFailed"))');
    expect(libraryDocs).toContain("{note && <p");
    expect(agendaView).toContain('setImportNote(AG("importFailed"))');
    expect(agendaView).toContain('setImportNote(AG("importUnreadable"))');
    expect(agendaView).toContain("{importNote && <p>{importNote}</p>}");
    // Los avisos de estado de superficie tampoco migran.
    expect(chatView).toContain("{dropNote &&");
    expect(agendaView).toContain("{agendaNote &&");
    expect(appSrc).toContain("{linkNotice &&");
  });

  it("el pegado nombra sus rechazos con la misma función de la caída (A-2, unidad 17)", () => {
    // La puerta previa de la unidad: handlePaste recibe el
    // desenlace de acceptPaste y pasa sus rechazos a
    // noteRejections, la función de la caída, sin tocarla.
    // Hoy la única llamada viva está en addDroppedFiles y
    // los rechazos del pegado callan.
    const handlePaste = cut(appSrc, "const handlePaste", "\n  useEffect(");
    expect(handlePaste).toContain("noteRejections(r.rejected)");
  });

  it("la caída con la bóveda bloqueada sirve su nota propia y no compone fichas (A-3, unidad 17)", () => {
    // addDroppedFiles dirime el desenlace bloqueado antes
    // de componer fichas y antes de noteRejections: la
    // rama sirve la clave de su familia (dropLocked), no
    // el desenlace crudo.
    const addDropped = cut(appSrc, "const addDroppedFiles", "\n  const removeChip");
    expect(addDropped).toContain("if (r.locked)");
    expect(addDropped).toContain('setDropNote(P("dropLocked"))');
    expect(addDropped.indexOf("if (r.locked)")).toBeLessThan(
      addDropped.indexOf("noteRejections"),
    );
  });

  it("el pegado mixto es del campo cuando trae texto: handlePaste lee el texto y condiciona la intercepción a su ausencia (A-4 · B1, unidad 17)", () => {
    // La medición del Paso 0 (§B-395) dirimió B1: con
    // text/plain no vacío el gesto es del campo y no se
    // intercepta; la lectura del texto precede a todo
    // preventDefault en el cuerpo del manejador.
    const handlePaste = cut(appSrc, "const handlePaste", "\n  useEffect(");
    expect(handlePaste).toContain('getData("text/plain")');
    expect(handlePaste.indexOf('getData("text/plain")')).toBeLessThan(
      handlePaste.indexOf("e.preventDefault()"),
    );
  });

  it("la hoja cobra la pieza: el toast fijo en la esquina inferior, con su transición bajo la disciplina de movimiento reducido (R)", () => {
    const toastRule = cut(cssSrc, ".toast {", "}");
    expect(toastRule).toContain("position: fixed");
    expect(toastRule).toContain("bottom:");
    expect(toastRule).toContain("right:");
    expect(toastRule).toContain("z-index:");
    expect(toastRule).toContain("transition:");
    // La disciplina: el bloque de movimiento reducido
    // apaga toda transición con su regla universal, la
    // del toast incluida, como apaga las demás.
    const reduced = cut(
      cssSrc,
      "@media (prefers-reduced-motion: reduce)",
      "\n}\n",
    );
    expect(reduced).toContain("transition: none !important");
  });
});
