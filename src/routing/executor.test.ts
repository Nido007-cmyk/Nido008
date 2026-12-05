/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// The mock's resident state really does mutate on load(), like the
// real LlamaEngine: getModelInfo() must reflect what a *previous*
// executeRoutingPlan() call (a separate, earlier "message") left
// loaded, which is exactly what crossMessageModelSwitch depends on.
let mockResidentFilename: string | null = null;
const loadMock = vi.fn(async (filename: string) => {
  mockResidentFilename = filename;
});
const generateMock = vi.fn(async (_opts: any) => "mock answer");
const retrieveMock = vi.fn(async (_query: string) => [] as any[]);
const getModelInfoMock = vi.fn(() =>
  mockResidentFilename ? { filename: mockResidentFilename, nCtx: 4096, nThreads: 4 } : null
);
let mockEmbeddedTemplate = false;
const hasEmbeddedChatTemplateMock = vi.fn(() => mockEmbeddedTemplate);

vi.mock("../inference/LlamaEngine.js", () => ({
  llamaEngine: {
    load: (filename: string) => loadMock(filename),
    generate: (opts: any) => generateMock(opts),
    getModelInfo: () => getModelInfoMock(),
    hasEmbeddedChatTemplate: () => hasEmbeddedChatTemplateMock(),
  },
}));

vi.mock("../rag/retrieve.js", () => ({
  retrieve: (query: string) => retrieveMock(query),
}));

import { executeRoutingPlan, ExecutableModel } from "./executor.js";
import { RoutingPlan } from "./router.js";

const MODELS: Record<string, ExecutableModel> = {
  phi: { id: "phi", filename: "models/primary-llm.gguf" },
  "qwen-1.5b": {
    id: "qwen-1.5b",
    filename: "models/qwen2.5-1.5b-instruct-q4km.gguf",
    usesChatTemplate: true,
  },
  lfm: {
    id: "lfm",
    filename: "models/lfm.gguf",
    usesChatTemplate: true,
    minGenerationTokens: 2048,
  },
};
const resolveModel = (id: string) => MODELS[id];

function plan(overrides: Partial<RoutingPlan>): RoutingPlan {
  return {
    steps: [],
    selectedModelIds: [],
    estimatedCost: { modelSwitches: 0 },
    fallbackPolicy: "use-default",
    reasonCodes: [],
    ...overrides,
  };
}

beforeEach(() => {
  loadMock.mockClear();
  generateMock.mockClear();
  retrieveMock.mockClear();
  getModelInfoMock.mockClear();
  mockResidentFilename = null;
  generateMock.mockResolvedValue("mock answer");
  retrieveMock.mockResolvedValue([]);
});

describe("executeRoutingPlan", () => {
  it("runs one generate step against the right model", async () => {
    const p = plan({
      steps: [{ id: "generate-0", type: "generate", modelId: "qwen-1.5b", required: true, maxTokens: 100 }],
      selectedModelIds: ["qwen-1.5b"],
    });
    const result = await executeRoutingPlan(p, { query: "hi" }, resolveModel);
    expect(result.answer).toBe("mock answer");
    expect(loadMock).toHaveBeenCalledWith("models/qwen2.5-1.5b-instruct-q4km.gguf");
    expect(result.stepsExecuted).toBe(1);
    expect(result.modelSwitches).toBe(0);
  });

  // Estudio de modelos (2026-10-12): el piso de generación del modelo
  // manda sobre el default del paso en la respuesta final.
  it("generate step: el piso del modelo (2048) vence al default 512", async () => {
    const p = plan({
      steps: [{ id: "generate-0", type: "generate", modelId: "lfm", required: true }],
      selectedModelIds: ["lfm"],
    });
    await executeRoutingPlan(p, { query: "hi" }, resolveModel);
    expect(generateMock).toHaveBeenCalledWith(expect.objectContaining({ nPredict: 2048 }));
  });

  it("generate step: un maxTokens del paso mayor que el piso gana", async () => {
    const p = plan({
      steps: [{ id: "generate-0", type: "generate", modelId: "lfm", required: true, maxTokens: 3000 }],
      selectedModelIds: ["lfm"],
    });
    await executeRoutingPlan(p, { query: "hi" }, resolveModel);
    expect(generateMock).toHaveBeenCalledWith(expect.objectContaining({ nPredict: 3000 }));
  });

  it("generate step: sin piso, el default del paso queda intacto", async () => {
    const p = plan({
      steps: [{ id: "generate-0", type: "generate", modelId: "qwen-1.5b", required: true }],
      selectedModelIds: ["qwen-1.5b"],
    });
    await executeRoutingPlan(p, { query: "hi" }, resolveModel);
    expect(generateMock).toHaveBeenCalledWith(expect.objectContaining({ nPredict: 512 }));
  });

  it("a retrieve step calls retrieve and threads its chunks into the prompt and citations", async () => {
    const chunks = [{ chunkId: "c1", docId: "d1", title: "T", body: "B", score: 1, matchType: "hybrid" as const }];
    retrieveMock.mockResolvedValue(chunks);
    const p = plan({
      steps: [
        { id: "retrieve-0", type: "retrieve", required: false },
        { id: "generate-1", type: "generate", modelId: "phi", required: true },
      ],
      selectedModelIds: ["phi"],
    });
    const result = await executeRoutingPlan(p, { query: "what is X" }, resolveModel);
    expect(retrieveMock).toHaveBeenCalledWith("what is X");
    expect(result.citations).toEqual(chunks);
    // The retrieved chunk's text should have reached assemblePrompt.
    const promptArg = generateMock.mock.calls[0][0].prompt as string;
    expect(promptArg).toContain("B");
  });

  it("reports retrievalAttempted:true when a retrieve step ran (honest no-result signal)", async () => {
    retrieveMock.mockResolvedValue([]);
    const p = plan({
      steps: [
        { id: "retrieve-0", type: "retrieve", required: false },
        { id: "generate-1", type: "generate", modelId: "phi", required: true },
      ],
      selectedModelIds: ["phi"],
    });
    const result = await executeRoutingPlan(p, { query: "what is X" }, resolveModel);
    expect(result.retrievalAttempted).toBe(true);
    // ...and the generate prompt carries the honest no-result nudge.
    const promptArg = generateMock.mock.calls[0][0].prompt as string;
    expect(promptArg).toContain("No relevant sources were found in the offline index");
  });

  it("reports retrievalAttempted:false when no retrieve step ran — no dishonest no-result note", async () => {
    const p = plan({
      steps: [{ id: "generate-0", type: "generate", modelId: "phi", required: true }],
      selectedModelIds: ["phi"],
    });
    const result = await executeRoutingPlan(p, { query: "hey!" }, resolveModel);
    expect(result.retrievalAttempted).toBe(false);
    const promptArg = generateMock.mock.calls[0][0].prompt as string;
    expect(promptArg).not.toContain("No relevant sources were found");
  });

  it("Phi (usesChatTemplate unset) still gets a plain prompt string, unchanged", async () => {
    const p = plan({
      steps: [{ id: "generate-0", type: "generate", modelId: "phi", required: true }],
      selectedModelIds: ["phi"],
    });
    await executeRoutingPlan(p, { query: "hey!" }, resolveModel);
    const call = generateMock.mock.calls[0][0];
    expect(typeof call.prompt).toBe("string");
    expect(call.prompt).toContain("Question: hey!");
    expect(call.messages).toBeUndefined();
  });

  it("Qwen (usesChatTemplate: true) gets a role-separated messages array, not a prompt string", async () => {
    const p = plan({
      steps: [{ id: "generate-0", type: "generate", modelId: "qwen-1.5b", required: true }],
      selectedModelIds: ["qwen-1.5b"],
    });
    await executeRoutingPlan(p, { query: "hey!", systemPrompt: "Be concise." }, resolveModel);
    const call = generateMock.mock.calls[0][0];
    expect(call.prompt).toBeUndefined();
    expect(Array.isArray(call.messages)).toBe(true);
    expect(call.messages[0].role).toBe("system");
    expect(call.messages[0].content).toContain("Be concise.");
    expect(call.messages[call.messages.length - 1]).toEqual({ role: "user", content: "hey!" });
  });

  it("switches models (and counts the switch) only when the step's model differs from the loaded one", async () => {
    const p = plan({
      steps: [
        { id: "verify-setup", type: "generate", modelId: "phi", required: true },
        { id: "verify-0", type: "generate", modelId: "phi", required: true },
        { id: "verify-1", type: "generate", modelId: "qwen-1.5b", required: true },
      ],
      selectedModelIds: ["phi", "qwen-1.5b"],
    });
    const result = await executeRoutingPlan(p, { query: "hi" }, resolveModel);
    // When the requested model is already resident, ensureModelLoaded
    // does not call load() at all: the repeated "phi" step costs nothing,
    // and only the switch to "qwen-1.5b" actually calls load().
    expect(loadMock).toHaveBeenCalledTimes(2);
    expect(result.modelSwitches).toBe(1);
    // Before this call began, nothing was resident (mockResidentFilename
    // is reset to null in beforeEach): a cold start, not a cross-message
    // transition, even though executing this plan did switch models
    // internally. modelSwitches and crossMessageModelSwitch deliberately
    // answer two different questions.
    expect(result.crossMessageModelSwitch).toBe(false);
  });

  it("stops at once and reports stopped:true when shouldStop is already true", async () => {
    const p = plan({
      steps: [{ id: "generate-0", type: "generate", modelId: "phi", required: true }],
    });
    const result = await executeRoutingPlan(p, { query: "hi" }, resolveModel, { shouldStop: () => true });
    expect(result.stopped).toBe(true);
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("a required step whose model cannot be resolved aborts with a warning instead of throwing", async () => {
    const p = plan({
      steps: [{ id: "generate-0", type: "generate", modelId: "does-not-exist", required: true }],
    });
    const result = await executeRoutingPlan(p, { query: "hi" }, resolveModel);
    expect(result.warnings).toContain("generate-step-failed-no-model");
    expect(result.answer).toBe("");
  });

  it("skips (does not abort) when an optional step's model cannot be resolved", async () => {
    const p = plan({
      steps: [
        { id: "verify-0", type: "verify", modelId: "does-not-exist", required: false },
        { id: "generate-1", type: "generate", modelId: "phi", required: true },
      ],
    });
    const result = await executeRoutingPlan(p, { query: "hi" }, resolveModel);
    expect(result.answer).toBe("mock answer");
    expect(result.verification.status).toBe("not_applicable");
  });

  it("with no retrieved evidence, verification is not_applicable even when a valid verifier model exists", async () => {
    const p = plan({
      steps: [
        { id: "generate-0", type: "generate", modelId: "phi", required: true },
        { id: "verify-1", type: "verify", modelId: "qwen-1.5b", required: false },
      ],
    });
    const result = await executeRoutingPlan(p, { query: "hi" }, resolveModel);
    expect(result.verification.status).toBe("not_applicable");
    // Only the generate step should have called generate(); no verify call on top of it.
    expect(generateMock).toHaveBeenCalledTimes(1);
  });

  it("a SUPPORTED verdict parses as passed", async () => {
    const chunks = [{ chunkId: "c1", docId: "d1", title: "T", body: "B", score: 1, matchType: "hybrid" as const }];
    retrieveMock.mockResolvedValue(chunks);
    generateMock.mockResolvedValueOnce("mock answer").mockResolvedValueOnce("SUPPORTED. The claim matches the evidence.");
    const p = plan({
      steps: [
        { id: "retrieve-0", type: "retrieve", required: false },
        { id: "generate-1", type: "generate", modelId: "phi", required: true },
        { id: "verify-2", type: "verify", modelId: "qwen-1.5b", required: false },
      ],
    });
    const result = await executeRoutingPlan(p, { query: "hi" }, resolveModel);
    expect(result.verification.status).toBe("passed");
  });

  it("an UNSUPPORTED verdict parses as failed, and an off-format response as uncertain", async () => {
    const chunks = [{ chunkId: "c1", docId: "d1", title: "T", body: "B", score: 1, matchType: "hybrid" as const }];
    retrieveMock.mockResolvedValue(chunks);
    const p = plan({
      steps: [
        { id: "retrieve-0", type: "retrieve", required: false },
        { id: "generate-1", type: "generate", modelId: "phi", required: true },
        { id: "verify-2", type: "verify", modelId: "qwen-1.5b", required: false },
      ],
    });

    generateMock.mockResolvedValueOnce("mock answer").mockResolvedValueOnce("UNSUPPORTED — no such claim in evidence.");
    let result = await executeRoutingPlan(p, { query: "hi" }, resolveModel);
    expect(result.verification.status).toBe("failed");

    generateMock.mockResolvedValueOnce("mock answer").mockResolvedValueOnce("I think it's probably fine.");
    result = await executeRoutingPlan(p, { query: "hi" }, resolveModel);
    expect(result.verification.status).toBe("uncertain");
  });
});

describe("crossMessageModelSwitch", () => {
  const genPlan = (modelId: string) =>
    plan({ steps: [{ id: "generate-0", type: "generate", modelId, required: true }] });

  it("first request, nothing resident: a cold start, not a cross-message switch", async () => {
    const result = await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);
    expect(result.crossMessageModelSwitch).toBe(false);
  });

  it("a Phi request after a Qwen request: true", async () => {
    await executeRoutingPlan(genPlan("qwen-1.5b"), { query: "hi" }, resolveModel);
    const result = await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);
    expect(result.crossMessageModelSwitch).toBe(true);
  });

  it("Phi followed by Phi: false", async () => {
    await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);
    const result = await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);
    expect(result.crossMessageModelSwitch).toBe(false);
  });

  it("Phi followed by Qwen: true", async () => {
    await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);
    const result = await executeRoutingPlan(genPlan("qwen-1.5b"), { query: "hi" }, resolveModel);
    expect(result.crossMessageModelSwitch).toBe(true);
  });

  it("a failed model load leaves residency as it was: no false-positive cross-message switch", async () => {
    // Phi stays resident from a prior request; this one asks for a model
    // that resolveModel cannot find at all, so ensureModelLoaded never
    // calls load() and the real resident state (read fresh from
    // getModelInfo(), never assumed) is genuinely unchanged.
    await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);
    const result = await executeRoutingPlan(genPlan("does-not-exist"), { query: "hi" }, resolveModel);
    expect(result.warnings).toContain("generate-step-failed-no-model");
    expect(loadMock).toHaveBeenCalledTimes(1); // only the first (Phi) request actually loaded anything
    expect(result.crossMessageModelSwitch).toBe(false);
  });

  it("a rejected load on a resolvable model is declared, not thrown — residency unchanged", async () => {
    // El gemelo que ejerce el fallo que el caso anterior nombra
    // (auditoría de dobles de la tanda 14): el modelo SÍ resuelve
    // y la carga se invoca y rechaza (fichero corrupto). La
    // conversión de ensureModelLoaded lo declara con
    // «model-unavailable:<id>» y el paso requerido añade la
    // segunda señal; la promesa resuelve, nunca rechaza.
    await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);
    loadMock.mockRejectedValueOnce(new Error("fichero corrupto"));
    const result = await executeRoutingPlan(genPlan("qwen-1.5b"), { query: "hi" }, resolveModel);
    expect(loadMock).toHaveBeenCalledTimes(2); // Phi cargó; la de Qwen se invocó y falló
    expect(loadMock).toHaveBeenLastCalledWith("models/qwen2.5-1.5b-instruct-q4km.gguf");
    expect(result.warnings).toContain("model-unavailable:qwen-1.5b");
    expect(result.warnings).toContain("generate-step-failed-no-model");
    expect(result.answer).toBe("");
    expect(mockResidentFilename).toBe("models/primary-llm.gguf");
    expect(result.crossMessageModelSwitch).toBe(false);
  });
});

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("Phase 7 timing and residency (modelResidency, modelLoadMs, ttftMs, generationLatencyMs)", () => {
  const genPlan = (modelId: string) =>
    plan({ steps: [{ id: "generate-0", type: "generate", modelId, required: true }] });

  it("cold load: nothing was resident before this request", async () => {
    const result = await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);
    expect(result.modelResidency).toBe("cold");
    expect(loadMock).toHaveBeenCalledTimes(1);
  });

  it("warm model: already resident, so load() is never called", async () => {
    await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);
    loadMock.mockClear();
    const result = await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);
    expect(result.modelResidency).toBe("resident");
    expect(result.modelLoadMs).toBe(0);
    expect(loadMock).not.toHaveBeenCalled();
  });

  it("Qwen -> Phi: a switch, with a real load() call", async () => {
    await executeRoutingPlan(genPlan("qwen-1.5b"), { query: "hi" }, resolveModel);
    const result = await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);
    expect(result.modelResidency).toBe("switched");
    expect(result.modelLoadMs).toBeGreaterThanOrEqual(0);
  });

  it("Phi -> Qwen: a switch, with a real load() call", async () => {
    await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);
    const result = await executeRoutingPlan(genPlan("qwen-1.5b"), { query: "hi" }, resolveModel);
    expect(result.modelResidency).toBe("switched");
    expect(result.modelLoadMs).toBeGreaterThanOrEqual(0);
  });

  it("ttftMs no longer includes the model-load time: a slow load() does not inflate it", async () => {
    // A load made deliberately slow (standing in for a real multi-GB
    // mmap cold start), then a fast, immediate first token. Were ttftMs
    // still measured from before load() (the old behavior, which mixed the two),
    // it would be >= the load delay; measured correctly, it is tiny.
    loadMock.mockImplementationOnce(async (filename: string) => {
      await delay(60);
      mockResidentFilename = filename;
    });
    generateMock.mockImplementationOnce(async (opts: any) => {
      opts.onToken?.("hi");
      return "mock answer";
    });

    const result = await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);

    expect(result.modelLoadMs).toBeGreaterThanOrEqual(50);
    expect(result.ttftMs).toBeLessThan(30);
  });

  it("generationLatencyMs measures the post-first-token part of generate(), not the whole call", async () => {
    generateMock.mockImplementationOnce(async (opts: any) => {
      opts.onToken?.("h");
      await delay(30);
      opts.onToken?.("i");
      return "mock answer";
    });

    const result = await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel);

    expect(result.generationLatencyMs).toBeGreaterThanOrEqual(20);
  });

  it("no generate step ran at all: the timing fields stay undefined, not zero (an honest 'not measured', never a fabricated fast time)", async () => {
    const result = await executeRoutingPlan(genPlan("does-not-exist"), { query: "hi" }, resolveModel);
    expect(result.modelResidency).toBeUndefined();
    expect(result.modelLoadMs).toBeUndefined();
    expect(result.ttftMs).toBeUndefined();
    expect(result.generationLatencyMs).toBeUndefined();
  });

  it("cancellation (shouldStop already true): no timing field is fabricated", async () => {
    const result = await executeRoutingPlan(genPlan("phi"), { query: "hi" }, resolveModel, { shouldStop: () => true });
    expect(result.stopped).toBe(true);
    expect(result.modelLoadMs).toBeUndefined();
    expect(result.ttftMs).toBeUndefined();
  });
});

describe("prompt format selection", () => {
  const generatePlan = (modelId: string) =>
    plan({ steps: [{ id: "generate-0", type: "generate", modelId, required: true, maxTokens: 64 }], selectedModelIds: [modelId] });

  beforeEach(() => {
    mockEmbeddedTemplate = false;
    hasEmbeddedChatTemplateMock.mockClear();
  });

  it('"if-embedded" takes the model\'s own chat template when its GGUF ships one', async () => {
    mockEmbeddedTemplate = true;
    const models = { phi: { id: "phi", filename: "models/primary-llm.gguf", usesChatTemplate: "if-embedded" as const } };
    const result = await executeRoutingPlan(generatePlan("phi"), { query: "How do vaccines work?" }, (id) => models[id as "phi"]);
    const opts = generateMock.mock.calls[0][0];
    expect(opts.messages).toBeDefined();
    expect(opts.prompt).toBeUndefined();
    expect(result.promptFormat).toBe("chat-template");
  });

  it('"if-embedded" falls back to the plain prompt when the GGUF carries no template', async () => {
    mockEmbeddedTemplate = false;
    const models = { x: { id: "x", filename: "models/x.gguf", usesChatTemplate: "if-embedded" as const } };
    const result = await executeRoutingPlan(generatePlan("x"), { query: "How do vaccines work?" }, (id) => models[id as "x"]);
    expect(generateMock.mock.calls[0][0].prompt).toBeDefined();
    expect(result.promptFormat).toBe("plain");
  });

  it("explicit flags skip the GGUF check, so live chat formatting stays unchanged", async () => {
    mockEmbeddedTemplate = true;
    const phiResult = await executeRoutingPlan(generatePlan("phi"), { query: "hi" }, resolveModel);
    expect(generateMock.mock.calls[0][0].prompt).toBeDefined();
    expect(phiResult.promptFormat).toBe("plain");

    mockEmbeddedTemplate = false;
    const qwenResult = await executeRoutingPlan(generatePlan("qwen-1.5b"), { query: "hi" }, resolveModel);
    expect(generateMock.mock.calls[1][0].messages).toBeDefined();
    expect(qwenResult.promptFormat).toBe("chat-template");
    expect(hasEmbeddedChatTemplateMock).not.toHaveBeenCalled();
  });
});

describe("P1.4 verify step chat template", () => {
  const verifyPlan = () =>
    plan({
      steps: [
        { id: "retrieve-0", type: "retrieve", required: false },
        { id: "generate-1", type: "generate", modelId: "phi", required: true },
        { id: "verify-2", type: "verify", modelId: "qwen-1.5b", required: false },
      ],
    });
  const chunks = [{ chunkId: "c1", docId: "d1", title: "T", body: "B", score: 1, matchType: "hybrid" as const }];

  beforeEach(() => {
    mockEmbeddedTemplate = false;
    hasEmbeddedChatTemplateMock.mockClear();
    retrieveMock.mockResolvedValue(chunks);
  });

  it("sin template: verify usa prompt hand-built", async () => {
    generateMock.mockResolvedValueOnce("mock answer").mockResolvedValueOnce("SUPPORTED. Yes.");
    const result = await executeRoutingPlan(verifyPlan(), { query: "hi" }, resolveModel);
    expect(result.verification.status).toBe("passed");
    const verifyCall = generateMock.mock.calls[1][0];
    expect(verifyCall.prompt).toContain("SUPPORTED");
    expect(verifyCall.messages).toBeUndefined();
  });

  it("con template: verify usa messages", async () => {
    mockEmbeddedTemplate = true;
    generateMock.mockResolvedValueOnce("mock answer").mockResolvedValueOnce("SUPPORTED. Yes.");
    const result = await executeRoutingPlan(verifyPlan(), { query: "hi" }, resolveModel);
    expect(result.verification.status).toBe("passed");
    const verifyCall = generateMock.mock.calls[1][0];
    expect(verifyCall.messages).toBeDefined();
    expect(verifyCall.prompt).toBeUndefined();
    const roles = verifyCall.messages.map((m: { role: string }) => m.role);
    expect(roles).toEqual(["system", "user"]);
    const joined = verifyCall.messages.map((m: { content: string }) => m.content).join("\n");
    expect(joined).toContain("SUPPORTED");
  });
});

describe("P1.5 verify bounded repair", () => {
  const verifyPlan = () =>
    plan({
      steps: [
        { id: "retrieve-0", type: "retrieve", required: false },
        { id: "generate-1", type: "generate", modelId: "phi", required: true },
        { id: "verify-2", type: "verify", modelId: "qwen-1.5b", required: false },
      ],
    });
  const chunks = [{ chunkId: "c1", docId: "d1", title: "T", body: "B", score: 1, matchType: "hybrid" as const }];

  beforeEach(() => {
    mockEmbeddedTemplate = false;
    hasEmbeddedChatTemplateMock.mockClear();
    retrieveMock.mockResolvedValue(chunks);
  });

  it("reintenta una vez ante formato inválido y acepta el reparo", async () => {
    generateMock
      .mockResolvedValueOnce("mock answer")
      .mockResolvedValueOnce("Hmm, maybe the evidence sort of agrees?")
      .mockResolvedValueOnce("SUPPORTED. The claim matches the evidence.");
    const result = await executeRoutingPlan(verifyPlan(), { query: "hi" }, resolveModel);
    expect(result.verification.status).toBe("passed");
    // generate + 2 verify attempts = 3 llamadas.
    expect(generateMock).toHaveBeenCalledTimes(3);
    // El reparo incluye el error de validación específico.
    const repairCall = generateMock.mock.calls[2][0];
    expect(repairCall.prompt).toMatch(/failed validation/i);
    expect(repairCall.prompt).toMatch(/SUPPORTED, PARTIAL, or UNSUPPORTED/);
  });

  it("fail closed: tras dos formatos inválidos queda uncertain (nunca más de 2 intentos)", async () => {
    generateMock
      .mockResolvedValueOnce("mock answer")
      .mockResolvedValueOnce("garbage one")
      .mockResolvedValueOnce("garbage two");
    const result = await executeRoutingPlan(verifyPlan(), { query: "hi" }, resolveModel);
    expect(result.verification.status).toBe("uncertain");
    expect(generateMock).toHaveBeenCalledTimes(3);
  });

  it("NO reintenta ante un veredicto PARTIAL legítimo", async () => {
    generateMock
      .mockResolvedValueOnce("mock answer")
      .mockResolvedValueOnce("PARTIAL. Only partly supported.");
    const result = await executeRoutingPlan(verifyPlan(), { query: "hi" }, resolveModel);
    expect(result.verification.status).toBe("uncertain");
    // Solo 1 intento de verify: PARTIAL es un veredicto válido, no un fallo de formato.
    expect(generateMock).toHaveBeenCalledTimes(2);
  });
});
