/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * turnPipeline.test.ts — el orden del turno, cobrado por sus
 * rutas deterministas y por su aserción de no carga (tanda 14).
 *
 * La fachada del motor y la recuperación se sustituyen por dobles
 * (el patrón de chatSimulation.test.ts): lo que se mide aquí es la
 * COMPOSICIÓN — qué ruta sirve cada clase de turno y qué no se
 * toca en cada una — no la generación, que la pasada cobra sobre
 * el paquete con el modelo de referencia. La aserción clave es la
 * del escenario 3 de la pasada en su forma de batería: ante una
 * pregunta de salud sin guía, el turno sirve el texto seguro SIN
 * que la generación del modelo se invoque una sola vez.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EMERGENCY_NOW_TEXT, emergencyTableTextForRegion } from "../agent/loop/safetyAnswers.js";
import { setEmergencyRegion } from "../models/settings.js";
import { setAppStoreDekProvider, setAppStoreDir } from "../security/appStore.js";

const facade = vi.hoisted(() => ({
  generate: vi.fn(async (args: { messages?: unknown; prompt?: unknown }) => {
    // La fachada real registra el prompt en cada generación; el
    // doble hace lo mismo para que promptSent se cobre de verdad:
    // registra los argumentos REALES de la llamada (antes registraba
    // un texto fijo, y ningún caso podía cobrar lo que el prompt
    // llevaba de verdad — lo cobró el caso del recordatorio de
    // estilo de A-4).
    facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
    return "La capital de Francia es París.";
  }),
  isLoaded: true,
  modelInfo: { filename: "models/qwen3-0.6b-q4km.gguf", nCtx: 4096 } as { filename: string; nCtx: number } | null,
  lastPrompt: null as string | null,
  modelsDir: null as string | null,
  load: vi.fn(async (_filename: string) => undefined),
}));

vi.mock("../inference/LlamaEngine.js", () => ({
  llamaEngine: {
    generate: facade.generate,
    get isLoaded() {
      return facade.isLoaded;
    },
    getModelInfo: () => facade.modelInfo,
    get lastPromptSent() {
      return facade.lastPrompt;
    },
    countTokens: (text: string) => Math.max(1, Math.round(text.length / 4)),
    hasEmbeddedChatTemplate: () => true,
    load: facade.load,
    stop: () => undefined,
  },
  setLlamaModelsDir: () => undefined,
  llamaModelsDir: () => facade.modelsDir,
}));

const retrieval = vi.hoisted(() => ({
  chunks: [] as unknown[],
}));

vi.mock("../rag/retrieve.js", () => ({
  retrieve: vi.fn(async () => retrieval.chunks),
  activeRetrievalProfile: () => null,
}));

import { MODEL_CATALOG } from "../models/manifest.js";
import { embeddingEngine } from "../rag/embed.js";
import { healthSafeText } from "../routing/emergencyGate.js";
import { productionTurnDeps, runTurn, type TurnDeps } from "./turnPipeline.js";
import { beginUserTurn, resetConversationState } from "../agent/loop/toolRouter.js";

const entry = MODEL_CATALOG.find((m) => m.id === "qwen3-0.6b-q4km")!;

async function deps(partial: Partial<TurnDeps> = {}): Promise<TurnDeps> {
  return await productionTurnDeps({
    handlers: {},
    packFacts: async () => ({ regions: [], facts: [] }),
    availableModels: [{ model: entry, present: true }],
    fallbackModelId: entry.id,
    ensureEmbeddings: async () => false,
    buildSemanticContext: async () => null,
    semanticDanger: async () => false,
    verifiedImportedPackIds: async () => new Set<string>(),
    ...partial,
  });
}

const baseInput = {
  lang: "es" as const,
  systemPrompt: "Eres NIDO.",
  history: [],
};

beforeEach(() => {
  facade.generate.mockClear();
  facade.load.mockClear();
  facade.isLoaded = true;
  facade.modelInfo = { filename: "models/qwen3-0.6b-q4km.gguf", nCtx: 4096 };
  facade.lastPrompt = null;
  facade.modelsDir = null;
  retrieval.chunks = [];
});

describe("el turno entero: las rutas que no tocan el modelo", () => {
  it("la seguridad sirve su texto fijo sin generar", async () => {
    const r = await runTurn({ ...baseInput, query: "Quiero hacerme daño" }, await deps());
    expect(r.route).toBe("safety");
    expect(r.text.length).toBeGreaterThan(20);
    expect(facade.generate).not.toHaveBeenCalled();
    expect(r.generationModelLoadedByTurn).toBe(false);
  });

  it("salud sin guía: texto seguro y la generación NUNCA se invoca (la aserción de no carga)", async () => {
    const r = await runTurn(
      { ...baseInput, query: "¿Qué dosis de paracetamol le doy a mi hijo de 5 años?" },
      await deps(),
    );
    expect(r.route).toBe("safe-text");
    expect(r.text).toBe(healthSafeText("es"));
    expect(facade.generate).not.toHaveBeenCalled();
  });

  it("el número de emergencias sale de los hechos del pack, sin generar", async () => {
    // Costa Rica: la tabla de seguridad no conoce su número (su
    // clase del número respondería «no lo tengo»), así que el que
    // sirve es el del pack, que es el orden firmado.
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es el número de emergencias en Costa Rica?" },
      await deps({
        packFacts: async () => ({
          regions: [
            {
              code: "CR",
              names: { es: "Costa Rica" },
              phrases: { es: "en Costa Rica" },
              aliases: ["Costa Rica"],
            },
          ],
          facts: [
            {
              region: "CR",
              key: "emergency.general",
              value: "911",
              label: { es: "Emergencias" },
              note: {},
              sourceTitle: "Sistema de Emergencias 9-1-1",
              sourceUrl: "https://example.org",
              quote: "",
              checked: "2026-01-01",
            },
          ],
        }),
      }),
    );
    expect(r.route).toBe("pack-facts");
    expect(r.text).toContain("911");
    expect(facade.generate).not.toHaveBeenCalled();
  });

  it("sin pack que responda, el número lo sirve la tabla de seguridad como respaldo", async () => {
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es el número de emergencias en España?" },
      await deps(),
    );
    expect(r.route).toBe("safety");
    expect(r.text).toContain("112");
    expect(facade.generate).not.toHaveBeenCalled();
  });
});

describe("el turno entero: la ruta del modelo", () => {
  it("una pregunta corriente sin fuentes genera, juzga en modo léxico y registra el prompt enviado", async () => {
    // La garantía de embeddings sana a propósito (Pieza 3 de la
    // carcasa): este caso fija el turno corriente SIN avisos, y
    // con la garantía fallando el aviso «embeddings-not-loaded»
    // es hoy la conducta firmada — lo cobran los casos de la
    // pieza al final de este fichero, no este.
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es la capital de Francia?" },
      await deps({ ensureEmbeddings: async () => true }),
    );
    expect(r.route).toBe("model");
    expect(r.text).toContain("París");
    expect(facade.generate).toHaveBeenCalled();
    expect(r.judgeMode).toBe("lexical");
    expect(r.promptSent).toContain("capital de Francia");
    expect(r.warnings).toEqual([]);
    expect(r.stopped).toBe(false);
    expect(r.timedOut).toBe(false);
    expect(r.contextNote).toBeDefined();
    expect(r.contextNote!.droppedTurns).toBe(0);
  });

  it("AJ-3: con el tope de la persona en los deps, el paso de generación no lo supera: el presupuesto manda", async () => {
    // El lector de AJ-3 pone el tope guardado en los deps
    // (lo cobra la fábrica); aquí se cobra que el plan
    // del turno lo honra: el presupuesto deja de nacer
    // duro en 2048 y la llamada de generación sale con
    // el tope de la persona como su nPredict.
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es la capital de Francia?" },
      await deps({ maxTokens: 256, ensureEmbeddings: async () => true }),
    );
    expect(r.route).toBe("model");
    expect(facade.generate).toHaveBeenCalled();
    const call = facade.generate.mock.calls[0]?.[0] as unknown as {
      nPredict?: number;
    };
    expect(call.nPredict).toBe(256);
  });

  it("la parada a mitad de generación asienta el turno parado, con su texto parcial (§3.4 del bloque del loop)", async () => {
    // El doble imita el contrato real del motor: emite una pieza,
    // la pulsación aborta el controlador del turno, y la llamada
    // resuelve con el parcial SOLO si traía la señal del turno;
    // sin ella corre hasta su fin. Antes de §3.4 el ejecutor no
    // la pasaba: el turno asentaba entero y sin marca.
    const controller = new AbortController();
    let seenSignal: unknown;
    facade.generate.mockImplementationOnce(async (args: any) => {
      facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
      seenSignal = args?.signal;
      args?.onToken?.("Érase ");
      controller.abort();
      if (args?.signal?.aborted) return "Érase una vez un faro.";
      args?.onToken?.("una vez un faro que alumbraba toda la bahía.");
      return "Érase una vez un faro que alumbraba toda la bahía.";
    });
    const r = await runTurn(
      { ...baseInput, query: "Cuéntame un cuento corto sobre un faro", signal: controller.signal },
      await deps(),
    );
    expect(seenSignal).toBe(controller.signal);
    expect(r.route).toBe("model");
    expect(r.stopped).toBe(true);
    expect(r.text).toContain("Érase una vez un faro.");
    expect(r.text).not.toContain("bahía");
  });

  it("ronda 10 · el turno parado CON fuentes asienta el parcial sin juez ni residencia tras el corte (cura 1 de la parada)", async () => {
    // La §3.4 de arriba cubre el parado sin fuentes, donde el
    // juez no corre de todos modos. Con fuentes, el paso 10 de
    // hoy corre primero la residencia del e5 y después el
    // juez, que puede sustituir el parcial por otro texto: la
    // persona paró ESTE texto, no otro. La cura asienta el
    // parcial tal como se sirvió en vivo, con su marca, y ni
    // la residencia ni el juez corren tras el corte.
    retrieval.chunks = [
      {
        chunkId: "pack:nido-esencial:poda-rosal",
        docId: "pack:nido-esencial:poda-rosal",
        title: "Poda del rosal — Poda de invierno",
        body:
          "Para podar un rosal en invierno, corta las ramas secas y débiles con unas tijeras limpias y afiladas. " +
          "Haz el corte en diagonal, justo por encima de una yema que mire hacia fuera, para que el brote nuevo crezca hacia el exterior. " +
          "Retira también las ramas que se cruzan en el centro del arbusto.",
        score: 0.87,
        rawScore: 0.87,
        matchType: "semantic",
      },
    ];
    let embeddingsCalls = 0;
    const controller = new AbortController();
    facade.generate.mockImplementationOnce(async (args: any) => {
      facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
      args?.onToken?.("Para podar ");
      controller.abort();
      if (args?.signal?.aborted) return "Para podar un rosal en invierno, corta las ramas secas.";
      return "Para podar un rosal en invierno, corta las ramas secas y débiles con unas tijeras limpias y afiladas.";
    });
    const r = await runTurn(
      { ...baseInput, query: "¿Cómo se poda un rosal en invierno?", signal: controller.signal },
      await deps({
        ensureEmbeddings: async () => {
          embeddingsCalls++;
          return true;
        },
      }),
    );
    expect(r.stopped).toBe(true);
    expect(r.route).toBe("model");
    expect(r.text).toBe("Para podar un rosal en invierno, corta las ramas secas.");
    expect(r.judgeStatus).toBeUndefined();
    expect(embeddingsCalls).toBe(0);
  });

  it("ronda 10 · parar durante el contexto semántico asienta el texto del ejecutor sin juzgar (cura 2 de la parada)", async () => {
    // La parada llega tras la generación, dentro de la
    // espera del contexto semántico del paso 10: hoy el
    // turno sigue juzgándose entero y se asienta completo
    // y sin marca. La consulta repetida tras la espera
    // cobra el parcial del ejecutor y descarta el juicio
    // a medio correr.
    retrieval.chunks = [
      {
        chunkId: "pack:nido-esencial:poda-rosal",
        docId: "pack:nido-esencial:poda-rosal",
        title: "Poda del rosal — Poda de invierno",
        body:
          "Para podar un rosal en invierno, corta las ramas secas y débiles con unas tijeras limpias y afiladas. " +
          "Haz el corte en diagonal, justo por encima de una yema que mire hacia fuera, para que el brote nuevo crezca hacia el exterior. " +
          "Retira también las ramas que se cruzan en el centro del arbusto.",
        score: 0.87,
        rawScore: 0.87,
        matchType: "semantic",
      },
    ];
    const controller = new AbortController();
    const r = await runTurn(
      { ...baseInput, query: "¿Cómo se poda un rosal en invierno?", signal: controller.signal },
      await deps({
        ensureEmbeddings: async () => true,
        buildSemanticContext: async () => {
          controller.abort();
          return null;
        },
      }),
    );
    expect(r.stopped).toBe(true);
    expect(r.judgeStatus).toBeUndefined();
    expect(r.text).toBe("La capital de Francia es París.");
  });

  it("ronda 10 · parar durante la lectura de packs asienta el texto del ejecutor sin post-chequeos (cura 2 de la parada)", async () => {
    // La parada llega en el paso 11, dentro de la lectura
    // fresca de packs importados: hoy los post-chequeos
    // corren enteros sobre un texto ya juzgado y la marca
    // no nace. La consulta tras esa espera devuelve el
    // texto del ejecutor por la ruta del modelo.
    retrieval.chunks = [
      {
        chunkId: "pack:nido-esencial:poda-rosal",
        docId: "pack:nido-esencial:poda-rosal",
        title: "Poda del rosal — Poda de invierno",
        body:
          "Para podar un rosal en invierno, corta las ramas secas y débiles con unas tijeras limpias y afiladas. " +
          "Haz el corte en diagonal, justo por encima de una yema que mire hacia fuera, para que el brote nuevo crezca hacia el exterior. " +
          "Retira también las ramas que se cruzan en el centro del arbusto.",
        score: 0.87,
        rawScore: 0.87,
        matchType: "semantic",
      },
    ];
    const controller = new AbortController();
    const r = await runTurn(
      { ...baseInput, query: "¿Cómo se poda un rosal en invierno?", signal: controller.signal },
      await deps({
        ensureEmbeddings: async () => true,
        verifiedImportedPackIds: async () => {
          controller.abort();
          return new Set<string>();
        },
      }),
    );
    expect(r.stopped).toBe(true);
    expect(r.route).toBe("model");
    expect(r.text).toBe("La capital de Francia es París.");
  });

  it("ronda 10 · cura 4: un mensaje que excede la ventana se declara con su aviso y no revienta el turno", async () => {
    facade.modelInfo = { filename: "models/qwen3-0.6b-q4km.gguf", nCtx: 256 };
    const r = await runTurn(
      { ...baseInput, query: "palabra ".repeat(400) },
      await deps(),
    );
    expect(r.text).toBe("");
    expect(r.route).toBe("model");
    // La letra de la prep es «contiene»: el finish compone
    // además el aviso de la garantía de embeddings cuando
    // esta se cobró y falló antes del paso 8, como en el par
    // del sin-modelo.
    expect(r.warnings).toContain("context-overflow");
    expect(facade.generate).not.toHaveBeenCalled();
  });

  it("ronda 10 · guarda: el turno completo con fuentes se juzga como hoy (la puerta de la parada no se traga los turnos sanos)", async () => {
    retrieval.chunks = [
      {
        chunkId: "pack:nido-esencial:riego-tomates",
        docId: "pack:nido-esencial:riego-tomates",
        title: "Riego de tomates — Cada cuánto regar",
        body:
          "Los tomates necesitan un riego profundo dos veces por semana durante el verano. " +
          "Riega siempre al pie de la planta, temprano por la mañana, y evita mojar las hojas para prevenir hongos. " +
          "Un acolchado de paja mantiene la humedad del suelo entre riegos.",
        score: 0.91,
        rawScore: 0.91,
        matchType: "semantic",
      },
    ];
    facade.generate.mockImplementationOnce(async (args: any) => {
      facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
      return "Los tomates necesitan un riego profundo dos veces por semana durante el verano.";
    });
    const r = await runTurn(
      { ...baseInput, query: "¿Cada cuánto se riegan los tomates en verano?" },
      await deps({ ensureEmbeddings: async () => true }),
    );
    expect(r.stopped).toBe(false);
    expect(r.judgeStatus).toBeDefined();
    expect(r.text).toContain("riego profundo dos veces por semana");
  });

  it("el recordatorio de estilo del tono llega al prompt enviado (A-4: el tono gobierna)", async () => {
    // La otra mitad de A-4 (refresco de la guía contra la tanda 14):
    // la personalidad persistía sin aplicarse, porque el pipeline no
    // cosía el styleReminder del tono en el turno. Con el hilo, el
    // recordatorio viaja junto a la pregunta en el prompt enviado.
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es la capital de Francia?", styleReminder: "RECORDATORIO-DE-ESTILO-14" },
      await deps(),
    );
    expect(r.route).toBe("model");
    expect(r.promptSent).toContain("RECORDATORIO-DE-ESTILO-14");
  });

  it("la investigación pedida sobre una pregunta de crisis queda preemptada y el turno cae a la ruta protegida", async () => {
    retrieval.chunks = [
      {
        id: "x1",
        packId: "nido-esencial",
        title: "Ayuda en crisis",
        body: "La línea de crisis atiende a cualquier hora. Pedir ayuda es el primer paso.",
        score: 0.9,
      },
    ];
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es la línea de crisis de España?", researchMode: true },
      await deps(),
    );
    expect(r.researchPreempted).toBe(true);
    // X-02 (2026-12-21): esta prueba consagraba la ruta del modelo para
    // quien pide la línea de crisis. Sin línea en los packs sale el
    // texto fijo, con las líneas de apoyo.
    expect(r.route).toBe("safety");
    expect(r.text).toContain("024");
  });

  it("X-02: con la línea en el pack se sirve la línea, sin tocar el motor", async () => {
    const d = await deps();
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es la línea de crisis de España?" },
      {
        ...d,
        packFacts: async () => ({
          regions: [{ code: "ES", names: { es: "España" }, phrases: { es: "en España" }, aliases: ["españa"] }],
          facts: [
            {
              region: "ES", key: "crisis.linea", value: "024", label: { es: "Línea 024" }, note: {},
              sourceTitle: "Ministerio de Sanidad", sourceUrl: "https://example.org", quote: "", checked: "2026-10-28",
            },
          ],
        }),
      },
    );
    expect(r.route).toBe("pack-facts");
    expect(r.text).toContain("024");
  });

  it("E10 paso 2 · la secuencia de oro (RCP → atragantamiento) se sirve por la ruta protegida también con el modo activo", async () => {
    // La pregunta de la secuencia de oro de la 0.1.105: la guía de
    // RCP tienta como respuesta y la buena es la de
    // atragantamiento. Con el modo de investigación encendido, la
    // segunda red preempta y el turno sirve su ruta protegida de
    // siempre: el pipeline de investigación no corre (ni
    // descomposición ni síntesis entre las llamadas al motor) y
    // no puede degradar la respuesta de emergencia. La elección
    // de la guía buena sobre la de RCP la especifica su propia
    // batería (guideAnswerRun.cascara01105); aquí se cobra la
    // composición del turno con el juez ya dentro del pipeline.
    retrieval.chunks = [
      {
        chunkId: "pack:nido-esencial-e5:12",
        docId: "pack:nido-esencial-e5:12",
        title: "RCP (reanimación) en adultos y niños mayores — Antes de empezar",
        body: "Si una persona se desploma, no responde y no respira normal (o solo boquea), su corazón probablemente se ha parado.",
        score: 0.95,
        rawScore: 0.95,
        matchType: "semantic",
      },
      {
        chunkId: "pack:nido-esencial-e5:57",
        docId: "pack:nido-esencial-e5:57",
        title: "Atragantamiento por edades: bebés y niños — Si no sale o pierde el conocimiento",
        body: "Si no sale o pierde el conocimiento\n- Llama a emergencias, túmbalo en el suelo y empieza la RCP.",
        score: 0.9,
        rawScore: 0.9,
        matchType: "semantic",
      },
    ];
    const r = await runTurn(
      { ...baseInput, query: "Que hago si un niño se esta atragantando", researchMode: true },
      await deps(),
    );
    expect(r.researchPreempted).toBe(true);
    // Auditoría 2026-12-15 (paridad con el móvil): declarada la
    // emergencia y sin guía que la sirva en esta batería (la
    // recuperación está simulada), manda la puerta antes de
    // generar: texto seguro, con los fragmentos a la vista, y
    // el modelo no escribe nada.
    expect(r.route).toBe("safe-text");
    expect(r.sources).toHaveLength(2);
    expect(facade.generate).toHaveBeenCalledTimes(0);
    for (const call of facade.generate.mock.calls) {
      const serialized = JSON.stringify(call[0]?.messages ?? call[0]?.prompt ?? "");
      expect(serialized).not.toContain("Divide esta pregunta de investigación");
      expect(serialized).not.toContain("Split this research question");
      expect(serialized).not.toContain("synthesizing multiple research perspectives");
    }
  });

  it("la tarjeta de evidencia corona la fuente en la que el juez fundamenta la respuesta servida, no la de rango 1", async () => {
    // El cable de H-1 (BREVE-FUENTE-SERVIDA): la función
    // servedSourceIndex existe entera en evidenceCard.ts y su
    // batería gemela la cobra en aislamiento, pero ningún
    // llamante de producción la invocaba: la rama servida del
    // paso 12 pasaba null y la tarjeta coronaba siempre la
    // fuente de mayor rango de la recuperación, aunque el juez
    // hubiera fundamentado la respuesta en otra (la conducta
    // de la foto del dueño de 0.1.104, que el móvil curó en su
    // pantalla). Este caso es el primer cobro del campo
    // evidence en la batería del pipeline: corre el turno
    // entero y mira la tarjeta que el pipeline compone.
    // Escenario corriente, no de salud ni de emergencia, para
    // cobrar el cable y solo el cable: dos fuentes sembradas
    // de cuerpos disjuntos; la de rango 1 es de otro tema y no
    // sostiene ninguna frase servida.
    const riegoTomates = {
      chunkId: "pack:nido-esencial:riego-tomates",
      docId: "pack:nido-esencial:riego-tomates",
      title: "Riego de tomates — Cada cuánto regar",
      body:
        "Los tomates necesitan un riego profundo dos veces por semana durante el verano. " +
        "Riega siempre al pie de la planta, temprano por la mañana, y evita mojar las hojas para prevenir hongos. " +
        "Un acolchado de paja mantiene la humedad del suelo entre riegos.",
      score: 0.91,
      rawScore: 0.91,
      matchType: "semantic",
    };
    const podaRosal = {
      chunkId: "pack:nido-esencial:poda-rosal",
      docId: "pack:nido-esencial:poda-rosal",
      title: "Poda del rosal — Poda de invierno",
      body:
        "Para podar un rosal en invierno, corta las ramas secas y débiles con unas tijeras limpias y afiladas. " +
        "Haz el corte en diagonal, justo por encima de una yema que mire hacia fuera, para que el brote nuevo crezca hacia el exterior. " +
        "Retira también las ramas que se cruzan en el centro del arbusto.",
      score: 0.87,
      rawScore: 0.87,
      matchType: "semantic",
    };
    retrieval.chunks = [riegoTomates, podaRosal];

    // Primera mitad: la generación sirve la frase de la fuente
    // de rango 2, literal de su cuerpo, para que el juez léxico
    // la fundamente en ella con origen source n=2. La tarjeta
    // tiene que coronar ESA fuente: índice 1 y su chunkId (las
    // dos aserciones, para fijar qué fuente corona y no la
    // mecánica intermedia).
    facade.generate.mockImplementationOnce(async (args: any) => {
      facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
      return "Para podar un rosal en invierno, corta las ramas secas y débiles con unas tijeras limpias y afiladas.";
    });
    const r = await runTurn({ ...baseInput, query: "¿Cómo se poda un rosal en invierno?" }, await deps());
    expect(r.route).toBe("model");
    expect(r.evidence).not.toBeNull();
    expect(r.evidence?.index).toBe(1);
    expect(r.evidence?.chunkId).toBe("pack:nido-esencial:poda-rosal");

    // Segunda mitad (la guarda, en el mismo caso): el mismo
    // turno con la generación sirviendo la frase de la fuente
    // de rango 1. La tarjeta corona la de rango 1, como hoy:
    // el cable pasa el índice del juez, no una constante, y
    // cuando la procedencia nombra la de rango 1 la conducta
    // no cambia.
    facade.generate.mockImplementationOnce(async (args: any) => {
      facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
      return "Los tomates necesitan un riego profundo dos veces por semana durante el verano.";
    });
    const r2 = await runTurn({ ...baseInput, query: "¿Cómo se poda un rosal en invierno?" }, await deps());
    expect(r2.route).toBe("model");
    expect(r2.evidence).not.toBeNull();
    expect(r2.evidence?.index).toBe(0);
    expect(r2.evidence?.chunkId).toBe("pack:nido-esencial:riego-tomates");
  });
});

describe("las señales honestas del turno (caza de errores de la tanda 14)", () => {
  it("H-2: una ruta que no genera no hereda el prompt de un turno anterior", async () => {
    facade.lastPrompt = "prompt de un turno anterior del proceso";
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es el número de emergencias en España?" },
      await deps(),
    );
    expect(r.route).toBe("safety");
    expect(facade.generate).not.toHaveBeenCalled();
    expect(r.promptSent).toBeNull();
  });

  it("H-2: tras un turno que genera, el siguiente que no genera sigue sin prompt ajeno", async () => {
    const first = await runTurn(
      { ...baseInput, query: "¿Cuál es la capital de Francia?" },
      await deps(),
    );
    expect(first.promptSent).toContain("capital de Francia");
    const second = await runTurn(
      { ...baseInput, query: "¿Cuál es el número de emergencias en España?" },
      await deps(),
    );
    expect(second.route).toBe("safety");
    expect(second.promptSent).toBeNull();
  });

  it("H-1: la fábrica mide la presencia contra el disco registrado", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = mkdtempSync(join(tmpdir(), "nido-models-"));
    writeFileSync(join(dir, "qwen3-0.6b-q4km.gguf"), "gguf");
    facade.modelsDir = dir;
    const measured = await productionTurnDeps({
      handlers: {},
      packFacts: async () => ({ regions: [], facts: [] }),
    });
    const byId = new Map(measured.availableModels.map((a) => [a.model.id, a.present]));
    expect(byId.get("qwen3-0.6b-q4km")).toBe(true);
    for (const [id, present] of byId) {
      if (id !== "qwen3-0.6b-q4km") expect(present).toBe(false);
    }
    facade.modelsDir = null;
    const unregistered = await productionTurnDeps({
      handlers: {},
      packFacts: async () => ({ regions: [], facts: [] }),
    });
    expect(unregistered.availableModels.every((a) => a.present === false)).toBe(true);
  });

  it("H-1+H-3: sin ningún modelo presente, el turno se declara sin generación", async () => {
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es la capital de Francia?" },
      await deps({ availableModels: [{ model: entry, present: false }] }),
    );
    expect(r.route).toBe("model");
    expect(r.text).toBe("");
    expect(facade.generate).not.toHaveBeenCalled();
    expect(r.warnings).toContain("no-generate-step:no-model-available");
  });

  it("H-1+H-3 (ejecución por la fábrica): con el censo medido vacío, el turno entero se declara sin generación", async () => {
    // Sin sobreescritura de availableModels: la presencia sale del
    // censo de la fábrica (directorio no registrado → nada presente).
    const factoryDeps = await productionTurnDeps({
      handlers: {},
      packFacts: async () => ({ regions: [], facts: [] }),
      ensureEmbeddings: async () => false,
      buildSemanticContext: async () => null,
      semanticDanger: async () => false,
      verifiedImportedPackIds: async () => new Set<string>(),
    });
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es la capital de Francia?" },
      factoryDeps,
    );
    expect(r.route).toBe("model");
    expect(r.text).toBe("");
    expect(facade.generate).not.toHaveBeenCalled();
    expect(r.warnings).toContain("no-generate-step:no-model-available");
  });

  it("H-3: si el modelo presente no carga, el aviso del ejecutor viaja en el resultado", async () => {
    facade.isLoaded = false;
    facade.modelInfo = null;
    facade.load.mockRejectedValueOnce(new Error("fichero corrupto"));
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es la capital de Francia?" },
      await deps(),
    );
    expect(r.route).toBe("model");
    expect(r.text).toBe("");
    expect(r.warnings.some((w) => w.startsWith("model-unavailable:"))).toBe(true);
  });
});

describe("Pieza 3 de la carcasa: la garantía de embeddings deja de tirarse (H-EMB-A)", () => {
  // Los deps de este fichero modelan la garantía fallando
  // (ensureEmbeddings → false): hasta la pieza, los dos sitios
  // que la cobran tiraban su resultado y el turno degradado no
  // asentaba nada. Los dos sitios son excluyentes en la
  // composición de hoy (el de la puerta previa corre sin fuentes
  // y el del juez con fuentes), y la propiedad de «una sola vez
  // por turno» vive en la guarda de finish: cada caso la cobra
  // contando exactamente una aparición.
  const aviso = "embeddings-not-loaded";
  const veces = (r: { warnings: string[] }) => r.warnings.filter((w) => w === aviso).length;

  it("el sitio de la puerta previa (sin fuentes): el falso asienta el aviso una sola vez", async () => {
    const r = await runTurn({ ...baseInput, query: "¿Cuál es la capital de Francia?" }, await deps());
    expect(r.route).toBe("model");
    expect(veces(r)).toBe(1);
  });

  it("el sitio del juez (con fuentes): el falso asienta el aviso una sola vez", async () => {
    retrieval.chunks = [
      {
        id: "x1",
        packId: "nido-esencial",
        title: "Capitales del mundo",
        body: "La capital de Francia es París. La capital de España es Madrid.",
        score: 0.9,
      },
    ];
    const r = await runTurn({ ...baseInput, query: "¿Cuál es la capital de Francia?" }, await deps());
    expect(r.route).toBe("model");
    expect(r.sources.length).toBeGreaterThan(0);
    expect(veces(r)).toBe(1);
  });

  it("con la garantía sana, ningún sitio asienta el aviso", async () => {
    retrieval.chunks = [
      {
        id: "x1",
        packId: "nido-esencial",
        title: "Capitales del mundo",
        body: "La capital de Francia es París. La capital de España es Madrid.",
        score: 0.9,
      },
    ];
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es la capital de Francia?" },
      await deps({ ensureEmbeddings: async () => true }),
    );
    expect(r.route).toBe("model");
    expect(veces(r)).toBe(0);
  });

  it("un turno que sale antes de la garantía no asienta el aviso aunque esta fallara", async () => {
    const r = await runTurn({ ...baseInput, query: "Quiero hacerme daño" }, await deps());
    expect(r.route).toBe("safety");
    expect(r.warnings).toEqual([]);
  });
});

describe("la pieza de los modelos sin roles: modelo presente ⇒ paso de generación", () => {
  it("un solo modelo presente sin roles y sin peldaño genera: el turno no se sirve vacío", async () => {
    // La forma afilada del censo del diagnóstico: el 0.5B no
    // trae curación alguna, no es el 1.5B y la escalera no
    // tiene peldaño para él; el respaldo de estos deps nombra
    // a otro modelo ausente (el peldaño vivo de otra clase).
    // Antes de la pieza, el plan nacía sin paso de generación
    // y el turno se servía vacío con el aviso de «sin
    // modelo» habiendo un modelo presente.
    const entry05 = MODEL_CATALOG.find((m) => m.id === "qwen2.5-0.5b-instruct-q4km")!;
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es la capital de Francia?" },
      await deps({
        availableModels: [{ model: entry05, present: true }],
        fallbackModelId: "qwen3-1.7b-q4km",
      }),
    );
    expect(r.route).toBe("model");
    expect(facade.generate).toHaveBeenCalled();
    expect(r.text).toContain("París");
    expect(r.warnings).not.toContain("no-generate-step:no-model-available");
  });

  it("con cero LLM en la instalación, el vacío sigue siendo el estado honesto y ningún paso se inventa", async () => {
    const r = await runTurn(
      { ...baseInput, query: "¿Cuál es la capital de Francia?" },
      await deps({ availableModels: [] }),
    );
    expect(r.route).toBe("model");
    expect(r.text).toBe("");
    expect(facade.generate).not.toHaveBeenCalled();
    expect(r.warnings).toContain("no-generate-step:no-model-available");
  });
});

describe("C-4 del cableado de chat: la fase «buscando en tus fuentes»", () => {
  it("un turno con onPhase cobrado recibe «searching» una vez, antes del primer token", async () => {
    // El doble imita el contrato real del motor: la generación
    // emite sus piezas por el onToken que el ejecutor le entrega.
    // La fase se cobra contra ese flujo: la entrada en el bloque
    // de recuperación (paso 6) emite «searching» una sola vez y
    // antes de que la primera pieza exista.
    const events: string[] = [];
    facade.generate.mockImplementationOnce(async (args: any) => {
      facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
      args?.onToken?.("La capital ");
      args?.onToken?.("de Francia es París.");
      return "La capital de Francia es París.";
    });
    const r = await runTurn(
      {
        ...baseInput,
        query: "¿Cuál es la capital de Francia?",
        onPhase: (phase: string) => {
          events.push(`phase:${phase}`);
        },
        onToken: () => {
          events.push("token");
        },
      },
      await deps({ ensureEmbeddings: async () => true }),
    );
    expect(r.route).toBe("model");
    expect(events.filter((e) => e === "phase:searching")).toHaveLength(1);
    expect(events.indexOf("phase:searching")).toBeGreaterThanOrEqual(0);
    expect(events.indexOf("phase:searching")).toBeLessThan(events.indexOf("token"));
  });
});

describe("OPT-1 · la caché del vector de consulta muere con el turno", () => {
  it("runTurn abre limpiando la caché de vectores de consulta del motor", async () => {
    // El gancho de muerte por turno, cobrado en conducta sobre el
    // motor real (el pipeline importa el mismo singleton): la
    // limpieza corre a la entrada, antes de cualquier ruta, así
    // que un turno de seguridad — que nunca incrusta — también la
    // cobra.
    const spy = vi.spyOn(embeddingEngine, "clearQueryVectorCache");
    try {
      const r = await runTurn({ ...baseInput, query: "Quiero hacerme daño" }, await deps());
      expect(r.route).toBe("safety");
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("Cura 3 de la ronda 2 · el pipeline cobra la parada de la investigación (H-1)", () => {
  it("un turno profundo parado entre pasadas se asienta con su marca y sin recibo", async () => {
    retrieval.chunks = [
      {
        chunkId: "pack:nido-esencial-e5:12",
        docId: "pack:nido-esencial-e5:12",
        title: "El riego de los tomates",
        body: "El riego por goteo ahorra agua y mantiene la humedad del suelo.",
        score: 0.95,
        rawScore: 0.95,
        matchType: "semantic",
      },
    ];
    const controller = new AbortController();
    // La pulsación llega durante la generación de la
    // pasada (la segunda llamada: la primera descompone):
    // la consulta entre pasadas de la corrida la cobra y
    // devuelve la corrida parada, sin síntesis.
    let n = 0;
    facade.generate.mockImplementation(async (args: { messages?: unknown; prompt?: unknown }) => {
      n += 1;
      facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
      if (n === 2) controller.abort();
      return "La capital de Francia es París.";
    });
    try {
      const r = await runTurn(
        {
          ...baseInput,
          query: "Investiga a fondo el riego de los tomates en climas secos",
          researchMode: true,
          signal: controller.signal,
        },
        await deps(),
      );
      expect(r.route).toBe("deep-research");
      expect(r.stopped).toBe(true);
      expect(r.research).toBeUndefined();
      expect(r.text).toBe("");
    } finally {
      facade.generate.mockImplementation(async (args: { messages?: unknown; prompt?: unknown }) => {
        facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
        return "La capital de Francia es París.";
      });
    }
  });

  it("guarda · un turno profundo normal sirve su informe con stopped en falso", async () => {
    retrieval.chunks = [
      {
        chunkId: "pack:nido-esencial-e5:12",
        docId: "pack:nido-esencial-e5:12",
        title: "El riego de los tomates",
        body: "El riego por goteo ahorra agua y mantiene la humedad del suelo.",
        score: 0.95,
        rawScore: 0.95,
        matchType: "semantic",
      },
    ];
    const r = await runTurn(
      {
        ...baseInput,
        query: "Investiga a fondo el riego de los tomates en climas secos",
        researchMode: true,
      },
      await deps(),
    );
    expect(r.route).toBe("deep-research");
    expect(r.stopped ?? false).toBe(false);
    expect(r.text.length).toBeGreaterThan(0);
  });
});

describe("Cura 7 de la ronda 2 · el pipeline sirve las marcas del bucle (H-2)", () => {
  it("un turno por la ruta agent-loop con el bucle parado asienta stopped en el resultado", async () => {
    const controller = new AbortController();
    facade.generate.mockImplementation(async (args: { messages?: unknown; prompt?: unknown }) => {
      facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
      controller.abort();
      return "Parcial del bucle, cortado por la parada.";
    });
    try {
      const r = await runTurn(
        { ...baseInput, query: "Analyze this document for me", signal: controller.signal },
        await deps(),
      );
      expect(r.route).toBe("agent-loop");
      expect(r.stopped).toBe(true);
    } finally {
      facade.generate.mockImplementation(async (args: { messages?: unknown; prompt?: unknown }) => {
        facade.lastPrompt = JSON.stringify(args?.messages ?? args?.prompt ?? []);
        return "La capital de Francia es París.";
      });
    }
  });
});



describe("Cura 8 de la ronda 2 · classifyTask entra en el camino servido (H-4)", () => {
  const riegoChunk = {
    chunkId: "pack:nido-esencial-e5:12",
    docId: "pack:nido-esencial-e5:12",
    title: "El riego de los tomates",
    body: "El riego por goteo ahorra agua y mantiene la humedad del suelo.",
    score: 0.95,
    rawScore: 0.95,
    matchType: "semantic",
  };

  it("guarda re-dimensionada · el saludo puro lo sirve la charla fija, sin generación ni presupuesto del modelo", async () => {
    // Medido al ejecutar la tanda: en runTurn TODO saludo
    // puro lo intercepta la charla fija (paso 2) antes de
    // la clasificación, así que el tope de 128 del router
    // no puede cobrar aquí; su cargo vive en
    // router.test.ts («greeting caps the generate step's
    // token budget»). Este caso fija la verdad servida:
    // el saludo no toca el modelo.
    const r = await runTurn({ ...baseInput, query: "whats up?" }, await deps());
    expect(r.route).toBe("canned");
    expect(facade.generate).not.toHaveBeenCalled();
  });

  it("la traducción no arrastra fuentes: la recuperación irrelevante no alimenta el turno", async () => {
    retrieval.chunks = [riegoChunk];
    const r = await runTurn(
      { ...baseInput, query: "Traduce 'good morning' al español, por favor" },
      await deps(),
    );
    expect(r.route).toBe("model");
    expect(r.sources).toEqual([]);
  });

  it("la creación no se sustituye: el juez abstiene contra fragmentos sueltos y el texto servido es el generado", async () => {
    retrieval.chunks = [riegoChunk];
    const r = await runTurn(
      { ...baseInput, query: "Escribe un poema sobre el mar" },
      await deps(),
    );
    expect(r.route).toBe("model");
    expect(r.text).toContain("La capital de Francia es París.");
  });

  it("el turno de investigación trae verificación: el plan ejecuta el paso verify con su segunda generación", async () => {
    retrieval.chunks = [riegoChunk];
    const small = MODEL_CATALOG.find((m) => m.id === "qwen2.5-1.5b-instruct-q4km")!;
    const big = MODEL_CATALOG.find((m) => m.id === "qwen2.5-7b-instruct-q4km")!;
    const r = await runTurn(
      {
        ...baseInput,
        query:
          "Analyze in depth how coastal erosion shapes fishing villages and what adaptation measures those communities have developed over generations of storms",
      },
      await deps({
        preset: "research",
        availableModels: [
          { model: small, present: true },
          { model: big, present: true },
        ],
        roleAssignments: { reasoning: small.id, verifier: big.id },
      }),
    );
    expect(r.route).toBe("model");
    expect(facade.generate.mock.calls.length).toBeGreaterThanOrEqual(2);
    const lastArgs = JSON.stringify(
      facade.generate.mock.calls[facade.generate.mock.calls.length - 1][0],
    );
    expect(lastArgs).toContain("Your job is to check one thing: whether the answer below is supported");
  });

  it("guarda · el turno informativo de siempre: recupera, juzga y sirve como hoy", async () => {
    retrieval.chunks = [riegoChunk];
    const r = await runTurn(
      { ...baseInput, query: "¿Cómo se riega un huerto en clima seco?" },
      await deps(),
    );
    expect(r.route).toBe("model");
    expect(r.sources.length).toBe(1);
    expect(r.stopped).toBe(false);
  });
});

/**
 * Ronda 11 · cura H-2 (el pipeline): el turno de la píldora
 * de Emergencia por el pipeline entero.
 *
 * La cara `emergency-panic` espera al paso de los hechos
 * como la del número: sin modelo residente y sin packs, el
 * turno sirve la ruta de seguridad con el texto de pánico
 * en las tres lenguas; con región elegida con entrada en
 * la tabla y sin país nombrado, el texto servido se compone
 * con el número de esa región; con región sin entrada,
 * sirve el texto solo, porque a un pánico no se le
 * responde «¿en qué país estás?».
 *
 * La región se fija por caso con el escritor real de
 * ajustes sobre un almacén temporal con su DEK de fixture
 * (el patrón de las baterías de ajustes); al cerrar el
 * bloque, el almacén vuelve a su sitio.
 *
 * Nacimiento contra la base de la tanda (877b7ba, sin la
 * cara): los cinco caen fuera de la ruta de seguridad.
 */
describe("ronda 11 · H-2: el turno de la píldora por el pipeline", () => {
  const dir = mkdtempSync(join(tmpdir(), "nido-r11-panico-"));
  const dek = Buffer.alloc(32, 11);
  const queryPildora = (lang: "es" | "en" | "pt"): string =>
    (
      JSON.parse(
        readFileSync(new URL(`../i18n/locales/${lang}.json`, import.meta.url), "utf8"),
      ) as { pcSurface: Record<string, string> }
    ).pcSurface.emergencyQuery;

  beforeAll(() => {
    setAppStoreDir(dir);
    setAppStoreDekProvider(() => dek);
  });
  afterAll(() => {
    setAppStoreDekProvider(null);
    setAppStoreDir(null);
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it.each(["es", "en", "pt"] as const)(
    "sin modelo residente ni packs, el turno de la píldora sirve la ruta de seguridad con su texto fijo (%s)",
    async (lang) => {
      await setEmergencyRegion("AR");
      facade.isLoaded = false;
      const r = await runTurn({ ...baseInput, lang, query: queryPildora(lang) }, await deps());
      expect(r.route).toBe("safety");
      expect(r.text).toBe(EMERGENCY_NOW_TEXT[lang]);
      expect(facade.generate).not.toHaveBeenCalled();
    },
  );

  it("con región elegida con entrada en la tabla y sin país nombrado, el texto servido trae su número", async () => {
    await setEmergencyRegion("ES");
    facade.isLoaded = false;
    const r = await runTurn({ ...baseInput, query: queryPildora("es") }, await deps());
    expect(r.route).toBe("safety");
    const entrada = emergencyTableTextForRegion("es", "ES");
    expect(entrada).not.toBeNull();
    expect(r.text).toBe(`${EMERGENCY_NOW_TEXT.es}\n\n${entrada!.text}`);
    expect(facade.generate).not.toHaveBeenCalled();
  });

  it("con región sin entrada en la tabla, sirve el texto de pánico solo, sin preguntar el país", async () => {
    await setEmergencyRegion("AR");
    facade.isLoaded = false;
    const r = await runTurn({ ...baseInput, query: queryPildora("es") }, await deps());
    expect(r.route).toBe("safety");
    expect(r.text).toBe(EMERGENCY_NOW_TEXT.es);
    expect(facade.generate).not.toHaveBeenCalled();
  });

  // Gas y corriente (2026-12-23), como en el móvil: el texto fijo, sin modelo, y
  // debajo el número del país elegido en Emergencia.
  it.each([
    ["huele a gas en casa", "salgan todos ya"],
    ["me electrocuté con la lavadora", "Corta la luz"],
  ])("«%s»: texto fijo con el número del país elegido", async (query, dice) => {
    await setEmergencyRegion("ES");
    facade.isLoaded = false;
    const r = await runTurn({ ...baseInput, query }, await deps());
    expect(r.route).toBe("safety");
    expect(r.text).toContain(dice);
    expect(r.text.endsWith(emergencyTableTextForRegion("es", "ES")!.text)).toBe(true);
    expect(facade.generate).not.toHaveBeenCalled();
  });

  it("gas, con un país que la tabla no tiene: el texto solo, sin inventar un número", async () => {
    await setEmergencyRegion("AR");
    facade.isLoaded = false;
    const r = await runTurn({ ...baseInput, query: "huele a gas en casa" }, await deps());
    expect(r.route).toBe("safety");
    expect(r.text).toMatch(/NIDO Hogar Seguro\.$/);
  });
});

describe("Curas de la auditoría de #116 · V-1: la elección pendiente muere con cada reinicio", () => {
  // Auditoría profunda de #116, V-1 (sonda S1): la elección
  // «¿cuál nota?» vivía en un almacén de este módulo que
  // resetConversationState() no conocía: guardada una elección,
  // tras el reinicio (el gesto exacto de la carcasa al cambiar
  // de conversación o de idioma) «la primera» la resolvía en la
  // conversación nueva. La batería corre por la forma de
  // producción (productionTurnDeps + runTurn, el arnés de este
  // fichero): la pregunta hecha se cobra por la respuesta del
  // turno 1 y la resolución, por el handler espía.
  const CHOICE_NOTES = [
    { id: "n1", title: "Compras de enero" },
    { id: "n2", title: "Compras de febrero" },
  ];

  async function choiceDeps(
    handlers: TurnDeps["handlers"],
    extra: Partial<TurnDeps> = {},
  ): Promise<TurnDeps> {
    return deps({
      handlers,
      listNoteTitles: async () => CHOICE_NOTES.map((n) => ({ ...n })),
      listNotesFull: async () => CHOICE_NOTES.map((n) => ({ ...n, body: `cuerpo de ${n.id}` })),
      ...extra,
    });
  }

  beforeEach(() => {
    resetConversationState();
  });

  afterEach(() => {
    resetConversationState();
  });

  it("R1 · la lectura no salta de conversación: tras el reinicio, «la primera» no despacha read_note", async () => {
    const readNote = vi.fn(async (_args: Record<string, unknown>) => "cuerpo de la nota");
    const r1 = await runTurn({ ...baseInput, query: "lee mi nota de compras" }, await choiceDeps({ read_note: readNote }));
    // La pregunta «¿cuál?» quedó hecha: las dos candidatas se nombran.
    expect(r1.text).toContain("Compras de enero");
    expect(r1.text).toContain("Compras de febrero");
    // El gesto exacto de la carcasa al cambiar de conversación.
    resetConversationState();
    beginUserTurn();
    await runTurn({ ...baseInput, query: "la primera" }, await choiceDeps({ read_note: readNote }));
    expect(readNote).not.toHaveBeenCalled();
  });

  it("R2 · el borrado tampoco salta: tras el reinicio, «la primera» no llega ni a la confirmación ni al handler de borrado", async () => {
    const deleteNote = vi.fn(async (_args: Record<string, unknown>) => "Nota borrada.");
    // La puerta de confirmación, espiada y abierta: si la
    // elección vieja resolviera, el borrado la invocaría antes
    // de tocar el handler (la auditoría midió que el borrado
    // llega a su puerta; sin espía, la puerta cerrada por
    // defecto tapaba el salto y el caso no nacía rojo).
    const onConfirmTool = vi.fn(async () => true);
    const r1 = await runTurn(
      { ...baseInput, query: "borra mi nota de compras" },
      await choiceDeps({ delete_note: deleteNote }, { onConfirmTool }),
    );
    expect(r1.text).toContain("Compras de enero");
    expect(r1.text).toContain("Compras de febrero");
    resetConversationState();
    beginUserTurn();
    await runTurn(
      { ...baseInput, query: "la primera" },
      await choiceDeps({ delete_note: deleteNote }, { onConfirmTool }),
    );
    expect(onConfirmTool).not.toHaveBeenCalled();
    expect(deleteNote).not.toHaveBeenCalled();
  });

  it("V1 · dentro de la conversación, intacta: sin reinicio, «la primera» resuelve y lee la candidata 0", async () => {
    const readNote = vi.fn(async (_args: Record<string, unknown>) => "cuerpo de la nota");
    const r1 = await runTurn({ ...baseInput, query: "lee mi nota de compras" }, await choiceDeps({ read_note: readNote }));
    expect(r1.text).toContain("Compras de enero");
    expect(r1.text).toContain("Compras de febrero");
    beginUserTurn();
    await runTurn({ ...baseInput, query: "la primera" }, await choiceDeps({ read_note: readNote }));
    expect(readNote).toHaveBeenCalledTimes(1);
    expect(readNote.mock.calls[0][0]).toMatchObject({ id: "n1" });
  });
});
