/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * La foto de un envío del lado de la carcasa: cuándo un envío
 * es una pregunta sobre una foto, qué texto se guarda, y que la
 * dependencia del turno prepara la copia al preguntar, contesta
 * por la ruta elegida y la borra siempre, también al fallar.
 */
import { describe, expect, it, vi } from "vitest";

import { DESKTOP_CATALOG, type CatalogEntry } from "../../src/core/catalog.js";
import { NoPhotoModelError, photoText } from "../../src/vision/photoQuestion.js";
import {
  photoAskerFor,
  photoAttachmentOf,
  photoQuestionOf,
  photoRouteAvailable,
  photoTurnText,
  type PhotoTurnDeps,
} from "./photoTurn.ts";

const GIB = 1024 ** 3;
const byId = (id: string) => DESKTOP_CATALOG.find((e) => e.id === id)!;

function deps(over: Partial<PhotoTurnDeps> & { onDisk?: string[] } = {}) {
  const onDisk = new Set(over.onDisk ?? ["lfm2-vl-450m-q4_0", "lfm2-vl-450m-mmproj-q8_0"]);
  const deleted: string[] = [];
  const prepared: Array<string | Uint8Array> = [];
  const answers: Array<{ modelPath: string; projectorPath: string; imagePath: string; question: string }> = [];
  const d: PhotoTurnDeps = {
    activeLlm: async () => byId("qwen3-0.6b-q4km"),
    present: async (e: CatalogEntry) => onDisk.has(e.id),
    verify: async (e: CatalogEntry) => `/modelos/${e.id}.gguf`,
    machine: () => ({ totalRamBytes: 32 * GIB, freeRamBytes: 24 * GIB }),
    vision: () => ({
      isBusy: () => false,
      answer: async (o) => {
        answers.push(o);
        o.onToken?.("Un gato.");
        return "Un gato.";
      },
    }),
    chat: { isGenerating: () => false, resident: () => null, unload: async () => undefined },
    prepare: async (source) => {
      prepared.push(source);
      return "/perfil/photo-tmp/copia.png";
    },
    deletePhoto: async (p) => {
      deleted.push(p);
    },
    ...over,
  };
  return { d, deleted, prepared, answers };
}

describe("photoAttachmentOf", () => {
  it("un solo adjunto de imagen, por ruta o en bytes", () => {
    expect(photoAttachmentOf([{ name: "a.jpg", kind: "image", path: "/fotos/a.jpg" }])).toEqual({
      name: "a.jpg",
      source: "/fotos/a.jpg",
    });
    const pasted = photoAttachmentOf([
      { name: "captura.png", kind: "image", dataBase64: Buffer.from("png").toString("base64") },
    ]);
    expect(pasted?.name).toBe("captura.png");
    expect(Buffer.from(pasted!.source as Uint8Array).toString()).toBe("png");
  });

  it("nada que no sea una sola imagen: el envío sigue el camino de siempre", () => {
    expect(photoAttachmentOf(undefined)).toBeNull();
    expect(photoAttachmentOf([])).toBeNull();
    expect(photoAttachmentOf([{ name: "a.pdf", kind: "pdf", path: "/a.pdf" }])).toBeNull();
    expect(
      photoAttachmentOf([
        { name: "a.jpg", kind: "image", path: "/a.jpg" },
        { name: "b.jpg", kind: "image", path: "/b.jpg" },
      ]),
    ).toBeNull();
    expect(photoAttachmentOf([{ name: "a.jpg", kind: "image" }])).toBeNull();
  });
});

describe("el texto del turno", () => {
  it("la pregunta escrita, o la de por defecto en el idioma", () => {
    expect(photoQuestionOf("  ¿Qué planta es?  ", "es")).toBe("¿Qué planta es?");
    expect(photoQuestionOf("", "en")).toBe(photoText("defaultQuestion", "en"));
  });
  it("se guarda la marca y la pregunta, nunca la imagen", () => {
    expect(photoTurnText("¿Qué planta es?", "es")).toBe("[Foto] ¿Qué planta es?");
    expect(photoTurnText("What is it?", "en")).toBe("[Photo] What is it?");
  });
});

describe("photoRouteAvailable", () => {
  it("con el modelo de fotos y su proyector descargados, sí", async () => {
    expect(await photoRouteAvailable(deps().d)).toBe(true);
  });
  it("con Gemma 4 E4B activo y su proyector, sí, aunque no esté el de fotos", async () => {
    const { d } = deps({
      onDisk: ["gemma-4-e4b-it-q4_0", "gemma-4-e4b-it-mmproj"],
      activeLlm: async () => byId("gemma-4-e4b-it-q4_0"),
    });
    expect(await photoRouteAvailable(d)).toBe(true);
  });
  it("sin proyector, no: la imagen va al OCR como siempre", async () => {
    expect(await photoRouteAvailable(deps({ onDisk: ["lfm2-vl-450m-q4_0"] }).d)).toBe(false);
  });
  it("una lectura que falla cuenta como no", async () => {
    const { d } = deps({
      activeLlm: async () => {
        throw new Error("ajustes ilegibles");
      },
    });
    expect(await photoRouteAvailable(d)).toBe(false);
  });
});

describe("photoAskerFor", () => {
  it("prepara la copia al preguntar, contesta con el modelo de fotos y la borra", async () => {
    const { d, deleted, prepared, answers } = deps();
    const ask = photoAskerFor({ name: "a.jpg", source: "/fotos/a.jpg" }, d);
    expect(prepared).toEqual([]);
    const tokens: string[] = [];
    const r = await ask({ question: "¿Qué es?", lang: "es", onToken: (t) => tokens.push(t) });
    expect(prepared).toEqual(["/fotos/a.jpg"]);
    expect(answers[0]).toMatchObject({
      modelPath: "/modelos/lfm2-vl-450m-q4_0.gguf",
      projectorPath: "/modelos/lfm2-vl-450m-mmproj-q8_0.gguf",
      imagePath: "/perfil/photo-tmp/copia.png",
      question: "¿Qué es?",
    });
    expect(r).toEqual({ text: "Un gato.", modelId: "lfm2-vl-450m-q4_0.gguf" });
    expect(tokens).toEqual(["Un gato."]);
    expect(deleted).toEqual(["/perfil/photo-tmp/copia.png"]);
  });

  it("si la pregunta falla, la copia se borra igual", async () => {
    const { d, deleted } = deps({ onDisk: [] });
    const ask = photoAskerFor({ name: "a.jpg", source: "/fotos/a.jpg" }, d);
    await expect(ask({ question: "¿Qué es?", lang: "es" })).rejects.toBeInstanceOf(NoPhotoModelError);
    expect(deleted).toEqual(["/perfil/photo-tmp/copia.png"]);
  });

  it("si la preparación falla, no hay copia que borrar ni modelo que cargar", async () => {
    const vision = vi.fn();
    const { d, deleted } = deps({
      prepare: async () => {
        throw new Error("photo_unreadable");
      },
      vision: () => ({ isBusy: () => false, answer: vision }),
    });
    const ask = photoAskerFor({ name: "a.jpg", source: "/fotos/a.jpg" }, d);
    await expect(ask({ question: "¿Qué es?", lang: "es" })).rejects.toThrow("photo_unreadable");
    expect(deleted).toEqual([]);
    expect(vision).not.toHaveBeenCalled();
  });
});
