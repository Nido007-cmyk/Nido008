/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de la cura del bloqueo a mitad de descarga: la
 * secuencia de la sonda nueva (b) de la auditoría de ataque de
 * E4 (VERIFICACION-AUDITORIA-ATAQUE-E4), corrida contra los
 * servicios reales de la carcasa con el doble de Electron de la
 * casa y la red sustituida por un cuerpo lento del tamaño exacto
 * del catálogo. La sonda midió el defecto: bloqueada la bóveda a
 * mitad de transferencia, el `.part` seguía creciendo (2.752.512
 * → 13.762.560 B y 2.883.584 → 13.893.632 B en sus dos corridas),
 * porque el bloqueo no cancelaba la descarga en vuelo. Esta
 * batería cobra la conducta curada: el bloqueo detiene la
 * transferencia por el mismo mecanismo de la pausa, la promesa
 * de la descarga se asienta pausada sin que nadie pulse pausar,
 * el `.part` queda quieto y contado, la tarjeta lee la pausa, y
 * tras desbloquear el descarte cobra y limpia. El orden de los
 * casos es la escena: una sola descarga, un solo bloqueo.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
}));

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

// La bendición de origen entra por su sede real (appUrl.ts, la
// misma que shell.ts re-exporta), como en modelLoadGuard.test.ts.
vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";
import { DESKTOP_CATALOG } from "../../src/core/catalog.ts";
import { PACK_CATALOG } from "../../src/models/packCatalog.ts";
import { packsDataPath } from "../../src/models/dataDir.ts";

const event = { sender: {}, senderFrame: { url: "nido://app/index.html" } };

type Reply = {
  ok: boolean;
  reason?: string;
  paused?: boolean;
  models?: {
    id: string;
    transfer: { downloadedBytes: number; paused: boolean } | null;
    installed: boolean;
  }[];
};

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ID = "qwen2.5-0.5b-instruct-q4km";
const entry = DESKTOP_CATALOG.find((e) => e.id === ID)!;
const modelsDir = () => path.join(harness.userData, "models");
const partPath = () => path.join(modelsDir(), `${ID}.gguf.part`);
const finalPath = () => path.join(modelsDir(), `${ID}.gguf`);
const partSize = () => (existsSync(partPath()) ? statSync(partPath()).size : -1);

async function waitFor(cond: () => boolean, timeoutMs: number, label: string): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`espera agotada: ${label}`);
    await sleep(100);
  }
}

const realFetch = globalThis.fetch;

/** La promesa de la descarga en vuelo, compartida por la escena. */
let downloadReply: Promise<Reply>;

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-download-lock-"));
  await installServices();
}, 60_000);

afterAll(() => {
  globalThis.fetch = realFetch;
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("el bloqueo a mitad de descarga detiene la transferencia", () => {
  it("la descarga arranca y crece; el bloqueo llega a mitad y la promesa se asienta pausada sin tocar la pausa", async () => {
    const created = await call("nido:vault-create", { password: "sonda-bloqueo-descarga" });
    expect(created.ok).toBe(true);

    // La red sustituida: cuerpo lento del tamaño exacto del
    // catálogo, con Range honrado y el aborto cobrado en el
    // cuerpo, como en la sonda (b). Todo lo demás es real.
    const TOTAL = entry.fileBytes;
    const chunk = new Uint8Array(128 * 1024);
    globalThis.fetch = (async (_url: unknown, opts?: { headers?: Record<string, string>; signal?: AbortSignal }) => {
      let start = 0;
      let status = 200;
      const headers = new Headers();
      const range = opts?.headers?.Range;
      if (range) {
        const m = /^bytes=(\d+)-$/.exec(range);
        if (m) {
          start = Number(m[1]);
          status = 206;
          headers.set("content-range", `bytes ${start}-${TOTAL - 1}/${TOTAL}`);
        }
      }
      headers.set("content-length", String(TOTAL - start));
      let sent = start;
      let stopped = false;
      const bodyStream = new ReadableStream<Uint8Array>({
        start(controller) {
          opts?.signal?.addEventListener("abort", () => {
            stopped = true;
            try {
              controller.error(new Error("aborted"));
            } catch {
              /* ya cerrada */
            }
          });
        },
        async pull(controller) {
          if (stopped || sent >= TOTAL) {
            try {
              controller.close();
            } catch {
              /* ya cerrada */
            }
            return;
          }
          await sleep(8);
          const n = Math.min(chunk.length, TOTAL - sent);
          sent += n;
          try {
            controller.enqueue(chunk.subarray(0, n) as Uint8Array);
          } catch {
            /* cerrada por el consumidor */
          }
        },
        cancel() {
          stopped = true;
        },
      });
      return new Response(bodyStream, { status, headers });
    }) as typeof fetch;

    // La transferencia arranca y el .part crece.
    downloadReply = call("nido:model-download", { id: ID });
    await waitFor(() => partSize() >= 1_048_576, 60_000, "el .part supera 1 MiB");

    // Bloqueo de la bóveda a mitad de transferencia.
    const lock = await call("nido:vault-lock");
    expect(lock.ok).toBe(true);

    // La conducta curada: la descarga se asienta como pausada
    // por el solo bloqueo, sin llamada a model-download-pause.
    // La carrera acota el rojo del nacimiento: sin la cura, la
    // promesa no se asienta nunca y gana el centinela.
    const settled = await Promise.race([
      downloadReply.then((r) => ({ kind: "reply" as const, reply: r })),
      sleep(15_000).then(() => ({ kind: "timeout" as const, reply: null })),
    ]);
    expect(settled.kind).toBe("reply");
    expect(settled.reply?.paused).toBe(true);
  }, 120_000);

  it("tras el bloqueo, el .part queda quieto y contado, la tarjeta lee la pausa y los canales cobran la sesión", async () => {
    // Con la bóveda bloqueada, descargar y descartar responden
    // locked (la sonda lo cobraba por sondeo: el desmontaje es
    // asíncrono y su primera lectura puede adelantarlo).
    let lockedDiscard: Reply | null = null;
    for (let i = 0; i < 20; i++) {
      const probe = await call("nido:model-discard", { id: ID });
      if (probe.reason === "locked") {
        lockedDiscard = probe;
        break;
      }
      await sleep(250);
    }
    expect(lockedDiscard).toEqual({ ok: false, reason: "locked" });
    const dl = await call("nido:model-download", { id: ID });
    expect(dl).toEqual({ ok: false, reason: "locked" });

    // El hecho que la sonda midió al revés: tras el bloqueo, el
    // .part NO crece. Dos lecturas a 700 ms, idénticas.
    const g1 = partSize();
    expect(g1).toBeGreaterThanOrEqual(1_048_576);
    await sleep(700);
    expect(partSize()).toBe(g1);

    // La tarjeta, leída después de todo: pausa coherente con el
    // .part, sin final instalado.
    const list = await call("nido:models-list");
    expect(list.ok).toBe(true);
    const card = list.models?.find((m) => m.id === ID);
    expect(card?.transfer?.paused).toBe(true);
    expect(Math.abs((card?.transfer?.downloadedBytes ?? -1) - g1)).toBeLessThan(1_048_576);
    expect(card?.installed).toBe(false);
    expect(existsSync(finalPath())).toBe(false);
  }, 60_000);

  it("tras desbloquear, el descarte cobra y el .part desaparece con la tarjeta limpia", async () => {
    // Higiene de la escena, no de la conducta: en el mundo sin
    // curar la transferencia seguiría viva al llegar aquí, y la
    // pausa la asienta en cualquier mundo (en el curado ya se
    // asentó en el primer caso y esta llamada no toca nada).
    await call("nido:model-download-pause", { id: ID });
    await Promise.race([downloadReply.catch(() => null), sleep(15_000)]);
    const unlocked = await call("nido:vault-unlock", { password: "sonda-bloqueo-descarga" });
    expect(unlocked.ok).toBe(true);
    const discarded = await call("nido:model-discard", { id: ID });
    expect(discarded.ok).toBe(true);
    expect(existsSync(partPath())).toBe(false);
    const list = await call("nido:models-list");
    const card = list.models?.find((m) => m.id === ID);
    expect(card?.transfer ?? null).toBe(null);
  }, 60_000);
});

// ---------------------------------------------------------------------------
// Ronda 13 · H-3: las otras dos descargas también se detienen al
// bloquear, EN FORMA DE PAUSA. Gobierno: PREP-CURAS-CAZA-POST-E12-13.md
// §4. La escena continúa la de arriba (la misma bóveda, la misma
// contraseña): una instalación de voz de superficie (silero_vad, el
// activo suelto) y una de paquete (nido-esencial) vuelan contra un
// doble de red lento propio; el bloqueo las asienta con la razón
// locked y su parcial quieto y contado, para reanudar.
// ---------------------------------------------------------------------------

const VOICE_ID = "silero_vad";
const VOICE_TOTAL = 643_854;
const PACK = PACK_CATALOG.find((p) => p.id === "nido-esencial")!;
const SLOW_CHUNK = 4096;

/** El doble lento de esta escena: sirve el total que la URL pide
 * (la voz por su nombre, el paquete por su fichero) a gotas, honra
 * Range y se detiene cuando la señal aborta, como el de arriba. */
function installSlowFetch(): void {
  globalThis.fetch = (async (
    input: unknown,
    opts?: { headers?: Record<string, string>; signal?: AbortSignal },
  ) => {
    const url = String(input);
    const total = url.includes("silero_vad")
      ? VOICE_TOTAL
      : url.includes(PACK.filename.split("/").pop()!)
        ? PACK.sizeBytes
        : 0;
    let start = 0;
    const range =
      typeof opts?.headers?.Range === "string" ? /^bytes=(\d+)-$/.exec(opts.headers.Range) : null;
    if (range) start = Number(range[1]);
    let sent = start;
    let timer: ReturnType<typeof setInterval> | undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        timer = setInterval(() => {
          if (opts?.signal?.aborted) {
            clearInterval(timer);
            controller.error(new Error("aborted"));
            return;
          }
          if (sent >= total) {
            clearInterval(timer);
            controller.close();
            return;
          }
          const n = Math.min(SLOW_CHUNK, total - sent);
          controller.enqueue(new Uint8Array(n).fill(7));
          sent += n;
        }, 30);
      },
      cancel() {
        if (timer) clearInterval(timer);
      },
    });
    const headers: Record<string, string> = {
      "content-length": String(total - start),
    };
    if (start > 0) headers["content-range"] = `bytes ${start}-${total - 1}/${total}`;
    return new Response(body, { status: start > 0 ? 206 : 200, headers });
  }) as typeof fetch;
}

const voiceTempPath = () => path.join(harness.userData, "assets", "silero_vad.onnx.part");
const packPartPath = () => `${packsDataPath(PACK.filename)}.part`;
const packFinalPath = () => packsDataPath(PACK.filename);

/** El evento de los canales de voz de esta escena: el
 * manejador de instalación cobra el progreso por el
 * emisor (sender.isDestroyed/send), que el evento
 * compartido de la escena de modelos no trae. */
const voiceEvent = {
  sender: { isDestroyed: () => false, send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};
function callVoice(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(voiceEvent, args) as Promise<Reply>;
}

async function waitSize(file: string, min: number): Promise<number> {
  const plazo = Date.now() + 20_000;
  for (;;) {
    try {
      const size = statSync(file).size;
      if (size >= min) return size;
    } catch {
      /* aún no existe */
    }
    if (Date.now() > plazo) throw new Error(`sin crecimiento a tiempo: ${file}`);
    await sleep(25);
  }
}

async function ensureUnlockedHere(): Promise<void> {
  const locked = await call("nido:vault-lock");
  expect(locked.ok).toBe(true);
  const un = await call("nido:vault-unlock", { password: "sonda-bloqueo-descarga" });
  expect(un.ok).toBe(true);
}

/** La apertura tolerante de los casos siguientes: si un
 * caso anterior dejó la bóveda bloqueada al caer su
 * aserción (en el mundo sin curar la cadena se corta
 * donde la cura la sostiene), este caso reabre y sigue;
 * con la sesión viva el ciclo es inocuo. */
async function reopenIfLocked(): Promise<void> {
  await call("nido:vault-lock").catch(() => undefined);
  const un = await call("nido:vault-unlock", { password: "sonda-bloqueo-descarga" });
  expect(un.ok).toBe(true);
}

type VoiceRows = { ok: boolean; rows?: { id: string; state: string; verified: boolean }[] };

describe("el bloqueo también pausa la voz y los paquetes (ronda 13, H-3)", () => {
  it("la instalación de voz en vuelo se asienta locked, su temporal queda quieto y el censo la lee no instalada", { timeout: 120_000 }, async () => {
    await ensureUnlockedHere();
    // Higiene de la escena: los directorios de activos y
    // de paquetes nacen con el arranque en la app real;
    // en este arnés ninguna superficie los ha creado aún
    // y las descargas no crean el suyo.
    mkdirSync(path.join(harness.userData, "assets"), { recursive: true });
    mkdirSync(path.dirname(packFinalPath()), { recursive: true });
    installSlowFetch();
    const pending = callVoice("nido:voice-asset-install", { id: VOICE_ID });
    await waitSize(voiceTempPath(), 1);
    const lock = await call("nido:vault-lock");
    expect(lock.ok).toBe(true);
    const r = await pending;
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("locked");
    const s1 = statSync(voiceTempPath()).size;
    expect(s1).toBeGreaterThan(0);
    expect(s1).toBeLessThan(VOICE_TOTAL);
    await sleep(400);
    expect(statSync(voiceTempPath()).size).toBe(s1);
    // El censo, tras reabrir: no instalado, con el
    // temporal conservado para reanudar. (La prep decía
    // «ausente»; el vocabulario vivo del censo nombra
    // «downloading» al estado de solo-temporal, que es
    // la verdad de un parcial pausado: ni ausente ni
    // instalado. La sustancia cobrada es esa.)
    const un = await call("nido:vault-unlock", { password: "sonda-bloqueo-descarga" });
    expect(un.ok).toBe(true);
    const census = (await callVoice("nido:voice-assets")) as unknown as VoiceRows;
    expect(census.ok).toBe(true);
    const row = census.rows?.find((r) => r.id === VOICE_ID);
    expect(row?.state).toBe("downloading");
    expect(row?.verified).toBe(false);
    expect(statSync(voiceTempPath()).size).toBe(s1);
  });

  it("la instalación de paquete en vuelo se asienta locked sin la foto, con su .part quieto y sin diario", { timeout: 120_000 }, async () => {
    await reopenIfLocked();
    // Las rutas se fijan con la sesión viva: el bloqueo
    // desregistra el directorio de paquetes y la misma
    // pregunta tras bloquear resolvería contra otro
    // sitio.
    const part = packPartPath();
    const finalFile = packFinalPath();
    const journal = packsDataPath("corpus/pack-install-records.json");
    const pending = call("nido:pack-install", { id: PACK.id });
    await waitSize(part, 1);
    const lock = await call("nido:vault-lock");
    expect(lock.ok).toBe(true);
    const r = await pending;
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("locked");
    expect("packsData" in r).toBe(false);
    const s1 = statSync(part).size;
    expect(s1).toBeGreaterThan(0);
    expect(s1).toBeLessThan(PACK.sizeBytes);
    await sleep(400);
    expect(statSync(part).size).toBe(s1);
    expect(existsSync(finalFile)).toBe(false);
    expect(existsSync(journal)).toBe(false);
    const un = await call("nido:vault-unlock", { password: "sonda-bloqueo-descarga" });
    expect(un.ok).toBe(true);
  });

  it("guarda: un 404 de verdad con sesión viva sigue saliendo install-failed, no locked", { timeout: 120_000 }, async () => {
    await reopenIfLocked();
    globalThis.fetch = (async () =>
      new Response("no está", { status: 404 })) as typeof fetch;
    const r = await callVoice("nido:voice-asset-install", { id: VOICE_ID });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("install-failed");
    // El temporal de la escena se retira: el caso
    // siguiente arranca su transferencia de cero.
    rmSync(voiceTempPath(), { force: true });
  });

  it("guarda: tras desbloquear, las dos instalaciones arrancan y transfieren con normalidad", { timeout: 120_000 }, async () => {
    await reopenIfLocked();
    installSlowFetch();
    const voice = callVoice("nido:voice-asset-install", { id: VOICE_ID });
    const pack = call("nido:pack-install", { id: PACK.id });
    const v1 = await waitSize(voiceTempPath(), 1);
    const p1 = await waitSize(packPartPath(), 1);
    await sleep(600);
    const v2 = statSync(voiceTempPath()).size;
    const p2 = statSync(packPartPath()).size;
    expect(v2).toBeGreaterThan(v1);
    expect(p2).toBeGreaterThan(p1);
    // Ninguna de las dos se asentó como pausa con la
    // sesión viva: las dos siguen en vuelo.
    const settled = await Promise.race([
      Promise.allSettled([voice, pack]).then(() => "settled"),
      sleep(50).then(() => "pending"),
    ]);
    expect(settled).toBe("pending");
    // Limpieza de la escena: el bloqueo las asienta y
    // los parciales se retiran a mano.
    const lock = await call("nido:vault-lock");
    expect(lock.ok).toBe(true);
    await Promise.allSettled([voice, pack]);
    const un = await call("nido:vault-unlock", { password: "sonda-bloqueo-descarga" });
    expect(un.ok).toBe(true);
    rmSync(voiceTempPath(), { force: true });
    rmSync(packPartPath(), { force: true });
  });
});
