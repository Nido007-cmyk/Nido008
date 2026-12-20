/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Cura 1 de la caza post-E12, ronda 2 (hallazgo 9, ALTA):
 * restaurar un respaldo de OTRA bóveda (otra DEK) dejaba
 * huérfano todo lo sellado fuera de las 3 bases: el
 * historial (`store/conversations.sealed`), los ajustes
 * (`store/settings.json` y su marcador) y el almacén
 * seguro (`store/secure-store/*.sealed`) quedaban
 * sellados con la DEK vieja tras re-envolver la custodia
 * con la restaurada: el historial acababa en cuarentena
 * como «corrupto», los ajustes degradaban a defectos
 * (herramientas apagadas que volvían encendidas) y el
 * almacén seguro devolvía `undefined` en silencio.
 *
 * La cura: los compañeros sellados viajan EN el respaldo
 * (creación), la lista blanca los admite en su forma
 * exacta, el censo de huérfanas los nombra si el destino
 * los guarda y el respaldo no los trae, y cada compañero
 * se desella en memoria con la DEK restaurada antes de
 * tocar el destino.
 *
 * Los cargos, con el arnés de la casa (servicios reales
 * con doble de Electron para el destino; el origen se
 * siembra a nivel de núcleo con las piezas reales: su
 * bóveda por `initializeVault`, sus bases por
 * `openSecureDatabase`, sus ajustes y su almacén por los
 * módulos reales sobre el almacén de la app apuntado a
 * su directorio, y su respaldo por el llamante real):
 *
 * 1. El historial viaja: tras restaurar y redesbloquear
 *    con la contraseña del DESTINO, las conversaciones
 *    servidas son las del ORIGEN.
 * 2. Los ajustes viajan: el modelo activo y la
 *    herramienta apagada del origen se leen tras la
 *    restauración con su valor sembrado.
 * 3. El almacén seguro viaja: `readPrivateSetting`
 *    devuelve el valor del origen tras restaurar.
 * 4. La huérfana se nombra: un respaldo SIN compañeros
 *    sobre un destino CON compañeros → rechazo
 *    `orphans` que nombra `store/conversations.sealed`,
 *    y el destino queda byte a byte como estaba.
 * 5. Compañero adulterado (guarda): sellado con una
 *    tercera clave dentro de un contenedor por lo demás
 *    válido → rechazo y destino intacto.
 * 6. Bóveda fresca sin compañeros (guarda): el respaldo
 *    nace sin entradas de compañeros y restaura limpio.
 *    A nivel de núcleo: por la vía del canal, un destino
 *    que ya arrancó tiene `settings.json` en disco (la
 *    app lo escribe al crear la bóveda), así que el
 *    estado «sin historial ni ajustes en disco» solo
 *    existe con dos casas que nunca escribieron un
 *    compañero (medido al ejecutar la tanda).
 *
 * Nacimiento esperado: 4 rojos (los cargos 1 a 4) y 2
 * guardas verdes (5 y 6).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
  relaunched: 0,
  exited: -1,
}));

vi.mock("electron", () => ({
  app: {
    getPath: (_name: string) => harness.userData,
    getAppPath: () => harness.userData,
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
    relaunch: () => {
      harness.relaunched += 1;
    },
    exit: (code: number) => {
      harness.exited = code;
    },
  },
  BrowserWindow: {
    fromWebContents: () => ({
      isDestroyed: () => false,
      webContents: { send: () => undefined },
    }),
    getAllWindows: () => [],
  },
  ipcMain: {
    handle: (channel: string, fn: unknown) => {
      harness.handlers.set(channel, fn as never);
    },
    on: (channel: string, fn: unknown) => {
      harness.listeners.set(channel, fn as never);
    },
  },
  clipboard: { writeText: () => undefined },
  shell: { openExternal: async () => undefined },
}));

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";
import * as memoryStore from "../../src/agent/memory/memoryStore.js";
import * as settings from "../../src/models/settings.js";
import * as keyManager from "../../src/privacy/keyManager.js";
import {
  initializeVault,
  PasswordCustodyProvider,
  VAULT_BLOB_FILE,
} from "../../src/security/keyVault.js";
import { VaultSession } from "../../src/security/vaultSession.js";
import { openSecureDatabase } from "../../src/security/secureDatabase.js";
import { readBackupContainer, restoreBackup } from "../../src/security/backup.js";
import { exportVaultBackup } from "../../src/security/backupCaller.js";
import {
  seal,
  setAppStoreDekProvider,
  setAppStoreDir,
  unseal,
} from "../../src/security/appStore.js";

const ORIGIN_PW = "sonda-boveda-origen";
const DEST_PW = "sonda-boveda-destino";
const BACKUP_PW = "sonda-respaldo-cruzado";
const PRIVATE_KEY = "nido_private_sonda";
const ORIGIN_MODEL = "modelo-del-origen";
const DEST_MODEL = "modelo-del-destino";
const ORIGIN_TOOL_OFF = "herramienta-apagada-origen";
const HEAVY = { timeout: 180_000 };

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type RestoreReply = { ok: boolean; reason?: string; names?: string[]; legacy?: boolean };
type BootReply = {
  ok: boolean;
  conversations: Array<{ id: string; title: string; turns: Array<{ text: string }> }>;
};

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

const CONV_ORIGIN = [
  {
    id: "conv-origen",
    title: "Conversación del origen",
    createdAt: "2026-11-20T10:00:00.000Z",
    updatedAt: "2026-11-20T10:05:00.000Z",
    turns: [{ role: "user", text: "CANARIO-HISTORIAL-ORIGEN", at: "2026-11-20T10:00:00.000Z" }],
  },
];
const CONV_DEST = [
  {
    id: "conv-destino",
    title: "Conversación del destino",
    createdAt: "2026-11-21T10:00:00.000Z",
    updatedAt: "2026-11-21T10:05:00.000Z",
    turns: [{ role: "user", text: "CANARIO-HISTORIAL-DESTINO", at: "2026-11-21T10:00:00.000Z" }],
  },
];

let fixtureBase = "";
let originBase = "";
let originFreshBase = "";
let backupFull = "";
let backupFresh = "";
let backupTampered = "";
let originDek: Buffer;

/**
 * La foto byte a byte de lo que una restauración puede
 * tocar y el desmontaje nunca reescribe. Las dos bases
 * quedan fuera a propósito: cerrar sus mangos en el
 * desmontaje consolida su WAL (el contenido es el mismo
 * y los bytes se mueven en cualquier bloqueo), así que
 * su integridad se cobra por contenido tras reabrir,
 * como la batería hermana cobra sus rechazos tras
 * desmontaje.
 */
function scopedCensus(): Map<string, string> {
  const rels = [
    "store/conversations.sealed",
    "store/settings.json",
    "store/settings-recovered.json",
    `store/secure-store/${PRIVATE_KEY}.sealed`,
    `vault/${VAULT_BLOB_FILE}`,
  ];
  const out = new Map<string, string>();
  for (const rel of rels) {
    const abs = path.join(harness.userData, rel);
    out.set(rel, existsSync(abs) ? createHash("sha256").update(readFileSync(abs)).digest("hex") : "<ausente>");
  }
  return out;
}

async function buildOrigin(base: string, password: string, withCompanions: boolean): Promise<Buffer> {
  const vaultDir = path.join(base, "vault");
  mkdirSync(path.join(base, "store"), { recursive: true });
  mkdirSync(vaultDir, { recursive: true });
  const { dek } = await initializeVault(vaultDir, new PasswordCustodyProvider(password));
  for (const name of ["nido_memory.db", "nido_search.db"]) {
    const db = openSecureDatabase(path.join(base, "store", name), dek);
    db.close();
  }
  if (withCompanions) {
    setAppStoreDir(path.join(base, "store"));
    setAppStoreDekProvider(() => dek);
    try {
      await settings.setActiveModelId("llm", ORIGIN_MODEL);
      await settings.setDisabledToolNames([ORIGIN_TOOL_OFF]);
      await keyManager.writePrivateSetting(PRIVATE_KEY, "valor-del-origen");
    } finally {
      setAppStoreDekProvider(null);
      setAppStoreDir(null);
    }
    writeFileSync(
      path.join(base, "store", "conversations.sealed"),
      seal(dek, Buffer.from(JSON.stringify(CONV_ORIGIN), "utf8")),
    );
  }
  return dek;
}

async function exportFrom(base: string, password: string, destPath: string): Promise<string[]> {
  const session = await VaultSession.unlock(path.join(base, "vault"), [
    new PasswordCustodyProvider(password),
  ]);
  try {
    const manifest = await exportVaultBackup({
      dir: base,
      dbNames: ["store/nido_memory.db", "store/nido_search.db"],
      session,
      destPath,
      backupPassword: BACKUP_PW,
    });
    return manifest.entries.map((e) => e.path);
  } finally {
    session.lock();
  }
}

/**
 * El respaldo completo de la escena: el exportado por el
 * llamante real, completado a mano con los compañeros
 * sellados del origen que el manifiesto no traiga (la
 * construcción de accesorios de la casa, como los v1/v3
 * de la batería hermana). Antes de la cura añade los
 * tres; tras la cura, el exportador ya los trae y esta
 * pieza no añade nada.
 */
function augmentWithCompanions(srcPath: string, originBaseDir: string, destPath: string): void {
  const container = readBackupContainer(srcPath);
  const entries = [...container.payloads.entries()].map(([p, data]) => ({
    path: p,
    bytes: data.length,
    sha256: createHash("sha256").update(data).digest("hex"),
    sha256Kind: "bytes" as const,
    data,
  }));
  const present = new Set(entries.map((e) => e.path));
  const addIfPresent = (rel: string) => {
    if (present.has(rel)) return;
    const abs = path.join(originBaseDir, rel);
    if (!existsSync(abs)) return;
    const data = readFileSync(abs);
    entries.push({
      path: rel,
      bytes: data.length,
      sha256: createHash("sha256").update(data).digest("hex"),
      sha256Kind: "bytes" as const,
      data,
    });
    present.add(rel);
  };
  addIfPresent("store/conversations.sealed");
  addIfPresent("store/settings.json");
  addIfPresent("store/settings-recovered.json");
  const secureDir = path.join(originBaseDir, "store", "secure-store");
  if (existsSync(secureDir)) {
    for (const name of readdirSync(secureDir)) {
      if (name.endsWith(".sealed")) addIfPresent(`store/secure-store/${name}`);
    }
  }
  const manifest = {
    ...(container.manifest as unknown as Record<string, unknown>),
    entries: entries.map(({ data: _data, ...rest }) => rest),
  };
  const header = Buffer.from(JSON.stringify(manifest), "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32LE(header.length, 0);
  writeFileSync(
    destPath,
    Buffer.concat([Buffer.from("NID1", "latin1"), len, header, ...entries.map((e) => e.data)]),
  );
}

beforeAll(async () => {
  fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-cruzado-destino-"));
  originBase = mkdtempSync(path.join(fixtureBase, "nido-cruzado-origen-"));
  originFreshBase = mkdtempSync(path.join(fixtureBase, "nido-cruzado-fresco-"));
  const filesDir = mkdtempSync(path.join(fixtureBase, "nido-cruzado-ficheros-"));
  backupFull = path.join(filesDir, "respaldo-completo.nidbackup");
  backupFresh = path.join(filesDir, "respaldo-sin-companeros.nidbackup");
  backupTampered = path.join(filesDir, "respaldo-adulterado.nidbackup");

  originDek = await buildOrigin(originBase, ORIGIN_PW, true);
  await buildOrigin(originFreshBase, ORIGIN_PW, false);
  const rawFull = path.join(filesDir, "respaldo-exportado.nidbackup");
  await exportFrom(originBase, ORIGIN_PW, rawFull);
  augmentWithCompanions(rawFull, originBase, backupFull);
  await exportFrom(originFreshBase, ORIGIN_PW, backupFresh);

  // El accesorio adulterado: el respaldo completo con el
  // historial resellado con una tercera clave (la huella
  // del manifiesto se rehace: el contenedor es válido en
  // forma y en huellas, y solo el desellado puede cazarlo).
  const container = readBackupContainer(backupFull);
  const plain = unseal(originDek, container.payloads.get("store/conversations.sealed") as Buffer);
  const thirdKey = randomBytes(32);
  const entries = [...container.payloads.entries()].map(([p, data]) => {
    const finalData = p === "store/conversations.sealed" ? seal(thirdKey, plain) : data;
    return {
      path: p,
      bytes: finalData.length,
      sha256: createHash("sha256").update(finalData).digest("hex"),
      sha256Kind: "bytes" as const,
      data: finalData,
    };
  });
  const manifest = {
    ...(container.manifest as unknown as Record<string, unknown>),
    entries: entries.map(({ data: _data, ...rest }) => rest),
  };
  const header = Buffer.from(JSON.stringify(manifest), "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32LE(header.length, 0);
  writeFileSync(
    backupTampered,
    Buffer.concat([Buffer.from("NID1", "latin1"), len, header, ...entries.map((e) => e.data)]),
  );

  await installServices();
}, 300_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  rmSync(originBase, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  rmSync(originFreshBase, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("Cura 1 de la ronda 2 · restaurar con otra DEK (H-9)", () => {
  it("guarda · bóveda fresca sin compañeros: el respaldo nace sin entradas de compañeros y restaura limpio", HEAVY, async () => {
    // A nivel de núcleo: por la vía del canal, un destino
    // que ya arrancó tiene settings.json en disco (la app
    // lo escribe al crear la bóveda), así que el estado
    // «sin historial ni ajustes en disco» de la guarda
    // solo existe aquí, con dos casas que nunca escribieron
    // un compañero.
    const coreBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
    const oBase = mkdtempSync(path.join(coreBase, "nido-cruzado-core-origen-"));
    const dBase = mkdtempSync(path.join(coreBase, "nido-cruzado-core-destino-"));
    try {
      const oDek = await buildOrigin(oBase, ORIGIN_PW, false);
      await buildOrigin(dBase, DEST_PW, false);
      const bk = path.join(dBase, "respaldo-fresco.nidbackup");
      const entries = await exportFrom(oBase, ORIGIN_PW, bk);
      expect(entries.some((p) => p.endsWith(".sealed") || p.endsWith("settings.json"))).toBe(false);
      const result = await restoreBackup({
        srcPath: bk,
        dir: dBase,
        vaultDir: path.join(dBase, "vault"),
        providers: [new PasswordCustodyProvider(DEST_PW)],
        noticeAccepted: true,
        backupPassword: BACKUP_PW,
      });
      expect(result.restored).toContain("store/nido_memory.db");
      // La base restaurada abre con la DEK del origen y la
      // custodia del destino la desenvuelve con su
      // contraseña: la vuelta limpia de siempre.
      const sD = await VaultSession.unlock(path.join(dBase, "vault"), [
        new PasswordCustodyProvider(DEST_PW),
      ]);
      expect(Buffer.from(sD.dek).equals(oDek)).toBe(true);
      sD.lock();
    } finally {
      rmSync(oBase, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      rmSync(dBase, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  it("escena: el destino siembra sus propios compañeros con su DEK", HEAVY, async () => {
    const created = await call<{ ok: boolean }>("nido:vault-create", { password: DEST_PW });
    expect(created.ok).toBe(true);
    await memoryStore.saveNote({ title: "NOTA-DESTINO", body: "la nota del destino" });
    const vaultDir = path.join(harness.userData, "vault");
    const testSession = await VaultSession.unlock(vaultDir, [
      new PasswordCustodyProvider(DEST_PW),
    ]);
    writeFileSync(
      path.join(harness.userData, "store", "conversations.sealed"),
      seal(Buffer.from(testSession.dek), Buffer.from(JSON.stringify(CONV_DEST), "utf8")),
    );
    testSession.lock();
    await settings.setActiveModelId("llm", DEST_MODEL);
    const wrote = await keyManager.writePrivateSetting(PRIVATE_KEY, "valor-del-destino");
    expect(wrote).toBe(true);
    // La siembra se cobra tras un ciclo de bloqueo: el
    // historial sembrado es el que la app carga.
    await call<{ ok: boolean }>("nido:vault-lock");
    const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: DEST_PW });
    expect(un.ok).toBe(true);
    const boot = await call<BootReply>("nido:bootstrap");
    expect(boot.conversations.map((c) => c.id)).toEqual(["conv-destino"]);
  });

  it("la huérfana se nombra: un respaldo sin compañeros sobre un destino con compañeros se rechaza y el destino queda byte a byte", HEAVY, async () => {
    const before = scopedCensus();
    const r = await call<RestoreReply>("nido:backup-restore", {
      srcPath: backupFresh,
      backupPassword: BACKUP_PW,
      vaultPassword: DEST_PW,
      noticeAccepted: true,
    });
    const after = scopedCensus();
    // El intento puede desmontar la sesión (el rechazo
    // nace en el núcleo tras el desmontaje): se reabre
    // antes de cobrar, pase lo que pase con las aserciones.
    await call<{ ok: boolean }>("nido:vault-unlock", { password: DEST_PW }).catch(() => undefined);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("orphans");
    // ESC-P1: el historial del destino ya no vive en el
    // monolito (la siembra de la escena se migró a la
    // partición al desbloquear), y el censo de huérfanas lo
    // nombra por su forma nueva: la parte de su conversación
    // y el índice (§5.3 del papel de la partición). La
    // afirmación de la guarda no cambia: el historial se
    // nombra entre las huérfanas, con los ajustes y el
    // almacén seguro.
    const destPart = `${createHash("sha256").update("conv-destino", "utf8").digest("hex")}.sealed`;
    expect(r.names).toEqual(
      expect.arrayContaining([
        `store/conversations/${destPart}`,
        "store/conversations/index.sealed",
        "store/settings.json",
        `store/secure-store/${PRIVATE_KEY}.sealed`,
      ]),
    );
    expect(after).toEqual(before);
    const notes = await memoryStore.listNotes(50);
    expect(notes.map((n) => n.title)).toContain("NOTA-DESTINO");
    const boot = await call<BootReply>("nido:bootstrap");
    expect(boot.conversations.map((c) => c.id)).toEqual(["conv-destino"]);
  });

  it("el historial viaja: tras restaurar el respaldo de otra DEK, lo servido es el historial del origen", HEAVY, async () => {
    // ESC-P1 §5.3: antes de restaurar, el destino aparta a
    // mano su propio historial particionado, el remedio que
    // el propio aviso de huérfanas prescribe («apártalas a
    // mano antes de restaurar»): cada parte se nombra por su
    // conversación, así que el respaldo del origen no puede
    // cubrir las del destino, y la restauración no las deja
    // varadas con una clave que la bóveda ya no guardaría.
    // La guarda anterior cobra ese rechazo; esta cobra que,
    // apartado el historial propio, lo servido tras
    // restaurar es el del origen, entero.
    rmSync(path.join(harness.userData, "store", "conversations"), {
      recursive: true,
      force: true,
    });
    const r = await call<RestoreReply>("nido:backup-restore", {
      srcPath: backupFull,
      backupPassword: BACKUP_PW,
      vaultPassword: DEST_PW,
      noticeAccepted: true,
    });
    // La restauración desmonta la sesión en los dos
    // desenlaces: se reabre antes de cobrar, pase lo que
    // pase con las aserciones.
    const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: DEST_PW }).catch(
      () => ({ ok: false }),
    );
    expect(r.ok).toBe(true);
    expect(r.legacy).toBe(false);
    expect(un.ok).toBe(true);
    const boot = await call<BootReply>("nido:bootstrap");
    expect(boot.conversations.map((c) => c.id)).toEqual(["conv-origen"]);
    expect(boot.conversations[0].turns.map((t) => t.text)).toContain("CANARIO-HISTORIAL-ORIGEN");
  });

  it("los ajustes viajan: el modelo activo y la herramienta apagada del origen mandan tras la restauración", HEAVY, async () => {
    expect(await settings.getActiveModelId("llm")).toBe(ORIGIN_MODEL);
    expect(await settings.getDisabledToolNames()).toEqual([ORIGIN_TOOL_OFF]);
  });

  it("el almacén seguro viaja: la clave privada sembrada en el origen se lee tras la restauración", HEAVY, async () => {
    expect(await keyManager.readPrivateSetting(PRIVATE_KEY)).toBe("valor-del-origen");
  });

  it("guarda · compañero adulterado: el desellado previo rechaza y el destino queda intacto", HEAVY, async () => {
    const before = scopedCensus();
    const bootBefore = await call<BootReply>("nido:bootstrap");
    const modelBefore = await settings.getActiveModelId("llm");
    const r = await call<RestoreReply>("nido:backup-restore", {
      srcPath: backupTampered,
      backupPassword: BACKUP_PW,
      vaultPassword: DEST_PW,
      noticeAccepted: true,
    });
    expect(r.ok).toBe(false);
    expect(scopedCensus()).toEqual(before);
    await call<{ ok: boolean }>("nido:vault-unlock", { password: DEST_PW }).catch(() => undefined);
    const boot = await call<BootReply>("nido:bootstrap");
    expect(boot.conversations.map((c) => c.id)).toEqual(bootBefore.conversations.map((c) => c.id));
    expect(await settings.getActiveModelId("llm")).toBe(modelBefore);
  });
});
