/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La carcasa de la API local (localApi.ts) con todo inyectado: sin
 * Electron ni red. Lo que se mide: apagada por defecto, solo escucha con
 * la bóveda abierta y encendida, la primera clave nace al encender, la
 * clave cambiada deja de valer al momento, el bloqueo la apaga y suelta
 * la clave, y el registro de red apunta cada encendido y apagado.
 */
import { describe, expect, it } from "vitest";
import type { LocalApiSettings } from "../../src/models/settings.js";
import { LocalApiPortInUseError, type LocalApiServerDeps } from "../../src/localApi/server.js";
import { NIDO_LOCAL_API_CHANNELS, createLocalApi, type LocalApiStateDto } from "./localApi.ts";

function harness(initial: Partial<LocalApiSettings> = {}, opts: { portBusy?: boolean; readFails?: boolean; closeFails?: boolean } = {}) {
  const handlers = new Map<string, (e: unknown, a: never) => unknown>();
  let unlocked = false;
  let stored: LocalApiSettings = { enabled: false, port: 11470, token: "", ...initial };
  const servers: { port: number; deps: LocalApiServerDeps; closed: boolean }[] = [];
  const log: string[] = [];
  let keySeq = 0;
  const api = createLocalApi({
    handle: (ch, fn) => void handlers.set(ch, fn),
    unlocked: () => unlocked,
    readSettings: async () => {
      if (opts.readFails) throw new Error("ajustes ilegibles");
      return { ...stored };
    },
    writeSettings: async (patch) => {
      stored = { ...stored, ...patch };
    },
    newKey: () => String(++keySeq).padStart(64, "0"),
    runChat: async () => ({ ok: true, text: "x", nido: { route: "model", judge_status: null, judge_mode: null, stopped: false, timed_out: false, sources: [] } }),
    logNetwork: (kind, endpoint, error) => void log.push(`${kind} ${endpoint}${error ? ` ${error}` : ""}`),
    startServer: async (deps, { port }) => {
      if (opts.portBusy) throw new LocalApiPortInUseError(port);
      const s = { port, deps, closed: false };
      servers.push(s);
      return {
        port,
        close: async () => {
          s.closed = true;
          if (opts.closeFails) throw new Error("no cerró");
        },
      };
    },
  });
  api.install();
  const call = async (ch: string, args?: unknown) => (await handlers.get(ch)!(null, args as never)) as LocalApiStateDto & { reason?: string };
  return {
    api,
    handlers,
    call,
    servers,
    log,
    stored: () => stored,
    setUnlocked: (v: boolean) => (unlocked = v),
    live: () => servers.filter((s) => !s.closed),
  };
}

describe("API local · carcasa", () => {
  it("registra sus tres canales", () => {
    const h = harness();
    expect([...h.handlers.keys()].sort()).toEqual([...NIDO_LOCAL_API_CHANNELS].sort());
  });

  it("apagada por defecto: al desbloquear no escucha y no hay clave", async () => {
    const h = harness();
    h.setUnlocked(true);
    await h.api.onUnlocked();
    expect(h.live()).toHaveLength(0);
    const st = await h.call("nido:local-api-state");
    expect(st).toMatchObject({ enabled: false, running: false, key: null, port: 11470, baseUrl: "http://127.0.0.1:11470/v1" });
    expect(h.log).toEqual([]);
  });

  it("con la bóveda cerrada no se enciende ni se cambia nada", async () => {
    const h = harness();
    expect(await h.call("nido:local-api-set", { enabled: true })).toEqual({ ok: false, reason: "locked" });
    expect(await h.call("nido:local-api-rotate-key")).toEqual({ ok: false, reason: "locked" });
    expect(h.live()).toHaveLength(0);
    expect(h.stored().enabled).toBe(false);
  });

  it("al encender por primera vez nace la clave y empieza a escuchar en 127.0.0.1", async () => {
    const h = harness();
    h.setUnlocked(true);
    await h.api.onUnlocked();
    const st = await h.call("nido:local-api-set", { enabled: true });
    expect(st).toMatchObject({ enabled: true, running: true, error: null });
    expect(st.key).toMatch(/^[0-9a-f]{64}$/);
    expect(h.stored()).toMatchObject({ enabled: true, token: st.key });
    expect(h.live()).toHaveLength(1);
    expect(h.live()[0].deps.token()).toBe(st.key);
    expect(h.log).toEqual(["local_api_on 127.0.0.1:11470"]);
  });

  it("cambiar la clave hace que la vieja deje de valer en el acto", async () => {
    const h = harness();
    h.setUnlocked(true);
    await h.api.onUnlocked();
    const first = await h.call("nido:local-api-set", { enabled: true });
    const server = h.live()[0];
    const next = await h.call("nido:local-api-rotate-key");
    expect(next.key).not.toBe(first.key);
    expect(server.deps.token()).toBe(next.key);
    expect(h.stored().token).toBe(next.key);
    // El mismo servidor, sin cortes.
    expect(h.live()).toEqual([server]);
  });

  it("cambiar el puerto reinicia el servidor en el puerto nuevo", async () => {
    const h = harness();
    h.setUnlocked(true);
    await h.api.onUnlocked();
    await h.call("nido:local-api-set", { enabled: true });
    const st = await h.call("nido:local-api-set", { port: 12345 });
    expect(st).toMatchObject({ port: 12345, running: true, baseUrl: "http://127.0.0.1:12345/v1" });
    expect(h.live().map((s) => s.port)).toEqual([12345]);
    expect(h.log).toEqual(["local_api_on 127.0.0.1:11470", "local_api_off 127.0.0.1:11470", "local_api_on 127.0.0.1:12345"]);
  });

  it("rechaza puertos y valores fuera de dominio", async () => {
    const h = harness();
    h.setUnlocked(true);
    await h.api.onUnlocked();
    expect(await h.call("nido:local-api-set", { port: 80 })).toEqual({ ok: false, reason: "invalid-port" });
    expect(await h.call("nido:local-api-set", { port: "11470" })).toEqual({ ok: false, reason: "invalid-port" });
    expect(await h.call("nido:local-api-set", { enabled: "yes" })).toEqual({ ok: false, reason: "invalid" });
  });

  it("apagar deja de escuchar y lo apunta", async () => {
    const h = harness();
    h.setUnlocked(true);
    await h.api.onUnlocked();
    await h.call("nido:local-api-set", { enabled: true });
    const st = await h.call("nido:local-api-set", { enabled: false });
    expect(st).toMatchObject({ enabled: false, running: false });
    expect(h.live()).toHaveLength(0);
    expect(h.log[h.log.length - 1]).toBe("local_api_off 127.0.0.1:11470");
  });

  it("al bloquear se apaga y suelta la clave en el acto; al desbloquear vuelve si estaba encendida", async () => {
    const h = harness({ enabled: true, token: "f".repeat(64) });
    h.setUnlocked(true);
    await h.api.onUnlocked();
    const server = h.live()[0];
    expect(server.deps.token()).toBe("f".repeat(64));
    h.setUnlocked(false);
    const locking = h.api.onLocked();
    // La clave ya no vale antes de que el cierre termine.
    expect(server.deps.token()).toBeNull();
    await locking;
    expect(h.live()).toHaveLength(0);
    expect((await h.call("nido:local-api-state")).key).toBeNull();
    h.setUnlocked(true);
    await h.api.onUnlocked();
    expect(h.live()).toHaveLength(1);
  });

  it("un puerto ocupado se dice como tal, sin fingir que escucha", async () => {
    const h = harness({}, { portBusy: true });
    h.setUnlocked(true);
    await h.api.onUnlocked();
    const st = await h.call("nido:local-api-set", { enabled: true });
    expect(st).toMatchObject({ enabled: true, running: false, error: "port-in-use" });
    expect(h.log).toEqual(["local_api_on 127.0.0.1:11470 port-in-use"]);
  });

  it("si los ajustes no se pueden leer, la tarjeta lo dice en vez de enseñarla apagada", async () => {
    const h = harness({}, { readFails: true });
    h.setUnlocked(true);
    expect(await h.call("nido:local-api-state")).toEqual({ ok: false, reason: "read-failed" });
  });

  it("un cierre que falla queda en el registro de red con su razón", async () => {
    const h = harness({}, { closeFails: true });
    h.setUnlocked(true);
    await h.api.onUnlocked();
    await h.call("nido:local-api-set", { enabled: true });
    await h.call("nido:local-api-set", { enabled: false });
    expect(h.log.at(-1)).toBe("local_api_off 127.0.0.1:11470 close-failed");
  });
});
