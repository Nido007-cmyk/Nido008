/**
 * Los canales de búsqueda de conversaciones, enlaces pendientes y exportación.
 * Salieron de installServices() en services.ts sin cambios.
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { app, BrowserWindow, dialog, nativeImage } from "electron";
import { searchConversationIndex } from "../../src/services/conversationSearch.js";
import { grantSavePath, takeSavePath } from "./savePathGrant.ts";
import { handle, linkSeq, pendingDeletes, pendingLink, resolvePendingLink, searchDb, searchIndexBuilding, session } from "./services.ts";

/** Registra estos canales; installServices() la llama en su sitio de siempre. */
export function registerExportIpc(): void {
  handle("nido:conversation-search", async (_e, args: { query: string }) => {
    if (!session || !searchDb) return { ok: false, reason: "locked" };
    const hits = searchConversationIndex(
      searchDb,
      typeof args?.query === "string" ? args.query : "",
    ).filter((h) => !pendingDeletes.has(h.conversationId));
    // ARR-P1: mientras la deuda fría del índice se
    // construye a fondo, el canal lo dice: los resultados
    // de hoy son los del índice parcial, no un silencio
    // que se leería como «no hay nada».
    return { ok: true, hits, indexBuilding: searchIndexBuilding() };
  });

  handle("nido:link-pending", async (_e, args: { afterSeq?: number }) => {
    const after = typeof args?.afterSeq === "number" ? args.afterSeq : 0;
    if (!pendingLink || pendingLink.seq <= after) {
      return { ok: true, seq: linkSeq, resolution: null };
    }
    const r = resolvePendingLink();
    return { ok: true, seq: r?.seq ?? linkSeq, resolution: r?.resolution ?? null };
  });

  handle("nido:export-save-dialog", async (event, args: { defaultName: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const win = BrowserWindow.fromWebContents(event.sender) ?? undefined;
    const opts = {
      defaultPath: typeof args?.defaultName === "string" ? args.defaultName : "conversacion.md",
    };
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    const chosen = r.canceled || !r.filePath ? null : r.filePath;
    if (chosen) grantSavePath(chosen);
    return { ok: true, path: chosen };
  });

  handle("nido:export-write", async (_e, args: { path: string; content: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.path !== "string" || args.path.length === 0) {
      return { ok: false, reason: "no-path" };
    }
    if (typeof args?.content !== "string") return { ok: false, reason: "no-content" };
    // PS3: solo una ruta elegida en el diálogo de guardar.
    if (!takeSavePath(args.path)) return { ok: false, reason: "no-path" };
    await writeFile(args.path, args.content, "utf8");
    return { ok: true };
  });

  handle("nido:export-drag-start", async (event, args: { fileName: string; content: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.fileName !== "string" || typeof args?.content !== "string") {
      return { ok: false, reason: "bad-payload" };
    }
    const safeName = path.basename(args.fileName);
    const dir = path.join(app.getPath("userData"), "export-tmp");
    // PS12: los temporales solo para esta cuenta del sistema.
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, safeName);
    await writeFile(file, args.content, { encoding: "utf8", mode: 0o600 });
    const iconCandidates = [
      path.join(app.getAppPath(), "public", "mascot-nido.png"),
      path.join(app.getAppPath(), "dist", "mascot-nido.png"),
    ];
    const iconPath = iconCandidates.find((p) => existsSync(p));
    if (!iconPath) return { ok: false, reason: "no-icon" };
    const icon = nativeImage.createFromPath(iconPath);
    if (icon.isEmpty()) return { ok: false, reason: "no-icon" };
    event.sender.startDrag({ file, icon });
    return { ok: true };
  });
}
