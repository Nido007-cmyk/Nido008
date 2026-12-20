/**
 * Los canales de la lista y el borrado de memoria.
 * Salieron de installServices() en services.ts sin cambios.
 */
import { deleteFact, deleteNote, deletePerson, deleteReminder, getFacts, getPeople, listNotes, listReminders } from "../../src/agent/memory/memoryStore.js";
import { reminderWhen } from "../../src/agent/loop/toolRouter.js";
import { handle, prefs, session } from "./services.ts";

/** Registra estos canales; installServices() la llama en su sitio de siempre. */
export function registerMemoryIpc(): void {
  // §2 del bloque del loop (H-LOOP-5): la lista de la memoria.
  // Lo guardado por el chat vive en el almacén que los handlers
  // de herramientas ya despachan; estos dos canales son su
  // puente a la sección Memoria, con las filas en la forma del
  // almacén (los hechos enteros desde la cura 14 de la ronda
  // 2; notas 50 y recordatorios 50 como en el móvil, personas
  // todas). La
  // fecha del recordatorio se compone AQUÍ, con la misma
  // `reminderWhen` del chat y el idioma de la sesión, porque el
  // renderizador es un paquete aparte y no debe arrastrar el
  // enrutador entero: la fila trae su `dueLabel` lista para
  // pintar (recortada y con la primera letra en mayúscula,
  // como la pinta el móvil).
  handle("nido:memory-list", async () => {
    if (!session) return { ok: false, reason: "locked" };
    // Cura 14 de la ronda 2 (H-16): los hechos se sirven
    // ENTEROS. El 100 del móvil es el tamaño de SU
    // pantalla, no un tope de datos; la sección Memoria
    // de PC es la superficie de gestión (ver y borrar) y
    // un hecho que existe y no aparece en ella es el
    // defecto. Ronda 16 (H-2 de la caza post-E12 16): la
    // misma regla gobierna la superficie ENTERA — notas
    // y recordatorios también se sirven enteros, porque
    // una nota que existe y no aparece no tiene ningún
    // otro camino de lectura ni de borrado. Los topes
    // que quedan son de presupuesto y viven declarados
    // en cada llamador (el turno y las tareas
    // programadas piden 50; la herramienta list_notes,
    // 20; las búsquedas por id, 200). Cambio de contrato
    // de superficie, deliberado y nombrado.
    const [facts, notes, people, reminders] = await Promise.all([
      getFacts(),
      listNotes(),
      getPeople(),
      listReminders(),
    ]);
    return {
      ok: true,
      facts,
      notes,
      people,
      reminders: reminders.map((r) => {
        const when = r.due_at ? reminderWhen(r.due_at, prefs.lang).trim() : "";
        return {
          ...r,
          dueLabel: when ? when.charAt(0).toUpperCase() + when.slice(1) : null,
        };
      }),
    };
  });

  handle("nido:memory-delete", async (_e, args: { kind?: string; id?: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.id !== "string" || args.id === "") {
      return { ok: false, reason: "bad-args" };
    }
    switch (args?.kind) {
      case "fact":
        await deleteFact(args.id);
        break;
      case "note":
        await deleteNote(args.id);
        break;
      case "person": {
        // E7 paso 4: la fila de la costura puede tener su ficha
        // en la agenda; borrar a la persona borra también la
        // ficha y desarma su aviso de cumpleaños, para que las
        // dos vistas no diverjan.
        const personRow = (await getPeople()).find((p) => p.id === args.id);
        await deletePerson(args.id);
        if (personRow) {
          const { findContactsByName, deleteContact } = await import(
            "../../src/agent/memory/contactStore.js"
          );
          // Cura 8 de la ronda 5: con varias fichas
          // homónimas no se borra ninguna. La fila de la
          // persona sí se borra (es la que la persona
          // señaló); adivinar cuál ficha es dejaría el
          // aviso de cumpleaños de otra persona desarmado
          // o la ficha de otra persona borrada. La ficha
          // que sobrevive es el residuo nombrado de la
          // cura: se recoge a mano desde Contactos.
          // H-P1: la cascada nombra su residuo. Si la
          // búsqueda de fichas muere, no se sabe si había
          // ficha: la persona se borra igual (es la fila
          // señalada) y la respuesta lo dice, en vez de dar
          // la cascada por buena con un {ok: true} mondo;
          // si el borrado de la única ficha muere, la ficha
          // que sobrevive también se nombra en la respuesta.
          let fichas: Awaited<ReturnType<typeof findContactsByName>>;
          try {
            fichas = await findContactsByName(personRow.name);
          } catch {
            return { ok: true, residue: "contact-unchecked" };
          }
          if (fichas.length === 1) {
            try {
              await deleteContact(fichas[0].id);
            } catch {
              return { ok: true, residue: "contact-delete-failed" };
            }
          }
        }
        break;
      }
      case "reminder": {
        // Cargo 4 · P-M1: borrar el recordatorio desarma su
        // aviso en la misma operación, el espejo exacto de
        // la vía del agente (handlers.ts, deleteReminder-
        // Handler): primero se cobra la fila, se cancela el
        // aviso del sistema por su enlace y se desarma el
        // de la cola por texto y hora, y después se borra.
        // Sin la fila no hay texto ni hora que desarmar:
        // el borrado sigue como hoy.
        const reminderRow = (await listReminders(200)).find((r) => r.id === args.id);
        if (reminderRow) {
          // La forma de borrado de la capa compartida
          // (cura 6b de la ronda 4): si el recordatorio
          // tiene un gemelo vivo, el aviso compartido
          // pasa a él en vez de desarmarse.
          try {
            const { cancelReminderNotificationForDelete } = await import(
              "../../src/notify/notifications.js"
            );
            const { toBaseLocal } = await import("../../src/agent/memory/noticeStore.js");
            await cancelReminderNotificationForDelete(
              args.id,
              reminderRow.text,
              reminderRow.due_at ? toBaseLocal(new Date(reminderRow.due_at)) : null,
            );
          } catch {
            // Sin módulo de notificaciones disponible: el borrado sigue.
          }
        }
        await deleteReminder(args.id);
        break;
      }
      default:
        return { ok: false, reason: "unknown-kind" };
    }
    return { ok: true };
  });
}
