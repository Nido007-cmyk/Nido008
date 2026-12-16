import { mkdtemp, readFile, rm, stat, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import {
  PHOTO_MAX_BYTES,
  PHOTO_MAX_SIDE,
  PhotoUnreadableError,
  deletePhotoCopy,
  photoTargetSize,
  preparePhotoCopy,
} from "./photoPrep.js";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "nido-photo-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function jpegWithExif(width: number, height: number): Promise<Buffer> {
  const c = createCanvas(width, height);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#3a7";
  ctx.fillRect(0, 0, width, height);
  const jpeg = await c.encode("jpeg");
  // Segmento APP1 «Exif» con un texto reconocible tras el SOI.
  const payload = Buffer.concat([Buffer.from("Exif\0\0"), Buffer.from("GPS-SECRETO-NIDO")]);
  const len = Buffer.alloc(2);
  len.writeUInt16BE(payload.length + 2);
  return Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1]), len, payload, jpeg.subarray(2)]);
}

describe("photoTargetSize", () => {
  it("no agranda y conserva la proporción al reducir", () => {
    expect(photoTargetSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(photoTargetSize(4000, 3000)).toEqual({ width: PHOTO_MAX_SIDE, height: 1152 });
    expect(photoTargetSize(1000, 5000, 500)).toEqual({ width: 100, height: 500 });
  });
});

describe("preparePhotoCopy", () => {
  it("recodifica en PNG, reduce el lado mayor y quita el EXIF", async () => {
    const src = join(dir, "foto.jpg");
    const original = await jpegWithExif(2400, 1200);
    expect(original.includes(Buffer.from("GPS-SECRETO-NIDO"))).toBe(true);
    await writeFile(src, original);
    const out = await preparePhotoCopy(src, join(dir, "photo-tmp"));
    const bytes = await readFile(out);
    expect(bytes.subarray(1, 4).toString("ascii")).toBe("PNG");
    expect(bytes.includes(Buffer.from("GPS-SECRETO-NIDO"))).toBe(false);
    expect(bytes.includes(Buffer.from("Exif"))).toBe(false);
    const img = await loadImage(bytes);
    expect(img.width).toBe(PHOTO_MAX_SIDE);
    expect(img.height).toBe(768);
    if (process.platform !== "win32") {
      expect((await stat(out)).mode & 0o777).toBe(0o600);
      expect((await stat(join(dir, "photo-tmp"))).mode & 0o777).toBe(0o700);
    }
  });

  it("deja una foto pequeña con sus medidas", async () => {
    const c = createCanvas(40, 20);
    c.getContext("2d").fillRect(0, 0, 40, 20);
    const src = join(dir, "p.webp");
    await writeFile(src, await c.encode("webp"));
    const out = await preparePhotoCopy(src, dir);
    const img = await loadImage(await readFile(out));
    expect([img.width, img.height]).toEqual([40, 20]);
  });

  it("acepta los bytes de una captura pegada, sin ruta de origen", async () => {
    const c = createCanvas(30, 30);
    c.getContext("2d").fillRect(0, 0, 30, 30);
    const out = await preparePhotoCopy(await c.encode("png"), dir);
    const img = await loadImage(await readFile(out));
    expect([img.width, img.height]).toEqual([30, 30]);
  });

  it("rechaza sin decodificar una cabecera que declara más píxeles que el tope", async () => {
    const png = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
    png.writeUInt32BE(13, 8);
    png.write("IHDR", 12, "ascii");
    png.writeUInt32BE(20000, 16);
    png.writeUInt32BE(20000, 20);
    const src = join(dir, "bomba.png");
    await writeFile(src, png);
    let loads = 0;
    const err = await preparePhotoCopy(src, dir, {
      loadImage: async () => {
        loads++;
        return { width: 1, height: 1 };
      },
      drawPng: async () => Buffer.alloc(0),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(PhotoUnreadableError);
    expect((err as PhotoUnreadableError).reason).toBe("too_big");
    expect(loads).toBe(0);
  });

  it("rechaza por bytes antes de leer un fichero gigante, sin llegar al lienzo (F-1)", async () => {
    const src = join(dir, "gigante.jpg");
    await writeFile(src, Buffer.from("una cabecera cualquiera"));
    // Fichero disperso: el tamaño declarado pasa del tope sin
    // escribir de verdad 64 MB en el disco de la prueba.
    await truncate(src, PHOTO_MAX_BYTES + 1);
    let loads = 0;
    const err = await preparePhotoCopy(src, dir, {
      loadImage: async () => {
        loads++;
        return { width: 1, height: 1 };
      },
      drawPng: async () => Buffer.alloc(0),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(PhotoUnreadableError);
    expect((err as PhotoUnreadableError).reason).toBe("too_big");
    expect(loads).toBe(0);
  });

  it("rechaza unos bytes pegados que pasan del tope, sin decodificar (F-1)", async () => {
    let loads = 0;
    const err = await preparePhotoCopy(new Uint8Array(PHOTO_MAX_BYTES + 1), dir, {
      loadImage: async () => {
        loads++;
        return { width: 1, height: 1 };
      },
      drawPng: async () => Buffer.alloc(0),
    }).catch((e) => e);
    expect(err).toBeInstanceOf(PhotoUnreadableError);
    expect((err as PhotoUnreadableError).reason).toBe("too_big");
    expect(loads).toBe(0);
  });

  it("rechaza lo que la cabecera no mide pero decodificado supera el tope", async () => {
    const src = join(dir, "x.bmp");
    await writeFile(src, Buffer.from("BM-no-medible"));
    const err = await preparePhotoCopy(src, dir, {
      loadImage: async () => ({ width: 10_000, height: 10_000 }),
      drawPng: async () => Buffer.alloc(0),
    }).catch((e) => e);
    expect((err as PhotoUnreadableError).reason).toBe("too_big");
  });

  it("lo que el lienzo no sabe leer es «undecodable» y no deja copia", async () => {
    const src = join(dir, "roto.jpg");
    await writeFile(src, Buffer.from("esto no es una imagen"));
    const dest = join(dir, "photo-tmp");
    const err = await preparePhotoCopy(src, dest).catch((e) => e);
    expect(err).toBeInstanceOf(PhotoUnreadableError);
    expect((err as PhotoUnreadableError).reason).toBe("undecodable");
    await expect(stat(dest)).rejects.toThrow();
  });

  it("deletePhotoCopy borra la copia y no falla si ya no está", async () => {
    const p = join(dir, "c.png");
    await writeFile(p, "x");
    await deletePhotoCopy(p);
    await expect(stat(p)).rejects.toThrow();
    await expect(deletePhotoCopy(p)).resolves.toBeUndefined();
  });
});
