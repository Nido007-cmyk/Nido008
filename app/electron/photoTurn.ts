/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * photoTurn.ts — la foto de un envío del chat, del lado de la
 * carcasa. Decide si el envío es una pregunta sobre una foto
 * (un solo adjunto, que es una imagen, y un modelo que sabe
 * mirarla ya descargado), compone el texto que se guarda (la
 * marca «[Foto]» y la pregunta, nunca la imagen) y ata la foto
 * de ESTE turno a la dependencia askAboutPhoto del turno.
 *
 * Sin modelo de fotos la imagen sigue el camino de siempre (el
 * OCR, que lee su texto): la pieza nueva no le quita nada a
 * quien no la ha descargado.
 */

import type { CatalogEntry } from "../../src/core/catalog.js";
import type { MachineSnapshot } from "../../src/core/ram.js";
import type { TurnDeps } from "../../src/turn/turnPipeline.js";
import {
  askAboutPhoto,
  photoRouteNow,
  photoText,
  type ChatEngineSeam,
  type PhotoLang,
  type VisionEngine,
} from "../../src/vision/photoQuestion.js";

/** El adjunto tal y como llega por el canal del envío. */
export interface SentAttachment {
  name: string;
  kind: string;
  path?: string;
  dataBase64?: string;
}

/** La foto del envío: por ruta (fichero elegido) o en bytes (captura pegada). */
export interface PhotoSource {
  name: string;
  source: string | Uint8Array;
}

/** El único adjunto del envío, si es una imagen legible por ruta o en bytes. */
export function photoAttachmentOf(attachments: SentAttachment[] | undefined): PhotoSource | null {
  if (!attachments || attachments.length !== 1) return null;
  const att = attachments[0];
  if (att.kind !== "image") return null;
  if (typeof att.path === "string" && att.path.length > 0) return { name: att.name, source: att.path };
  if (typeof att.dataBase64 === "string" && att.dataBase64.length > 0) {
    return { name: att.name, source: Buffer.from(att.dataBase64, "base64") };
  }
  return null;
}

/** La pregunta del turno: el texto escrito o, sin texto, la de por defecto. */
export function photoQuestionOf(text: string, lang: PhotoLang): string {
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed : photoText("defaultQuestion", lang);
}

/** El texto que se guarda con el turno: la marca y la pregunta. */
export function photoTurnText(question: string, lang: PhotoLang): string {
  return `${photoText("marker", lang)} ${question}`;
}

export interface PhotoTurnDeps {
  /** El modelo de chat activo (el residente o el elegido), si hay. */
  activeLlm: () => Promise<CatalogEntry | undefined>;
  present: (entry: CatalogEntry) => Promise<boolean>;
  verify: (entry: CatalogEntry) => Promise<string>;
  machine: () => MachineSnapshot;
  vision: () => VisionEngine;
  chat: ChatEngineSeam;
  /** Prepara la copia (src/vision/photoPrep.ts) y devuelve su ruta. */
  prepare: (source: string | Uint8Array) => Promise<string>;
  deletePhoto: (path: string) => Promise<void>;
  catalog?: readonly CatalogEntry[];
}

/**
 * ¿Hay ahora un modelo que sepa mirar fotos? Es la misma
 * elección que hará la pregunta (photoRouteNow); un fallo de la
 * lectura cuenta como no.
 */
export async function photoRouteAvailable(deps: PhotoTurnDeps): Promise<boolean> {
  try {
    const active = await deps.activeLlm();
    return (await photoRouteNow(active, deps.present, deps.catalog)) !== null;
  } catch {
    return false;
  }
}

/**
 * La dependencia askAboutPhoto del turno, con la foto de este
 * envío dentro. La copia se prepara al preguntar (si la
 * respuesta fija de seguridad gana, la foto ni se decodifica) y
 * askAboutPhoto la borra siempre al acabar.
 */
export function photoAskerFor(
  photo: PhotoSource,
  deps: PhotoTurnDeps,
): NonNullable<TurnDeps["askAboutPhoto"]> {
  return async (o) => {
    const copy = await deps.prepare(photo.source);
    const result = await askAboutPhoto({
      imagePath: copy,
      question: o.question,
      lang: o.lang,
      activeLlm: await deps.activeLlm().catch(() => undefined), // silencio-justificado: sin lectura del activo, la vía de foto elige el modelo de fotos pequeño
      vision: deps.vision(),
      chat: deps.chat,
      present: deps.present,
      verify: deps.verify,
      machine: deps.machine,
      deletePhoto: deps.deletePhoto,
      signal: o.signal,
      onToken: o.onToken,
      onLoading: o.onLoading,
      catalog: deps.catalog,
    });
    return { text: result.text, modelId: `${result.model.id}.gguf` };
  };
}
