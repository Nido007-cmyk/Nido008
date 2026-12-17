/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Sospecha F-3 de la caza de la casa (2026-12-16): ¿respeta el lienzo
 * la orientación EXIF de una foto de teléfono? Si no, el modelo de
 * visión vería de lado una foto hecha en vertical. Comprobado: el
 * lienzo empaquetado (@napi-rs/canvas 1.2.1) la aplica al decodificar.
 * Esta prueba lo fija con el lienzo real, para que una subida de
 * versión que lo rompa no pase en silencio.
 */
import { describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { preparePhotoCopy } from "./photoPrep.js";

// JPEG de 64×32 guardado con EXIF Orientation = 6 (girar 90° a la
// derecha para verlo): franja azul a la izquierda de lo guardado, que
// vista de pie queda arriba, en una foto de 32×64.
const EXIF_ROTATED_JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDAAIBAQEBAQIBAQECAgICAgQDAgICAgUEBAMEBgUGBgYFBgYGBwkIBgcJBwYGCAsICQoKCgoKBggLDAsKDAkKCgr/2wBDAQICAgICAgUDAwUKBwYHCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgr/wAARCAAgAEADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD8c6KKK/38Pys+vKKKK/5Vz/pQCiiigAooooA+Q6KKK/6qD/mvPryiiiv+Vc/6UAooooAKKKKAP//Z",
  "base64",
);

describe("foto con orientación EXIF (F-3)", () => {
  it("la copia sale de pie: medidas giradas y la franja arriba", async () => {
    const dir = await mkdtemp(join(tmpdir(), "nido-exif-"));
    try {
      const out = await preparePhotoCopy(new Uint8Array(EXIF_ROTATED_JPEG), dir);
      const canvas = await import("@napi-rs/canvas");
      const img = await canvas.loadImage(await readFile(out));
      expect([img.width, img.height]).toEqual([32, 64]);
      const c = canvas.createCanvas(img.width, img.height);
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      const top = ctx.getImageData(16, 2, 1, 1).data;
      const bottom = ctx.getImageData(16, 60, 1, 1).data;
      // Arriba azul, abajo rojo (JPEG: colores aproximados).
      expect(top[2]).toBeGreaterThan(180);
      expect(top[0]).toBeLessThan(80);
      expect(bottom[0]).toBeGreaterThan(180);
      expect(bottom[2]).toBeLessThan(80);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
