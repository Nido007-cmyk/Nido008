/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * visionHostCore.ts — lo que el anfitrión de visión hace con
 * una pregunta, separado del proceso para que la batería lo
 * conduzca con una librería falsa.
 *
 * Una pregunta es una carga entera y una suelta entera: el
 * modelo de fotos (o el de chat con su proyector) se carga
 * con el contexto que el gestor calculó, se le adjunta el
 * proyector, contesta con la imagen delante del texto en el
 * último mensaje del usuario (la forma del móvil) y se suelta
 * todo en el finally, haya salido bien, mal o parado. Entre
 * preguntas el proceso no retiene ningún modelo.
 *
 * El motor es llama.cpp multimodal (mtmd) a través de
 * @fugood/llama.node 1.8.0, el gemelo de escritorio de
 * llama.rn, que es el que usa el móvil. Corre en CPU: el
 * paquete que viaja es la variante por defecto de cada
 * plataforma.
 */

/** Lo que el gestor manda para una pregunta. */
export interface VisionAsk {
  type: "ask";
  id: number;
  modelPath: string;
  projectorPath: string;
  nCtx: number;
  imageMaxTokens: number;
  system: string;
  question: string;
  imagePath: string;
  nPredict: number;
  temperature: number;
  stop: string[];
}

/** Lo que el anfitrión devuelve. */
export type VisionHostMessage =
  | { type: "loaded"; id: number }
  | { type: "alive"; id: number }
  | { type: "token"; id: number; text: string }
  | { type: "done"; id: number; text: string }
  | { type: "error"; id: number; stage: "load" | "projector" | "answer"; message: string };

/** La parte de @fugood/llama.node que el anfitrión usa. */
export interface LlamaNodeContext {
  initMultimodal(options: {
    path: string;
    use_gpu?: boolean;
    image_max_tokens?: number;
  }): boolean | Promise<boolean>;
  completion(
    options: Record<string, unknown>,
    callback?: (token: { token: string }) => void,
  ): Promise<{ text: string }>;
  stopCompletion(): void;
  releaseMultimodal(): void | Promise<void>;
  release(): Promise<void>;
}

export interface LlamaNodeModule {
  loadModel(options: Record<string, unknown>): Promise<LlamaNodeContext>;
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Los mensajes nativos: la imagen delante del texto en el turno del usuario. */
export function visionMessages(ask: Pick<VisionAsk, "system" | "question" | "imagePath">): unknown[] {
  return [
    { role: "system", content: ask.system },
    {
      role: "user",
      content: [
        { type: "image_url", image_url: { url: ask.imagePath } },
        { type: "text", text: ask.question },
      ],
    },
  ];
}

/**
 * Contesta una pregunta y suelta el modelo. `isStopped` lo
 * consulta entre etapas; `onContext` entrega el contexto vivo
 * para que una parada a mitad pueda llamar a stopCompletion.
 */
export async function answerOnce(
  lib: LlamaNodeModule,
  ask: VisionAsk,
  post: (message: VisionHostMessage) => void,
  hooks: {
    isStopped: () => boolean;
    onContext: (ctx: LlamaNodeContext | null) => void;
  },
): Promise<void> {
  let ctx: LlamaNodeContext | null = null;
  let projectorOn = false;
  let stage: "load" | "projector" | "answer" = "load";
  try {
    ctx = await lib.loadModel({
      model: ask.modelPath,
      n_ctx: ask.nCtx,
      n_gpu_layers: 0,
      use_mmap: true,
    });
    hooks.onContext(ctx);
    if (hooks.isStopped()) {
      post({ type: "done", id: ask.id, text: "" });
      return;
    }
    stage = "projector";
    const ok = await ctx.initMultimodal({
      path: ask.projectorPath,
      use_gpu: false,
      image_max_tokens: ask.imageMaxTokens,
    });
    if (!ok) throw new Error("the model rejected this vision projector");
    projectorOn = true;
    post({ type: "loaded", id: ask.id });
    if (hooks.isStopped()) {
      post({ type: "done", id: ask.id, text: "" });
      return;
    }
    stage = "answer";
    let written = "";
    const result = await ctx.completion(
      {
        messages: visionMessages(ask),
        jinja: true,
        enable_thinking: false,
        n_predict: ask.nPredict,
        temperature: ask.temperature,
        stop: ask.stop,
      },
      (token) => {
        if (typeof token?.token !== "string" || token.token === "") return;
        written += token.token;
        post({ type: "token", id: ask.id, text: token.token });
      },
    );
    post({ type: "done", id: ask.id, text: typeof result?.text === "string" ? result.text : written });
  } catch (err) {
    post({ type: "error", id: ask.id, stage, message: messageOf(err) });
  } finally {
    hooks.onContext(null);
    if (ctx) {
      if (projectorOn) {
        try {
          await ctx.releaseMultimodal();
        } catch {
          // la suelta del contexto entero la cubre
        }
      }
      try {
        await ctx.release();
      } catch {
        // el gestor recicla el proceso si la memoria no vuelve
      }
    }
  }
}

/**
 * El bucle del anfitrión: una pregunta cada vez. Una pregunta
 * que llega con otra en curso se rechaza (el gestor ya
 * serializa; esto es la red).
 */
/**
 * Cada cuánto el anfitrión dice «sigo vivo» mientras trabaja. Sospecha
 * F-2 de la caza de la casa (2026-12-16), confirmada en el diseño: entre
 * la pregunta y «loaded» (abrir el modelo y el proyector) y entre
 * «loaded» y el primer token (codificar la foto) no salía ningún
 * mensaje, y en una computadora lenta sin tarjeta gráfica esas fases
 * pueden pasar de los 180 s del gestor, que mataba como colgada una
 * pregunta que seguía trabajando. El latido sale del bucle de eventos,
 * que el motor deja libre mientras trabaja en su hilo nativo.
 */
export const VISION_ALIVE_MS = 15_000;

export function createVisionHost(
  loadLib: () => Promise<LlamaNodeModule>,
  post: (message: VisionHostMessage) => void,
  aliveMs: number = VISION_ALIVE_MS,
): (message: unknown) => void {
  let current: { id: number; stopped: boolean; ctx: LlamaNodeContext | null } | null = null;
  return (raw) => {
    const message = raw as { type?: string; id?: number } | null;
    if (!message || typeof message !== "object") return;
    if (message.type === "stop") {
      if (current && current.id === message.id) {
        current.stopped = true;
        try {
          current.ctx?.stopCompletion();
        } catch {
          // sin generación viva que parar
        }
      }
      return;
    }
    if (message.type !== "ask") return;
    const ask = message as VisionAsk;
    if (current) {
      post({ type: "error", id: ask.id, stage: "load", message: "vision host busy" });
      return;
    }
    const job = { id: ask.id, stopped: false, ctx: null as LlamaNodeContext | null };
    current = job;
    const alive = setInterval(() => post({ type: "alive", id: ask.id }), aliveMs);
    void (async () => {
      try {
        const lib = await loadLib();
        await answerOnce(lib, ask, post, {
          isStopped: () => job.stopped,
          onContext: (ctx) => {
            job.ctx = ctx;
          },
        });
      } catch (err) {
        post({ type: "error", id: ask.id, stage: "load", message: messageOf(err) });
      } finally {
        clearInterval(alive);
        current = null;
      }
    })();
  };
}
