/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * visionHost.ts — el anfitrión del proceso propio de visión.
 * Como la voz, llama.cpp multimodal vive en un proceso de
 * utilidad de Electron hijo del principal: un fallo del addon
 * nativo no se lleva la app, la memoria de la foto es la de
 * este proceso y el gestor lo mata al terminar cada pregunta,
 * así que lo que las arenas nativas retengan vuelve entero al
 * sistema. El motor de chat (node-llama-cpp) sigue en el
 * principal y no comparte nada con este.
 *
 * El protocolo (process.parentPort):
 *   entra: ask {id, modelPath, projectorPath, nCtx,
 *               imageMaxTokens, system, question, imagePath,
 *               nPredict, temperature, stop} · stop {id}
 *   sale:  loaded {id} · token {id, text} · done {id, text} ·
 *          error {id, stage, message}
 *
 * Las rutas que llegan en «ask» ya pasaron verifiedModelPath
 * (tamaño y sha256) en el principal, y la foto es la copia
 * preparada (PNG sin metadatos) que el principal borra.
 */

import { createVisionHost, type LlamaNodeModule } from "./visionHostCore.ts";

interface ParentPortLike {
  postMessage(message: unknown): void;
  on(event: "message", listener: (event: { data: unknown }) => void): void;
}

const parentPort = (process as unknown as { parentPort: ParentPortLike }).parentPort;

// El nombre va en una variable para que la verificación de tipos
// no recorra las fuentes TypeScript del paquete: el anfitrión usa
// solo la forma mínima de visionHostCore.
const LLAMA_NODE = "@fugood/llama.node";

const onMessage = createVisionHost(
  async () => (await import(/* @vite-ignore */ LLAMA_NODE)) as unknown as LlamaNodeModule,
  (message) => parentPort.postMessage(message),
);

parentPort.on("message", (event) => onMessage(event.data));
