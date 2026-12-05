/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * executor.test.ts — el motor de ejecución de planes.
 *
 * Escrita de cero en la auditoría n.º 3 de Claude a PC (F-01), desde
 * la letra de `executor.ts`. Reúne en un solo fichero lo que antes
 * vivía en tres (la batería general, la de la señal del turno §3.4 y
 * la de la ventana cargada de la 0.1.102). El motor y la recuperación
 * van sustituidos por un doble con estado: qué modelo está residente,
 * con qué ventana, si el GGUF trae plantilla y qué devuelve cada
 * generación.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RetrievedChunk } from "../rag/retrieve.types.js";
import type { ConversationHistory } from "../rag/pure.js";
import { estimateTokens } from "../agent/loop/contextBudget.js";

// ------------------------------------------------------------------ doble del motor
const motor = vi.hoisted(() => ({
  residente: null as string | null,
  nCtx: undefined as number | undefined,
  plantilla: false,
  cargaFalla: new Set<string>(),
  cargaMs: 0,
  respuestas: [] as Array<string | ((p: Record<string, unknown>) => Promise<string> | string)>,
  llamadas: [] as Array<Record<string, unknown>>,
  cargas: [] as string[],
}));

vi.mock("../inference/LlamaEngine.js", () => ({
  llamaEngine: {
    getModelInfo: () => (motor.residente ? { filename: motor.residente, nCtx: motor.nCtx } : null),
    hasEmbeddedChatTemplate: () => motor.plantilla,
    load: vi.fn(async (filename: string) => {
      motor.cargas.push(filename);
      if (motor.cargaMs > 0) await new Promise((r) => setTimeout(r, motor.cargaMs));
      if (motor.cargaFalla.has(filename)) throw new Error(`no cabe ${filename}`);
      motor.residente = filename;
    }),
    generate: vi.fn(async (params: Record<string, unknown>) => {
      motor.llamadas.push(params);
      const siguiente = motor.respuestas.shift() ?? "respuesta";
      const texto = typeof siguiente === "function" ? await siguiente(params) : siguiente;
      const onToken = params.onToken as ((s: string) => void) | undefined;
      if (texto && onToken) onToken(texto);
      return texto;
    }),
  },
}));

const recuperacion = vi.hoisted(() => ({ trozos: [] as unknown[], consultas: [] as string[], alTerminar: null as null | (() => void) }));
vi.mock("../rag/retrieve.js", () => ({
  retrieve: vi.fn(async (q: string) => {
    recuperacion.consultas.push(q);
    recuperacion.alTerminar?.();
    return recuperacion.trozos;
  }),
}));

import { llamaEngine } from "../inference/LlamaEngine.js";
import { executeRoutingPlan, type ExecutableModel } from "./executor.js";
import type { RoutingPlan, RoutingStep } from "./router.js";

// ------------------------------------------------------------------ utilidades
const MODELOS: Record<string, ExecutableModel> = {
  plano: { id: "plano", filename: "plano.gguf" },
  conPlantilla: { id: "conPlantilla", filename: "con-plantilla.gguf", usesChatTemplate: true },
  siTrae: { id: "siTrae", filename: "si-trae.gguf", usesChatTemplate: "if-embedded" },
  razonador: { id: "razonador", filename: "razonador.gguf", minGenerationTokens: 2048 },
  verificador: { id: "verificador", filename: "verificador.gguf" },
  catalogo4k: { id: "catalogo4k", filename: "catalogo4k.gguf", usesChatTemplate: true, defaultNCtx: 4096 },
};
const resolver = (id: string) => MODELOS[id];

function plan(...pasos: Array<Omit<RoutingStep, "id">>): RoutingPlan {
  return {
    steps: pasos.map((p, i) => ({ ...p, id: `${p.type}-${i}` })),
    selectedModelIds: [...new Set(pasos.map((p) => p.modelId).filter(Boolean) as string[])],
    estimatedCost: { modelSwitches: 0 },
    fallbackPolicy: "use-default",
    reasonCodes: [],
  };
}
const generar = (modelId = "plano", extra: Partial<RoutingStep> = {}): Omit<RoutingStep, "id"> => ({ type: "generate", modelId, required: true, ...extra });
const recuperar: Omit<RoutingStep, "id"> = { type: "retrieve", required: false };
const verificar = (modelId = "verificador"): Omit<RoutingStep, "id"> => ({ type: "verify", modelId, required: false, maxTokens: 200 });

function trozo(n: number, extra: Partial<RetrievedChunk> = {}): RetrievedChunk {
  return { chunkId: `t${n}`, docId: `d${n}`, title: `Fuente ${n}`, body: `El cuerpo de la fuente ${n} dice algo concreto.`, score: 0.9, matchType: "semantic", ...extra } as RetrievedChunk;
}

const ultimaGeneracion = () => motor.llamadas[motor.llamadas.length - 1];

beforeEach(() => {
  motor.residente = null;
  motor.nCtx = undefined;
  motor.plantilla = false;
  motor.cargaFalla = new Set();
  motor.cargaMs = 0;
  motor.respuestas = [];
  motor.llamadas = [];
  motor.cargas = [];
  recuperacion.trozos = [];
  recuperacion.consultas = [];
  recuperacion.alTerminar = null;
  vi.mocked(llamaEngine.load).mockClear();
  vi.mocked(llamaEngine.generate).mockClear();
});

// ------------------------------------------------------------------ generación
describe("executeRoutingPlan · el paso de generar", () => {
  it("carga el modelo del paso, genera y devuelve el texto", async () => {
    motor.respuestas = ["Hola, ¿en qué te ayudo?"];
    const r = await executeRoutingPlan(plan(generar("plano")), { query: "hola" }, resolver);
    expect(motor.cargas).toEqual(["plano.gguf"]);
    expect(r).toMatchObject({ answer: "Hola, ¿en qué te ayudo?", stepsExecuted: 1, stopped: false, timedOut: false, warnings: [] });
  });

  it("los tokens llegan al onToken del llamante", async () => {
    motor.respuestas = ["trozo"];
    const piezas: string[] = [];
    await executeRoutingPlan(plan(generar()), { query: "x" }, resolver, { onToken: (p) => piezas.push(p) });
    expect(piezas).toEqual(["trozo"]);
  });

  it("el presupuesto es el mayor entre el del paso (512 por defecto) y el piso del modelo", async () => {
    await executeRoutingPlan(plan(generar("razonador")), { query: "x" }, resolver);
    expect(ultimaGeneracion().nPredict).toBe(2048);
    await executeRoutingPlan(plan(generar("razonador", { maxTokens: 3000 })), { query: "x" }, resolver);
    expect(ultimaGeneracion().nPredict).toBe(3000);
    await executeRoutingPlan(plan(generar("plano")), { query: "x" }, resolver);
    expect(ultimaGeneracion().nPredict).toBe(512);
  });

  it("sin fuentes el muestreo es de charla; con fuentes, factual", async () => {
    await executeRoutingPlan(plan(generar()), { query: "x" }, resolver);
    expect(ultimaGeneracion().samplingPreset).toBe("chat");
    recuperacion.trozos = [trozo(1)];
    await executeRoutingPlan(plan(recuperar, generar()), { query: "x" }, resolver);
    expect(ultimaGeneracion().samplingPreset).toBe("factual");
  });

  it("el timeout del paso viaja al motor, y sin él la red generosa de 120 s", async () => {
    await executeRoutingPlan(plan(generar("plano", { timeoutMs: 7000 })), { query: "x" }, resolver);
    expect(ultimaGeneracion().timeoutMs).toBe(7000);
    await executeRoutingPlan(plan(generar()), { query: "x" }, resolver);
    expect(ultimaGeneracion().timeoutMs).toBe(120_000);
  });

  it("si el motor avisa del tiempo agotado, el resultado lo marca", async () => {
    motor.respuestas = [(p) => {
      (p.onTimeout as () => void)();
      return "parcial";
    }];
    const r = await executeRoutingPlan(plan(generar()), { query: "x" }, resolver);
    expect(r.timedOut).toBe(true);
    expect(r.answer).toBe("parcial");
  });
});

describe("executeRoutingPlan · formato del prompt", () => {
  it("sin plantilla declarada: prompt de texto plano", async () => {
    const r = await executeRoutingPlan(plan(generar("plano")), { query: "¿qué es la fiebre?" }, resolver);
    expect(typeof ultimaGeneracion().prompt).toBe("string");
    expect(ultimaGeneracion().messages).toBeUndefined();
    expect(r.promptFormat).toBe("plain");
  });

  it("con plantilla declarada: lista de mensajes por papeles", async () => {
    const r = await executeRoutingPlan(plan(generar("conPlantilla")), { query: "¿qué es la fiebre?" }, resolver);
    const msgs = ultimaGeneracion().messages as Array<{ role: string; content: string }>;
    expect(Array.isArray(msgs)).toBe(true);
    expect(msgs[msgs.length - 1].role).toBe("user");
    expect(ultimaGeneracion().prompt).toBeUndefined();
    expect(r.promptFormat).toBe("chat-template");
  });

  it("«if-embedded» usa la plantilla solo si el GGUF la trae", async () => {
    motor.plantilla = true;
    expect((await executeRoutingPlan(plan(generar("siTrae")), { query: "x" }, resolver)).promptFormat).toBe("chat-template");
    motor.plantilla = false;
    motor.residente = null;
    expect((await executeRoutingPlan(plan(generar("siTrae")), { query: "x" }, resolver)).promptFormat).toBe("plain");
  });

  it("las banderas explícitas no miran el GGUF", async () => {
    motor.plantilla = true;
    expect((await executeRoutingPlan(plan(generar("plano")), { query: "x" }, resolver)).promptFormat).toBe("plain");
  });

  it("el presupuesto de ensamblado es la ventana CARGADA y no la del catálogo (0.1.102)", async () => {
    // El modelo queda cargado a 1024 aunque el catálogo diga 4096: el
    // prompt entero, con historia larga y fuentes, ha de caber en 1024.
    motor.residente = "catalogo4k.gguf";
    motor.nCtx = 1024;
    recuperacion.trozos = [1, 2, 3, 4].map((n) => trozo(n, { body: "Texto de relleno. ".repeat(120) }));
    const historia: ConversationHistory = {
      summary: "Resumen de lo hablado antes. ".repeat(40),
      turns: Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? ("assistant" as const) : ("user" as const), text: "Mensaje largo de la conversación anterior. ".repeat(20) })),
    };
    await executeRoutingPlan(plan(recuperar, generar("catalogo4k", { maxTokens: 256 })), { query: "¿y entonces?", history: historia }, resolver);
    const msgs = ultimaGeneracion().messages as Array<{ content: string }>;
    const total = msgs.reduce((s, m) => s + estimateTokens(m.content), 0);
    expect(total + 256).toBeLessThanOrEqual(1024);
  });
});

// ------------------------------------------------------------------ recuperación
describe("executeRoutingPlan · el paso de recuperar", () => {
  it("sus trozos van a las citas y al prompt", async () => {
    recuperacion.trozos = [trozo(1), trozo(2)];
    const r = await executeRoutingPlan(plan(recuperar, generar()), { query: "¿qué dice la fuente?" }, resolver);
    expect(r.citations.map((c) => c.chunkId)).toEqual(["t1", "t2"]);
    expect(String(ultimaGeneracion().prompt)).toContain("Fuente 1");
    expect(r.stepsExecuted).toBe(2);
  });

  it("retrievalAttempted es cierto solo si un paso de recuperar corrió", async () => {
    expect((await executeRoutingPlan(plan(recuperar, generar()), { query: "x" }, resolver)).retrievalAttempted).toBe(true);
    expect((await executeRoutingPlan(plan(generar()), { query: "x" }, resolver)).retrievalAttempted).toBe(false);
  });

  it("la búsqueda ve la conversación, pero la generación recibe la pregunta tal cual (R-03)", async () => {
    const historia: ConversationHistory = {
      turns: [
        { role: "user", text: "¿Dónde es la reunión del comité de vecinos?" },
        { role: "assistant", text: "En el centro cívico." },
      ],
    };
    await executeRoutingPlan(plan(recuperar, generar("conPlantilla")), { query: "¿En qué sala?", history: historia }, resolver);
    expect(recuperacion.consultas[0]).not.toBe("¿En qué sala?");
    const msgs = ultimaGeneracion().messages as Array<{ role: string; content: string }>;
    expect(msgs[msgs.length - 1].content).toContain("¿En qué sala?");
  });
});

// ------------------------------------------------------------------ modelos y residencia
describe("executeRoutingPlan · carga, cambios y residencia", () => {
  it("cuenta un cambio solo cuando el modelo del paso difiere del cargado en este plan", async () => {
    recuperacion.trozos = [trozo(1)];
    motor.respuestas = ["La fuente dice algo [1].", "SUPPORTED: coincide."];
    const r = await executeRoutingPlan(plan(recuperar, generar("plano"), verificar("verificador")), { query: "x" }, resolver);
    expect(motor.cargas).toEqual(["plano.gguf", "verificador.gguf"]);
    expect(r.modelSwitches).toBe(1);
  });

  it("dos pasos con el mismo modelo no lo recargan", async () => {
    recuperacion.trozos = [trozo(1)];
    motor.respuestas = ["Respuesta.", "SUPPORTED."];
    const r = await executeRoutingPlan(plan(recuperar, generar("plano"), verificar("plano")), { query: "x" }, resolver);
    expect(motor.cargas).toEqual(["plano.gguf"]);
    expect(r.modelSwitches).toBe(0);
  });

  it("arranque en frío: residencia «cold», carga medida y sin cambio entre mensajes", async () => {
    const r = await executeRoutingPlan(plan(generar("plano")), { query: "x" }, resolver);
    expect(r.modelResidency).toBe("cold");
    expect(r.modelLoadMs).toBeGreaterThanOrEqual(0);
    expect(r.crossMessageModelSwitch).toBe(false);
  });

  it("modelo ya residente: «resident», no se llama a load() y la carga cuenta 0", async () => {
    motor.residente = "plano.gguf";
    const r = await executeRoutingPlan(plan(generar("plano")), { query: "x" }, resolver);
    expect(llamaEngine.load).not.toHaveBeenCalled();
    expect(r).toMatchObject({ modelResidency: "resident", modelLoadMs: 0, crossMessageModelSwitch: false });
  });

  it("otro modelo residente: «switched» y cambio entre mensajes", async () => {
    motor.residente = "con-plantilla.gguf";
    const r = await executeRoutingPlan(plan(generar("plano")), { query: "x" }, resolver);
    expect(motor.cargas).toEqual(["plano.gguf"]);
    expect(r).toMatchObject({ modelResidency: "switched", crossMessageModelSwitch: true });
  });

  it("una carga que falla se declara (aviso), no lanza, y no inventa un cambio de residencia", async () => {
    motor.residente = "con-plantilla.gguf";
    motor.cargaFalla.add("plano.gguf");
    const r = await executeRoutingPlan(plan(generar("plano")), { query: "x" }, resolver);
    expect(r.warnings).toEqual(["model-unavailable:plano", "generate-step-failed-no-model"]);
    expect(r.crossMessageModelSwitch).toBe(false);
    expect(motor.residente).toBe("con-plantilla.gguf");
  });

  it("un paso requerido sin modelo resoluble cierra con aviso, sin lanzar", async () => {
    const r = await executeRoutingPlan(plan(generar("fantasma")), { query: "x" }, resolver);
    expect(r.answer).toBe("");
    expect(r.warnings).toEqual(["model-unavailable:fantasma", "generate-step-failed-no-model"]);
  });

  it("un paso opcional sin modelo se salta y el plan sigue", async () => {
    motor.respuestas = ["del segundo"];
    const r = await executeRoutingPlan(plan(generar("fantasma", { required: false }), generar("plano")), { query: "x" }, resolver);
    expect(r.answer).toBe("del segundo");
    expect(r.warnings).toEqual(["model-unavailable:fantasma"]);
  });

  it("onModelLoading avisa antes de una carga fría y calla con el modelo residente", async () => {
    const avisos: string[] = [];
    await executeRoutingPlan(plan(generar("plano")), { query: "x" }, resolver, { onModelLoading: () => avisos.push("carga") });
    expect(avisos).toEqual(["carga"]);
    await executeRoutingPlan(plan(generar("plano")), { query: "x" }, resolver, { onModelLoading: () => avisos.push("carga") });
    expect(avisos).toEqual(["carga"]);
  });

  it("un tipo de paso que el plan aún no produce no se ignora en silencio", async () => {
    const r = await executeRoutingPlan(plan({ type: "synthesize", required: false }, generar()), { query: "x" }, resolver);
    expect(r.warnings).toContain("unhandled-step-type:synthesize");
  });
});

describe("executeRoutingPlan · tiempos de la generación", () => {
  it("el ttft no incluye la carga del modelo", async () => {
    motor.cargaMs = 60;
    motor.respuestas = ["rápido"];
    const r = await executeRoutingPlan(plan(generar()), { query: "x" }, resolver);
    expect(r.modelLoadMs!).toBeGreaterThanOrEqual(50);
    expect(r.ttftMs!).toBeLessThan(50);
  });

  it("la latencia de generación es lo que va desde el primer token hasta el final", async () => {
    motor.respuestas = [async (p) => {
      (p.onToken as (s: string) => void)("a");
      await new Promise((r) => setTimeout(r, 40));
      return "";
    }];
    const r = await executeRoutingPlan(plan(generar()), { query: "x" }, resolver);
    expect(r.generationLatencyMs!).toBeGreaterThanOrEqual(30);
    expect(r.ttftMs!).toBeLessThan(30);
  });

  it("sin paso de generar los tiempos quedan sin medir (undefined, nunca 0)", async () => {
    const r = await executeRoutingPlan(plan(recuperar), { query: "x" }, resolver);
    expect(r.modelResidency).toBeUndefined();
    expect(r.ttftMs).toBeUndefined();
    expect(r.generationLatencyMs).toBeUndefined();
    expect(r.modelLoadMs).toBeUndefined();
  });
});

// ------------------------------------------------------------------ verificación
describe("executeRoutingPlan · el paso de verificar", () => {
  it("sin evidencia recuperada, la verificación es not_applicable y no llama al verificador", async () => {
    motor.respuestas = ["Respuesta sin fuentes."];
    const r = await executeRoutingPlan(plan(recuperar, generar(), verificar()), { query: "x" }, resolver);
    expect(r.verification).toEqual({ status: "not_applicable" });
    expect(motor.cargas).not.toContain("verificador.gguf");
  });

  it.each([
    ["SUPPORTED: la evidencia lo dice.", "passed"],
    ["UNSUPPORTED: no aparece.", "failed"],
    ["PARTIAL: solo una parte.", "uncertain"],
  ])("«%s» se lee como %s, con su nota", async (veredicto, estado) => {
    recuperacion.trozos = [trozo(1)];
    motor.respuestas = ["Respuesta [1].", veredicto];
    const r = await executeRoutingPlan(plan(recuperar, generar(), verificar()), { query: "x" }, resolver);
    expect(r.verification).toEqual({ status: estado, note: veredicto });
  });

  it("sin plantilla el veredicto se pide con prompt; con plantilla, con mensajes", async () => {
    recuperacion.trozos = [trozo(1)];
    motor.respuestas = ["R.", "SUPPORTED."];
    await executeRoutingPlan(plan(recuperar, generar(), verificar()), { query: "x" }, resolver);
    expect(String(ultimaGeneracion().prompt)).toContain("Verdict:");
    motor.plantilla = true;
    motor.residente = null;
    motor.respuestas = ["R.", "SUPPORTED."];
    await executeRoutingPlan(plan(recuperar, generar(), verificar()), { query: "x" }, resolver);
    const msgs = ultimaGeneracion().messages as Array<{ role: string }>;
    expect(msgs.map((m) => m.role)).toEqual(["system", "user"]);
  });

  it("un formato inválido se repara una vez y el reparo se acepta", async () => {
    recuperacion.trozos = [trozo(1)];
    motor.respuestas = ["R.", "Creo que sí.", "SUPPORTED: ahora sí."];
    const r = await executeRoutingPlan(plan(recuperar, generar(), verificar()), { query: "x" }, resolver);
    expect(r.verification.status).toBe("passed");
    expect(motor.llamadas).toHaveLength(3);
    expect(String(motor.llamadas[2].prompt)).toContain("failed validation");
  });

  it("dos formatos inválidos: incierto, y nunca más de dos intentos", async () => {
    recuperacion.trozos = [trozo(1)];
    motor.respuestas = ["R.", "mmm", "tampoco"];
    const r = await executeRoutingPlan(plan(recuperar, generar(), verificar()), { query: "x" }, resolver);
    expect(r.verification).toEqual({ status: "uncertain", note: "verifier output failed validation twice" });
    expect(motor.llamadas).toHaveLength(3);
  });

  it("un PARTIAL legítimo no se repara", async () => {
    recuperacion.trozos = [trozo(1)];
    motor.respuestas = ["R.", "PARTIAL: falta la dosis."];
    await executeRoutingPlan(plan(recuperar, generar(), verificar()), { query: "x" }, resolver);
    expect(motor.llamadas).toHaveLength(2);
  });
});

// ------------------------------------------------------------------ parada (§3.4)
describe("executeRoutingPlan · la parada y la señal del turno (§3.4)", () => {
  it("con la parada ya pedida no corre ningún paso ni inventa tiempos", async () => {
    const r = await executeRoutingPlan(plan(recuperar, generar()), { query: "x" }, resolver, { shouldStop: () => true });
    expect(r).toMatchObject({ stopped: true, stepsExecuted: 0, answer: "" });
    expect(r.ttftMs).toBeUndefined();
    expect(llamaEngine.generate).not.toHaveBeenCalled();
  });

  it.each(["plano", "conPlantilla"])("la señal del turno llega a la generación (%s)", async (modelo) => {
    const ctrl = new AbortController();
    await executeRoutingPlan(plan(generar(modelo)), { query: "x" }, resolver, { signal: () => ctrl.signal });
    expect(ultimaGeneracion().signal).toBe(ctrl.signal);
  });

  it("parada a mitad de la escritura: asienta el parcial con su marca", async () => {
    let parar = false;
    motor.respuestas = [() => {
      parar = true;
      return "media respues";
    }];
    const r = await executeRoutingPlan(plan(generar()), { query: "x" }, resolver, { shouldStop: () => parar });
    expect(r).toMatchObject({ answer: "media respues", stopped: true });
  });

  it("parada durante la carga: la generación ni se intenta", async () => {
    let parar = false;
    vi.mocked(llamaEngine.load).mockImplementationOnce(async (f: string) => {
      parar = true;
      motor.residente = f;
    });
    const r = await executeRoutingPlan(plan(generar()), { query: "x" }, resolver, { shouldStop: () => parar });
    expect(r.stopped).toBe(true);
    expect(llamaEngine.generate).not.toHaveBeenCalled();
  });

  it("parada durante la recuperación, siendo el último paso: deja su marca", async () => {
    let parar = false;
    recuperacion.alTerminar = () => {
      parar = true;
    };
    const r = await executeRoutingPlan(plan(recuperar), { query: "x" }, resolver, { shouldStop: () => parar });
    expect(r).toMatchObject({ stopped: true, retrievalAttempted: true, stepsExecuted: 1 });
  });

  it("parada durante el veredicto: la llamada llevaba la señal y el turno queda parado", async () => {
    const ctrl = new AbortController();
    let parar = false;
    recuperacion.trozos = [trozo(1)];
    motor.respuestas = ["R [1].", () => {
      parar = true;
      return "SUPPORTED.";
    }];
    const r = await executeRoutingPlan(plan(recuperar, generar(), verificar()), { query: "x" }, resolver, { shouldStop: () => parar, signal: () => ctrl.signal });
    expect(ultimaGeneracion().signal).toBe(ctrl.signal);
    expect(r.stopped).toBe(true);
  });

  it("parada durante el reparo: el reparo llevaba la señal y no hay una cuarta llamada", async () => {
    const ctrl = new AbortController();
    let parar = false;
    recuperacion.trozos = [trozo(1)];
    motor.respuestas = ["R [1].", "sin formato", () => {
      parar = true;
      return "también sin formato";
    }];
    const r = await executeRoutingPlan(plan(recuperar, generar(), verificar()), { query: "x" }, resolver, { shouldStop: () => parar, signal: () => ctrl.signal });
    expect(motor.llamadas).toHaveLength(3);
    expect(motor.llamadas[2].signal).toBe(ctrl.signal);
    expect(r).toMatchObject({ stopped: true, verification: { status: "uncertain" } });
  });

  it("onStepStart se anuncia en cada paso, en orden", async () => {
    const vistos: string[] = [];
    await executeRoutingPlan(plan(recuperar, generar()), { query: "x" }, resolver, { onStepStart: (s) => vistos.push(s.id) });
    expect(vistos).toEqual(["retrieve-0", "generate-1"]);
  });
});
