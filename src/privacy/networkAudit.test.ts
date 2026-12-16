/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Batería A de la tanda D-8: el almacén del registro de red
 * (`src/privacy/networkAudit.ts`), porte del almacén vivo
 * del móvil sobre la base cifrada unificada de PC. +17
 * casos (14R/3V) según la fórmula de la prep y su enmienda:
 * A1–A13 y A17 nacen con la pieza (el almacén no existía);
 * A4 cobra los siete tipos tras la enmienda (los seis de la
 * letra más `update_check`, solo de PC); A14–A16 son las
 * guardas de la postura que ya vive (la promesa de
 * nunca-contenido de la letra, el borrado total que se
 * lleva la base entera y el fallo cerrado sin clave).
 *
 * Los casos de disco corren sobre la base cifrada real del
 * arnés (directorio temporal y proveedor de DEK de
 * batería, la forma de databaseManager.e2.test.ts); los de
 * forma, sobre un almacén inyectado que guarda las filas
 * crudas y las lee por el mismo `parseStoredEntry` que el
 * almacén de la base.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { setAppStoreDekProvider, setAppStoreDir } from "../security/appStore.js";
import { closeDatabase, getDatabase, wipeDatabase } from "../security/databaseManager.js";
import {
  NetworkAudit,
  databaseNetworkAuditStore,
  parseStoredEntry,
  sanitizeEndpoint,
  type NetworkAuditEntry,
  type NetworkAuditStore,
} from "./networkAudit.js";
const localeBody = (lang: string): string =>
  (JSON.parse(
    readFileSync(new URL(`../i18n/locales/${lang}.json`, import.meta.url), "utf8"),
  ) as { networkLog: { body: string } }).networkLog.body;
const es = { networkLog: { body: localeBody("es") } };
const en = { networkLog: { body: localeBody("en") } };
const pt = { networkLog: { body: localeBody("pt") } };

const KEY = randomBytes(32);

/** Un almacén de filas crudas: la lectura pasa por el parse de la casa, como el de la base. */
function rawStore(initial: string[] = []): NetworkAuditStore & { rows: string[]; attempts: string[] } {
  const rows = [...initial];
  const attempts: string[] = [];
  return {
    rows,
    attempts,
    async append(entry) {
      attempts.push(entry.assetId);
      rows.push(JSON.stringify(entry));
    },
    async loadBefore(beforeIso, limit) {
      return rows
        .map((r) => parseStoredEntry(r))
        .filter((e): e is NetworkAuditEntry => e !== null)
        .filter((e) => e.ts < beforeIso)
        .slice(-limit);
    },
    async clear() {
      rows.length = 0;
    },
  };
}

function freshAudit(store: NetworkAuditStore, sessionStartIso?: string): NetworkAudit {
  const audit = new NetworkAudit();
  audit._resetForTests(store, sessionStartIso);
  return audit;
}

const baseEntry = {
  kind: "download_start" as const,
  endpoint: "huggingface.co/modelo/model.gguf",
  assetId: "modelo-1",
  bytesExpected: 1000,
  bytesReceived: 0,
};

describe("A · el almacén del registro de red", () => {
  it("A1 (R) · log sella su ts y la entrada queda con los campos de la forma; list() la devuelve primera", async () => {
    const audit = freshAudit(rawStore());
    const before = new Date().toISOString();
    const logged = audit.log({ ...baseEntry });
    expect(typeof logged.ts).toBe("string");
    expect(logged.ts >= before).toBe(true);
    expect(logged).toMatchObject({ ...baseEntry });
    audit.log({ ...baseEntry, kind: "download_complete", assetId: "modelo-2", bytesReceived: 1000 });
    const list = audit.list();
    expect(list.length).toBe(2);
    expect(list[0].assetId).toBe("modelo-2");
    expect(list[1].assetId).toBe("modelo-1");
    await audit.flush();
  });

  it("A2 (R) · sanitizeEndpoint deja host + ruta: la query y el fragmento nunca llegan al registro", () => {
    expect(
      sanitizeEndpoint("https://huggingface.co/org/modelo/resolve/main/m.gguf?token=SECRETO&x=1#frag"),
    ).toBe("huggingface.co/org/modelo/resolve/main/m.gguf");
  });

  it("A3 (R) · sanitizeEndpoint con una dirección inválida devuelve «(invalid-url)»", () => {
    expect(sanitizeEndpoint("no es una url")).toBe("(invalid-url)");
    expect(sanitizeEndpoint("")).toBe("(invalid-url)");
  });

  it("A4 (R) · los nueve tipos de la letra de PC se aceptan y se listan con su kind entero", async () => {
    const audit = freshAudit(rawStore());
    const kinds = [
      "download_start",
      "download_complete",
      "download_failed",
      "lan_connect",
      "bt_connect",
      "discovery",
      "update_check",
      "local_api_on",
      "local_api_off",
    ] as const;
    for (const kind of kinds) {
      audit.log({ ...baseEntry, kind, assetId: `a-${kind}` });
    }
    await audit.flush();
    expect(audit.list().map((e) => e.kind).sort()).toEqual([...kinds].sort());
  });

  it("A5 (R) · una fila guardada con un tipo desconocido se descarta al leer y la lista sigue", async () => {
    const good = JSON.stringify({ ...baseEntry, ts: "2026-01-01T00:00:00.000Z", kind: "download_complete" });
    const bad = JSON.stringify({ ...baseEntry, ts: "2026-01-01T00:00:01.000Z", kind: "telemetry_ping" });
    const audit = freshAudit(rawStore([bad, good]), "2026-06-01T00:00:00.000Z");
    await audit.hydrate();
    expect(audit.list().map((e) => e.kind)).toEqual(["download_complete"]);
  });

  it("A6 (R) · una fila corrupta se descarta sin romper la lista; los bytes no finitos caen a 0 y el error solo viaja si es cadena", async () => {
    const corrupt = "{json roto";
    const wrongTypes = JSON.stringify({
      ts: "2026-01-01T00:00:00.000Z",
      kind: "download_failed",
      endpoint: "huggingface.co/x",
      assetId: 42,
      bytesExpected: "mil",
      bytesReceived: null,
      error: 123,
    });
    const audit = freshAudit(rawStore([corrupt, wrongTypes]), "2026-06-01T00:00:00.000Z");
    await audit.hydrate();
    const list = audit.list();
    expect(list.length).toBe(1);
    expect(list[0]).toMatchObject({
      kind: "download_failed",
      assetId: "",
      bytesExpected: 0,
      bytesReceived: 0,
    });
    expect(list[0].error).toBeUndefined();
  });

  it("A7 (R) · el tope en memoria: 501 entradas dejan 500 y sale la más vieja", async () => {
    const audit = freshAudit(rawStore());
    for (let i = 0; i < 501; i++) {
      audit.log({ ...baseEntry, assetId: `e${i}` });
    }
    await audit.flush();
    const list = audit.list();
    expect(list.length).toBe(500);
    expect(list.some((e) => e.assetId === "e0")).toBe(false);
    expect(list[0].assetId).toBe("e500");
  });

  it("A9 (R) · hydrate trae las entradas de sesiones anteriores una sola vez, antes de las de la sesión; la segunda llamada no duplica", async () => {
    const older = JSON.stringify({
      ...baseEntry,
      ts: "2026-01-01T00:00:00.000Z",
      kind: "download_complete",
      assetId: "vieja",
    });
    const audit = freshAudit(rawStore([older]), "2026-06-01T00:00:00.000Z");
    audit.log({ ...baseEntry, assetId: "de-la-sesion" });
    await audit.hydrate();
    await audit.hydrate();
    const list = audit.list();
    expect(list.length).toBe(2);
    expect(list[0].assetId).toBe("de-la-sesion");
    expect(list[1].assetId).toBe("vieja");
  });

  it("A10 (R) · hydrate con la base caída no lanza: la sesión lista lo suyo", async () => {
    const down: NetworkAuditStore = {
      append: async () => {},
      loadBefore: async () => {
        throw new Error("base caída");
      },
      clear: async () => {},
    };
    const audit = freshAudit(down);
    audit.log({ ...baseEntry });
    await expect(audit.hydrate()).resolves.toBeUndefined();
    expect(audit.list().length).toBe(1);
  });

  it("A11 (R) · un append que rechaza no se propaga: log devuelve la entrada, la operación no se entera y las escrituras conservan su orden", async () => {
    const attempts: string[] = [];
    const rejecting: NetworkAuditStore = {
      append: async (entry) => {
        attempts.push(entry.assetId);
        if (entry.assetId === "segunda") throw new Error("rechazado");
      },
      loadBefore: async () => [],
      clear: async () => {},
    };
    const audit = freshAudit(rejecting);
    const first = audit.log({ ...baseEntry, assetId: "primera" });
    audit.log({ ...baseEntry, assetId: "segunda" });
    audit.log({ ...baseEntry, assetId: "tercera" });
    expect(first.assetId).toBe("primera");
    await expect(audit.flush()).resolves.toBeUndefined();
    expect(attempts).toEqual(["primera", "segunda", "tercera"]);
    expect(audit.list().length).toBe(3);
  });

  it("A12 (R) · clear() vacía la memoria y la tabla", async () => {
    const store = rawStore();
    const audit = freshAudit(store);
    audit.log({ ...baseEntry });
    audit.log({ ...baseEntry, assetId: "otra" });
    await audit.flush();
    expect(store.rows.length).toBe(2);
    await audit.clear();
    expect(audit.list()).toEqual([]);
    expect(store.rows.length).toBe(0);
  });

  it("A14 (V) · la invariante de nunca-contenido: la forma servida no admite texto libre de la persona y la letra lo promete en los tres idiomas", () => {
    const withExtras = JSON.stringify({
      ...baseEntry,
      ts: "2026-01-01T00:00:00.000Z",
      content: "lo que la persona escribió en su chat",
      note: "una nota libre",
      prompt: "su pregunta entera",
    });
    const parsed = parseStoredEntry(withExtras);
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed!).sort()).toEqual(
      ["assetId", "bytesExpected", "bytesReceived", "endpoint", "kind", "ts"].sort(),
    );
    expect(es.networkLog.body).toContain("nunca contienen tu contenido");
    expect(en.networkLog.body).toContain("never contain your content");
    expect(pt.networkLog.body).toContain("nunca contêm seu conteúdo");
  });

  it("A17 (R) · una fila update_check con destino vacío sobrevive a parseStoredEntry con su tipo entero, y sus bytes no finitos caen a 0", () => {
    const parsed = parseStoredEntry(
      JSON.stringify({
        ts: "2026-01-01T00:00:00.000Z",
        kind: "update_check",
        endpoint: "",
        assetId: "",
        bytesExpected: "x",
        bytesReceived: null,
      }),
    );
    expect(parsed).toMatchObject({ kind: "update_check", endpoint: "", bytesExpected: 0, bytesReceived: 0 });
  });

  describe("sobre la base cifrada real", () => {
    let dir: string;

    beforeEach(async () => {
      await closeDatabase();
      dir = mkdtempSync(join(tmpdir(), "nido-netaudit-"));
      setAppStoreDir(dir);
      setAppStoreDekProvider(() => Buffer.from(KEY));
    });

    afterEach(async () => {
      await closeDatabase();
      setAppStoreDekProvider(null);
      setAppStoreDir(null);
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    });

    it("A8 (R) · el tope en disco: el append persiste y poda la tabla a 500 contra el almacén real", async () => {
      const audit = freshAudit(databaseNetworkAuditStore);
      for (let i = 0; i < 501; i++) {
        audit.log({ ...baseEntry, assetId: `d${i}` });
      }
      await audit.flush();
      const db = await getDatabase();
      const rows = await db.getAllAsync<{ n: number }>("SELECT COUNT(*) AS n FROM network_audit");
      expect(rows[0].n).toBe(500);
    }, 60_000);

    it("A13 (R) · lo persistido sobrevive a una reapertura: una instancia nueva rehidrata entero lo que la anterior escribió", async () => {
      const first = freshAudit(databaseNetworkAuditStore);
      first.log({ ...baseEntry, assetId: "persistida-1" });
      first.log({ ...baseEntry, kind: "download_complete", assetId: "persistida-2", bytesReceived: 1000 });
      await first.flush();
      const second = freshAudit(databaseNetworkAuditStore, "2999-01-01T00:00:00.000Z");
      await second.hydrate();
      expect(second.list().map((e) => e.assetId)).toEqual(["persistida-2", "persistida-1"]);
    });

    it("A15 (V) · el borrado total se lleva el registro: tras wipeDatabase, la instancia nueva nace con la lista vacía", async () => {
      const audit = freshAudit(databaseNetworkAuditStore);
      audit.log({ ...baseEntry });
      await audit.flush();
      await wipeDatabase();
      const reborn = freshAudit(databaseNetworkAuditStore, "2999-01-01T00:00:00.000Z");
      await reborn.hydrate();
      expect(reborn.list()).toEqual([]);
    });

    it("A16 (V) · sin base disponible (bóveda cerrada) el append no escribe en claro ni crea fichero alguno: la entrada vive solo en la memoria de la sesión", async () => {
      setAppStoreDekProvider(null);
      const audit = freshAudit(databaseNetworkAuditStore);
      const logged = audit.log({ ...baseEntry });
      await audit.flush();
      expect(logged.assetId).toBe("modelo-1");
      expect(audit.list().length).toBe(1);
      expect(existsSync(join(dir, "nido_memory.db"))).toBe(false);
    });
  });
});
