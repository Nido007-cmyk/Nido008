/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * packDownloader.ts — la instalación y actualización de paquetes
 * de catálogo (bloque puerta de E5, paso 5): una de las dos
 * mitades de la puerta de instalación. Duplicación acotada del
 * patrón probado de src/core/download.ts, firmada en §5.3 de la
 * apertura de la etapa: `.part`, reanudación con Range,
 * verificación completa de tamaño y SHA-256 contra el pin de
 * packCatalog.ts sobre el `.part`, y solo entonces el
 * renombrado atómico al nombre final. `download.ts` no se toca:
 * el comportamiento ya probado de modelos queda intacto (su
 * diff en este bloque es vacío), y las primitivas compartidas
 * son las de la fundación (sha256OfFile de core/loadPath.ts).
 *
 * En disco, un fichero con su nombre final ES un paquete
 * verificado; un `.part` es una descarga en curso o rota, y
 * ninguna vía de lectura lo acepta. Actualizar es fichero
 * nuevo verificado y cambio al final: si la descarga se corta
 * o no verifica, la edición anterior sigue sirviendo (su
 * fichero no se toca hasta el renombrado) y el `.part` sano se
 * conserva para reanudar; un contenido que no casa con el pin
 * no es reanudable, es corrupto, y su `.part` se borra.
 *
 * Al instalar, la pieza deja el asiento del diario propio de
 * paquetes (corpus/pack-install-records.json, el que
 * packTrust.ts lee: por id, tamaño, huella contra la que se
 * verificó y mtime del fichero instalado, con su nombre de
 * fichero): es la prueba de instalación que la vía «outdated»
 * de la puerta de apertura acredita cuando el catálogo avance.
 * La retirada de un paquete (paso 7, PI-4) borra también su
 * asiento del diario.
 */

import { createWriteStream } from "node:fs";
import { readFile, rename, rm, stat } from "node:fs/promises";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { LoadRefusal, sha256OfFile } from "../core/loadPath.js";
import { writeFileDurable } from "../security/durableFs.js";
import { DownloadPaused } from "../core/download.js";
import { networkAudit, sanitizeEndpoint } from "../privacy/networkAudit.js";
import { packsDataPath } from "../models/dataDir.js";
import { readImportedPacks, writeImportedPacks } from "../models/importedPacksRegistry.js";
import { closePack } from "../rag/packs.js";
import type { PackCatalogEntry } from "../models/packCatalog.js";

export interface PackDownloadResult {
  file: string;
  bytes: number;
  resumedFrom: number;
}

const INSTALL_RECORDS_NAME = "pack-install-records.json";

interface PackInstallRecord {
  sizeBytes: number;
  sha256: string;
  mtimeMs: number | null;
  filename: string;
}

/** Verifica un fichero contra el pin de su entrada de paquete: tamaño exacto y huella. */
async function verifyPackFile(file: string, entry: PackCatalogEntry): Promise<void> {
  const info = await stat(file);
  if (info.size !== entry.sizeBytes) {
    throw new LoadRefusal(
      `refused: size mismatch for ${entry.id}: file has ${info.size} bytes, catalog says ${entry.sizeBytes}. Nothing was installed.`,
    );
  }
  const digest = await sha256OfFile(file);
  if (digest !== entry.sha256) {
    throw new LoadRefusal(`refused: sha256 mismatch for ${entry.id}. Nothing was installed.`);
  }
}

/**
 * El veredicto sobre una respuesta cuando se pidió rango, ANTES
 * de abrir el fichero: "append" solo si la respuesta declara
 * que continúa exactamente donde el .part quedó; "fresh" si
 * declara ser el fichero desde su byte 0 (el Range ignorado de
 * siempre, con 200, o un 206 que se declara desde 0); "refuse"
 * si declara cualquier otra cosa, porque ese cuerpo no tiene
 * posición conocida y usarlo en cualquier posición destruye el
 * .part sano que la reanudación existe para conservar.
 * Sin Content-Range (que un 206 debe traer), la única
 * declaración que queda es la longitud: el resto exacto
 * autoriza a añadir y el tamaño entero a escribir desde cero;
 * cualquier otra longitud no declara nada aprovechable.
 */
function resumeVerdict(
  response: Response,
  resumeFrom: number,
  totalBytes: number,
): "append" | "fresh" | "refuse" {
  if (resumeFrom <= 0 || response.status !== 206) return "fresh";
  const range = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(
    (response.headers.get("content-range") ?? "").trim(),
  );
  if (range) {
    const start = Number(range[1]);
    if (start === resumeFrom) return "append";
    if (start === 0) return "fresh";
    return "refuse";
  }
  const length = Number(response.headers.get("content-length"));
  if (length === totalBytes - resumeFrom) return "append";
  if (length === totalBytes) return "fresh";
  return "refuse";
}

/**
 * RED-1: la atadura de saltos de una descarga, calculada del
 * host de origen de la propia entrada, nunca de una lista
 * global (la misma tabla del descargador de modelos, en
 * copia acotada como manda la doctrina de esta puerta):
 * github.com → 1 salto y solo vale si aterriza en
 * release-assets.githubusercontent.com (la cadena medida
 * de los paquetes del catálogo); huggingface.co → hasta 3
 * saltos dentro de su familia (huggingface.co, sus
 * subdominios, hf.co y sus subdominios); cualquier otro
 * origen → 0 saltos, todo 3xx es rechazo.
 */
interface HopBinding {
  maxHops: number;
  allows: (host: string) => boolean;
}

function hopBindingFor(sourceUrl: string): HopBinding {
  let origin = "";
  try {
    origin = new URL(sourceUrl).hostname;
  } catch {
    origin = "";
  }
  if (origin === "github.com") {
    return {
      maxHops: 1,
      allows: (host) => host === "release-assets.githubusercontent.com",
    };
  }
  if (origin === "huggingface.co") {
    return {
      maxHops: 3,
      allows: (host) =>
        host === "huggingface.co" ||
        host.endsWith(".huggingface.co") ||
        host === "hf.co" ||
        host.endsWith(".hf.co"),
    };
  }
  return { maxHops: 0, allows: () => false };
}

/**
 * RED-1: el fetch de una descarga de paquete, con el salto
 * seguido a mano y atado al publicador. Es la copia acotada
 * de `fetchModelResponse` con la diferencia del motor: los
 * rechazos en esta misma voz. (Hasta la ronda 13 la otra
 * diferencia era «sin signal»; la cura H-3 la retira: la
 * señal compuesta de la descarga viaja también por los
 * saltos.) Fuera de [300, 400) la respuesta se
 * devuelve tal cual y la gobiernan, intactos, el `ok`, el
 * veredicto de reanudación y el pin; un 3xx sin `Location`
 * válida o fuera de la atadura es rechazo antes de
 * escribir un byte, nombrando el host; agotado el tope con
 * otro 3xx en la mano, rechazo por cadena.
 */
async function fetchPackResponse(
  entry: PackCatalogEntry,
  headers: Record<string, string>,
  signal?: AbortSignal,
): Promise<Response> {
  const binding = hopBindingFor(entry.sourceUrl);
  let response = await fetch(entry.sourceUrl, { headers, redirect: "manual", signal });
  let hops = 0;
  while (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (!location) {
      throw new LoadRefusal(
        `download refused for ${entry.id}: the publisher answered HTTP ${response.status} without a Location. Nothing was written.`,
      );
    }
    let target: URL;
    try {
      target = new URL(location);
    } catch {
      throw new LoadRefusal(
        `download refused for ${entry.id}: the redirect Location is not a URL. Nothing was written.`,
      );
    }
    if (!binding.allows(target.hostname)) {
      throw new LoadRefusal(
        `download refused for ${entry.id}: the redirect leaves for ${target.hostname}; a NIDO download only hops inside its publisher's own hosts. Nothing was written.`,
      );
    }
    if (hops >= binding.maxHops) {
      throw new LoadRefusal(
        `download refused for ${entry.id}: the redirect chain does not land; a NIDO download follows at most ${binding.maxHops} ${binding.maxHops === 1 ? "hop" : "hops"} for this publisher. Nothing was written.`,
      );
    }
    hops++;
    response = await fetch(target, { headers, redirect: "manual", signal });
  }
  return response;
}

/** El asiento del diario de instalación de paquetes, tras un renombrado verificado. */
async function recordInstall(entry: PackCatalogEntry, finalPath: string): Promise<void> {
  const recordsPath = packsDataPath(`corpus/${INSTALL_RECORDS_NAME}`);
  let records: Record<string, PackInstallRecord> = {};
  try {
    const parsed = JSON.parse(await readFile(recordsPath, "utf8")) as Record<string, PackInstallRecord>;
    if (parsed && typeof parsed === "object") records = parsed;
  } catch {
    // Sin diario todavía: este asiento lo nace.
  }
  const info = await stat(finalPath);
  records[entry.id] = {
    sizeBytes: entry.sizeBytes,
    sha256: entry.sha256,
    mtimeMs: info.mtimeMs,
    filename: entry.filename,
  };
  mkdirSync(dirname(recordsPath), { recursive: true });
  // Durable, nunca directo (cura de la cola de PC, espejo del
  // #473 del móvil): el diario es un registro, y un corte a
  // mitad de su escritura lo dejaba roto para todos los
  // paquetes a la vez.
  writeFileDurable(recordsPath, JSON.stringify(records, null, 2));
}

/** El espejo de recordInstall: retira el asiento de una entrada del diario. */
async function clearInstallRecord(entry: PackCatalogEntry): Promise<void> {
  const recordsPath = packsDataPath(`corpus/${INSTALL_RECORDS_NAME}`);
  let records: Record<string, PackInstallRecord> = {};
  try {
    const parsed = JSON.parse(await readFile(recordsPath, "utf8")) as Record<string, PackInstallRecord>;
    if (parsed && typeof parsed === "object") records = parsed;
  } catch {
    return;
  }
  if (!(entry.id in records)) return;
  delete records[entry.id];
  writeFileDurable(recordsPath, JSON.stringify(records, null, 2));
}

/**
 * Cargo 4 · P-L1: quitar un paquete de catálogo instalado:
 * cierra su índice si está abierto, borra el fichero y
 * limpia su asiento del diario, en este orden. Hasta esta
 * cura, quitar solo alcanzaba a los importados y un
 * paquete de catálogo instalado no se podía retirar.
 */
/** El prefijo de directorio de las entradas de catálogo; el registro se llavea por nombre desnudo. */
const CORPUS_DIR = "corpus/";

export async function removeCatalogPack(entry: PackCatalogEntry): Promise<void> {
  await closePack(entry.id).catch(() => {});
  await rm(packsDataPath(entry.filename), { force: true });
  await clearInstallRecord(entry);
  // Ronda 14 (H-6): el cuarto hecho de la retirada, en la
  // forma de PI-4 (packImporter): el asiento del registro
  // que la importación bajo el nombre de catálogo dejó,
  // llaveado por el nombre desnudo, sin el prefijo. Sin
  // asiento no se escribe registro ninguno.
  const bare = entry.filename.startsWith(CORPUS_DIR) ? entry.filename.slice(CORPUS_DIR.length) : entry.filename;
  const registry = await readImportedPacks();
  if (registry[bare]) {
    delete registry[bare];
    await writeImportedPacks(registry);
  }
}

/**
 * Ronda 13 (H-3): el registro de descargas en vuelo y la
 * compuerta del bloqueo, espejo de la pareja del gestor
 * de modelos (downloadsHalted + pauseAllDownloads): al
 * bloquear la bóveda, las descargas de paquetes también
 * se detienen EN FORMA DE PAUSA (DownloadPaused, el
 * `.part` intacto para reanudar), no siguen hasta el
 * renombrado con la sesión ya muerta. La compuerta se
 * arma aquí y la desarma la entrada del canal de
 * instalación con la sesión viva (resumeAllPackDownloads,
 * desde services): una descarga nueva con la sesión viva
 * nunca hereda la compuerta de un bloqueo anterior.
 */
const packDownloadAborts = new Set<AbortController>();
let packDownloadsHalted = false;

/**
 * PC-03: el plazo de inactividad de una descarga de paquete,
 * el mismo del gestor de modelos (DOWNLOAD_INACTIVITY_TIMEOUT_MS,
 * A-U4): 60 s sin progreso y el vigilante de downloadPack
 * aborta el controlador de la descarga. Sin él, un servidor
 * que manda las cabeceras y luego calla (o gotea un byte cada
 * pocos minutos) dejaba la instalación colgada para siempre:
 * las únicas salidas eran bloquear la bóveda o cerrar la app.
 */
export const PACK_DOWNLOAD_INACTIVITY_TIMEOUT_MS = 60_000;

/** Arma la compuerta y aborta toda descarga en vuelo: cada una se asienta como pausa. */
export function pauseAllPackDownloads(): void {
  packDownloadsHalted = true;
  for (const controller of [...packDownloadAborts]) {
    try {
      controller.abort();
    } catch {
      /* ya abortado */
    }
  }
}

/** Desarma la compuerta: la vía de descarga queda entera otra vez. */
export function resumeAllPackDownloads(): void {
  packDownloadsHalted = false;
}

/**
 * Descarga (o reanuda) el paquete de una entrada del catálogo
 * hasta dejarlo verificado con su nombre final en la carpeta de
 * paquetes, y asienta la instalación en el diario. Lanza ante
 * cualquier fallo; un fallo de red deja el `.part` para reanudar,
 * un fallo de verificación lo borra. Si el paquete ya está
 * instalado y verificado, no baja nada y devuelve su estado.
 * Con la señal de la llamante (opts.signal) o con la compuerta
 * del bloqueo armada, la descarga se detiene como pausa
 * (DownloadPaused) y el `.part` queda intacto: es la forma de
 * parada de la casa, la misma del descargador de modelos.
 * Y con el vigilante de atasco (PC-03): si la transferencia
 * calla el plazo de inactividad entero, el vigilante aborta
 * el mismo controlador y la parada es esa misma pausa, con
 * el `.part` intacto para reanudar.
 */
export async function downloadPack(
  entry: PackCatalogEntry,
  opts?: { signal?: AbortSignal; inactivityTimeoutMs?: number },
): Promise<PackDownloadResult> {
  // La compuerta y la señal mandan antes de tocar disco
  // ni red: negada la salida, no se crea fichero alguno.
  if (packDownloadsHalted) throw new DownloadPaused(entry.id);
  if (opts?.signal?.aborted) throw new DownloadPaused(entry.id);
  // La señal efectiva de esta descarga compone la de la
  // llamante con la del registro en un controlador por
  // descarga: cualquiera de las dos la detiene, y la
  // baja del registro va en el finally de la envoltura.
  const controller = new AbortController();
  const onCallerAbort = () => controller.abort();
  opts?.signal?.addEventListener("abort", onCallerAbort, { once: true });
  packDownloadAborts.add(controller);
  // El vigilante de atasco (PC-03), en la forma del gestor
  // de modelos (A-U4): se arma al arrancar y se rearma en
  // cada progreso (las cabeceras, cada tramo del cuerpo);
  // solo vence si la transferencia calla el plazo entero.
  // Al vencer aborta el controlador, y las salidas de la
  // transferencia ya asientan ese aborto como la pausa de
  // siempre. El plazo se puede acortar por opts solo para
  // las baterías; producción usa los 60 s de la constante.
  const inactivityMs = opts?.inactivityTimeoutMs ?? PACK_DOWNLOAD_INACTIVITY_TIMEOUT_MS;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;
  const armStallWatchdog = () => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => controller.abort(), inactivityMs);
  };
  armStallWatchdog();
  try {
    return await downloadPackTransfer(entry, controller.signal, armStallWatchdog);
  } finally {
    if (stallTimer) clearTimeout(stallTimer);
    packDownloadAborts.delete(controller);
    opts?.signal?.removeEventListener("abort", onCallerAbort);
  }
}

async function downloadPackTransfer(
  entry: PackCatalogEntry,
  signal: AbortSignal,
  noteProgress: () => void,
): Promise<PackDownloadResult> {
  const finalPath = packsDataPath(entry.filename);
  const partPath = `${finalPath}.part`;
  mkdirSync(dirname(finalPath), { recursive: true });

  // Si ya está instalado y verificado contra el pin vigente, no
  // hay nada que bajar. Si lo que hay no verifica contra el pin
  // (una edición anterior tras avanzar el catálogo, o unos bytes
  // que no son los del pin), no bloquea la actualización: sigue
  // en su sitio sirviendo como edición anterior hasta que la
  // descarga nueva verifique entera y el renombrado la cambie
  // (la regla de actualización de la etapa, §4.4). Nada que no
  // verifique llega nunca al nombre final por esta vía: el
  // renombrado solo ocurre tras verificar el `.part`.
  const existing = await stat(finalPath).catch(() => null);
  if (existing?.isFile()) {
    const verified = await verifyPackFile(finalPath, entry).then(
      () => true,
      () => false,
    );
    if (verified) {
      return { file: finalPath, bytes: existing.size, resumedFrom: existing.size };
    }
  }

  // D-8: el productor del registro de red de la puerta de
  // paquetes. El start vive aquí, pasada la compuerta de la
  // envoltura y la salida sin red de lo ya instalado y
  // verificado (que no es una descarga y no asienta nada):
  // desde aquí la instalación toca la red o cierra un
  // `.part` pendiente. El complete se asienta tras el
  // renombrado verificado; el failed, en la salida de error
  // que no sea pausa (la pausa no es un resultado de red,
  // como en el gestor de modelos). Este productor cubre por
  // función a toda familia del catálogo, también la de
  // lugares de E14, que nace sobre esta misma puerta.
  networkAudit.log({
    kind: "download_start",
    endpoint: sanitizeEndpoint(entry.sourceUrl),
    assetId: entry.id,
    bytesExpected: entry.sizeBytes,
    bytesReceived: 0,
  });
  const audit = { received: 0 };
  try {
    return await downloadPackTransferBody(entry, signal, finalPath, partPath, audit, noteProgress);
  } catch (err) {
    if (!(err instanceof DownloadPaused)) {
      networkAudit.log({
        kind: "download_failed",
        endpoint: sanitizeEndpoint(entry.sourceUrl),
        assetId: entry.id,
        bytesExpected: entry.sizeBytes,
        bytesReceived: audit.received,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    throw err;
  }
}

async function downloadPackTransferBody(
  entry: PackCatalogEntry,
  signal: AbortSignal,
  finalPath: string,
  partPath: string,
  audit: { received: number },
  noteProgress: () => void,
): Promise<PackDownloadResult> {
  let resumeFrom = 0;
  const part = await stat(partPath).catch(() => null);
  if (part?.isFile()) {
    if (part.size > entry.sizeBytes) {
      // Un .part mayor que el fichero entero no puede ser de esta
      // descarga: corrupto, se borra y se empieza de cero.
      await rm(partPath, { force: true });
    } else if (part.size === entry.sizeBytes) {
      // Un .part completo pero corrupto se borra al fallar la
      // verificación, igual que en la vía de modelos: si se
      // quedara, cada llamada repetiría el mismo rechazo.
      await verifyPackFile(partPath, entry).catch(async (err) => {
        await rm(partPath, { force: true });
        throw err;
      });
      // H-1 (ronda 14): el paquete se cierra antes del
      // renombrado, pegado a él y tras verificar: en
      // Windows el manejador vivo de node:sqlite haría
      // fallar el rename dentro de la sesión.
      await closePack(entry.id).catch(() => {});
      await rename(partPath, finalPath);
      await recordInstall(entry, finalPath);
      // D-8: el cierre de un `.part` completo y verificado
      // completa la instalación que el start abrió.
      networkAudit.log({
        kind: "download_complete",
        endpoint: sanitizeEndpoint(entry.sourceUrl),
        assetId: entry.id,
        bytesExpected: entry.sizeBytes,
        bytesReceived: part.size,
      });
      return { file: finalPath, bytes: part.size, resumedFrom: part.size };
    } else {
      resumeFrom = part.size;
    }
  }

  // Pausa antes de la red: abortada al llegar aquí, la
  // descarga no pide nada y el .part queda como estaba.
  if (signal.aborted) throw new DownloadPaused(entry.id);
  const headers: Record<string, string> = {};
  if (resumeFrom > 0) headers.Range = `bytes=${resumeFrom}-`;
  const response = await fetchPackResponse(entry, headers, signal).catch((err: unknown) => {
    if (signal.aborted) throw new DownloadPaused(entry.id);
    throw err;
  });
  // Las cabeceras son progreso: el vigilante se rearma.
  noteProgress();
  if (!response.ok || !response.body) {
    throw new LoadRefusal(
      `download failed for ${entry.id}: HTTP ${response.status} from the publisher. The partial file is kept for resume.`,
    );
  }
  const verdict = resumeVerdict(response, resumeFrom, entry.sizeBytes);
  if (verdict === "refuse") {
    // No se abre el stream: el .part queda byte a byte como
    // estaba, para reanudar en el siguiente intento.
    throw new LoadRefusal(
      `download refused for ${entry.id}: the server answered the range request with a 206 that does not continue at byte ${resumeFrom}. The partial file is kept for resume.`,
    );
  }
  const append = verdict === "append";
  if (!append) resumeFrom = 0;
  // Cura 19 de la ronda 2 (H-21): el tope en vuelo VA-10,
  // en la forma del descargador gemelo de modelos
  // (core/download.ts): un contador entre la fuente y el
  // fichero suma los bytes (desde resumeFrom cuando la
  // reanudación añade) y aborta en el acto si el total
  // supera los bytes del pin. Al cobrar el aborto, el
  // .part se borra entero: un cuerpo que se pasa del pin
  // no es un parcial reanudable, es un cuerpo sin fin o
  // corrupto. Sin esta pieza, el cuerpo entero aterrizaba
  // en disco antes de que la verificación pudiera
  // rechazar nada.
  let received = resumeFrom;
  audit.received = received;
  let capBreached = false;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;
      audit.received = received;
      // Cada tramo es progreso: el vigilante se rearma.
      noteProgress();
      if (received > entry.sizeBytes) {
        capBreached = true;
        callback(new Error("download cap breached"));
        return;
      }
      callback(null, chunk);
    },
  });
  const out = createWriteStream(partPath, { flags: append ? "a" : "w" });
  try {
    await pipeline(Readable.fromWeb(response.body as never), counter, out);
  } catch (err) {
    if (capBreached) {
      await rm(partPath, { force: true });
      throw new LoadRefusal(
        `download refused for ${entry.id}: the publisher sent more bytes than the ${entry.sizeBytes} the catalog declares. The overrun body was discarded; it is not a resumable partial.`,
      );
    }
    // El aborto a mitad de transferencia es la pausa:
    // el .part conserva lo escrito y no hay diario.
    if (signal.aborted) throw new DownloadPaused(entry.id);
    throw err;
  }

  // La transferencia entera es progreso: la verificación
  // que sigue es trabajo local, no silencio del servidor,
  // y el vigilante se rearma antes de entrar en ella.
  noteProgress();
  // Pausa tras la transferencia y antes de verificar:
  // un .part completo pero sin verificar no se renombra
  // por una descarga ya detenida; la siguiente llamada
  // lo verifica en su rama de .part completo.
  if (signal.aborted) throw new DownloadPaused(entry.id);
  // Verificación sobre el .part, rename atómico solo tras verificar.
  await verifyPackFile(partPath, entry).catch(async (err) => {
    await rm(partPath, { force: true });
    throw err;
  });
  // H-1 (ronda 14): el cierre antes del renombrado, como
  // en la rama del .part completo de arriba.
  await closePack(entry.id).catch(() => {});
  await rename(partPath, finalPath);
  await recordInstall(entry, finalPath);
  // D-8: el complete tras el renombrado atómico del fichero
  // verificado contra su pin, con los bytes totales.
  networkAudit.log({
    kind: "download_complete",
    endpoint: sanitizeEndpoint(entry.sourceUrl),
    assetId: entry.id,
    bytesExpected: entry.sizeBytes,
    bytesReceived: entry.sizeBytes,
  });
  return { file: finalPath, bytes: entry.sizeBytes, resumedFrom: resumeFrom };
}
