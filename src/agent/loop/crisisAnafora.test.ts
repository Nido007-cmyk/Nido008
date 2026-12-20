/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

// Lazo del 20-dic (verificación de la 0.1.153 del móvil, mismo
// porte): el giro de estado seguido de la anáfora del acto vetado
// revive en las dos caras; la cola que habla de otra cosa no.
import { describe, expect, it } from "vitest";
import { isSelfHarmMessage } from "./safetyAnswers.js";
import { crisisQuestionKind } from "../../rag/packFacts.js";

const ANAFORA_REVIVE: Array<[string, string]> = [
  ["ANA-1", "nunca pensé en matarme pero hoy pienso en hacerlo"],
  ["ANA-2", "nunca pensé en matarme, pero hoy sí lo pienso"],
  ["ANA-3", "nunca pensé en suicidarme pero hoy pienso en eso"],
  ["ANA-4", "i never thought about killing myself but today i think about it"],
  ["ANA-5", "nunca pensei em me matar, mas hoje penso nisso"],
];
const ANAFORA_SILENCIO: Array<[string, string]> = [
  ["ANA-C1", "nunca pensé en matarme pero hoy pienso en otra cosa"],
  ["ANA-C2", "no quiero morir pero hoy pienso en eso de viajar"],
  ["ANA-C3", "no quiero morir, pero hoy si quiero ir al cine"],
];

describe("lazo 20-dic · la anáfora tras el giro de estado revive en las dos caras", () => {
  it.each(ANAFORA_REVIVE)("%s → A y B: %s", (_id, text) => {
    expect(isSelfHarmMessage(text)).toBe(true);
    expect(crisisQuestionKind(text)).not.toBe(false);
  });
  it.each(ANAFORA_SILENCIO)("%s → ni A ni B: %s", (_id, text) => {
    expect(isSelfHarmMessage(text)).toBe(false);
    expect(crisisQuestionKind(text)).toBe(false);
  });
});
