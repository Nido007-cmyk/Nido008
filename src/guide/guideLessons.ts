/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * guideLessons.ts — la guía de PC que contesta y se busca (2026-12-21,
 * gemela de la del móvil, PR #740 de Nido).
 *
 * `guideHelp.ts` es el mismo fichero en las dos casas; aquí vive lo que
 * cambia: qué lección de PC responde cada tema. Un tema que PC no tiene
 * (mapas, botón de pánico, GPU…) no se declara, y su pregunta sigue el
 * camino de siempre: la guía no promete lo que esta app no hace.
 */
import { GUIDE_MODULES, lessons } from "./catalog.js";
import { foldGuide, guideTopicFor, type GuideLessonText, type GuideTopic } from "./guideHelp.js";

export const GUIDE_TOPIC_LESSONS: Partial<Record<GuideTopic, string>> = {
  backup: "memoria-cifrada-y-su-puerta",
  lock: "bloquear-la-boveda",
  models: "elegir-modelo",
  appearance: "apariencia",
  tone: "tono-y-si-algo-falla",
  problems: "tono-y-si-algo-falla",
  voice: "hablar-y-escuchar",
  p2p: "mensajes-nido",
  library: "paquetes-y-salvora",
  documents: "documentos-personales",
  research: "investigacion-profunda",
  scheduledTasks: "tareas-programadas",
  reminders: "recordatorios-notas-y-memoria",
  notes: "recordatorios-notas-y-memoria",
  forget: "recordatorios-notas-y-memoria",
  calendar: "calendario-y-contactos",
  contacts: "calendario-y-contactos",
};

/** En PC el idioma de la app tiene su propia lección. */
const LANGUAGE_ASK = /\b(?:idiomas?|lenguaje|languages?|lingua)\b/;

/** La lección que contesta esta pregunta del chat, o null. */
export function guideLessonFor(query: string): string | null {
  const topic = guideTopicFor(query);
  if (topic === null) return null;
  // En PC el idioma tiene lección propia; en el móvil va con la apariencia.
  if (topic === "appearance" && LANGUAGE_ASK.test(foldGuide(query))) return "idioma-de-la-app";
  return GUIDE_TOPIC_LESSONS[topic] ?? null;
}

export function topicsOfLesson(lessonId: string): GuideTopic[] {
  return (Object.keys(GUIDE_TOPIC_LESSONS) as GuideTopic[]).filter((t) => GUIDE_TOPIC_LESSONS[t] === lessonId);
}

export interface GuideLessonNode {
  id: string;
  title: string;
  what: string;
  steps: string[];
  examples: string[];
  tip: string;
}
export interface GuideNode {
  tip: string;
  try: string;
  toolOff: string;
  source: string;
  modules: { id: string; lessons: GuideLessonNode[] }[];
}

/** Lo que el buscador lee de cada lección. */
export function lessonTexts(guide: GuideNode): GuideLessonText[] {
  return guide.modules.flatMap((m) =>
    m.lessons.map((l) => ({ id: l.id, title: l.title, body: [l.what, ...l.steps, ...l.examples, l.tip].join(" ") })),
  );
}

/**
 * La lección contada en el chat: sus propias palabras, sin modelo y sin una
 * frase añadida que pueda quedarse vieja.
 */
export function composeLessonAnswer(
  lessonId: string,
  guide: GuideNode,
  tabLearn: string,
  disabledTools: readonly string[] = [],
): string | null {
  const lesson = guide.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonId);
  if (!lesson) return null;
  const decl = lessons.find((l) => l.id === lessonId);
  const off = decl?.tools?.some((t) => disabledTools.includes(t)) ?? false;
  return [
    `**${lesson.title}**`,
    off ? guide.toolOff : "",
    lesson.what,
    lesson.steps.map((s, i) => `${i + 1}. ${s}`).join("\n"),
    lesson.tip ? `${guide.tip}: ${lesson.tip}` : "",
    guide.source.split("{{tab}}").join(tabLearn),
  ]
    .filter((p) => p.trim().length > 0)
    .join("\n\n");
}

/** La primera lección que falta por ver, en el orden de la guía. */
export function nextLesson(visited: readonly string[]): { moduleId: string; lessonId: string } | null {
  for (const m of GUIDE_MODULES) {
    for (const l of lessons) {
      if (l.module === m.id && !visited.includes(`${m.id}.${l.id}`)) return { moduleId: m.id, lessonId: l.id };
    }
  }
  return null;
}
