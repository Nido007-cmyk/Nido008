/**
 * Los canales de documentos.
 * Salieron de installServices() en services.ts sin cambios.
 */
import { stat } from "node:fs/promises";
import { deleteCustomCollection, setCustomCollectionActive } from "../../src/rag/db.js";
import { DocImportError, importDocuments, type DocImportErrorCode, type ImportWarningReason, type PickedDocumentFile } from "../../src/services/documentImporter.js";
import { listLibraryCollections } from "../../src/services/libraryDocs.js";
import { handle, session } from "./services.ts";

/** Registra estos canales; installServices() la llama en su sitio de siempre. */
export function registerDocumentIpc(): void {
  // E6 (paso 7): la importación de documentos personales. Las
  // rutas llegan del renderizador (su input de fichero,
  // resuelto por webUtils en el preload), como las de los
  // paquetes: el proceso principal no abre ningún selector
  // libre. El lote entra como UNA colección con el nombre del
  // primer fichero (o el que la superficie pase), y el
  // resultado lleva sus avisos por fichero en su vocabulario.
  // Segunda auditoría (F-21, mapeo dirimido en §B-296): el código
  // de error de una llamada que no entró viaja en los avisos de la
  // tanda con la razón de su mismo nombre. Seis códigos ya tenían
  // su razón gemela en ImportWarningReason; tooLarge,
  // tooManyChunks y scannedNoOcr la estrenan ahí y solo nacen en
  // la respuesta de este canal: ninguna llamada los persiste como
  // aviso. tooLarge nunca se mapea a imageTooManyPixels (esa razón
  // es del tope de píxeles, no del de tamaño).
  const warningReasonForCode = (code: DocImportErrorCode): ImportWarningReason => code;

  handle("nido:documents-import", async (_e, args: { paths: string[]; name?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const paths = Array.isArray(args?.paths)
      ? args.paths.filter((p): p is string => typeof p === "string" && p.length > 0)
      : [];
    if (paths.length === 0) return { ok: false, reason: "no-paths" };
    const files: PickedDocumentFile[] = [];
    // H-P7: el fichero que no se puede medir no entra en
    // la tanda como un fichero sin tamaño (size: null y a
    // ver qué pasa dentro): la respuesta lo marca ilegible
    // con su nombre, y si ninguno se puede medir la tanda
    // entera es ese fallo, nombrado.
    const unreadable: string[] = [];
    for (const p of paths) {
      const name = p.split(/[\\/]/).pop() ?? p;
      const st = await stat(p).catch(() => null);
      if (!st) {
        unreadable.push(name);
        continue;
      }
      files.push({ uri: p, name, size: st.size });
    }
    if (files.length === 0) {
      return { ok: false, reason: "unreadable", unreadable };
    }
    const fallback = files[0].name.replace(/\.[^.]+$/, "");
    const explicit = typeof args?.name === "string" && args.name.trim().length > 0 ? args.name.trim() : null;
    try {
      // Auditoría final (F-14): sin nombre explícito y con
      // varios ficheros, cada fichero es su propia colección
      // con su nombre. Antes la tanda entera entraba como
      // una sola colección llamada como el primer fichero y
      // los demás quedaban dentro sin nombre propio (la
      // lista enseñaba dos colecciones con el mismo nombre
      // y el segundo fichero, ofrecido solo después, salía
      // «ya está en tu biblioteca» sin estarlo a su nombre).
      // Con nombre explícito o un solo fichero manda la
      // forma de siempre: una colección con ese nombre.
      if (!explicit && files.length > 1) {
        const createdAll = [];
        // Segunda auditoría (F-21): cada fichero se captura por
        // separado, en la forma de las dos hermanas de la casa
        // (los adjuntos del chat en composeTurnMaterial y la cola
        // de descargas de modelos). Antes el bucle no capturaba:
        // si un fichero tardío lanzaba, lo ya importado se
        // descartaba de la respuesta y la tarjeta servía «No
        // entró ningún documento» mintiendo: los anteriores sí
        // entraron y los posteriores nunca se intentaron. Ahora
        // el fracaso de un fichero viaja en los avisos con su
        // nombre y su razón, y la tanda solo fracasa entera
        // cuando nada entró (un duplicado cuenta como entrada:
        // su aviso alreadyImported viaja en la respuesta).
        const failedWarnings: { name: string; reason: ImportWarningReason }[] = [];
        let firstError: unknown = null;
        for (const f of files) {
          try {
            createdAll.push(await importDocuments([f], f.name.replace(/\.[^.]+$/, "")));
          } catch (e) {
            // Solo los errores con código del importador se
            // capturan por fichero; un lanzamiento sin código se
            // relanza a la captura de fuera, como hasta hoy.
            if (!(e instanceof DocImportError)) throw e;
            if (firstError === null) firstError = e;
            failedWarnings.push({ name: f.name, reason: warningReasonForCode(e.code) });
          }
        }
        // Nada entró: el fracaso es verdadero y lleva el código
        // de la escalera del primer error, por la captura de
        // fuera de siempre.
        if (createdAll.length === 0 && firstError !== null) throw firstError;
        return {
          ok: true,
          name: createdAll.map((c) => c.name).join(", "),
          chunkCount: createdAll.reduce((n, c) => n + c.chunkCount, 0),
          warnings: [...createdAll.flatMap((c) => c.importWarnings ?? []), ...failedWarnings],
          searchPending: createdAll.some((c) => c.searchPending),
          evictedNames: createdAll.flatMap((c) => c.evictedNames ?? []),
          unreadable,
        };
      }
      const name = explicit ?? fallback;
      const created = await importDocuments(files, name);
      return {
        ok: true,
        name: created.name,
        chunkCount: created.chunkCount,
        warnings: created.importWarnings ?? [],
        // A-U4 (pieza 2): el hecho de la degradación por el
        // modelo ausente cruza en la respuesta, para que la
        // tarjeta nombre el hecho y su remedio en vez de
        // culpar al archivo (la letra es docsImportedNoSearch).
        searchPending: created.searchPending,
        // Ronda 15 (H-2): las colecciones que la pasada de
        // presupuesto expulsó para hacer sitio a esta
        // importación, nombradas en la misma respuesta.
        evictedNames: created.evictedNames ?? [],
        unreadable,
      };
    } catch (e) {
      const code = (e as { code?: unknown })?.code;
      return {
        ok: false,
        reason: typeof code === "string" ? code : "import-failed",
        message: e instanceof Error ? e.message : String(e),
      };
    }
  });

  // E6 (paso 8): la Biblioteca de documentos personales. La
  // lista lleva la medida real de cada colección (la suma
  // viva de M-32, nunca la estimación del selector), sus
  // documentos desde el registro y sus vectores pendientes
  // de reindexado; activar, borrar y exportar devuelven la
  // lista fresca para que la superficie enseñe el estado
  // nuevo sin otra vuelta.
  handle("nido:documents-list", async () => {
    if (!session) return { ok: false, reason: "locked" };
    return { ok: true, ...(await listLibraryCollections()) };
  });

  handle("nido:documents-set-active", async (_e, args: { id: string; active: boolean }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || typeof args?.active !== "boolean") {
      return { ok: false, reason: "bad-args" };
    }
    await setCustomCollectionActive(args.id, args.active);
    return { ok: true, ...(await listLibraryCollections()) };
  });

  handle("nido:documents-delete", async (_e, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string") return { ok: false, reason: "bad-args" };
    await deleteCustomCollection(args.id);
    return { ok: true, ...(await listLibraryCollections()) };
  });
}
