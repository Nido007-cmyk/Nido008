/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * permissionPolicy.ts — la política de medios de la carcasa,
 * como módulo PURO (hallazgo F de la auditoría): sin una sola
 * importación de Electron, para que la batería lo ejercite
 * sin la carcasa entera, en la forma de appUrl.ts.
 *
 * La pregunta que esta pieza responde —«¿puede concederse
 * esta petición de medios?»— nace del defecto medido por la
 * sonda anticipada de S-PERM: Electron funde micrófono y
 * cámara en el único permiso «media», y el manejador de
 * peticiones concedía por nombre, así que una petición de
 * solo vídeo se concedía igual que la del dictado. La
 * política gobernada del producto es la del móvil (que
 * declara solo RECORD_AUDIO): solo audio, solo desde su
 * gesto, y la cámara inexistente. El único sitio donde
 * Electron separa las dos capturas es el detalle de la
 * petición (`mediaTypes`), y esta función es su dirimen.
 */

/**
 * ¿Se concede una petición «media» con estos tipos?
 *
 * True solo si hay al menos un tipo pedido y todos son
 * "audio". Sin detalle o con la lista vacía, la respuesta
 * es denegar: fail-closed con su causa — el único
 * llamante real del producto, el dictado, siempre declara
 * ['audio'], y un «media» sin tipos declarados no es
 * ningún camino del producto.
 */
export function mediaRequestAllowed(mediaTypes: readonly string[] | undefined): boolean {
    if (!mediaTypes || mediaTypes.length === 0)
        return false;
    return mediaTypes.every((type) => type === "audio");
}
