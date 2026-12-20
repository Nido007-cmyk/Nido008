/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Censo del contrato de canales IPC (tanda 14, auditorías de la
 * carcasa y del §8.9): el contrato vive en tres sitios — el preload
 * que invoca/envía/escucha, los manejadores del proceso principal
 * (services.ts y la carcasa) y el tipo del puente en el renderer —
 * y ninguna batería lo nombraba. Este censo lee los ficheros reales
 * como texto y afirma las dos direcciones: todo canal que el
 * preload toca está atendido o emitido en el principal, y todo
 * canal atendido en el principal es invocado por el preload (sin
 * manejadores huérfanos). La prueba de persistencia de producción
 * del §8.9 es otra pieza (acto 6, sobre el paquete); este censo es
 * la guarda estática del contrato.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readAppSource } from "../../app/src/App/appSource.testkit.js";
import { readServicesSource } from "../../app/electron/servicesSource.testkit.js";

const read = (rel: string) =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const preload = read("../../app/electron/preload.ts");
const indexSrc = read("../../app/electron/index.ts");
const appSrc = readAppSource();
const mainSrc =
  readServicesSource() +
  "\n" +
  indexSrc +
  "\n" +
  read("../../app/electron/shell.ts") +
  "\n" +
  // E8 (paso 6): la carcasa de avisos emite nido:notices-show
  // desde noticeShell.ts; el censo la lee como parte del
  // principal, que es donde vive.
  read("../../app/electron/noticeShell.ts") +
  "\n" +
  // A-1 (Mensajes NIDO reales en PC): los canales nido:p2p-*
  // se registran en nidoMessaging.ts, por el mismo handle con
  // guarda de remitente que services.ts le inyecta.
  read("../../app/electron/nidoMessaging.ts") +
  "\n" +
  // Pieza 7 (herramientas MCP): los canales nido:mcp-* se
  // registran en mcp.ts, por el mismo handle de services.ts.
  read("../../app/electron/mcp.ts") +
  "\n" +
  // La API local: los canales nido:local-api-* se registran en
  // localApi.ts, por el mismo handle con guarda de remitente.
  read("../../app/electron/localApi.ts");

const grab = (src: string, re: RegExp) => [...src.matchAll(re)].map((m) => m[1]);

const invoked = new Set(grab(preload, /ipcRenderer\.invoke\("([^"]+)"/g));
const sent = new Set(grab(preload, /ipcRenderer\.send\("([^"]+)"/g));
const listened = new Set(grab(preload, /ipcRenderer\.on\("([^"]+)"/g));
const handled = new Set([
  ...grab(mainSrc, /\bhandle\("([^"]+)"/g),
  ...grab(mainSrc, /ipcMain\.handle\("([^"]+)"/g),
]);
const onMain = new Set(grab(mainSrc, /ipcMain\.on\("([^"]+)"/g));
const emitted = new Set(grab(mainSrc, /\.send\("([^"]+)"/g));

describe("IPC channel contract census (tanda 14)", () => {
  it("the preload surface is the signed one (108 invokes, 2 sends, 10 listeners)", () => {
    // Re-firmado en E4 (paso 6): la superficie del gestor
    // añadió tres canales (model-download, model-download-pause
    // y model-discard); modelsListLight reusa models-list.
    // Re-firmado en E5 (paso 8): la sección de paquetes añadió
    // cuatro canales (packs-list, pack-install, pack-import-path
    // y pack-remove).
    // Re-firmado en la pasada de la guía: las marcas de visto
    // de «Aprende» añaden un canal (guide-mark).
    // Re-firmado en E6 (paso 7): la importación de documentos
    // añade un canal (documents-import); docFilePath resuelve
    // la ruta por webUtils, sin invocación.
    // Re-firmado en E6 (paso 8): la Biblioteca de documentos
    // añade cuatro canales (documents-list,
    // documents-set-active, documents-delete y
    // documents-export).
    // Re-firmado en el bloque del loop (§2, H-LOOP-5): la
    // lista de la memoria añade dos canales (memory-list y
    // memory-delete).
    // Re-firmado en el bloque de cableado (B-1): el lector
    // de guías añade dos canales (pack-guides y
    // pack-guide-read) y la frescura de la tarjeta de
    // paquetes el suyo (library-data).
    // Re-firmado en el bloque de cableado (clúster de
    // Biblioteca, B-5): se retira about-data, el canal sin
    // llamante cuya fuente el bootstrap ya sirve.
    // Re-firmado en E7 (paso 6): la sección Agenda añade
    // cinco canales (agenda-data, agenda-event-save,
    // agenda-event-delete, agenda-contact-save y
    // agenda-contact-delete).
    // Re-firmado en E8 (paso 4): las acciones del aviso
    // interno añaden un canal (notice-act); la lista de
    // avisos viaja en la carga extendida de agenda-data.
    // Re-firmado en E8 (paso 8): las tareas programadas
    // añaden tres canales (tasks-list, tasks-save y
    // tasks-delete) para su tarjeta de Ajustes.
    // Re-firmado en E9 (paso 1): la espina de escucha añade
    // tres canales (voice-engine-state, voice-dictation-start
    // y voice-dictation-stop), un envío de audio sin
    // respuesta (voice-dictation-audio) y un evento de
    // dictado (voice-event).
    // Re-firmado en E9 (paso 2): la lectura añade tres
    // canales (voice-speak-state, voice-synth y
    // voice-speak-release).
    // Re-firmado en E9 (paso 5): la tarjeta de activos de
    // voz añade dos canales (voice-assets y
    // voice-asset-install) y un evento de progreso
    // (voice-asset-progress).
    // Re-firmado en E10 (paso 4): el plan de investigación
    // visible añade un canal (research-plan); el plan
    // editado viaja en la carga de turn-send, sin canal
    // nuevo.
    // Re-firmado en E10 (paso 5): la exportación del
    // informe añade un canal (research-report-export),
    // solo por acción explícita de la persona.
    // Re-firmado en E10 (paso 6): las sesiones de
    // investigación añaden dos canales (research-sessions
    // y research-session-delete); la reanudación viaja en
    // la carga de turn-send, sin canal nuevo.
    // Re-firmado en E11 (paso 4): la exportación de la
    // conversación añade tres canales (export-save-dialog,
    // export-write y export-drag-start), uno por gesto
    // expreso de la persona.
    // Re-firmado en E11 (paso 7): la entrega del enlace
    // retenido añade un canal (link-pending); la llegada
    // en caliente avisa por el evento nido:link.
    // Re-firmado en E11 (paso 9): la búsqueda global añade
    // un canal (conversation-search) sobre el índice
    // cifrado.
    // Re-firmado en E11 (O-1·E11): la adopción del
    // respaldo y la rotación añade dos canales
    // (backup-export y vault-rotate-request).
    // Re-firmado en la cadena de curas (acto 6, O-12):
    // el historial de acciones añade tres canales
    // (action-log-list, action-log-undo y
    // action-log-clear) para la tarjeta de permisos.
    // Re-firmado en la tanda PUERTA .ics/.vcf: la puerta
    // de ficheros de la Agenda añade tres canales
    // (agenda-import-preview, agenda-import-commit y
    // agenda-export) sobre los motores del núcleo.
    // Re-firmado en la tanda SUPERFICIES DE BÓVEDA:
    // restaurar y borrar añaden tres canales
    // (backup-restore-preview, backup-restore y
    // vault-wipe) sobre el motor de respaldo de E2 y la
    // primitiva extendida de borrado.
    // Re-firmado en la tanda A-U3: el espejo de lectura
    // de las marcas de la guía añade un canal
    // (guide-visited) junto al de marca.
    // Re-firmado en la tanda A-U5: el espejo de lectura
    // de los ajustes de memoria añade un canal
    // (memory-settings) junto al de escritura.
    // Re-firmado en la cura 1 de la ronda 8: la
    // re-estimación del plan editado añade un canal
    // (research-plan-reestimate) junto al del plan.
    // Re-firmado en la tanda del canal D-1(a): la vuelta
    // con el respaldo desde la puerta bloqueada añade
    // dos canales (backup-recover-preview y
    // backup-recover) junto a los de restaurar.
    // Re-firmado en UI A (UI-4): el borrado de un modelo
    // instalado añade un canal (model-delete) junto a
    // los del gestor de modelos.
    // Re-firmado en UI B (UI-5): el borrado con deshacer
    // añade dos canales (conversation-delete-pending y
    // conversation-delete-undo) junto al borrado.
    // Re-firmado en la tanda D-8 (registro de red): la
    // foto del registro añade un canal (network-log)
    // junto a los del historial de acciones.
    // Re-firmado en #118-B (casa Evaluation): el banco de
    // velocidad añade un canal (speed-bench).
    // Re-firmado en la ronda de curas de la auditoría
    // de #118-B (E-2): la puerta de parada del banco
    // añade un canal (speed-bench-stop) y un miembro
    // del puente (speedBenchStop).
    // Re-firmado en la ronda de superficies (Press):
    // «Guardar como PDF» añade un canal (export-pdf)
    // junto a los de la exportación de la conversación.
    // Re-firmado en la misma ronda (Editar respuestas):
    // la edición de una respuesta añade un canal
    // (conversation-edit-answer) junto a los del
    // borrado de la conversación.
    // Re-firmado en la tanda 16 (cura F-13): la fuente
    // manual de actualizaciones añadió un canal
    // (nido:update-source, en ac79a34) y su re-firma no
    // se hizo entonces; el censo la cobra ahora, con la
    // superficie servida medida íntegra (84/84).
    // Re-firmado en la auditoría de cableado de la UI
    // (2026-12-05): se retira el borrado inmediato
    // (conversation-delete), que nada en la interfaz
    // invocaba y saltaba el deshacer; el pendiente y su
    // deshacer son el único borrado (83/83).
    // Re-firmado en CPC-3: la memoria portable añade
    // tres canales (memory-export, memory-import-preview
    // y memory-import) y sus tres miembros del puente
    // (86/86).
    // Re-firmado en la cura PC n.º 4 (CM-1 y marca de
    // reporte): el reporte de una respuesta añade un
    // canal (conversation-report-answer) junto a los de
    // la conversación (87/87).
    // Re-firmado en A-1 (Mensajes NIDO reales en PC): el
    // panel NIDO añade once canales (p2p-state,
    // p2p-accept-terms, p2p-link-start, p2p-link-stop,
    // p2p-pair, p2p-verify, p2p-conversation, p2p-send,
    // p2p-connect, p2p-block y p2p-delete) y un evento
    // (nido:p2p-event) (98/98).
    // Re-firmado en la auditoría de accesibilidad
    // (diciembre de 2026): el aviso de deshacer que se
    // pausa al pasar el ratón o el foco añade un canal
    // (conversation-delete-hold) (99/99).
    // Re-firmado en la auditoría 2026-12-15 (PA20): denunciar a
    // un contacto añade nido:p2p-report, como el móvil
    // (100/100 con el canal de la accesibilidad).
    // Re-firmado con la API local: nido:local-api-state,
    // nido:local-api-set y nido:local-api-rotate-key (103/103).
    // Re-firmado en la pieza 7 (herramientas MCP): la tarjeta
    // de Ajustes añade nido:mcp-state, nido:mcp-save,
    // nido:mcp-remove, nido:mcp-set-enabled y
    // nido:mcp-reconnect (108/108).
    // Re-firmado en la recuperación de S3 (segunda pasada
    // 2026-12-19): la tarjeta de pérdida de identidad del
    // panel NIDO añade nido:p2p-recover-identity (109/109).
    expect(invoked.size).toBe(109);
    expect(sent).toEqual(new Set(["nido:confirm-response", "nido:voice-dictation-audio"]));
    // Re-firmado en E8 (paso 6): el clic de la notificación
    // del sistema y las acciones de la bandeja emiten
    // nido:notices-show hacia el renderizador.
    // Re-firmado en la pasada como usuario (2026-12-16):
    // nido:confirm-cancelled cierra en la ventana las
    // tarjetas que la carcasa drena (10 oyentes).
    expect(listened).toEqual(
      new Set(["nido:turn-token", "nido:turn-phase", "nido:confirm-request", "nido:confirm-cancelled", "nido:vault-locked", "nido:notices-show", "nido:voice-event", "nido:voice-asset-progress", "nido:link", "nido:p2p-event"]),
    );
  });

  it("every channel the preload invokes is handled in the main process", () => {
    const orphans = [...invoked].filter((c) => !handled.has(c));
    expect(orphans).toEqual([]);
  });

  it("every handled channel is invoked by the preload (no orphan handlers)", () => {
    const orphans = [...handled].filter((c) => !invoked.has(c));
    expect(orphans).toEqual([]);
  });

  it("the confirm-response send has its ipcMain.on, and every listened event is emitted in main", () => {
    for (const c of sent) expect(onMain.has(c), c).toBe(true);
    const silent = [...listened].filter((c) => !emitted.has(c));
    expect(silent).toEqual([]);
  });

  it("every handler is registered exactly once (R-3)", () => {
    const registrations = grab(mainSrc, /(?:ipcMain\.)?handle\("([^"]+)"/g).length;
    expect(registrations).toBe(handled.size);
    const onRegistrations = grab(mainSrc, /ipcMain\.on\("([^"]+)"/g).length;
    expect(onRegistrations).toBe(onMain.size);
  });

  it("the renderer's bridge type names exactly the members the preload exposes (R-1)", () => {
    const exposedBlock = preload.slice(preload.indexOf("exposeInMainWorld"));
    const exposed = new Set(grab(exposedBlock, /^\s{4}(\w+):/gm));
    // The interface block, cut by brace counting (its return types
    // carry nested braces, so a naive first-} cut truncates it).
    const start = appSrc.indexOf("interface NidoBridge");
    let depth = 0;
    let end = start;
    for (; end < appSrc.length; end++) {
      if (appSrc[end] === "{") depth++;
      else if (appSrc[end] === "}") {
        depth--;
        if (depth === 0) break;
      }
    }
    const typeBlock = appSrc.slice(start, end + 1);
    const typed = new Set(grab(typeBlock, /^\s{2}(\w+)\(/gm));
    // 21 → 25 en E4 (paso 6): modelsListLight, modelDownload,
    // modelDownloadPause y modelDiscard.
    // 25 → 29 en E5 (paso 8): packsList, packInstall,
    // packImportPick y packRemove.
    // 29 → 30 en E5 (paso 8, cura de la pasada): el selector del
    // sistema operativo sale del paquete por el censo D-1 del
    // endurecimiento; packImportPick se sustituye por
    // packImportPath (el mismo canal de invocación, otro nombre)
    // y packFilePath (la resolución de ruta de webUtils, sin
    // invocación: los invokes quedan en 23).
    // 30 → 31 en la pasada de la guía: guideMark.
    // 31 → 33 en E6 (paso 7): documentsImport y docFilePath,
    // la puerta de los documentos personales.
    // 33 → 37 en E6 (paso 8): documentsList, documentsSetActive,
    // documentsDelete y documentsExport, la Biblioteca.
    // 37 → 39 en el bloque del loop (§2, H-LOOP-5): memoryList
    // y memoryDelete, la lista de la memoria.
    // 39 → 42 en el bloque de cableado (B-1): packGuides,
    // packGuideRead y libraryData, el lector de guías y la
    // frescura de la tarjeta de paquetes.
    // 42 → 41 en el bloque de cableado (clúster de
    // Biblioteca, B-5): sale aboutData, retirado entero
    // (manejador, puente y miembro del tipo) por sin
    // llamante: el Acerca de lee boot.about, que el
    // bootstrap compone con la misma función del núcleo.
    // 41 → 46 en E7 (paso 6): agendaData, agendaEventSave,
    // agendaEventDelete, agendaContactSave y
    // agendaContactDelete, la sección Agenda.
    // 46 → 47 en E8 (paso 4): noticeAct, las acciones del
    // aviso interno (hecho, posponer, reprogramar, descartar).
    // 47 → 48 en E8 (paso 6): onNoticesShow, el «enseña la
    // vista» de la carcasa (clic de notificación y bandeja).
    // 48 → 51 en E8 (paso 8): tasksList, tasksSave y
    // tasksDelete, la tarjeta de tareas programadas.
    // 51 → 56 en E9 (paso 1): voiceEngineState,
    // voiceDictationStart, voiceDictationStop,
    // voiceDictationAudio y onVoiceEvent, la espina de
    // escucha.
    // 56 → 59 en E9 (paso 2): voiceSpeakState, voiceSynth y
    // voiceSpeakRelease, la lectura.
    // 59 → 62 en E9 (paso 5): voiceAssets, voiceAssetInstall
    // y onVoiceAssetProgress, la tarjeta de activos de voz.
    // 62 → 63 en E10 (paso 4): researchPlan, el plan de
    // investigación visible.
    // 63 → 64 en E10 (paso 5): researchReportExport, la
    // exportación del informe por acción explícita.
    // 64 → 66 en E10 (paso 6): researchSessions y
    // researchSessionDelete, la lista de investigaciones
    // guardadas y su borrado con doble toque.
    // 66 → 69 en E11 (paso 4): exportSaveDialog, exportWrite
    // y exportDragStart, los tres gestos de la exportación
    // de la conversación.
    // 69 → 71 en E11 (paso 7): linkPending y onLink, la
    // recogida del enlace retenido y su aviso en caliente.
    // 71 → 72 en E11 (paso 9): conversationSearch, la
    // búsqueda global sobre el índice.
    // 72 → 74 en E11 (O-1·E11): backupExport y
    // vaultRotateRequest, los dos gestos de Seguridad.
    // 74 → 77 en la cadena de curas (acto 6, O-12):
    // actionLogList, actionLogUndo y actionLogClear,
    // la mitad de historial de la tarjeta de permisos.
    // 77 → 80 en la tanda PUERTA .ics/.vcf:
    // agendaImportPreview, agendaImportCommit y
    // agendaExport, la puerta de ficheros de la Agenda.
    // 80 → 83 en la tanda SUPERFICIES DE BÓVEDA:
    // backupRestorePreview, backupRestore y vaultWipe,
    // los tres gestos nuevos de Seguridad.
    // 83 → 84 en la tanda A-U3: guideVisited, el espejo
    // de lectura de guideMark.
    // 84 → 85 en la tanda A-U5: memorySettings, el
    // espejo de lectura de settingsSet.
    // 85 → 86 en la cura 1 de la ronda 8:
    // researchPlanReestimate, la re-estimación del plan
    // editado que el núcleo calcula tras cada edición.
    // 86 → 88 en la tanda del canal D-1(a):
    // backupRecoverPreview y backupRecover, la vista
    // previa y el gesto de la vuelta con el respaldo
    // desde la puerta bloqueada.
    // 88 → 89 en UI A (UI-4): modelDelete, el borrado
    // de un modelo instalado junto a modelDiscard.
    // 89 → 91 en UI B (UI-5): conversationDeletePending
    // y conversationDeleteUndo, el pendiente del
    // borrado y su deshacer.
    // 91 → 92 en la tanda D-8 (registro de red):
    // networkLog, la foto del registro junto a
    // actionLogList.
    // 92 → 93 en #118-B (casa Evaluation): speedBench,
    // el banco de velocidad sobre el modelo residente.
    // 93 → 94 en la ronda de curas de la auditoría de
    // #118-B (E-2): speedBenchStop, la puerta de parada
    // del banco.
    // 94 → 95 en la ronda de superficies (Press):
    // exportPdf, la tercera salida del menú de exportar.
    // 95 → 96 en la misma ronda (Editar respuestas):
    // conversationEditAnswer, el guardado de la edición.
    // 96 → 97 en la tanda 16 (cura F-13): updateSource,
    // la fuente manual de actualizaciones de ac79a34,
    // cuya re-firma quedó pendiente entonces.
    // 97 → 96 en la auditoría de cableado de la UI
    // (2026-12-05): conversationDelete, el borrado
    // inmediato que ningún gesto usaba, sale del puente.
    // 96 → 99 en CPC-3: memoryExport,
    // memoryImportPreview y memoryImport, el puente de
    // la memoria portable.
    // 99 → 100 en la cura PC n.º 4 (CM-1 y marca de
    // reporte): conversationReportAnswer, el gesto de
    // reportar una respuesta junto a conversationEditAnswer.
    // 100 → 112 en A-1 (Mensajes NIDO reales en PC): los
    // once miembros p2p* del panel NIDO y su oyente
    // onP2PEvent.
    // 112 → 113 en la auditoría de accesibilidad:
    // conversationDeleteHold, la pausa del borrado
    // pendiente mientras el aviso está en uso.
    // 112 → 113 en la auditoría 2026-12-15 (PA20): p2pReport,
    // denunciar a un contacto, como el móvil (114 con
    // el miembro de la accesibilidad).
    // 114 → 117 con la API local: localApiState, localApiSet y
    // localApiRotateKey; 117 → 122 en la pieza 7 (herramientas
    // MCP): mcpState, mcpSave, mcpRemove, mcpSetEnabled y
    // mcpReconnect. 122 → 123 en la pasada como usuario
    // (2026-12-16): onConfirmCancelled, el cierre en la
    // ventana de las tarjetas que la carcasa drena.
    // 123 → 124 en la recuperación de S3 (segunda pasada
    // 2026-12-19): p2pRecoverIdentity, el gesto de la
    // tarjeta de pérdida de identidad del panel NIDO.
    expect(exposed.size).toBe(124);
    expect([...typed].sort()).toEqual([...exposed].sort());
  });

  it("A-U4 case 7 · documents-import carries the degradation fact in its ok reply, and no channel is born", () => {
    // La pieza 2 de la forma D: el hecho de la importación
    // degradada por el modelo ausente (searchPending, en el
    // resultado de la importación) cruza en la respuesta ok
    // del canal que ya existe. El contrato lo cobra sobre el
    // cuerpo del manejador: la respuesta nombra el hecho
    // leído del resultado (`created`), no una constante, y
    // el censo no se mueve — ningún canal nace ni muere.
    const start = mainSrc.indexOf('handle("nido:documents-import"');
    expect(start).toBeGreaterThan(-1);
    const next = mainSrc.indexOf('handle("', start + 1);
    const block = mainSrc.slice(start, next > start ? next : undefined);
    expect(block).toContain("searchPending: created.searchPending");
    expect(invoked.has("nido:documents-import")).toBe(true);
    expect(handled.has("nido:documents-import")).toBe(true);
    // El censo se re-firmó en la tanda del canal D-1(a)
    // (73 → 75: backup-recover-preview y backup-recover),
    // en UI A (UI-4) (75 → 76: model-delete), en UI B
    // (UI-5) (76 → 78: conversation-delete-pending y
    // conversation-delete-undo), en la tanda D-8
    // (registro de red) (78 → 79: network-log) y en
    // #118-B (casa Evaluation) (79 → 80: speed-bench).
    // La ronda de curas de su auditoría (E-2) lo deja
    // en 81: speed-bench-stop, la puerta de parada.
    // La ronda de superficies (Press) lo deja en 82:
    // export-pdf, la construcción del PDF de la
    // conversación junto a los gestos de exportación.
    // La misma ronda (Editar respuestas) lo deja en
    // 83: conversation-edit-answer, la edición de una
    // respuesta junto a los gestos de la conversación.
    // La tanda 16 lo deja en 84 (cura F-13):
    // nido:update-source, la fuente manual de
    // actualizaciones de ac79a34, invocada y manejada.
    // La auditoría de cableado de la UI (2026-12-05) lo
    // deja en 83: sale conversation-delete, el borrado
    // inmediato sin deshacer que la interfaz no usaba.
    // CPC-3 lo deja en 86: los tres canales de la
    // memoria portable, invocados y manejados.
    // La cura PC n.º 4 (CM-1 y marca de reporte) lo
    // deja en 87: conversation-report-answer, el
    // reporte de una respuesta, invocado y manejado.
    // A-1 (Mensajes NIDO reales en PC) lo deja en 98:
    // los once canales nido:p2p-* del panel NIDO.
    // La auditoría de accesibilidad lo deja en 99:
    // conversation-delete-hold, invocado y manejado.
    // La auditoría 2026-12-15 (PA20) lo deja en 99:
    // nido:p2p-report, denunciar a un contacto (100 con
    // las dos auditorías).
    // La API local lo deja en 103 (nido:local-api-state,
    // nido:local-api-set y nido:local-api-rotate-key) y la
    // pieza 7 (herramientas MCP) en 108: los cinco canales
    // nido:mcp-* de la tarjeta de Ajustes.
    // La recuperación de S3 lo deja en 109:
    // nido:p2p-recover-identity, invocado y manejado.
    expect(invoked.size).toBe(109);
    expect(handled.size).toBe(109);
  });

  it("services install before the shell boots (R-2)", () => {
    // ARR-P3: la instalación se partió en dos bloques; el
    // que la carcasa espera es la cabeza (el bloque B se
    // instala tras la puerta por startServicesTail, y su
    // orden lo cobra el contrato de la partición).
    const install = indexSrc.indexOf("await installServicesHead()");
    const boot = indexSrc.indexOf("bootShell(");
    expect(install).toBeGreaterThan(-1);
    expect(boot).toBeGreaterThan(install);
  });
});
