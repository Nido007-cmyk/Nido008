/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * ocrEngine.ts — el motor de OCR de PC (E6, paso 6):
 * tesseract.js 7.0.0 fijado exacto con los datos 4.0.0 de
 * spa/eng/por de los paquetes @tesseract.js-data, ejecutado en
 * su worker, sin red: los datos se preparan UNA vez en una
 * carpeta local (los tres paquetes traen cada uno su idioma;
 * el motor necesita una sola carpeta con los tres) y el worker
 * lee solo de ahí (cacheMethod: none, langPath local).
 *
 * La decisión del lienzo (O-02) se cierra en este paso con su
 * criterio firmado: pintar una página de PDF a imagen se hace
 * con pdfjs sobre @napi-rs/canvas 1.1.1 (licencia MIT, sin
 * superficie de red), el píxel vive SOLO en memoria (lienzo →
 * PNG en un Buffer → worker) y nunca toca un fichero temporal
 * en claro. La alternativa (pintar en una ventana oculta del
 * renderizador) queda descartada con su motivo: acoplaría el
 * motor del proceso principal a una ventana viva y no corre
 * fuera de la app abierta; el lienzo en el principal corre
 * igual en la app y en las baterías.
 *
 * El dirimen HEIC/HEIF/AVIF en esta VM (firma 4): ningún
 * decodificador local de la cadena (leptonica de tesseract.js,
 * Skia de @napi-rs/canvas en Linux) lee esos formatos aquí, y
 * no hay muestra que lo pruebe en sentido contrario: salen
 * del catálogo de importación de la v1 con el error honesto
 * imageNoOcr (el importador los nombra sin intentarlo), y su
 * cierre formal es la pierna de Windows de E12 (W-11).
 * `heifDecodable` lleva el resultado del dirimen: false.
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { NidoOcrNative } from "./ocr.js";
import { MAX_IMPORT_PDF_PAGES, MAX_OCR_IMAGE_PIXELS } from "./attachmentPolicy.js";
import { esPaginaEscaneada, type PaginaTexto } from "./pdfText.js";

/** El resultado del dirimen HEIC/HEIF/AVIF en esta máquina (ver la cabecera). */
export const heifDecodable = false;

type CodedError = Error & { code: string };
function coded(code: string, message: string): CodedError {
  return Object.assign(new Error(message), { code });
}

const TESSDATA_VERSION = "4.0.0";
const TESS_LANGS = ["spa", "eng", "por"] as const;

let ocrDataDir: string | null = null;
/** La carpeta de datos del motor, registrada por la carcasa (su directorio de datos de la app). */
export function setOcrDataDir(dir: string | null): void {
  ocrDataDir = dir;
}

let stagedDir: string | null = null;
/**
 * Prepara la carpeta única de datos: copia los traineddata de
 * los tres paquetes a una carpeta local si faltan o difieren
 * en tamaño. Son datos del motor (públicos, fijados por el
 * lockfile), no datos de la persona.
 */
function ensureTessdataDir(): string {
  if (stagedDir) return stagedDir;
  const base = ocrDataDir ?? join(tmpdir(), "nido-tessdata");
  const dir = join(base, TESSDATA_VERSION);
  mkdirSync(dir, { recursive: true });
  const require = createRequire(import.meta.url);
  for (const lang of TESS_LANGS) {
    const pkgDir = dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`));
    const src = join(pkgDir, TESSDATA_VERSION, `${lang}.traineddata.gz`);
    const dest = join(dir, `${lang}.traineddata.gz`);
    if (!existsSync(dest) || statSync(dest).size !== statSync(src).size) {
      copyFileSync(src, dest);
    }
  }
  stagedDir = dir;
  return dir;
}

interface TessWorker {
  recognize: (image: Buffer) => Promise<{ data: { text: string } }>;
  terminate: () => Promise<void>;
}

const workers = new Map<string, Promise<TessWorker>>();
let workerChain: Promise<unknown> = Promise.resolve();

/**
 * F-18: los plazos del vigilante del motor. Como el de
 * la costura (ocr.ts), el valor de producción es
 * generoso a propósito (180 s, la vara de OCRmyPDF por
 * página): un reconocimiento legítimo tarda segundos
 * incluso en esta VM, y un plazo corto disfrazado
 * dejaría sin servir el OCR lento de una máquina
 * débil. El vigilante no acota el trabajo sano: acota
 * la muerte silenciosa (el trabajador que muere
 * dentro de WASM y no asienta jamás, con CPU ~0).
 */
export const OCR_ENGINE_CREATE_TIMEOUT_MS = 180_000;
export const OCR_ENGINE_RECOGNIZE_TIMEOUT_MS = 180_000;

let engineTimeouts: { createMs: number; recognizeMs: number } | null = null;
/** Tests: inyecta los plazos del motor sin tocar los de producción. */
export function _setOcrEngineTimeoutsForTests(
  t: { createMs?: number; recognizeMs?: number } | null,
): void {
  engineTimeouts = t
    ? {
        createMs: t.createMs ?? OCR_ENGINE_CREATE_TIMEOUT_MS,
        recognizeMs: t.recognizeMs ?? OCR_ENGINE_RECOGNIZE_TIMEOUT_MS,
      }
    : null;
}
const createTimeoutMs = (): number => engineTimeouts?.createMs ?? OCR_ENGINE_CREATE_TIMEOUT_MS;
const recognizeTimeoutMs = (): number =>
  engineTimeouts?.recognizeMs ?? OCR_ENGINE_RECOGNIZE_TIMEOUT_MS;

const DEADLINE = Symbol("ocrDeadline");
type DeadlineCoded = CodedError & { [DEADLINE]?: true };
const isDeadline = (e: unknown): boolean =>
  typeof e === "object" && e !== null && (e as DeadlineCoded)[DEADLINE] === true;

/** La carrera del vigilante del motor: asienta siempre, con el dato o con el plazo. */
function withDeadline<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(Object.assign(coded("OCR_FAILED", message), { [DEADLINE]: true }));
    }, ms);
    p.then(
      (v) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/**
 * F-18 (P-2): la muerte declarada de un spec. Cuando el
 * vigilante declara muerto el trabajador de un spec,
 * los reconocimientos de ese spec que YA estaban
 * encolados en la cadena al declararse la muerte
 * (su secuencia es menor o igual que la última
 * encolada en ese instante) se asientan en corto con
 * el mismo error: no pagan cada uno su plazo entero
 * en serie contra el mismo cadáver ni se intentan
 * contra él. Una llamada que llega DESPUÉS de la
 * muerte tiene secuencia mayor y nace limpia, con
 * trabajador nuevo.
 */
interface SpecDeath {
  error: CodedError;
  untilSeq: number;
}
const specDeaths = new Map<string, SpecDeath>();
let chainSeq = 0;

function declareDeath(spec: string, error: CodedError): void {
  specDeaths.set(spec, { error, untilSeq: chainSeq });
}

function getWorker(spec: string): Promise<TessWorker> {
  let w = workers.get(spec);
  if (!w) {
    const created = (async () => {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker(spec, 1, {
        langPath: ensureTessdataDir(),
        cacheMethod: "none",
        logger: () => {},
        // F-18 (P-1, complemento): con el errorHandler
        // registrado, parte de los abortos WASM de
        // tesseract.js llegan como error capturable al
        // instante (issue #602) en vez de no llegar
        // nunca; el aviso expulsa el spec y declara su
        // muerte para los encolados. Nunca sustituye al
        // vigilante: hay modos de muerte (en initialize)
        // en los que el handler no recibe nada, y la
        // garantía sigue siendo el plazo.
        errorHandler: () => {
          if (workers.get(spec) === w) {
            workers.delete(spec);
            declareDeath(
              spec,
              coded("OCR_FAILED", "The OCR worker reported an error and was expelled (F-18)."),
            );
          }
        },
      } as never);
      return worker as unknown as TessWorker;
    })();
    w = withDeadline(
      created,
      createTimeoutMs(),
      `OCR worker creation did not settle within ${createTimeoutMs()} ms (F-18 deadline).`,
    );
    workers.set(spec, w);
    // Ronda 15 (H-4): la caché cacheaba la PROMESA, y una
    // creación rechazada (la copia de datos a un directorio
    // no escribible) quedaba reproducida toda la sesión
    // mientras isOcrAvailable() seguía diciendo que el
    // módulo está. La promesa rechazada se expulsa: el
    // siguiente reconocimiento crea de nuevo, y si la causa
    // persiste, cada intento falla en voz alta intentándolo.
    w.catch(() => {
      if (workers.get(spec) === w) workers.delete(spec);
    });
    // F-18: si el plazo mató la espera pero la creación
    // asienta tarde, ese trabajador nació huérfano (ya no
    // es el del mapa): se termina en mejor esfuerzo para
    // no dejar el WASM vivo fuera de la caché.
    created.then(
      (worker) => {
        if (workers.get(spec) !== w) void worker.terminate().catch(() => {});
      },
      () => {},
    );
  }
  return w;
}

/** Reconoce con el worker del spec, en serie: un worker hace un trabajo cada vez. */
async function recognizeWithSpec(spec: string, image: Buffer): Promise<string> {
  const seq = ++chainSeq;
  const run = async () => {
    // P-2: un trabajo encolado antes de la muerte de su
    // spec se asienta en corto con el error de la muerte.
    const death = specDeaths.get(spec);
    if (death && seq <= death.untilSeq) throw death.error;
    const wp = getWorker(spec);
    let worker: TessWorker;
    try {
      worker = await wp;
    } catch (e) {
      // La creación que nunca asienta es la misma muerte
      // que H-4 no cubría (H-4 expulsa la RECHAZADA): al
      // vencer su plazo se expulsa y se declara, para que
      // los encolados no paguen otro plazo contra ella.
      if (isDeadline(e)) {
        if (workers.get(spec) === wp) workers.delete(spec);
        declareDeath(spec, e as CodedError);
      }
      throw e;
    }
    try {
      const { data } = await withDeadline(
        worker.recognize(image),
        recognizeTimeoutMs(),
        `OCR recognition did not settle within ${recognizeTimeoutMs()} ms (F-18 deadline).`,
      );
      return data.text;
    } catch (e) {
      if (isDeadline(e)) {
        // El trabajador murió reconociendo: se expulsa del
        // mapa y se declara su muerte. Terminarlo es mejor
        // esfuerzo y NUNCA se espera (P-4): sobre un WASM
        // muerto, terminate() puede no volver tampoco, y
        // esperarlo reintroduciría el cuelgue de F-18.
        if (workers.get(spec) === wp) workers.delete(spec);
        declareDeath(spec, e as CodedError);
        void worker.terminate().catch(() => {});
      }
      throw e;
    }
  };
  const result = workerChain.then(run, run);
  workerChain = result.catch(() => {});
  return result;
}

/** Cierra los workers (las baterías y el apagado ordenado de la app). */
export async function terminateOcrEngine(): Promise<void> {
  const all = [...workers.values()];
  workers.clear();
  await Promise.allSettled(
    all.map(async (w) => {
      await (await w).terminate();
    }),
  );
}

/**
 * Ronda 15 (H-4): el tamaño declarado de una imagen, leído de
 * su cabecera sin decodificar un píxel — las cuatro magias
 * que el despacho admite (PNG por su IHDR, GIF por su
 * pantalla lógica, JPEG recorriendo segmentos hasta
 * SOF0/SOF2, WebP en sus tres variantes). null ante lo
 * desconocido o ilegible: la sonda solo bloquea lo que
 * puede medir, y lo que no sabe medir sigue al worker
 * como siempre.
 */
export function imagePixelSize(bytes: Uint8Array): { width: number; height: number } | null {
  const u16le = (at: number) => bytes[at] | (bytes[at + 1] << 8);
  const u16be = (at: number) => (bytes[at] << 8) | bytes[at + 1];
  const u32be = (at: number) =>
    ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
  const ascii = (from: number, to: number) => {
    let out = "";
    for (let i = from; i < to && i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return out;
  };
  // PNG: firma de 8 bytes y el IHDR con ancho y alto BE en 16 y 20.
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    ascii(12, 16) === "IHDR"
  ) {
    return { width: u32be(16), height: u32be(20) };
  }
  // GIF: cabecera de 6 y la pantalla lógica LE en 6 y 8.
  if (bytes.length >= 10 && (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a")) {
    return { width: u16le(6), height: u16le(8) };
  }
  // JPEG: del SOI se recorren los segmentos hasta un SOF0/SOF2,
  // que lleva precisión (1), alto (2 BE) y ancho (2 BE).
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let at = 2;
    while (at + 4 <= bytes.length) {
      if (bytes[at] !== 0xff) return null;
      const marker = bytes[at + 1];
      if (marker === 0xc0 || marker === 0xc2) {
        if (at + 9 > bytes.length) return null;
        return { width: u16be(at + 7), height: u16be(at + 5) };
      }
      // Marcadores sin longitud: SOI, EOI, RSTn y TEM.
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
        at += 2;
        continue;
      }
      const len = u16be(at + 2);
      if (len < 2) return null;
      at += 2 + len;
    }
    return null;
  }
  // WebP: RIFF/WEBP y la variante del primer trozo.
  if (bytes.length >= 30 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    const kind = ascii(12, 16);
    if (kind === "VP8X") {
      const width = (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)) + 1;
      const height = (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)) + 1;
      return { width, height };
    }
    if (kind === "VP8L" && bytes[20] === 0x2f) {
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (kind === "VP8 ") {
      // La trama empieza tras la etiqueta de 3 y el escalado
      // de 3: ancho y alto de 14 bits LE en 26 y 28.
      if (bytes.length < 30) return null;
      return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    }
    return null;
  }
  return null;
}

/**
 * F-18 (P-3): ¿es la magia de estos bytes una de las
 * cuatro que la sonda conoce? La puerta estrecha solo
 * se aplica a magia CONOCIDA cuya cabecera no se pudo
 * leer para el tamaño: el formato desconocido (TIFF,
 * BMP, PNM, que Leptonica sí lee) no es ilegible, es
 * no medido, y sigue al worker como siempre.
 */
export function imageHeaderKnownMagic(bytes: Uint8Array): boolean {
  const ascii = (from: number, to: number) => {
    let out = "";
    for (let i = from; i < to && i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
    return out;
  };
  // PNG: la firma de 8 bytes.
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return true;
  }
  // GIF: la cabecera de 6.
  if (bytes.length >= 6 && (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a")) return true;
  // JPEG: el SOI.
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) return true;
  // WebP: RIFF/WEBP.
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return true;
  return false;
}

async function recognize(uri: string, spec: string): Promise<string> {
  let bytes: Buffer;
  try {
    bytes = await readFile(uri);
  } catch (e) {
    throw coded("OCR_FAILED", e instanceof Error ? e.message : String(e));
  }
  // Ronda 15 (H-4): la sonda va antes de entregar los bytes
  // al worker — lo que pasa del tope muere en la puerta con
  // su código propio, sin decodificar un solo píxel.
  const size = imagePixelSize(bytes);
  if (size && size.width * size.height > MAX_OCR_IMAGE_PIXELS) {
    throw coded(
      "IMAGE_TOO_MANY_PIXELS",
      `Image declares ${size.width}x${size.height} pixels, over the ${MAX_OCR_IMAGE_PIXELS} pixel limit.`,
    );
  }
  // F-18 (P-3): la puerta estrecha. Si la magia es una de
  // las conocidas pero la sonda no pudo leer el tamaño
  // (cabecera truncada o inconsistente), el fichero
  // cierra AQUÍ con el desenlace de ilegible, en
  // milisegundos y sin entregar los bytes al worker: es
  // la muerte exacta de F-18 (el PNG de 12 B: firma
  // válida, IHDR inalcanzable) y la de todo truncado de
  // cabecera corta, que la guarda de píxeles no puede
  // medir. El null de formato desconocido NO pasa por
  // esta puerta: sigue al worker como siempre.
  if (!size && imageHeaderKnownMagic(bytes)) {
    throw coded(
      "OCR_FAILED",
      "Image header is truncated or unreadable; the file cannot be recognized (F-18 gate).",
    );
  }
  try {
    return await recognizeWithSpec(spec, bytes);
  } catch (e) {
    throw coded("OCR_FAILED", e instanceof Error ? e.message : String(e));
  }
}

// ---------------------------------------------------------------------------
// El pintado de páginas (pdfjs sobre @napi-rs/canvas)
// ---------------------------------------------------------------------------

interface PdfjsModule {
  getDocument: (params: Record<string, unknown>) => PdfLoadingTask;
  GlobalWorkerOptions: { workerSrc: string };
  OPS: Record<string, number>;
}
// La 6 retiró PDFDocumentProxy.destroy(): el desmonte vive en
// la tarea de carga que devuelve getDocument, y hay que
// quedarse la tarea para destruirla al cerrar.
interface PdfLoadingTask {
  promise: Promise<PdfDoc>;
  destroy: () => Promise<void>;
}
interface PdfDecodedImage {
  width: number;
  height: number;
  kind?: number;
  data?: Uint8Array | Uint8ClampedArray;
  bitmap?: unknown;
}
interface PdfDoc {
  numPages: number;
  getPage: (n: number) => Promise<PdfPage>;
}
interface PdfPage {
  getViewport: (params: { scale: number }) => {
    width: number;
    height: number;
    transform: number[];
  };
  getOperatorList: () => Promise<{ fnArray: number[]; argsArray: unknown[][] }>;
  objs: { get: (id: string) => PdfDecodedImage | undefined };
}

let pdfjsPromise: Promise<{ pdfjs: PdfjsModule; pkgDir: string }> | null = null;
function loadPdfjs(): Promise<{ pdfjs: PdfjsModule; pkgDir: string }> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      // pdfjs busca DOMMatrix y Path2D en el global al pintar:
      // los pone el lienzo empaquetado antes de cargarlo.
      const canvas = await import("@napi-rs/canvas");
      const g = globalThis as Record<string, unknown>;
      g.DOMMatrix = canvas.DOMMatrix;
      g.Path2D = canvas.Path2D;
      const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as PdfjsModule;
      const require = createRequire(import.meta.url);
      const pkgDir = dirname(require.resolve("pdfjs-dist/package.json"));
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
        join(pkgDir, "legacy", "build", "pdf.worker.mjs"),
      ).href;
      return { pdfjs, pkgDir };
    })();
  }
  return pdfjsPromise;
}

async function openPdf(uri: string): Promise<{ pdfjs: PdfjsModule; doc: PdfDoc; task: PdfLoadingTask; pkgDir: string }> {
  const { pdfjs, pkgDir } = await loadPdfjs();
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(uri));
  } catch (e) {
    throw coded("OCR_FAILED", e instanceof Error ? e.message : String(e));
  }
  try {
    const task = pdfjs.getDocument({
      data: bytes,
      cMapUrl: join(pkgDir, "cmaps") + "/",
      cMapPacked: true,
      standardFontDataUrl: join(pkgDir, "standard_fonts") + "/",
      useSystemFonts: false,
      verbosity: 0,
    });
    const doc = await task.promise;
    return { pdfjs, doc, task, pkgDir };
  } catch (e) {
    const name = (e as { name?: unknown })?.name;
    if (name === "PasswordException") throw coded("PASSWORD_REQUIRED", "The PDF is password-protected.");
    throw coded("OCR_FAILED", e instanceof Error ? e.message : String(e));
  }
}

/** La escala de pintado: 3x con el lado mayor acotado a 4.000 px. */
function renderScale(viewport: { width: number; height: number }): number {
  const base = Math.max(viewport.width, viewport.height);
  return Math.min(3, 4000 / Math.max(1, base));
}

async function recognizePdfPageText(uri: string, pageIndex: number, spec: string): Promise<string> {
  const canvasPkg = await import("@napi-rs/canvas");
  const { pdfjs, doc, task } = await openPdf(uri);
  try {
    if (pageIndex < 0 || pageIndex >= doc.numPages) {
      throw coded("OCR_FAILED", `Page ${pageIndex + 1} is out of range.`);
    }
    const page = await doc.getPage(pageIndex + 1);
    const unit = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: renderScale(unit) });
    const canvas = canvasPkg.createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await composePageImages(pdfjs, canvasPkg, page, ctx as never, viewport.transform);
    // El píxel va del lienzo al worker en memoria, nunca a un fichero.
    const png = canvas.toBuffer("image/png");
    return await recognizeWithSpec(spec, png);
  } finally {
    await task.destroy().catch(() => {});
  }
}

/**
 * Compone la página escaneada desde sus imágenes decodificadas
 * en vez de page.render: el pintado general de pdfjs desploma
 * el proceso en esta cadena con cualquier página que incruste
 * una imagen (medido en el paso: Node y vitest, JPEG y Flate
 * por igual; el texto solo pinta bien). La página escaneada ES
 * su imagen: la lista de operadores trae cada imagen ya
 * decodificada (datos RGB/RGBA/gris) y su transformación; se
 * vuelca cada una en su sitio sobre el lienzo. Las operaciones
 * de texto o vector no se componen: por §3.3 la capa de una
 * página escaneada no aporta texto útil y lo que el OCR lee
 * es la imagen.
 */
async function composePageImages(
  pdfjs: PdfjsModule,
  canvasPkg: typeof import("@napi-rs/canvas"),
  page: PdfPage,
  ctx: {
    save: () => void;
    restore: () => void;
    setTransform: (m: unknown) => void;
    drawImage: (img: unknown, ...rest: number[]) => void;
  },
  viewportTransform: number[],
): Promise<void> {
  const ops = await page.getOperatorList();
  const OPS = pdfjs.OPS;
  let ctm = new canvasPkg.DOMMatrix(viewportTransform);
  const stack: InstanceType<typeof canvasPkg.DOMMatrix>[] = [];
  // El espacio de imagen de PDF crece hacia arriba: pintar en
  // el cuadrado unidad exige el volteo [1 0 0 -1 0 1] que el
  // pintor de pdfjs aplica a cada imagen; sin él la página
  // sale del revés y el OCR lee basura (medido en el paso).
  const imageFlip = new canvasPkg.DOMMatrix([1, 0, 0, -1, 0, 1]);
  const paintImage = (img: PdfDecodedImage): void => {
    const temp = imageToCanvas(canvasPkg, img);
    if (!temp) return;
    ctx.save();
    ctx.setTransform(ctm.multiply(imageFlip));
    ctx.drawImage(temp, 0, 0, 1, 1);
    ctx.restore();
  };
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    const args = ops.argsArray[i];
    if (fn === OPS.save) {
      stack.push(ctm);
    } else if (fn === OPS.restore) {
      ctm = stack.pop() ?? ctm;
    } else if (fn === OPS.transform) {
      ctm = ctm.multiply(new canvasPkg.DOMMatrix(args as number[]));
    } else if (fn === OPS.paintImageXObject || fn === OPS.paintJpegXObject) {
      const img = page.objs.get(args[0] as string);
      if (img) paintImage(img);
    } else if (fn === OPS.paintInlineImageXObject) {
      const img = args[0] as PdfDecodedImage | undefined;
      if (img) paintImage(img);
    }
  }
}

/** Los datos decodificados de pdfjs a un lienzo: kind 1 =
 * gris de 1 bit empaquetado, 2 = RGB, 3 = RGBA (sus
 * ImageKind). */
function imageToCanvas(
  canvasPkg: typeof import("@napi-rs/canvas"),
  img: PdfDecodedImage,
): ReturnType<typeof import("@napi-rs/canvas").createCanvas> | null {
  const { width, height } = img;
  if (!width || !height) return null;
  const canvas = canvasPkg.createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  if (img.bitmap) {
    (ctx as unknown as { drawImage: (i: unknown, x: number, y: number) => void }).drawImage(img.bitmap, 0, 0);
    return canvas as unknown as ReturnType<typeof import("@napi-rs/canvas").createCanvas>;
  }
  const data = img.data;
  if (!data) return null;
  const rgba = new Uint8ClampedArray(width * height * 4);
  if (img.kind === 3) {
    rgba.set(data.subarray(0, rgba.length));
  } else if (img.kind === 1) {
    const rowBytes = Math.ceil(width / 8);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const bit = (data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1;
        const v = bit ? 255 : 0;
        const o = (y * width + x) * 4;
        rgba[o] = v;
        rgba[o + 1] = v;
        rgba[o + 2] = v;
        rgba[o + 3] = 255;
      }
    }
  } else {
    for (let px = 0, total = width * height; px < total; px++) {
      rgba[px * 4] = data[px * 3] ?? 0;
      rgba[px * 4 + 1] = data[px * 3 + 1] ?? 0;
      rgba[px * 4 + 2] = data[px * 3 + 2] ?? 0;
      rgba[px * 4 + 3] = 255;
    }
  }
  const imageData = ctx.createImageData(width, height);
  imageData.data.set(rgba);
  ctx.putImageData(imageData, 0, 0);
  return canvas as unknown as ReturnType<typeof import("@napi-rs/canvas").createCanvas>;
}

async function findScannedPdfPages(uri: string): Promise<number[]> {
  // La detección es la de §3.3 sobre la extracción del motor de
  // texto: página con menos de 16 caracteres útiles.
  const { pdfTextEngine } = await import("./pdfTextEngine.js");
  if (!pdfTextEngine.extractPages) throw coded("OCR_FAILED", "PDF reader not available.");
  let pages: PaginaTexto[];
  try {
    pages = await pdfTextEngine.extractPages(uri, MAX_IMPORT_PDF_PAGES);
  } catch (e) {
    const code = (e as { code?: unknown })?.code;
    if (code === "PASSWORD_REQUIRED") throw coded("PASSWORD_REQUIRED", "The PDF is password-protected.");
    throw coded("OCR_FAILED", e instanceof Error ? e.message : String(e));
  }
  return pages.filter((p) => esPaginaEscaneada(p)).map((p) => p.pagina - 1);
}

async function recognizePdfPages(
  uri: string,
  pages: number[],
  spec: string,
): Promise<string> {
  const wanted = pages.length > 0 ? pages : await findScannedPdfPages(uri);
  const parts: string[] = [];
  for (const idx of wanted) {
    parts.push(await recognizePdfPageText(uri, idx, spec));
  }
  return parts.join("\n\n");
}

export const ocrEngine: NidoOcrNative = {
  recognize,
  recognizePdfPages,
  findScannedPdfPages,
  recognizePdfPageText,
  heifDecodable,
};
