/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * router.test.ts — la política de enrutado (`planRoute`).
 *
 * Escrita de cero en la auditoría n.º 3 de Claude a PC (F-01), desde
 * la letra de `router.ts`: la tabla de preferencia de papel, la
 * degradación a lo encendido, la recuperación por clase de tarea, la
 * verificación con verificador distinto, los techos de tokens (saludo
 * y bajo consumo) y el coste en cambios de modelo.
 */
import { describe, expect, it } from "vitest";
import type { ModelProfile } from "./profiles.js";
import type { ModelRole, RoutingPreset, TaskType } from "./types.js";
import { planRoute, type RoutingContext } from "./router.js";

function perfil(role: ModelRole, modelId: string, enabled = true): ModelProfile {
  return { role, modelId, enabled, userOverride: false, compatibilityStatus: "green" };
}

const TRES = [perfil("fast", "m-rapido"), perfil("general", "m-general"), perfil("reasoning", "m-razona")];

function contexto(over: Partial<RoutingContext> & { taskType?: TaskType; preset?: RoutingPreset } = {}): RoutingContext {
  return {
    taskType: "chat",
    query: "una consulta cualquiera",
    hasLocalKnowledgeBase: true,
    retrievalAvailable: true,
    availableModels: TRES,
    preset: "balanced",
    budget: { maxTokens: 512, allowVerification: true, allowRetrieval: true },
    ...over,
  };
}

const motivos = (p: { reasonCodes: string[] }) => new Set(p.reasonCodes);
const pasos = (ctx: RoutingContext) => planRoute(ctx).steps.map((s) => s.type);
const generar = (ctx: RoutingContext) => planRoute(ctx).steps.find((s) => s.type === "generate");

describe("planRoute · qué papel genera", () => {
  it("«simple» con una charla genera con el papel general", () => {
    expect(generar(contexto({ preset: "simple" }))?.modelId).toBe("m-general");
  });

  it("«balanced» con una charla genera con el papel rápido", () => {
    expect(generar(contexto({ preset: "balanced" }))?.modelId).toBe("m-rapido");
  });

  it.each<RoutingPreset>(["simple", "balanced", "custom"])(
    "una tarea de investigación o comparación quiere el razonador también bajo «%s»",
    (preset) => {
      expect(generar(contexto({ preset, taskType: "research" }))?.modelId).toBe("m-razona");
      expect(generar(contexto({ preset, taskType: "compare" }))?.modelId).toBe("m-razona");
    },
  );

  it("el saludo va al rápido aunque la configuración sea «research»", () => {
    expect(generar(contexto({ preset: "research", taskType: "greeting" }))?.modelId).toBe("m-rapido");
  });

  it("sin el papel preferido encendido, degrada (general → razonador → rápido) y lo anota", () => {
    const soloRazona = [perfil("fast", "m-rapido", false), perfil("reasoning", "m-razona")];
    const plan = planRoute(contexto({ availableModels: soloRazona, preset: "balanced" }));
    expect(plan.steps.find((s) => s.type === "generate")?.modelId).toBe("m-razona");
    expect(motivos(plan)).toContain("generate:role-fast-unavailable-fell-back-to-reasoning");
  });

  it("sin ningún perfil encendido no hay paso de generar, se anota, y nada lanza", () => {
    const apagados = TRES.map((p) => ({ ...p, enabled: false }));
    const plan = planRoute(contexto({ availableModels: apagados }));
    expect(plan.steps.some((s) => s.type === "generate")).toBe(false);
    expect(motivos(plan)).toContain("generate:no-model-available");
    expect(plan.selectedModelIds).toEqual([]);
  });

  it("el paso de generar es el único requerido", () => {
    const plan = planRoute(contexto({ preset: "research", taskType: "research", availableModels: [...TRES, perfil("verifier", "m-verifica")] }));
    expect(plan.steps.filter((s) => s.required).map((s) => s.type)).toEqual(["generate"]);
  });
});

describe("planRoute · recuperación", () => {
  it.each<TaskType>(["calculate", "translate", "code", "greeting", "conversation"])(
    "«%s» no recupera aunque haya base local",
    (taskType) => {
      const plan = planRoute(contexto({ taskType }));
      expect(plan.steps.some((s) => s.type === "retrieve")).toBe(false);
      expect(motivos(plan)).toContain("retrieve:skipped-task-not-knowledge-based");
    },
  );

  it.each<TaskType>(["research", "lookup", "chat", "summarize"])("«%s» recupera cuando hay base y está permitido", (taskType) => {
    expect(pasos(contexto({ taskType }))[0]).toBe("retrieve");
  });

  it("sin permiso, sin recuperación disponible o sin base local, no recupera", () => {
    for (const over of [
      { budget: { maxTokens: 512, allowVerification: true, allowRetrieval: false } },
      { retrievalAvailable: false },
      { hasLocalKnowledgeBase: false },
    ]) {
      const plan = planRoute(contexto({ taskType: "research", ...over }));
      expect(plan.steps.some((s) => s.type === "retrieve")).toBe(false);
      expect(motivos(plan)).toContain("retrieve:skipped-unavailable-or-disabled");
    }
  });

  it("el paso de recuperar nunca es requerido", () => {
    expect(planRoute(contexto({ taskType: "research" })).steps[0]).toMatchObject({ type: "retrieve", required: false });
  });
});

describe("planRoute · verificación", () => {
  const conVerificador = [...TRES, perfil("verifier", "m-verifica")];

  it("research + tarea de investigación + recuperación + verificador distinto: verifica con 200 tokens", () => {
    const plan = planRoute(contexto({ preset: "research", taskType: "research", availableModels: conVerificador }));
    expect(plan.steps.map((s) => s.type)).toEqual(["retrieve", "generate", "verify"]);
    expect(plan.steps[2]).toMatchObject({ modelId: "m-verifica", required: false, maxTokens: 200 });
    expect(motivos(plan)).toContain("verify:enabled");
  });

  it("si el único verificador es el mismo modelo que generó, no verifica", () => {
    const mismo = [perfil("reasoning", "m-razona"), perfil("verifier", "m-razona")];
    const plan = planRoute(contexto({ preset: "research", taskType: "research", availableModels: mismo }));
    expect(plan.steps.some((s) => s.type === "verify")).toBe(false);
    expect(motivos(plan)).toContain("verify:skipped-no-distinct-verifier-model");
  });

  it("fuera de la configuración «research», o con una charla, o sin recuperación, no verifica", () => {
    const casos: Array<Partial<RoutingContext>> = [
      { preset: "balanced", taskType: "research" },
      { preset: "research", taskType: "chat" },
      { preset: "research", taskType: "research", hasLocalKnowledgeBase: false },
      { preset: "research", taskType: "research", budget: { maxTokens: 512, allowVerification: false, allowRetrieval: true } },
    ];
    for (const over of casos) {
      const plan = planRoute(contexto({ availableModels: conVerificador, ...over }));
      expect(plan.steps.some((s) => s.type === "verify")).toBe(false);
      expect(motivos(plan)).toContain("verify:not-applicable");
    }
  });
});

describe("planRoute · techos de tokens", () => {
  it("el saludo baja el presupuesto a 128 y lo anota", () => {
    const plan = planRoute(contexto({ taskType: "greeting" }));
    expect(plan.steps.find((s) => s.type === "generate")?.maxTokens).toBe(128);
    expect(motivos(plan)).toContain("budget:greeting-caps-tokens");
  });

  it("el techo del saludo nunca sube un presupuesto menor", () => {
    expect(generar(contexto({ taskType: "greeting", budget: { maxTokens: 64, allowVerification: true, allowRetrieval: true } }))?.maxTokens).toBe(64);
  });

  it("una tarea que no es saludo conserva el presupuesto de la persona", () => {
    expect(generar(contexto({ taskType: "summarize" }))?.maxTokens).toBe(512);
  });

  it("un saludo: sin recuperar, sin verificar y un solo paso de generar en el rápido", () => {
    const plan = planRoute(contexto({ preset: "research", taskType: "greeting", availableModels: [...TRES, perfil("verifier", "m-verifica")] }));
    expect(plan.steps.map(({ type }) => type)).toEqual(["generate"]);
    expect(plan.steps[0].modelId).toBe("m-rapido");
  });

  it("el bajo consumo fuerza el rápido, topa en 256 y apaga la verificación", () => {
    const plan = planRoute(
      contexto({
        preset: "research",
        taskType: "research",
        deviceState: { lowPowerMode: true },
        availableModels: [...TRES, perfil("verifier", "m-verifica")],
        budget: { maxTokens: 2048, allowVerification: true, allowRetrieval: true },
      }),
    );
    const gen = plan.steps.find((s) => s.type === "generate");
    expect(gen).toMatchObject({ modelId: "m-rapido", maxTokens: 256 });
    expect(plan.steps.some((s) => s.type === "verify")).toBe(false);
    expect(motivos(plan)).toContain("budget:low-power-mode-caps-tokens-and-role");
  });

  it("el techo de latencia viaja como timeoutMs del paso de generar", () => {
    expect(generar(contexto({ budget: { maxTokens: 300, maxTotalLatencyMs: 9000, allowVerification: false, allowRetrieval: false } }))?.timeoutMs).toBe(9000);
  });
});

describe("planRoute · coste y determinismo", () => {
  it("los cambios de modelo son los modelos distintos menos uno", () => {
    const plan = planRoute(contexto({ preset: "research", taskType: "compare", availableModels: [...TRES, perfil("verifier", "m-verifica")] }));
    expect(plan.selectedModelIds).toEqual(["m-razona", "m-verifica"]);
    expect(plan.estimatedCost).toEqual({ modelSwitches: 1 });
  });

  it("un plan de un solo modelo no cambia ninguna vez", () => {
    expect(planRoute(contexto()).estimatedCost.modelSwitches).toBe(0);
  });

  it("la política de caída es siempre «use-default»", () => {
    expect(planRoute(contexto()).fallbackPolicy).toBe("use-default");
  });

  it("la misma entrada da siempre el mismo plan, con ids de paso estables", () => {
    const ctx = contexto({ preset: "research", taskType: "research", availableModels: [...TRES, perfil("verifier", "m-verifica")] });
    const a = planRoute(ctx);
    const b = planRoute(ctx);
    expect(b).toEqual(a);
    expect(a.steps.map((s) => s.id)).toEqual(["retrieve-0", "generate-1", "verify-2"]);
  });
});
