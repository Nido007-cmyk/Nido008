/**
 * Batería del paso 5 de E2 (respaldo y restauración): el T-3 DE
 * RESTAURACIÓN de la etapa (restaurar un respaldo en otro directorio y
 * abrir los datos con la custodia local), la puerta de bóveda (B-3 del
 * diseño: sin desbloqueo no hay respaldo), la normalización de la clave
 * (B-1/B-2 en su forma de esta casa: huella y versión) y el aviso previo.
 */

import { createCipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import {
  canonicalEntryPath,
  BackupError,
  BackupTooNewError,
  backupCreationNoticeText,
  backupHeaderContext,
  type BackupManifest,
  createBackup,
  legacyBackupWarningText,
  normalizeBackupKey,
  readBackupContainer,
  restoreBackup,
  restoreNoticeText,
  unwrapBackupKey,
} from "./backup.js";
import {
  PasswordCustodyProvider,
  SCRYPT_MAXMEM,
  initializeVault,
  unlockVaultWith,
  vaultBlobPath,
  type WrappedBlob,
} from "./keyVault.js";
import { formatMarkerPath } from "./formatMarker.js";
import { openSecureDatabase } from "./secureDatabase.js";
import { VaultSession } from "./vaultSession.js";


/**
 * CPC-1 (sitio 3): el hex de la DEK para fabricar contenedores v1 de
 * prueba vive aquí, en la batería. La función de producción que lo
 * exportaba se retiró: no tenía ningún llamador vivo (la lectura v1
 * usa normalizeBackupKey, no esta forma).
 */
function dekHexDePrueba(dek: Buffer): string {
  if (dek.length !== 32) throw new Error("la DEK de prueba debe ser de 32 bytes");
  return dek.toString("hex");
}

const HEAVY = { timeout: 180_000 };
const HEAVY_MS = 180_000; // Los hooks toman el timeout como número.
const PASS_A = "contrasena-del-origen · prueba";
const PASS_B = "contrasena-del-destino · prueba distinta";
const PASS_BK = "contrasena-del-respaldo · prueba";
const CANARIO_ORIGEN = "CANARIO-RESPALDO-91c2::dato que viaja en el respaldo";
const DATO_DESTINO = "dato propio del destino que la restauración sustituye";
const DB = "nido.db";

let dirA: string;
let dirB: string;
let backupPath: string;
let sessionA: VaultSession;
let dekA: Buffer;

beforeAll(async () => {
  dirA = await mkdtemp(path.join(os.tmpdir(), "nido-e2-bk-a-"));
  dirB = await mkdtemp(path.join(os.tmpdir(), "nido-e2-bk-b-"));
  backupPath = path.join(dirA, "respaldo.nidobak");
  // Origen: bóveda + base con el canario.
  await initializeVault(dirA, new PasswordCustodyProvider(PASS_A));
  sessionA = await VaultSession.unlock(dirA, [new PasswordCustodyProvider(PASS_A)]);
  dekA = Buffer.from(sessionA.dek);
  const db = openSecureDatabase(path.join(dirA, DB), sessionA.dek);
  db.exec("CREATE TABLE t (v TEXT NOT NULL)");
  db.prepare("INSERT INTO t VALUES (?)").run(CANARIO_ORIGEN);
  db.close();
  // Destino: bóveda propia (otra contraseña) y su propio dato.
  await initializeVault(dirB, new PasswordCustodyProvider(PASS_B));
  const sessionB = await VaultSession.unlock(dirB, [new PasswordCustodyProvider(PASS_B)]);
  const dbB = openSecureDatabase(path.join(dirB, DB), sessionB.dek);
  dbB.exec("CREATE TABLE t (v TEXT NOT NULL)");
  dbB.prepare("INSERT INTO t VALUES (?)").run(DATO_DESTINO);
  dbB.close();
  sessionB.lock();
}, HEAVY_MS);

afterAll(async () => {
  sessionA.lock();
  await rm(dirA, { recursive: true, force: true });
  await rm(dirB, { recursive: true, force: true });
});

describe("puerta de bóveda y clave del respaldo", () => {
  it("sin la bóveda desbloqueada no se crea respaldo", HEAVY, async () => {
    const sessionBloqueada = await VaultSession.unlock(dirA, [new PasswordCustodyProvider(PASS_A)]);
    sessionBloqueada.lock();
    await expect(
      createBackup({ dir: dirA, dbNames: [DB], session: sessionBloqueada, destPath: backupPath, backupPassword: PASS_BK }),
    ).rejects.toThrow(BackupError);
    expect(existsSync(backupPath)).toBe(false);
  });

  it("la vía legada (formato 1): el hex en minúsculas del contenedor v1 y normalizeBackupKey lo acepta con espacios, guiones y mayúsculas", () => {
    const hex = dekHexDePrueba(dekA);
    expect(hex).toMatch(/^[0-9a-f]{64}$/);
    const conRuido = ` ${hex.toUpperCase().match(/.{1,8}/g)?.join("-")} `;
    expect(normalizeBackupKey(conRuido).equals(dekA)).toBe(true);
    expect(() => normalizeBackupKey("abcd")).toThrow(BackupError);
    expect(() => normalizeBackupKey("z".repeat(64))).toThrow(BackupError);
  });

  it("el manifiesto v3 declara sha256 sobre bytes, el marcador viaja y la DEK va envuelta (keyWrap), nunca en claro", async () => {
    const manifest = await createBackup({
      dir: dirA,
      dbNames: [DB],
      session: sessionA,
      destPath: backupPath,
      backupPassword: PASS_BK,
    });
    expect(manifest.version).toBe(3);
    expect(manifest.keyWrap.version).toBe(2);
    expect(manifest.keyWrap.provider).toBe("contrasena");
    expect(manifest.keyWrap.params).toMatchObject({ kdf: "scrypt", n: 2 ** 17, r: 8, p: 1 });
    expect("databaseKeyHex" in manifest).toBe(false);
    expect(manifest.entries.map((e) => e.path)).toEqual([DB, `${DB}.format.json`]);
    for (const e of manifest.entries) expect(e.sha256Kind).toBe("bytes");
    const { payloads } = readBackupContainer(backupPath);
    expect(payloads.get(DB)?.length).toBeGreaterThan(0);
  });
});

describe("T-3 · restauración desde el respaldo", () => {
  it("sin aceptar el aviso no se restaura nada y el destino queda intacto", HEAVY, async () => {
    await expect(
      restoreBackup({
        srcPath: backupPath,
        dir: dirB,
        vaultDir: dirB,
        providers: [new PasswordCustodyProvider(PASS_B)],
        noticeAccepted: false,
        backupPassword: PASS_BK,
      }),
    ).rejects.toThrow(BackupError);
    const { dek } = await unlockVaultWith(dirB, [new PasswordCustodyProvider(PASS_B)]);
    const db = openSecureDatabase(path.join(dirB, DB), dek);
    expect((db.prepare("SELECT v FROM t").get() as { v: string }).v).toBe(DATO_DESTINO);
    db.close();
  });

  it("restaurar trae los datos del origen y la custodia LOCAL los abre con su credencial", HEAVY, async () => {
    const sessionB = await VaultSession.unlock(dirB, [new PasswordCustodyProvider(PASS_B)]);
    const result = await restoreBackup({
      srcPath: backupPath,
      dir: dirB,
      vaultDir: dirB,
      providers: [new PasswordCustodyProvider(PASS_B)],
      session: sessionB,
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    expect(result.restored).toEqual([DB]);
    expect(result.legacyCleartextKey).toBe(false);
    // La sesión del destino adoptó la DEK restaurada (la del origen).
    expect(sessionB.dek.equals(dekA)).toBe(true);
    const db = openSecureDatabase(path.join(dirB, DB), sessionB.dek);
    expect((db.prepare("SELECT v FROM t").get() as { v: string }).v).toBe(CANARIO_ORIGEN);
    db.close();
    sessionB.lock();
    // Y la bóveda del destino, con SU contraseña, desenvuelve la DEK restaurada.
    const { dek } = await unlockVaultWith(dirB, [new PasswordCustodyProvider(PASS_B)]);
    expect(dek.equals(dekA)).toBe(true);
    // La contraseña del origen NO abre la bóveda del destino.
    await expect(unlockVaultWith(dirB, [new PasswordCustodyProvider(PASS_A)])).rejects.toThrow();
    // Sin ficheros de rollback colgando.
    expect(existsSync(path.join(dirB, `${DB}.pre-restore-bak`))).toBe(false);
  });
});

describe("integridad y versión del respaldo", () => {
  it("un byte manipulado en la carga: la huella lo caza y no se entrega nada", () => {
    const raw = Buffer.from(readFileSync(backupPath));
    raw[raw.length - 5] ^= 0xff;
    const tampered = path.join(dirA, "manipulado.nidobak");
    writeFileSync(tampered, raw);
    expect(() => readBackupContainer(tampered)).toThrow(BackupError);
  });

  it("una versión de respaldo más nueva se rechaza como tooNew, no se restaura a ciegas", () => {
    const raw = readFileSync(backupPath);
    const headerLen = raw.readUInt32LE(4);
    const manifest = JSON.parse(raw.subarray(8, 8 + headerLen).toString("utf8")) as { version: number };
    manifest.version = 99;
    const header = Buffer.from(JSON.stringify(manifest), "utf8");
    const len = Buffer.alloc(4);
    len.writeUInt32LE(header.length, 0);
    const future = path.join(dirA, "futuro.nidobak");
    writeFileSync(future, Buffer.concat([raw.subarray(0, 4), len, header, raw.subarray(8 + headerLen)]));
    expect(() => readBackupContainer(future)).toThrow(BackupTooNewError);
  });

  it("el aviso de restauración dice lo que la restauración hace, y los dos textos nuevos de A-3 van en su letra exacta", () => {
    expect(restoreNoticeText()).toContain("sustituye");
    expect(backupCreationNoticeText()).toBe(
      "Este respaldo queda cerrado con su propia contraseña de respaldo: sin ella, el fichero no se abre y los datos no se pueden recuperar. Con ella se puede restaurar todo, también si olvidas la contraseña de la bóveda: guárdala con el mismo cuidado que la de la bóveda, en un sitio seguro. NIDO no la conoce y no puede restablecerla. Quien tenga el fichero sin la contraseña no puede leer nada de lo que lleva.",
    );
    expect(legacyBackupWarningText()).toBe(
      "Este respaldo es de un formato antiguo: lleva su clave en claro dentro del fichero, así que cualquiera que lo tenga puede leer los datos que trae. Cuando termines de restaurar, crea un respaldo nuevo, que sí va cerrado con contraseña, y borra este fichero.",
    );
  });
});

describe("arreglos ATAQUE-4 · duplicados, lista blanca, rollback con sidecars, custodia verificada", () => {
  const PASS_V = "contrasena-de-la-victima · prueba";
  const extraDirs: string[] = [];

  /** Construye un contenedor LEGADO (formato 1) con entradas arbitrarias y huellas honestas. */
  function buildContainer(dest: string, keyHex: string, entries: Array<{ path: string; data: Buffer }>): void {
    const manifest = {
      format: "nido-pc-backup",
      version: 1,
      createdAt: "2026-11-16T00:00:00.000Z",
      app: "nido-pc",
      databaseKeyHex: keyHex,
      entries: entries.map((e) => ({
        path: e.path,
        bytes: e.data.length,
        sha256: createHash("sha256").update(e.data).digest("hex"),
        sha256Kind: "bytes",
      })),
    };
    const header = Buffer.from(JSON.stringify(manifest), "utf8");
    const len = Buffer.alloc(4);
    len.writeUInt32LE(header.length, 0);
    writeFileSync(dest, Buffer.concat([Buffer.from("NID1", "latin1"), len, header, ...entries.map((e) => e.data)]));
  }

  /** Una víctima fresca: bóveda propia y una base con las filas dadas. */
  async function makeVictim(rows: string[]): Promise<{ dir: string; dek: Buffer }> {
    const dir = await mkdtemp(path.join(os.tmpdir(), "nido-ataque4-bk-"));
    extraDirs.push(dir);
    await initializeVault(dir, new PasswordCustodyProvider(PASS_V));
    const s = await VaultSession.unlock(dir, [new PasswordCustodyProvider(PASS_V)]);
    const db = openSecureDatabase(path.join(dir, DB), s.dek);
    db.exec("CREATE TABLE t (v TEXT NOT NULL)");
    for (const r of rows) db.prepare("INSERT INTO t VALUES (?)").run(r);
    db.close();
    const dek = Buffer.from(s.dek);
    s.lock();
    return { dir, dek };
  }

  function rowsOf(dir: string, dek: Buffer): string[] {
    const db = openSecureDatabase(path.join(dir, DB), dek);
    const rows = db.prepare("SELECT v FROM t ORDER BY rowid").all() as Array<{ v: string }>;
    db.close();
    return rows.map((r) => r.v);
  }

  afterAll(async () => {
    for (const d of extraDirs) await rm(d, { recursive: true, force: true });
  });

  it("D-3/F-08b · un manifiesto con la base DUPLICADA se rechaza en la lectura y la víctima queda intacta", HEAVY, async () => {
    const victim = await makeVictim(["dato-victima-d3"]);
    const dbBytes = readFileSync(path.join(dirA, DB));
    const dup = path.join(victim.dir, "duplicado.nidobak");
    buildContainer(dup, dekHexDePrueba(dekA), [
      { path: DB, data: dbBytes },
      { path: DB, data: dbBytes },
    ]);
    expect(() => readBackupContainer(dup)).toThrow(BackupError);
    await expect(
      restoreBackup({ srcPath: dup, dir: victim.dir, vaultDir: victim.dir, providers: [new PasswordCustodyProvider(PASS_V)], noticeAccepted: true }),
    ).rejects.toThrow(BackupError);
    expect(rowsOf(victim.dir, victim.dek)).toEqual(["dato-victima-d3"]);
    expect(readdirSync(victim.dir).some((n) => n.includes("pre-restore-bak"))).toBe(false);
  });

  it("D-7/F-13d · una entrada staging fuera de la lista blanca se rechaza y no se planta en la víctima", HEAVY, async () => {
    const victim = await makeVictim(["dato-victima-d7"]);
    const dbBytes = readFileSync(path.join(dirA, DB));
    const forged = path.join(victim.dir, "con-staging.nidobak");
    buildContainer(forged, dekHexDePrueba(dekA), [
      { path: DB, data: dbBytes },
      { path: `${DB}.format.json`, data: readFileSync(formatMarkerPath(path.join(dirA, DB))) },
      { path: "nido-rotation-staging.json", data: dbBytes }, // Carga de base válida, nombre prohibido.
    ]);
    await expect(
      restoreBackup({ srcPath: forged, dir: victim.dir, vaultDir: victim.dir, providers: [new PasswordCustodyProvider(PASS_V)], noticeAccepted: true }),
    ).rejects.toThrow(BackupError);
    expect(existsSync(path.join(victim.dir, "nido-rotation-staging.json"))).toBe(false);
    expect(rowsOf(victim.dir, victim.dek)).toEqual(["dato-victima-d7"]);
  });

  it("D-2/F-14 · un fallo TARDE (sin proveedores) deshace la sustitución y el destino conserva hasta su fila solo-en-WAL", HEAVY, async () => {
    // Víctima con una fila consolidada y otra SOLO en su -wal.
    const srcDir = await mkdtemp(path.join(os.tmpdir(), "nido-ataque4-wal-"));
    extraDirs.push(srcDir);
    await initializeVault(srcDir, new PasswordCustodyProvider(PASS_V));
    const sV = await VaultSession.unlock(srcDir, [new PasswordCustodyProvider(PASS_V)]);
    const dekV = Buffer.from(sV.dek);
    const db = openSecureDatabase(path.join(srcDir, DB), sV.dek);
    db.exec("CREATE TABLE t (v TEXT NOT NULL)");
    db.prepare("INSERT INTO t VALUES (?)").run("fila-consolidada");
    db.pragma("wal_checkpoint(TRUNCATE)");
    db.pragma("wal_autocheckpoint = 0");
    db.prepare("INSERT INTO t VALUES (?)").run("fila-solo-en-wal");
    // Copia en caliente a un directorio limpio, SIN cerrar el handle.
    const victimDir = await mkdtemp(path.join(os.tmpdir(), "nido-ataque4-wal-dest-"));
    extraDirs.push(victimDir);
    for (const f of [DB, `${DB}-wal`, `${DB}-shm`]) copyFileSync(path.join(srcDir, f), path.join(victimDir, f));
    copyFileSync(formatMarkerPath(path.join(srcDir, DB)), formatMarkerPath(path.join(victimDir, DB)));
    copyFileSync(vaultBlobPath(srcDir), vaultBlobPath(victimDir));
    db.close();
    sV.lock();

    // La restauración sustituye y falla al final: sin proveedores no hay re-envoltura.
    await expect(
      restoreBackup({ srcPath: backupPath, dir: victimDir, vaultDir: victimDir, providers: [], noticeAccepted: true, backupPassword: PASS_BK }),
    ).rejects.toThrow(BackupError);
    // El rollback devolvió principal, -wal y bóveda: las DOS filas viven.
    const { dek } = await unlockVaultWith(victimDir, [new PasswordCustodyProvider(PASS_V)]);
    expect(dek.equals(dekV)).toBe(true);
    expect(rowsOf(victimDir, dek)).toEqual(["fila-consolidada", "fila-solo-en-wal"]);
    expect(readdirSync(victimDir).some((n) => n.includes("pre-restore-bak"))).toBe(false);
  });

  it("D-4 · un proveedor que envuelve OTRA clave en la restauración: se rechaza y la víctima queda íntegra con su bóveda buena", HEAVY, async () => {
    class ProveedorMentiroso extends PasswordCustodyProvider {
      override async wrap(): Promise<WrappedBlob> {
        return super.wrap(randomBytes(32));
      }
    }
    const victim = await makeVictim(["dato-victima-d4"]);
    await expect(
      restoreBackup({
        srcPath: backupPath,
        dir: victim.dir,
        vaultDir: victim.dir,
        providers: [new ProveedorMentiroso(PASS_V)],
        noticeAccepted: true,
        backupPassword: PASS_BK,
      }),
    ).rejects.toThrow(BackupError);
    expect(rowsOf(victim.dir, victim.dek)).toEqual(["dato-victima-d4"]);
    const { dek } = await unlockVaultWith(victim.dir, [new PasswordCustodyProvider(PASS_V)]);
    expect(dek.equals(victim.dek)).toBe(true);
  });

  it("D-9 · el resultado de una restauración buena DECLARA el nivel de custodia usado", HEAVY, async () => {
    const victim = await makeVictim(["dato-victima-d9"]);
    const result = await restoreBackup({
      srcPath: backupPath,
      dir: victim.dir,
      vaultDir: victim.dir,
      providers: [new PasswordCustodyProvider(PASS_V)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    expect(result.custodyLevel).toBe("contrasena");
    expect(result.restored).toEqual([DB]);
  });

  it("D-6 · el aviso previo nombra el límite de autenticidad del respaldo", () => {
    const aviso = restoreNoticeText();
    expect(aviso).toContain("sustituye");
    expect(aviso).toContain("bajo tu custodia");
    expect(aviso).toContain("no puede verificar quién lo creó");
  });
});

describe("A-3 · formato 2 (keyWrap) y M-3 · bases huérfanas en el destino", () => {
  const PASS_O = "contrasena-del-origen-v2 · prueba";
  const PASS_D = "contrasena-del-destino-v2 · prueba";
  const DB2 = "memoria.db";
  const CANARIO_O = "CANARIO-V2-ORIGEN::dato del origen en formato 2";
  const CANARIO_O2 = "CANARIO-V2-MEMORIA::segunda base del origen";
  const extraDirs: string[] = [];
  let dirO: string;
  let dekO: Buffer;
  let sessionO: VaultSession;
  let backupV2: string;
  let backupV2Solo: string;

  /** Envoltura construida en la batería con la derivación sellada y AES-GCM, sin pasar por el wrap() gobernado. */
  function fixtureWrap(dek: Buffer, password: string, n: number = 2 ** 17): WrappedBlob {
    const salt = randomBytes(16);
    const kek = scryptSync(password, salt, 32, { N: n, r: 8, p: 1, maxmem: SCRYPT_MAXMEM });
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", kek, nonce);
    const ct = Buffer.concat([cipher.update(dek), cipher.final()]);
    const tag = cipher.getAuthTag();
    kek.fill(0);
    return {
      version: 1,
      provider: "contrasena",
      createdAt: new Date().toISOString(),
      params: { kdf: "scrypt", n, r: 8, p: 1, salt: salt.toString("base64") },
      wrapped: Buffer.concat([nonce, ct, tag]).toString("base64"),
    };
  }

  function buildContainerV2(dest: string, keyWrap: WrappedBlob, entries: Array<{ path: string; data: Buffer }>): void {
    const manifest = {
      format: "nido-pc-backup",
      version: 2,
      createdAt: "2026-11-19T00:00:00.000Z",
      app: "nido-pc",
      keyWrap,
      entries: entries.map((e) => ({
        path: e.path,
        bytes: e.data.length,
        sha256: createHash("sha256").update(e.data).digest("hex"),
        sha256Kind: "bytes",
      })),
    };
    const header = Buffer.from(JSON.stringify(manifest), "utf8");
    const len = Buffer.alloc(4);
    len.writeUInt32LE(header.length, 0);
    writeFileSync(dest, Buffer.concat([Buffer.from("NID1", "latin1"), len, header, ...entries.map((e) => e.data)]));
  }

  function buildContainerV1(dest: string, keyHex: string, entries: Array<{ path: string; data: Buffer }>): void {
    const manifest = {
      format: "nido-pc-backup",
      version: 1,
      createdAt: "2026-11-19T00:00:00.000Z",
      app: "nido-pc",
      databaseKeyHex: keyHex,
      entries: entries.map((e) => ({
        path: e.path,
        bytes: e.data.length,
        sha256: createHash("sha256").update(e.data).digest("hex"),
        sha256Kind: "bytes",
      })),
    };
    const header = Buffer.from(JSON.stringify(manifest), "utf8");
    const len = Buffer.alloc(4);
    len.writeUInt32LE(header.length, 0);
    writeFileSync(dest, Buffer.concat([Buffer.from("NID1", "latin1"), len, header, ...entries.map((e) => e.data)]));
  }

  /** Un destino fresco: bóveda propia y las bases dadas, cada una con sus filas. */
  async function makeDest(dbs: Array<{ name: string; rows: string[] }>): Promise<{ dir: string; dek: Buffer }> {
    const dir = await mkdtemp(path.join(os.tmpdir(), "nido-a3-dest-"));
    extraDirs.push(dir);
    await initializeVault(dir, new PasswordCustodyProvider(PASS_D));
    const s = await VaultSession.unlock(dir, [new PasswordCustodyProvider(PASS_D)]);
    for (const { name, rows } of dbs) {
      const db = openSecureDatabase(path.join(dir, name), s.dek);
      db.exec("CREATE TABLE t (v TEXT NOT NULL)");
      for (const r of rows) db.prepare("INSERT INTO t VALUES (?)").run(r);
      db.close();
    }
    const dek = Buffer.from(s.dek);
    s.lock();
    return { dir, dek };
  }

  function rowsOf(dir: string, dek: Buffer, name: string = DB): string[] {
    const db = openSecureDatabase(path.join(dir, name), dek);
    const rows = db.prepare("SELECT v FROM t ORDER BY rowid").all() as Array<{ v: string }>;
    db.close();
    return rows.map((r) => r.v);
  }

  /** Huella de cada fichero del directorio: la foto para probar «intacto al byte». */
  function dirHashes(dir: string): Map<string, string> {
    const out = new Map<string, string>();
    for (const name of readdirSync(dir).sort()) {
      out.set(name, createHash("sha256").update(readFileSync(path.join(dir, name))).digest("hex"));
    }
    return out;
  }

  beforeAll(async () => {
    dirO = await mkdtemp(path.join(os.tmpdir(), "nido-a3-origen-"));
    extraDirs.push(dirO);
    await initializeVault(dirO, new PasswordCustodyProvider(PASS_O));
    sessionO = await VaultSession.unlock(dirO, [new PasswordCustodyProvider(PASS_O)]);
    dekO = Buffer.from(sessionO.dek);
    const db = openSecureDatabase(path.join(dirO, DB), sessionO.dek);
    db.exec("CREATE TABLE t (v TEXT NOT NULL)");
    db.prepare("INSERT INTO t VALUES (?)").run(CANARIO_O);
    db.close();
    const db2 = openSecureDatabase(path.join(dirO, DB2), sessionO.dek);
    db2.exec("CREATE TABLE t (v TEXT NOT NULL)");
    db2.prepare("INSERT INTO t VALUES (?)").run(CANARIO_O2);
    db2.close();
    backupV2 = path.join(dirO, "respaldo-v2.nidobak");
    await createBackup({ dir: dirO, dbNames: [DB, DB2], session: sessionO, destPath: backupV2, backupPassword: PASS_BK });
    backupV2Solo = path.join(dirO, "respaldo-v2-solo.nidobak");
    await createBackup({ dir: dirO, dbNames: [DB], session: sessionO, destPath: backupV2Solo, backupPassword: PASS_BK });
  }, HEAVY_MS);

  afterAll(async () => {
    sessionO.lock();
    for (const d of extraDirs) await rm(d, { recursive: true, force: true });
  });

  it("A-3 · sin clave en claro en ninguna forma: el contenedor entero no lleva la DEK y el keyWrap va con los parámetros sellados", () => {
    const raw = readFileSync(backupV2);
    expect(raw.includes(Buffer.from(dekO.toString("hex"), "utf8"))).toBe(false);
    expect(raw.includes(Buffer.from(dekO.toString("base64"), "utf8"))).toBe(false);
    expect(raw.includes(Buffer.from("databaseKeyHex", "utf8"))).toBe(false);
    const { manifest } = readBackupContainer(backupV2);
    if (manifest.version !== 3) throw new Error("el respaldo creado no es formato 3");
    expect(manifest.keyWrap.provider).toBe("contrasena");
    expect(manifest.keyWrap.params).toMatchObject({ kdf: "scrypt", n: 2 ** 17, r: 8, p: 1 });
    expect(Buffer.from(manifest.keyWrap.params!.salt, "base64").length).toBe(16);
  });

  it("A-3 · T-3 en v2: restaurar con la contraseña de respaldo trae los datos y declara legacyCleartextKey false", HEAVY, async () => {
    const dest = await makeDest([{ name: DB, rows: ["dato-propio-del-destino"] }]);
    const result = await restoreBackup({
      srcPath: backupV2,
      dir: dest.dir,
      vaultDir: dest.dir,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    expect(result.restored).toEqual([DB, DB2]);
    expect(result.legacyCleartextKey).toBe(false);
    const { dek } = await unlockVaultWith(dest.dir, [new PasswordCustodyProvider(PASS_D)]);
    expect(dek.equals(dekO)).toBe(true);
    expect(rowsOf(dest.dir, dek, DB)).toEqual([CANARIO_O]);
    expect(rowsOf(dest.dir, dek, DB2)).toEqual([CANARIO_O2]);
  });

  it("A-3 · contraseña de respaldo equivocada: rechaza y el destino queda intacto al byte", HEAVY, async () => {
    const dest = await makeDest([{ name: DB, rows: ["dato-que-no-se-toca"] }]);
    const antes = dirHashes(dest.dir);
    await expect(
      restoreBackup({
        srcPath: backupV2Solo,
        dir: dest.dir,
        vaultDir: dest.dir,
        providers: [new PasswordCustodyProvider(PASS_D)],
        noticeAccepted: true,
        backupPassword: "contrasena-equivocada · prueba",
      }),
    ).rejects.toThrow(BackupError);
    expect(dirHashes(dest.dir)).toEqual(antes);
    expect(rowsOf(dest.dir, dest.dek)).toEqual(["dato-que-no-se-toca"]);
  });

  it("A-3 · un v2 sin contraseña de respaldo se rechaza antes de tocar nada", HEAVY, async () => {
    const dest = await makeDest([{ name: DB, rows: ["dato-sin-tocar"] }]);
    const antes = dirHashes(dest.dir);
    await expect(
      restoreBackup({
        srcPath: backupV2Solo,
        dir: dest.dir,
        vaultDir: dest.dir,
        providers: [new PasswordCustodyProvider(PASS_D)],
        noticeAccepted: true,
      }),
    ).rejects.toThrow(BackupError);
    expect(dirHashes(dest.dir)).toEqual(antes);
  });

  it("A-3 · el ataque del fichero solo: con todo campo con forma de clave del contenedor, ninguna vía abre la base", HEAVY, async () => {
    const { manifest, payloads } = readBackupContainer(backupV2);
    if (manifest.version !== 3) throw new Error("se esperaba un manifiesto v3");
    const dir = await mkdtemp(path.join(os.tmpdir(), "nido-a3-ataque-"));
    extraDirs.push(dir);
    const dbPath = path.join(dir, DB);
    writeFileSync(dbPath, payloads.get(DB) as Buffer);
    writeFileSync(formatMarkerPath(dbPath), payloads.get(`${DB}.format.json`) as Buffer);
    // Control: con la DEK de verdad, la copia abre y trae el canario.
    expect(rowsOf(dir, dekO)).toEqual([CANARIO_O]);
    const raw = readFileSync(backupV2);
    const headerLen = raw.readUInt32LE(4);
    const candidatos: Array<[string, Buffer]> = [
      ["la envoltura cruda (sus primeros 32 bytes)", Buffer.from(manifest.keyWrap.wrapped, "base64").subarray(0, 32)],
      ["la huella de la cabecera entera", createHash("sha256").update(raw.subarray(8, 8 + headerLen)).digest()],
      ["la huella de la envoltura en base64", createHash("sha256").update(manifest.keyWrap.wrapped, "utf8").digest()],
      ["la sal de la envoltura (16 bytes)", Buffer.from(manifest.keyWrap.params!.salt, "base64")],
    ];
    for (const [nombre, candidato] of candidatos) {
      expect(() => openSecureDatabase(dbPath, candidato), nombre).toThrow();
    }
  });

  it("A-3 · el legado v1 restaura desde su cabecera y el resultado declara legacyCleartextKey true", HEAVY, async () => {
    const legado = path.join(dirO, "respaldo-v1.nidobak");
    buildContainerV1(legado, dekHexDePrueba(dekO), [
      { path: DB, data: readFileSync(path.join(dirO, DB)) },
      { path: `${DB}.format.json`, data: readFileSync(formatMarkerPath(path.join(dirO, DB))) },
    ]);
    const dest = await makeDest([{ name: DB, rows: ["dato-del-destino-legado"] }]);
    const result = await restoreBackup({
      srcPath: legado,
      dir: dest.dir,
      vaultDir: dest.dir,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
    });
    expect(result.legacyCleartextKey).toBe(true);
    expect(result.restored).toEqual([DB]);
    const { dek } = await unlockVaultWith(dest.dir, [new PasswordCustodyProvider(PASS_D)]);
    expect(rowsOf(dest.dir, dek)).toEqual([CANARIO_O]);
  });

  it("A-3 · crear sin contraseña de respaldo no crea fichero", HEAVY, async () => {
    const destPath = path.join(dirO, "sin-contrasena.nidobak");
    await expect(
      createBackup({ dir: dirO, dbNames: [DB], session: sessionO, destPath, backupPassword: "" }),
    ).rejects.toThrow(BackupError);
    expect(existsSync(destPath)).toBe(false);
  });

  it("A-3 · parámetros de derivación rebajados en el keyWrap: se rechazan en la lectura del contenedor, sin desenvolver", () => {
    const rebajado = path.join(dirO, "rebajado.nidobak");
    const { payloads } = readBackupContainer(backupV2);
    buildContainerV2(rebajado, fixtureWrap(dekO, PASS_BK, 2 ** 16), [
      { path: DB, data: payloads.get(DB) as Buffer },
      { path: `${DB}.format.json`, data: payloads.get(`${DB}.format.json`) as Buffer },
    ]);
    expect(() => readBackupContainer(rebajado)).toThrow(BackupError);
  });

  it("M-3 · una base huérfana en el destino se nombra en el rechazo y el destino queda intacto al byte", HEAVY, async () => {
    const dest = await makeDest([
      { name: DB, rows: ["dato-del-destino-m3"] },
      { name: "otra.db", rows: ["dato-huerfano"] },
    ]);
    const antes = dirHashes(dest.dir);
    const err = await restoreBackup({
      srcPath: backupV2Solo,
      dir: dest.dir,
      vaultDir: dest.dir,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BackupError);
    expect((err as Error).message).toContain("otra.db");
    expect(dirHashes(dest.dir)).toEqual(antes);
    expect(rowsOf(dest.dir, dest.dek, "otra.db")).toEqual(["dato-huerfano"]);
    expect(rowsOf(dest.dir, dest.dek, DB)).toEqual(["dato-del-destino-m3"]);
  });

  it("M-3 · control: si el destino solo guarda lo respaldado, la restauración pasa", HEAVY, async () => {
    const dest = await makeDest([{ name: DB, rows: ["dato-a-sustituir"] }]);
    const result = await restoreBackup({
      srcPath: backupV2Solo,
      dir: dest.dir,
      vaultDir: dest.dir,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    expect(result.restored).toEqual([DB]);
    const { dek } = await unlockVaultWith(dest.dir, [new PasswordCustodyProvider(PASS_D)]);
    expect(rowsOf(dest.dir, dek)).toEqual([CANARIO_O]);
  });

  it("M-3 · destino vacío (solo la bóveda): la restauración pasa y la base nace del respaldo", HEAVY, async () => {
    const dest = await makeDest([]);
    const result = await restoreBackup({
      srcPath: backupV2Solo,
      dir: dest.dir,
      vaultDir: dest.dir,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    expect(result.restored).toEqual([DB]);
    const { dek } = await unlockVaultWith(dest.dir, [new PasswordCustodyProvider(PASS_D)]);
    expect(rowsOf(dest.dir, dek)).toEqual([CANARIO_O]);
  });

  it("M-3 · todo lo gestionado del destino viaja en el respaldo: la restauración pasa y sustituye las dos bases", HEAVY, async () => {
    const dest = await makeDest([
      { name: DB, rows: ["propio-1"] },
      { name: DB2, rows: ["propio-2"] },
    ]);
    const result = await restoreBackup({
      srcPath: backupV2,
      dir: dest.dir,
      vaultDir: dest.dir,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    expect(result.restored).toEqual([DB, DB2]);
    const { dek } = await unlockVaultWith(dest.dir, [new PasswordCustodyProvider(PASS_D)]);
    expect(rowsOf(dest.dir, dek, DB)).toEqual([CANARIO_O]);
    expect(rowsOf(dest.dir, dek, DB2)).toEqual([CANARIO_O2]);
  });
});

describe("B-7 · el mínimo en el respaldo: al crearlo sí, al restaurarlo no", () => {
  const PASS_C = "contrasena-de-la-boveda-b7 · prueba";
  const PASS_E = "contrasena-del-destino-b7 · prueba";
  const CORTA = "1234567";
  const CANARIO_B7 = "CANARIO-B7::respaldo envuelto con contraseña corta";
  const extraDirs: string[] = [];

  /** Envoltura por la vía de fixture (derivación sellada + AES-GCM), sin pasar por el wrap() gobernado. */
  function fixtureWrapCorta(dek: Buffer, password: string): WrappedBlob {
    const salt = randomBytes(16);
    const kek = scryptSync(password, salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: SCRYPT_MAXMEM });
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", kek, nonce);
    const ct = Buffer.concat([cipher.update(dek), cipher.final()]);
    const tag = cipher.getAuthTag();
    kek.fill(0);
    return {
      version: 1,
      provider: "contrasena",
      createdAt: new Date().toISOString(),
      params: { kdf: "scrypt", n: 2 ** 17, r: 8, p: 1, salt: salt.toString("base64") },
      wrapped: Buffer.concat([nonce, ct, tag]).toString("base64"),
    };
  }

  afterAll(async () => {
    for (const d of extraDirs) await rm(d, { recursive: true, force: true });
  });

  it("crear un respaldo v2 con contraseña de respaldo de menos de 8 rechaza y no deja respaldo", HEAVY, async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "nido-b7-bk-"));
    extraDirs.push(dir);
    await initializeVault(dir, new PasswordCustodyProvider(PASS_C));
    const session = await VaultSession.unlock(dir, [new PasswordCustodyProvider(PASS_C)]);
    const db = openSecureDatabase(path.join(dir, DB), session.dek);
    db.exec("CREATE TABLE t (v TEXT NOT NULL)");
    db.prepare("INSERT INTO t VALUES (?)").run(CANARIO_B7);
    db.close();
    const destPath = path.join(dir, "respaldo-corto.nidobak");
    await expect(
      createBackup({ dir, dbNames: [DB], session, destPath, backupPassword: CORTA }),
    ).rejects.toThrow();
    expect(existsSync(destPath)).toBe(false);
    session.lock();
  });

  it("la restauración no examina: un v2 cuya envoltura se hizo con contraseña corta por la vía de fixture restaura con esa contraseña", HEAVY, async () => {
    // Origen: una base con su DEK, y el contenedor v2 montado a mano
    // con la envoltura hecha por fixture con la contraseña corta.
    const dirOrigen = await mkdtemp(path.join(os.tmpdir(), "nido-b7-origen-"));
    extraDirs.push(dirOrigen);
    await initializeVault(dirOrigen, new PasswordCustodyProvider(PASS_C));
    const sO = await VaultSession.unlock(dirOrigen, [new PasswordCustodyProvider(PASS_C)]);
    const dek = Buffer.from(sO.dek);
    const db = openSecureDatabase(path.join(dirOrigen, DB), sO.dek);
    db.exec("CREATE TABLE t (v TEXT NOT NULL)");
    db.prepare("INSERT INTO t VALUES (?)").run(CANARIO_B7);
    db.close();
    sO.lock();
    const entries = [
      { path: DB, data: readFileSync(path.join(dirOrigen, DB)) },
      { path: `${DB}.format.json`, data: readFileSync(formatMarkerPath(path.join(dirOrigen, DB))) },
    ];
    const manifest = {
      format: "nido-pc-backup",
      version: 2,
      createdAt: "2026-11-19T00:00:00.000Z",
      app: "nido-pc",
      keyWrap: fixtureWrapCorta(dek, CORTA),
      entries: entries.map((e) => ({
        path: e.path,
        bytes: e.data.length,
        sha256: createHash("sha256").update(e.data).digest("hex"),
        sha256Kind: "bytes",
      })),
    };
    const header = Buffer.from(JSON.stringify(manifest), "utf8");
    const len = Buffer.alloc(4);
    len.writeUInt32LE(header.length, 0);
    const container = path.join(dirOrigen, "respaldo-corto-fixture.nidobak");
    writeFileSync(container, Buffer.concat([Buffer.from("NID1", "latin1"), len, header, ...entries.map((e) => e.data)]));

    const dirDest = await mkdtemp(path.join(os.tmpdir(), "nido-b7-dest-"));
    extraDirs.push(dirDest);
    await initializeVault(dirDest, new PasswordCustodyProvider(PASS_E));
    const result = await restoreBackup({
      srcPath: container,
      dir: dirDest,
      vaultDir: dirDest,
      providers: [new PasswordCustodyProvider(PASS_E)],
      noticeAccepted: true,
      backupPassword: CORTA,
    });
    expect(result.legacyCleartextKey).toBe(false);
    const { dek: dekDest } = await unlockVaultWith(dirDest, [new PasswordCustodyProvider(PASS_E)]);
    expect(dekDest.equals(dek)).toBe(true);
    const dbR = openSecureDatabase(path.join(dirDest, DB), dekDest);
    expect((dbR.prepare("SELECT v FROM t").get() as { v: string }).v).toBe(CANARIO_B7);
    dbR.close();
  });
});

describe("Forma A · núcleo del respaldo: la pareja sobre la base (userData)", () => {
  const PASS_O = "contrasena-origen-casa · prueba";
  const PASS_D = "contrasena-destino-casa · prueba";
  const MEM = "store/nido_memory.db";
  const SEA = "store/nido_search.db";
  const KNO = "knowledge/nido_knowledge.db";
  const CAN_MEM = "CANARIO-CASA-MEMORIA::la memoria de la casa";
  const CAN_SEA = "CANARIO-CASA-BUSQUEDA::el índice de la casa";
  const CAN_KNO = "CANARIO-CASA-CONOCIMIENTO::el conocimiento de la casa";
  const extraDirs: string[] = [];

  interface Casa {
    base: string;
    vault: string;
    dek: Buffer;
  }

  /**
   * Una casa con la forma del diseño: la base (userData)
   * con vault/, store/ y knowledge/, la bóveda dentro de
   * vault/ y las bases dadas abiertas con su DEK y con
   * sus canarios dentro.
   */
  async function makeCasa(pass: string, dbs: Array<{ name: string; canario: string }>): Promise<Casa> {
    const base = await mkdtemp(path.join(os.tmpdir(), "nido-casa-"));
    extraDirs.push(base);
    const vault = path.join(base, "vault");
    mkdirSync(path.join(base, "store"), { recursive: true });
    mkdirSync(path.join(base, "knowledge"), { recursive: true });
    mkdirSync(vault, { recursive: true });
    await initializeVault(vault, new PasswordCustodyProvider(pass));
    const s = await VaultSession.unlock(vault, [new PasswordCustodyProvider(pass)]);
    for (const { name, canario } of dbs) {
      const db = openSecureDatabase(path.join(base, name), s.dek);
      db.exec("CREATE TABLE t (v TEXT NOT NULL)");
      db.prepare("INSERT INTO t VALUES (?)").run(canario);
      db.close();
    }
    const dek = Buffer.from(s.dek);
    s.lock();
    return { base, vault, dek };
  }

  function rowsOfCasa(base: string, dek: Buffer, name: string): string[] {
    const db = openSecureDatabase(path.join(base, name), dek);
    const rows = db.prepare("SELECT v FROM t ORDER BY rowid").all() as Array<{ v: string }>;
    db.close();
    return rows.map((r) => r.v);
  }

  /** Huella de cada fichero de la base y de su primer nivel: la foto para probar «intacto al byte». */
  function hashesRec(base: string): Map<string, string> {
    const out = new Map<string, string>();
    const walk = (abs: string, prefix: string) => {
      for (const dent of readdirSync(abs, { withFileTypes: true })) {
        const rel = prefix + dent.name;
        if (dent.isDirectory()) {
          if (prefix === "") walk(path.join(abs, dent.name), `${rel}/`);
        } else {
          out.set(rel, createHash("sha256").update(readFileSync(path.join(abs, dent.name))).digest("hex"));
        }
      }
    };
    walk(base, "");
    return out;
  }

  /** Constructor v1 local: los de los describes de arriba viven en su scope y no se comparten. */
  function buildContainerV1(dest: string, keyHex: string, entries: Array<{ path: string; data: Buffer }>): void {
    const manifest = {
      format: "nido-pc-backup",
      version: 1,
      createdAt: "2026-11-16T00:00:00.000Z",
      app: "nido-pc",
      databaseKeyHex: keyHex,
      entries: entries.map((e) => ({
        path: e.path,
        bytes: e.data.length,
        sha256: createHash("sha256").update(e.data).digest("hex"),
        sha256Kind: "bytes",
      })),
    };
    const header = Buffer.from(JSON.stringify(manifest), "utf8");
    const len = Buffer.alloc(4);
    len.writeUInt32LE(header.length, 0);
    writeFileSync(dest, Buffer.concat([Buffer.from("NID1", "latin1"), len, header, ...entries.map((e) => e.data)]));
  }

  afterAll(async () => {
    for (const d of extraDirs) await rm(d, { recursive: true, force: true });
  });

  it("la forma nueva restaura entera: las tres bases viajan con nombre de base y el resultado declara las rutas efectivas", HEAVY, async () => {
    const origen = await makeCasa(PASS_O, [
      { name: MEM, canario: CAN_MEM },
      { name: SEA, canario: CAN_SEA },
      { name: KNO, canario: CAN_KNO },
    ]);
    const sO = await VaultSession.unlock(origen.vault, [new PasswordCustodyProvider(PASS_O)]);
    const bk = path.join(origen.base, "casa.nidbackup");
    const manifest = await createBackup({
      dir: origen.base,
      dbNames: [MEM, SEA, KNO],
      session: sO,
      destPath: bk,
      backupPassword: PASS_BK,
    });
    sO.lock();
    expect(manifest.entries.map((e) => e.path)).toContain(MEM);
    expect(manifest.entries.map((e) => e.path)).toContain(SEA);
    expect(manifest.entries.map((e) => e.path)).toContain(KNO);
    const destino = await makeCasa(PASS_D, [{ name: MEM, canario: "dato-propio-del-destino-casa" }]);
    const result = await restoreBackup({
      srcPath: bk,
      dir: destino.base,
      vaultDir: destino.vault,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    expect(result.restored).toEqual([MEM, SEA, KNO]);
    const { dek } = await unlockVaultWith(destino.vault, [new PasswordCustodyProvider(PASS_D)]);
    expect(dek.equals(origen.dek)).toBe(true);
    expect(rowsOfCasa(destino.base, dek, MEM)).toEqual([CAN_MEM]);
    expect(rowsOfCasa(destino.base, dek, SEA)).toEqual([CAN_SEA]);
    expect(rowsOfCasa(destino.base, dek, KNO)).toEqual([CAN_KNO]);
  });

  it("auditoría n.º 3 de Claude a PC: el nombre de entrada se escribe con «/» aunque la plataforma escriba «\\»", () => {
    // En Windows, path.relative da «store\\nido_memory.db»; medido en la
    // máquina Windows de la CI, el manifiesto salía con esa grafía.
    expect(canonicalEntryPath("store\\nido_memory.db")).toBe(MEM);
    expect(canonicalEntryPath("..\\store\\nido_memory.db")).toBe("../store/nido_memory.db");
    expect(canonicalEntryPath(MEM)).toBe(MEM);
    expect(canonicalEntryPath("nido.db")).toBe("nido.db");
  });

  it("el respaldo histórico (dir = la bóveda, nombres ../…) restaura sobre la base: la propiedad del dirimen", HEAVY, async () => {
    const origen = await makeCasa(PASS_O, [
      { name: MEM, canario: CAN_MEM },
      { name: KNO, canario: CAN_KNO },
    ]);
    const sO = await VaultSession.unlock(origen.vault, [new PasswordCustodyProvider(PASS_O)]);
    const bk = path.join(origen.base, "historico.nidbackup");
    // La llamada histórica exacta de la carcasa de E11: el
    // directorio de la bóveda y los nombres relativos a ella.
    const manifest = await createBackup({
      dir: origen.vault,
      dbNames: ["../store/nido_memory.db", "../knowledge/nido_knowledge.db"],
      session: sO,
      destPath: bk,
      backupPassword: PASS_BK,
    });
    sO.lock();
    expect(manifest.entries.map((e) => e.path)).toContain("../store/nido_memory.db");
    expect(manifest.entries.map((e) => e.path)).toContain("../knowledge/nido_knowledge.db");
    const destino = await makeCasa(PASS_D, [{ name: MEM, canario: "dato-propio-del-destino-casa" }]);
    const result = await restoreBackup({
      srcPath: bk,
      dir: destino.base,
      vaultDir: destino.vault,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    expect(result.restored).toEqual([MEM, KNO]);
    const { dek } = await unlockVaultWith(destino.vault, [new PasswordCustodyProvider(PASS_D)]);
    expect(dek.equals(origen.dek)).toBe(true);
    expect(rowsOfCasa(destino.base, dek, MEM)).toEqual([CAN_MEM]);
    expect(rowsOfCasa(destino.base, dek, KNO)).toEqual([CAN_KNO]);
  });

  it("el respaldo histórico en grafía Windows (..\\store\\…) restaura igual", HEAVY, async () => {
    const origen = await makeCasa(PASS_O, [
      { name: MEM, canario: CAN_MEM },
      { name: KNO, canario: CAN_KNO },
    ]);
    const sO = await VaultSession.unlock(origen.vault, [new PasswordCustodyProvider(PASS_O)]);
    const bk = path.join(origen.base, "historico-base.nidbackup");
    await createBackup({
      dir: origen.vault,
      dbNames: ["../store/nido_memory.db", "../knowledge/nido_knowledge.db"],
      session: sO,
      destPath: bk,
      backupPassword: PASS_BK,
    });
    sO.lock();
    // El mismo contenedor con los nombres de la cabecera
    // reescritos a la grafía de Windows: las huellas son
    // sobre la carga y no cambian.
    const raw = readFileSync(bk);
    const headerLen = raw.readUInt32LE(4);
    const manifest = JSON.parse(raw.subarray(8, 8 + headerLen).toString("utf8")) as {
      entries: Array<{ path: string }>;
    };
    for (const e of manifest.entries) e.path = e.path.replaceAll("/", "\\");
    // Formato 3: la envoltura ata la cabecera (AAD), así que cambiar
    // los nombres exige re-envolver la DEK con la cabecera nueva, como
    // lo habría hecho la app al crear el respaldo con esa grafía.
    const full = manifest as unknown as BackupManifest;
    const dekBk = await unwrapBackupKey(JSON.parse(raw.subarray(8, 8 + headerLen).toString("utf8")) as BackupManifest, PASS_BK);
    full.keyWrap = await new PasswordCustodyProvider(PASS_BK).wrap(dekBk, backupHeaderContext(full));
    dekBk.fill(0);
    const header = Buffer.from(JSON.stringify(manifest), "utf8");
    const len = Buffer.alloc(4);
    len.writeUInt32LE(header.length, 0);
    const win = path.join(origen.base, "historico-win.nidbackup");
    writeFileSync(win, Buffer.concat([raw.subarray(0, 4), len, header, raw.subarray(8 + headerLen)]));
    const destino = await makeCasa(PASS_D, [{ name: MEM, canario: "dato-propio-del-destino-casa" }]);
    const result = await restoreBackup({
      srcPath: win,
      dir: destino.base,
      vaultDir: destino.vault,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    expect(result.restored).toEqual([MEM, KNO]);
    const { dek } = await unlockVaultWith(destino.vault, [new PasswordCustodyProvider(PASS_D)]);
    expect(rowsOfCasa(destino.base, dek, MEM)).toEqual([CAN_MEM]);
    expect(rowsOfCasa(destino.base, dek, KNO)).toEqual([CAN_KNO]);
  });

  it("el temporal de verificación no deja resto en la base", HEAVY, async () => {
    const origen = await makeCasa(PASS_O, [
      { name: MEM, canario: CAN_MEM },
      { name: KNO, canario: CAN_KNO },
    ]);
    const sO = await VaultSession.unlock(origen.vault, [new PasswordCustodyProvider(PASS_O)]);
    const bk = path.join(origen.base, "casa.nidbackup");
    await createBackup({
      dir: origen.base,
      dbNames: [MEM, KNO],
      session: sO,
      destPath: bk,
      backupPassword: PASS_BK,
    });
    sO.lock();
    const destino = await makeCasa(PASS_D, [{ name: MEM, canario: "dato-propio-del-destino-casa" }]);
    await restoreBackup({
      srcPath: bk,
      dir: destino.base,
      vaultDir: destino.vault,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    const resto = readdirSync(destino.base).filter((n) => n.startsWith(".restore-check-"));
    expect(resto).toEqual([]);
  });

  it("huérfana sobre la base: se nombra por su ruta (knowledge/nido_knowledge.db) y el destino queda intacto al byte", HEAVY, async () => {
    const origen = await makeCasa(PASS_O, [{ name: MEM, canario: CAN_MEM }]);
    const sO = await VaultSession.unlock(origen.vault, [new PasswordCustodyProvider(PASS_O)]);
    const bk = path.join(origen.base, "casa.nidbackup");
    await createBackup({
      dir: origen.base,
      dbNames: [MEM],
      session: sO,
      destPath: bk,
      backupPassword: PASS_BK,
    });
    sO.lock();
    const destino = await makeCasa(PASS_D, [
      { name: MEM, canario: "dato-propio-del-destino-casa" },
      { name: KNO, canario: "base-huerfana-de-la-casa" },
    ]);
    const antes = hashesRec(destino.base);
    const err = await restoreBackup({
      srcPath: bk,
      dir: destino.base,
      vaultDir: destino.vault,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BackupError);
    expect((err as Error).message).toContain(KNO);
    expect(hashesRec(destino.base)).toEqual(antes);
  });

  it("control de huérfanas sobre la base: todo lo gestionado viaja y la restauración sustituye en store/ y knowledge/", HEAVY, async () => {
    const origen = await makeCasa(PASS_O, [
      { name: MEM, canario: CAN_MEM },
      { name: KNO, canario: CAN_KNO },
    ]);
    const sO = await VaultSession.unlock(origen.vault, [new PasswordCustodyProvider(PASS_O)]);
    const bk = path.join(origen.base, "casa.nidbackup");
    await createBackup({
      dir: origen.base,
      dbNames: [MEM, KNO],
      session: sO,
      destPath: bk,
      backupPassword: PASS_BK,
    });
    sO.lock();
    const destino = await makeCasa(PASS_D, [
      { name: MEM, canario: "dato-propio-del-destino-casa" },
      { name: KNO, canario: "conocimiento-propio-del-destino" },
    ]);
    const result = await restoreBackup({
      srcPath: bk,
      dir: destino.base,
      vaultDir: destino.vault,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    expect(result.restored).toEqual([MEM, KNO]);
    const { dek } = await unlockVaultWith(destino.vault, [new PasswordCustodyProvider(PASS_D)]);
    expect(rowsOfCasa(destino.base, dek, MEM)).toEqual([CAN_MEM]);
    expect(rowsOfCasa(destino.base, dek, KNO)).toEqual([CAN_KNO]);
  });

  it("la subida doble sigue muerta: ../../etc/passwd se rechaza en la lectura", async () => {
    const scratch = await mkdtemp(path.join(os.tmpdir(), "nido-casa-mal-"));
    extraDirs.push(scratch);
    const c = path.join(scratch, "doble.nidbackup");
    buildContainerV1(c, dekHexDePrueba(randomBytes(32)), [{ path: "../../etc/passwd", data: Buffer.from("x") }]);
    expect(() => readBackupContainer(c)).toThrow(/ruta insegura/);
  });

  it("la subida interior sigue muerta: store/../../etc/passwd se rechaza en la lectura", async () => {
    const scratch = await mkdtemp(path.join(os.tmpdir(), "nido-casa-mal-"));
    extraDirs.push(scratch);
    const c = path.join(scratch, "interior.nidbackup");
    buildContainerV1(c, dekHexDePrueba(randomBytes(32)), [{ path: "store/../../etc/passwd", data: Buffer.from("x") }]);
    expect(() => readBackupContainer(c)).toThrow(/ruta insegura/);
  });

  it("la absoluta sigue muerta en sus dos grafías: /etc/passwd y C:\\Windows\\evil.db", async () => {
    const scratch = await mkdtemp(path.join(os.tmpdir(), "nido-casa-mal-"));
    extraDirs.push(scratch);
    const keyHex = dekHexDePrueba(randomBytes(32));
    const c1 = path.join(scratch, "abs-posix.nidbackup");
    buildContainerV1(c1, keyHex, [{ path: "/etc/passwd", data: Buffer.from("x") }]);
    expect(() => readBackupContainer(c1)).toThrow(/ruta insegura/);
    const c2 = path.join(scratch, "abs-win.nidbackup");
    buildContainerV1(c2, keyHex, [{ path: "C:\\Windows\\evil.db", data: Buffer.from("x") }]);
    expect(() => readBackupContainer(c2)).toThrow(/ruta insegura/);
  });

  it("el duplicado efectivo (store/x.db y ../store/x.db, el mismo destino) se rechaza en la resolución y el destino queda intacto", HEAVY, async () => {
    const scratch = await mkdtemp(path.join(os.tmpdir(), "nido-casa-mal-"));
    extraDirs.push(scratch);
    const c = path.join(scratch, "dup-efectivo.nidbackup");
    const data = Buffer.from("carga-cualquiera");
    buildContainerV1(c, dekHexDePrueba(randomBytes(32)), [
      { path: "store/x.db", data },
      { path: "../store/x.db", data },
    ]);
    const destino = await makeCasa(PASS_D, [{ name: MEM, canario: "dato-intacto-de-la-casa" }]);
    const antes = hashesRec(destino.base);
    const err = await restoreBackup({
      srcPath: c,
      dir: destino.base,
      vaultDir: destino.vault,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(BackupError);
    expect((err as Error).message).toContain("duplicada");
    expect(hashesRec(destino.base)).toEqual(antes);
  });

  it("el duplicado canónico (store\\x.db y store/x.db, dos grafías del mismo nombre) se rechaza en la lectura", async () => {
    const scratch = await mkdtemp(path.join(os.tmpdir(), "nido-casa-mal-"));
    extraDirs.push(scratch);
    const c = path.join(scratch, "dup-canonico.nidbackup");
    const data = Buffer.from("carga-cualquiera");
    buildContainerV1(c, dekHexDePrueba(randomBytes(32)), [
      { path: "store\\x.db", data },
      { path: "store/x.db", data },
    ]);
    expect(() => readBackupContainer(c)).toThrow(/duplicada/);
  });

  it("la lista blanca manda también con carpetas: un .json con carpeta muere por la lista y un marcador sin su base también", HEAVY, async () => {
    const scratch = await mkdtemp(path.join(os.tmpdir(), "nido-casa-mal-"));
    extraDirs.push(scratch);
    const keyHex = dekHexDePrueba(randomBytes(32));
    const destino = await makeCasa(PASS_D, [{ name: MEM, canario: "dato-propio-del-destino-casa" }]);
    const c1 = path.join(scratch, "lista.nidbackup");
    buildContainerV1(c1, keyHex, [{ path: "store/evil.json", data: Buffer.from("{}") }]);
    const err1 = await restoreBackup({
      srcPath: c1,
      dir: destino.base,
      vaultDir: destino.vault,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
    }).catch((e: unknown) => e);
    expect(err1).toBeInstanceOf(BackupError);
    expect((err1 as Error).message).toContain("lista blanca");
    expect((err1 as Error).message).not.toContain("ruta insegura");
    const c2 = path.join(scratch, "marcador.nidbackup");
    buildContainerV1(c2, keyHex, [{ path: "store/x.db.format.json", data: Buffer.from("{}") }]);
    const err2 = await restoreBackup({
      srcPath: c2,
      dir: destino.base,
      vaultDir: destino.vault,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
    }).catch((e: unknown) => e);
    expect(err2).toBeInstanceOf(BackupError);
    expect((err2 as Error).message).toContain("sin su base");
  });

  it("el segmento con puntos dentro no es una subida: a..b.db restaura con normalidad", HEAVY, async () => {
    const CAN_PUNTOS = "CANARIO-PUNTOS::el fichero de los dos puntos";
    const dirO = await mkdtemp(path.join(os.tmpdir(), "nido-casa-puntos-"));
    extraDirs.push(dirO);
    await initializeVault(dirO, new PasswordCustodyProvider(PASS_O));
    const sO = await VaultSession.unlock(dirO, [new PasswordCustodyProvider(PASS_O)]);
    const db = openSecureDatabase(path.join(dirO, "a..b.db"), sO.dek);
    db.exec("CREATE TABLE t (v TEXT NOT NULL)");
    db.prepare("INSERT INTO t VALUES (?)").run(CAN_PUNTOS);
    db.close();
    const bk = path.join(dirO, "puntos.nidbackup");
    await createBackup({
      dir: dirO,
      dbNames: ["a..b.db"],
      session: sO,
      destPath: bk,
      backupPassword: PASS_BK,
    });
    sO.lock();
    expect(() => readBackupContainer(bk)).not.toThrow();
    const dirD = await mkdtemp(path.join(os.tmpdir(), "nido-casa-puntos-d-"));
    extraDirs.push(dirD);
    await initializeVault(dirD, new PasswordCustodyProvider(PASS_D));
    const result = await restoreBackup({
      srcPath: bk,
      dir: dirD,
      vaultDir: dirD,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    expect(result.restored).toEqual(["a..b.db"]);
    const { dek } = await unlockVaultWith(dirD, [new PasswordCustodyProvider(PASS_D)]);
    expect(rowsOfCasa(dirD, dek, "a..b.db")).toEqual([CAN_PUNTOS]);
  });
});

describe("Cura 5 de la ronda 2 · el respaldo exige el checkpoint completo (H-13)", () => {
  it("checkpoint ocupado: una lectura ajena abierta detiene la creación y no nace contenedor", HEAVY, async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "nido-r2-h13-"));
    try {
      await initializeVault(dir, new PasswordCustodyProvider(PASS_A));
      const session = await VaultSession.unlock(dir, [new PasswordCustodyProvider(PASS_A)]);
      const dbPath = path.join(dir, DB);
      const w = openSecureDatabase(dbPath, session.dek);
      w.exec("CREATE TABLE t (v TEXT NOT NULL)");
      w.prepare("INSERT INTO t VALUES (?)").run("fila-uno");
      w.close();
      // La lectura ajena: otra conexión con su foto
      // abierta (BEGIN + SELECT), y una escritura
      // posterior que deja marcos tras su foto: el
      // checkpoint TRUNCATE no puede fijar la base
      // entera mientras esa foto viva.
      const reader = openSecureDatabase(dbPath, session.dek);
      reader.exec("BEGIN");
      reader.prepare("SELECT v FROM t").get();
      const w2 = openSecureDatabase(dbPath, session.dek);
      w2.prepare("INSERT INTO t VALUES (?)").run("fila-dos-tras-la-foto");
      w2.close();
      const dest = path.join(dir, "respaldo-ocupado.nidbackup");
      await expect(
        createBackup({ dir, dbNames: [DB], session, destPath: dest, backupPassword: PASS_BK }),
      ).rejects.toThrow(/no pudo fijar la base entera/);
      expect(existsSync(dest)).toBe(false);
      reader.exec("ROLLBACK");
      reader.close();
      session.lock();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("guarda · exportación sana: sin lecturas ajenas, el respaldo nace, verifica y restaura como hoy", HEAVY, async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "nido-r2-h13-sana-"));
    const dirD = await mkdtemp(path.join(os.tmpdir(), "nido-r2-h13-dest-"));
    try {
      await initializeVault(dir, new PasswordCustodyProvider(PASS_A));
      const session = await VaultSession.unlock(dir, [new PasswordCustodyProvider(PASS_A)]);
      const db = openSecureDatabase(path.join(dir, DB), session.dek);
      db.exec("CREATE TABLE t (v TEXT NOT NULL)");
      db.prepare("INSERT INTO t VALUES (?)").run(CANARIO_ORIGEN);
      db.close();
      const dest = path.join(dir, "respaldo-sano.nidbackup");
      const manifest = await createBackup({
        dir,
        dbNames: [DB],
        session,
        destPath: dest,
        backupPassword: PASS_BK,
      });
      session.lock();
      expect(existsSync(dest)).toBe(true);
      const entry = manifest.entries.find((e) => e.path === DB);
      expect(entry).toBeDefined();
      const { payloads } = readBackupContainer(dest);
      const bytes = payloads.get(DB) as Buffer;
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(entry?.sha256);
      await initializeVault(dirD, new PasswordCustodyProvider(PASS_B));
      const result = await restoreBackup({
        srcPath: dest,
        dir: dirD,
        vaultDir: dirD,
        providers: [new PasswordCustodyProvider(PASS_B)],
        noticeAccepted: true,
        backupPassword: PASS_BK,
      });
      expect(result.restored).toEqual([DB]);
      const { dek } = await unlockVaultWith(dirD, [new PasswordCustodyProvider(PASS_B)]);
      const dbD = openSecureDatabase(path.join(dirD, DB), dek);
      const rows = dbD.prepare("SELECT v FROM t").all() as Array<{ v: string }>;
      dbD.close();
      expect(rows.map((r) => r.v)).toEqual([CANARIO_ORIGEN]);
    } finally {
      await rm(dir, { recursive: true, force: true });
      await rm(dirD, { recursive: true, force: true });
    }
  });
});

describe("CPC-1 · la forma exportadora de la DEK no existe en producción", () => {
  it("backup.ts no contiene exportDatabaseKey", () => {
    const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "backup.ts"), "utf8");
    expect(src).not.toContain("exportDatabaseKey");
  });
});
