/**
 * Preparar la foto para el modelo de visión.
 *
 * La foto que el usuario adjunta nunca llega tal cual al motor:
 * se lee, se mide su cabecera sin decodificar (la misma sonda y
 * el mismo tope de píxeles que el OCR, para que una imagen
 * bomba no tumbe la app), se decodifica con el lienzo que ya
 * va empaquetado, se reduce a un lado máximo y se vuelve a
 * codificar en PNG. Al recodificar se pierden los metadatos
 * (EXIF con la ubicación o el modelo de la cámara): el modelo
 * ve solo los píxeles.
 *
 * La copia vive en una carpeta propia del perfil (0o700, el
 * archivo 0o600) y se borra al terminar la pregunta. Si la app
 * se cierra a medias, el barrido de arranque vacía la carpeta.
 * La foto no se guarda nunca en el historial.
 */
import { randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { MAX_OCR_IMAGE_PIXELS } from "../services/attachmentPolicy.js";
import { imagePixelSize } from "../services/ocrEngine.js";

/** Lado máximo de la copia: de sobra para el proyector, que trocea en teselas. */
export const PHOTO_MAX_SIDE = 1536;

/**
 * Tope de bytes de la foto, mirado antes de leerla: ninguna foto
 * de verdad llega a esto, y un fichero gigante no entra en RAM.
 */
export const PHOTO_MAX_BYTES = 64 * 1024 * 1024;

/** Nombre de la carpeta de copias dentro del perfil de usuario. */
export const PHOTO_TMP_DIR = "photo-tmp";

/** La foto no se pudo leer o supera un tope (de bytes o de píxeles). */
export class PhotoUnreadableError extends Error {
  readonly code = "photo_unreadable";
  constructor(readonly reason: "too_big" | "undecodable", detail?: string) {
    super(detail ? `photo_unreadable: ${reason}: ${detail}` : `photo_unreadable: ${reason}`);
  }
}

/** Lo mínimo del lienzo que se usa; los tests lo sustituyen. */
export interface PhotoCanvas {
  loadImage(bytes: Buffer): Promise<{ width: number; height: number }>;
  drawPng(image: unknown, width: number, height: number): Promise<Buffer>;
}

async function realCanvas(): Promise<PhotoCanvas> {
  const canvas = await import("@napi-rs/canvas");
  return {
    loadImage: (bytes) => canvas.loadImage(bytes),
    async drawPng(image, width, height) {
      const target = canvas.createCanvas(width, height);
      const ctx = target.getContext("2d");
      ctx.drawImage(image as Parameters<typeof ctx.drawImage>[0], 0, 0, width, height);
      return target.encode("png");
    },
  };
}

/** Medidas de la copia: conserva la proporción y nunca agranda. */
export function photoTargetSize(
  width: number,
  height: number,
  maxSide: number = PHOTO_MAX_SIDE,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Crea la copia preparada de `source` dentro de `destDir` y
 * devuelve su ruta. Lanza PhotoUnreadableError si la imagen
 * supera el tope o el lienzo no la sabe decodificar.
 */
export async function preparePhotoCopy(
  source: string | Uint8Array,
  destDir: string,
  canvas?: PhotoCanvas,
): Promise<string> {
  // El tamaño se mira ANTES de leer (hallazgo F-1 de la caza de
  // errores del 2026-12-16): la sonda de píxeles protege de la
  // imagen bomba de píxeles, pero un fichero de varios GB con una
  // cabecera válida entraba entero en RAM antes de que ninguna
  // guarda pudiera rechazarlo. Si el stat falla, manda el error
  // de la lectura de después, como hasta ahora.
  if (typeof source === "string") {
    const st = await stat(source).catch(() => null); // silencio-justificado: si el stat falla, la lectura de justo después da el error de verdad
    if (st && st.size > PHOTO_MAX_BYTES) {
      throw new PhotoUnreadableError("too_big", `${st.size} bytes`);
    }
  } else if (source.byteLength > PHOTO_MAX_BYTES) {
    throw new PhotoUnreadableError("too_big", `${source.byteLength} bytes`);
  }
  // La foto llega por ruta (un fichero elegido) o en bytes (una
  // captura pegada): los bytes no pasan por ningún temporal.
  const bytes = typeof source === "string" ? await readFile(source) : Buffer.from(source);
  const declared = imagePixelSize(bytes);
  if (declared && declared.width * declared.height > MAX_OCR_IMAGE_PIXELS) {
    throw new PhotoUnreadableError("too_big", `${declared.width}x${declared.height}`);
  }
  const lienzo = canvas ?? (await realCanvas());
  let image: { width: number; height: number };
  try {
    image = await lienzo.loadImage(bytes);
  } catch (err) {
    throw new PhotoUnreadableError("undecodable", String((err as Error)?.message ?? err));
  }
  if (!(image.width > 0 && image.height > 0)) {
    throw new PhotoUnreadableError("undecodable", "empty image");
  }
  // Lo que la cabecera no dejó medir (BMP, por ejemplo) se
  // comprueba ya decodificado.
  if (image.width * image.height > MAX_OCR_IMAGE_PIXELS) {
    throw new PhotoUnreadableError("too_big", `${image.width}x${image.height}`);
  }
  const size = photoTargetSize(image.width, image.height);
  const png = await lienzo.drawPng(image, size.width, size.height);
  await mkdir(destDir, { recursive: true, mode: 0o700 });
  await chmod(destDir, 0o700).catch(() => undefined); // silencio-justificado: en Windows chmod no aplica; mkdir ya pidió 0o700
  const out = join(destDir, `${randomUUID()}.png`);
  await writeFile(out, png, { mode: 0o600 });
  return out;
}

/** Borra la copia; no falla si ya no está. */
export async function deletePhotoCopy(path: string): Promise<void> {
  await rm(path, { force: true });
}
