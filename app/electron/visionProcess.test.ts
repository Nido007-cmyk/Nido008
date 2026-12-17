/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * La batería del proceso de visión: el núcleo del anfitrión
 * conducido con una librería falsa (forma de los mensajes,
 * proyector, suelta siempre, parada) y el gestor conducido con
 * un anfitrión falso (tokens, fin, error, caída, cuelgue,
 * parada con y sin parcial, una pregunta a la vez y el
 * proceso muerto al terminar cada una).
 */
import { describe, expect, it } from "vitest";

import {
  answerOnce,
  createVisionHost,
  visionMessages,
  type LlamaNodeContext,
  type LlamaNodeModule,
  type VisionAsk,
  type VisionHostMessage,
} from "./visionHostCore.ts";
import { VisionHostError, VisionProcessManager, type VisionHostHandle } from "./visionProcess.ts";
import { PHOTO_STOP_SEQUENCES } from "../../src/vision/photoQuestion.js";

const ASK: VisionAsk = {
  type: "ask",
  id: 1,
  modelPath: "/modelos/LFM2-VL-450M-Q4_0.gguf",
  projectorPath: "/modelos/mmproj-LFM2-VL-450M-Q8_0.gguf",
  nCtx: 4096,
  imageMaxTokens: 256,
  system: "Describe la foto.",
  question: "¿Qué hay en la foto?",
  imagePath: "/perfil/photo-tmp/a.png",
  nPredict: 384,
  temperature: 0.2,
  stop: [...PHOTO_STOP_SEQUENCES],
};

function fakeLib(opts: {
  tokens?: string[];
  projectorOk?: boolean;
  loadThrows?: string;
  completionThrows?: string;
  onCompletion?: (ctx: FakeCtx) => Promise<void> | void;
} = {}) {
  const log: string[] = [];
  let lastLoad: Record<string, unknown> | null = null;
  let lastCompletion: Record<string, unknown> | null = null;
  const lib: LlamaNodeModule = {
    async loadModel(options) {
      lastLoad = options;
      log.push("load");
      if (opts.loadThrows) throw new Error(opts.loadThrows);
      const ctx = new FakeCtx(log, opts);
      return ctx;
    },
  };
  return {
    lib,
    log,
    get load() {
      return lastLoad;
    },
    get completion() {
      return lastCompletion;
    },
    setCompletion(c: Record<string, unknown>) {
      lastCompletion = c;
    },
  };
}

class FakeCtx implements LlamaNodeContext {
  stopped = false;
  constructor(
    private readonly log: string[],
    private readonly opts: Parameters<typeof fakeLib>[0] & object,
  ) {}
  initMultimodal(o: { path: string; image_max_tokens?: number }): boolean {
    this.log.push(`projector:${o.path}:${o.image_max_tokens}`);
    return this.opts.projectorOk ?? true;
  }
  async completion(options: Record<string, unknown>, cb?: (t: { token: string }) => void) {
    this.log.push("completion");
    (globalThis as { __lastCompletion?: unknown }).__lastCompletion = options;
    await this.opts.onCompletion?.(this);
    if (this.opts.completionThrows) throw new Error(this.opts.completionThrows);
    let text = "";
    for (const t of this.opts.tokens ?? ["Un ", "gato."]) {
      if (this.stopped) break;
      text += t;
      cb?.({ token: t });
    }
    return { text };
  }
  stopCompletion(): void {
    this.log.push("stop");
    this.stopped = true;
  }
  releaseMultimodal(): void {
    this.log.push("releaseMultimodal");
  }
  async release(): Promise<void> {
    this.log.push("release");
  }
}

const noHooks = { isStopped: () => false, onContext: () => undefined };

describe("núcleo del anfitrión de visión", () => {
  it("la imagen va delante del texto en el último mensaje del usuario, como en el móvil", () => {
    expect(visionMessages(ASK)).toEqual([
      { role: "system", content: "Describe la foto." },
      {
        role: "user",
        content: [
          { type: "image_url", image_url: { url: "/perfil/photo-tmp/a.png" } },
          { type: "text", text: "¿Qué hay en la foto?" },
        ],
      },
    ]);
  });

  it("carga, adjunta el proyector, contesta en tokens y suelta proyector y modelo", async () => {
    const f = fakeLib();
    const out: VisionHostMessage[] = [];
    await answerOnce(f.lib, ASK, (m) => out.push(m), noHooks);
    expect(f.load).toMatchObject({ model: ASK.modelPath, n_ctx: 4096, n_gpu_layers: 0 });
    expect(f.log).toEqual([
      "load",
      `projector:${ASK.projectorPath}:256`,
      "completion",
      "releaseMultimodal",
      "release",
    ]);
    const sent = (globalThis as { __lastCompletion?: Record<string, unknown> }).__lastCompletion!;
    expect(sent).toMatchObject({ n_predict: 384, temperature: 0.2, enable_thinking: false, jinja: true });
    expect(sent.stop).toEqual([...PHOTO_STOP_SEQUENCES]);
    expect(out).toEqual([
      { type: "loaded", id: 1 },
      { type: "token", id: 1, text: "Un " },
      { type: "token", id: 1, text: "gato." },
      { type: "done", id: 1, text: "Un gato." },
    ]);
  });

  it("un proyector rechazado es un error de etapa «projector» y el modelo se suelta", async () => {
    const f = fakeLib({ projectorOk: false });
    const out: VisionHostMessage[] = [];
    await answerOnce(f.lib, ASK, (m) => out.push(m), noHooks);
    expect(out).toEqual([
      { type: "error", id: 1, stage: "projector", message: "the model rejected this vision projector" },
    ]);
    expect(f.log).toEqual(["load", `projector:${ASK.projectorPath}:256`, "release"]);
  });

  it("una carga fallida es un error de etapa «load» sin nada que soltar", async () => {
    const f = fakeLib({ loadThrows: "Failed to load model" });
    const out: VisionHostMessage[] = [];
    await answerOnce(f.lib, ASK, (m) => out.push(m), noHooks);
    expect(out).toEqual([{ type: "error", id: 1, stage: "load", message: "Failed to load model" }]);
    expect(f.log).toEqual(["load"]);
  });

  it("un fallo al contestar suelta proyector y modelo igualmente", async () => {
    const f = fakeLib({ completionThrows: "decode failed" });
    const out: VisionHostMessage[] = [];
    await answerOnce(f.lib, ASK, (m) => out.push(m), noHooks);
    expect(out.at(-1)).toEqual({ type: "error", id: 1, stage: "answer", message: "decode failed" });
    expect(f.log.slice(-2)).toEqual(["releaseMultimodal", "release"]);
  });

  it("parada antes del proyector: no contesta, entrega vacío y suelta", async () => {
    const f = fakeLib();
    const out: VisionHostMessage[] = [];
    await answerOnce(f.lib, ASK, (m) => out.push(m), { isStopped: () => true, onContext: () => undefined });
    expect(out).toEqual([{ type: "done", id: 1, text: "" }]);
    expect(f.log).toEqual(["load", "release"]);
  });

  it("F-2: mientras abre el modelo late con «alive», y deja de latir al acabar", async () => {
    let release!: () => void;
    const slowLoad = new Promise<void>((r) => (release = r));
    const f = fakeLib({});
    const realLoad = f.lib.loadModel.bind(f.lib);
    f.lib.loadModel = async (o) => {
      await slowLoad;
      return realLoad(o);
    };
    const out: VisionHostMessage[] = [];
    const onMessage = createVisionHost(async () => f.lib, (m) => out.push(m), 5);
    onMessage(ASK);
    // Windows agrupa los temporizadores cortos (granularidad de unos
    // 15,6 ms), así que en una espera fija de 30 ms solo caben dos
    // latidos de 5 ms. Se espera a la condición misma, con un tope
    // amplio, en vez de suponer cuántos ticks caben en un sueño fijo.
    const deadline = Date.now() + 2_000;
    while (
      out.filter((m) => m.type === "alive" && m.id === ASK.id).length < 3 &&
      Date.now() < deadline
    ) {
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(out.filter((m) => m.type === "alive" && m.id === ASK.id).length).toBeGreaterThanOrEqual(3);
    expect(out.some((m) => m.type === "loaded")).toBe(false);
    release();
    await new Promise((r) => setTimeout(r, 20));
    expect(out.some((m) => m.type === "done")).toBe(true);
    const n = out.filter((m) => m.type === "alive").length;
    await new Promise((r) => setTimeout(r, 30));
    expect(out.filter((m) => m.type === "alive").length).toBe(n);
  });

  it("el bucle: «stop» a mitad corta la generación y entrega el parcial; una segunda pregunta en curso se rechaza", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const f = fakeLib({ onCompletion: () => gate });
    const out: VisionHostMessage[] = [];
    const onMessage = createVisionHost(async () => f.lib, (m) => out.push(m));
    onMessage(ASK);
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    onMessage({ ...ASK, id: 2 });
    expect(out).toContainEqual({ type: "error", id: 2, stage: "load", message: "vision host busy" });
    onMessage({ type: "stop", id: 1 });
    release();
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(f.log).toContain("stop");
    expect(out.filter((m) => m.id === 1).at(-1)).toEqual({ type: "done", id: 1, text: "" });
    expect(f.log.slice(-2)).toEqual(["releaseMultimodal", "release"]);
  });
});

class FakeHost implements VisionHostHandle {
  posted: Record<string, unknown>[] = [];
  killed = false;
  private messageListener: ((m: Record<string, unknown>) => void) | null = null;
  private exitListener: ((code: number) => void) | null = null;
  constructor(private readonly script: (host: FakeHost, m: Record<string, unknown>) => void) {}
  postMessage(message: Record<string, unknown>): void {
    this.posted.push(message);
    this.script(this, message);
  }
  onMessage(listener: (m: Record<string, unknown>) => void): void {
    this.messageListener = listener;
  }
  onExit(listener: (code: number) => void): void {
    this.exitListener = listener;
  }
  kill(): void {
    this.killed = true;
  }
  deliver(message: Record<string, unknown>): void {
    queueMicrotask(() => this.messageListener?.(message));
  }
  exit(code: number): void {
    queueMicrotask(() => this.exitListener?.(code));
  }
}

const ANSWER_ARGS = {
  modelPath: ASK.modelPath,
  projectorPath: ASK.projectorPath,
  nCtx: 4096,
  imageMaxTokens: 256,
  system: ASK.system,
  question: ASK.question,
  imagePath: ASK.imagePath,
  nPredict: 384,
  temperature: 0.2,
  stop: PHOTO_STOP_SEQUENCES,
};

function managerWith(script: (host: FakeHost, m: Record<string, unknown>) => void, extra = {}) {
  const hosts: FakeHost[] = [];
  const manager = new VisionProcessManager({
    hostFactory: () => {
      const h = new FakeHost(script);
      hosts.push(h);
      return h;
    },
    ...extra,
  });
  return { manager, hosts };
}

describe("gestor del proceso de visión", () => {
  it("manda la pregunta entera, reenvía los tokens, resuelve con el texto y mata el proceso", async () => {
    const { manager, hosts } = managerWith((h, m) => {
      if (m.type !== "ask") return;
      h.deliver({ type: "loaded", id: m.id });
      h.deliver({ type: "token", id: m.id, text: "Un " });
      h.deliver({ type: "token", id: m.id, text: "gato." });
      h.deliver({ type: "done", id: m.id, text: "Un gato." });
    });
    const tokens: string[] = [];
    const text = await manager.answer({ ...ANSWER_ARGS, onToken: (t) => tokens.push(t) });
    expect(text).toBe("Un gato.");
    expect(tokens).toEqual(["Un ", "gato."]);
    expect(hosts).toHaveLength(1);
    expect(hosts[0].posted[0]).toMatchObject({
      type: "ask",
      modelPath: ASK.modelPath,
      projectorPath: ASK.projectorPath,
      imagePath: ASK.imagePath,
      question: ASK.question,
      nCtx: 4096,
      imageMaxTokens: 256,
      stop: [...PHOTO_STOP_SEQUENCES],
    });
    expect(hosts[0].killed).toBe(true);
    expect(manager.isBusy()).toBe(false);
  });

  it("isBusy durante la pregunta y una segunda a la vez se rechaza", async () => {
    let finish!: () => void;
    const { manager, hosts } = managerWith((h, m) => {
      if (m.type === "ask") finish = () => h.deliver({ type: "done", id: m.id, text: "ok" });
    });
    const p = manager.answer(ANSWER_ARGS);
    expect(manager.isBusy()).toBe(true);
    await expect(manager.answer(ANSWER_ARGS)).rejects.toBeInstanceOf(VisionHostError);
    finish();
    await expect(p).resolves.toBe("ok");
    expect(hosts).toHaveLength(1);
    expect(manager.isBusy()).toBe(false);
  });

  it("un error del anfitrión rechaza con su etapa y el proceso muere", async () => {
    const { manager, hosts } = managerWith((h, m) => {
      if (m.type === "ask") h.deliver({ type: "error", id: m.id, stage: "projector", message: "rejected" });
    });
    const err = await manager.answer(ANSWER_ARGS).catch((e) => e);
    expect(err).toBeInstanceOf(VisionHostError);
    expect((err as VisionHostError).stage).toBe("projector");
    expect(hosts[0].killed).toBe(true);
  });

  it("una caída del proceso rechaza como «crash»", async () => {
    const { manager } = managerWith((h, m) => {
      if (m.type === "ask") h.exit(134);
    });
    const err = await manager.answer(ANSWER_ARGS).catch((e) => e);
    expect((err as VisionHostError).stage).toBe("crash");
    expect(manager.isBusy()).toBe(false);
  });

  it("un anfitrión mudo se da por colgado, se mata y rechaza como «timeout»", async () => {
    const { manager, hosts } = managerWith(() => undefined, { idleTimeoutMs: 20 });
    const err = await manager.answer(ANSWER_ARGS).catch((e) => e);
    expect((err as VisionHostError).stage).toBe("timeout");
    expect(hosts[0].killed).toBe(true);
  });

  it("F-2: un anfitrión que late mientras carga no se da por colgado; el tope total sí lo corta", async () => {
    // Late cada 5 ms con un plazo de silencio de 20: sigue vivo pasado el plazo.
    const timers: ReturnType<typeof setInterval>[] = [];
    const { manager, hosts } = managerWith(
      (h, m) => {
        if (m.type === "ask") {
          timers.push(setInterval(() => h.deliver({ type: "alive", id: m.id }), 5));
          setTimeout(() => h.deliver({ type: "done", id: m.id, text: "Un gato." }), 60);
        }
      },
      { idleTimeoutMs: 20 },
    );
    expect(await manager.answer(ANSWER_ARGS)).toBe("Un gato.");
    timers.forEach(clearInterval);
    const late = managerWith(
      (h, m) => {
        if (m.type === "ask") timers.push(setInterval(() => h.deliver({ type: "alive", id: m.id }), 5));
      },
      { idleTimeoutMs: 20, maxMs: 60 },
    );
    const err = await late.manager.answer(ANSWER_ARGS).catch((e) => e);
    timers.forEach(clearInterval);
    expect((err as VisionHostError).stage).toBe("timeout");
    expect(late.hosts[0].killed).toBe(true);
    expect(hosts[0].killed).toBe(true);
  });

  it("H-2: la parada manda «stop» y resuelve con el parcial que el anfitrión entrega", async () => {
    const ac = new AbortController();
    const { manager, hosts } = managerWith((h, m) => {
      if (m.type === "ask") {
        h.deliver({ type: "token", id: m.id, text: "Un " });
        queueMicrotask(() => queueMicrotask(() => ac.abort()));
      }
      if (m.type === "stop") h.deliver({ type: "done", id: m.id, text: "Un " });
    });
    const text = await manager.answer({ ...ANSWER_ARGS, signal: ac.signal });
    expect(text).toBe("Un ");
    expect(hosts[0].posted.map((m) => m.type)).toEqual(["ask", "stop"]);
    expect(hosts[0].killed).toBe(true);
  });

  it("H-2: si el anfitrión no contesta a la parada, se mata y resuelve con lo escrito", async () => {
    const ac = new AbortController();
    const { manager, hosts } = managerWith(
      (h, m) => {
        if (m.type === "ask") {
          h.deliver({ type: "token", id: m.id, text: "Medio" });
          queueMicrotask(() => queueMicrotask(() => ac.abort()));
        }
      },
      { stopGraceMs: 20 },
    );
    const text = await manager.answer({ ...ANSWER_ARGS, signal: ac.signal });
    expect(text).toBe("Medio");
    expect(hosts[0].killed).toBe(true);
  });

  it("H-2: con la señal ya parada al llamar, el «stop» sale tras la pregunta", async () => {
    const ac = new AbortController();
    ac.abort();
    const { manager, hosts } = managerWith((h, m) => {
      if (m.type === "stop") h.deliver({ type: "done", id: m.id, text: "" });
    });
    await expect(manager.answer({ ...ANSWER_ARGS, signal: ac.signal })).resolves.toBe("");
    expect(hosts[0].posted.map((m) => m.type)).toEqual(["ask", "stop"]);
  });

  it("los mensajes de otra pregunta se ignoran", async () => {
    const { manager } = managerWith((h, m) => {
      if (m.type !== "ask") return;
      h.deliver({ type: "done", id: 999, text: "ajeno" });
      h.deliver({ type: "done", id: m.id, text: "propio" });
    });
    await expect(manager.answer(ANSWER_ARGS)).resolves.toBe("propio");
  });
});

describe("núcleo del anfitrión con la librería de verdad", () => {
  it("@fugood/llama.node carga en Node y un modelo que no existe es un error de etapa «load»", async () => {
    const name = "@fugood/llama.node";
    const lib = (await import(/* @vite-ignore */ name)) as unknown as LlamaNodeModule;
    const out: VisionHostMessage[] = [];
    await answerOnce(lib, { ...ASK, modelPath: "/no/existe/modelo.gguf" }, (m) => out.push(m), noHooks);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ type: "error", id: 1, stage: "load" });
  }, 60_000);
});
