/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * localApi.ts: la API local compatible con OpenAI en la carcasa de PC.
 *
 * El servidor y sus garantías viven en src/localApi/server.ts. Aquí solo
 * vive lo que es de la carcasa:
 *
 * - Los canales nido:local-api-* de la tarjeta de Ajustes.
 * - El ciclo con la bóveda: la clave y el interruptor están sellados con
 *   ella, así que el servidor solo escucha con la bóveda abierta y si la
 *   persona lo encendió; al bloquear se apaga en el acto y la clave sale
 *   de la memoria.
 * - La primera clave nace al encender por primera vez (32 bytes al azar),
 *   y la persona puede cambiarla cuando quiera: la vieja deja de valer en
 *   ese mismo momento.
 * - El registro de red apunta cuándo se enciende y cuándo se apaga.
 *
 * Todo depende de lo inyectado (deps), para que las baterías lo prueben sin
 * Electron.
 */

import type { ParsedChatRequest } from "../../src/localApi/chatRequest.js";
import {
  LOCAL_API_HOST,
  LocalApiPortInUseError,
  isValidLocalApiPort,
  startLocalApiServer,
  type LocalApiChatOutcome,
  type LocalApiServerDeps,
  type LocalApiServerHandle,
} from "../../src/localApi/server.js";
import type { LocalApiSettings } from "../../src/models/settings.js";

export const NIDO_LOCAL_API_CHANNELS = ["nido:local-api-state", "nido:local-api-set", "nido:local-api-rotate-key"] as const;

/** Lecturas sin gesto detrás: no rearman el bloqueo por inactividad. */
export const NIDO_LOCAL_API_QUIET_CHANNELS: readonly string[] = ["nido:local-api-state"];

export type LocalApiError = "port-in-use" | "start-failed" | null;

export interface LocalApiStateDto {
  ok: true;
  unlocked: boolean;
  enabled: boolean;
  port: number;
  running: boolean;
  error: LocalApiError;
  /** La clave, solo con la bóveda abierta y si ya existe. */
  key: string | null;
  /** La dirección base que se pega en la otra app. */
  baseUrl: string;
}

export interface LocalApiShellDeps {
  handle(channel: string, fn: (event: unknown, args: never) => Promise<unknown> | unknown): void;
  unlocked(): boolean;
  readSettings(): Promise<LocalApiSettings>;
  writeSettings(patch: Partial<LocalApiSettings>): Promise<void>;
  /** Una clave nueva: 64 cifras hexadecimales al azar. */
  newKey(): string;
  runChat(request: ParsedChatRequest, signal: AbortSignal): Promise<LocalApiChatOutcome>;
  /** El registro de red (src/privacy/networkAudit.ts). */
  logNetwork(kind: "local_api_on" | "local_api_off", endpoint: string, error?: string): void;
  /** Inyectable para las baterías; por defecto, el servidor real. */
  startServer?(deps: LocalApiServerDeps, opts: { port: number }): Promise<LocalApiServerHandle>;
}

export function baseUrlFor(port: number): string {
  return `http://${LOCAL_API_HOST}:${port}/v1`;
}

export function createLocalApi(deps: LocalApiShellDeps) {
  const startServer = deps.startServer ?? startLocalApiServer;
  let server: LocalApiServerHandle | null = null;
  /** La clave en memoria, solo con la bóveda abierta. */
  let key: string | null = null;
  let error: LocalApiError = null;
  /** Lo guardado, leído con la bóveda abierta. */
  let settings: LocalApiSettings | null = null;
  /** Las operaciones van una tras otra: nunca dos servidores. */
  let queue: Promise<unknown> = Promise.resolve();

  function serial<T>(fn: () => Promise<T>): Promise<T> {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined); // silencio-justificado: el error ya le llega a quien llamó por `run`; la cola solo sigue
    return run;
  }

  async function stopServer(): Promise<void> {
    const s = server;
    server = null;
    if (!s) return;
    try {
      await s.close();
      deps.logNetwork("local_api_off", `${LOCAL_API_HOST}:${s.port}`);
    } catch {
      deps.logNetwork("local_api_off", `${LOCAL_API_HOST}:${s.port}`, "close-failed");
    }
  }

  /** Deja el servidor como dicen los ajustes. Dentro de la cola. */
  async function apply(): Promise<void> {
    const want = deps.unlocked() && settings?.enabled === true && !!key;
    const port = settings?.port ?? 0;
    if (server && (!want || server.port !== port)) await stopServer();
    if (!want) {
      error = null;
      return;
    }
    if (server) return;
    try {
      server = await startServer(
        {
          token: () => key,
          runChat: (req, signal) => deps.runChat(req, signal),
        },
        { port },
      );
      error = null;
      deps.logNetwork("local_api_on", `${LOCAL_API_HOST}:${port}`);
    } catch (e) {
      server = null;
      error = e instanceof LocalApiPortInUseError ? "port-in-use" : "start-failed";
      deps.logNetwork("local_api_on", `${LOCAL_API_HOST}:${port}`, error);
    }
  }

  function state(): LocalApiStateDto {
    const s = settings;
    const port = s?.port ?? 11470;
    return {
      ok: true,
      unlocked: deps.unlocked(),
      enabled: s?.enabled === true,
      port,
      running: server != null,
      error,
      key: deps.unlocked() ? key : null,
      baseUrl: baseUrlFor(port),
    };
  }

  async function load(): Promise<void> {
    settings = await deps.readSettings();
    key = settings.token || null;
  }

  return {
    install(): void {
      deps.handle("nido:local-api-state", () =>
        serial(async () => {
          if (deps.unlocked() && !settings) {
            try {
              await load();
            } catch {
              return { ok: false, reason: "read-failed" };
            }
          }
          return state();
        }),
      );
      deps.handle("nido:local-api-set", (_e, args: never) =>
        serial(async () => {
          if (!deps.unlocked()) return { ok: false, reason: "locked" };
          const a = (args ?? {}) as { enabled?: unknown; port?: unknown };
          const patch: Partial<LocalApiSettings> = {};
          if (a.enabled !== undefined) {
            if (typeof a.enabled !== "boolean") return { ok: false, reason: "invalid" };
            patch.enabled = a.enabled;
          }
          if (a.port !== undefined) {
            if (!isValidLocalApiPort(a.port)) return { ok: false, reason: "invalid-port" };
            patch.port = a.port;
          }
          if (!settings) await load();
          // La primera clave nace al encender por primera vez.
          if (patch.enabled === true && !key) patch.token = deps.newKey();
          try {
            await deps.writeSettings(patch);
          } catch {
            return { ok: false, reason: "save-failed" };
          }
          settings = { ...settings!, ...patch };
          if (patch.token) key = patch.token;
          await apply();
          return state();
        }),
      );
      deps.handle("nido:local-api-rotate-key", () =>
        serial(async () => {
          if (!deps.unlocked()) return { ok: false, reason: "locked" };
          if (!settings) await load();
          const next = deps.newKey();
          try {
            await deps.writeSettings({ token: next });
          } catch {
            return { ok: false, reason: "save-failed" };
          }
          settings = { ...settings!, token: next };
          // El servidor lee la clave en cada petición: la vieja deja de valer ya.
          key = next;
          await apply();
          return state();
        }),
      );
    },

    /** Con la bóveda abierta: si la persona la encendió, empieza a escuchar. */
    onUnlocked(): Promise<void> {
      return serial(async () => {
        try {
          await load();
        } catch {
          settings = null;
          key = null;
          return;
        }
        await apply();
      });
    },

    /** Al bloquear: deja de escuchar en el acto y suelta la clave. */
    onLocked(): Promise<void> {
      // La clave sale de la memoria ya, antes de esperar a la cola: una
      // petición que llegue mientras tanto no pasa.
      key = null;
      settings = null;
      return serial(async () => {
        key = null;
        settings = null;
        error = null;
        await stopServer();
      });
    },

    /** Solo baterías. */
    _isRunning(): boolean {
      return server != null;
    },
  };
}
