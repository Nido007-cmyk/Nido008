/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/** 2026-12-29 (teléfono emulado): a un perro con tos se le contestaba con la tos ferina de las personas. */
import { describe, expect, it, vi } from "vitest";
import { sourcesForPet, talksAboutPets } from "./petSources.js";
import type { RetrievedChunk } from "./retrieve.types.js";

const chunk = (chunkId: string, title: string, body: string, more: Partial<RetrievedChunk> = {}): RetrievedChunk =>
  ({ chunkId, docId: "", title, body, source: "", score: 0.9, rawScore: 0.9, matchType: "semantic", ...more }) as RetrievedChunk;
/** Cómo empiezan esos artículos en la base que trae el móvil. */
const ARTICLES: Record<string, string> = {
  "Whooping cough": "Whooping cough, also known as pertussis or the 100-day cough, is a highly contagious, vaccine-preventable bacterial disease caused by the bacterium Bordetella pertussis. Initial symptoms are usually similar to those of the common cold with a runny nose, fever, and mild cough, but these are followed by two or three months of severe coughing fits.",
  "Opioid": "Opioids are a class of drugs that derive from, or mimic, natural substances found in the opium poppy plant. Opioids work on opioid receptors in the brain and other organs to produce a variety of morphine-like effects, including pain relief.",
  "Veterinary medicine": "Veterinary medicine is the branch of medicine concerned with the prevention, management, diagnosis, and treatment of disease, disorder, and injury in non-human animals. Its scope is wide, covering all animal species, both domesticated and wild, with a wide range of conditions that can affect different species. Veterinary medicine is practiced both with and without professional supervision.",
  "Dog": "The dog (Canis familiaris or Canis lupus familiaris) is a domesticated descendant of wolves. Also called the domestic dog, it was selectively bred during the Late Pleistocene by hunter-gatherers. Dogs and the gray wolf share a common ancestor.",
  "Amoxicilina": "La amoxicilina es un antibiótico semisintético de la penicilina derivado de la penicilina. Se trata de una amino penicilina. Actúa contra un amplio espectro de bacterias, tanto Gram positivos como Gram-negativos. Por esto se emplea a menudo como primer fármaco en infecciones de diferente gravedad, tanto en medicina humana como también en veterinaria.",
  "Medicina veterinaria": "La medicina veterinaria, también denominada veterinaria, es una disciplina de las ciencias de la salud dedicada al estudio, la prevención, el diagnóstico, el tratamiento y el control de las enfermedades, lesiones y trastornos de los animales.",
  "Canis familiaris": "El perro (Canis familiaris o Canis lupus familiaris, dependiendo de si se lo considera una especie o una subespecie del lobo), llamado perro doméstico o can, y en algunos lugares coloquialmente llamado chucho, tuso, choco, entre otros; es un mamífero carnívoro de la familia de los cánidos, que constituye una especie del género Canis.",
  "Prednisona": "A prednisona é um pró-fármaco corticoide sintético que normalmente é administrada oralmente, mas pode ser administrada também através de injeção intramuscular e pode ser usada para um grande número de doenças diferentes. Tem um efeito de glucocorticoide. A prednisona é convertida pelo fígado em prednisolona, que é um metabólito ativo e também um esteroide.",
  "Medicina veterinária": "A medicina veterinária (do latim mederi, \"saber o melhor caminho, curar, tratar\"; e veterinarius, sendo “Médico Veterinário” de origem no latim. Na antiga Roma, os animais usados no exército que ficavam muito velhos eram recolhidos para um local onde pudessem aproveitar e descansar. As pessoas que cuidavam destes animais eram chamadas de Veterinarii, que era um derivado da palavra vetus, idoso”.",
};
const article = (_lang: string, title: string): RetrievedChunk => chunk(`essentials:${title}`, title, ARTICLES[title]!, { sourceKind: "builtin" });
const GUIDE = {
  es: chunk("pack:nido-campo-e5:1", "Primeros auxilios para perros y gatos", "Los primeros auxilios no sustituyen al veterinario."),
  en: chunk("pack:nido-campo:1", "First aid for dogs and cats — Suspected poisoning", "Do NOT give any medication."),
  pt: chunk("pack:nido-campo-e5:1", "Primeiros socorros para cães e gatos", "Primeiros socorros não substituem o veterinário."),
};

describe("las fuentes para un perro o un gato enfermo", () => {
  it.each([["en", "Whooping cough"], ["en", "Opioid"], ["es", "Amoxicilina"], ["pt", "Prednisona"]])("%s: el artículo «%s» no es de animales", (lang, title) => {
    expect(talksAboutPets(article(lang, title))).toBe(false);
  });

  it.each([["en", "Veterinary medicine"], ["en", "Dog"], ["es", "Medicina veterinaria"], ["es", "Canis familiaris"], ["pt", "Medicina veterinária"]])("%s: «%s» habla de animales", (lang, title) => {
    expect(talksAboutPets(article(lang, title))).toBe(true);
  });

  it("los documentos de la persona se quedan, y las guías de primeros auxilios para personas no", () => {
    expect(talksAboutPets(chunk("doc-1", "Cartilla de Luna", "Vacuna en marzo.", { sourceKind: "user" }))).toBe(true);
    expect(talksAboutPets(chunk("pack:nido-esencial-e5:3", "Mordeduras y picaduras", "Un perro, un perro, un gato y un perro."))).toBe(false);
  });

  it.each(["es", "en", "pt"] as const)("%s: si la pregunta no trae la guía de perros y gatos, se pide, y va primero", async (lang) => {
    const vet = article("en", "Veterinary medicine");
    expect(await sourcesForPet([article("en", "Whooping cough"), vet], async () => [GUIDE[lang]], lang, 4)).toEqual([GUIDE[lang], vet]);
  });

  it("con la guía delante, el artículo de la especie sobra; sin ella, es lo que hay", async () => {
    const species = [article("es", "Canis familiaris"), article("en", "Dog")];
    expect(await sourcesForPet(species, async () => [GUIDE.es], "es", 4)).toEqual([GUIDE.es]);
    expect(await sourcesForPet([...species, GUIDE.es], async () => [], "es", 4)).toEqual([GUIDE.es]);
    expect(await sourcesForPet(species, async () => [], "es", 4)).toEqual(species);
  });

  it("la guía va en el idioma de la persona, aunque la búsqueda traiga la de otro", async () => {
    expect(await sourcesForPet([GUIDE.pt], async () => [GUIDE.es], "es", 4)).toEqual([GUIDE.es]);
    expect(await sourcesForPet([GUIDE.pt, GUIDE.es], async () => [], "es", 4)).toEqual([GUIDE.es]);
  });

  it("si ya la trae, no se pide otra vez; y sin nada de animales no queda nada", async () => {
    const petGuide = vi.fn(async (): Promise<RetrievedChunk[]> => []);
    expect(await sourcesForPet([GUIDE.es], petGuide, "es", 4)).toEqual([GUIDE.es]);
    expect(petGuide).not.toHaveBeenCalled();
    expect(await sourcesForPet([article("en", "Whooping cough")], petGuide, "es", 4)).toEqual([]);
    expect(await sourcesForPet([article("en", "Whooping cough")], async () => Promise.reject(new Error("sin paquete")), "es", 4)).toEqual([]);
  });
});
