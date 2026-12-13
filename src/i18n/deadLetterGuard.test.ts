/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * deadLetterGuard.test.ts — guarda-censo permanente de la
 * apertura de la letra muerta (E13, 2026-11-26).
 *
 * La clase que vigila: la letra retirada en E13 (524 hojas
 * por local y 3 secciones vacías, más las 3 declaraciones
 * del almacén) no vuelve. La retirada se midió superficie
 * a superficie sobre la base (checkpoint de la tanda): lo
 * retirado no lo pinta ni lo indexa ninguna superficie
 * viva de PC. Si una etapa futura necesita alguna de estas
 * claves, la trae con su superficie y sale de esta lista
 * en la misma tanda que la cablea, con su asiento.
 *
 * La lista incluye además, con su sede nombrada en su
 * sitio, las 4 claves de la vía de clave pegada de
 * `backup` retiradas por la decisión D-1(a): su canal
 * nace en su propia tanda (PREP-CANAL-D1A) con letra
 * nueva en `pcSurface`; estas 4 no vuelven.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import en from "./locales/en.json" with { type: "json" };
import es from "./locales/es.json" with { type: "json" };
import pt from "./locales/pt.json" with { type: "json" };

const locales = { es, en, pt } as const;

/**
 * Secciones retiradas enteras (incluidas las 3 vacías).
 * Sede ronda 14 (H-5): `packshare` se retiró por la tanda
 * de curas de la ronda 14; su superficie vive en el móvil
 * y en PC no se portó — si un día se porta, sale de esta
 * lista en la tanda que la cablee, en la forma que la
 * cabecera de esta guarda manda.
 */
const WHOLE_SECTIONS = [
  "answering",
  "approvalCard",
  // E11 (respaldo): las 5 dormidas de la sección,
  // retiradas en su acto 0 por la herencia del circuito.
  "backup",
  "calm",
  "chatHeader",
  "corpusSettingsTab",
  "cpr",
  "dailySummary",
  "downloadErrors",
  "errors",
  "evaluation",
  "exactAlarm",
  "executionTelemetry",
  "installNotice",
  "launch",
  "lockScreen",
  "modelSetupScreen",
  "notifications",
  "p2pIdentityRecovery",
  "packshare",
  "panic",
  "policyAsk",
  "processingIndicator",
  "settingsGroups",
  "settingsSearch",
  "setupWizard",
  "skillsCard",
  "sourceFootnotes",
  "systemMonitor",
  "tabs",
  "time",
  "usageStats",
  "usageStatsScreen",
  // Sede bucle · huérfanas: las 18 secciones cuya letra
  // entera es heredada del porte E3 y ninguna superficie
  // de PC la cableó (440 hojas por local).
  "catalogItemCard",
  "interfaceSettings",
  "keyRecovery",
  "modelLoadErrorCard",
  "multilingual",
  "negotiationCard",
  "negotiations",
  "packImport",
  "personalDocumentsManager",
  "ramBudget",
  "remoteTasks",
  "securityStatus",
  "tasks",
  "themeSelector",
  "vault",
  // Nota de sucesión (A-1, Mensajes NIDO reales en PC): keyStore,
  // nido y p2p salen de esta lista. keyStore es la letra del cierre
  // de las claves P2P (src/privacy/keyManager.ts), p2p la del
  // mensajero (src/p2p/messenger.ts) y nido la del panel
  // (app/src/App/NidoPanel.tsx), recortada a las claves que el
  // panel consume; lo propio del PC vive en pcNido.
] as const;

/** Claves retiradas de secciones que siguen vivas. */
const REMOVED_KEYS = [
  // Sede D-1(a): las 4 de la vía de clave pegada del móvil,
  // retiradas en E13 sin cablearse; la vuelta de PC es por
  // contraseña y la letra del canal nace nueva en pcSurface
  // en su tanda (PREP-CANAL-D1A).
  "backup.errors.noDeviceKey",
  "backup.restoreWithKeyBody",
  "backup.restoreWithKeyButton",
  "backup.restoreWithKeyTitle",
  "chatScreen.copied",
  "chatScreen.copyResponse",
  "chatScreen.deepResearchBanner",
  "chatScreen.drawerItems.about",
  "chatScreen.drawerItems.memory",
  "chatScreen.drawerItems.myDocuments",
  "chatScreen.drawerItems.prompts",
  "chatScreen.drawerItems.settings",
  "chatScreen.drawerItems.telemetry",
  "chatScreen.emergencySend",
  "chatScreen.emptySubtitle",
  "chatScreen.emptyTitle",
  "chatScreen.hideReasoning",
  "chatScreen.indexingKnowledgeBase",
  "chatScreen.initializingCore",
  "chatScreen.interrupted",
  "chatScreen.interruptedMemory",
  "chatScreen.loadingModel",
  "chatScreen.messageReused",
  "chatScreen.modelDownloadComplete",
  "chatScreen.mountingWeights",
  "chatScreen.noRelevantOfflineSources",
  "chatScreen.openFullGuide",
  "chatScreen.privacyHint",
  "chatScreen.rateDown",
  "chatScreen.rateHelpful",
  "chatScreen.rateUnhelpful",
  "chatScreen.rateUp",
  "chatScreen.reasoningElapsed",
  "chatScreen.reasoningUnfinished",
  "chatScreen.reportAnswer",
  "chatScreen.reportAnswerHint",
  "chatScreen.reportAnswerNoMail",
  "chatScreen.research.decomposing",
  "chatScreen.research.researching",
  "chatScreen.research.synthesizing",
  "chatScreen.researchChip",
  "chatScreen.researchOff",
  "chatScreen.researchOn",
  "chatScreen.retry",
  "chatScreen.roleAssistant",
  "chatScreen.scrollToBottom",
  "chatScreen.sendMessage",
  "chatScreen.showReasoning",
  "chatScreen.stageTimedOut",
  "chatScreen.staged.dismiss",
  "chatScreen.staged.hint",
  "chatScreen.staged.hintDraft",
  "chatScreen.staged.runA11y",
  "chatScreen.stopGeneration",
  "chatScreen.stoppedByUser",
  "chatScreen.stopping",
  "chatScreen.suggestions.documents.hint",
  "chatScreen.suggestions.documents.prompt",
  "chatScreen.suggestions.documents.title",
  "chatScreen.suggestions.message.hint",
  "chatScreen.suggestions.message.prompt",
  "chatScreen.suggestions.message.title",
  "chatScreen.suggestions.note.hint",
  "chatScreen.suggestions.note.prompt",
  "chatScreen.suggestions.note.title",
  "chatScreen.suggestions.reminder.hint",
  "chatScreen.suggestions.reminder.prompt",
  "chatScreen.suggestions.reminder.title",
  "chatScreen.toneChanged",
  "chatScreen.toneChip",
  "common.confirm",
  "common.deny",
  "common.dismiss",
  "common.done",
  "common.languageSection",
  "common.no",
  "common.remove",
  "common.retry",
  "common.send",
  "common.yes",
  "drawer.deleteBusy",
  "drawer.deleteSession",
  "drawer.deleteTitle",
  "drawer.noMatches",
  "drawer.searchLabel",
  "drawer.searchPlaceholder",
  "drawer.shortcuts",
  "drawer.showAll",
  "drawer.subtitle",
  // Sede bucle B-3 (cara A del anexo): las dos etiquetas
  // del pie del cajón sin consumo; el pie pinta «RAM»
  // como literal (idéntico en los tres locales, una
  // sigla) y la de disco desde pcSurface.diskUsed.
  "drawerFooterStats.disk",
  "drawerFooterStats.ram",
  "emergency.ask",
  "emergency.call",
  "emergency.callA11y",
  "emergency.close",
  "emergency.describeLabel",
  "emergency.describePlaceholder",
  "emergency.disclaimer",
  "emergency.guides.bleeding",
  "emergency.guides.burns",
  "emergency.guides.choking",
  "emergency.guides.cpr",
  "emergency.guides.earthquake",
  "emergency.guides.hurricane",
  "emergency.openLibrary",
  "emergency.questions.bleeding",
  "emergency.questions.burns",
  "emergency.questions.choking",
  "emergency.questions.cpr",
  "emergency.questions.earthquake",
  "emergency.questions.hurricane",
  "emergency.quickGuides",
  "emergency.title",
  // Sede bucle B-3: las 7 claves muertas del censo de
  // pcSurface (letra escrita por delante de su cableado
  // en la tanda 14, sin consumo por ninguna ruta); su
  // retirada re-firma la paridad 516 → 509.
  "pcSurface.agendaDeclaredBody",
  "pcSurface.agendaDeclaredTitle",
  // A-1 (Mensajes NIDO reales en PC): la sede declarada de NIDO
  // deja paso al panel; su letra se retira.
  "pcSurface.nidoDeclaredBody",
  "pcSurface.nidoDeclaredTitle",
  "pcSurface.learnDeclaredBody",
  "pcSurface.memoryEnabled",
  "pcSurface.modelLoadAction",
  "pcSurface.recommendationBudget",
  "pcSurface.recommendationSize",
  "promptIdeasCarousel.next",
  "promptIdeasCarousel.prev",
  "promptIdeasCarousel.title",
  "promptIdeasCarousel.usePrompt",
  "settings.delegationDesc",
  "settings.delegationTitle",
  "settings.privateHelloOnlyTitle",
  "settings.ratchetV5Title",
  "settings.screenCaptureDesc",
  "settings.screenCaptureOff",
  "settings.screenCaptureOn",
  "settings.screenCaptureTitle",
  "settings.sealedHelloTitle",
  "settingsMore.aboutDesc",
  "settingsMore.aboutSection",
  "settingsMore.agentSection",
  "settingsMore.backupKeyDesc",
  "settingsMore.crashSection",
  "settingsMore.openAbout",
  "settingsMore.openBackupKey",
  "settingsMore.openMemory",
  "settingsMore.openMemoryDesc",
  "settingsMore.openTelemetry",
  "settingsMore.openTelemetryDesc",
  "sourceReader.close",
  "sourceReader.hint",
  "sourceReader.notFound",
  "sourceReader.title",
  "sourceReader.usedPart",
  // Sede bucle · huérfanas (aboutScreen): la pantalla «Acerca de» del móvil; la de PC vive en pcSurface y aboutScreen conserva solo su letra viva.
  "aboutScreen.buildDevelopment",
  "aboutScreen.buildRelease",
  "aboutScreen.copyrightLine",
  "aboutScreen.licensesOpen",
  "aboutScreen.privacyTitle",
  "aboutScreen.repoUrl",
  "aboutScreen.title",
  // Sede bucle · huérfanas (agentPermissions): el título de deshacer que la tarjeta pinta con otra letra.
  "agentPermissions.undoTitle",
  // Sede bucle · huérfanas (backup): el respaldo por fichero del móvil, contra el canal D-1 de PC; quedan solo las 5 dormidas de E11.
  "backup.cancel",
  "backup.cancelledTitle",
  "backup.chooseFile",
  "backup.close",
  "backup.copyKey",
  "backup.createButton",
  "backup.createFailed",
  "backup.createFirst",
  "backup.createNow",
  "backup.dekCopyPrompt",
  "backup.dekFraudWarning",
  "backup.dekSavedIn",
  "backup.dekTitle",
  "backup.dekWarning",
  "backup.errorTitle",
  "backup.errors.authCancelled",
  "backup.errors.dbMissing",
  "backup.errors.invalid",
  "backup.errors.keyFormat",
  "backup.errors.noDbKey",
  "backup.errors.rollback",
  "backup.errors.wrongKey",
  "backup.invalidBody",
  "backup.invalidTitle",
  "backup.keyCopiedNote",
  "backup.keyFailed",
  "backup.keyInvalid",
  "backup.keyNeedsLockTitle",
  "backup.keyNotShown",
  "backup.keyPlaceholder",
  "backup.keyTitle",
  "backup.lastBackup",
  "backup.noBackupsBody",
  "backup.noBackupsTitle",
  "backup.noPermission",
  "backup.ok",
  "backup.pickerFailed",
  "backup.restoreButton",
  "backup.restoreConfirmButton",
  "backup.restoreDoneBody",
  "backup.restoreDoneTitle",
  "backup.restoreFailed",
  "backup.restoreMadeWith",
  "backup.restoreTitle",
  "backup.rotateBody",
  "backup.rotateConfirm",
  "backup.rotateErrors.authCancelled",
  "backup.rotateErrors.authFailed",
  "backup.rotateErrors.noDatabases",
  "backup.rotateErrors.staging",
  "backup.rotateErrors.storeFailed",
  "backup.rotateFailed",
  "backup.rotateKey",
  "backup.rotateTitle",
  "backup.rotatedBody",
  "backup.rotatedTitle",
  "backup.saveFailed",
  "backup.saveToDownloads",
  "backup.savedBody",
  "backup.savedTitle",
  "backup.screenDesc",
  "backup.screenTitle",
  "backup.sectionDesc",
  "backup.shareButton",
  "backup.shareFailed",
  "backup.sharingUnavailable",
  "backup.showKey",
  "backup.understood",
  "backup.unlockReason",
  "backup.warning",
  // Sede bucle · huérfanas (guideLibrary): el vacío de la biblioteca que se pinta con otra letra.
  "guideLibrary.noGuides",
  // Sede bucle · huérfanas (library): las ideas de prompt que viven en su propio espacio.
  "library.promptIdeas",
  // Sede bucle · huérfanas (licenses): la pantalla de licencias del móvil; queda solo placesBody, la atribución ODbL viva.
  // F-26: licenses.licenseLink y licenses.notes.lfm reviven en la ficha de modelos (registro src/legal) y salen de esta lista; ccBySa y ccByNido siguen retiradas (sin gemelo en el catálogo de modelos de PC).
  "licenses.appBody",
  "licenses.appTitle",
  "licenses.embeddingNote",
  "licenses.intro",
  "licenses.knowledgeBody",
  "licenses.knowledgeTitle",
  "licenses.modelsBody",
  "licenses.modelsTitle",
  "licenses.noText",
  "licenses.notes.ccByNido",
  "licenses.notes.ccBySa",
  "licenses.thirdPartyBody_one",
  "licenses.thirdPartyBody_other",
  "licenses.thirdPartyPartial",
  "licenses.thirdPartyTitle",
  "licenses.title",
  // Sede bucle · huérfanas (memoryManager): dos acciones que el gestor pinta con otra letra.
  "memoryManager.deleteMessage",
  "memoryManager.markDone",
  // Sede bucle · huérfanas (memorySettings): la familia clearAll entera: la acción de borrar todo el historial que la app no ofrece por ninguna vía.
  "memorySettings.clearAllButton",
  "memorySettings.clearAllChatHistory",
  "memorySettings.clearAllConfirmMessage",
  "memorySettings.clearAllConfirmTitle",
  // Sede bucle · huérfanas (personalitySettings): los títulos cuyas funciones viven y se pintan con pcSurface.
  "personalitySettings.adaptiveRoutingNote",
  "personalitySettings.adaptiveRoutingTitle",
  "personalitySettings.deepResearchNote",
  "personalitySettings.deepResearchTitle",
  // Sede bucle · huérfanas (voiceInputAlert): el espacio entero en la práctica; su nombre sigue vivo como ancla de búsqueda en la vista, y entra por rutas.
  "voiceInputAlert.cancel",
  "voiceInputAlert.onDeviceMessage",
  "voiceInputAlert.onDeviceTitle",
  "voiceInputAlert.systemMessage",
  "voiceInputAlert.title",
] as const;

function get(obj: unknown, path: string): unknown {
  return path.split(".").reduce((acc: any, k) => (acc == null ? acc : acc[k]), obj);
}

describe("guarda-censo de la letra muerta (E13)", () => {
  it("ninguna sección retirada entera existe en los locales", () => {
    for (const [name, locale] of Object.entries(locales)) {
      for (const sec of WHOLE_SECTIONS) {
        expect(get(locale, sec), `${name}.${sec}`).toBeUndefined();
      }
    }
  });

  it("ninguna clave retirada de las secciones vivas vuelve", () => {
    for (const [name, locale] of Object.entries(locales)) {
      for (const key of REMOVED_KEYS) {
        expect(get(locale, key), `${name}.${key}`).toBeUndefined();
      }
    }
  });

  it("las 3 declaraciones retiradas no vuelven al almacén", () => {
    const src = readFileSync(fileURLToPath(new URL("../models/settings.ts", import.meta.url)), "utf8");
    for (const name of [
      "hapticsEnabled", "themeId", "p2pBatteryHintDismissed",
      "getHapticsEnabled", "setHapticsEnabled",
      "getThemeId", "setThemeId", "ThemeId",
      "getP2PBatteryHintDismissed", "setP2PBatteryHintDismissed",
    ]) {
      expect(src, name).not.toContain(name);
    }
  });
});
