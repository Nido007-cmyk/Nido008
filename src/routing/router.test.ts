/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { describe, it, expect } from "vitest";
import { planRoute, RoutingContext, InferenceBudget } from "./router.js";
import { ModelProfile } from "./profiles.js";

function profile(role: ModelProfile["role"], modelId: string, enabled = true): ModelProfile {
  return { modelId, role, enabled, userOverride: false, compatibilityStatus: "green" };
}

const BUDGET: InferenceBudget = { maxTokens: 512, allowVerification: true, allowRetrieval: true };

function context(overrides: Partial<RoutingContext>): RoutingContext {
  return {
    taskType: "chat",
    query: "hi",
    hasLocalKnowledgeBase: true,
    retrievalAvailable: true,
    availableModels: [profile("general", "phi"), profile("fast", "qwen-1.5b")],
    preset: "balanced",
    budget: BUDGET,
    ...overrides,
  };
}

describe("planRoute", () => {
  it("the simple preset picks the general-role model for a plain chat task", () => {
    const plan = planRoute(context({ preset: "simple" }));
    const genStep = plan.steps.find((s) => s.type === "generate");
    expect(genStep?.modelId).toBe("phi");
    expect(plan.selectedModelIds).toEqual(["phi"]);
  });

  it("the balanced preset picks the fast-role model for a plain chat task", () => {
    const plan = planRoute(context({ preset: "balanced" }));
    const genStep = plan.steps.find((s) => s.type === "generate");
    expect(genStep?.modelId).toBe("qwen-1.5b");
  });

  it("a research task always prefers the reasoning role, even under a preset that is not research", () => {
    const plan = planRoute(
      context({
        preset: "balanced",
        taskType: "research",
        availableModels: [profile("general", "phi"), profile("fast", "qwen-1.5b"), profile("reasoning", "qwen-7b")],
      })
    );
    const genStep = plan.steps.find((s) => s.type === "generate");
    expect(genStep?.modelId).toBe("qwen-7b");
  });

  it("when the preferred role has no model, the plan degrades instead of coming back empty", () => {
    const plan = planRoute(
      context({ preset: "research", taskType: "research", availableModels: [profile("fast", "qwen-1.5b")] })
    );
    const genStep = plan.steps.find((s) => s.type === "generate");
    expect(genStep?.modelId).toBe("qwen-1.5b");
    expect(plan.reasonCodes).toContain("generate:role-reasoning-unavailable-fell-back-to-fast");
  });

  it("with nothing enabled at all, the plan has no generate step and nothing throws", () => {
    const plan = planRoute(context({ availableModels: [] }));
    expect(plan.steps.find((s) => s.type === "generate")).toBeUndefined();
    expect(plan.reasonCodes).toContain("generate:no-model-available");
  });

  it("retrieval is skipped for calculate/translate/code/greeting tasks even when a knowledge base is available", () => {
    for (const taskType of ["calculate", "translate", "code", "greeting"] as const) {
      const plan = planRoute(context({ taskType }));
      expect(plan.steps.find((s) => s.type === "retrieve")).toBeUndefined();
    }
  });

  it('regression: "wake up!" (classifies as greeting) yields a plan with no retrieval, no verification, and one generate step on the fast role', () => {
    const plan = planRoute(
      context({
        taskType: "greeting",
        preset: "simple",
        availableModels: [profile("general", "phi"), profile("fast", "qwen-1.5b")],
      })
    );
    expect(plan.steps.map((s) => s.type)).toEqual(["generate"]);
    const genStep = plan.steps[0];
    expect(genStep.modelId).toBe("qwen-1.5b");
    expect(plan.estimatedCost.modelSwitches).toBe(0);
    expect(plan.reasonCodes).toContain("retrieve:skipped-task-not-knowledge-based");
    expect(plan.reasonCodes).toContain("verify:not-applicable");
  });

  it("regression: a greeting caps the generate step's token budget well below the user's Max Output Tokens setting", () => {
    // Found on a real device: "whats up?" ran all the way to the full
    // 512-token default and produced a long, free-associated ramble
    // spanning several questions: a greeting has no substantive content
    // to fill a large budget with. The cap never raises the user's own
    // setting (which may be even smaller).
    const plan = planRoute(context({ taskType: "greeting", budget: { ...BUDGET, maxTokens: 512 } }));
    const genStep = plan.steps.find((s) => s.type === "generate");
    expect(genStep?.maxTokens).toBeLessThanOrEqual(128);
    expect(plan.reasonCodes).toContain("budget:greeting-caps-tokens");
  });

  it("the greeting token cap never lifts a user budget that is already smaller", () => {
    const plan = planRoute(context({ taskType: "greeting", budget: { ...BUDGET, maxTokens: 40 } }));
    expect(plan.steps.find((s) => s.type === "generate")?.maxTokens).toBe(40);
  });

  it("task types that are not greetings are untouched by the greeting token cap", () => {
    const plan = planRoute(context({ taskType: "chat", budget: { ...BUDGET, maxTokens: 512 } }));
    expect(plan.steps.find((s) => s.type === "generate")?.maxTokens).toBe(512);
  });

  it("for a greeting, the fast role wins even under the research preset", () => {
    const plan = planRoute(
      context({
        taskType: "greeting",
        preset: "research",
        availableModels: [profile("fast", "qwen-1.5b"), profile("reasoning", "qwen-7b")],
      })
    );
    expect(plan.steps.find((s) => s.type === "generate")?.modelId).toBe("qwen-1.5b");
  });

  it("a research task includes retrieval when a knowledge base is available", () => {
    const plan = planRoute(context({ taskType: "research", preset: "research" }));
    expect(plan.steps[0].type).toBe("retrieve");
  });

  it("retrieval is skipped when the caller disables it, or when none is available", () => {
    expect(planRoute(context({ hasLocalKnowledgeBase: false })).steps.find((s) => s.type === "retrieve")).toBeUndefined();
    expect(
      planRoute(context({ budget: { ...BUDGET, allowRetrieval: false } })).steps.find((s) => s.type === "retrieve")
    ).toBeUndefined();
  });

  it("verification only happens for research-preset research/compare tasks with a distinct verifier model and retrieval in the plan", () => {
    const withVerifier = context({
      preset: "research",
      taskType: "research",
      availableModels: [profile("reasoning", "qwen-7b"), profile("verifier", "phi")],
    });
    const plan = planRoute(withVerifier);
    expect(plan.steps.find((s) => s.type === "verify")?.modelId).toBe("phi");
  });

  it("the model that generated the answer never verifies it", () => {
    const sameModel = context({
      preset: "research",
      taskType: "research",
      availableModels: [profile("reasoning", "qwen-7b"), profile("verifier", "qwen-7b")],
    });
    const plan = planRoute(sameModel);
    expect(plan.steps.find((s) => s.type === "verify")).toBeUndefined();
    expect(plan.reasonCodes).toContain("verify:skipped-no-distinct-verifier-model");
  });

  it("a simple chat task is not verified even under the research preset when its type is not research/compare", () => {
    const plan = planRoute(
      context({ preset: "research", taskType: "chat", availableModels: [profile("reasoning", "qwen-7b"), profile("verifier", "phi")] })
    );
    expect(plan.steps.find((s) => s.type === "verify")).toBeUndefined();
  });

  it("low-power mode forces the fast role and caps the token budget whatever the task or preset", () => {
    const plan = planRoute(
      context({
        preset: "research",
        taskType: "research",
        deviceState: { lowPowerMode: true },
        availableModels: [profile("general", "phi"), profile("fast", "qwen-1.5b"), profile("reasoning", "qwen-7b")],
      })
    );
    const genStep = plan.steps.find((s) => s.type === "generate");
    expect(genStep?.modelId).toBe("qwen-1.5b");
    expect(genStep?.maxTokens).toBeLessThanOrEqual(256);
    expect(plan.steps.find((s) => s.type === "verify")).toBeUndefined();
  });

  it("estimatedCost.modelSwitches counts the distinct models minus one", () => {
    const plan = planRoute(
      context({
        preset: "research",
        taskType: "research",
        availableModels: [profile("reasoning", "qwen-7b"), profile("verifier", "phi")],
      })
    );
    expect(plan.selectedModelIds).toHaveLength(2);
    expect(plan.estimatedCost.modelSwitches).toBe(1);
  });

  it("a plan with a single model has zero estimated model switches", () => {
    const plan = planRoute(context({ preset: "simple" }));
    expect(plan.estimatedCost.modelSwitches).toBe(0);
  });

  it("planning is deterministic: identical input always yields an identical plan", () => {
    const ctx = context({ preset: "research", taskType: "compare" });
    expect(planRoute(ctx)).toEqual(planRoute(ctx));
  });
});
