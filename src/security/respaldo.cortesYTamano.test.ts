/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Escudo de S-04, S-05, N-07 y F6-3 en PC (auditoría de las dos NIDO,
 * 2026-12-21): restaurar un respaldo no pierde las últimas escrituras si el
 * proceso muere entre dos renombrados, no deja la app parada si muere
 * limpiando, no exige cargar gigas en memoria y dice antes que no cabe.
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  openSync,
  closeSync,
  ftruncateSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from "vitest";
import {
  BackupNoSpaceError,
  RESTORE_JOURNAL_FILE,
  assertFreeSpace,
  createBackup,
  openBackupContainer,
  readBackupContainer,
  recoverPendingRestore,
  restoreBackup,
} from "./backup.js";
import { PasswordCustodyProvider, initializeVault } from "./keyVault.js";
import { openSecureDatabase } from "./secureDatabase.js";
import { VaultSession } from "./vaultSession.js";

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const HEAVY = 180_000;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "nido-cortes-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const at = (name: string) => path.join(dir, name);
const BAK = ".pre-restore-bak";

/** El estado del disco justo antes de la muerte, con su diario. */
function diario(original: Buffer): void {
  writeFileSync(
    at(RESTORE_JOURNAL_FILE),
    JSON.stringify({
      stamp: "x",
      entries: [{ path: "a.db", hadOriginal: true, sha256: sha(original) }],
      hadBlob: false,
      blobSha256: null,
    }),
  );
}

describe("S-04 · la muerte entre dos renombrados no cuesta las últimas escrituras", () => {
  const ORIGINAL = Buffer.from("PRINCIPAL-ORIGINAL");
  const COLA = Buffer.from("COLA-DEL-WAL");

  it("con el -wal ya apartado y la principal en su sitio, el -wal vuelve", async () => {
    writeFileSync(at("a.db"), ORIGINAL);
    writeFileSync(at(`a.db-wal${BAK}`), COLA);
    diario(ORIGINAL);
    expect(await recoverPendingRestore({ dir, vaultDir: dir })).toBe("recovered");
    expect(readFileSync(at("a.db-wal"))).toEqual(COLA);
    expect(readFileSync(at("a.db"))).toEqual(ORIGINAL);
    expect(readdirSync(dir).sort()).toEqual(["a.db", "a.db-wal"]);
  });

  it("con la principal ya sustituida, vuelven las dos", async () => {
    writeFileSync(at("a.db"), "RESTAURADA");
    writeFileSync(at("a.db-shm"), "de la restaurada");
    writeFileSync(at(`a.db${BAK}`), ORIGINAL);
    writeFileSync(at(`a.db-wal${BAK}`), COLA);
    diario(ORIGINAL);
    await recoverPendingRestore({ dir, vaultDir: dir });
    expect(readFileSync(at("a.db"))).toEqual(ORIGINAL);
    expect(readFileSync(at("a.db-wal"))).toEqual(COLA);
    expect(existsSync(at("a.db-shm"))).toBe(false);
  });

  it("si la propia recuperación muere tras reponer la principal, la siguiente termina el trabajo", async () => {
    writeFileSync(at("a.db"), ORIGINAL); // ya repuesta
    writeFileSync(at(`a.db-wal${BAK}`), COLA); // aún no
    diario(ORIGINAL);
    await recoverPendingRestore({ dir, vaultDir: dir });
    await recoverPendingRestore({ dir, vaultDir: dir });
    expect(readFileSync(at("a.db-wal"))).toEqual(COLA);
  });
});

describe("restauración entera sobre bases reales", () => {
  const PASS = "contrasena de la boveda";
  const PASS_BK = "contrasena del respaldo";
  let origen: string;
  let session: VaultSession;
  let bk: string;

  beforeAll(async () => {
    origen = mkdtempSync(path.join(os.tmpdir(), "nido-cortes-o-"));
    await initializeVault(origen, new PasswordCustodyProvider(PASS));
    session = await VaultSession.unlock(origen, [new PasswordCustodyProvider(PASS)]);
    const db = openSecureDatabase(path.join(origen, "nido.db"), session.dek);
    db.exec("CREATE TABLE t (v TEXT NOT NULL)");
    for (let i = 0; i < 2000; i++) db.prepare("INSERT INTO t VALUES (?)").run(`fila ${i} ${"x".repeat(200)}`);
    db.close();
    bk = path.join(origen, "tramos.nidobak");
    await createBackup({ dir: origen, dbNames: ["nido.db"], session, destPath: bk, backupPassword: PASS_BK, streamMinBytes: 1 });
  }, HEAVY);
  afterAll(() => {
    session.lock();
    rmSync(origen, { recursive: true, force: true });
  });

  const restaurar = (extra: Partial<Parameters<typeof restoreBackup>[0]> = {}) =>
    restoreBackup({
      srcPath: bk,
      dir,
      vaultDir: dir,
      providers: [new PasswordCustodyProvider(PASS)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
      ...extra,
    });

  it("S-05: copiado por tramos, el respaldo lleva los mismos bytes y se restaura", async () => {
    const { payloads } = readBackupContainer(bk);
    expect(payloads.get("nido.db")!.equals(readFileSync(path.join(origen, "nido.db")))).toBe(true);
    await restaurar();
    const db = openSecureDatabase(at("nido.db"), session.dek);
    expect(db.prepare("SELECT count(*) AS n FROM t").get()).toEqual({ n: 2000 });
    db.close();
    expect(readdirSync(dir).filter((n) => n.includes(BAK) || n.includes("tmp"))).toEqual([]);
  }, HEAVY);

  it("N-07: los restos de una restauración ya comprometida no se cuelan en la siguiente ni la paran", async () => {
    writeFileSync(at(`nido.db-wal${BAK}`), "resto viejo");
    expect(await recoverPendingRestore({ dir, vaultDir: dir })).toBe("none");
    await restaurar();
    expect(existsSync(at("nido.db-wal"))).toBe(false);
    expect(existsSync(at(`nido.db-wal${BAK}`))).toBe(false);
  }, HEAVY);

  it("N-07: el diario se borra antes que los respaldos que nombra", () => {
    const src = readFileSync("src/security/backup.ts", "utf8");
    const commit = src.slice(src.indexOf("Punto de compromiso (H-10)"));
    expect(commit.indexOf("rmSync(journalPath")).toBeLessThan(commit.indexOf("sidecars.map((sc) => sc.bak)"));
  });

  it("F6-3: si no cabe, lo dice antes de tocar nada", async () => {
    writeFileSync(at("testigo"), "intacto");
    await expect(restaurar({ freeBytes: () => 1024 })).rejects.toThrow(BackupNoSpaceError);
    expect(readdirSync(dir)).toEqual(["testigo"]);
  }, HEAVY);
});

describe("S-05 · más de 2 GiB", () => {
  it("un contenedor así se lee; antes Node se negaba y el respaldo quedaba inservible", () => {
    const f = at("grande.nidobak");
    const header = Buffer.from(
      JSON.stringify({
        format: "nido-pc-backup",
        version: 1,
        createdAt: "2026-12-21T00:00:00.000Z",
        app: "nido-pc",
        databaseKeyHex: "ab".repeat(32),
        entries: [{ path: "a.db", bytes: 3 * 2 ** 30, sha256: "00".repeat(32), sha256Kind: "bytes" }],
      }),
    );
    const len = Buffer.alloc(4);
    len.writeUInt32LE(header.length, 0);
    const fd = openSync(f, "w");
    writeSync(fd, Buffer.concat([Buffer.from("NID1"), len, header]));
    ftruncateSync(fd, 2 ** 31 + 4096); // hueco: no escribe dos gigas
    closeSync(fd);
    expect(() => openBackupContainer(f)).toThrow(/truncado en a\.db/);
  });

  it("el espacio: un sistema que no sabe decirlo no inventa un rechazo", () => {
    expect(() => assertFreeSpace(dir, 10, () => { throw new Error("sin statfs"); })).not.toThrow();
    expect(() => assertFreeSpace(dir, 10, () => 0)).toThrow(BackupNoSpaceError);
  });
});
