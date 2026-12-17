/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * visionProcess.ts — el gestor del proceso propio de visión,
 * en el principal. Implementa el VisionEngine de
 * src/vision/photoQuestion.ts: por cada pregunta bifurca el
 * anfitrión (visionHost.ts), le manda la pregunta, reenvía
 * los tokens, y al terminar lo mata. Una pregunta, un
 * proceso: la carga del modelo es por pregunta en cualquier
 * caso (la ruta del móvil también suelta al terminar) y así
 * la memoria vuelve entera al sistema, sin válvula de
 * reciclado que calibrar.
 *
 * La parada es la de la casa (H-2): la señal manda «stop» al
 * anfitrión, que corta la generación y entrega el parcial; si
 * en STOP_GRACE_MS no ha contestado, se mata y la pregunta
 * resuelve con lo escrito hasta entonces. Un anfitrión que no
 * da señales de vida en IDLE_TIMEOUT_MS (carga atascada o
 * generación colgada) se mata y la pregunta falla con un
 * error que el chat traduce a su texto.
 *
 * La fábrica del anfitrión se inyecta: la batería conduce el
 * gestor con un anfitrión falso.
 */

import { utilityProcess } from "electron";
import type { VisionEngine } from "../../src/vision/photoQuestion.js";

/** El anfitrión bifurcado, en la forma mínima que el gestor usa. */
export interface VisionHostHandle {
  postMessage(message: Record<string, unknown>): void;
  onMessage(listener: (message: Record<string, unknown>) => void): void;
  onExit(listener: (code: number) => void): void;
  kill(): void;
}

export type VisionHostFactory = () => VisionHostHandle;

/**
 * Sin un mensaje del anfitrión en este tiempo, se da por colgado. El
 * anfitrión manda un latido cada VISION_ALIVE_MS (15 s) mientras
 * trabaja, así que esto ya solo salta con el proceso muerto o mudo.
 */
export const IDLE_TIMEOUT_MS = 180_000;

/**
 * Tope total de una pregunta con foto. Con el latido, un motor atascado
 * en su hilo nativo seguiría «vivo» para siempre: pasado este tope, la
 * pregunta falla como agotada igual que antes (F-2, 2026-12-16).
 */
export const VISION_MAX_MS = 15 * 60_000;
/** Lo que la parada espera al parcial antes de matar el proceso. */
export const STOP_GRACE_MS = 5_000;

/** La fábrica de verdad: un proceso de utilidad de Electron. */
export function visionHostFactory(hostPath: string): VisionHostFactory {
  return () => {
    const child = utilityProcess.fork(hostPath, [], { serviceName: "nido-vision" });
    return {
      postMessage: (message) => child.postMessage(message),
      onMessage: (listener) =>
        child.on("message", (message: Record<string, unknown>) => listener(message)),
      onExit: (listener) => child.on("exit", (code: number) => listener(code)),
      kill: () => child.kill(),
    };
  };
}

/** El fallo del proceso de visión, con su etapa. */
export class VisionHostError extends Error {
  constructor(
    readonly stage: "load" | "projector" | "answer" | "crash" | "timeout",
    detail: string,
  ) {
    super(`vision ${stage}: ${detail}`);
  }
}

export class VisionProcessManager implements VisionEngine {
  private busy = false;
  private seq = 0;

  constructor(
    private readonly deps: {
      hostFactory: VisionHostFactory;
      idleTimeoutMs?: number;
      stopGraceMs?: number;
      maxMs?: number;
    },
  ) {}

  isBusy(): boolean {
    return this.busy;
  }

  answer(o: Parameters<VisionEngine["answer"]>[0]): Promise<string> {
    if (this.busy) return Promise.reject(new VisionHostError("load", "busy"));
    this.busy = true;
    const id = ++this.seq;
    const idleMs = this.deps.idleTimeoutMs ?? IDLE_TIMEOUT_MS;
    const graceMs = this.deps.stopGraceMs ?? STOP_GRACE_MS;
    const maxMs = this.deps.maxMs ?? VISION_MAX_MS;
    return new Promise<string>((resolve, reject) => {
      let settled = false;
      let written = "";
      let idleTimer: ReturnType<typeof setTimeout> | null = null;
      let graceTimer: ReturnType<typeof setTimeout> | null = null;
      let maxTimer: ReturnType<typeof setTimeout> | null = null;
      let host: VisionHostHandle | null = null;
      const onAbort = (): void => {
        if (settled || !host) return;
        host.postMessage({ type: "stop", id });
        graceTimer ??= setTimeout(() => finish({ ok: written }), graceMs);
      };
      const finish = (outcome: { ok: string } | { err: Error }): void => {
        if (settled) return;
        settled = true;
        if (idleTimer) clearTimeout(idleTimer);
        if (graceTimer) clearTimeout(graceTimer);
        if (maxTimer) clearTimeout(maxTimer);
        o.signal?.removeEventListener("abort", onAbort);
        try {
          host?.kill();
        } catch {
          // ya estaba fuera
        }
        this.busy = false;
        if ("ok" in outcome) resolve(outcome.ok);
        else reject(outcome.err);
      };
      const armIdle = (): void => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(
          () => finish({ err: new VisionHostError("timeout", `no answer in ${idleMs} ms`) }),
          idleMs,
        );
      };
      try {
        host = this.deps.hostFactory();
      } catch (err) {
        finish({ err: new VisionHostError("crash", String((err as Error)?.message ?? err)) });
        return;
      }
      host.onMessage((message) => {
        if (settled || message.id !== id) return;
        armIdle();
        switch (message.type) {
          case "token": {
            const text = typeof message.text === "string" ? message.text : "";
            if (!text) return;
            written += text;
            if (!o.signal?.aborted) o.onToken?.(text);
            return;
          }
          case "done":
            finish({ ok: typeof message.text === "string" ? message.text : written });
            return;
          case "error": {
            const stage = message.stage === "projector" || message.stage === "answer" ? message.stage : "load";
            // Una parada pedida que el motor contesta con error
            // sigue siendo una parada: se entrega lo escrito.
            if (o.signal?.aborted) finish({ ok: written });
            else finish({ err: new VisionHostError(stage, String(message.message ?? "")) });
            return;
          }
          default:
            return;
        }
      });
      host.onExit((code) => {
        if (settled) return;
        if (o.signal?.aborted) finish({ ok: written });
        else finish({ err: new VisionHostError("crash", `exit ${code}`) });
      });
      o.signal?.addEventListener("abort", onAbort, { once: true });
      armIdle();
      maxTimer = setTimeout(
        () => finish({ err: new VisionHostError("timeout", `no answer in ${maxMs} ms`) }),
        maxMs,
      );
      host.postMessage({
        type: "ask",
        id,
        modelPath: o.modelPath,
        projectorPath: o.projectorPath,
        nCtx: o.nCtx,
        imageMaxTokens: o.imageMaxTokens,
        system: o.system,
        question: o.question,
        imagePath: o.imagePath,
        nPredict: o.nPredict,
        temperature: o.temperature,
        stop: [...o.stop],
      });
      if (o.signal?.aborted) onAbort();
    });
  }
}
