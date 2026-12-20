/**
 * Los canales de sesiones de investigación, confirmaciones y edición,
 * informe y borrado de conversaciones.
 * Salieron de installServices() en services.ts sin cambios.
 */
import { app, BrowserWindow, ipcMain, shell } from "electron";
import { isAppUrl } from "./shell.ts";
import { dropConversationFromIndex } from "../../src/services/conversationSearch.js";
import { editAnswerText } from "../../src/services/answerEdit.js";
import { buildAnswerReportMailto, markAnswerReported, questionBefore } from "../../src/services/answerReport.js";
import { deleteResearchSession, listResearchSessions } from "../../src/services/researchSessions.js";
import { cancelPendingDelete, conversations, deleteUndoWindowMs, handle, holdPendingDelete, inFlightTurn, pendingConfirms, pendingDeletes, prefs, saveConversations, schedulePendingDelete, searchCounts, searchDb, session } from "./services.ts";

/** Registra estos canales; installServices() la llama en su sitio de siempre. */
export function registerConversationIpc(): void {
  // E10 (paso 6): las sesiones de investigación guardadas:
  // la lista para la superficie (reanudar o borrar) y el
  // borrado, que la superficie confirma con la misma puerta
  // de doble toque del chat antes de llamar aquí.
  handle("nido:research-sessions", async () => {
    if (!session) return { ok: false, reason: "locked" };
    const sessions = await listResearchSessions().catch(() => []);
    return { ok: true, sessions };
  });

  handle("nido:research-session-delete", async (_event, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    await deleteResearchSession(args.id).catch(() => undefined);
    return { ok: true };
  });

  ipcMain.on("nido:confirm-response", (event, args: { id: string; approved: boolean }) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed() || !isAppUrl(event.sender.getURL())) return;
    const resolve = pendingConfirms.get(args?.id);
    if (resolve) {
      pendingConfirms.delete(args.id);
      resolve(args.approved === true);
    }
  });

  // El borrado inmediato «nido:conversation-delete» se retiró
  // (2026-12-05, auditoría de cableado de la UI): la interfaz
  // borra solo por el pendiente con deshacer (los dos canales de
  // arriba), y aquel canal quedaba expuesto en el puente sin que
  // nada lo usara, como una puerta que saltaba el deshacer. Sus
  // guardas siguen en el camino real: el pendiente cobra sesión y
  // existencia, la expiración espera mientras haya un turno en
  // vuelo y finalizeConversationDelete lo vuelve a comprobar.
  // Editar respuestas: el canal de la edición a mano de
  // una respuesta guardada, en la forma exacta del de
  // borrado. La pieza pura valida el resto y compone el
  // array nuevo (solo cambian el texto y la marca del
  // turno tocado; la tarjeta queda byte a byte). Antes
  // de guardar, la conversación sale del índice y su
  // conteo se olvida: el mismo saveConversations la
  // re-indexa entera, porque el índice solo añade desde
  // el conteo y una edición en sitio dejaría el texto
  // viejo encontrable para siempre.
  handle("nido:conversation-edit-answer", async (_e, args: { conversationId: string; turnIndex: number; text: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (inFlightTurn) return { ok: false, reason: "turn-in-flight" };
    const conv = conversations.find((c) => c.id === args?.conversationId);
    if (!conv || typeof args?.text !== "string") {
      return { ok: false, reason: "not-found" };
    }
    const edited = editAnswerText(conv, args.turnIndex, args.text, new Date().toISOString());
    if (!edited.ok) return { ok: false, reason: edited.reason };
    conv.turns = edited.turns;
    conv.updatedAt = new Date().toISOString();
    if (searchDb) {
      dropConversationFromIndex(searchDb, conv.id);
      searchCounts.delete(conv.id);
    }
    await saveConversations(conv.id);
    return { ok: true };
  });

  // Reportar una respuesta (espejo del móvil, tanda 2 de su
  // cierre Play): la marca persistida y el borrador de correo.
  // La pieza pura valida y compone el array nuevo; el canal
  // abre primero el borrador y solo si se abrió guarda la
  // marca, como el móvil (openReportThenMark): sin app de
  // correo no queda «Reportada» y se puede reintentar. Abre
  // el borrador desde
  // el principal (el canal de enlaces externos del
  // renderizador tiene una lista cerrada https y un mailto:
  // no pasaría). La app no envía nada: la persona revisa el
  // borrador en su correo y decide.
  handle("nido:conversation-report-answer", async (_e, args: { conversationId: string; turnIndex: number }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (inFlightTurn) return { ok: false, reason: "turn-in-flight" };
    const conv = conversations.find((c) => c.id === args?.conversationId);
    if (!conv) return { ok: false, reason: "not-found" };
    const marked = markAnswerReported(conv, args?.turnIndex, new Date().toISOString());
    if (!marked.ok) return { ok: false, reason: marked.reason };
    if (marked.alreadyReported) return { ok: true, alreadyReported: true };
    const turn = conv.turns[args.turnIndex];
    const mailto = buildAnswerReportMailto({
      question: questionBefore(conv.turns, args.turnIndex),
      answer: turn.text,
      lang: prefs.lang,
      version: app.getVersion(),
    });
    try {
      await shell.openExternal(mailto);
    } catch {
      return { ok: false, reason: "no-mail", reported: false };
    }
    // Se recompone tras abrir: mientras el correo se abría la
    // conversación pudo cambiar o bloquearse la bóveda.
    if (!session) return { ok: true };
    const again = markAnswerReported(conv, args.turnIndex, new Date().toISOString());
    if (again.ok && !again.alreadyReported) {
      conv.turns = again.turns;
      await saveConversations(conv.id);
    }
    return { ok: true };
  });

  // UI B · UI-5: el borrado con deshacer. El pendiente
  // vive en el principal (la verdad única: el bootstrap
  // y la búsqueda lo excluyen por el conjunto) y al
  // expirar su ventana el principal ejecuta el borrado
  // de siempre. Deshacer es desmarcar.
  handle("nido:conversation-delete-pending", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (!conversations.some((c) => c.id === args.id)) {
      return { ok: false, reason: "not-found" };
    }
    schedulePendingDelete(args.id);
    return { ok: true, undoWindowMs: deleteUndoWindowMs };
  });

  // Auditoría 2026-12-15 (PF10): el aviso de deshacer se retiene
  // mientras la persona lo tiene bajo el ratón o el foco; la ventana
  // vive aquí, así que la pausa también.
  handle("nido:conversation-delete-hold", async (_e, args: { id: string; hold: boolean }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || typeof args?.hold !== "boolean") {
      return { ok: false, reason: "bad-args" };
    }
    if (!holdPendingDelete(args.id, args.hold)) return { ok: false, reason: "not-pending" };
    return { ok: true };
  });

  handle("nido:conversation-delete-undo", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (!pendingDeletes.has(args.id)) return { ok: false, reason: "not-pending" };
    cancelPendingDelete(args.id);
    return { ok: true };
  });
}
