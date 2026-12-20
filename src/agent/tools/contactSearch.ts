/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * contactSearch.ts — piezas PURAS de la búsqueda de contactos y de la
 * comprobación de permisos (sin módulos nativos: testeables en Node).
 * handlers.ts las usa con expo-contacts / expo-calendar reales.
 */

import { withPermissionRequest } from "../../p2p/permissionGuard.js";
import type { ContactMatch } from "../loop/contactRouter.js";

/**
 * TOOLS-AUDIT 2026-10-11 (bug del lock screen tras pedir permisos).
 *
 * Causa raíz, verificada en el código de expo-modules-core (SDK 57,
 * PermissionsService.askForPermissions → delegateRequestToActivity):
 * `request*Permissions` SIEMPRE llama a Activity.requestPermissions, aunque
 * el permiso ya esté concedido. Android lanza entonces la actividad del
 * sistema (aunque se cierre al instante), NIDO pasa a "background" y el
 * gate de App.tsx bloquea al volver. Por eso CADA búsqueda de contacto
 * mandaba a "NIDO locked".
 *
 * Arreglo: (1) consultar primero con get*Permissions (no abre nada) y
 * pedir solo si falta y Android aún deja preguntar; (2) la petición real
 * va dentro de withPermissionRequest, la misma bandera que ya usa el P2P,
 * para que App.tsx sepa que la pausa la causó un diálogo propio.
 */
export type PermissionCheck =
  | { ok: true }
  | { ok: false; reason: "denied" | "blocked" | "unavailable" };

export async function ensureRuntimePermission(api: {
  get: () => Promise<{ granted: boolean; canAskAgain?: boolean }>;
  request: () => Promise<{ granted: boolean; canAskAgain?: boolean }>;
}): Promise<PermissionCheck> {
  try {
    const current = await api.get();
    if (current.granted) return { ok: true };
    if (current.canAskAgain === false) return { ok: false, reason: "blocked" };
    const asked = await withPermissionRequest(() => api.request());
    if (asked.granted) return { ok: true };
    return { ok: false, reason: asked.canAskAgain === false ? "blocked" : "denied" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

/** Normaliza para comparar nombres sin mayúsculas ni acentos ("Rubén" = "ruben"). */
export function normalizeForContactSearch(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
}

/**
 * ¿El mismo teléfono con y sin prefijo de país? (cura 4 de
 * la ronda 5). Dos números casan si sus dígitos son
 * iguales, o si uno es sufijo del otro y el más corto
 * tiene al menos 7 dígitos (la longitud de un número
 * local: por debajo de eso, un sufijo compartido no
 * prueba nada). Es la casa única de la comparación de
 * teléfonos: la usan la deduplicación y la fusión de la
 * importación .vcf, el apéndice de teléfonos de
 * save_person y su desempate de gemelas.
 */
export function phoneNumbersMatch(a: string, b: string): boolean {
  const da = a.replace(/\D/g, "");
  const db = b.replace(/\D/g, "");
  if (!da || !db) return false;
  if (da === db) return true;
  const short = da.length <= db.length ? da : db;
  const long = da.length <= db.length ? db : da;
  return short.length >= 7 && long.endsWith(short);
}

/**
 * Filtro puro de la agenda (exportado para tests): coincide por nombre
 * (sin mayúsculas ni acentos) o por número. Nunca devuelve la agenda
 * completa. Acepta el registro de la API nueva de expo-contacts
 * (`fullName`, `phones`) y, por compatibilidad, el de la antigua
 * (`name`, `phoneNumbers`).
 */
export function filterContacts(all: readonly any[], query: string, limit = 5, unnamedLabel = "(sin nombre)"): ContactMatch[] {
  const q = normalizeForContactSearch(query);
  if (!q) return [];
  const qDigits = q.replace(/\D/g, "");
  const phonesOf = (c: any): string[] =>
    ((c?.phones ?? c?.phoneNumbers ?? []) as any[])
      .map((p: any) => String(p?.number ?? "").trim())
      .filter((n: string) => n.length > 0);
  const nameOf = (c: any): string =>
    String(
      c?.fullName ??
        c?.name ??
        [c?.givenName ?? c?.firstName, c?.familyName ?? c?.lastName].filter(Boolean).join(" "),
    ).trim();
  // I-08 (gemela de la cura del móvil): las coincidencias se
  // ORDENAN antes de cortar. Antes el corte cogía las cinco
  // primeras por orden de agenda y la coincidencia buena podía
  // quedar fuera: con Mariana, Juana, Susana, Adriana y Diana
  // antes que Ana, «llama a Ana» nunca ofrecía a Ana, porque
  // las cinco contienen «ana» como subcadena. Rangos: nombre
  // exacto, palabra entera del nombre, prefijo del nombre,
  // teléfono, subcadena; dentro de cada rango manda el orden
  // de la agenda.
  const rankOf = (c: any): number | null => {
    const names = normalizeForContactSearch(
      [nameOf(c), c?.nickname, c?.middleName].filter(Boolean).join(" "),
    );
    if (names === q) return 0;
    if (names.split(/[^a-z0-9]+/).includes(q)) return 1;
    if (names.startsWith(q)) return 2;
    if (qDigits.length >= 4 && qDigits.length === q.replace(/[\s+\-().]/g, "").length) {
      if (phonesOf(c).some((n) => n.replace(/\D/g, "").includes(qDigits))) return 3;
    }
    if (names.includes(q)) return 4;
    return null;
  };
  return all
    .map((c: any, i: number) => ({ c, i, rank: rankOf(c) }))
    .filter((x) => x.rank !== null)
    .sort((a, b) => (a.rank! - b.rank!) || (a.i - b.i))
    .slice(0, limit)
    .map(({ c }: { c: any }) => ({ name: nameOf(c) || unnamedLabel, phones: phonesOf(c) }));
}
