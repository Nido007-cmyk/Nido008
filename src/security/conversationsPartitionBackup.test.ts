/**
 * ESC-P1 · Grupos 10 y 11 de la batería de la partición, y
 * el núcleo del 12: el respaldo censa el directorio
 * `store/conversations/` como censaba el almacén seguro
 * (viaja cada fichero con la gramática de parte o de
 * índice, y solo esos: las cuarentenas no viajan), el
 * censo de huérfanas nombra una parte del destino que el
 * respaldo no trae, y el pre-vuelo desella el índice y
 * cada parte con la DEK restaurada antes de tocar el
 * destino. Restaurado el respaldo, las partes desellan
 * con la DEK restaurada y parsean a las mismas
 * conversaciones.
 */

import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seal, unseal } from "./appStore.js";
import { BackupError, createBackup, restoreBackup } from "./backup.js";
import { PasswordCustodyProvider, initializeVault } from "./keyVault.js";
import { openSecureDatabase } from "./secureDatabase.js";
import { VaultSession } from "./vaultSession.js";

const HEAVY = { timeout: 180_000 };
const HEAVY_MS = 180_000;
const PASS_A = "contrasena-del-origen · particion";
const PASS_B = "contrasena-del-destino · particion";
const PASS_C = "contrasena-del-fresco · particion";
const PASS_BK = "contrasena-del-respaldo · particion";
const DB = "nido.db";

const PART_A = `${"a".repeat(64)}.sealed`;
const PART_B = `${"b".repeat(64)}.sealed`;
const PART_DESTINO = `${"c".repeat(64)}.sealed`;

let dirA: string;
let dirB: string;
let dirC: string;
let sessionA: VaultSession;
let dekA: Buffer;
let backupPath: string;

function convJson(id: string, turns: number): string {
  return JSON.stringify({
    id,
    title: `Conversación ${id}`,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-02-01T00:00:00.000Z",
    summary: null,
    summarizedTurns: 0,
    turns: Array.from({ length: turns }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      text: `${id}-turno-${i}`,
      at: "2026-02-01T00:00:00.000Z",
    })),
  });
}

function seedPartition(dir: string, dek: Buffer, parts: Array<[string, string]>): void {
  const convDir = path.join(dir, "store", "conversations");
  mkdirSync(convDir, { recursive: true });
  for (const [name, body] of parts) {
    writeFileSync(path.join(convDir, name), seal(dek, Buffer.from(body, "utf8")));
  }
}

function seedDb(dir: string, dek: Buffer, dato: string): void {
  const db = openSecureDatabase(path.join(dir, DB), dek);
  db.exec("CREATE TABLE t (v TEXT NOT NULL)");
  db.prepare("INSERT INTO t VALUES (?)").run(dato);
  db.close();
}

beforeAll(async () => {
  dirA = await mkdtemp(path.join(os.tmpdir(), "nido-escp1-bk-a-"));
  dirB = await mkdtemp(path.join(os.tmpdir(), "nido-escp1-bk-b-"));
  dirC = await mkdtemp(path.join(os.tmpdir(), "nido-escp1-bk-c-"));
  backupPath = path.join(dirA, "respaldo-particion.nidbackup");
  await initializeVault(dirA, new PasswordCustodyProvider(PASS_A));
  sessionA = await VaultSession.unlock(dirA, [new PasswordCustodyProvider(PASS_A)]);
  dekA = Buffer.from(sessionA.dek);
  seedDb(dirA, sessionA.dek, "dato-del-origen");
  // El origen vive particionado: índice y dos partes, una
  // cuarentena vieja y un temporal, que no son datos.
  seedPartition(dirA, sessionA.dek, [
    ["index.sealed", JSON.stringify({ format: 1, parts: [], gone: [] })],
    [PART_A, convJson("alfa", 2)],
    [PART_B, convJson("beta", 3)],
  ]);
  writeFileSync(path.join(dirA, "store", "conversations", `${PART_A}.corrupt-123`), "daño viejo");
  writeFileSync(path.join(dirA, "store", "conversations", ".tmp-999"), "temporal");
  // El destino tiene su bóveda, su base y una parte propia
  // que el respaldo del origen no trae.
  await initializeVault(dirB, new PasswordCustodyProvider(PASS_B));
  const sessionB = await VaultSession.unlock(dirB, [new PasswordCustodyProvider(PASS_B)]);
  seedDb(dirB, sessionB.dek, "dato-del-destino");
  seedPartition(dirB, sessionB.dek, [[PART_DESTINO, convJson("destino", 1)]]);
  sessionB.lock();
  // El fresco: solo su bóveda.
  await initializeVault(dirC, new PasswordCustodyProvider(PASS_C));
}, HEAVY_MS);

afterAll(async () => {
  sessionA.lock();
  await rm(dirA, { recursive: true, force: true });
  await rm(dirB, { recursive: true, force: true });
  await rm(dirC, { recursive: true, force: true });
});

describe("ESC-P1 · el respaldo de la partición", () => {
  it("10 · la creación censa el directorio: viajan el índice y cada parte, y solo ellos", HEAVY, async () => {
    const manifest = await createBackup({
      dir: dirA,
      dbNames: [DB],
      session: sessionA,
      destPath: backupPath,
      backupPassword: PASS_BK,
    });
    const paths = manifest.entries.map((e) => e.path);
    expect(paths).toContain("store/conversations/index.sealed");
    expect(paths).toContain(`store/conversations/${PART_A}`);
    expect(paths).toContain(`store/conversations/${PART_B}`);
    expect(paths.some((p) => p.includes(".corrupt-"))).toBe(false);
    expect(paths.some((p) => p.includes(".tmp-"))).toBe(false);
  });

  it("11a · una parte del destino ausente del respaldo se nombra huérfana y nada se toca", HEAVY, async () => {
    const before = readFileSync(path.join(dirB, "store", "conversations", PART_DESTINO));
    await expect(
      restoreBackup({
        srcPath: backupPath,
        dir: dirB,
        vaultDir: dirB,
        providers: [new PasswordCustodyProvider(PASS_B)],
        noticeAccepted: true,
        backupPassword: PASS_BK,
      }),
    ).rejects.toThrow(new RegExp(`store/conversations/${PART_DESTINO}`));
    expect(readFileSync(path.join(dirB, "store", "conversations", PART_DESTINO)).equals(before)).toBe(true);
    expect(existsSync(path.join(dirB, "store", "conversations", "index.sealed"))).toBe(false);
  });

  it("12 · restaurado sobre el fresco, las partes desellan con la DEK restaurada y parsean igual", HEAVY, async () => {
    const result = await restoreBackup({
      srcPath: backupPath,
      dir: dirC,
      vaultDir: dirC,
      providers: [new PasswordCustodyProvider(PASS_C)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    // `restored` nombra las bases por diseño del núcleo; la
    // partición se cobra en el disco restaurado, abajo.
    expect(result.restored).toContain(DB);
    const sessionC = await VaultSession.unlock(dirC, [new PasswordCustodyProvider(PASS_C)]);
    expect(Buffer.from(sessionC.dek).equals(dekA)).toBe(true);
    const convDirC = path.join(dirC, "store", "conversations");
    expect(readdirSync(convDirC).sort()).toEqual(["index.sealed", PART_A, PART_B].sort());
    const alfa = JSON.parse(unseal(sessionC.dek, readFileSync(path.join(convDirC, PART_A))).toString("utf8")) as {
      id: string;
      turns: unknown[];
    };
    expect(alfa.id).toBe("alfa");
    expect(alfa.turns).toHaveLength(2);
    const beta = JSON.parse(unseal(sessionC.dek, readFileSync(path.join(convDirC, PART_B))).toString("utf8")) as {
      turns: Array<{ text: string }>;
    };
    expect(beta.turns.map((t) => t.text)).toContain("beta-turno-2");
    sessionC.lock();
  });

  it("11b · una parte que no desella con la DEK restaurada rechaza en el pre-vuelo, antes de tocar el destino", HEAVY, async () => {
    // Un origen cuya parte se selló con otra clave: el
    // respaldo nace (la creación copia bytes) pero su
    // pre-vuelo de restauración no puede abrir la parte.
    const dirX = await mkdtemp(path.join(os.tmpdir(), "nido-escp1-bk-x-"));
    const dirY = await mkdtemp(path.join(os.tmpdir(), "nido-escp1-bk-y-"));
    try {
      await initializeVault(dirX, new PasswordCustodyProvider(PASS_A));
      const sessionX = await VaultSession.unlock(dirX, [new PasswordCustodyProvider(PASS_A)]);
      seedDb(dirX, sessionX.dek, "dato-x");
      const otraDek = randomBytes(32);
      seedPartition(dirX, otraDek, [[PART_A, convJson("alfa", 2)]]);
      const bkX = path.join(dirX, "respaldo-x.nidbackup");
      await createBackup({
        dir: dirX,
        dbNames: [DB],
        session: sessionX,
        destPath: bkX,
        backupPassword: PASS_BK,
      });
      sessionX.lock();
      await initializeVault(dirY, new PasswordCustodyProvider(PASS_C));
      await expect(
        restoreBackup({
          srcPath: bkX,
          dir: dirY,
          vaultDir: dirY,
          providers: [new PasswordCustodyProvider(PASS_C)],
          noticeAccepted: true,
          backupPassword: PASS_BK,
        }),
      ).rejects.toThrow(BackupError);
      await expect(
        restoreBackup({
          srcPath: bkX,
          dir: dirY,
          vaultDir: dirY,
          providers: [new PasswordCustodyProvider(PASS_C)],
          noticeAccepted: true,
          backupPassword: PASS_BK,
        }),
      ).rejects.toThrow(/no abre con su clave/);
      expect(existsSync(path.join(dirY, "store", "conversations", PART_A))).toBe(false);
    } finally {
      await rm(dirX, { recursive: true, force: true });
      await rm(dirY, { recursive: true, force: true });
    }
  });
});
