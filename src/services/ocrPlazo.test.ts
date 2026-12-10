/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * ocrPlazo.test.ts — la batería de la cura de F-18 (el
 * vigilante de OCR con plazo, en dos alturas, con la
 * expulsión del trabajador muerto, el fallo rápido de
 * los encolados P-2, el requisito P-4 y la puerta
 * estrecha P-3):
 *
 * F-18: importar una imagen corrupta o truncada dejaba
 * el canal de documentos sin responder para siempre
 * (el motor tesseract.js muere dentro de WASM y la
 * promesa de reconocimiento nunca se asienta). La cura
 * pone un vigilante con plazo que asiente SIEMPRE con
 * OcrError, en la costura (ocr.ts) y en el motor
 * (ocrEngine.ts), expulsa al trabajador muerto del
 * mapa compartido y mata en la puerta el fichero de
 * cabecera truncada con magia conocida.
 *
 * La batería nace ANTES de la cura y en rojo en sus
 * tres alturas: los plazos de test se inyectan por los
 * ganchos de la cura, leídos con tolerancia a su
 * ausencia (la forma de ocrEngine.fallo.test.ts); sin
 * la cura los ganchos no existen, ningún vigilante
 * corre y cada caso muere por su propio timeout o por
 * su aserción, que es el rojo que se cobra.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCanvas } from "@napi-rs/canvas";

vi.mock("../rag/embed.js", () => ({
  embeddingEngine: {
    embedPassageTagged: async () => ({
      vector: new Float32Array([0.1, 0.2, 0.3]),
      modelSha256: null,
    }),
  },
}));

/** El trabajador falso de tesseract.js, gobernado por el caso. */
const fake = vi.hoisted(() => ({
  mode: "ok" as "ok" | "create-never" | "recognize-never" | "recognize-never-terminate-never",
  createCalls: 0,
  recognizeCalls: 0,
  terminateCalls: 0,
}));

vi.mock("tesseract.js", () => ({
  createWorker: () => {
    fake.createCalls++;
    if (fake.mode === "create-never") return new Promise(() => {});
    const worker = {
      recognize: () => {
        fake.recognizeCalls++;
        if (fake.mode === "recognize-never" || fake.mode === "recognize-never-terminate-never") {
          return new Promise(() => {});
        }
        return Promise.resolve({ data: { text: "texto reconocido de prueba" } });
      },
      terminate: () => {
        fake.terminateCalls++;
        if (fake.mode === "recognize-never-terminate-never") return new Promise<void>(() => {});
        return Promise.resolve();
      },
    };
    return Promise.resolve(worker);
  },
}));

import { importDocuments, type PickedDocumentFile } from "./documentImporter.js";
import {
  listCollectionChunks,
  resetDatabase,
  setKnowledgeDbDekProvider,
  setKnowledgeDbDir,
} from "../rag/db.js";
import { fixtureDekProvider } from "../rag/dbTestHarness.js";
import * as ocrAll from "./ocr.js";
import { _setOcrNativeForTests, recognizeImageText } from "./ocr.js";
import * as engineAll from "./ocrEngine.js";
import { terminateOcrEngine } from "./ocrEngine.js";

/** Los ganchos de plazo de la cura, con tolerancia a su ausencia (nace con ella). */
const setSeamTimeout = (ms: number | null): void => {
  const fn = (ocrAll as unknown as Record<string, unknown>)["_setOcrSeamTimeoutForTests"];
  if (typeof fn === "function") (fn as (m: number | null) => void)(ms);
};
const setEngineTimeouts = (t: { createMs?: number; recognizeMs?: number } | null): void => {
  const fn = (engineAll as unknown as Record<string, unknown>)["_setOcrEngineTimeoutsForTests"];
  if (typeof fn === "function") (fn as (x: { createMs?: number; recognizeMs?: number } | null) => void)(t);
};

let dir = "";
let seq = 0;

function write(name: string, content: string | Uint8Array): PickedDocumentFile {
  const path = join(dir, `${seq++}-${name}`);
  writeFileSync(path, content);
  return { uri: path, name, size: null };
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

/** El fichero exacto de F-18: un PNG de 12 B (firma válida, IHDR inalcanzable). */
const PNG_12B = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
/** Una magia que la sonda no conoce (TIFF): sigue al trabajador como siempre. */
const TIFF_BYTES = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00]);

const neverNative = {
  recognize: () => new Promise<string>(() => {}),
  heifDecodable: false,
};

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "nido-f18-plazo-"));
  setKnowledgeDbDir(join(dir, "db"));
  setKnowledgeDbDekProvider(fixtureDekProvider);
});
beforeEach(async () => {
  await resetDatabase();
  _setOcrNativeForTests(undefined);
  setSeamTimeout(null);
  setEngineTimeouts(null);
  fake.mode = "ok";
  fake.createCalls = 0;
  fake.recognizeCalls = 0;
  fake.terminateCalls = 0;
});
afterAll(async () => {
  await resetDatabase();
  setKnowledgeDbDekProvider(null);
  setKnowledgeDbDir(null);
  _setOcrNativeForTests(undefined);
  setSeamTimeout(null);
  setEngineTimeouts(null);
  await Promise.race([terminateOcrEngine(), new Promise((r) => setTimeout(r, 1_000))]);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("F-18 · la costura: el vigilante de recognizeImageText", () => {
  it("un motor que nunca asienta hace rechazar con OcrError OCR_FAILED dentro del plazo inyectado", async () => {
    _setOcrNativeForTests(neverNative);
    setSeamTimeout(80);
    const uri = write("foto.png", textImage("Una nota cualquiera"));
    const t0 = Date.now();
    await expect(recognizeImageText(uri.uri, "es")).rejects.toMatchObject({ code: "OCR_FAILED" });
    expect(Date.now() - t0).toBeLessThan(5_000);
  }, 8_000);
});

describe("F-18 · el importador: la importación cierra y el lote sigue", () => {
  it("con el motor colgado, la imagen cierra con ocrFailed y el resto del lote entra", async () => {
    _setOcrNativeForTests(neverNative);
    setSeamTimeout(80);
    const img = write("foto-prueba.png", textImage("La foto que nunca vuelve"));
    const txt = write("notas.txt", "El contenido del lote que si entra en la coleccion.");
    const created = await importDocuments([img, txt], "Lote plazo");
    expect(created.importWarnings ?? []).toContainEqual(
      expect.objectContaining({ name: "foto-prueba.png", reason: "ocrFailed", ocrCode: "OCR_FAILED" }),
    );
    const rows = await listCollectionChunks(created.id);
    expect(rows.map((r) => r.body).join(" ")).toContain("contenido del lote");
  }, 15_000);
});

describe("F-18 · el motor: el vigilante dentro de ocrEngine", () => {
  it("una creación de trabajador que nunca se asienta rechaza con el plazo", async () => {
    fake.mode = "create-never";
    setEngineTimeouts({ createMs: 80, recognizeMs: 80 });
    const uri = write("creacion.png", textImage("Sin trabajador"));
    await expect(recognizeImageText(uri.uri, "en")).rejects.toMatchObject({ code: "OCR_FAILED" });
  }, 8_000);

  it("un worker.recognize que nunca se asienta rechaza con el plazo", async () => {
    fake.mode = "recognize-never";
    setEngineTimeouts({ createMs: 80, recognizeMs: 80 });
    const uri = write("reconocimiento.png", textImage("Sin reconocimiento"));
    await expect(recognizeImageText(uri.uri, "es")).rejects.toMatchObject({ code: "OCR_FAILED" });
  }, 8_000);

  it("el intento siguiente crea un trabajador nuevo: el muerto ya no está en el mapa", async () => {
    fake.mode = "recognize-never";
    setEngineTimeouts({ createMs: 80, recognizeMs: 80 });
    const uri = write("reintento.png", textImage("El segundo intento si reconoce"));
    await expect(recognizeImageText(uri.uri, "pt")).rejects.toMatchObject({ code: "OCR_FAILED" });
    fake.mode = "ok";
    const text = await recognizeImageText(uri.uri, "pt");
    expect(text).toContain("texto reconocido de prueba");
    expect(fake.createCalls).toBe(2);
  }, 8_000);
});

describe("F-18 · P-2: los encolados tras un trabajador muerto fallan rápido", () => {
  it("dos reconocimientos encolados rechazan con el mismo OcrError sin pagar un segundo plazo en serie", async () => {
    fake.mode = "recognize-never";
    setEngineTimeouts({ createMs: 200, recognizeMs: 200 });
    const uri = write("encolados.png", textImage("Tres contra el mismo cadaver"));
    const t0 = Date.now();
    const settled = await Promise.allSettled([
      recognizeImageText(uri.uri, "es"),
      recognizeImageText(uri.uri, "es"),
      recognizeImageText(uri.uri, "es"),
    ]);
    const elapsed = Date.now() - t0;
    for (const s of settled) {
      expect(s.status).toBe("rejected");
      if (s.status === "rejected") expect(s.reason).toMatchObject({ code: "OCR_FAILED" });
    }
    // Un solo trabajador y un solo reconocimiento intentado:
    // los encolados no se intentan contra el cadáver…
    expect(fake.createCalls).toBe(1);
    expect(fake.recognizeCalls).toBe(1);
    // …ni pagan cada uno su plazo entero en serie.
    expect(elapsed).toBeLessThan(350);
  }, 8_000);
});

describe("F-18 · P-4: un terminate() que nunca se asienta no bloquea nada", () => {
  it("el reconocimiento rechaza al vencer el plazo y el intento siguiente crea un trabajador nuevo sin esperar a terminate()", async () => {
    fake.mode = "recognize-never-terminate-never";
    setEngineTimeouts({ createMs: 80, recognizeMs: 80 });
    const uri = write("terminate.png", textImage("El terminate tampoco vuelve"));
    const t0 = Date.now();
    await expect(recognizeImageText(uri.uri, "en")).rejects.toMatchObject({ code: "OCR_FAILED" });
    expect(Date.now() - t0).toBeLessThan(4_000);
    fake.mode = "ok";
    const text = await recognizeImageText(uri.uri, "en");
    expect(text).toContain("texto reconocido de prueba");
    expect(fake.createCalls).toBe(2);
  }, 8_000);
});

describe("F-18 · P-3: la puerta estrecha de cabecera truncada", () => {
  it("el PNG exacto de F-18 (12 B) cierra en la puerta con OCR_FAILED sin tocar el motor", async () => {
    fake.mode = "ok";
    setEngineTimeouts({ createMs: 5_000, recognizeMs: 5_000 });
    const uri = write("foto-prueba.png", PNG_12B);
    const t0 = Date.now();
    await expect(recognizeImageText(uri.uri, "es")).rejects.toMatchObject({ code: "OCR_FAILED" });
    expect(Date.now() - t0).toBeLessThan(2_000);
    expect(fake.createCalls).toBe(0);
  }, 8_000);

  it("una magia desconocida sigue al trabajador como siempre (la puerta no rechaza todo null)", async () => {
    fake.mode = "ok";
    const uri = write("escaneo.tiff", TIFF_BYTES);
    const text = await recognizeImageText(uri.uri, "es");
    expect(text).toContain("texto reconocido de prueba");
    expect(fake.createCalls).toBe(1);
  }, 8_000);
});
