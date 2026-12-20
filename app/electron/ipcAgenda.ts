/**
 * Los canales de agenda, avisos, tareas, registro de acciones y registro de red.
 * Salieron de installServices() en services.ts sin cambios.
 */
import { randomUUID } from "node:crypto";
import { stat } from "node:fs/promises";
import { taskRunStringsFromStrings } from "./taskRuntime.ts";
import { readTextFileCapped } from "../../src/services/documentImporter.js";
import { llamaEngine } from "../../src/inference/LlamaEngine.js";
import { agendaImportSummaryDto, handle, pendingAgendaImports, prefs, runAgendaImport, session, stringsFor } from "./services.ts";

/** Registra estos canales; installServices() la llama en su sitio de siempre. */
export function registerAgendaIpc(): void {
  // E7 (paso 6): los canales de la sección Agenda, sobre los
  // mismos almacenes que el chat usa (calendarStore,
  // contactStore y la cola de noticeStore): guardar por la
  // superficie es guardar por el almacén, con su aviso armado
  // o desarmado en la misma operación. La ventana de eventos
  // que se sirve es la de la agenda personal (un año vista,
  // un mes atrás); la ficha viaja con el instante de su
  // próximo aviso armado, para enseñarlo en su fila.
  handle("nido:agenda-data", async () => {
    if (!session) return { ok: false, reason: "locked" };
    const { listEvents } = await import("../../src/agent/memory/calendarStore.js");
    const { listContacts } = await import("../../src/agent/memory/contactStore.js");
    const { listArmed, listNoticeView } = await import("../../src/agent/memory/noticeStore.js");
    const { readNoticeAgenda } = await import("../../src/agent/memory/noticeAgenda.js");
    const { noticeOwnText } = await import("../../src/agent/memory/noticeDispatcher.js");
    const now = Date.now();
    const fromMs = now - 31 * 86400_000;
    const toMs = now + 366 * 86400_000;
    // CARGO-2: la ventana enseñada es la de siempre; lo
    // que cambia es que las series se expanden dentro de
    // ella (el motor único de eventSeries) y cada fila
    // declara la clave de su repetición, para que la
    // vista la pinte sin interpretar la RRULE.
    // Cura 2 de la caza post-E12 (ronda 1): las filas se
    // traen desde el origen, no desde el borde de la
    // ventana: el SQL filtra por starts_at, que en una
    // serie es su ANCLA, y una serie anclada hace más de
    // 31 días nunca llegaba a la expansión (sus avisos
    // sonaban y su fila no existía). La ventana enseñada
    // no cambia; la expansión decide dentro de ella, en
    // la forma que el chat y la exportación ya usan.
    const { expandEvents, parseStoredRule } = await import("../../src/agent/memory/eventSeries.js");
    const repeatKeyByRepeat = { day: "repeatDay", week: "repeatWeek", month: "repeatMonth", year: "repeatYear" } as const;
    const events = expandEvents(await listEvents(0, toMs), fromMs, toMs).events.map((e) => {
      const rule = parseStoredRule(e.rrule);
      return { ...e, repeatKey: rule ? repeatKeyByRepeat[rule.repeat] : null };
    });
    const armed = await listArmed();
    const nextByRef = new Map<string, number>();
    for (const n of armed) {
      if (n.refId && !nextByRef.has(n.refId)) nextByRef.set(n.refId, n.nextFireAt);
    }
    const contacts = (await listContacts()).map((c) => ({
      ...c,
      nextNoticeAt: nextByRef.get(c.id) ?? null,
    }));
    // E8 (paso 4): el canal interno de los avisos. La lista
    // entera que no está cerrada, con lo que la vista necesita
    // para enseñarla y actuar sobre ella; `pending` marca los
    // que sonaron con la bóveda bloqueada (la lista pending de
    // la agenda), que la pasada de desbloqueo ya presentó.
    // H-P2: «sin pendientes» y «no se pudo leer» no son la
    // misma respuesta: si la lectura de la agenda de avisos
    // muere, la lista sale vacía igual, pero la respuesta
    // declara pendingKnown en falso para que la vista no
    // componga la agenda como si ningún aviso hubiera
    // sonado con la bóveda bloqueada.
    const pendingRead = await readNoticeAgenda().catch(() => null);
    const pending = new Set(pendingRead?.pending ?? []);
    const notices = (await listNoticeView()).map((n) => ({
      id: n.id,
      kind: n.kind,
      refId: n.refId,
      text: noticeOwnText(n),
      state: n.state,
      baseLocal: n.baseLocal,
      repeat: n.repeat,
      nextFireAt: n.nextFireAt,
      snoozeUntil: n.snoozeUntil,
      lastFiredAt: n.lastFiredAt,
      missedCount: n.missedCount,
      snoozeCount:
        n.body && typeof n.body === "object" && typeof (n.body as { snoozeCount?: unknown }).snoozeCount === "number"
          ? ((n.body as { snoozeCount: number }).snoozeCount as number)
          : 0,
      seriesId:
        n.body && typeof n.body === "object" && typeof (n.body as { seriesId?: unknown }).seriesId === "string"
          ? ((n.body as { seriesId: string }).seriesId as string)
          : null,
      // E8 (paso 5): el fin absoluto y el restante en pausa
      // del temporizador, para su línea y sus botones.
      endsAt: n.endsAt,
      remainingMs:
        n.body && typeof n.body === "object" && typeof (n.body as { remainingMs?: unknown }).remainingMs === "number"
          ? ((n.body as { remainingMs: number }).remainingMs as number)
          : null,
      pending: pending.has(n.id),
    }));
    return { ok: true, events, contacts, notices, pendingKnown: pendingRead !== null };
  });

  handle("nido:notice-act", async (_e, args: {
    id?: string;
    action?: string;
    snoozeMinutes?: number;
    at?: number;
  }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || args.id === "") return { ok: false, reason: "bad-args" };
    const store = await import("../../src/agent/memory/noticeStore.js");
    const now = Date.now();
    let done = false;
    if (args.action === "done" || args.action === "discard") {
      done = await store.markDone(args.id);
    } else if (args.action === "snooze") {
      const target =
        typeof args.at === "number"
          ? args.at
          : now + (typeof args.snoozeMinutes === "number" ? args.snoozeMinutes : 10) * 60_000;
      done = (await store.snoozeNotice(args.id, target, now)) !== null;
    } else if (args.action === "reschedule" && typeof args.at === "number") {
      done = await store.rescheduleNotice(args.id, store.toBaseLocal(new Date(args.at)), now);
    } else if (args.action === "timer-pause") {
      done = (await store.pauseTimer(args.id, now)) !== null;
    } else if (args.action === "timer-resume") {
      done = (await store.resumeTimer(args.id, now)) !== null;
    } else {
      return { ok: false, reason: "bad-args" };
    }
    if (!done) return { ok: false, reason: "not-actionable" };
    // La vista relee por nido:agenda-data tras cada acción.
    return { ok: true };
  });

  // E8 (paso 8): las tareas programadas, con la misma forma
  // que los canales de agenda (sesión primero, fallo cerrado).
  handle("nido:tasks-list", async () => {
    if (!session) return { ok: false, reason: "locked" };
    const { listTasks, getTaskRuns } = await import("../../src/agent/scheduled/taskStore.js");
    // E-EST-13 (el dato): la tarea en curso viaja en la
    // fila. El accesor es el del mismo ejecutor que corre
    // las pasadas en este proceso (la misma instancia de
    // módulo), así que el dato es el vivo, no una copia.
    const { currentRunningTaskId } = await import("../../src/agent/scheduled/runner.js");
    const tasks = await listTasks();
    const rows = [];
    for (const task of tasks) {
      const runs = await getTaskRuns(task.id, 1).catch(() => []);
      const last = runs[0];
      rows.push({
        ...task,
        running: currentRunningTaskId() === task.id,
        lastRun: last
          ? { success: last.success, completedAt: last.completedAt, summary: last.summary, error: last.error ?? null }
          : null,
      });
    }
    // Cargo 4 · P-T3: la lista sirve también si hay un
    // modelo cargado y listo, cobrado del mismo motor
    // que el ejecutor consulta (llamaEngine.isLoaded):
    // la tarjeta lo necesita para decir la verdad cuando
    // una tarea activa ya pasó su hora sin modelo.
    return { ok: true, tasks: rows, modelReady: llamaEngine.isLoaded };
  });

  handle("nido:tasks-save", async (_e, args: {
    id?: string; name?: string; schedule?: string; instruction?: string;
    enabled?: boolean; allowedTools?: string[]; notifyOnComplete?: boolean;
  }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (
      typeof args?.name !== "string" || typeof args?.schedule !== "string" ||
      typeof args?.instruction !== "string"
    ) {
      return { ok: false, reason: "bad-args" };
    }
    const store = await import("../../src/agent/scheduled/taskStore.js");
    const pure = await import("../../src/agent/scheduled/scheduledTasks.js");
    const enabled = args.enabled ?? true;
    const fields = {
      name: args.name,
      schedule: args.schedule,
      instruction: args.instruction,
      enabled,
      allowedTools: Array.isArray(args.allowedTools) && args.allowedTools.length > 0
        ? args.allowedTools
        : [...pure.DEFAULT_TASK_TOOLS],
      notifyOnComplete: args.notifyOnComplete ?? true,
    };
    let task: import("../../src/agent/scheduled/scheduledTasks.js").ScheduledTask | null = null;
    if (typeof args.id === "string" && args.id !== "") {
      const existing = await store.getTask(args.id);
      if (!existing) return { ok: false, reason: "not-found" };
      const check = pure.validateTask(fields);
      if (!check.valid) return { ok: false, reason: "invalid", errors: check.errors };
      task = {
        ...existing,
        ...fields,
        nextRunAt: enabled ? pure.getNextRunTime(fields.schedule, Date.now()) : null,
      };
    } else {
      const existing = await store.listTasks();
      if (existing.length >= 10) return { ok: false, reason: "limit" };
      const made = pure.createTask(fields);
      if (!made.task) return { ok: false, reason: "invalid", errors: made.errors };
      task = made.task;
    }
    await store.saveTask(task);
    // El aviso de la próxima ejecución se (re)arma o se
    // desarma con la tarea, por la misma costura de siempre.
    const { scheduleTaskReminder } = await import("../../src/agent/scheduled/runScheduled.js");
    // H-P2: si el aviso no se puede armar, la tarea queda
    // guardada igual (el guardado no se deshace), pero la
    // respuesta lo nombra: un {ok: true} mondo dejaría la
    // tarea sin aviso para siempre con la superficie en
    // verde.
    let reminderWarning: string | undefined;
    await scheduleTaskReminder(task, task.nextRunAt, taskRunStringsFromStrings(stringsFor(prefs.lang))).catch(() => {
      reminderWarning = "reminder-not-armed";
    });
    return reminderWarning ? { ok: true, task, warning: reminderWarning } : { ok: true, task };
  });

  handle("nido:tasks-delete", async (_e, args: { id?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || args.id === "") return { ok: false, reason: "bad-args" };
    const { deleteTask } = await import("../../src/agent/scheduled/taskStore.js");
    await deleteTask(args.id);
    const { cancelTaskNotification } = await import("../../src/notify/notifications.js");
    // H-P2: si el aviso no se puede cancelar, la tarea se
    // borra igual, pero la respuesta nombra el aviso que
    // puede sonar tras el borrado, en vez del {ok: true}
    // mondo.
    let cancelWarning: string | undefined;
    await cancelTaskNotification(args.id).catch(() => {
      cancelWarning = "reminder-not-cancelled";
    });
    return cancelWarning ? { ok: true, warning: cancelWarning } : { ok: true };
  });

  // O-12: el historial de acciones del agente, con la misma
  // forma que los canales de memoria y tareas (sesión primero,
  // fallo cerrado). La lista es la guardada en la base cifrada;
  // el deshacer cobra sobre la entrada guardada; el borrado
  // vacía el historial y no toca notas ni recordatorios.
  handle("nido:action-log-list", async () => {
    if (!session) return { ok: false, reason: "locked" };
    const { listActions } = await import("../../src/agent/actionLogStore.js");
    return { ok: true, actions: await listActions() };
  });

  // D-8: la foto del registro de red para su tarjeta, con
  // la guarda de sesión de su familia. Devuelve el total
  // entero y las 30 entradas que la tarjeta pinta, la más
  // reciente primero y ya serializadas (el error solo
  // viaja en las fallidas: la forma del almacén lo trae
  // solo ahí). El canal nace en QUIET_CHANNELS: refrescar
  // la tarjeta al recuperar el foco no es actividad de la
  // persona y no puede rearmar el bloqueo.
  handle("nido:network-log", async () => {
    if (!session) return { ok: false, reason: "locked" };
    const { networkAudit } = await import("../../src/privacy/networkAudit.js");
    await networkAudit.hydrate();
    const all = networkAudit.list();
    return {
      ok: true,
      total: all.length,
      entries: all.slice(0, 30).map((e) => ({ ...e })),
    };
  });

  handle("nido:action-log-undo", async (_e, args: { id?: number }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "number") return { ok: false, reason: "bad-args" };
    const { listActions, undoAction } = await import("../../src/agent/actionLogStore.js");
    const entry = (await listActions(500)).find((a) => a.id === args.id);
    if (!entry) return { ok: false, reason: "not-found" };
    const done = await undoAction(entry);
    return done ? { ok: true } : { ok: false, reason: "not-actionable" };
  });

  handle("nido:action-log-clear", async () => {
    if (!session) return { ok: false, reason: "locked" };
    const { clearActions } = await import("../../src/agent/actionLogStore.js");
    await clearActions();
    // Como en el móvil: el registro en memoria se vacía con el
    // guardado, para que las dos vistas del historial coincidan.
    const { actionLog } = await import("../../src/agent/actionLog.js");
    actionLog.clear();
    return { ok: true };
  });

  handle("nido:agenda-event-save", async (_e, args: {
    id?: string; title?: string; notes?: string; location?: string;
    startsAt?: number; endsAt?: number; allDay?: boolean;
    alertOffsetMin?: number | null;
  }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.title !== "string" || typeof args?.startsAt !== "number" || typeof args?.endsAt !== "number") {
      return { ok: false, reason: "bad-args" };
    }
    // Los rangos tras los tipos (cura 6 de la caza
    // post-E12, ronda 1): el typeof dejaba pasar NaN, un
    // fin anterior al inicio y un aviso «antes» negativo
    // que sonaría después del evento en silencio. El fin
    // igual al inicio sigue legal. alertOffsetMin se
    // acota por abajo y no por arriba: no existe tope
    // gobernado en la casa y poner uno sería inventar
    // un umbral.
    if (!Number.isFinite(args.startsAt) || !Number.isFinite(args.endsAt)
      || args.endsAt < args.startsAt) {
      return { ok: false, reason: "bad-args" };
    }
    if (args.alertOffsetMin != null
      && (!Number.isInteger(args.alertOffsetMin) || args.alertOffsetMin < 0)) {
      return { ok: false, reason: "bad-args" };
    }
    const store = await import("../../src/agent/memory/calendarStore.js");
    const input = {
      title: args.title,
      notes: args.notes ?? "",
      location: args.location ?? "",
      startsAt: args.startsAt,
      endsAt: args.endsAt,
      allDay: args.allDay ?? false,
      alertOffsetMin: args.alertOffsetMin ?? null,
    };
    const event = typeof args.id === "string" && args.id
      ? await store.updateEvent(args.id, input)
      : await store.createEvent({ ...input, origin: "ui" });
    if (!event) return { ok: false, reason: "not-found" };
    return { ok: true, event };
  });

  handle("nido:agenda-event-delete", async (_e, args: { id?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || args.id === "") return { ok: false, reason: "bad-args" };
    const { deleteEvent } = await import("../../src/agent/memory/calendarStore.js");
    await deleteEvent(args.id);
    return { ok: true };
  });

  handle("nido:agenda-contact-save", async (_e, args: {
    id?: string; name?: string; relation?: string;
    birthdayMonth?: number | null; birthdayDay?: number | null; birthdayYear?: number | null;
    phones?: Array<{ label: string; number: string }>;
    emails?: Array<{ label: string; address: string }>;
    notes?: string; alertLeadDays?: number;
  }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.name !== "string" || args.name.trim() === "") {
      return { ok: false, reason: "bad-args" };
    }
    // El cumpleaños en rango (cura 6 de la caza post-E12,
    // ronda 1): mes y día van juntos o no van (el almacén
    // solo arma el aviso con los dos, y la mitad suelta
    // era un dato muerto en silencio), y cada uno dentro
    // de su mes. Febrero cuenta 29: el 29 de febrero es
    // un cumpleaños real que la casa honra. El año queda
    // fuera deliberadamente: se guarda literal y ninguna
    // construcción Date lo rueda.
    const bm = args.birthdayMonth ?? null;
    const bd = args.birthdayDay ?? null;
    if ((bm == null) !== (bd == null)) {
      return { ok: false, reason: "bad-args" };
    }
    if (bm != null && bd != null) {
      if (!Number.isInteger(bm) || bm < 1 || bm > 12) {
        return { ok: false, reason: "bad-args" };
      }
      const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][bm - 1];
      if (!Number.isInteger(bd) || bd < 1 || bd > daysInMonth) {
        return { ok: false, reason: "bad-args" };
      }
    }
    const store = await import("../../src/agent/memory/contactStore.js");
    const input = {
      name: args.name,
      relation: args.relation ?? "",
      birthdayMonth: args.birthdayMonth ?? null,
      birthdayDay: args.birthdayDay ?? null,
      birthdayYear: args.birthdayYear ?? null,
      phones: Array.isArray(args.phones) ? args.phones : [],
      emails: Array.isArray(args.emails) ? args.emails : [],
      notes: args.notes ?? "",
      alertLeadDays: typeof args.alertLeadDays === "number" ? args.alertLeadDays : 0,
    };
    const contact = typeof args.id === "string" && args.id
      ? await store.updateContact(args.id, input)
      : await store.createContact({ ...input, origin: "ui" });
    if (!contact) return { ok: false, reason: "not-found" };
    return { ok: true, contact };
  });

  handle("nido:agenda-contact-delete", async (_e, args: { id?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || args.id === "") return { ok: false, reason: "bad-args" };
    const { deleteContact } = await import("../../src/agent/memory/contactStore.js");
    await deleteContact(args.id);
    return { ok: true };
  });

  // Puerta .ics/.vcf: la importación por fichero de la
  // Agenda (el CARGO 1 de AUDIT-CABLEADO-E7E8: los
  // motores existían sin ningún llamante). La persona
  // elige el fichero en el renderizador y su ruta llega
  // por el argumento, como en documentos y paquetes;
  // el principal lo lee él mismo, con el tope aplicado
  // durante la lectura (el tamaño se mira antes de
  // leer), y retiene el texto en el hueco de su clase
  // con un testigo de un solo uso: el commit guarda
  // exactamente lo que el resumen anunció.
  handle("nido:agenda-import-preview", async (_e, args: { kind?: string; path?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const kind = args?.kind === "ics" || args?.kind === "vcf" ? args.kind : null;
    if (!kind || typeof args?.path !== "string" || args.path.length === 0) {
      return { ok: false, reason: "bad-args" };
    }
    const { ICS_LIMITS } = await import("../../src/agent/memory/calendarIcs.js");
    const st = await stat(args.path).catch(() => null);
    if (!st || !st.isFile()) return { ok: false, reason: "unreadable" };
    if (st.size > ICS_LIMITS.maxBytes) {
      // El mismo veredicto que el núcleo da sobre el
      // texto, sin leer un solo byte del fichero.
      pendingAgendaImports.delete(kind);
      return {
        ok: true,
        token: null,
        summary: agendaImportSummaryDto({
          rejected: "El fichero pasa de 25 MB: no se importó nada.",
          total: 0,
          enterCount: 0,
          recurring: 0,
          alreadyPresent: 0,
          merged: 0,
          discarded: [],
          named: null,
        }),
      };
    }
    // Cura 1 de la ronda 5: la puerta lee con el lector
    // estricto de la casa (el de importar documentos),
    // no con readFile en utf8 con pérdida: la BOM se
    // retira antes de decodificar y lo que no es UTF-8
    // estricto se nombra como no decodificable en vez
    // de entrar con caracteres de sustitución comiéndose
    // la primera ficha o el primer evento.
    const read = await readTextFileCapped(args.path, ICS_LIMITS.maxBytes).catch(() => null);
    if (read === null) return { ok: false, reason: "unreadable" };
    if (read.kind === "tooLarge") {
      // El fichero creció entre el stat y la lectura:
      // el mismo veredicto de tamaño, construido a mano
      // como el de la rama del stat.
      pendingAgendaImports.delete(kind);
      return {
        ok: true,
        token: null,
        summary: agendaImportSummaryDto({
          rejected: "El fichero pasa de 25 MB: no se importó nada.",
          total: 0,
          enterCount: 0,
          recurring: 0,
          alreadyPresent: 0,
          merged: 0,
          discarded: [],
          named: null,
        }),
      };
    }
    if (read.kind === "undecodable") {
      // El DTO se construye a mano en la misma forma:
      // ningún núcleo vio el fichero, así que ningún
      // resumen del núcleo puede describirlo. No se
      // retiene testigo ninguno.
      pendingAgendaImports.delete(kind);
      return {
        ok: true,
        token: null,
        summary: {
          rejectedCode: "undecodable",
          rejectedText: null,
          total: 0,
          enter: 0,
          alreadyPresent: 0,
          recurring: 0,
          merged: 0,
          discarded: [],
          named: null,
        },
      };
    }
    const text = read.text;
    const { raw } = await runAgendaImport(kind, text, false);
    const summary = agendaImportSummaryDto(raw);
    if (summary.rejectedCode || summary.rejectedText) {
      pendingAgendaImports.delete(kind);
      return { ok: true, token: null, summary };
    }
    const token = randomUUID();
    pendingAgendaImports.set(kind, { token, text });
    return { ok: true, token, summary };
  });

  handle("nido:agenda-import-commit", async (_e, args: { kind?: string; token?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const kind = args?.kind === "ics" || args?.kind === "vcf" ? args.kind : null;
    if (!kind || typeof args?.token !== "string") return { ok: false, reason: "bad-token" };
    const pending = pendingAgendaImports.get(kind);
    if (!pending || pending.token !== args.token) return { ok: false, reason: "bad-token" };
    pendingAgendaImports.delete(kind);
    const { raw, inserted } = await runAgendaImport(kind, pending.text, true);
    return { ok: true, inserted, summary: agendaImportSummaryDto(raw) };
  });

  // La exportación simétrica: el fichero entero de la
  // clase, compuesto por el núcleo, para guardarlo por
  // los canales de guardado ya expuestos.
  handle("nido:agenda-export", async (_e, args: { kind?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    const kind = args?.kind === "ics" || args?.kind === "vcf" ? args.kind : null;
    if (!kind) return { ok: false, reason: "bad-args" };
    if (kind === "ics") {
      const { listEvents } = await import("../../src/agent/memory/calendarStore.js");
      const { exportIcs } = await import("../../src/agent/memory/calendarIcs.js");
      const events = await listEvents(0, Date.UTC(2100, 0, 1));
      return { ok: true, content: exportIcs(events), defaultName: "nido-calendario.ics" };
    }
    const { listContacts } = await import("../../src/agent/memory/contactStore.js");
    const { exportVcf } = await import("../../src/agent/memory/contactVcf.js");
    const contacts = await listContacts();
    return { ok: true, content: exportVcf(contacts), defaultName: "nido-contactos.vcf" };
  });
}
