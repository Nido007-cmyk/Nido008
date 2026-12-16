/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * networkAudit.ts — el registro de red de NIDO en PC (D-8):
 * cada petición de red del propio app, en un registro
 * append-only que la persona puede inspeccionar en la tarjeta
 * de Ajustes (pestaña de seguridad, bajo
 * `settingsMore.checkSection`).
 *
 * Porte del almacén vivo del móvil
 * (`src/privacy/networkAudit.ts` de su árbol) sobre la base
 * cifrada unificada de PC, en la forma del `actionLogStore`
 * de la casa. La forma de la entrada es cerrada: tipo,
 * destino saneado (host + ruta; la query y el fragmento
 * nunca llegan, porque podrían llevar tokens), el id del
 * activo, los bytes esperados y recibidos, y el error solo
 * en los fallos. Nunca contenido de la persona.
 *
 * Persiste en la tabla `network_audit` del DDL unificado
 * (databaseManager), podada a 500 en cada append, con las
 * escrituras serializadas y fire-and-forget: un fallo del
 * almacén nunca rompe la operación auditada. `hydrate()`
 * trae las sesiones anteriores una sola vez. El borrado
 * total destruye la base entera, y el registro muere con
 * ella, sin gancho propio.
 *
 * Divergencias con el móvil, medidas y nombradas (prep
 * D-8 §1.2 y enmienda §1.4):
 * - Sin `onEntry`: en el móvil la tarjeta vive en el mismo
 *   proceso y se refresca por suscripción; en PC vive en el
 *   renderizador y lee por el canal `nido:network-log`, así
 *   que el almacén nace con `log`, `hydrate`, `list` y
 *   `clear`, y la tarjeta pide su foto al enseñarse y al
 *   recuperar el foco.
 * - Un séptimo tipo, `update_check`, solo de PC: la
 *   comprobación de actualizaciones del botón de Acerca de
 *   es una ruta de egreso que el móvil no tiene (su
 *   actualización llega por su canal de distribución). La
 *   entrada usa la misma forma cerrada, sin un campo nuevo;
 *   sin fuente de actualización, su destino es la cadena
 *   vacía: la tarjeta enseña que se comprobó y que no fue
 *   a ningún sitio.
 * - Los tipos P2P de la letra (`lan_connect`, `bt_connect`,
 *   `discovery`) se aceptan y se pintan, pero la v1 de PC
 *   no trae transporte P2P vivo que los produzca: nacen
 *   sin productor, declarados, como en el móvil nacieron
 *   antes que su transporte.
 */

import { getDatabase, writeTransaction } from "../security/databaseManager.js";

export type NetworkEventKind =
  | "download_start"
  | "download_complete"
  | "download_failed"
  | "lan_connect"
  | "bt_connect"
  | "discovery"
  | "update_check"
  | "local_api_on"
  | "local_api_off";

export interface NetworkAuditEntry {
  /** Hora ISO del evento. */
  ts: string;
  kind: NetworkEventKind;
  /** Host + ruta, p. ej. "huggingface.co/…/model.gguf"; "" cuando no hubo destino (la comprobación sin fuente). */
  endpoint: string;
  /** Id del activo del catálogo ("" si no es un activo del catálogo). */
  assetId: string;
  bytesExpected: number;
  bytesReceived: number;
  /** Solo en los fallos. */
  error?: string;
}

/** Deja una dirección en host + ruta: la query y el fragmento nunca llegan al registro. */
export function sanitizeEndpoint(url: string): string {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname}`;
  } catch {
    return "(invalid-url)";
  }
}

export const MAX_NETWORK_ENTRIES = 500;

const KINDS: ReadonlySet<string> = new Set([
  "download_start",
  "download_complete",
  "download_failed",
  "lan_connect",
  "bt_connect",
  "discovery",
  "update_check",
  "local_api_on",
  "local_api_off",
]);

/**
 * Una fila guardada solo se enseña si conserva la forma de
 * una entrada: tipo desconocido o fila corrupta se descarta
 * sin romper la lista. Los bytes no finitos caen a 0 y el
 * error solo viaja si es cadena. El destino vacío es un
 * valor (la comprobación sin fuente), no pasa por el
 * saneado: «(invalid-url)» es para direcciones que existen
 * y no casan.
 */
export function parseStoredEntry(raw: string): NetworkAuditEntry | null {
  try {
    const e = JSON.parse(raw) as Record<string, unknown> | null;
    if (!e || typeof e !== "object") return null;
    if (typeof e.ts !== "string" || typeof e.kind !== "string" || !KINDS.has(e.kind)) return null;
    if (typeof e.endpoint !== "string") return null;
    return {
      ts: e.ts,
      kind: e.kind as NetworkEventKind,
      endpoint: e.endpoint,
      assetId: typeof e.assetId === "string" ? e.assetId : "",
      bytesExpected: Number.isFinite(e.bytesExpected) ? (e.bytesExpected as number) : 0,
      bytesReceived: Number.isFinite(e.bytesReceived) ? (e.bytesReceived as number) : 0,
      ...(typeof e.error === "string" ? { error: e.error } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * Dónde viven las entradas entre sesiones. El almacén por
 * defecto es la base cifrada unificada; las baterías
 * inyectan el suyo.
 */
export interface NetworkAuditStore {
  append(entry: NetworkAuditEntry): Promise<void>;
  /** Entradas con ts estrictamente anterior a `beforeIso`, de la más vieja a la más nueva, hasta `limit`. */
  loadBefore(beforeIso: string, limit: number): Promise<NetworkAuditEntry[]>;
  clear(): Promise<void>;
}

/** El almacén de la base cifrada unificada (la tabla la declara su DDL). */
export const databaseNetworkAuditStore: NetworkAuditStore = {
  async append(entry) {
    await writeTransaction(async (db) => {
      await db.runAsync("INSERT INTO network_audit (ts, entry) VALUES (?, ?)", [
        entry.ts,
        JSON.stringify(entry),
      ]);
      await db.runAsync(
        `DELETE FROM network_audit WHERE id NOT IN
           (SELECT id FROM network_audit ORDER BY id DESC LIMIT ?)`,
        [MAX_NETWORK_ENTRIES],
      );
    });
  },
  async loadBefore(beforeIso, limit) {
    const db = await getDatabase();
    const rows = await db.getAllAsync<{ entry: string }>(
      "SELECT entry FROM network_audit WHERE ts < ? ORDER BY id DESC LIMIT ?",
      [beforeIso, limit],
    );
    return rows
      .map((r) => parseStoredEntry(r.entry))
      .filter((e): e is NetworkAuditEntry => e !== null)
      .reverse();
  },
  async clear() {
    await writeTransaction(async (db) => {
      await db.runAsync("DELETE FROM network_audit");
    });
  },
};

export class NetworkAudit {
  private entries: NetworkAuditEntry[] = [];
  private store: NetworkAuditStore = databaseNetworkAuditStore;
  /** Todo lo registrado en este proceso lleva ts >= sessionStart. */
  private sessionStart = new Date().toISOString();
  private hydrated: Promise<void> | null = null;
  /** Las escrituras van una tras otra, en orden. */
  private writes: Promise<void> = Promise.resolve();

  log(entry: Omit<NetworkAuditEntry, "ts">): NetworkAuditEntry {
    const full: NetworkAuditEntry = { ...entry, ts: new Date().toISOString() };
    this.entries.push(full);
    if (this.entries.length > MAX_NETWORK_ENTRIES) {
      this.entries.splice(0, this.entries.length - MAX_NETWORK_ENTRIES);
    }
    const store = this.store;
    this.writes = this.writes
      .then(() => store.append(full))
      .catch(() => {
        // Best-effort: el registro en memoria lo enseña esta
        // sesión, y la operación auditada no se entera.
      });
    return full;
  }

  /**
   * Trae las entradas de sesiones anteriores (una sola
   * vez). Seguro de llamar muchas veces; nunca lanza.
   */
  hydrate(): Promise<void> {
    if (!this.hydrated) {
      const store = this.store;
      this.hydrated = store
        .loadBefore(this.sessionStart, MAX_NETWORK_ENTRIES)
        .then((older) => {
          if (older.length === 0) return;
          this.entries = [...older, ...this.entries].slice(-MAX_NETWORK_ENTRIES);
        })
        .catch(() => {
          // Sin base (arranque temprano, bóveda cerrada):
          // lo de esta sesión se sigue enseñando.
        });
    }
    return this.hydrated;
  }

  /** La más reciente primero. */
  list(): NetworkAuditEntry[] {
    return [...this.entries].reverse();
  }

  /** Vacía la memoria y la tabla. */
  clear(): Promise<void> {
    this.entries = [];
    const store = this.store;
    this.writes = this.writes.then(() => store.clear()).catch(() => {});
    return this.writes;
  }

  /** Espera a las escrituras pendientes (baterías y el flujo de borrado). */
  flush(): Promise<void> {
    return this.writes;
  }

  /** Solo baterías: un registro nuevo sobre el almacén dado. */
  _resetForTests(store: NetworkAuditStore, sessionStartIso?: string): void {
    this.entries = [];
    this.store = store;
    this.sessionStart = sessionStartIso ?? new Date().toISOString();
    this.hydrated = null;
    this.writes = Promise.resolve();
  }

  /** Cierto si el app no ha hecho ninguna petición de red en esta sesión. */
  isPristine(): boolean {
    return this.entries.length === 0;
  }
}

/** El singleton: el único registro de red del proceso. */
export const networkAudit = new NetworkAudit();
