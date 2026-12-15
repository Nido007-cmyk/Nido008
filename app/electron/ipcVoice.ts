/**
 * Los canales de copiar, abrir enlaces externos y voz.
 * Salieron de installServices() en services.ts sin cambios.
 */
import { BrowserWindow, clipboard, ipcMain, shell } from "electron";
import { isAppUrl } from "./shell.ts";
import { DownloadPaused, downloadAsset } from "./core/download.ts";
import { ASSET_CATALOG, SURFACE_VOICE_ASSET_IDS } from "./core/assetCatalog.ts";
import { censusAssets } from "./core/library.ts";
import { getReadAloudEnabled, getVoiceInputEnabled } from "../../src/models/settings.js";
import { EXTERNAL_ALLOWLIST, dirs, handle, session, voiceInstallAborts, voiceManager } from "./services.ts";

/** Registra estos canales; installServices() la llama en su sitio de siempre. */
/** PS11: un trozo de audio de dictado no pasa de 64 KiB (16 384 muestras, 1 s). */
export const MAX_DICTATION_CHUNK_BYTES = 64 * 1024;
/** PS11: un dictado no pasa de 10 minutos de audio a 16 kHz en Float32. */
export const MAX_DICTATION_SESSION_BYTES = 16_000 * 4 * 60 * 10;
let dictationBytes = 0;

export function registerVoiceIpc(): void {
  handle("nido:copy", async (_e, args: { text: string }) => {
    // La guarda de sesión de su familia (cura 5 de la
    // caza post-E12, ronda 1): sin sesión no se escribe
    // en el portapapeles del sistema. Su único llamador
    // vive en la pestaña «Acerca de», dentro de la
    // carcasa desbloqueada.
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.text === "string") clipboard.writeText(args.text);
    return { ok: true };
  });

  handle("nido:open-external", async (_e, args: { url: string }) => {
    // La guarda de sesión de su familia (ronda 17,
    // cura H-5 de la caza post-E12): sin sesión no se
    // abre nada fuera de la app, como su hermano de
    // pestaña nido:copy desde la cura 5 de la ronda 1.
    // Sus llamadores viven en la pestaña «Acerca de»,
    // dentro de la carcasa desbloqueada.
    if (!session) return { ok: false, reason: "locked" };
    const url = typeof args?.url === "string" ? args.url : "";
    if (!EXTERNAL_ALLOWLIST.some((p) => url === p || url.startsWith(p + "/") || url.startsWith(p + "?"))) {
      return { ok: false, reason: "not-allowed" };
    }
    await shell.openExternal(url);
    return { ok: true };
  });

  // -------------------------------------------------------------------
  // La voz (E9 paso 1): el dictado vive en su proceso propio
  // (voiceProcess.ts); estos canales son su única puerta. El
  // audio viaja del renderizador al gestor en muestras Float32
  // a 16 kHz por el canal de envío (sin respuesta, como
  // confirm-response), y los eventos de la sesión vuelven por
  // nido:voice-event al remitente que abrió la sesión. Nada de
  // esto toca el cauce del turno: el texto dictado aterriza en
  // el borrador del composer y entra, si la persona lo envía,
  // por la puerta del turno como cualquier texto tecleado.
  // -------------------------------------------------------------------
  handle("nido:voice-engine-state", async () => {
    // Cura V11 (ronda 7): la guarda de sesión de su familia,
    // como sus hermanos de arranque, síntesis e instalación.
    if (!session) return { ok: false, reason: "locked" };
    return {
      ok: true,
      state: await voiceManager().engineState(),
    };
  });

  handle("nido:voice-dictation-start", async (event) => {
    if (!session) return { ok: false, reason: "locked" };
    // Cura V1 (ronda 6): el gobierno del dictado se impone
    // también en el principal, no solo en el renderizador:
    // la relectura junto a la guarda de sesión, la forma de
    // la compuerta de herramientas.
    if (!(await getVoiceInputEnabled())) {
      return { ok: false, reason: "voice-input-disabled" };
    }
    const sender = event.sender;
    dictationBytes = 0;
    await voiceManager().startSession((voiceEvent) => {
      if (!sender.isDestroyed()) sender.send("nido:voice-event", voiceEvent);
    });
    return { ok: true };
  });

  handle("nido:voice-dictation-stop", async () => {
    voiceManager().stopSession();
    return { ok: true };
  });

  ipcMain.on("nido:voice-dictation-audio", (event, chunk: unknown) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed() || !isAppUrl(event.sender.getURL())) return;
    // La sesión manda (cura 3): con la bóveda bloqueada el
    // audio se descarta en la puerta.
    if (!session) return;
    // Solo muestras Float32 enteras: una longitud que no es
    // múltiplo de 4 haría lanzar al constructor de la vista
    // dentro del proceso principal (cura 4).
    // Auditoría 2026-12-15 (PS11): con tope por trozo y por dictado.
    // El micrófono manda trozos de 2048 muestras (8 KiB); un trozo
    // enorme o un dictado sin fin se descartan en la puerta.
    if (
      chunk instanceof ArrayBuffer &&
      chunk.byteLength % 4 === 0 &&
      chunk.byteLength <= MAX_DICTATION_CHUNK_BYTES &&
      dictationBytes + chunk.byteLength <= MAX_DICTATION_SESSION_BYTES
    ) {
      dictationBytes += chunk.byteLength;
      voiceManager().pushAudio(new Float32Array(chunk));
    }
  });

  // -------------------------------------------------------------------
  // La lectura (E9 paso 2): Kokoro vive en el mismo proceso de
  // voz. La síntesis es por frases y vuelve en muestras por la
  // invocación (la orquestación y la reproducción son del
  // renderizador: src/voice/tts.ts y su adaptador); la suelta
  // la pide la superficie al terminar o detener la lectura.
  // -------------------------------------------------------------------
  handle("nido:voice-speak-state", async () => {
    // Cura V11 (ronda 7): la guarda de sesión de su familia.
    if (!session) return { ok: false, reason: "locked" };
    return {
      ok: true,
      state: await voiceManager().speechState(),
    };
  });

  handle("nido:voice-synth", async (_event, args: unknown) => {
    if (!session) return { ok: false, reason: "locked" };
    const a = (args ?? {}) as { text?: unknown; lang?: unknown; auto?: unknown };
    if (typeof a.text !== "string" || a.text.trim() === "") {
      return { ok: false, reason: "bad-request" };
    }
    // Cura V1 (ronda 6): el gobierno de la lectura automática
    // se impone también en el principal. El canal sirve a la
    // vez la lectura manual (el altavoz, ofrecido con la
    // automática apagada) y la automática, así que la
    // relectura solo cobra bajo el origen declarado: con
    // auto === true y el ajuste apagado, la frase se salta
    // (el adaptador devuelve null ante esta razón) y una
    // lectura automática en curso se calla sin gesto feo si
    // el ajuste se apagó a mitad.
    if (a.auto === true && !(await getReadAloudEnabled())) {
      return { ok: false, reason: "read-aloud-disabled" };
    }
    const audio = await voiceManager().synthesize(
      a.text,
      typeof a.lang === "string" ? a.lang : "",
    );
    if (!audio) {
      // Cura V4 (ronda 7): la razón distingue la causa que
      // la letra de la reserva anuncia. La presencia es la
      // ligera (existencia y tamaños, la misma que alimenta
      // el estado de la sección) y se cobra solo en el
      // fallo, una vez por frase fallida: Kokoro ausente es
      // "not-installed" (el único caso en el que la reserva
      // del sistema puede sonar); Kokoro presente con otro
      // fallo es "unavailable" y la frase se salta.
      const state = await voiceManager().speechState();
      return {
        ok: false,
        reason: state === "onDevice" ? "unavailable" : "not-installed",
      };
    }
    return {
      ok: true,
      samples: audio.samples.buffer as ArrayBuffer,
      sampleRate: audio.sampleRate,
    };
  });

  handle("nido:voice-speak-release", async () => {
    await voiceManager().releaseSpeech();
    return { ok: true };
  });

  // -------------------------------------------------------------------
  // La tarjeta de activos de voz (E9 paso 5, firma 3): vive
  // en la sección Voz de Ajustes, no en el gestor de
  // modelos. Enseña cada activo con su tamaño ANTES de
  // descargar (la cuenta de H-7) y su estado del censo; la
  // instalación baja por la puerta del paso 0
  // (downloadAsset) al directorio de activos, con su
  // progreso empujado al remitente.
  // -------------------------------------------------------------------
  handle("nido:voice-assets", async () => {
    // Cura V11 (ronda 7): la guarda de sesión de su familia.
    if (!session) return { ok: false, reason: "locked" };
    const census = await censusAssets(dirs().assets).catch(() => null);
    // Cura V5 (ronda 7): la tarjeta sirve solo el conjunto
    // de superficie (los activos con función); el catálogo
    // entero queda para el banco y el gestor.
    const rows = ASSET_CATALOG.filter((entry) =>
      SURFACE_VOICE_ASSET_IDS.includes(entry.id),
    ).map((entry) => {
      const state = census?.get(entry.id)?.state;
      return {
        id: entry.id,
        label: entry.label,
        kind: entry.kind,
        license: entry.license,
        archiveBytes: entry.archiveBytes,
        state: state?.kind ?? "absent",
        verified: state?.kind === "installed" ? state.verified : false,
      };
    });
    return { ok: true, rows };
  });

  const voiceInstallsInFlight = new Set<string>();
  handle("nido:voice-asset-install", async (event, args: unknown) => {
    if (!session) return { ok: false, reason: "locked" };
    const id = (args as { id?: unknown })?.id;
    // Cura V5 (ronda 7): la admisión busca solo dentro del
    // conjunto de superficie; un id fuera de él contesta la
    // razón de siempre, unknown-asset, antes de tocar la
    // descarga (la superficie ya pinta esa razón con su
    // letra: ya no está en el catálogo de esta versión).
    const entry = ASSET_CATALOG.find(
      (e) => e.id === id && SURFACE_VOICE_ASSET_IDS.includes(e.id),
    );
    if (!entry) return { ok: false, reason: "unknown-asset" };
    if (voiceInstallsInFlight.has(entry.id)) {
      return { ok: false, reason: "already-installing" };
    }
    voiceInstallsInFlight.add(entry.id);
    // Ronda 13 (H-3): el controlador nace en el mismo
    // tramo síncrono que el alta en el conjunto y entra
    // en el registro de módulo que el bloqueo aborta:
    // sin ventana en la que una instalación quede fuera
    // del alcance de la pausa.
    const controller = new AbortController();
    voiceInstallAborts.add(controller);
    const sender = event.sender;
    // D-8: el tercer productor del registro de red. El
    // start se asienta al aceptar la instalación; el
    // complete, al volver la descarga; el failed, con la
    // razón del propio manejador. La pausa por bloqueo no
    // asienta failed: no es un resultado de red, como en
    // los otros dos productores.
    const { networkAudit, sanitizeEndpoint } = await import(
      "../../src/privacy/networkAudit.js"
    );
    let voiceBytesReceived = 0;
    networkAudit.log({
      kind: "download_start",
      endpoint: sanitizeEndpoint(entry.sourceUrl),
      assetId: entry.id,
      bytesExpected: entry.archiveBytes,
      bytesReceived: 0,
    });
    try {
      await downloadAsset(entry, dirs().assets, {
        signal: controller.signal,
        onProgress: (done, total) => {
          voiceBytesReceived = done;
          if (!sender.isDestroyed()) {
            sender.send("nido:voice-asset-progress", { id: entry.id, done, total });
          }
        },
      });
      networkAudit.log({
        kind: "download_complete",
        endpoint: sanitizeEndpoint(entry.sourceUrl),
        assetId: entry.id,
        bytesExpected: entry.archiveBytes,
        bytesReceived: entry.archiveBytes,
      });
      return { ok: true };
    } catch (err) {
      // La pausa por bloqueo se nombra locked, no
      // install-failed: el temporal quedó para reanudar
      // y la superficie ya pinta esa razón con su letra.
      // (La clase es la de esta sede: downloadAsset es el
      // de la copia de la carcasa, el mismo que services
      // importa.)
      if (err instanceof DownloadPaused) {
        return { ok: false, reason: "locked" };
      }
      networkAudit.log({
        kind: "download_failed",
        endpoint: sanitizeEndpoint(entry.sourceUrl),
        assetId: entry.id,
        bytesExpected: entry.archiveBytes,
        bytesReceived: voiceBytesReceived,
        error: "install-failed",
      });
      return {
        ok: false,
        reason: "install-failed",
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      voiceInstallsInFlight.delete(entry.id);
      voiceInstallAborts.delete(controller);
    }
  });
}
