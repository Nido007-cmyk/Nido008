/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * El cableado de la visión (preguntar sobre fotos), leído como
 * texto: la carcasa del turno manda la foto a la vía de foto, el
 * proceso de visión es una entrada propia del build con su motor
 * fuera del paquete JavaScript, el empaquetador desempaqueta el
 * motor y deja fuera las variantes que no se cargan, el gestor no
 * activa ni carga los modelos de foto, y la pantalla de Modelos
 * trae su sección con solo gestos de transferencia.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

describe("visión · cableado de la pregunta sobre una foto", () => {
  it("el turno de la carcasa detecta la foto, pregunta por la vía de foto y no por el OCR", () => {
    const services = read("app/electron/services.ts");
    expect(services).toContain("photoAttachmentOf(");
    expect(services).toContain("photoAskerFor(");
    expect(services).toContain("photoTurnText(");
    expect(services).toContain("askAboutPhoto");
    expect(services).toContain("new VisionProcessManager(");
    expect(services).toContain("visionHostFactory(");
  });

  it("el proceso de visión es una entrada propia del build y su motor queda fuera del paquete JavaScript", () => {
    const vite = read("app/vite.config.ts");
    expect(vite).toMatch(/visionHost:\s*path\.join\(__dirname, "electron\/visionHost\.ts"\)/);
    expect(vite).toMatch(/electronExternalModules = \[[^\]]*"@fugood\/llama\.node"/);
    const host = read("app/electron/visionHost.ts");
    expect(host).toContain('"@fugood/llama.node"');
    expect(host).toContain("parentPort");
  });

  it("el empaquetador desempaqueta el binario del motor de visión y solo lleva su binario por defecto de la plataforma destino", () => {
    const builder = read("app/electron-builder.ts");
    expect(builder).toContain('"node_modules/@fugood/node-llama-*"');
    expect(builder).toContain('"!node_modules/@fugood/llama.node/src/**/*"');
    expect(builder).toContain('"!node_modules/@fugood/node-llama-*/**/*"');
    expect(builder).toContain('"node_modules/@fugood/node-llama-${os}-${arch}/**/*"');
    expect(builder).toContain('["node_modules/@fugood/node-llama-win32-${arch}/**/*"]');
    expect(builder).not.toMatch(/node-llama-\$\{os\}-\$\{arch\}-(cuda|vulkan)/);
  });

  it("los modelos de foto no se cargan como modelo de chat ni limpian un ajuste de modelo activo al borrarse", () => {
    const services = read("app/electron/services.ts");
    expect(services).toMatch(/entry\.kind === "vision" \|\| entry\.kind === "projector"\) return \{ ok: false, reason: "photo-model" \}/);
    const ipc = read("app/electron/ipcModels.ts");
    expect(ipc).toContain("if (photoKind && currentAbort)");
    expect(ipc).toContain("if (!photoKind) await clearActiveModelId(");
  });

  it("la pantalla de Modelos trae la sección «Preguntar sobre fotos» con gestos de transferencia y sin «usar»", () => {
    const view = read("app/src/App/ModelsView.tsx");
    const a = view.indexOf('P("photoTitle")');
    const b = view.indexOf("{detail && (", a);
    expect(a).toBeGreaterThan(-1);
    const block = view.slice(a, b);
    expect(block).toContain("{searchActionButton(m)}");
    expect(block).not.toContain("actionButton(m)}\n");
    expect(block).not.toContain("load(m.id");
    expect(view).toContain('m.kind !== "embedding" && m.kind !== "vision" && m.kind !== "projector"');
  });

  it("los textos de la sección existen en español, inglés y portugués, y el chat apunta a esa misma sección", () => {
    const photoNoModel = read("src/vision/photoQuestion.ts");
    for (const lang of ["es", "en", "pt"]) {
      const pc = JSON.parse(read(`src/i18n/locales/${lang}.json`)).pcSurface as Record<string, string>;
      for (const k of ["photoTitle", "photoNote", "photoLanguages", "photoProjectorFor", "roleVision"]) {
        expect(typeof pc[k], `${lang}.${k}`).toBe("string");
        expect(pc[k]).not.toMatch(/—/);
      }
      expect(photoNoModel).toContain(pc.photoTitle);
    }
  });
});
