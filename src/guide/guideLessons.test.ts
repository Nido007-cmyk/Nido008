/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lessons } from "./catalog.js";
import { rankLessons } from "./guideHelp.js";
import { GUIDE_TOPIC_LESSONS, composeLessonAnswer, guideLessonFor, lessonTexts, nextLesson, topicsOfLesson, type GuideNode } from "./guideLessons.js";

const LANGS = ["es", "en", "pt"] as const;
type Lang = (typeof LANGS)[number];
const DICT = Object.fromEntries(
  LANGS.map((l) => [l, JSON.parse(readFileSync(new URL(`../i18n/locales/${l}.json`, import.meta.url), "utf8")) as { guide: GuideNode; library: { tabLearn: string } }]),
) as Record<Lang, { guide: GuideNode; library: { tabLearn: string } }>;

describe("la guía de PC contesta en el chat", () => {
  it.each(LANGS)("cada tema declarado tiene su lección entera (%s)", (lang) => {
    for (const id of new Set([...Object.values(GUIDE_TOPIC_LESSONS), "idioma-de-la-app"])) {
      const text = composeLessonAnswer(id, DICT[lang].guide, DICT[lang].library.tabLearn);
      expect(text, id).not.toBeNull();
      expect(text!, id).not.toMatch(/\{\{|undefined/);
      expect(text!, id).toContain(DICT[lang].library.tabLearn);
      expect(lessons.some((l) => l.id === id), id).toBe(true);
    }
  });
  it("lo que PC no tiene no se promete: sigue su camino", () => {
    for (const q of ["cómo agrego un mapa", "¿qué es el botón de pánico?", "cómo activo la GPU", "cómo borro todo", "how do I share a pack with a friend", "¿puedo escanear un papel?"]) {
      expect(guideLessonFor(q), q).toBeNull();
    }
  });
  it("el idioma va a su propia lección, y el tema a la suya", () => {
    expect(guideLessonFor("how do I change the language")).toBe("idioma-de-la-app");
    expect(guideLessonFor("como mudo o idioma")).toBe("idioma-de-la-app");
    expect(guideLessonFor("cómo cambio el tema oscuro")).toBe("apariencia");
  });
  it("si la herramienta está apagada, lo dice antes de prometerla", () => {
    const off = composeLessonAnswer("recordatorios-notas-y-memoria", DICT.es.guide, "Aprende", ["create_reminder"])!;
    expect(off).toContain(DICT.es.guide.toolOff);
    expect(composeLessonAnswer("recordatorios-notas-y-memoria", DICT.es.guide, "Aprende")!).not.toContain(DICT.es.guide.toolOff);
  });
  it("el turno la sirve detrás de las puertas de seguridad y antes del modelo", () => {
    const src = readFileSync(new URL("../turn/turnPipeline.ts", import.meta.url), "utf8");
    const guide = src.indexOf("guideLessonFor(query)");
    expect(guide).toBeGreaterThan(src.indexOf("composeCrisisAnswer(query, lang"));
    expect(guide).toBeGreaterThan(src.indexOf("return finish({ text: safety.text, route: \"safety\" });\n  }\n\n  // La guía"));
    expect(guide).toBeLessThan(src.indexOf("if (photoLive && deps.askAboutPhoto)"));
  });
});

const SEARCHES: ReadonlyArray<readonly [Lang, string, string]> = [
  ["es", "letra mas grande", "apariencia"], ["es", "respaldo", "memoria-cifrada-y-su-puerta"], ["es", "contrasena", "bloquear-la-boveda"],
  ["es", "hablar por microfono", "hablar-y-escuchar"], ["es", "cumpleaños", "calendario-y-contactos"], ["es", "recordatoiro", "recordatorios-notas-y-memoria"],
  ["es", "atajos", "atajos-de-teclado"], ["es", "subir un pdf", "documentos-personales"], ["es", "resumen cada mañana", "tareas-programadas"], ["es", "cambiar a ingles", "idioma-de-la-app"],
  ["en", "dark mode", "apariencia"], ["en", "backup", "memoria-cifrada-y-su-puerta"], ["en", "shortcuts", "atajos-de-teclado"], ["en", "pharmacy near me", "buscar-ayuda-cerca"],
  ["en", "talk instead of typing", "hablar-y-escuchar"], ["en", "faster model", "elegir-modelo"], ["pt", "letra maior", "apariencia"], ["pt", "lembrete de remedio", "recordatorios-notas-y-memoria"], ["pt", "senha", "bloquear-la-boveda"],
];
describe("el buscador de la guía de PC", () => {
  it.each(SEARCHES)("%s · «%s» → %s", (lang, q, id) => {
    expect(rankLessons(q, lessonTexts(DICT[lang].guide), topicsOfLesson).slice(0, 3)).toContain(id);
  });
  it("lo que no está, no está", () => expect(rankLessons("xyzzyq", lessonTexts(DICT.es.guide), topicsOfLesson)).toEqual([]));
  it("propone la primera sin ver y termina cuando no queda ninguna", () => {
    expect(nextLesson([])).toEqual({ moduleId: "empezar", lessonId: "hablar-con-nido" });
    expect(nextLesson(lessons.map((l) => `${l.module}.${l.id}`))).toBeNull();
  });
});
