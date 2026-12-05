/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * orchestrator.stopSignal.test.ts — cura 3 de la caza
 * post-E12, ronda 2 (hallazgo 1, ALTA): la investigación
 * profunda se cancela de verdad.
 *
 * El defecto, medido en la caza: `runDeepResearch` solo
 * recibía un `shouldStop`; ninguna de las cuatro
 * generaciones internas (descomposición, pasadas,
 * contraste, síntesis) recibía la señal, así que parar
 * durante la síntesis no interrumpía nada hasta que la
 * etapa acababa por su plazo. Y cuando la consulta entre
 * pasadas sí disparaba, la rama profunda del pipeline no
 * leía `deep.stopped`: servía el informe vacío como
 * turno completo (su gemela del pipeline va en
 * turnPipeline.test.ts).
 *
 * La forma es la del ejecutor (executor.stopSignal): la
 * señal viaja como GETTER (`signal: () => input.signal`)
 * y cada generación la entrega en su llamada; la fachada
 * ya resuelve con el parcial en vuelo al abortar. Tras
 * la síntesis, si la parada llegó, la corrida devuelve
 * el parcial con `stopped: true`, sin juez final ni
 * recibo: es el contrato de la ruta del modelo.
 *
 * El doble del motor imita el contrato real: solo oye
 * la parada si su llamada traía la señal; sin ella corre
 * hasta su fin. Esa fidelidad es la que hace que cada
 * caso nazca en rojo por la causa exacta.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const generateMock = vi.fn();
const retrieveMock = vi.fn();
let mockHasTemplate = false;

vi.mock("../inference/LlamaEngine.js", () => ({
  llamaEngine: {
    generate: (opts: any) => generateMock(opts),
    hasEmbeddedChatTemplate: () => mockHasTemplate,
    countTokens: () => 10,
    getModelInfo: () => null,
  },
}));

vi.mock("../rag/retrieve.js", () => ({
  retrieve: (query: string) => retrieveMock(query),
  assemblePrompt: () => "mock sub-question prompt",
}));

import { runDeepResearch } from "./orchestrator.js";

const SYNTH_MARKER = "synthesizing multiple research perspectives";
const DECOMPOSE_MARKER = "Split this research question";

function chunk(i: number) {
  return { chunkId: `c${i}`, docId: `c${i}`, title: `Title ${i}`, body: `Body ${i}`, score: 0.9 };
}

interface Call {
  prompt: string;
  signal?: AbortSignal;
}

let calls: Call[] = [];

/**
 * El guion de la corrida: descompone en 2 subpreguntas,
 * cada pasada responde con fuentes, y la síntesis se
 * comporta según el caso. El juez (por pasada y final)
 * recibe su veredicto apoyado de siempre.
 */
function scriptRun(opts: { onSynthesize?: (call: Call) => Promise<string> } = {}) {
  calls = [];
  generateMock.mockImplementation(async (genOpts: any) => {
    const call: Call = { prompt: String(genOpts?.prompt ?? ""), signal: genOpts?.signal };
    calls.push(call);
    if (call.prompt.startsWith(DECOMPOSE_MARKER)) {
      return "What are the benefits?\nWhat are the risks?";
    }
    if (call.prompt.includes(SYNTH_MARKER)) {
      return opts.onSynthesize ? opts.onSynthesize(call) : "Informe final [1].";
    }
    if (call.prompt === "mock sub-question prompt") return "respuesta de la pasada [1]";
    // El juez y cualquier otra generación del pipeline.
    return "SUPPORTED. Todo concuerda.";
  });
  retrieveMock.mockImplementation(async () => [chunk(1), chunk(2)]);
}

beforeEach(() => {
  generateMock.mockReset();
  retrieveMock.mockReset();
  mockHasTemplate = false;
  calls = [];
});

describe("Cura 3 de la ronda 2 · la señal llega a las generaciones de la investigación (H-1)", () => {
  it("la generación en vuelo recibe la señal: descomposición, pasadas y síntesis la entregan en su llamada", async () => {
    scriptRun();
    const controller = new AbortController();
    const result = await runDeepResearch(
      "query",
      undefined,
      undefined,
      200,
      undefined,
      undefined,
      () => controller.signal.aborted,
      "en",
      { signal: () => controller.signal },
    );
    expect(result.answer.length).toBeGreaterThan(0);
    const decompose = calls.filter((c) => c.prompt.startsWith(DECOMPOSE_MARKER));
    const passes = calls.filter((c) => c.prompt === "mock sub-question prompt");
    const synth = calls.filter((c) => c.prompt.includes(SYNTH_MARKER));
    expect(decompose.length).toBeGreaterThanOrEqual(1);
    expect(passes.length).toBeGreaterThanOrEqual(1);
    expect(synth.length).toBeGreaterThanOrEqual(1);
    for (const c of [...decompose, ...passes, ...synth]) {
      expect(c.signal).toBe(controller.signal);
    }
  });

  it("parar en la síntesis: la corrida devuelve el parcial con su marca, sin juez final ni recibo", async () => {
    const controller = new AbortController();
    const PARTIAL = "Informe parcial hasta la parada";
    scriptRun({
      onSynthesize: async (call) => {
        // La pulsación llega a mitad de la síntesis: el
        // motor resuelve con el parcial SOLO si su llamada
        // traía la señal; sin ella, la generación correría
        // hasta su fin y este guion no es el mundo.
        controller.abort();
        return call.signal?.aborted ? PARTIAL : "Informe entero sin parada.";
      },
    });
    const result = await runDeepResearch(
      "query",
      undefined,
      undefined,
      200,
      undefined,
      undefined,
      () => controller.signal.aborted,
      "en",
      { signal: () => controller.signal },
    );
    expect(result.stopped).toBe(true);
    expect(result.answer).toBe(PARTIAL);
    // Nada corre tras la síntesis: ni el juez final ni
    // otra generación envuelve la respuesta parada.
    const synthIdx = calls.findIndex((c) => c.prompt.includes(SYNTH_MARKER));
    expect(synthIdx).toBeGreaterThanOrEqual(0);
    expect(calls.length).toBe(synthIdx + 1);
    expect(result.receipt).toBeUndefined();
  });

  it("guarda · sin parada: la corrida completa termina con su informe y sin marca", async () => {
    scriptRun();
    const controller = new AbortController();
    const result = await runDeepResearch(
      "query",
      undefined,
      undefined,
      200,
      undefined,
      undefined,
      () => controller.signal.aborted,
      "en",
      { signal: () => controller.signal },
    );
    expect(result.stopped ?? false).toBe(false);
    expect(result.answer.length).toBeGreaterThan(0);
    expect(result.noSourcesFound).toBe(false);
  });
});
