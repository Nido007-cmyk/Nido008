/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La política de enrutado: de una tarea y de lo que hay
 * disponible sale un plan de ejecución (una lista tipada
 * de pasos). Este módulo no ejecuta nada — eso es del
 * ejecutor — y no juzga si una respuesta eventual es
 * correcta: el enrutador elige un plan, no declara
 * verdades.
 *
 * Es por reglas, no por modelo, a propósito: la misma
 * entrada produce siempre el mismo plan, planRoute no
 * tiene efectos laterales y no llama a nada asíncrono.
 */
import { ModelProfile } from "./profiles.js";
import { TaskType, ModelRole, RoutingPreset, RoutingStepType } from "./types.js";
import { isRetrievalIrrelevant } from "./classify.js";

// Una respuesta a un saludo no tiene contenido de fondo
// con el que llenar un presupuesto grande — ver la nota
// en planRoute sobre dónde se vio (una prueba en aparato
// real con «whats up?» corriendo hasta el defecto entero
// de 512 tokens y divagando a preguntas sin relación).
// 128 queda dentro del rango razonable de una respuesta
// conversacional corta sin ser una cifra arbitraria, y
// es techo, nunca suelo: solo baja el presupuesto
// efectivo, jamás lo sube sobre el ajuste de la persona.
const GREETING_MAX_TOKENS = 128;

export interface InferenceBudget {
  maxTokens: number;
  /** Techo blando que viaja a cada paso de generar/verificar como su timeoutMs. Es aviso: el enrutador no lo impone. */
  maxTotalLatencyMs?: number;
  allowVerification: boolean;
  allowRetrieval: boolean;
}

export interface DeviceState {
  freeRamBytes?: number;
  /** Sin una API de batería real a la que atarlo todavía: si algún día se fija, se trata como el modo de bajo consumo. */
  batteryLevel?: number;
  lowPowerMode?: boolean;
}

export type FallbackPolicy = "skip" | "use-default" | "fail";

export interface CostEstimate {
  /**
   * Cuántas veces el plan necesita cambiar el modelo de
   * generación residente. Es un coste real, no un error
   * de redondeo: la app solo puede tener un contexto de
   * generación a la vez, así que cada cambio es una
   * descarga y recarga con su comprobación de memoria,
   * no algo gratis.
   */
  modelSwitches: number;
}

export interface RoutingStep {
  id: string;
  type: RoutingStepType;
  modelId?: string;
  required: boolean;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface RoutingContext {
  taskType: TaskType;
  query: string;
  hasLocalKnowledgeBase: boolean;
  retrievalAvailable: boolean;
  /** Los perfiles ya resueltos de esta configuración (buildModelProfiles, en profiles.ts): el enrutador se fía de ellos y no re-resuelve asignaciones ni disponibilidad. */
  availableModels: ModelProfile[];
  preset: RoutingPreset;
  deviceState?: DeviceState;
  budget: InferenceBudget;
}

export interface RoutingPlan {
  steps: RoutingStep[];
  selectedModelIds: string[];
  estimatedCost: CostEstimate;
  fallbackPolicy: FallbackPolicy;
  /** Códigos cortos y legibles por máquina que explican cada decisión del enrutador: la superficie de depuración que el plan pide, sin un sistema de registro aparte. */
  reasonCodes: string[];
}

/** El perfil encendido de un papel, si lo hay. */
function profileFor(models: ModelProfile[], role: ModelRole): ModelProfile | undefined {
  return models.find((p) => p.enabled && p.role === role);
}

/**
 * Qué papel de generación prefiere una combinación de
 * tarea y configuración, antes de mirar lo disponible.
 * Como tabla de decisión, en orden: «research» y
 * «compare» quieren siempre el modelo más fuerte sea
 * cual sea la configuración — quien eligió la sencilla
 * para el chat de cada día no merece una respuesta peor
 * por hacer una pregunta de verdad compleja.
 */
const ROLE_PREFERENCE: Array<{
  when: (taskType: TaskType, preset: RoutingPreset) => boolean;
  role: ModelRole;
}> = [
  { when: (taskType) => taskType === "greeting", role: "fast" },
  {
    when: (taskType, preset) =>
      taskType === "research" || taskType === "compare" || preset === "research",
    role: "reasoning",
  },
  { when: (_taskType, preset) => preset === "simple", role: "general" },
];

function preferredRole(taskType: TaskType, preset: RoutingPreset): ModelRole {
  for (const rule of ROLE_PREFERENCE) {
    if (rule.when(taskType, preset)) return rule.role;
  }
  return "fast";
}

/** El plan en construcción: pasos, modelos y motivos, con el contador de ids. */
class PlanDraft {
  readonly steps: RoutingStep[] = [];
  readonly selectedModelIds: string[] = [];
  readonly reasonCodes: string[] = [];
  private counter = 0;

  addStep(step: Omit<RoutingStep, "id">): void {
    const id = `${step.type}-${this.counter++}`;
    this.steps.push({ ...step, id });
  }

  note(code: string): void {
    this.reasonCodes.push(code);
  }

  select(modelId: string): void {
    if (!this.selectedModelIds.includes(modelId)) this.selectedModelIds.push(modelId);
  }

  finish(): RoutingPlan {
    return {
      steps: this.steps,
      selectedModelIds: this.selectedModelIds,
      estimatedCost: { modelSwitches: Math.max(0, this.selectedModelIds.length - 1) },
      fallbackPolicy: "use-default",
      reasonCodes: this.reasonCodes,
    };
  }
}

export function planRoute(context: RoutingContext): RoutingPlan {
  const plan = new PlanDraft();
  const { budget, taskType, preset } = context;

  // Los techos de tokens: el modo de bajo consumo y el
  // saludo recortan el presupuesto; ninguno lo sube.
  const constrained = context.deviceState?.lowPowerMode === true;
  let tokenCap = budget.maxTokens;
  if (constrained) {
    tokenCap = Math.min(tokenCap, 256);
    plan.note("budget:low-power-mode-caps-tokens-and-role");
  }
  if (taskType === "greeting") {
    // Una respuesta genuina a un saludo es una frase o
    // dos: la prueba en aparato real vio «whats up?»
    // correr hasta el presupuesto entero de la persona
    // (512 por defecto) y producir una divagación larga
    // de varias preguntas, no una respuesta más larga (un
    // saludo no tiene fondo con el que llenar tokens).
    // Techo, nunca suelo: quien fijó su máximo por debajo
    // conserva su valor menor.
    tokenCap = Math.min(tokenCap, GREETING_MAX_TOKENS);
    plan.note("budget:greeting-caps-tokens");
  }

  // 1. Recuperación — se salta para las clases de tarea
  // donde los documentos locales no son la entrada
  // relevante (una traducción, una cuenta o un saludo no
  // mejoran trayendo trozos sin relación). La regla vive
  // en un solo sitio, classify.ts, y la vía viva de chat
  // la comparte.
  const retrievalIrrelevant = isRetrievalIrrelevant(taskType);
  const wantsRetrieval =
    budget.allowRetrieval &&
    context.retrievalAvailable &&
    context.hasLocalKnowledgeBase &&
    !retrievalIrrelevant;
  if (wantsRetrieval) {
    plan.addStep({ type: "retrieve", required: false });
    plan.note("retrieve:relevant-to-task");
  } else {
    plan.note(
      retrievalIrrelevant
        ? "retrieve:skipped-task-not-knowledge-based"
        : "retrieve:skipped-unavailable-or-disabled",
    );
  }

  // 2. Generación — el único paso requerido. La
  // preferencia de papel se degrada a lo que esté
  // encendido en vez de fallar: quien tiene un solo
  // modelo apto sigue teniendo una app que funciona.
  const wantRole: ModelRole = constrained ? "fast" : preferredRole(taskType, preset);
  let genProfile = profileFor(context.availableModels, wantRole);
  if (genProfile) {
    plan.note(`generate:role-${wantRole}-resolved-to-${genProfile.modelId}`);
  } else {
    const fallbackOrder: ModelRole[] = ["general", "reasoning", "fast"];
    genProfile =
      fallbackOrder
        .map((role) => profileFor(context.availableModels, role))
        .find((p) => p !== undefined) ??
      context.availableModels.find((p) => p.enabled);
    if (genProfile) {
      plan.note(`generate:role-${wantRole}-unavailable-fell-back-to-${genProfile.role}`);
    }
  }

  if (genProfile) {
    plan.addStep({
      type: "generate",
      modelId: genProfile.modelId,
      required: true,
      maxTokens: tokenCap,
      timeoutMs: budget.maxTotalLatencyMs,
    });
    plan.select(genProfile.modelId);
  } else {
    plan.note("generate:no-model-available");
  }

  // 3. Verificación — opcional, y solo cuando su coste
  // merece la pena de verdad: una tarea research/compare
  // bajo la configuración research, con evidencia
  // recuperada contra la que comprobar Y un modelo
  // verificador distinto del que generó (pedir al mismo
  // modelo que se corrija a sí mismo no es verificar).
  const wantsVerification =
    budget.allowVerification &&
    !constrained &&
    preset === "research" &&
    (taskType === "research" || taskType === "compare") &&
    wantsRetrieval &&
    genProfile !== undefined;
  if (!wantsVerification) {
    plan.note("verify:not-applicable");
  } else {
    const verifierProfile = profileFor(context.availableModels, "verifier");
    if (verifierProfile && verifierProfile.modelId !== genProfile!.modelId) {
      plan.addStep({
        type: "verify",
        modelId: verifierProfile.modelId,
        required: false,
        maxTokens: 200,
        timeoutMs: budget.maxTotalLatencyMs,
      });
      plan.select(verifierProfile.modelId);
      plan.note("verify:enabled");
    } else {
      plan.note("verify:skipped-no-distinct-verifier-model");
    }
  }

  return plan.finish();
}
