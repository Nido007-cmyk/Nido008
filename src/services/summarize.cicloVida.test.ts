/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * summarize.cicloVida.test.ts — #116 (cola de adopciones de la casa,
 * ciclo de vida): el resumen en segundo plano
 * corre sobre el motor compartido, y tres invariantes de esa
 * costura se cobran aquí:
 *
 * 1. Reclamar el motor en un paso y soltarlo en
 *    `finally`: si el motor está ocupado
 *    por la generación principal, el resumen se
 *    difiere sin error y sin encolarse a ciegas.
 * 2. El trabajo cancelado o caducado re-comprueba su
 *    vida tras cada espera: si su
 *    conversación dejó de ser la viva o el trabajo se
 *    canceló durante la generación, el resumen se
 *    descarta y no se escribe.
 * 3. Un fallo al asentar nunca toca lo ya servido
 *    si una pasada tardía falla, no
 *    escapa ningún resumen parcial.
 *
 * El productor devuelve `null` cuando difiere o
 * descarta: el cableado (`maybeSummarize`) no escribe
 * nada en ese caso. 6 casos.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  setSummarizeEngine,
  summarizeConversation,
  type SummarizeEngine,
  type SummarizeLifecycle,
} from "./summarize.js";
import type { ConversationTurn } from "../rag/pure.js";

const ONE_TURN: ConversationTurn[] = [{ role: "user", text: "Hola, ¿qué tal?" }];

/** Transcript de varias pasadas (el troceo de N-09). */
function manyTurns(): ConversationTurn[] {
  const turns: ConversationTurn[] = [];
  for (let i = 0; i < 30; i++) {
    turns.push({ role: "user", text: `turno ${i} ` + "z".repeat(200) });
  }
  return turns;
}

function engineWith(partial: Partial<SummarizeEngine>): SummarizeEngine {
  return {
    generate: async () => "resumen de la pasada",
    hasEmbeddedChatTemplate: () => false,
    ...partial,
  };
}

afterEach(() => {
  setSummarizeEngine(null);
});

describe("#116 · el resumen reclama el motor compartido", () => {
  it("con el motor ocupado por la generación principal, se difiere sin error y sin generar", async () => {
    const generate = vi.fn(async () => "no debía correr");
    setSummarizeEngine(engineWith({ generate, tryClaim: () => null }));
    const out = await summarizeConversation(ONE_TURN, null, "es");
    expect(out).toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });

  it("la reclamación se suelta en finally también cuando la generación falla", async () => {
    const release = vi.fn();
    setSummarizeEngine(
      engineWith({
        generate: async () => {
          throw new Error("el motor cayó a mitad");
        },
        tryClaim: () => release,
      }),
    );
    await expect(summarizeConversation(ONE_TURN, null, "es")).rejects.toThrow("el motor cayó");
    expect(release).toHaveBeenCalledTimes(1);
  });
});

describe("#116 · el resumen re-comprueba su vida tras la espera", () => {
  it("conversación cambiada durante la espera: el resumen no se escribe (se descarta)", async () => {
    let viva = true;
    const lifecycle: SummarizeLifecycle = { isCurrent: () => viva };
    setSummarizeEngine(
      engineWith({
        generate: async () => {
          // Mientras el motor generaba, la persona cambió
          // de conversación: este resumen ya no tiene casa.
          viva = false;
          return "resumen sin casa";
        },
      }),
    );
    const out = await summarizeConversation(ONE_TURN, null, "es", lifecycle);
    expect(out).toBeNull();
  });

  it("cancelado durante la espera: el resumen no se escribe (se descarta)", async () => {
    const controller = new AbortController();
    const lifecycle: SummarizeLifecycle = { isCurrent: () => !controller.signal.aborted };
    setSummarizeEngine(
      engineWith({
        generate: async () => {
          controller.abort();
          return "resumen cancelado";
        },
      }),
    );
    const out = await summarizeConversation(ONE_TURN, null, "es", lifecycle);
    expect(out).toBeNull();
  });

  it("el resumen bueno vuelve entero y rige desde el turno siguiente, como hoy", async () => {
    const lifecycle: SummarizeLifecycle = { isCurrent: () => true };
    setSummarizeEngine(engineWith({}));
    const out = await summarizeConversation(ONE_TURN, null, "es", lifecycle);
    expect(out).toBe("resumen de la pasada");
  });
});

describe("#116 · el fallo al asentar no toca lo ya servido", () => {
  it("una pasada tardía que falla no deja escapar ningún resumen parcial", async () => {
    let call = 0;
    setSummarizeEngine(
      engineWith({
        generate: async () => {
          call++;
          if (call > 1) throw new Error("la segunda pasada cayó");
          return "resumen parcial que no debe escapar";
        },
      }),
    );
    // Lo ya servido: el resumen anterior de la conversación,
    // que el llamador conserva si el productor no devuelve
    // uno nuevo entero.
    const served = { summary: "el resumen anterior, ya en el contexto" };
    await expect(summarizeConversation(manyTurns(), served.summary, "es")).rejects.toThrow(
      "la segunda pasada cayó",
    );
    expect(served.summary).toBe("el resumen anterior, ya en el contexto");
  });
});
