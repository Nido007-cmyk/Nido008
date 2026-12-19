import {ipcRenderer, contextBridge, webUtils} from "electron";

// Puente mínimo y nombrado (cierres D-2 y D-3 de la auditoría de
// ataque 3). El scaffold exponía el objeto ipcRenderer entero, y
// sus métodos on/off DEVOLVÍAN el propio ipcRenderer: cualquier
// lista de canales quedaba anulada si el puente proxificaba ese
// objeto devuelto. Aquí no se expone ipcRenderer en ninguna forma:
// la superficie del renderizador son funciones con nombre, una
// por gesto, que invocan los canales nombrados de la carcasa y de
// los servicios (tanda 14: la bóveda con su registro §8.9, el
// turno, los modelos, los ajustes y el Acerca de). Los oyentes
// devuelven solo su función de baja, que no devuelve nada. La vía
// de modelos del scaffold (su RPC por birpc) se retiró entera con
// el censo de herencia: esta ventana no carga modelos; el único
// cargador de la app es el núcleo de la casa en el proceso
// principal.
contextBridge.exposeInMainWorld("nido", {
    checkForUpdates: () => ipcRenderer.invoke("nido:check-for-updates"),
    updateSourceConfigured: () => ipcRenderer.invoke("nido:update-source"),
    bootstrap: () => ipcRenderer.invoke("nido:bootstrap"),
    vaultCreate: (password: string) => ipcRenderer.invoke("nido:vault-create", {password}),
    vaultUnlock: (password: string) => ipcRenderer.invoke("nido:vault-unlock", {password}),
    vaultLock: () => ipcRenderer.invoke("nido:vault-lock"),
    prefsSet: (patch: unknown) => ipcRenderer.invoke("nido:prefs-set", {patch}),
    turnSend: (args: unknown) => ipcRenderer.invoke("nido:turn-send", args),
    speedBench: () => ipcRenderer.invoke("nido:speed-bench"),
    speedBenchStop: () => ipcRenderer.invoke("nido:speed-bench-stop"),
    researchPlan: (args: unknown) => ipcRenderer.invoke("nido:research-plan", args),
    researchPlanReestimate: (args: unknown) =>
      ipcRenderer.invoke("nido:research-plan-reestimate", args),
    researchReportExport: (args: unknown) =>
      ipcRenderer.invoke("nido:research-report-export", args),
    exportSaveDialog: (args: unknown) => ipcRenderer.invoke("nido:export-save-dialog", args),
    exportWrite: (args: unknown) => ipcRenderer.invoke("nido:export-write", args),
    exportDragStart: (args: unknown) => ipcRenderer.invoke("nido:export-drag-start", args),
    exportPdf: (args: unknown) => ipcRenderer.invoke("nido:export-pdf", args),
    researchSessions: () => ipcRenderer.invoke("nido:research-sessions"),
    researchSessionDelete: (args: unknown) =>
      ipcRenderer.invoke("nido:research-session-delete", args),
    turnStop: () => ipcRenderer.invoke("nido:turn-stop"),
    conversationDeletePending: (id: string) => ipcRenderer.invoke("nido:conversation-delete-pending", {id}),
    conversationDeleteUndo: (id: string) => ipcRenderer.invoke("nido:conversation-delete-undo", {id}),
    conversationDeleteHold: (id: string, hold: boolean) => ipcRenderer.invoke("nido:conversation-delete-hold", {id, hold}),
    conversationEditAnswer: (args: {conversationId: string, turnIndex: number, text: string}) => ipcRenderer.invoke("nido:conversation-edit-answer", args),
    conversationReportAnswer: (args: {conversationId: string, turnIndex: number}) => ipcRenderer.invoke("nido:conversation-report-answer", args),
    modelsList: () => ipcRenderer.invoke("nido:models-list"),
    modelsListLight: () => ipcRenderer.invoke("nido:models-list", {light: true}),
    modelLoad: (id: string) => ipcRenderer.invoke("nido:model-load", {id}),
    modelLoadRetryLess: (id: string) => ipcRenderer.invoke("nido:model-load-retry-less", {id}),
    modelDownload: (id: string) => ipcRenderer.invoke("nido:model-download", {id}),
    modelDownloadPause: (id: string) => ipcRenderer.invoke("nido:model-download-pause", {id}),
    modelDiscard: (id: string) => ipcRenderer.invoke("nido:model-discard", {id}),
    modelDelete: (id: string) => ipcRenderer.invoke("nido:model-delete", {id}),
    settingsSet: (args: unknown) => ipcRenderer.invoke("nido:settings-set", args),
    memorySettings: () => ipcRenderer.invoke("nido:memory-settings"),
    guideMark: (key: string) => ipcRenderer.invoke("nido:guide-mark", {key}),
    guideVisited: () => ipcRenderer.invoke("nido:guide-visited"),
    packsList: () => ipcRenderer.invoke("nido:packs-list"),
    packInstall: (id: string) => ipcRenderer.invoke("nido:pack-install", {id}),
    packImportPath: (path: string) => ipcRenderer.invoke("nido:pack-import-path", {path}),
    packFilePath: (file: File) => webUtils.getPathForFile(file),
    docFilePath: (file: File) => webUtils.getPathForFile(file),
    documentsImport: (paths: string[], name?: string) =>
        ipcRenderer.invoke("nido:documents-import", {paths, name}),
    documentsList: () => ipcRenderer.invoke("nido:documents-list"),
    documentsSetActive: (id: string, active: boolean) =>
        ipcRenderer.invoke("nido:documents-set-active", {id, active}),
    documentsDelete: (id: string) => ipcRenderer.invoke("nido:documents-delete", {id}),
    documentsExport: (id: string) => ipcRenderer.invoke("nido:documents-export", {id}),
    packRemove: (filename: string) => ipcRenderer.invoke("nido:pack-remove", {filename}),
    packGuides: () => ipcRenderer.invoke("nido:pack-guides"),
    packGuideRead: (packId: string, guideId: number) =>
        ipcRenderer.invoke("nido:pack-guide-read", {packId, guideId}),
    libraryData: () => ipcRenderer.invoke("nido:library-data"),
    memoryList: () => ipcRenderer.invoke("nido:memory-list"),
    memoryDelete: (kind: string, id: string) => ipcRenderer.invoke("nido:memory-delete", {kind, id}),
    agendaData: () => ipcRenderer.invoke("nido:agenda-data"),
    agendaEventSave: (args: unknown) => ipcRenderer.invoke("nido:agenda-event-save", args),
    agendaEventDelete: (id: string) => ipcRenderer.invoke("nido:agenda-event-delete", {id}),
    agendaContactSave: (args: unknown) => ipcRenderer.invoke("nido:agenda-contact-save", args),
    agendaContactDelete: (id: string) => ipcRenderer.invoke("nido:agenda-contact-delete", {id}),
    agendaImportPreview: (kind: string, path: string) =>
        ipcRenderer.invoke("nido:agenda-import-preview", {kind, path}),
    agendaImportCommit: (kind: string, token: string) =>
        ipcRenderer.invoke("nido:agenda-import-commit", {kind, token}),
    agendaExport: (kind: string) => ipcRenderer.invoke("nido:agenda-export", {kind}),
    noticeAct: (args: unknown) => ipcRenderer.invoke("nido:notice-act", args),
    // Mensajes NIDO (el mensajero del móvil, por la Wi-Fi local).
    // Herramientas MCP (mcp.ts, canales nido:mcp-*).
    mcpState: () => ipcRenderer.invoke("nido:mcp-state"),
    mcpSave: (server: unknown) => ipcRenderer.invoke("nido:mcp-save", server),
    mcpRemove: (id: string) => ipcRenderer.invoke("nido:mcp-remove", {id}),
    mcpSetEnabled: (id: string, enabled: boolean) => ipcRenderer.invoke("nido:mcp-set-enabled", {id, enabled}),
    mcpReconnect: (id: string) => ipcRenderer.invoke("nido:mcp-reconnect", {id}),
    p2pState: () => ipcRenderer.invoke("nido:p2p-state"),
    p2pAcceptTerms: () => ipcRenderer.invoke("nido:p2p-accept-terms"),
    p2pLinkStart: () => ipcRenderer.invoke("nido:p2p-link-start"),
    p2pLinkStop: () => ipcRenderer.invoke("nido:p2p-link-stop"),
    p2pPair: (args: unknown) => ipcRenderer.invoke("nido:p2p-pair", args),
    p2pVerify: (pkHex: string, verified: boolean) =>
        ipcRenderer.invoke("nido:p2p-verify", {pkHex, verified}),
    p2pConversation: (pkHex: string) => ipcRenderer.invoke("nido:p2p-conversation", {pkHex}),
    p2pSend: (pkHex: string, text: string) => ipcRenderer.invoke("nido:p2p-send", {pkHex, text}),
    p2pConnect: (alias: string) => ipcRenderer.invoke("nido:p2p-connect", {alias}),
    p2pBlock: (pkHex: string, blocked: boolean) =>
        ipcRenderer.invoke("nido:p2p-block", {pkHex, blocked}),
    p2pDelete: (pkHex: string) => ipcRenderer.invoke("nido:p2p-delete", {pkHex}),
    p2pReport: (pkHex: string) => ipcRenderer.invoke("nido:p2p-report", {pkHex}),
    p2pRecoverIdentity: (confirmed: boolean) =>
        ipcRenderer.invoke("nido:p2p-recover-identity", {confirmed}),
    onP2PEvent: (cb: (payload: unknown) => void) => {
        const listener = (_event: unknown, payload: unknown) => cb(payload);
        ipcRenderer.on("nido:p2p-event", listener as never);
        return () => {
            ipcRenderer.removeListener("nido:p2p-event", listener as never);
        };
    },
    tasksList: () => ipcRenderer.invoke("nido:tasks-list"),
    tasksSave: (args: unknown) => ipcRenderer.invoke("nido:tasks-save", args),
    tasksDelete: (args: unknown) => ipcRenderer.invoke("nido:tasks-delete", args),
    actionLogList: () => ipcRenderer.invoke("nido:action-log-list"),
    networkLog: () => ipcRenderer.invoke("nido:network-log"),
    // API local (app/electron/localApi.ts, canales nido:local-api-*).
    localApiState: () => ipcRenderer.invoke("nido:local-api-state"),
    localApiSet: (args: {enabled?: boolean; port?: number}) => ipcRenderer.invoke("nido:local-api-set", args),
    localApiRotateKey: () => ipcRenderer.invoke("nido:local-api-rotate-key"),
    actionLogUndo: (id: number) => ipcRenderer.invoke("nido:action-log-undo", {id}),
    actionLogClear: () => ipcRenderer.invoke("nido:action-log-clear"),
    copyText: (text: string) => ipcRenderer.invoke("nido:copy", {text}),
    openExternal: (url: string) => ipcRenderer.invoke("nido:open-external", {url}),
    confirmResponse: (id: string, approved: boolean) => {
        ipcRenderer.send("nido:confirm-response", {id, approved});
    },
    onTurnToken: (cb: (payload: unknown) => void) => {
        const listener = (_event: unknown, payload: unknown) => cb(payload);
        ipcRenderer.on("nido:turn-token", listener as never);
        return () => {
            ipcRenderer.removeListener("nido:turn-token", listener as never);
        };
    },
    onTurnPhase: (cb: (payload: unknown) => void) => {
        const listener = (_event: unknown, payload: unknown) => cb(payload);
        ipcRenderer.on("nido:turn-phase", listener as never);
        return () => {
            ipcRenderer.removeListener("nido:turn-phase", listener as never);
        };
    },
    onConfirmRequest: (cb: (payload: unknown) => void) => {
        const listener = (_event: unknown, payload: unknown) => cb(payload);
        ipcRenderer.on("nido:confirm-request", listener as never);
        return () => {
            ipcRenderer.removeListener("nido:confirm-request", listener as never);
        };
    },
    onConfirmCancelled: (cb: (payload: unknown) => void) => {
        const listener = (_event: unknown, payload: unknown) => cb(payload);
        ipcRenderer.on("nido:confirm-cancelled", listener as never);
        return () => {
            ipcRenderer.removeListener("nido:confirm-cancelled", listener as never);
        };
    },
    onVaultLocked: (cb: () => void) => {
        const listener = () => cb();
        ipcRenderer.on("nido:vault-locked", listener as never);
        return () => {
            ipcRenderer.removeListener("nido:vault-locked", listener as never);
        };
    },
    linkPending: (args: unknown) => ipcRenderer.invoke("nido:link-pending", args),
    conversationSearch: (args: unknown) =>
      ipcRenderer.invoke("nido:conversation-search", args),
    backupExport: (args: unknown) => ipcRenderer.invoke("nido:backup-export", args),
    // CPC-3: la memoria portable (exportar, la vista previa
    // de importar y el gesto de importar), al lado del
    // respaldo entero.
    memoryExport: (args: unknown) => ipcRenderer.invoke("nido:memory-export", args),
    memoryImportPreview: (args: unknown) =>
      ipcRenderer.invoke("nido:memory-import-preview", args),
    memoryImport: (args: unknown) => ipcRenderer.invoke("nido:memory-import", args),
    vaultRotateRequest: (args: unknown) =>
      ipcRenderer.invoke("nido:vault-rotate-request", args),
    // Superficies de bóveda (S-1 + PAQ-2): la vuelta del
    // respaldo (vista previa y gesto) y el borrado total,
    // los tres gestos nuevos de la pestaña Seguridad.
    backupRestorePreview: (args: unknown) =>
      ipcRenderer.invoke("nido:backup-restore-preview", args),
    backupRestore: (args: unknown) => ipcRenderer.invoke("nido:backup-restore", args),
    // Canal D-1(a): la vuelta con el respaldo desde la
    // puerta bloqueada (vista previa y gesto), sin sesión.
    backupRecoverPreview: (args: unknown) =>
      ipcRenderer.invoke("nido:backup-recover-preview", args),
    backupRecover: (args: unknown) => ipcRenderer.invoke("nido:backup-recover", args),
    vaultWipe: (args: unknown) => ipcRenderer.invoke("nido:vault-wipe", args),
    onLink: (cb: (payload: {seq?: number}) => void) => {
        const listener = (_event: unknown, payload: {seq?: number}) => cb(payload ?? {});
        ipcRenderer.on("nido:link", listener as never);
        return () => {
            ipcRenderer.removeListener("nido:link", listener as never);
        };
    },
    onNoticesShow: (cb: (payload: {target?: string}) => void) => {
        const listener = (_event: unknown, payload: {target?: string}) => cb(payload ?? {});
        ipcRenderer.on("nido:notices-show", listener as never);
        return () => {
            ipcRenderer.removeListener("nido:notices-show", listener as never);
        };
    },
    // La voz (E9 paso 1): el dictado. El audio sale en muestras
    // Float32 a 16 kHz por el canal de envío, sin respuesta (la
    // misma forma que confirm-response); los eventos de la
    // sesión vuelven por onVoiceEvent.
    voiceEngineState: () => ipcRenderer.invoke("nido:voice-engine-state"),
    voiceDictationStart: () => ipcRenderer.invoke("nido:voice-dictation-start"),
    voiceDictationStop: () => ipcRenderer.invoke("nido:voice-dictation-stop"),
    voiceSpeakState: () => ipcRenderer.invoke("nido:voice-speak-state"),
    voiceSynth: (text: string, lang: string, auto?: boolean) =>
        ipcRenderer.invoke("nido:voice-synth", {text, lang, auto}),
    voiceSpeakRelease: () => ipcRenderer.invoke("nido:voice-speak-release"),
    voiceAssets: () => ipcRenderer.invoke("nido:voice-assets"),
    voiceAssetInstall: (id: string) => ipcRenderer.invoke("nido:voice-asset-install", {id}),
    onVoiceAssetProgress: (cb: (p: {id: string; done: number; total: number}) => void) => {
        const listener = (_e: unknown, p: {id: string; done: number; total: number}) => cb(p);
        ipcRenderer.on("nido:voice-asset-progress", listener as never);
        return () => {
            ipcRenderer.removeListener("nido:voice-asset-progress", listener as never);
        };
    },
    voiceDictationAudio: (samples: ArrayBuffer) =>
        ipcRenderer.send("nido:voice-dictation-audio", samples),
    onVoiceEvent: (cb: (payload: unknown) => void) => {
        const listener = (_event: unknown, payload: unknown) => cb(payload);
        ipcRenderer.on("nido:voice-event", listener as never);
        return () => {
            ipcRenderer.removeListener("nido:voice-event", listener as never);
        };
    }
});
