/**
 * Los canales de arranque, bóveda y preferencias.
 * Salieron de installServices() en services.ts sin cambios.
 */
import { mkdir } from "node:fs/promises";
import { freemem, totalmem } from "node:os";
import { noticeAgendaCustody } from "./noticeRuntime.ts";
import { ensureLocaleLoaded } from "./localeBundles.ts";
import { autostartEnabledNow, osNotificationsSupported } from "./noticeShell.ts";
import { osNotificationSinkRegistered } from "../../src/notify/notifications.js";
import { llamaEngine } from "../../src/inference/LlamaEngine.js";
import { speculativeOffered, speculativePairNames } from "../../src/inference/speculative.js";
import { DESKTOP_CATALOG } from "../../src/core/catalog.js";
import { initializeVault, PasswordCustodyProvider, VaultBlobError } from "../../src/security/keyVault.js";
import { VaultSession } from "../../src/security/vaultSession.js";
import { DEFAULT_MAX_TOKENS, getCustomSystemPrompt, getDeepResearchMode, getGuideVisited, getHidePromptIdeas, getMaxTokens, getPersonalityId, getMemorySettings, getRoutingPreset, getModelRoleAssignments, getAdaptiveRoutingEnabled, getSpeculativeEnabled, getNoticesResident, getNoticesShowText, getFontScale, getReadAloudEnabled, getSendOnEnter, getVoiceInputEnabled, getVoiceSystemReserveEnabled, takeSettingsRecoveryNotice, setLanguageId } from "../../src/models/settings.js";
import { getDisabledTools, getToolPermissionsState, getToolPermissionsUnreadableKind } from "../../src/agent/tools/toolPermissions.js";
import { IDLE_TIMEOUT_MS, type Prefs, aboutData, conversations, conversationsDataNotice, dirs, diskStats, emergencyPhoto, handle, lastContextFraction, lastGenRate, libraryData, lockedEmergencyPhoto, modelList, onLocked, onUnlocked, pendingDeletes, prefs, recommendation, restoreUndoneAtBoot, rotationOutcome, savePrefs, servicesTailSettled, session, settlePendingRotation, stringsFor, takeMemoryMigrationNotice, takeSurgeryOutcome, vaultExists } from "./services.ts";

/** Registra estos canales; installServices() la llama en su sitio de siempre. */
/** PS11: el desbloqueo en vuelo (vuelo único). */
let unlockInFlight = false;

export function registerVaultIpc(): void {
  handle("nido:bootstrap", async () => {
    // ARR-P2: los getters independientes de la foto se
    // lanzan todos a la vez y se esperan juntos (antes el
    // literal los esperaba en serie, uno tras otro, aunque
    // ninguno consume el valor de otro). Cada guarda
    // `.catch` conserva su valor por defecto de hoy, campo
    // a campo, y los dos getters que CONSUMEN un marcador
    // al servirse (takeSurgeryOutcome y
    // takeSettingsRecoveryNotice) se llaman exactamente
    // una vez por foto, como en la forma en serie.
    //
    // La foto sin sesión es mínima: `about` y `library`
    // van null SIN llamar a aboutData() ni a libraryData()
    // (la puerta no enseña ni el Acerca de ni la
    // Biblioteca: verificado contra el renderizador, que
    // solo los pinta tras el desbloqueo, y la Palette
    // tolera la library ausente). Su censo se paga en la
    // foto del refresco tras desbloquear, que ya existe y
    // sí los enseña; la Biblioteca tiene además su vía
    // perezosa (`nido:library-data`).
    const [
      about,
      library,
      emergency,
      emergencyLocked,
      memorySettings,
      noticesShowText,
      noticesResidentRaw,
      voiceInputEnabled,
      readAloudEnabled,
      voiceSystemReserveEnabled,
      deepResearchMode,
      routingPreset,
      modelRoleAssignments,
      adaptiveRoutingEnabled,
      speculativeEnabled,
      sendOnEnter,
      fontScaleStep,
      surgeryOutcome,
      personality,
      guideVisited,
      customSystemPrompt,
      settingsRecoveredAt,
      memoryMigrated,
      maxTokens,
      hidePromptIdeas,
      disk,
    ] = await Promise.all([
      session ? aboutData() : null,
      session ? libraryData() : null,
      // AJ-1: la foto de la sección Emergencia (la región
      // vigente, sus países y sus tarjetas); sin sesión, null:
      // la elección vive en los ajustes cifrados.
      session ? emergencyPhoto(prefs.lang).catch(() => null) : null,
      // H-3: la foto de la superficie de emergencias con la
      // bóveda bloqueada (la tabla fija y el número de la
      // región gobernada, contenido público entero); con
      // sesión va null y manda la foto de la sección.
      session ? null : lockedEmergencyPhoto(prefs.lang).catch(() => null),
      session ? getMemorySettings().catch(() => null) : null,
      session ? getNoticesShowText().catch(() => true) : true,
      // E8 (paso 6): el residente (null = aún no decidido), el
      // arranque leído de su fuente real del SO y la custodia
      // de las horas de la agenda.
      getNoticesResident().catch(() => undefined),
      // E9 (paso 5): los tres gobiernos de la sección Voz.
      session ? getVoiceInputEnabled().catch(() => true) : true,
      session ? getReadAloudEnabled().catch(() => false) : false,
      session ? getVoiceSystemReserveEnabled().catch(() => true) : true,
      // E10 (paso 1): el modo de investigación profunda, leído de
      // su ajuste (apagado por defecto, como en el móvil): la
      // superficie lo enseña en su chip y lo honra en cada turno.
      session ? getDeepResearchMode().catch(() => false) : false,
      // #118-B: las tres perillas del grupo Motor de la casa
      // Evaluation viajan en la foto: sin superficie hasta
      // hoy, su única casa es esa vista y la pinta desde
      // aquí, como las demás.
      session ? getRoutingPreset().catch(() => "balanced" as const) : "balanced",
      session ? getModelRoleAssignments().catch(() => ({})) : {},
      session ? getAdaptiveRoutingEnabled().catch(() => false) : false,
      session ? getSpeculativeEnabled().catch(() => false) : false,
      // E11 (paso 1): la posición del ajuste de envío, leída
      // de su ajuste (Intro envía por defecto): el composer
      // y la hoja de atajos la honran en la posición vigente.
      session ? getSendOnEnter().catch(() => true) : true,
      // E11 (paso 6): el escalón de tamaño del texto, leído
      // del almacén: la superficie aplica su factor a
      // --font-scale y el selector lo enseña en su sitio.
      // PF2 (auditoría 2026-12-15): sin sesión, el espejo público
      // del escalón; así la puerta y la vuelta del autobloqueo
      // respetan el tamaño que la persona eligió.
      session
        ? getFontScale().catch(() => prefs.fontScaleStep ?? ("standard" as const))
        : (prefs.fontScaleStep ?? "standard"),
      // Cargo 4 · P-B1/P-B2: el desenlace de la cirugía de
      // bóveda que falló tras el desmontaje, servido una
      // vez y consumido al servirlo, solo con sesión.
      session ? takeSurgeryOutcome().catch(() => null) : null,
      session ? getPersonalityId().catch(() => null) : null,
      session ? getGuideVisited().catch(() => []) : [],
      session ? getCustomSystemPrompt().catch(() => "") : "",
      // AJ-breve (AJ-2/AJ-3/AJ-4): el aviso de ajustes
      // restablecidos, el tope de tokens y la bandera del
      // carrusel, leídos de sus ajustes bajo la misma guarda
      // de sesión. La foto CONSUME el marcador de la
      // recuperación (takeSettingsRecoveryNotice lo borra al
      // servirlo): la foto es el «al montar» de PC, así que
      // el aviso se sirve una sola vez, como en el móvil.
      session ? takeSettingsRecoveryNotice().catch(() => null) : null,
      // MIG-02: el aviso de la migración de la base de
      // memoria, consumido al servirlo como el de ajustes:
      // la foto lo sirve una sola vez y la pantalla
      // principal lo enseña con su letra. Es síncrono y un
      // fallo suyo jamás tumba la foto.
      session
        ? (() => {
            try {
              return takeMemoryMigrationNotice();
            } catch {
              return null;
            }
          })()
        : null,
      session ? getMaxTokens().catch(() => DEFAULT_MAX_TOKENS) : DEFAULT_MAX_TOKENS,
      session ? getHidePromptIdeas().catch(() => false) : false,
      diskStats(),
    ]);
    return {
    ok: true,
    vault: { exists: vaultExists(), unlocked: session != null },
    prefs,
    strings: stringsFor(prefs.lang),
    models: modelList(),
    recommendation: recommendation(),
    conversations: session
      ? // C-3: «Recientes» ordena por actividad, no por creación.
        // UI-5: las marcadas para borrar no se sirven:
        // el pendiente esconde desde el principal.
        [...conversations]
          .filter((c) => !pendingDeletes.has(c.id))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .map((c) => ({
            id: c.id,
            title: c.title,
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
            turns: c.turns,
            summary: c.summary,
            // Editar respuestas: la frontera del resumen
            // baja a la superficie, que solo ofrece la
            // edición en los turnos que aún viven como
            // texto (>= summarizedTurns).
            summarizedTurns: c.summarizedTurns,
          }))
      : [],
    about,
    library,
    // EV-P3: la marca de los datos que no se pudieron leer
    // al desbloquear (null sin sesión: con la bóveda cerrada
    // las listas vacías son la verdad y no hay aviso).
    dataNotice: session ? conversationsDataNotice : null,
    emergency,
    emergencyLocked,
    memorySettings,
    // Cargo 4 · P-A1: el canal del sistema, el dato que
    // gobierna el despacho real (el sumidero que la
    // carcasa registra al instalarse y el soporte de la
    // plataforma), no el permiso de la Web API del
    // renderizador. Se sirve siempre, como su fuente.
    noticesOsChannel: osNotificationSinkRegistered() && osNotificationsSupported(),
    noticesShowText,
    noticesResident: noticesResidentRaw ?? null,
    noticesAutostart: autostartEnabledNow(),
    noticesCustody: noticeAgendaCustody(),
    voiceInputEnabled,
    readAloudEnabled,
    voiceSystemReserveEnabled,
    deepResearchMode,
    routingPreset,
    modelRoleAssignments,
    adaptiveRoutingEnabled,
    // Decodificación especulativa (src/inference/speculative.ts):
    // se ofrece solo con 8 GiB o más de RAM total y alguna pareja
    // medida en el catálogo; el ajuste, el
    // borrador de la carga residente y la aceptación de la última
    // respuesta, para el grupo Motor de la casa Evaluation.
    speculativeOffered: speculativeOffered(totalmem(), DESKTOP_CATALOG),
    speculativeEnabled,
    speculativeDraftId: session ? llamaEngine.getSpeculativeState().draftId : null,
    speculativeStats: session ? llamaEngine.lastSpeculativeStats : null,
    speculativePairs: speculativePairNames(DESKTOP_CATALOG),
    sendOnEnter,
    fontScaleStep,
    // E11 (O-1·E11): el desenlace de la rotación del
    // último desbloqueo, para que Seguridad lo enseñe.
    rotationOutcome,
    surgeryOutcome,
    // Canal D-1(a), paso 0: el arranque deshizo el diario
    // de una restauración cortada. Se sirve también sin
    // sesión: la puerta lo enseña antes de desbloquear.
    restoreUndoneAtBoot,
    personality,
    guideVisited,
    // Espejo de H-10: la foto sirve el conjunto en memoria (el
    // que la compuerta obedece de verdad) y su estado: con la
    // lista ilegible la foto dice «unreadable» y la tarjeta de
    // permisos enseña su salida, no una lista vacía que se
    // leería como «todo encendido».
    disabledTools: session ? getDisabledTools() : [],
    disabledToolsState: session ? getToolPermissionsState() : "pending",
    // Espejo de H-3 del móvil: el tipo del bloqueo cuando la
    // lista es ilegible («damaged» / «transient»), para que la
    // tarjeta de permisos enseñe el texto que toca: con daño,
    // bloquear y desbloquear no lo arregla y el texto lo dice.
    disabledToolsUnreadableKind: session ? getToolPermissionsUnreadableKind() : null,
    customSystemPrompt,
    settingsRecoveredAt,
    memoryMigrated,
    maxTokens,
    hidePromptIdeas,
    stats: {
      ramUsedBytes: totalmem() - freemem(),
      ramTotalBytes: totalmem(),
      ...disk,
      lastGenRate,
      // E11 (paso 5): las dos fuentes que el panel suma a
      // las del pie: la fracción de contexto del último
      // turno medido y la memoria de la propia app, leída
      // en este principal al componer el bootstrap.
      contextUsedFraction: lastContextFraction,
      appMemoryBytes: process.memoryUsage().rss,
    },
    };
  });

  handle("nido:vault-create", async (_e, args: { password: string }) => {
    if (vaultExists()) return { ok: false, reason: "already-exists" };
    if (typeof args?.password !== "string" || [...args.password].length < 8) {
      return { ok: false, reason: "password-too-short" };
    }
    // Cargo 4 · P-B2 (hueco medido en la ejecución): una
    // cirugía de bóveda se lleva los directorios del censo
    // (vault/ entre ellos) y, sin reinicio de por medio,
    // crear caía con ENOENT al escribir el blob en un
    // directorio borrado. La puerta de creación restablece
    // los directorios que el arranque crea siempre, los
    // mismos cuatro de installServices.
    await mkdir(dirs().vault, { recursive: true });
    await mkdir(dirs().store, { recursive: true });
    await mkdir(dirs().knowledge, { recursive: true });
    await mkdir(dirs().models, { recursive: true });
    // ARR-P3: el cerrojo del bloque B, como en el desbloqueo:
    // la creación asienta la sesión sobre los servicios
    // enteros o no asienta nada.
    if (!(await servicesTailSettled())) return { ok: false, reason: "services-incomplete" };
    const provider = new PasswordCustodyProvider(args.password);
    await initializeVault(dirs().vault, provider);
    const sess = await VaultSession.unlock(dirs().vault, [provider], {
      idleTimeoutMs: IDLE_TIMEOUT_MS,
    });
    await onUnlocked(sess);
    return { ok: true };
  });

  handle("nido:vault-unlock", async (_e, args: { password: string }) => {
    if (!vaultExists()) return { ok: false, reason: "no-vault" };
    // Auditoría 2026-12-15 (PS11): un solo desbloqueo a la vez: dos
    // derivaciones de la clave en paralelo duplicaban el trabajo y
    // podían asentar dos sesiones.
    if (unlockInFlight) return { ok: false, reason: "busy" };
    unlockInFlight = true;
    try {
      // ARR-P3: el desbloqueo espera a que el bloque B de la
      // instalación termine: con la cola a medias, el asiento
      // de la rotación y la subida de la sesión correrían
      // contra servicios que aún no existen. Si la cola
      // rechazó, la puerta lo dice con su razón y no abre.
      if (!(await servicesTailSettled())) return { ok: false, reason: "services-incomplete" };
      const provider = new PasswordCustodyProvider(args.password);
      const sess = await VaultSession.unlock(dirs().vault, [provider], {
        idleTimeoutMs: IDLE_TIMEOUT_MS,
      });
      // E11 (O-1·E11): la recuperación y la rotación
      // pedida se asientan aquí, antes de que onUnlocked
      // abra ninguna base con la sesión.
      await settlePendingRotation(sess, provider);
      await onUnlocked(sess);
      return { ok: true };
    } catch (err) {
      // Las causas no se funden (auditoría del arranque): un
      // blob dañado no es una contraseña equivocada, y decirlo
      // mal condena a la persona a reintentar para siempre.
      if (err instanceof VaultBlobError) return { ok: false, reason: "vault-corrupt" };
      return { ok: false, reason: "wrong-password" };
    } finally {
      unlockInFlight = false;
    }
  });

  handle("nido:vault-lock", async () => {
    session?.lock();
    if (session == null) await onLocked();
    return { ok: true };
  });

  handle("nido:prefs-set", async (_e, args: { patch: Partial<Prefs> }) => {
    const patch = args?.patch ?? {};
    if (patch.theme === "daylight" || patch.theme === "night" || patch.theme === "system") prefs.theme = patch.theme;
    if (patch.lang === "es" || patch.lang === "en" || patch.lang === "pt") {
      prefs.lang = patch.lang;
      // ARR-P4: si el paquete del idioma nuevo aún no es
      // residente, se carga y se registra ANTES de componer
      // la respuesta de este canal, para que ya traiga los
      // textos nuevos enteros, como antes de la pereza.
      await ensureLocaleLoaded(patch.lang);
      if (session) await setLanguageId(patch.lang).catch(() => undefined);
    }
    if (typeof patch.sidebarWidth === "number") {
      prefs.sidebarWidth = Math.min(360, Math.max(240, patch.sidebarWidth));
    }
    if (typeof patch.sourcesPanelWidth === "number") {
      prefs.sourcesPanelWidth = Math.min(480, Math.max(320, patch.sourcesPanelWidth));
    }
    if (typeof patch.sidebarCollapsed === "boolean") {
      prefs.sidebarCollapsed = patch.sidebarCollapsed;
    }
    if (patch.pressFace === "serif" || patch.pressFace === "sans" || patch.pressFace === "mono") {
      prefs.pressFace = patch.pressFace;
    }
    await savePrefs();
    return { ok: true, prefs, strings: stringsFor(prefs.lang) };
  });
}
