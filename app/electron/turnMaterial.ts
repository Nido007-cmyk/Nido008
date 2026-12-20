/**
 * Textos de la superficie, material de los adjuntos del turno, el PDF de
 * prensa y la limpieza de temporales. Salieron de services.ts sin cambios;
 * services.ts los sigue reexportando.
 */
import { mkdir, readFile, readdir, rm, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { app, BrowserWindow } from "electron";
import { extractPdfPages } from "../../src/services/pdfText.js";
import { isOcrAvailable, recognizeImageText, type OcrLang } from "../../src/services/ocr.js";
import { MAX_IMPORT_PDF_PAGES } from "../../src/services/attachmentPolicy.js";
import { type Lang } from "./services.ts";
import { residentLocale } from "./localeBundles.ts";

// ---------------------------------------------------------------------
// El turno
// ---------------------------------------------------------------------

export function stringsFor(lang: Lang): Record<string, unknown> {
  // ARR-P4: el paquete sale del registro perezoso de
  // localeBundles (residente, o el inglés como degradación
  // declarada para un idioma aún no cargado).
  return residentLocale(lang);
}

export function surfaceString(lang: Lang, key: string): string {
  const pc = (stringsFor(lang) as Record<string, unknown>).pcSurface as
    | Record<string, unknown>
    | undefined;
  const v = pc?.[key];
  return typeof v === "string" ? v : key;
}

/** El tope de materia por adjunto en un turno: lo que pasa de ahí se nombra recortado en el propio bloque, nunca se corta en silencio. */
export const ATTACHMENT_MATERIAL_CAP = 24_000;

/**
 * La barrida de los temporales en claro de la carcasa
 * (caza ronda 3): los dos directorios que viven fuera
 * de la bóveda y que ninguna barrida recogía. El de
 * arrastre guarda el Markdown de la conversación que
 * el sistema está arrastrando (startDrag no tiene fin
 * observable: no hay borrado tras la entrega, y su
 * protección es esta barrida en los bordes de la
 * sesión); el de pegado guarda el adjunto en claro
 * mientras se extrae su texto (su camino normal borra
 * en su finally; aquí se recoge el huérfano de una
 * muerte del proceso a mitad de turno). Se invoca al
 * bloquear y al desbloquear: en los dos bordes ningún
 * fichero de estos directorios puede estar vivo (el
 * arrastre exige sesión abierta y gesto; el temporal
 * de pegado solo vive dentro de un turno, que exige
 * sesión), así que no hay registro de vivos ni lista
 * de conservación. Solo ficheros de nivel superior,
 * errores tragados por fichero, y devuelve cuántos
 * borró. Exportada para la batería, como la casa
 * exporta sus interiores.
 */
/** Sesión en memoria (sin «persist:») solo para imprimir. */
export const PRESS_PARTITION = "nido-press";

/**
 * Press: la construcción del PDF. Una ventana fuera de
 * pantalla con las preferencias seguras de la carcasa
 * (integración de Node apagada, aislamiento de contexto,
 * sin navegación ni apertura de ventanas) carga el HTML
 * compuesto — que no contiene ninguna referencia
 * externa: lo único que carga es el documento de la
 * persona — y lo imprime. La ventana se cierra al
 * terminar, en éxito y en fallo.
 */
export async function buildPressPdf(
  html: string,
  printOptions: Parameters<Electron.WebContents["printToPDF"]>[0],
): Promise<Buffer> {
  // Auditoría 2026-12-15 (PS8): el documento es de la persona y
  // puede traer HTML ajeno. La ventana de imprimir no ejecuta
  // JavaScript y vive en una sesión en memoria propia que cancela
  // toda petición que no sea el propio documento (data:), así que
  // una imagen o un estilo remotos no pueden llamar a la red.
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      javascript: false,
      partition: PRESS_PARTITION,
    },
  });
  try {
    win.webContents.session.webRequest.onBeforeRequest((details, callback) => {
      callback({ cancel: !details.url.startsWith("data:") });
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    await win.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(html)}`,
    );
    return await win.webContents.printToPDF(printOptions);
  } finally {
    if (!win.isDestroyed()) win.close();
  }
}

export async function sweepShellTempDirs(): Promise<number> {
  const base = app.getPath("userData");
  let deleted = 0;
  // photo-tmp: las copias preparadas de las fotos que se
  // preguntan al modelo de visión (src/vision/photoPrep.ts);
  // cada pregunta borra la suya, y esto barre las de un cierre
  // a medias.
  for (const name of ["export-tmp", "paste-tmp", "photo-tmp"]) {
    const dir = path.join(base, name);
    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      continue;
    }
    for (const entry of names) {
      try {
        const info = await stat(path.join(dir, entry));
        if (info.isDirectory()) continue;
        await rm(path.join(dir, entry), { force: true });
        deleted++;
      } catch {
        // Por fichero: un resto que no se puede borrar
        // no bloquea el resto.
      }
    }
  }
  return deleted;
}

/**
 * E11 (pasos 2 y 3): la materia adjunta del composer se
 * compone en el texto del turno, en un bloque visible que
 * nombra cada fichero: lo que la persona ve en su mensaje
 * es lo que el modelo recibe. Nada se indexa en silencio
 * (la Biblioteca tiene su confirmación de E6) y nada se
 * esconde: la extracción es la de la casa (el texto se lee
 * con su tope, el PDF pasa por el lector del importador,
 * la imagen por el OCR si está disponible) y lo que no da
 * texto lo dice el propio bloque. El título de la
 * conversación y las consultas guardadas de las sesiones
 * quedan con las palabras de la persona; la materia vive
 * en el turno.
 */
export async function composeTurnMaterial(
  text: string,
  attachments:
    | { name: string; kind: string; path?: string; dataBase64?: string }[]
    | undefined,
  lang: Lang,
): Promise<string> {
  if (!attachments || attachments.length === 0) return text;
  const blocks: string[] = [];
  for (const att of attachments) {
    let body = "";
    // Ronda 10, cura 7 (hallazgo 8): la causa del vacío,
    // fijada donde el vacío nace. Sin causa de fallo, el
    // vacío se nombra como hoy («sin texto extraíble»: la
    // imagen se leyó y no trae texto, el PDF trae páginas
    // sin texto — el PDF escaneado entre ellos, que es
    // verdad en esta vía, que nunca pasa OCR sobre páginas).
    let emptyNote: string | null = null;
    let tmpPath: string | null = null;
    try {
      let filePath =
        typeof att.path === "string" && att.path.length > 0 ? att.path : null;
      if (!filePath && typeof att.dataBase64 === "string" && att.dataBase64.length > 0) {
        const dir = path.join(app.getPath("userData"), "paste-tmp");
        // PS12: los temporales solo para esta cuenta del sistema.
        await mkdir(dir, { recursive: true, mode: 0o700 });
        tmpPath = path.join(
          dir,
          `pegado-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        );
        await writeFile(tmpPath, Buffer.from(att.dataBase64, "base64"), { mode: 0o600 });
        filePath = tmpPath;
      }
      if (filePath) {
        if (att.kind === "text") {
          const buf = await readFile(filePath);
          body = new TextDecoder().decode(buf.subarray(0, ATTACHMENT_MATERIAL_CAP * 4));
        } else if (att.kind === "pdf") {
          const pages = await extractPdfPages(
            filePath,
            MAX_IMPORT_PDF_PAGES,
            ATTACHMENT_MATERIAL_CAP,
          ).catch(() => {
            emptyNote = "attachedUnreadable";
            return [] as Awaited<ReturnType<typeof extractPdfPages>>;
          });
          body = pages.map((p) => p.texto).join("\n");
        } else if (att.kind === "image") {
          if (await isOcrAvailable().catch(() => false)) {
            body = await recognizeImageText(filePath, lang as OcrLang).catch(() => {
              emptyNote = "attachedOcrFailed";
              return "";
            });
          } else {
            emptyNote = "attachedImageNoOcr";
          }
        }
      }
    } catch {
      body = "";
      emptyNote = "attachedUnreadable";
    } finally {
      if (tmpPath) await unlink(tmpPath).catch(() => undefined);
    }
    let shown = body.trim();
    let truncatedNote = "";
    if (shown.length > ATTACHMENT_MATERIAL_CAP) {
      shown = shown.slice(0, ATTACHMENT_MATERIAL_CAP);
      truncatedNote = `\n[${surfaceString(lang, "attachedTruncated")}]`;
    }
    if (shown.length === 0) shown = surfaceString(lang, emptyNote ?? "attachedNoText");
    blocks.push(
      `[${surfaceString(lang, "attachedMaterial")}: ${att.name}]\n${shown}${truncatedNote}`,
    );
  }
  return `${text}\n\n${blocks.join("\n\n")}`;
}
