/**
 * Los canales de la lista, descarga, pausa y borrado de modelos.
 * Salieron de installServices() en services.ts sin cambios.
 */
import { embeddingEngine } from "../../src/rag/embed.js";
import { reembedMissing } from "../../src/rag/reembed.js";
import { ModelDeleteRefusal } from "./modelManager.ts";
import { DownloadPaused } from "./core/download.ts";
import { DESKTOP_CATALOG } from "../../src/core/catalog.js";
import { clearActiveModelId } from "../../src/models/settings.js";
import { benchInFlight, currentAbort, handle, manager, modelManagerData, session } from "./services.ts";

/** Registra estos canales; installServices() la llama en su sitio de siempre. */
export function registerModelIpc(): void {
  handle("nido:models-list", async (_e, args?: { light?: boolean }) =>
    modelManagerData(args?.light === true),
  );
  handle("nido:model-download", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const entry = DESKTOP_CATALOG.find((e) => e.id === args.id);
    if (!entry) return { ok: false, reason: "unknown-model" };
    const m = await manager();
    try {
      await m.download(args.id);
      // A-U4 (pieza 5): si lo que acaba de llegar es un
      // modelo de búsqueda, los trozos que entraron sin
      // vector (la importación degradada de la pieza 1 y
      // cualquier paquete a medio incrustar) se completan
      // solos: el motor recibe la llamada de residencia y
      // el re-embedido corre en segundo plano, sin bloquear
      // la respuesta de la tarjeta. reembedMissing es de
      // vuelo único, respeta la época de la bóveda y es
      // seguro en vacío; si la bóveda se bloqueara entre la
      // descarga y el completado, el intento muere en
      // silencio y el completado queda para la siguiente
      // apertura, sin residuo.
      if (entry.kind === "embedding") {
        void (async () => {
          const loaded = await embeddingEngine.ensureLoaded().catch(() => false);
          if (loaded) await reembedMissing().catch(() => undefined);
        })();
      }
      return await modelManagerData(true);
    } catch (err) {
      // Pausar no es fallar: la tarjeta queda en su estado.
      if (err instanceof DownloadPaused) {
        return { ...(await modelManagerData(true)), paused: true };
      }
      return {
        ok: false,
        reason: "download-failed",
        error: err instanceof Error ? err.message : String(err),
        ...(await modelManagerData(true)),
      };
    }
  });
  handle("nido:model-download-pause", async (_e, args: { id: string }) => {
    // La guarda de sesión de su familia (cura 5 de la
    // caza post-E12, ronda 1): sin ella, pausar sin
    // sesión abría el gestor en pleno bloqueo.
    if (!session) return { ok: false, reason: "locked" };
    const m = await manager();
    m.pauseDownload(args.id);
    return { ok: true };
  });
  handle("nido:model-discard", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const m = await manager();
    await m.discard(args.id);
    return await modelManagerData(true);
  });
  handle("nido:model-delete", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const entry = DESKTOP_CATALOG.find((e) => e.id === args.id);
    if (!entry) return { ok: false, reason: "unknown-model" };
    // Borrar el residente en plena generación lo
    // descargaría bajo el turno: la misma puerta que
    // la carga (model-load) ya cobra.
    const m = await manager();
    const card = m.cards().find((c) => c.entry.id === args.id);
    if (card?.resident && currentAbort) {
      return { ok: false, reason: "turn-in-flight" };
    }
    // E-1 (curas de la auditoría de #118-B, barrido del
    // acto 0): con el banco en curso, el residente es el
    // modelo medido: borrarlo lo descargaría bajo la
    // generación del banco y se llevaría sus ficheros.
    if (card?.resident && benchInFlight) {
      return { ok: false, reason: "bench-in-flight" };
    }
    // Un modelo de fotos se usa dentro de un turno (la
    // pregunta sobre la foto): con un turno en curso no se
    // borra bajo sus pies.
    const photoKind = entry.kind === "vision" || entry.kind === "projector";
    if (photoKind && currentAbort) {
      return { ok: false, reason: "turn-in-flight" };
    }
    if (entry.kind === "embedding") {
      await embeddingEngine.unload().catch(() => undefined);
    }
    try {
      await m.deleteInstalled(args.id);
    } catch (err) {
      if (err instanceof ModelDeleteRefusal) {
        return { ok: false, reason: err.reason };
      }
      throw err;
    }
    if (!photoKind) await clearActiveModelId(entry.kind === "llm" ? "llm" : "embedding", args.id);
    return await modelManagerData(true);
  });
}
