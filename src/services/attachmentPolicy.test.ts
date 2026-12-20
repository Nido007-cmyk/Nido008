/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * attachmentPolicy.test.ts — H-P3 (PREP-HUECOS §13): la
 * batería de la política de adjuntos de PC.
 *
 * La primera parte es el porte literal de la batería
 * servida del móvil (src/services/attachmentPolicy.test.ts,
 * blob 813a70cf de su punta 3a190c08): los casos de
 * attachmentKind y el de looksLikeText, con sus bytes
 * exactos. La segunda parte cubre lo que solo existe en la
 * copia de PC: heifBrandOf y los dos topes que viven en
 * este fichero (MAX_OCR_IMAGE_PIXELS, cuyo efecto ya lo
 * ejercita ocrEngine.fallo.test.ts por la vía del motor, y
 * MAX_IMPORT_PDF_PAGES), fijados con su pin.
 */
import { describe, expect, it } from "vitest";
import {
  attachmentKind,
  heifBrandOf,
  looksLikeText,
  MAX_IMPORT_PDF_PAGES,
  MAX_OCR_IMAGE_PIXELS,
} from "./attachmentPolicy.js";

const bytes = (...vals: number[]) => new Uint8Array(vals);
const textBytes = (s: string) => new TextEncoder().encode(s);

describe("attachmentKind: la magia manda sobre el nombre", () => {
  it("un PDF se reconoce por su cabecera aunque se llame foto.jpg", () => {
    const sample = textBytes("%PDF-1.7\n%âãÏÓ\n");
    expect(attachmentKind("foto.jpg", sample)).toEqual({ kind: "pdf" });
  });

  it("las imágenes por su firma: JPEG, PNG, WebP, GIF, HEIC", () => {
    expect(attachmentKind("a.bin", bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0))).toEqual({ kind: "image" });
    expect(attachmentKind("a.bin", bytes(137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0))).toEqual({ kind: "image" });
    const webp = new Uint8Array(12);
    webp.set(textBytes("RIFF"), 0);
    webp.set(textBytes("WEBP"), 8);
    expect(attachmentKind("a.bin", webp)).toEqual({ kind: "image" });
    expect(attachmentKind("a.bin", textBytes("GIF89a......"))).toEqual({ kind: "image" });
    const heic = new Uint8Array(12);
    heic.set(textBytes("ftyp"), 4);
    heic.set(textBytes("heic"), 8);
    expect(attachmentKind("a.bin", heic)).toEqual({ kind: "image" });
  });

  it("un ZIP disfrazado de .pdf es un archivo, no un PDF", () => {
    const zip = bytes(0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0);
    expect(attachmentKind("documento.pdf", zip)).toEqual({ kind: "unsupported", reason: "archive" });
    expect(attachmentKind("tabla.xlsx", zip)).toEqual({ kind: "unsupported", reason: "spreadsheet" });
    expect(attachmentKind("libro.docx", zip)).toEqual({ kind: "unsupported", reason: "archive" });
  });

  it("el Office binario antiguo se nombra como tal", () => {
    expect(attachmentKind("viejo.doc", bytes(0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0))).toEqual({
      kind: "unsupported",
      reason: "old-office",
    });
  });

  it("texto: por extensión conocida o por muestra limpia sin extensión", () => {
    expect(attachmentKind("notas.md", textBytes("# Título\n"))).toEqual({ kind: "text" });
    expect(attachmentKind("sinextension", textBytes("texto llano con eñes y acentos: áéíóú\n"))).toEqual({ kind: "text" });
    expect(attachmentKind("raro.xyz", bytes(0x00, 0x01, 0x02, 0x03))).toEqual({ kind: "unsupported", reason: "unknown" });
  });
});

describe("looksLikeText", () => {
  it("acepta UTF-8 con acentos y rechaza binario con controles", () => {
    expect(looksLikeText(textBytes("¿Cómo se hace el suero oral?\n"))).toBe(true);
    expect(looksLikeText(bytes(0x68, 0x00, 0x6f, 0x00, 0x07, 0x00))).toBe(false);
    expect(looksLikeText(bytes(0xc3, 0x28))).toBe(false); // UTF-8 inválido
  });
});

describe("lo propio de la copia de PC", () => {
  it("heifBrandOf: la marca tras ftyp, solo del conjunto y con la muestra entera", () => {
    const sample = (brand: string) => {
      const s = new Uint8Array(12);
      s.set(textBytes("ftyp"), 4);
      s.set(textBytes(brand), 8);
      return s;
    };
    expect(heifBrandOf(sample("heic"))).toBe("heic");
    expect(heifBrandOf(sample("avif"))).toBe("avif");
    expect(heifBrandOf(sample("mif1"))).toBe("mif1");
    expect(heifBrandOf(sample("xxxx"))).toBeNull();
    expect(heifBrandOf(new Uint8Array(8))).toBeNull();
    const sinFtyp = new Uint8Array(12);
    sinFtyp.set(textBytes("heic"), 8);
    expect(heifBrandOf(sinFtyp)).toBeNull();
  });

  it("los pines de los topes que viven en este fichero", () => {
    // El efecto del tope de píxeles (la imagen que declara
    // más de los que el tope permite se rechaza antes del
    // OCR) ya lo ejercita ocrEngine.fallo.test.ts por la
    // vía del motor; aquí basta el pin, como manda el papel.
    expect(MAX_OCR_IMAGE_PIXELS).toBe(25_000_000);
    expect(MAX_IMPORT_PDF_PAGES).toBe(3000);
  });
});
