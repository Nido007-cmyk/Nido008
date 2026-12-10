/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * ocrEngine.fallo.test.ts — la batería de la ronda 15 para
 * H-4 (caza post-E12 15), contra el motor real:
 *
 * - La caché de workers cacheaba la PROMESA de creación:
 *   un rechazo (la copia de datos a un directorio no
 *   escribible) quedaba reproducido toda la sesión. La
 *   cura expulsa la promesa rechazada: el siguiente
 *   reconocimiento crea de nuevo.
 * - Ninguna sonda miraba el tamaño de la imagen: una bomba
 *   de píxeles (un PNG de pocos KB que declara cientos de
 *   megapíxeles) llegaba al decodificador. La cura sonda
 *   las cabeceras de las cuatro magias admitidas y rechaza
 *   lo que pasa de MAX_OCR_IMAGE_PIXELS antes de decodificar
 *   un solo píxel, con su código propio.
 *
 * El orden de los casos importa: la expulsión se ejercita
 * antes de que ningún reconocimiento bueno pueble la caché
 * de la sesión.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { recognizeImageText } from "./ocr.js";
import * as engineAll from "./ocrEngine.js";
import { setOcrDataDir, terminateOcrEngine } from "./ocrEngine.js";

/** La sonda de píxeles, leída del módulo con tolerancia a su ausencia (nace con la cura). */
const probeOf = (): ((bytes: Uint8Array) => { width: number; height: number } | null) => {
  const fn = (engineAll as unknown as Record<string, unknown>)["imagePixelSize"];
  if (typeof fn !== "function") throw new Error("imagePixelSize aún no existe");
  return fn as (bytes: Uint8Array) => { width: number; height: number } | null;
};

let dir = "";

function write(name: string, content: string | Uint8Array): string {
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
}

function textImage(text: string): Buffer {
  const canvas = createCanvas(1100, 220);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 1100, 220);
  ctx.fillStyle = "black";
  ctx.font = "46px sans-serif";
  ctx.fillText(text, 40, 110);
  return canvas.toBuffer("image/png");
}

/** Un PNG con la cabecera IHDR declarada y cuerpo mínimo: la bomba clásica. */
function pngHeader(width: number, height: number): Uint8Array {
  const out = new Uint8Array(8 + 4 + 4 + 13 + 4);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(out.buffer);
  view.setUint32(8, 13);
  out.set([0x49, 0x48, 0x44, 0x52], 12); // "IHDR"
  view.setUint32(16, width);
  view.setUint32(20, height);
  out[24] = 8; // profundidad de bits
  out[25] = 2; // tipo de color RGB
  return out;
}

const flat = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "nido-r15-ocrfallo-"));
});
afterAll(async () => {
  await terminateOcrEngine();
  setOcrDataDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("H-4 · el worker se expulsa al fallar su creación (ronda 15)", () => {
  it("la expulsión: una creación rechazada no queda cacheada y el siguiente reconocimiento crea de nuevo", async () => {
    const uri = write("nota.png", textImage("La presion de la caldera es dos bares"));
    // La copia de datos no puede escribirse: el directorio de
    // datos cuelga de un fichero regular.
    const blocker = write("bloqueo", "no soy un directorio");
    setOcrDataDir(join(blocker, "sub"));
    await expect(recognizeImageText(uri, "es")).rejects.toMatchObject({ code: "OCR_FAILED" });
    // Con el directorio ya válido, la misma llamada reconoce:
    // la promesa rechazada no sigue sirviendo su rechazo.
    setOcrDataDir(join(dir, "datos"));
    const text = await recognizeImageText(uri, "es");
    expect(flat(text)).toContain("presion de la caldera");
  }, 120_000);
});

describe("H-4 · la imagen gigante muere en la puerta (ronda 15)", () => {
  it("el rechazo por píxeles: un PNG que declara 6.000 × 5.000 rechaza con IMAGE_TOO_MANY_PIXELS sin decodificar", async () => {
    setOcrDataDir(join(dir, "datos"));
    const uri = write("bomba.png", pngHeader(6000, 5000));
    await expect(recognizeImageText(uri, "es")).rejects.toMatchObject({
      code: "IMAGE_TOO_MANY_PIXELS",
    });
  }, 60_000);

  it("la sonda: las cabeceras PNG, GIF, JPEG y WebP devuelven su tamaño y una magia desconocida devuelve null", () => {
    const probe = probeOf();
    expect(probe(pngHeader(800, 600))).toEqual({ width: 800, height: 600 });
    // GIF: cabecera + pantalla lógica (LE en 6 y 8).
    const gif = new Uint8Array(10);
    gif.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0); // GIF89a
    new DataView(gif.buffer).setUint16(6, 320, true);
    new DataView(gif.buffer).setUint16(8, 200, true);
    expect(probe(gif)).toEqual({ width: 320, height: 200 });
    // JPEG: SOI + APP0 + SOF0 (FFC0) con alto y ancho BE.
    const jpg = new Uint8Array([
      0xff, 0xd8, // SOI
      0xff, 0xe0, 0x00, 0x10, // APP0, longitud 16
      ...new Array<number>(14).fill(0),
      0xff, 0xc0, 0x00, 0x11, 0x08, // SOF0, longitud 17, precisión 8
      0x01, 0xe0, // alto 480
      0x02, 0x80, // ancho 640
      0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1,
    ]);
    expect(probe(jpg)).toEqual({ width: 640, height: 480 });
    // WebP VP8X: RIFF/WEBP/VP8X + ancho-1 y alto-1 de 24 bits LE en 24 y 27.
    const webp = new Uint8Array(30);
    webp.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
    webp.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
    webp.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
    webp[24] = 1023 & 0xff; webp[25] = (1023 >> 8) & 0xff; webp[26] = (1023 >> 16) & 0xff;
    webp[27] = 767 & 0xff; webp[28] = (767 >> 8) & 0xff; webp[29] = (767 >> 16) & 0xff;
    expect(probe(webp)).toEqual({ width: 1024, height: 768 });
    // Una magia desconocida no se mide: la sonda no bloquea lo que no sabe medir.
    expect(probe(new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04]))).toBeNull();
  });

  it("la sesión no se envenena: tras el rechazo por píxeles, una imagen normal se reconoce en la misma sesión", async () => {
    setOcrDataDir(join(dir, "datos"));
    const bomba = write("bomba2.png", pngHeader(9000, 9000));
    // El rechazo en sí (su código lo cobra el caso R); lo que
    // esta guarda juzga es que la sesión sigue viva tras él.
    await expect(recognizeImageText(bomba, "es")).rejects.toThrow();
    const uri = write("normal.png", textImage("La cita es el martes a las nueve"));
    const text = await recognizeImageText(uri, "es");
    expect(flat(text)).toContain("martes");
  }, 120_000);
});
