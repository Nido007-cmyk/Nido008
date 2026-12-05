/**
 * UI B · UI-2 + UI-8: el tiempo en palabras, sin Intl.
 *
 * Los recientes se agrupan por día natural local (hoy,
 * ayer, anteriores) y cada sello se compone a mano con
 * la forma de la Agenda (la hora HH:MM con pad2 y la
 * fecha numérica AAAA-MM-DD): la casa no usa Intl en
 * fechas (la lección de la tanda 14) y el mes en
 * palabra sale de la tabla de la persona, la clave
 * recentMonths de pcSurface partida por comas. Con una
 * tabla que no trae doce meses, el sello degrada a la
 * fecha numérica de la Agenda: nunca un mes equivocado
 * ni un hueco.
 *
 * El ahora llega inyectado: la batería cobra las
 * fronteras (la medianoche, el mes, el año) contra
 * fechas construidas. Un sello en el futuro clava en
 * hoy: ningún grupo propio para lo que aún no pasó.
 */

export type RecentGroupId = "today" | "yesterday" | "earlier";

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function timeOf(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function dayStartMs(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** El grupo de un sello: hoy, ayer o anteriores, por
 * día natural local. */
export function recentGroup(iso: string, now: Date): RecentGroupId {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "earlier";
  const diffDays = Math.round((dayStartMs(now) - dayStartMs(d)) / 86_400_000);
  if (diffDays <= 0) return "today";
  if (diffDays === 1) return "yesterday";
  return "earlier";
}

/** La parte de fecha de un sello viejo: día y mes de
 * la tabla (y el año si es de otro año), o la fecha
 * numérica de la Agenda si la tabla no trae doce. */
function datePart(d: Date, months: string[], now: Date): string {
  if (months.length === 12) {
    const base = `${d.getDate()} ${months[d.getMonth()]}`;
    return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** El sello de una fila de recientes: la hora para hoy
 * y ayer (el grupo ya dice el día) y la fecha para las
 * anteriores. */
export function recentStamp(iso: string, months: string[], now: Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return recentGroup(iso, now) === "earlier" ? datePart(d, months, now) : timeOf(d);
}

/** El sello de un turno: la hora si es de hoy y la
 * fecha con su hora si es de otro día. */
export function turnStamp(iso: string, months: string[], now: Date): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (dayStartMs(d) === dayStartMs(now)) return timeOf(d);
  return `${datePart(d, months, now)}, ${timeOf(d)}`;
}
