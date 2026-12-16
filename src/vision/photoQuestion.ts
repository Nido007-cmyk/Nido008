/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Preguntar sobre una foto, en la computadora y sin internet (pieza 5
 * del informe comparativo). Es el puerto a PC de la misma pieza del
 * móvil (src/vision/photoQuestion.ts de la línea móvil, 0.1.126 a
 * 0.1.131): las mismas rutas, los mismos modelos, los mismos topes,
 * la misma precedencia y el mismo asentamiento, con las costuras de
 * esta casa.
 *
 * La diferencia de plataforma, declarada: en PC el motor de chat es
 * node-llama-cpp 3.22.4, cuyo addon no trae la parte multimodal de
 * llama.cpp (mtmd). La visión corre con @fugood/llama.node (el gemelo
 * de Node del llama.rn del móvil, la misma API de initMultimodal y
 * mensajes con image_url) en su propio proceso de utilidad
 * (app/electron/visionHost.ts): un fallo de la librería nativa no se
 * lleva la app y las dos builds de llama.cpp nunca comparten proceso.
 *
 * Rutas, como en el móvil:
 *  - «adjuntar»: el modelo de chat activo tiene su proyector
 *    descargado (Gemma 4 E4B con el suyo). Contesta ese modelo, con
 *    su proyector, en el proceso de visión.
 *  - «cambiar»: si no, y el modelo de fotos (LFM2-VL-450M) y su
 *    proyector están descargados, contesta el modelo de fotos.
 *  En las dos, el modelo de chat de node-llama-cpp solo se descarga
 *  si la memoria de AHORA no da para los dos: el siguiente turno de
 *  texto lo vuelve a cargar, como siempre. El proceso de visión
 *  suelta su modelo al acabar cada pregunta.
 *
 * Cada fichero pasa por la puerta única de carga (tamaño y huella del
 * catálogo, verifiedModelPath) antes de que la librería nativa vea un
 * byte. La copia de la foto que se entrega al modelo la prepara la
 * carcasa (photoPrep.ts) y se BORRA al acabar, salga bien o mal.
 */

import { DESKTOP_CATALOG, type CatalogEntry } from "../core/catalog.js";
import {
  availableBudgetBytes,
  estimateWorkingSet,
  MIB,
  type MachineSnapshot,
} from "../core/ram.js";
import { trimToCompleteSentences } from "../inference/completeSentences.js";

export type PhotoLang = "es" | "en" | "pt";

/** El proyector de visión de un modelo del catálogo, si existe. */
export function projectorFor(
  modelId: string,
  catalog: readonly CatalogEntry[] = DESKTOP_CATALOG,
): CatalogEntry | undefined {
  return catalog.find((m) => m.kind === "projector" && m.projectorFor === modelId);
}

/** El modelo dedicado a fotos (tipo «vision»), si hay. */
export function photoModel(catalog: readonly CatalogEntry[] = DESKTOP_CATALOG): CatalogEntry | undefined {
  return catalog.find((m) => m.kind === "vision");
}

/** Los ids de las entradas de fotos (el modelo de fotos y los proyectores). */
export function isPhotoEntry(entry: Pick<CatalogEntry, "kind">): boolean {
  return entry.kind === "vision" || entry.kind === "projector";
}

export type VisionRoute =
  | { kind: "attach"; model: CatalogEntry; projector: CatalogEntry }
  | { kind: "swap"; model: CatalogEntry; projector: CatalogEntry };

/**
 * Qué modelo contesta la foto. `present` dice si un fichero del
 * catálogo está descargado entero. null = no hay ningún modelo de
 * fotos descargado.
 */
export function chooseVisionRoute(
  activeLlm: CatalogEntry | undefined,
  present: (entry: CatalogEntry) => boolean,
  catalog: readonly CatalogEntry[] = DESKTOP_CATALOG,
): VisionRoute | null {
  if (activeLlm) {
    const proj = projectorFor(activeLlm.id, catalog);
    if (proj && present(activeLlm) && present(proj)) return { kind: "attach", model: activeLlm, projector: proj };
  }
  const vlm = photoModel(catalog);
  if (vlm) {
    const proj = projectorFor(vlm.id, catalog);
    if (proj && present(vlm) && present(proj)) return { kind: "swap", model: vlm, projector: proj };
  }
  return null;
}

/** La ruta de visión de AHORA, mirando qué ficheros están descargados de verdad. */
export async function photoRouteNow(
  activeLlm: CatalogEntry | undefined,
  present: (entry: CatalogEntry) => Promise<boolean>,
  catalog: readonly CatalogEntry[] = DESKTOP_CATALOG,
): Promise<VisionRoute | null> {
  const candidates = [activeLlm, photoModel(catalog)].filter((m): m is CatalogEntry => !!m);
  const presence = new Map<string, boolean>();
  for (const m of candidates) {
    presence.set(m.id, await present(m).catch(() => false));
    const p = projectorFor(m.id, catalog);
    if (p) presence.set(p.id, await present(p).catch(() => false));
  }
  return chooseVisionRoute(activeLlm, (e) => presence.get(e.id) === true, catalog);
}

/** Instrucción del sistema para una pregunta sobre una foto, en el idioma de la interfaz. */
export function photoSystemPrompt(lang: PhotoLang): string {
  if (lang === "en") {
    return "You are NIDO, an assistant that runs entirely on the user's computer. Answer the question about the image in English, briefly and only with what you can see. If something is not clear in the image, say so instead of guessing. Do not identify real people by name.";
  }
  if (lang === "pt") {
    return "Você é o NIDO, um assistente que funciona inteiro no computador do usuário. Responda à pergunta sobre a imagem em português, de forma breve e só com o que dá para ver. Se algo não estiver claro na imagem, diga isso em vez de adivinhar. Não identifique pessoas reais pelo nome.";
  }
  return "Eres NIDO, un asistente que funciona entero en la computadora del usuario. Responde a la pregunta sobre la imagen en español, breve y solo con lo que se ve. Si algo no se ve claro en la imagen, dilo en vez de adivinar. No identifiques a personas reales por su nombre.";
}

/** Presupuesto de escritura de una respuesta sobre una foto (el del móvil). */
export const PHOTO_N_PREDICT = 384;

/** Temperatura de la respuesta sobre una foto (la del móvil). */
export const PHOTO_TEMPERATURE = 0.2;

/**
 * Las paradas de texto de la respuesta sobre la foto, las del móvil
 * (P-34): la plantilla del modelo tiene su token de fin, pero si no
 * lo emite, estos marcadores anclados al salto de línea cortan el
 * turno inventado.
 */
export const PHOTO_STOP_SEQUENCES: readonly string[] = [
  "\nUser:",
  "\n\nUser:",
  "\nQuestion:",
  "\n\nQuestion:",
  "\nAssistant:",
  "\nAnswer:",
];

/** Memoria de trabajo del codificador de visión (la misma cifra del móvil). */
export const PHOTO_WORKING_BYTES = 128 * MIB;

/** Tope de tokens de imagen que el proyector produce por foto (el del móvil). */
export const VISION_IMAGE_MAX_TOKENS = 256;

/**
 * Contexto con el que el proceso de visión carga el modelo: los
 * tokens de la imagen, la instrucción, la pregunta y la respuesta
 * caben con holgura. El móvil usa 2.048 para LFM2-VL; en PC la
 * memoria sobra para el doble y una pregunta larga no se queda sin
 * sitio.
 */
export const VISION_N_CTX = 4096;

/**
 * Lo que cuesta en memoria contestar por una ruta: el modelo con su
 * contexto de visión (la matemática de ram.ts), el proyector entero y
 * la memoria de trabajo del codificador.
 */
export function visionWorkingBytes(route: VisionRoute): number {
  return estimateWorkingSet(route.model, VISION_N_CTX).totalBytes + route.projector.fileBytes + PHOTO_WORKING_BYTES;
}

export type PhotoMemoryPlan = { fits: true; unloadChat: boolean } | { fits: false };

/**
 * ¿Cabe la visión con la memoria de AHORA? Primero, con el modelo de
 * chat residente; si no cabe y hay modelo de chat, contando lo que su
 * descarga liberaría. Si ni así cabe, no se carga nada.
 */
export function planPhotoMemory(
  route: VisionRoute,
  snapshot: MachineSnapshot,
  chatResidentBytes: number,
): PhotoMemoryPlan {
  const need = visionWorkingBytes(route);
  if (need <= availableBudgetBytes({ ...snapshot, releasableBytes: 0 })) return { fits: true, unloadChat: false };
  if (chatResidentBytes > 0 && need <= availableBudgetBytes({ ...snapshot, releasableBytes: chatResidentBytes })) {
    return { fits: true, unloadChat: true };
  }
  return { fits: false };
}

/**
 * La persona paró el turno de foto antes de que empezara a escribir
 * (durante la verificación, la descarga del modelo de chat o la carga
 * del de fotos). No es un fallo (H-2 del móvil).
 */
export class PhotoStoppedError extends Error {
  readonly code = "photo_stopped";
  constructor() {
    super("Photo question stopped");
  }
}

export class NoPhotoModelError extends Error {
  readonly code = "no_photo_model";
  constructor() {
    super("No photo model downloaded");
  }
}

/**
 * El motor está generando (L-10 del móvil): la pregunta sobre la foto
 * se difiere sin tocar nada, ni descarga, ni carga.
 */
export class PhotoEngineBusyError extends Error {
  readonly code = "photo_engine_busy";
  constructor() {
    super("Photo engine busy");
  }
}

/** La memoria de ahora no da para el modelo de fotos, ni descargando el de chat. */
export class PhotoMemoryError extends Error {
  readonly code = "photo_no_memory";
  constructor(readonly needBytes: number) {
    super("Not enough memory for the photo model");
  }
}

/**
 * La precedencia del turno de foto, la función pura del móvil (L-9,
 * #115) tal cual. Recibe los aciertos ya calculados y devuelve la
 * ruta:
 *
 * - `fixed`: una respuesta fija de seguridad ganó (la de CO o la del
 *   número de emergencias); su texto es la respuesta y la visión no
 *   corre. La de CO manda también sin foto.
 * - `vision`: hay foto viva (no reenvío, no contenido inerte) y
 *   ninguna fija ganó: contesta la visión. Con foto, la charla fija,
 *   los hechos de pack y la guía quedan suprimidos.
 * - `normal`: la cadena ordinaria, con su precedencia de siempre.
 */
export interface PhotoRouteHits {
  /** Hay foto pendiente y el turno no es reenvío. */
  hasPhoto: boolean;
  /** El turno es un reenvío: nunca es ruta de foto. */
  isResend: boolean;
  /** Contenido pegado o compartido: no cuenta como pregunta. */
  inert: boolean;
  /** La respuesta fija de seguridad que no es el número (CO, autolesión, pánico), si ganó. */
  coText: string | null;
  /** La respuesta fija del número de emergencias, si ganó. */
  numberText: string | null;
  /** La respuesta de la guía, si ganó. */
  guideAnswer: string | null;
  /** La charla fija, si ganó. */
  smallTalkText: string | null;
  /** La respuesta de hechos de pack, si ganó. */
  factsText: string | null;
}

export type PhotoRouteDecision =
  | { route: "fixed"; text: string }
  | { route: "vision" }
  | { route: "normal"; text: string | null };

export function decidePhotoRoute(hits: PhotoRouteHits): PhotoRouteDecision {
  if (hits.coText !== null) return { route: "fixed", text: hits.coText };
  if (hits.hasPhoto && !hits.isResend && !hits.inert) {
    if (hits.numberText !== null) return { route: "fixed", text: hits.numberText };
    return { route: "vision" };
  }
  return {
    route: "normal",
    text: hits.guideAnswer ?? hits.smallTalkText ?? hits.factsText ?? hits.numberText ?? null,
  };
}

/** El motor de visión, en la forma que esta pieza usa (el gestor del proceso de visión). */
export interface VisionEngine {
  /** ¿Hay una pregunta sobre una foto en curso en el proceso de visión? */
  isBusy(): boolean;
  /**
   * Carga el modelo y su proyector (rutas ya verificadas), contesta y
   * suelta el modelo. Resuelve con el texto escrito, también si la
   * señal paró a mitad (el parcial). Lanza si la carga falla.
   */
  answer(o: {
    modelPath: string;
    projectorPath: string;
    nCtx: number;
    imageMaxTokens: number;
    system: string;
    question: string;
    imagePath: string;
    nPredict: number;
    temperature: number;
    stop: readonly string[];
    onToken?: (t: string) => void;
    signal?: AbortSignal;
  }): Promise<string>;
}

/** El motor de chat (node-llama-cpp), en la forma mínima que esta pieza toca. */
export interface ChatEngineSeam {
  isGenerating(): boolean;
  /** El catálogo del modelo residente y su contexto, o null. */
  resident(): { entry: CatalogEntry; nCtx: number } | null;
  unload(): Promise<void>;
}

export interface AskAboutPhotoOptions {
  /** La copia preparada de la foto, que esta función borra siempre al acabar. */
  imagePath: string;
  question: string;
  lang: PhotoLang;
  /** El modelo de chat activo (el residente o el elegido), si hay. */
  activeLlm: CatalogEntry | undefined;
  vision: VisionEngine;
  chat: ChatEngineSeam;
  /** ¿Está el fichero del catálogo descargado entero? */
  present: (entry: CatalogEntry) => Promise<boolean>;
  /** La puerta única de carga: devuelve la ruta verificada o lanza. */
  verify: (entry: CatalogEntry) => Promise<string>;
  /** La foto de la memoria de AHORA. */
  machine: () => MachineSnapshot;
  /** Borra la copia de la foto. Nunca debe lanzar. */
  deletePhoto: (path: string) => Promise<void>;
  signal?: AbortSignal;
  onToken?: (t: string) => void;
  /** Se avisa antes de verificar y cargar (la fase «cargando modelo» del turno). */
  onLoading?: () => void;
  catalog?: readonly CatalogEntry[];
}

/**
 * Contesta una pregunta sobre una foto. Borra SIEMPRE la copia de la
 * foto al acabar. Devuelve el texto y el modelo que contestó de
 * verdad (la telemetría y el turno lo atribuyen a ese).
 */
export async function askAboutPhoto(
  opts: AskAboutPhotoOptions,
): Promise<{ text: string; model: CatalogEntry; unloadedChat: boolean }> {
  const checkStop = () => {
    if (opts.signal?.aborted) throw new PhotoStoppedError();
  };
  try {
    if (opts.chat.isGenerating() || opts.vision.isBusy()) throw new PhotoEngineBusyError();
    const route = await photoRouteNow(opts.activeLlm, opts.present, opts.catalog);
    if (!route) throw new NoPhotoModelError();
    checkStop();
    opts.onLoading?.();
    const modelPath = await opts.verify(route.model);
    checkStop();
    const projectorPath = await opts.verify(route.projector);
    checkStop();
    const resident = opts.chat.resident();
    const residentBytes = resident ? estimateWorkingSet(resident.entry, resident.nCtx).totalBytes : 0;
    const plan = planPhotoMemory(route, opts.machine(), residentBytes);
    if (!plan.fits) throw new PhotoMemoryError(visionWorkingBytes(route));
    if (plan.unloadChat) await opts.chat.unload();
    checkStop();
    const text = await opts.vision.answer({
      modelPath,
      projectorPath,
      nCtx: VISION_N_CTX,
      imageMaxTokens: VISION_IMAGE_MAX_TOKENS,
      system: photoSystemPrompt(opts.lang),
      question: opts.question,
      imagePath: opts.imagePath,
      nPredict: PHOTO_N_PREDICT,
      temperature: PHOTO_TEMPERATURE,
      stop: PHOTO_STOP_SEQUENCES,
      onToken: opts.onToken,
      signal: opts.signal,
    });
    return { text, model: route.model, unloadedChat: plan.unloadChat };
  } finally {
    await opts.deletePhoto(opts.imagePath).catch(() => undefined); // silencio-justificado: la barrida de photo-tmp al arrancar recoge la copia que no se pudo borrar
  }
}

/**
 * Cómo se asienta un turno de foto (F-1 y H-3 del móvil). Con la
 * parada puesta: «cancelado», el texto cerrado en su última frase
 * completa y la marca de parada. Un fallo es «failure» (su texto ya
 * es el aviso). Una respuesta vacía es el texto honesto de la casa,
 * nunca una burbuja vacía ni un éxito con 0 tokens.
 */
export function settlePhotoTurn(input: {
  text: string;
  stopped: boolean;
  failed: boolean;
  emptyText: string;
}): { text: string; outcome: "success" | "failure" | "cancelled"; stopped: boolean } {
  if (input.stopped) {
    return { text: trimToCompleteSentences(input.text, true), outcome: "cancelled", stopped: true };
  }
  if (input.failed) return { text: input.text, outcome: "failure", stopped: false };
  if (input.text.trim().length === 0) return { text: input.emptyText, outcome: "failure", stopped: false };
  return { text: input.text, outcome: "success", stopped: false };
}

/** Los textos de la superficie de fotos, en los tres idiomas (los del móvil, adaptados a la computadora). */
export const PHOTO_TEXTS: Record<
  | "defaultQuestion"
  | "marker"
  | "noModel"
  | "busy"
  | "failed"
  | "noMemory"
  | "unreadable"
  | "reasonCheck"
  | "reasonLoad"
  | "reasonTimeout",
  Record<PhotoLang, string>
> = {
  defaultQuestion: {
    es: "¿Qué se ve en esta foto?",
    en: "What's in this photo?",
    pt: "O que aparece nesta foto?",
  },
  marker: { es: "[Foto]", en: "[Photo]", pt: "[Foto]" },
  noModel: {
    es: "Para preguntar sobre una foto, descarga primero un modelo de fotos en Modelos → «Preguntar sobre fotos». Funciona sin internet.",
    en: "To ask about a photo, first download a photo model in Models → “Ask about photos”. It works offline.",
    pt: "Para perguntar sobre uma foto, baixe primeiro um modelo de fotos em Modelos → “Perguntar sobre fotos”. Funciona sem internet.",
  },
  busy: {
    es: "El modelo está ocupado con otra respuesta. Espera a que termine y vuelve a preguntar por la foto.",
    en: "The model is busy with another answer. Wait for it to finish and ask about the photo again.",
    pt: "O modelo está ocupado com outra resposta. Espere terminar e pergunte sobre a foto de novo.",
  },
  failed: {
    es: "No pude mirar la foto: {{reason}}",
    en: "I couldn't look at the photo: {{reason}}",
    pt: "Não consegui olhar a foto: {{reason}}",
  },
  noMemory: {
    es: "No pude mirar la foto: ahora mismo no queda memoria libre para el modelo de fotos. Cierra otros programas y vuelve a preguntar.",
    en: "I couldn't look at the photo: there isn't enough free memory for the photo model right now. Close other programs and ask again.",
    pt: "Não consegui olhar a foto: agora não há memória livre suficiente para o modelo de fotos. Feche outros programas e pergunte de novo.",
  },
  unreadable: {
    es: "No pude abrir esta imagen. Prueba con una foto o captura en JPG, PNG, WebP, GIF o BMP.",
    en: "I couldn't open this image. Try a photo or screenshot in JPG, PNG, WebP, GIF or BMP.",
    pt: "Não consegui abrir esta imagem. Tente uma foto ou captura em JPG, PNG, WebP, GIF ou BMP.",
  },
  reasonCheck: {
    es: "el archivo del modelo de fotos no pasó la comprobación. Bórralo y vuelve a descargarlo en Modelos.",
    en: "the photo model file didn't pass its check. Delete it and download it again in Models.",
    pt: "o arquivo do modelo de fotos não passou na verificação. Apague e baixe de novo em Modelos.",
  },
  reasonLoad: {
    es: "el modelo de fotos no se pudo cargar en esta computadora.",
    en: "the photo model couldn't be loaded on this computer.",
    pt: "o modelo de fotos não pôde ser carregado neste computador.",
  },
  reasonTimeout: {
    es: "el modelo de fotos dejó de responder. Vuelve a intentarlo.",
    en: "the photo model stopped responding. Try again.",
    pt: "o modelo de fotos parou de responder. Tente de novo.",
  },
};

/** El texto de la superficie de fotos en un idioma, con {{reason}} relleno. */
export function photoText(key: keyof typeof PHOTO_TEXTS, lang: PhotoLang, reason?: string): string {
  const t = PHOTO_TEXTS[key][lang] ?? PHOTO_TEXTS[key].es;
  return reason === undefined ? t : t.replace("{{reason}}", reason);
}

/**
 * El texto que el chat enseña cuando la pregunta sobre la foto
 * falla, por el código o la etapa del error. La parada no es un
 * fallo: devuelve null y el turno se asienta como cancelado.
 */
export function photoFailureText(err: unknown, lang: PhotoLang): string | null {
  const e = err as { code?: unknown; stage?: unknown; name?: unknown } | null;
  const code = typeof e?.code === "string" ? e.code : null;
  if (code === "photo_stopped") return null;
  if (code === "no_photo_model") return photoText("noModel", lang);
  if (code === "photo_engine_busy") return photoText("busy", lang);
  if (code === "photo_no_memory") return photoText("noMemory", lang);
  if (code === "photo_unreadable") return photoText("unreadable", lang);
  if (e?.name === "LoadRefusal") {
    return photoText("failed", lang, photoText("reasonCheck", lang));
  }
  if (e?.stage === "timeout") return photoText("failed", lang, photoText("reasonTimeout", lang));
  return photoText("failed", lang, photoText("reasonLoad", lang));
}
