/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * El canal D-1(a) · restaurar con la clave del respaldo
 * sin sesión (decisión del dueño del 2026-11-26, D-1 por
 * la (a); gobierno: estudios/PREP-CANAL-D1A.md y su
 * revisión de seguridad, estudios/REVISION-SEGURIDAD-D1A.md).
 *
 * La puerta: bóveda presente y BLOQUEADA, sin sesión. La
 * persona presenta otra credencial (el fichero de respaldo
 * y SU contraseña), el principal exige el aviso antes de
 * leer un byte, dirime la contraseña NUEVA antes del
 * pre-vuelo (coincidencia y mínimo B-7), prueba la del
 * respaldo contra la envoltura en memoria, y solo entonces
 * restaura por el llamante nuevo (`recoverVaultWithBackup`),
 * que envuelve la DEK restaurada bajo la contraseña nueva
 * creada en el acto. El gesto no crea sesión: termina en
 * relanzamiento con la bóveda bloqueada bajo la nueva. Por
 * esta puerta solo entra el formato 2; el v1 muere en la
 * vista previa con `legacy-not-admitted`. El intento con la
 * contraseña del respaldo mala se asienta PERSISTIDO (en la
 * vía de siempre es solo memoria: aquí el gesto puede
 * correr ante nadie). Y el paso 0: el diario de una
 * restauración cortada (la cura 2 de la ronda 2) se cobra
 * también en el arranque bloqueado, no solo al desbloquear.
 *
 * Los cargos (fórmula firmada: +12 casos, 9R/3V; la escena
 * vive dentro del caso 10 para que el Δ sea el firmado):
 *
 * 1. La vuelta entera (R): sin sesión, el respaldo v2
 *    correcto restaura y la contraseña NUEVA abre la
 *    bóveda restaurada con su historial.
 * 2. La vieja ya no abre (R): tras la recuperación,
 *    desbloquear con la VIEJA devuelve `wrong-password`
 *    y con la nueva abre.
 * 3. Contraseña del respaldo mala (R): rechazo en el
 *    pre-vuelo con `backup-password-wrong`, el destino
 *    byte a byte intacto, la bóveda vieja abriendo con
 *    su contraseña de siempre y el intento asentado
 *    persistido en las prefs.
 * 4. El corte sin sesión se deshace en el arranque
 *    bloqueado (R): el estado cortado (diario + respaldos
 *    + blob en su estado) se cobra al arrancar SIN
 *    desbloquear: el diario se deshace, el destino queda
 *    byte a byte el de antes, la puerta enseña el
 *    desenlace (`restoreUndoneAtBoot`) y la bóveda vieja
 *    abre con su contraseña de siempre.
 * 5. El legado no entra (R): un respaldo v1 por esta
 *    puerta muere en la vista previa con
 *    `legacy-not-admitted`, sin pedir contraseña y sin
 *    tocar un byte; el gesto lo rechaza igual.
 * 6. La nueva se dirime antes de leer (R): contraseña
 *    nueva no coincidente con su confirmación y, por
 *    separado, corta: rechazo en el principal con su
 *    razón nombrada y el destino intacto.
 * 7. Sin aviso no se lee nada (R): `noticeAccepted`
 *    distinto de true devuelve `notice-required` aun con
 *    una ruta que no existe (si el canal leyera, diría
 *    `unreadable`: la guarda es la primera línea).
 * 8. Los compañeros viajan por esta puerta (R): tras la
 *    recuperación y el desbloqueo con la nueva, el
 *    historial servido es el del origen, su ajuste
 *    no-default se lee con su valor sembrado, su almacén
 *    seguro devuelve su valor y la nota del destino ya
 *    no está (la cura 1 cobrada por el canal nuevo).
 * 9. El desenlace se enseña y la custodia se declara
 *    (R): tras la recuperación y el siguiente desbloqueo,
 *    la foto sirve el desenlace con la razón
 *    `recovered-password-reset`; la bóveda recuperada
 *    tenía protección por hardware (su blob lo envuelve
 *    un proveedor `dpapi` de la batería) y el nivel
 *    declarado del resultado es `contrasena`, con la
 *    bajada asentada en el desenlace.
 * 10. Con sesión viva manda la tarjeta (V): la escena
 *     (bóveda del destino creada por su canal y sembrada)
 *     y la guarda: los dos canales nuevos rechazan con
 *     `session-open` y la vista previa de siempre sirve
 *     como hoy. Cierra bloqueando la bóveda.
 * 11. Sin bóveda no hay puerta (V): sin fichero de
 *     custodia, los dos canales devuelven `no-vault` y
 *     la foto dice que no hay bóveda (la puerta enseña
 *     la creación). Corre antes que la escena.
 * 12. El diario de la vía de siempre también se cobra
 *     en el arranque (V): una restauración con sesión
 *     cortada a mitad (el corte tardío: todo sustituido
 *     y el blob ya girado) deja su diario, y el asiento
 *     del paso 0 lo deshace al arrancar bloqueado igual
 *     que el de la vía nueva.
 *
 * Nacimiento predicho y asentado en el checkpoint de la
 * tanda antes de la corrida: los casos 1 a 9 rojos como
 * firmado, y los tres de guarda también rojos, porque su
 * sujeto es la puerta misma que nace aquí (sin canal no
 * hay razones que cobrar, y sin asiento de arranque el
 * diario no se deshace bloqueado): 12R/0V medidos contra
 * 9R/3V firmados, con el precedente de la ronda 8.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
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
  readVaultBlob,
  vaultBlobPath,
  writeVaultBlobVerified,
  type KeyCustodyProvider,
  type WrappedBlob,
} from "../../src/security/keyVault.js";
import { VaultSession } from "../../src/security/vaultSession.js";
import { openSecureDatabase } from "../../src/security/secureDatabase.js";
import { readBackupContainer, RESTORE_JOURNAL_FILE } from "../../src/security/backup.js";
import { exportVaultBackup } from "../../src/security/backupCaller.js";
import { seal, setAppStoreDekProvider, setAppStoreDir } from "../../src/security/appStore.js";

const DEST_PW = "sonda-boveda-destino-d1a";
const NEW_PW = "sonda-boveda-nueva-d1a";
const ORIGIN_PW = "sonda-boveda-origen-d1a";
const BACKUP_PW = "sonda-respaldo-d1a";
const WRONG_BK_PW = "sonda-respaldo-malo-d1a";
const PRIVATE_KEY = "nido_private_sonda_d1a";
const ORIGIN_MODEL = "modelo-del-origen-d1a";
const DEST_MODEL = "modelo-del-destino-d1a";
const ORIGIN_TOOL_OFF = "herramienta-apagada-origen-d1a";
const NOTA_DESTINO = "NOTA-DESTINO-D1A";
const HEAVY = { timeout: 180_000 };

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type Reply = {
  ok: boolean;
  reason?: string;
  version?: number;
  createdAt?: string;
  entries?: string[];
  legacy?: boolean;
  names?: string[];
  message?: string;
  custodyLevel?: string;
  custodyDropped?: boolean;
};
type BootReply = {
  ok: boolean;
  vault: { exists: boolean; unlocked: boolean };
  restoreUndoneAtBoot?: boolean;
  surgeryOutcome?: {
    gesture: string;
    reason: string;
    names?: string[];
    custodyLevel?: string;
    custodyDropped?: boolean;
  } | null;
  conversations: Array<{ id: string; title: string }>;
};

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

const sha = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");

const CONV_ORIGIN = [
  {
    id: "conv-origen-d1a",
    title: "Conversación del origen",
    createdAt: "2026-11-20T10:00:00.000Z",
    updatedAt: "2026-11-20T10:05:00.000Z",
    turns: [{ role: "user", text: "CANARIO-HISTORIAL-ORIGEN-D1A", at: "2026-11-20T10:00:00.000Z" }],
  },
];
const CONV_DEST = [
  {
    id: "conv-destino-d1a",
    title: "Conversación del destino",
    createdAt: "2026-11-21T10:00:00.000Z",
    updatedAt: "2026-11-21T10:05:00.000Z",
    turns: [{ role: "user", text: "CANARIO-HISTORIAL-DESTINO-D1A", at: "2026-11-21T10:00:00.000Z" }],
  },
];

/**
 * El proveedor de hardware de la batería: envuelve la DEK
 * con AES-256-GCM bajo una clave fija, con el id del nivel
 * `dpapi`. La bóveda que lo usa declara protección por
 * hardware en su blob, y ningún desbloqueo por contraseña
 * la abre: solo sirve para sembrar el nivel del que la
 * recuperación baja, que es lo que el caso 9 cobra.
 */
const STUB_KEY = Buffer.alloc(32, 0x5a);
class DpapiStubProvider implements KeyCustodyProvider {
  readonly id = "dpapi" as const;
  async available(): Promise<boolean> {
    return true;
  }
  async wrap(dek: Buffer): Promise<WrappedBlob> {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", STUB_KEY, nonce);
    const ct = Buffer.concat([cipher.update(dek), cipher.final()]);
    return {
      version: 1,
      provider: "dpapi",
      createdAt: new Date().toISOString(),
      wrapped: Buffer.concat([nonce, cipher.getAuthTag(), ct]).toString("base64"),
    };
  }
  async unwrap(blob: WrappedBlob): Promise<Buffer> {
    if (blob.provider !== "dpapi") throw new Error("el blob no es de este proveedor");
    const raw = Buffer.from(blob.wrapped, "base64");
    const decipher = createDecipheriv("aes-256-gcm", STUB_KEY, raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]);
  }
}

let originBase = "";
let backupFull = "";
let backupV1 = "";
let originDek: Buffer;
let stashedOutcome: BootReply["surgeryOutcome"] = null;

/** La casa del origen, a nivel de núcleo, con sus compañeros sembrados. */
async function buildOrigin(base: string): Promise<Buffer> {
  const vaultDir = path.join(base, "vault");
  mkdirSync(path.join(base, "store"), { recursive: true });
  mkdirSync(vaultDir, { recursive: true });
  const { dek } = await initializeVault(vaultDir, new PasswordCustodyProvider(ORIGIN_PW));
  for (const name of ["nido_memory.db", "nido_search.db"]) {
    const db = openSecureDatabase(path.join(base, "store", name), dek);
    db.close();
  }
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
  return dek;
}

/** El censo de lo que una cirugía puede tocar (las prefs quedan fuera: el asiento las escribe). */
function censusSurgery(): Map<string, string> {
  const rels = [
    "vault/nido-keyvault.json",
    "store/nido_memory.db",
    "store/nido_memory.db.format.json",
    "store/conversations.sealed",
    "store/settings.json",
    "store/settings-recovered.json",
    `store/secure-store/${PRIVATE_KEY}.sealed`,
  ];
  const out = new Map<string, string>();
  for (const rel of rels) {
    const abs = path.join(harness.userData, rel);
    out.set(rel, existsSync(abs) ? sha(readFileSync(abs)) : "<ausente>");
  }
  return out;
}

/** El censo del alcance del diario: las entradas que la restauración cortada dejó escritas y el blob. */
function censusCut(): Map<string, string> {
  const rels = [
    "vault/nido-keyvault.json",
    "store/nido_memory.db",
    "store/nido_memory.db.format.json",
    "store/conversations.sealed",
  ];
  const out = new Map<string, string>();
  for (const rel of rels) {
    const abs = path.join(harness.userData, rel);
    out.set(rel, existsSync(abs) ? sha(readFileSync(abs)) : "<ausente>");
  }
  return out;
}

const CUT_RELS = ["store/nido_memory.db", "store/nido_memory.db.format.json", "store/conversations.sealed"];

/**
 * El estado cortado sobre la casa de los servicios, en la
 * forma que la cura 2 escribe: diario con las huellas de
 * los originales, los `.pre-restore-bak` al lado de lo
 * sustituido y la copia del blob. `late` sustituye todo y
 * gira el blob; `early` solo sustituye la primera entrada.
 * Devuelve el censo de antes del corte.
 */
function seedCutState(mode: "early" | "late"): Map<string, string> {
  const base = harness.userData;
  const vaultDir = path.join(base, "vault");
  const before = censusCut();
  const rels = CUT_RELS.filter((rel) => existsSync(path.join(base, rel)));
  const originals = new Map(rels.map((rel) => [rel, readFileSync(path.join(base, rel))]));
  const blobOrig = readFileSync(vaultBlobPath(vaultDir));
  const substitute = (rel: string) => {
    writeFileSync(path.join(base, `${rel}.pre-restore-bak`), originals.get(rel) as Buffer);
    writeFileSync(path.join(base, rel), readFileSync(path.join(originBase, rel)));
  };
  if (mode === "early") {
    substitute(rels[0]);
  } else {
    for (const rel of rels) substitute(rel);
    writeFileSync(vaultBlobPath(vaultDir), readFileSync(vaultBlobPath(path.join(originBase, "vault"))));
  }
  writeFileSync(`${vaultBlobPath(vaultDir)}.pre-restore-bak`, blobOrig);
  const journal = {
    stamp: "corte-de-la-bateria-d1a",
    entries: rels.map((rel) => ({
      path: rel,
      hadOriginal: true,
      sha256: sha(originals.get(rel) as Buffer),
    })),
    hadBlob: true,
    blobSha256: sha(blobOrig),
  };
  writeFileSync(path.join(vaultDir, RESTORE_JOURNAL_FILE), JSON.stringify(journal));
  return before;
}

function prefsOnDisk(): { surgeryOutcome?: { gesture: string; reason: string } } {
  const raw = readFileSync(path.join(harness.userData, "nido-prefs.json"), "utf8");
  return JSON.parse(raw) as { surgeryOutcome?: { gesture: string; reason: string } };
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-d1a-destino-"));
  originBase = mkdtempSync(path.join(fixtureBase, "nido-d1a-origen-"));
  const filesDir = mkdtempSync(path.join(fixtureBase, "nido-d1a-ficheros-"));
  backupFull = path.join(filesDir, "respaldo-origen.nidbackup");
  backupV1 = path.join(filesDir, "respaldo-origen-v1.nidbackup");

  originDek = await buildOrigin(originBase);
  const session = await VaultSession.unlock(path.join(originBase, "vault"), [
    new PasswordCustodyProvider(ORIGIN_PW),
  ]);
  try {
    const manifest = await exportVaultBackup({
      dir: originBase,
      dbNames: ["store/nido_memory.db", "store/nido_search.db"],
      session,
      destPath: backupFull,
      backupPassword: BACKUP_PW,
    });
    // La cura 1 cobrada en la escena: los compañeros viajan.
    expect(manifest.entries.map((e) => e.path)).toContain("store/conversations.sealed");
  } finally {
    session.lock();
  }
  // El accesorio v1: el mismo respaldo transcodificado a
  // un contenedor de formato 1 con la clave en claro (la
  // construcción local de la batería hermana de S-1).
  const container = readBackupContainer(backupFull);
  const v1Entries = [...container.payloads.entries()].map(([p, data]) => ({
    path: p,
    bytes: data.length,
    sha256: createHash("sha256").update(data).digest("hex"),
    sha256Kind: "bytes",
    data,
  }));
  const v1Manifest = {
    format: "nido-pc-backup",
    version: 1,
    createdAt: "2026-11-16T00:00:00.000Z",
    app: "nido-pc",
    databaseKeyHex: originDek.toString("hex"),
    entries: v1Entries.map(({ data: _data, ...rest }) => rest),
  };
  const v1Header = Buffer.from(JSON.stringify(v1Manifest), "utf8");
  const v1Len = Buffer.alloc(4);
  v1Len.writeUInt32LE(v1Header.length, 0);
  writeFileSync(
    backupV1,
    Buffer.concat([
      Buffer.from("NID1", "latin1"),
      v1Len,
      v1Header,
      ...v1Entries.map((e) => e.data),
    ]),
  );

  await installServices();
}, 300_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  rmSync(originBase, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("El canal D-1(a) · restaurar con la clave del respaldo sin sesión", () => {
  it("caso 11 (V) · sin bóveda no hay puerta: los dos canales devuelven no-vault y la foto dice que no hay bóveda", HEAVY, async () => {
    const preview = await call<Reply>("nido:backup-recover-preview", { srcPath: backupFull });
    expect(preview.ok).toBe(false);
    expect(preview.reason).toBe("no-vault");
    const recover = await call<Reply>("nido:backup-recover", {
      srcPath: backupFull,
      backupPassword: BACKUP_PW,
      newPassword: NEW_PW,
      newPasswordConfirm: NEW_PW,
      noticeAccepted: true,
    });
    expect(recover.ok).toBe(false);
    expect(recover.reason).toBe("no-vault");
    const boot = await call<BootReply>("nido:bootstrap");
    expect(boot.vault.exists).toBe(false);
  });

  it("caso 10 (V) · con sesión viva manda la tarjeta: la escena se siembra y los canales nuevos rechazan con session-open", HEAVY, async () => {
    // La escena: la bóveda del destino nace por su canal y
    // se siembra con su nota, su historial y sus ajustes.
    const created = await call<{ ok: boolean }>("nido:vault-create", { password: DEST_PW });
    expect(created.ok).toBe(true);
    await memoryStore.saveNote({ title: NOTA_DESTINO, body: "la nota del destino" });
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
    expect(await keyManager.writePrivateSetting(PRIVATE_KEY, "valor-del-destino")).toBe(true);

    const preview = await call<Reply>("nido:backup-recover-preview", { srcPath: backupFull });
    expect(preview.ok).toBe(false);
    expect(preview.reason).toBe("session-open");
    const recover = await call<Reply>("nido:backup-recover", {
      srcPath: backupFull,
      backupPassword: BACKUP_PW,
      newPassword: NEW_PW,
      newPasswordConfirm: NEW_PW,
      noticeAccepted: true,
    });
    expect(recover.ok).toBe(false);
    expect(recover.reason).toBe("session-open");
    // La vía de siempre, con la bóveda abierta, sirve como hoy.
    const oldPreview = await call<Reply>("nido:backup-restore-preview", { srcPath: backupFull });
    expect(oldPreview.ok).toBe(true);
    expect(oldPreview.legacy).toBe(false);

    const locked = await call<{ ok: boolean }>("nido:vault-lock");
    expect(locked.ok).toBe(true);
  });

  it("caso 7 (R) · sin aviso no se lee nada: notice-required aun con una ruta que no existe", HEAVY, async () => {
    const r = await call<Reply>("nido:backup-recover", {
      srcPath: path.join(harness.userData, "no-existe-este-respaldo.nidbackup"),
      backupPassword: BACKUP_PW,
      newPassword: NEW_PW,
      newPasswordConfirm: NEW_PW,
      noticeAccepted: false,
    });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("notice-required");
  });

  it("caso 6 (R) · la nueva se dirime antes de leer: no coincidente y, por separado, corta", HEAVY, async () => {
    const before = censusSurgery();
    const mismatch = await call<Reply>("nido:backup-recover", {
      srcPath: backupFull,
      backupPassword: BACKUP_PW,
      newPassword: NEW_PW,
      newPasswordConfirm: `${NEW_PW}-distinta`,
      noticeAccepted: true,
    });
    expect(mismatch.ok).toBe(false);
    expect(mismatch.reason).toBe("new-password-mismatch");
    const short = await call<Reply>("nido:backup-recover", {
      srcPath: backupFull,
      backupPassword: BACKUP_PW,
      newPassword: "corta-1",
      newPasswordConfirm: "corta-1",
      noticeAccepted: true,
    });
    expect(short.ok).toBe(false);
    expect(short.reason).toBe("new-password-too-short");
    expect(censusSurgery()).toEqual(before);
    expect(harness.relaunched).toBe(0);
  });

  it("caso 5 (R) · el legado no entra: el v1 muere en la vista previa y en el gesto, sin tocar un byte", HEAVY, async () => {
    const before = censusSurgery();
    const preview = await call<Reply>("nido:backup-recover-preview", { srcPath: backupV1 });
    expect(preview.ok).toBe(false);
    expect(preview.reason).toBe("legacy-not-admitted");
    expect(preview.legacy).toBe(true);
    const recover = await call<Reply>("nido:backup-recover", {
      srcPath: backupV1,
      newPassword: NEW_PW,
      newPasswordConfirm: NEW_PW,
      noticeAccepted: true,
    });
    expect(recover.ok).toBe(false);
    expect(recover.reason).toBe("legacy-not-admitted");
    expect(censusSurgery()).toEqual(before);
  });

  it("caso 3 (R) · contraseña del respaldo mala: pre-vuelo, destino intacto, intento persistido y la vieja sigue abriendo", HEAVY, async () => {
    const before = censusSurgery();
    const r = await call<Reply>("nido:backup-recover", {
      srcPath: backupFull,
      backupPassword: WRONG_BK_PW,
      newPassword: NEW_PW,
      newPasswordConfirm: NEW_PW,
      noticeAccepted: true,
    });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("backup-password-wrong");
    expect(censusSurgery()).toEqual(before);
    // El asiento persistido, en el fichero de prefs: en
    // esta puerta el intento corre ante nadie y el dueño
    // tiene que poder saberlo al desbloquear.
    expect(prefsOnDisk().surgeryOutcome).toEqual({
      gesture: "restore",
      reason: "backup-password-wrong",
    });
    const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: DEST_PW });
    expect(un.ok).toBe(true);
    const locked = await call<{ ok: boolean }>("nido:vault-lock");
    expect(locked.ok).toBe(true);
  });

  it("caso 4 (R) · el corte sin sesión se deshace en el arranque bloqueado y la puerta lo enseña", HEAVY, async () => {
    const before = seedCutState("early");
    expect(existsSync(path.join(harness.userData, "vault", RESTORE_JOURNAL_FILE))).toBe(true);
    // El arranque bloqueado: los servicios se reinstalan
    // sobre la misma casa, sin desbloquear nada.
    await installServices();
    expect(existsSync(path.join(harness.userData, "vault", RESTORE_JOURNAL_FILE))).toBe(false);
    expect(censusCut()).toEqual(before);
    const boot = await call<BootReply>("nido:bootstrap");
    expect(boot.vault.unlocked).toBe(false);
    expect(boot.restoreUndoneAtBoot).toBe(true);
    const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: DEST_PW });
    expect(un.ok).toBe(true);
    const locked = await call<{ ok: boolean }>("nido:vault-lock");
    expect(locked.ok).toBe(true);
  });

  it("caso 12 (V) · el diario de la vía de siempre también se cobra en el arranque bloqueado", HEAVY, async () => {
    const before = seedCutState("late");
    await installServices();
    expect(existsSync(path.join(harness.userData, "vault", RESTORE_JOURNAL_FILE))).toBe(false);
    expect(censusCut()).toEqual(before);
    const boot = await call<BootReply>("nido:bootstrap");
    expect(boot.restoreUndoneAtBoot).toBe(true);
    const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: DEST_PW });
    expect(un.ok).toBe(true);
    const locked = await call<{ ok: boolean }>("nido:vault-lock");
    expect(locked.ok).toBe(true);
  });

  it("caso 1 (R) · la vuelta entera: el respaldo correcto restaura sin sesión y la nueva abre la bóveda restaurada", HEAVY, async () => {
    // La bóveda perdida tenía protección por hardware: su
    // blob pasa a envolver la misma DEK con el proveedor
    // `dpapi` de la batería (el caso 9 cobra la bajada).
    const vaultDir = path.join(harness.userData, "vault");
    const s = await VaultSession.unlock(vaultDir, [new PasswordCustodyProvider(DEST_PW)]);
    const dek = Buffer.from(s.dek);
    s.lock();
    await writeVaultBlobVerified(vaultDir, new DpapiStubProvider(), dek);
    expect(readVaultBlob(vaultDir).provider).toBe("dpapi");

    // ESC-P1 §5.3: el destino aparta a mano su propio
    // historial particionado antes de la vuelta, el remedio
    // que el aviso de huérfanas prescribe: el respaldo del
    // origen trae su historial como monolito (su casa se
    // construyó a nivel de núcleo, sin migrar) y no puede
    // cubrir las partes del destino, que se nombran por su
    // conversación; la restauración no las deja varadas con
    // una clave que la bóveda recuperada no guardaría.
    rmSync(path.join(harness.userData, "store", "conversations"), {
      recursive: true,
      force: true,
    });
    const relaunchedBefore = harness.relaunched;
    const r = await call<Reply>("nido:backup-recover", {
      srcPath: backupFull,
      backupPassword: BACKUP_PW,
      newPassword: NEW_PW,
      newPasswordConfirm: NEW_PW,
      noticeAccepted: true,
    });
    expect(r.ok).toBe(true);
    expect(r.custodyLevel).toBe("contrasena");
    expect(r.custodyDropped).toBe(true);
    expect(harness.relaunched).toBe(relaunchedBefore + 1);
    expect(harness.exited).toBe(0);

    const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: NEW_PW });
    expect(un.ok).toBe(true);
    const boot = await call<BootReply>("nido:bootstrap");
    expect(boot.conversations.map((c) => c.id)).toEqual(["conv-origen-d1a"]);
    stashedOutcome = boot.surgeryOutcome ?? null;
  });

  it("caso 9 (R) · el desenlace se enseña tras el desbloqueo y la custodia bajada se declara", HEAVY, async () => {
    expect(stashedOutcome).not.toBeNull();
    expect(stashedOutcome?.gesture).toBe("restore");
    expect(stashedOutcome?.reason).toBe("recovered-password-reset");
    expect(stashedOutcome?.custodyLevel).toBe("contrasena");
    expect(stashedOutcome?.custodyDropped).toBe(true);
  });

  it("caso 2 (R) · la vieja ya no abre: wrong-password con la de siempre y apertura con la nueva", HEAVY, async () => {
    const locked = await call<{ ok: boolean }>("nido:vault-lock");
    expect(locked.ok).toBe(true);
    const old = await call<{ ok: boolean; reason?: string }>("nido:vault-unlock", {
      password: DEST_PW,
    });
    expect(old.ok).toBe(false);
    expect(old.reason).toBe("wrong-password");
    const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: NEW_PW });
    expect(un.ok).toBe(true);
  });

  it("caso 8 (R) · los compañeros viajan por esta puerta: historial, ajustes y almacén del origen, y la nota del destino fuera", HEAVY, async () => {
    const boot = await call<BootReply>("nido:bootstrap");
    expect(boot.conversations.map((c) => c.id)).toEqual(["conv-origen-d1a"]);
    expect(await settings.getActiveModelId("llm")).toBe(ORIGIN_MODEL);
    expect(await settings.getDisabledToolNames()).toEqual([ORIGIN_TOOL_OFF]);
    expect(await keyManager.readPrivateSetting(PRIVATE_KEY)).toBe("valor-del-origen");
    // La nota se cobra sobre el fichero restaurado, y no
    // por el almacén en proceso: su conexión es la única
    // del DatabaseManager, abierta con la clave del
    // destino sobre el fichero que la restauración
    // sustituyó por renombre, y sigue sirviendo el inodo
    // viejo hasta el relanzamiento que el propio gesto
    // hace al salir (medido en la primera corrida en
    // verde: el almacén en proceso devolvía la nota del
    // destino con el historial, los ajustes y el almacén
    // seguro ya en los del origen). En producción nadie
    // sirve una nota tras restaurar sin reabrir la app.
    // Y la casa del origen se construye a nivel de núcleo,
    // sin el esquema de la app: la verdad de la
    // sustitución para esta base es la igualdad de bytes
    // con el fichero del origen, que nunca contuvo la
    // nota del destino.
    const restoredMem = readFileSync(path.join(harness.userData, "store", "nido_memory.db"));
    const originMem = readFileSync(path.join(originBase, "store", "nido_memory.db"));
    expect(sha(restoredMem)).toBe(sha(originMem));
    const restoredMarker = readFileSync(
      path.join(harness.userData, "store", "nido_memory.db.format.json"),
    );
    const originMarker = readFileSync(
      path.join(originBase, "store", "nido_memory.db.format.json"),
    );
    expect(sha(restoredMarker)).toBe(sha(originMarker));
  });
});
