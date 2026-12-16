/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * La batería de preguntar sobre una foto en PC, portada de la del
 * móvil (photoQuestion.test.ts, 0.1.126 a 0.1.131) a las costuras de
 * esta casa: el motor de visión es el proceso propio de visión
 * (VisionEngine), el de chat es node-llama-cpp (ChatEngineSeam) y la
 * memoria la decide la matemática de ram.ts.
 */

import { describe, expect, it } from "vitest";
import { DESKTOP_CATALOG, type CatalogEntry } from "../core/catalog.js";
import { GIB } from "../core/ram.js";
import {
  askAboutPhoto,
  chooseVisionRoute,
  decidePhotoRoute,
  isPhotoEntry,
  NoPhotoModelError,
  PHOTO_N_PREDICT,
  PHOTO_TEMPERATURE,
  PHOTO_WORKING_BYTES,
  PhotoEngineBusyError,
  PhotoMemoryError,
  photoModel,
  PhotoStoppedError,
  photoSystemPrompt,
  photoText,
  planPhotoMemory,
  projectorFor,
  settlePhotoTurn,
  VISION_IMAGE_MAX_TOKENS,
  VISION_N_CTX,
  visionWorkingBytes,
  type AskAboutPhotoOptions,
  type ChatEngineSeam,
  type VisionEngine,
} from "./photoQuestion.js";

const byId = (id: string) => DESKTOP_CATALOG.find((m) => m.id === id)!;
const GEMMA = byId("gemma-4-e4b-it-q4_0");
const QWEN = byId("qwen3-0.6b-q4km");
const VLM = byId("lfm2-vl-450m-q4_0");
const VLM_PROJ = byId("lfm2-vl-450m-mmproj-q8_0");
const GEMMA_PROJ = byId("gemma-4-e4b-it-mmproj");

const BIG: { totalRamBytes: number; freeRamBytes: number } = { totalRamBytes: 64 * GIB, freeRamBytes: 48 * GIB };

describe("visión en PC — el catálogo de fotos", () => {
  it("cada proyector apunta a un modelo que existe; el modelo de fotos tiene el suyo", () => {
    expect(photoModel()?.id).toBe("lfm2-vl-450m-q4_0");
    expect(projectorFor("lfm2-vl-450m-q4_0")?.id).toBe("lfm2-vl-450m-mmproj-q8_0");
    expect(projectorFor("gemma-4-e4b-it-q4_0")?.id).toBe("gemma-4-e4b-it-mmproj");
    expect(projectorFor(QWEN.id)).toBeUndefined();
    expect(VLM.kind).toBe("vision");
    expect(isPhotoEntry(VLM) && isPhotoEntry(VLM_PROJ) && isPhotoEntry(GEMMA_PROJ)).toBe(true);
    expect(isPhotoEntry(GEMMA) || isPhotoEntry(QWEN)).toBe(false);
  });

  it("los ficheros son los que fijó la línea móvil: mismos bytes y misma huella", () => {
    expect([VLM.fileBytes, VLM.sha256]).toEqual([
      219307424,
      "1fbf4797e8669cdeabd97fa1d31ab046907cb1fc78b1c3d4bda1ba879574e5d7",
    ]);
    expect([VLM_PROJ.fileBytes, VLM_PROJ.sha256]).toEqual([
      103890016,
      "a6a813fae4ba3f90852a990fdd4786a017dba0e80e599a366853ba539ee2b5ef",
    ]);
    expect([GEMMA_PROJ.fileBytes, GEMMA_PROJ.sha256]).toEqual([
      991552256,
      "7498a37cb619e55f2fcf87eb931f56e99389ed6d432e4c5c66110694c0d65578",
    ]);
  });
});

describe("visión en PC — qué modelo contesta la foto", () => {
  const presentSet = (...ids: string[]) => (a: CatalogEntry) => ids.includes(a.id);

  it("si el modelo activo tiene su proyector descargado, contesta él con su proyector (adjuntar)", () => {
    const r = chooseVisionRoute(GEMMA, presentSet(GEMMA.id, GEMMA_PROJ.id, VLM.id, VLM_PROJ.id));
    expect(r).toMatchObject({ kind: "attach", model: { id: GEMMA.id }, projector: { id: GEMMA_PROJ.id } });
  });

  it("si no, el modelo de fotos con su proyector (cambiar)", () => {
    expect(chooseVisionRoute(QWEN, presentSet(QWEN.id, VLM.id, VLM_PROJ.id))).toMatchObject({
      kind: "swap",
      model: { id: VLM.id },
    });
    expect(chooseVisionRoute(GEMMA, presentSet(GEMMA.id, VLM.id, VLM_PROJ.id))?.kind).toBe("swap");
  });

  it("sin modelo de fotos completo (falta el modelo o su proyector), no hay ruta", () => {
    expect(chooseVisionRoute(QWEN, presentSet(QWEN.id, VLM.id))).toBeNull();
    expect(chooseVisionRoute(QWEN, presentSet(QWEN.id, VLM_PROJ.id))).toBeNull();
    expect(chooseVisionRoute(undefined, presentSet())).toBeNull();
  });

  it("la instrucción va en el idioma de la interfaz, habla de la computadora y pide no adivinar ni nombrar personas", () => {
    expect(photoSystemPrompt("es")).toMatch(/en español/);
    expect(photoSystemPrompt("en")).toMatch(/in English/);
    expect(photoSystemPrompt("pt")).toMatch(/em português/);
    for (const l of ["es", "en", "pt"] as const) {
      expect(photoSystemPrompt(l)).toMatch(/adivinar|guessing|adivinhar/);
      expect(photoSystemPrompt(l)).toMatch(/computadora|computer|computador/);
      expect(photoSystemPrompt(l)).not.toMatch(/teléfono|phone|telefone/);
    }
  });
});

describe("visión en PC — la memoria de ahora decide si el chat se descarga", () => {
  const route = { kind: "swap" as const, model: VLM, projector: VLM_PROJ };

  it("la cuenta suma el modelo con su contexto de visión, el proyector y la memoria de trabajo", () => {
    expect(visionWorkingBytes(route)).toBeGreaterThan(VLM.fileBytes + VLM_PROJ.fileBytes + PHOTO_WORKING_BYTES);
  });

  it("con memoria de sobra, el modelo de chat se queda residente", () => {
    expect(planPhotoMemory(route, BIG, 2 * GIB)).toEqual({ fits: true, unloadChat: false });
  });

  it("justo de memoria: cabe solo descargando el chat, y entonces se descarga", () => {
    const need = visionWorkingBytes(route);
    const tight = { totalRamBytes: 16 * GIB, freeRamBytes: need - 64 * 1024 * 1024 };
    expect(planPhotoMemory(route, tight, 4 * GIB)).toEqual({ fits: true, unloadChat: true });
  });

  it("si ni descargando el chat cabe, no se carga nada", () => {
    expect(planPhotoMemory(route, { totalRamBytes: 16 * GIB, freeRamBytes: 100 * 1024 * 1024 }, 0)).toEqual({
      fits: false,
    });
  });
});

function fakes(opts: {
  resident?: CatalogEntry | null;
  generating?: boolean;
  visionBusy?: boolean;
  answer?: string | Error;
  onAnswer?: () => void;
}) {
  const log: string[] = [];
  const deleted: string[] = [];
  let resident = opts.resident ?? null;
  const chat: ChatEngineSeam = {
    isGenerating: () => opts.generating === true,
    resident: () => (resident ? { entry: resident, nCtx: 4096 } : null),
    unload: async () => {
      log.push("chat-unload");
      resident = null;
    },
  };
  const vision: VisionEngine = {
    isBusy: () => opts.visionBusy === true,
    answer: async (o) => {
      log.push(`answer:${o.modelPath}|${o.projectorPath}|${o.imagePath}|${o.question}|${o.nCtx}|${o.nPredict}|${o.temperature}|${o.imageMaxTokens}`);
      opts.onAnswer?.();
      const a = opts.answer ?? "Se ve un cartel.";
      if (a instanceof Error) throw a;
      o.onToken?.(a);
      return a;
    },
  };
  const verify = async (e: CatalogEntry) => {
    log.push(`verify:${e.id}`);
    return `/models/${e.id}.gguf`;
  };
  return {
    log,
    deleted,
    chat,
    vision,
    verify,
    deletePhoto: async (p: string) => {
      deleted.push(p);
    },
  };
}

const PHOTO = "/tmp/nido/photo-tmp/foto-1.png";

function base(f: ReturnType<typeof fakes>, extra: Partial<AskAboutPhotoOptions>): AskAboutPhotoOptions {
  return {
    imagePath: PHOTO,
    question: "¿Qué dice?",
    lang: "es",
    activeLlm: QWEN,
    vision: f.vision,
    chat: f.chat,
    present: async () => false,
    verify: f.verify,
    machine: () => BIG,
    deletePhoto: f.deletePhoto,
    ...extra,
  };
}

describe("visión en PC — askAboutPhoto", () => {
  it("ruta adjuntar: verifica modelo y proyector, contesta con la imagen y BORRA la foto", async () => {
    const f = fakes({ resident: GEMMA });
    const { text, model, unloadedChat } = await askAboutPhoto(
      base(f, { activeLlm: GEMMA, present: async (a) => [GEMMA.id, GEMMA_PROJ.id].includes(a.id) }),
    );
    expect(text).toBe("Se ve un cartel.");
    expect(model.id).toBe(GEMMA.id);
    expect(unloadedChat).toBe(false);
    expect(f.log).toEqual([
      `verify:${GEMMA.id}`,
      `verify:${GEMMA_PROJ.id}`,
      `answer:/models/${GEMMA.id}.gguf|/models/${GEMMA_PROJ.id}.gguf|${PHOTO}|¿Qué dice?|${VISION_N_CTX}|${PHOTO_N_PREDICT}|${PHOTO_TEMPERATURE}|${VISION_IMAGE_MAX_TOKENS}`,
    ]);
    expect(f.deleted).toEqual([PHOTO]);
  });

  it("ruta cambiar: contesta el modelo de fotos (no el de chat), y la respuesta se le atribuye", async () => {
    const f = fakes({ resident: QWEN });
    const answer = await askAboutPhoto(base(f, { present: async (a) => [QWEN.id, VLM.id, VLM_PROJ.id].includes(a.id) }));
    expect(answer.model.id).toBe(VLM.id);
    expect(f.log[0]).toBe(`verify:${VLM.id}`);
    expect(f.log).not.toContain("chat-unload");
    expect(f.deleted).toEqual([PHOTO]);
  });

  it("con poca memoria libre, descarga el chat ANTES de cargar la visión", async () => {
    const f = fakes({ resident: QWEN });
    const route = { kind: "swap" as const, model: VLM, projector: VLM_PROJ };
    const need = visionWorkingBytes(route);
    const out = await askAboutPhoto(
      base(f, {
        present: async (a) => [VLM.id, VLM_PROJ.id].includes(a.id),
        machine: () => ({ totalRamBytes: 16 * GIB, freeRamBytes: need - 64 * 1024 * 1024 }),
      }),
    );
    expect(out.unloadedChat).toBe(true);
    const iUnload = f.log.indexOf("chat-unload");
    const iAnswer = f.log.findIndex((l) => l.startsWith("answer:"));
    expect(iUnload).toBeGreaterThan(-1);
    expect(iUnload).toBeLessThan(iAnswer);
  });

  it("sin memoria ni descargando el chat: PhotoMemoryError, no carga nada y borra la foto", async () => {
    const f = fakes({ resident: null });
    await expect(
      askAboutPhoto(
        base(f, {
          present: async (a) => [VLM.id, VLM_PROJ.id].includes(a.id),
          machine: () => ({ totalRamBytes: 8 * GIB, freeRamBytes: 50 * 1024 * 1024 }),
        }),
      ),
    ).rejects.toBeInstanceOf(PhotoMemoryError);
    expect(f.log.some((l) => l.startsWith("answer:"))).toBe(false);
    expect(f.deleted).toEqual([PHOTO]);
  });

  it("si la respuesta falla, la foto se borra igual y el error sube", async () => {
    const f = fakes({ answer: new Error("boom") });
    await expect(
      askAboutPhoto(base(f, { present: async (a) => [VLM.id, VLM_PROJ.id].includes(a.id) })),
    ).rejects.toThrow("boom");
    expect(f.deleted).toEqual([PHOTO]);
  });

  it("si la puerta de carga rechaza un fichero, no se contesta nada y la foto se borra", async () => {
    const f = fakes({});
    const verify = async (e: CatalogEntry) => {
      if (e.id === VLM_PROJ.id) throw new Error("refused: sha256 mismatch");
      return `/models/${e.id}.gguf`;
    };
    await expect(
      askAboutPhoto(base(f, { verify, present: async (a) => [VLM.id, VLM_PROJ.id].includes(a.id) })),
    ).rejects.toThrow(/sha256 mismatch/);
    expect(f.log.some((l) => l.startsWith("answer:"))).toBe(false);
    expect(f.deleted).toEqual([PHOTO]);
  });

  it("sin modelo de fotos: NoPhotoModelError, no toca ningún motor, y la foto se borra", async () => {
    const f = fakes({ resident: QWEN });
    await expect(askAboutPhoto(base(f, {}))).rejects.toBeInstanceOf(NoPhotoModelError);
    expect(f.log).toEqual([]);
    expect(f.deleted).toEqual([PHOTO]);
  });
});

describe("visión en PC — L-10 (#116): la foto no reclama un motor que genera", () => {
  it("con el chat generando: photo_engine_busy, sin verificar ni cargar nada", async () => {
    const f = fakes({ resident: QWEN, generating: true });
    const err = await askAboutPhoto(base(f, { present: async () => true })).catch((e) => e);
    expect(err).toBeInstanceOf(PhotoEngineBusyError);
    expect(err.code).toBe("photo_engine_busy");
    expect(f.log).toEqual([]);
    expect(f.deleted).toEqual([PHOTO]);
  });

  it("con otra foto en curso en el proceso de visión: también photo_engine_busy", async () => {
    const f = fakes({ visionBusy: true });
    await expect(askAboutPhoto(base(f, { present: async () => true }))).rejects.toBeInstanceOf(PhotoEngineBusyError);
    expect(f.log).toEqual([]);
  });
});

describe("visión en PC — H-2: la parada antes de escribir", () => {
  it("con la parada puesta desde el principio no toca ningún motor", async () => {
    const f = fakes({ resident: QWEN });
    const ac = new AbortController();
    ac.abort();
    await expect(
      askAboutPhoto(base(f, { signal: ac.signal, present: async (a) => [VLM.id, VLM_PROJ.id].includes(a.id) })),
    ).rejects.toBeInstanceOf(PhotoStoppedError);
    expect(f.log).toEqual([]);
    expect(f.deleted).toEqual([PHOTO]);
  });

  it("parar durante la verificación corta ANTES de cargar la visión", async () => {
    const f = fakes({ resident: QWEN });
    const ac = new AbortController();
    const verify = async (e: CatalogEntry) => {
      ac.abort();
      return `/models/${e.id}.gguf`;
    };
    await expect(
      askAboutPhoto(base(f, { verify, signal: ac.signal, present: async (a) => [VLM.id, VLM_PROJ.id].includes(a.id) })),
    ).rejects.toBeInstanceOf(PhotoStoppedError);
    expect(f.log.some((l) => l.startsWith("answer:"))).toBe(false);
    expect(f.deleted).toEqual([PHOTO]);
  });

  it("el aviso de carga llega antes de verificar (la fase «cargando modelo» del turno)", async () => {
    const f = fakes({});
    const seen: string[] = [];
    await askAboutPhoto(
      base(f, {
        onLoading: () => seen.push(`loading@${f.log.length}`),
        present: async (a) => [VLM.id, VLM_PROJ.id].includes(a.id),
      }),
    );
    expect(seen).toEqual(["loading@0"]);
  });
});

describe("visión en PC — F-1/H-3: el asentamiento del turno de foto", () => {
  it("con la parada puesta: «cancelled», texto cerrado en su última frase completa y marca de parada", () => {
    const r = settlePhotoTurn({ text: "Se ve un perro. Está junto a una", stopped: true, failed: false, emptyText: "x" });
    expect(r).toEqual({ text: "Se ve un perro.", outcome: "cancelled", stopped: true });
  });

  it("sin parada: «success», o «failure» si falló; el texto no se toca", () => {
    expect(settlePhotoTurn({ text: "Un gato.", stopped: false, failed: false, emptyText: "x" })).toEqual({
      text: "Un gato.",
      outcome: "success",
      stopped: false,
    });
    expect(settlePhotoTurn({ text: "No pude mirar la foto: boom", stopped: false, failed: true, emptyText: "x" }).outcome).toBe(
      "failure",
    );
  });

  it("una respuesta vacía es «failure» con el texto honesto de la casa, nunca un éxito vacío", () => {
    expect(settlePhotoTurn({ text: "  ", stopped: false, failed: false, emptyText: "No pude generar." })).toEqual({
      text: "No pude generar.",
      outcome: "failure",
      stopped: false,
    });
  });
});

describe("visión en PC — los textos de la superficie de fotos", () => {
  it("existen en los tres idiomas, sin guiones largos, y el fallo lleva su razón", () => {
    for (const key of ["defaultQuestion", "marker", "noModel", "busy", "failed", "noMemory", "unreadable"] as const) {
      for (const lang of ["es", "en", "pt"] as const) {
        const t = photoText(key, lang, "R");
        expect(t.trim().length, `${key}/${lang}`).toBeGreaterThan(0);
        expect(t, `${key}/${lang}`).not.toMatch(/—/);
      }
    }
    expect(photoText("failed", "es", "sin espacio")).toBe("No pude mirar la foto: sin espacio");
    expect(photoText("noModel", "es")).toMatch(/Preguntar sobre fotos/);
    expect(photoText("noModel", "en")).toMatch(/Ask about photos/);
    expect(photoText("noModel", "pt")).toMatch(/Perguntar sobre fotos/);
  });

  it("la precedencia es la del móvil (una muestra; la batería entera vive en photoQuestion.precedencia.test.ts)", () => {
    expect(
      decidePhotoRoute({
        hasPhoto: true,
        isResend: false,
        inert: false,
        coText: null,
        numberText: null,
        guideAnswer: null,
        smallTalkText: "hola",
        factsText: null,
      }),
    ).toEqual({ route: "vision" });
  });
});
