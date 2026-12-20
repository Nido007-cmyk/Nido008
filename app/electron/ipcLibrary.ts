/**
 * Los canales de la guía, los paquetes y la biblioteca.
 * Salieron de installServices() en services.ts sin cambios.
 */
import { readPackGuide } from "../../src/rag/packs.js";
import { getGuideVisited, markGuideVisited } from "../../src/models/settings.js";
import { handle, libraryData, packGuideSections, packsData, session } from "./services.ts";

/** Registra estos canales; installServices() la llama en su sitio de siempre. */
export function registerLibraryIpc(): void {
  // Las marcas de visto de la guía (pasada de la guía): viven en
  // los ajustes cifrados, cosméticas si se pierden; la escritura
  // exige la sesión viva, como las demás escrituras selladas.
  handle("nido:guide-mark", async (_e, args: { key?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.key !== "string" || args.key.length === 0) {
      return { ok: false, reason: "bad-key" };
    }
    await markGuideVisited(args.key);
    // H-P7: la lectura de vuelta distingue «vacío» de
    // «falló»: un catch que devuelve [] enseñaría la guía
    // como nunca visitada con el estado olvidado en
    // silencio.
    const visited = await getGuideVisited().catch(() => null);
    if (visited === null) return { ok: false, reason: "read-failed" };
    return { ok: true, guideVisited: visited };
  });

  // El espejo de lectura de la marca (A-U3): la foto del
  // bootstrap se compone una vez por arranque y envejece
  // dentro de la sesión; la sección de Aprende lee la
  // verdad al montar por este canal, como el móvil lee su
  // almacén al montar su pantalla de la guía.
  handle("nido:guide-visited", async () => {
    if (!session) return { ok: false, reason: "locked" };
    // H-P7: como en la marca, «sin visitas» y «no se pudo
    // leer» no son la misma respuesta.
    const visited = await getGuideVisited().catch(() => null);
    if (visited === null) return { ok: false, reason: "read-failed" };
    return { ok: true, guideVisited: visited };
  });

  // La sección de paquetes de Ajustes (paso 8 de E5): la lista
  // se deriva en cada gesto desde las tres fuentes por la
  // derivación del núcleo, y las acciones corren por la puerta
  // real (descarga verificada, importación con confirmación que
  // nombra el origen verificado, retirada con sus tres
  // borrados). La carcasa no implementa descarga ni verifica
  // nada por su cuenta.
  handle("nido:packs-list", async () => {
    if (!session) return { ok: false, reason: "locked" };
    return { ok: true, ...(await packsData()) };
  });

  // El lector de guías de la Biblioteca (B-1 del bloque de
  // cableado): el índice y el documento se componen desde el
  // núcleo (listPackGuides / readPackGuide), que nunca carga
  // un motor; un paquete sin guías no abre sección, como en
  // la pantalla del móvil. Y el canal de B-4 en su rama β
  // dirimida: la tarjeta de paquetes deriva su foto al
  // entrar desde el mismo libraryData() que el bootstrap
  // compone, con boot.library como foto inicial.
  handle("nido:pack-guides", async () => {
    if (!session) return { ok: false, reason: "locked" };
    return { ok: true, sections: await packGuideSections() };
  });

  handle("nido:pack-guide-read", async (_e, args: { packId?: string; guideId?: number }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.packId !== "string" || typeof args?.guideId !== "number") {
      return { ok: true, doc: null };
    }
    return { ok: true, doc: await readPackGuide(args.packId, args.guideId) };
  });

  handle("nido:library-data", async () => {
    if (!session) return { ok: false, reason: "locked" };
    return { ok: true, ...(await libraryData()) };
  });
}
