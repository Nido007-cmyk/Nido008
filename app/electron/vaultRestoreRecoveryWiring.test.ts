/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Cura 2 de la caza post-E12, ronda 2 (hallazgo 10,
 * ALTA): el rollback de la restauración vivía solo en el
 * `catch` del mismo proceso. Un apagón o un `kill` entre
 * la primera sustitución y la re-envoltura dejaba bases
 * mezcladas, el blob con la DEK vieja y los
 * `.pre-restore-bak` huérfanos: ningún código fuera de
 * `backup.ts` consumía ese sufijo, y el aviso visible
 * prometía lo contrario («la restauración se deshace
 * sola»).
 *
 * La cura adopta la forma de la rotación: un diario
 * durable en la bóveda (la marca de la corrida, las
 * entradas efectivas con la huella de su original y la
 * copia del blob vigente), escrito antes de la primera
 * sustitución y borrado en el punto de compromiso, y
 * `recoverPendingRestore`, que la carcasa cobra al
 * principio del asiento de desbloqueo, antes de abrir
 * ninguna base. Es la dependencia dura del canal
 * D-1(a): su acto 0 la re-cobra contra su base.
 *
 * Los cargos (el estado cortado se construye a mano,
 * como la batería de la rotación construye su staging;
 * la foto del destino es byte a byte):
 *
 * 1. Corte tras la primera sustitución: la recuperación
 *    devuelve el destino byte a byte y no deja diario
 *    ni respaldos.
 * 2. Corte tras la re-envoltura (el blob ya girado): la
 *    recuperación deshace igual, con el blob viejo
 *    repuesto desde su copia.
 * 3. Sin diario (guarda): `"none"` y ni un byte tocado.
 * 4. Restauración completa (guarda): una restauración
 *    que llega a su fin no deja diario ni copia del
 *    blob: el suelo queda como hoy tras el éxito.
 */
import { describe, it, expect, afterAll } from "vitest";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createBackup,
  restoreBackup,
  recoverPendingRestore,
  RESTORE_JOURNAL_FILE,
} from "../../src/security/backup.js";
import {
  initializeVault,
  PasswordCustodyProvider,
  VAULT_BLOB_FILE,
  vaultBlobPath,
} from "../../src/security/keyVault.js";
import { VaultSession } from "../../src/security/vaultSession.js";
import { openSecureDatabase } from "../../src/security/secureDatabase.js";
import { seal } from "../../src/security/appStore.js";

const PASS_O = "sonda-origen-recuperacion";
const PASS_D = "sonda-destino-recuperacion";
const PASS_BK = "sonda-respaldo-recuperacion";
const MEM = "store/nido_memory.db";
const MARKER = `${MEM}.format.json`;
const CONV = "store/conversations.sealed";
const HEAVY = { timeout: 180_000 };

const extraDirs: string[] = [];
const sha = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");

interface Casa {
  base: string;
  vault: string;
  dek: Buffer;
}

async function makeCasa(pass: string, canario: string, convText: string): Promise<Casa> {
  const base = mkdtempSync(path.join(os.tmpdir(), "nido-restore-recovery-"));
  extraDirs.push(base);
  const vault = path.join(base, "vault");
  mkdirSync(path.join(base, "store"), { recursive: true });
  mkdirSync(vault, { recursive: true });
  await initializeVault(vault, new PasswordCustodyProvider(pass));
  const s = await VaultSession.unlock(vault, [new PasswordCustodyProvider(pass)]);
  const db = openSecureDatabase(path.join(base, MEM), s.dek);
  db.exec("CREATE TABLE t (v TEXT NOT NULL)");
  db.prepare("INSERT INTO t VALUES (?)").run(canario);
  db.close();
  writeFileSync(
    path.join(base, CONV),
    seal(s.dek, Buffer.from(JSON.stringify([{ id: "c1", text: convText }]), "utf8")),
  );
  const dek = Buffer.from(s.dek);
  s.lock();
  return { base, vault, dek };
}

function hashesRec(base: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (abs: string, prefix: string) => {
    for (const dent of readdirSync(abs, { withFileTypes: true })) {
      const rel = prefix + dent.name;
      if (dent.isDirectory()) walk(path.join(abs, dent.name), `${rel}/`);
      else out.set(rel, sha(readFileSync(path.join(abs, dent.name))));
    }
  };
  walk(base, "");
  return out;
}

function leftovers(base: string): string[] {
  return [...hashesRec(base).keys()].filter(
    (rel) => rel.includes(".pre-restore-bak") || rel.endsWith(RESTORE_JOURNAL_FILE),
  );
}

/** El diario de una restauración cortada sobre esta casa, en la forma que la cura escribe. */
function writeJournal(casa: Casa, originals: Map<string, Buffer>): void {
  const blob = readFileSync(vaultBlobPath(casa.vault));
  const journal = {
    stamp: "corte-de-la-bateria",
    entries: [MEM, MARKER, CONV].map((rel) => ({
      path: rel,
      hadOriginal: true,
      sha256: sha(originals.get(rel) as Buffer),
    })),
    hadBlob: true,
    blobSha256: sha(blob),
  };
  writeFileSync(path.join(casa.vault, RESTORE_JOURNAL_FILE), JSON.stringify(journal));
}

function originalsOf(casa: Casa): Map<string, Buffer> {
  return new Map(
    [MEM, MARKER, CONV].map((rel) => [rel, readFileSync(path.join(casa.base, rel))]),
  );
}

afterAll(() => {
  for (const d of extraDirs) rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("Cura 2 de la ronda 2 · un corte en la restauración se deshace al arranque (H-10)", () => {
  it("corte tras la primera sustitución: la recuperación devuelve el destino byte a byte", HEAVY, async () => {
    const destino = await makeCasa(PASS_D, "dato-del-destino", "historial-del-destino");
    const origen = await makeCasa(PASS_O, "dato-del-origen", "historial-del-origen");
    const originals = originalsOf(destino);
    const blobOrig = readFileSync(vaultBlobPath(destino.vault));
    const before = hashesRec(destino.base);
    // El corte: solo la primera entrada quedó sustituida
    // (su original duerme en su .pre-restore-bak), el
    // blob aún es el viejo y su copia quedó escrita.
    writeFileSync(path.join(destino.base, `${MEM}.pre-restore-bak`), originals.get(MEM) as Buffer);
    writeFileSync(path.join(destino.base, MEM), readFileSync(path.join(origen.base, MEM)));
    writeFileSync(`${vaultBlobPath(destino.vault)}.pre-restore-bak`, blobOrig);
    writeJournal(destino, originals);

    const outcome = await recoverPendingRestore({ dir: destino.base, vaultDir: destino.vault });
    expect(outcome).toBe("recovered");
    expect(hashesRec(destino.base)).toEqual(before);
    expect(leftovers(destino.base)).toEqual([]);
  });

  it("corte tras la re-envoltura: la recuperación deshace igual y repone el blob viejo desde su copia", HEAVY, async () => {
    const destino = await makeCasa(PASS_D, "dato-del-destino", "historial-del-destino");
    const origen = await makeCasa(PASS_O, "dato-del-origen", "historial-del-origen");
    const originals = originalsOf(destino);
    const blobOrig = readFileSync(vaultBlobPath(destino.vault));
    const before = hashesRec(destino.base);
    // El corte tardío: todas las entradas sustituidas con
    // su respaldo al lado, y el blob ya es el NUEVO (el de
    // la otra bóveda); su copia guarda el viejo.
    for (const rel of [MEM, MARKER, CONV]) {
      writeFileSync(path.join(destino.base, `${rel}.pre-restore-bak`), originals.get(rel) as Buffer);
      writeFileSync(path.join(destino.base, rel), readFileSync(path.join(origen.base, rel)));
    }
    writeFileSync(vaultBlobPath(destino.vault), readFileSync(vaultBlobPath(origen.vault)));
    writeFileSync(`${vaultBlobPath(destino.vault)}.pre-restore-bak`, blobOrig);
    writeJournal(destino, originals);

    const outcome = await recoverPendingRestore({ dir: destino.base, vaultDir: destino.vault });
    expect(outcome).toBe("recovered");
    expect(hashesRec(destino.base)).toEqual(before);
    expect(readFileSync(vaultBlobPath(destino.vault))).toEqual(blobOrig);
    expect(leftovers(destino.base)).toEqual([]);
  });

  it("guarda · sin diario: «none» y ni un byte tocado", HEAVY, async () => {
    const destino = await makeCasa(PASS_D, "dato-del-destino", "historial-del-destino");
    const before = hashesRec(destino.base);
    const outcome = await recoverPendingRestore({ dir: destino.base, vaultDir: destino.vault });
    expect(outcome).toBe("none");
    expect(hashesRec(destino.base)).toEqual(before);
  });

  it("guarda · restauración completa: no deja diario ni copia del blob", HEAVY, async () => {
    const origen = await makeCasa(PASS_O, "dato-del-origen", "historial-del-origen");
    const sO = await VaultSession.unlock(origen.vault, [new PasswordCustodyProvider(PASS_O)]);
    const bk = path.join(origen.base, "respaldo.nidbackup");
    await createBackup({
      dir: origen.base,
      dbNames: [MEM],
      session: sO,
      destPath: bk,
      backupPassword: PASS_BK,
    });
    sO.lock();
    const destino = await makeCasa(PASS_D, "dato-del-destino", "historial-del-destino");
    const result = await restoreBackup({
      srcPath: bk,
      dir: destino.base,
      vaultDir: destino.vault,
      providers: [new PasswordCustodyProvider(PASS_D)],
      noticeAccepted: true,
      backupPassword: PASS_BK,
    });
    expect(result.restored).toContain(MEM);
    const db = openSecureDatabase(path.join(destino.base, MEM), origen.dek);
    const rows = db.prepare("SELECT v FROM t ORDER BY rowid").all() as Array<{ v: string }>;
    db.close();
    expect(rows.map((r) => r.v)).toEqual(["dato-del-origen"]);
    expect(existsSync(path.join(destino.vault, RESTORE_JOURNAL_FILE))).toBe(false);
    expect(existsSync(`${vaultBlobPath(destino.vault)}.pre-restore-bak`)).toBe(false);
    expect(leftovers(destino.base)).toEqual([]);
    expect(VAULT_BLOB_FILE.length).toBeGreaterThan(0);
  });
});
