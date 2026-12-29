/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Lo que alguien dice que le pasa va derecho a su guía, aunque la búsqueda
 * traiga otra por delante; y una molestia de la que no habla ninguna guía no
 * abre la que más se le parece. La vía real de la guía, con la recuperación y
 * las guías del catálogo puestas a mano.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BGE_SMALL_EN_PROFILE } from "./embeddingProfile.js";
import { WITHOUT_GUIDE } from "./guideAnswer.js";
import type { RetrievedChunk } from "./retrieve.types.js";

const retrieveMock = vi.fn();
const byKey = vi.fn();
vi.mock("./retrieve", () => ({ retrieve: (...a: unknown[]) => retrieveMock(...a), activeRetrievalProfile: () => BGE_SMALL_EN_PROFILE }));
vi.mock("./packs", () => ({ readPackSource: async () => null, resolvePackGuideByKey: (...a: unknown[]) => byKey(...a) }));
vi.mock("../services/packImporter", () => ({ verifiedImportedPacks: async () => new Map() }));

import { answerFromGuide } from "./guideAnswerRun.js";

const chunk = (id: string, title: string, rawScore: number): RetrievedChunk =>
  ({ chunkId: id, docId: id, title, body: title, score: 1, rawScore, matchType: "semantic" }) as RetrievedChunk;
const guide = (key: string) => ({
  packId: "nido-esencial",
  chunks: [chunk("pack:nido-esencial:1", key, 1)],
  doc: { title: `Guía ${key}`, source: "https://example.org/g", parts: [{ id: 1, body: `Primera parte de ${key}.`, used: true }, { id: 2, body: "Segunda parte.", used: true }] },
});
const FEVER = chunk("pack:nido-ninos:12", "Fiebre según la edad en bebés y niños", 0.9);
const FOOD = chunk("pack:nido-esencial:89", "Comida en emergencias", 0.95);
const NOTE = chunk("nota:1", "Mi nota del doctor", 0.8);

beforeEach(() => {
  retrieveMock.mockReset().mockResolvedValue([FEVER]);
  byKey.mockReset().mockImplementation(async (key: string) => guide(key));
});

describe("lo que le pasa a alguien abre su guía", () => {
  it("en los tres idiomas, aunque la búsqueda traiga otra por delante", async () => {
    for (const [said, lang] of [["mi hijo no respira", "es"], ["my dad is unconscious", "en"], ["minha mãe está inconsciente", "pt"]] as const) {
      const out = await answerFromGuide(said, lang);
      const [key, asked] = byKey.mock.calls.at(-1)!;
      expect(asked, said).toBe(lang);
      expect(out.answer?.text, said).toContain(`Primera parte de ${key}.`);
      expect(out.answer?.text, said).not.toContain("Fiebre");
    }
  });

  it("sin la guía en el equipo sigue el camino de siempre, y no se rompe", async () => {
    byKey.mockResolvedValue(null);
    const out = await answerFromGuide("my dad is unconscious", "en");
    expect(out.answer).toBeNull();
    expect(out.retrieved).toEqual([FEVER]);
  });
});

describe("una molestia de la que no habla ninguna guía", () => {
  it("lo dice, y enseña solo la primera parte de los signos de alarma", async () => {
    retrieveMock.mockResolvedValue([FOOD, NOTE]);
    const out = await answerFromGuide("me duele la espalda", "es");
    expect(byKey).toHaveBeenLastCalledWith("esencial-signos-de-alarma", "es");
    expect(out.answer?.text.startsWith(WITHOUT_GUIDE.es)).toBe(true);
    expect(out.answer?.text).toContain("Primera parte de esencial-signos-de-alarma.");
    expect(out.answer?.text).not.toContain("Segunda parte.");
  });

  it("tener hambre no enseña la guía que más se le parece ni se la da al modelo, pero sí lo suyo", async () => {
    retrieveMock.mockResolvedValue([FOOD, NOTE]);
    const out = await answerFromGuide("tengo hambre", "es");
    expect(out.answer).toBeNull();
    expect(out.retrieved).toEqual([NOTE]);
  });
});

describe("las señales de un infarto y lo que le pasa a un animal", () => {
  it("el brazo izquierdo con sudor frío abre la guía del infarto, en los tres idiomas", async () => {
    for (const [said, lang] of [["me duele el brazo izquierdo y estoy sudando frío", "es"], ["my left arm hurts and i feel nauseous", "en"], ["meu braço esquerdo dói e estou suando frio", "pt"]] as const) {
      const out = await answerFromGuide(said, lang);
      expect(out.answer?.text, said).toContain("Primera parte de esencial-dolor-de-pecho-infarto.");
    }
  });

  it("a un perro o a un gato no se le enseña una guía de personas, ni se le da al modelo; la suya sí", async () => {
    const PETS = chunk("pack:nido-campo:7", "Primeros auxilios para perros y gatos", 0.8);
    for (const [said, lang] of [["my dog has a fever", "en"], ["mi perro se atragantó", "es"], ["o meu gato está vomitando", "pt"]] as const) {
      retrieveMock.mockResolvedValue([FEVER, FOOD, PETS]);
      const out = await answerFromGuide(said, lang);
      expect(out.answer, said).toBeNull();
      expect(out.retrieved, said).toEqual([PETS]);
      expect(byKey, said).not.toHaveBeenCalled();
    }
  });
});
