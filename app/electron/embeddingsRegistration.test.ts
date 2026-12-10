/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Pieza 3 de la carcasa (H-EMB-A), familia 1: el proveedor de
 * residencia del e5 queda registrado tras el desbloqueo y el
 * motor reside por él. La batería instala los servicios reales
 * sobre el doble de Electron de la pierna de la Pieza 2, con el
 * GGUF genuino del e5 sembrado en el directorio de modelos de la
 * escena con su nombre de instalación (`<id>.gguf`, el que la vía
 * de descarga escribe y el que el resolvedor del activo nombra).
 * La pierna negativa de la familia vive en su propio registro de
 * módulos (embeddingsProviderAbsent.test.ts): las dos piernas no
 * comparten instancia en esta batería porque el vuelo único del
 * motor, que la pieza no toca, deja su promesa asentada en falso
 * si la primera llamada resuelve en síncrono sin proveedor (el
 * hallazgo va declarado en el asiento de la cadena, con su sitio
 * en embed.ts y su alcanzabilidad medida: ninguna ruta de
 * producción llama a la garantía sin proveedor registrado,
 * porque el turno cobra la sesión en su entrada). La pata
 * semántica que este registro habilita (la guía de RCP coronando
 * contra la puerta léxica) se cobra en la sesión de superficie,
 * no en esta batería.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { createReadStream, linkSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
}));

// A-U4 (pieza 5): la observación del re-embedido. El módulo
// real corre entero (importOriginal); solo se cuenta cada
// invocación de reembedMissing, la forma del precedente de
// vaultWipeWiring.test.ts. La cura hace que services.ts
// importe este módulo; antes de ella, nadie lo invoca tras
// una descarga y el contador queda en cero.
const reembedProbe = vi.hoisted(() => ({ calls: 0 }));

vi.mock("../../src/rag/reembed.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../src/rag/reembed.ts")>();
  return {
    ...real,
    reembedMissing: () => {
      reembedProbe.calls += 1;
      return real.reembedMissing();
    },
  };
});

vi.mock("electron", () => ({
  app: {
    getPath: (_name: string) => harness.userData,
    getAppPath: () => harness.userData,
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
  },
  BrowserWindow: {
    fromWebContents: () => ({ isDestroyed: () => false }),
    getAllWindows: () => [],
  },
  ipcMain: {
    handle: (channel: string, fn: unknown) => {
      harness.handlers.set(channel, fn as never);
    },
    on: () => undefined,
  },
  clipboard: { writeText: () => undefined },
  shell: { openExternal: async () => undefined },
}));

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";
import { embeddingEngine } from "../../src/rag/embed.js";
import { sceneSkipped } from "../../src/test/sceneGate.js";
import { DESKTOP_CATALOG } from "../../src/core/catalog.js";

const E5_SHA256 = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const E5_GENUINE = process.env.NIDO_E5_GENUINE ?? "multilingual-e5-small-q8_0.gguf";
const SCENE_OFF = sceneSkipped("embeddingsRegistration", [E5_GENUINE]);

const event = { sender: {}, senderFrame: { url: "nido://app/index.html" } };

function call(channel: string, args?: unknown): Promise<{ ok: boolean; reason?: string }> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<{ ok: boolean; reason?: string }>;
}

beforeAll(async () => {
  if (SCENE_OFF) return;
  // La siembra va por enlace duro desde un temporal en el
  // mismo sistema de ficheros que los genuinos: desde el
  // paso 4 de E4, la mitad de lectura de D-3 rechaza por
  // lstat todo fichero no regular en la vía de carga, y un
  // enlace simbólico no lo es. La siembra original de la
  // carcasa era simbólica, de cuando la vía solo leía; la
  // clase quedó cobrada en la pasada del paso 7 y en el
  // cierre del paso 8, y las afirmaciones no cambian.
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-emb-reg-"));
  const modelsDir = path.join(harness.userData, "models");
  mkdirSync(modelsDir, { recursive: true });
  linkSync(E5_GENUINE, path.join(modelsDir, "multilingual-e5-small-q8.gguf"));
  await installServices();
}, 60_000);

afterAll(() => {
  if (SCENE_OFF) return;
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe.skipIf(SCENE_OFF)("Pieza 3 de la carcasa: el registro del proveedor de embeddings (H-EMB-A)", () => {
  it("tras el desbloqueo, el proveedor registrado carga el e5 activo y el motor queda residente", async () => {
    const created = await call("nido:vault-create", { password: "sonda-embeddings-14" });
    expect(created.ok).toBe(true);
    await expect(embeddingEngine.ensureLoaded()).resolves.toBe(true);
    expect(embeddingEngine.isLoaded).toBe(true);
    expect(embeddingEngine.loadedModelSha256).toBe(E5_SHA256);
  }, 180_000);

  it("caso 8 (A-U4, pieza 5) · la descarga lograda de una entrada de embeddings por el canal dispara la residencia y el re-embedido de fondo; la de un LLM, no", async () => {
    // La escena cobra la horquilla dirimida (rama A de
    // CHECKPOINT-AU4 §A0.5): la descarga corre de verdad por
    // el canal con el fetch global en doble sirviendo los
    // bytes genuinos desde disco (la forma de
    // modelDownloadLock.test.ts), la residencia se observa
    // espiando el singleton real y el re-embedido por el
    // contador del módulo envuelto arriba.
    const modelsDir = path.join(harness.userData, "models");
    const entryOf = (id: string) => DESKTOP_CATALOG.find((e) => e.id === id)!;
    const genuineOf = (id: string) =>
      id === "multilingual-e5-small-q8"
        ? E5_GENUINE
        : path.join(process.cwd(), "models", `${id}.gguf`);
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: unknown, init?: { headers?: Record<string, string>; signal?: AbortSignal }) => {
      const url = String(input);
      const entry = DESKTOP_CATALOG.find((e) => e.sourceUrl === url);
      if (!entry) throw new Error(`el doble de red no conoce ${url}`);
      const file = genuineOf(entry.id);
      const total = statSync(file).size;
      const range = /bytes=(\d+)-/.exec(init?.headers?.range ?? init?.headers?.Range ?? "");
      const start = range ? Number(range[1]) : 0;
      const stream = createReadStream(file, range ? { start } : undefined);
      init?.signal?.addEventListener("abort", () => stream.destroy(new Error("aborted")));
      const headers = new Headers();
      headers.set("content-length", String(total - start));
      if (range) headers.set("content-range", `bytes ${start}-${total - 1}/${total}`);
      return new Response(Readable.toWeb(stream) as unknown as BodyInit, {
        status: range ? 206 : 200,
        headers,
      });
    }) as typeof fetch;
    const ensureSpy = vi.spyOn(embeddingEngine, "ensureLoaded");
    try {
      // Se retira el sembrado: con el fichero verificado en
      // disco, downloadModel devuelve en el acto sin recorrer
      // el transporte y no habría descarga real que dispare.
      rmSync(path.join(modelsDir, "multilingual-e5-small-q8.gguf"), { force: true });
      rmSync(path.join(modelsDir, "multilingual-e5-small-q8.gguf.part"), { force: true });
      const down = await call("nido:model-download", { id: "multilingual-e5-small-q8" });
      expect(down.ok).toBe(true);
      expect(statSync(path.join(modelsDir, "multilingual-e5-small-q8.gguf")).size).toBe(
        entryOf("multilingual-e5-small-q8").fileBytes,
      );
      // El disparo es de fondo y no bloquea la respuesta: la
      // observación espera acotada a que ambos efectos se
      // cobren. Antes de la cura, el manejador no dispara
      // nada y esta espera vence: el rojo de nacimiento.
      await vi.waitFor(
        () => {
          expect(ensureSpy.mock.calls.length).toBeGreaterThan(0);
          expect(reembedProbe.calls).toBeGreaterThan(0);
        },
        { timeout: 60_000, interval: 100 },
      );
      // La mitad negativa: la descarga de un LLM por el mismo
      // canal no dispara ni la residencia ni el re-embedido.
      const ensureCalls = ensureSpy.mock.calls.length;
      const reembedCalls = reembedProbe.calls;
      const downLlm = await call("nido:model-download", { id: "qwen3-0.6b-q4km" });
      expect(downLlm.ok).toBe(true);
      await new Promise((r) => setTimeout(r, 3_000));
      expect(ensureSpy.mock.calls.length).toBe(ensureCalls);
      expect(reembedProbe.calls).toBe(reembedCalls);
    } finally {
      globalThis.fetch = realFetch;
      ensureSpy.mockRestore();
    }
  }, 300_000);
});
