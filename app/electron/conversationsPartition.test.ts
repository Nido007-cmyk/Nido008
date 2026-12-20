/**
 * ESC-P1 · La batería de la partición del historial (los
 * grupos 1 a 9 y 12 del §6 del papel PREP-ESCP1): el
 * almacén pasa de un monolito sellado a una parte sellada
 * por conversación más un índice con el censo, y cada
 * corte (migración, borrado, corrupción, restauración)
 * deja el historial entero en una forma o en la otra,
 * nunca una mezcla silenciosa.
 *
 * El arnés es el de servicios reales de la casa (doble de
 * Electron, canales reales): la bóveda se crea por su
 * canal, los estados en disco se siembran sellados con la
 * DEK de la sesión (desenvuelta aquí por la vía del
 * núcleo) y cada desenlace se cobra en la foto del
 * bootstrap y en el disco, que son las dos superficies
 * que la persona ve.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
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
}));

vi.mock("electron", () => ({
  app: {
    getPath: (_name: string) => harness.userData,
    getAppPath: () => harness.userData,
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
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

import {
  installServices,
  dirs,
  conversations,
  saveConversations,
  conversationSealedFiles,
  managedDbNamesFromBase,
  dismantleVaultForSurgery,
  session,
} from "./services.ts";
import {
  asIndex,
  censusOf,
  conversationsDir,
  indexPath,
  monolithPath,
  partFileFor,
  sealJson,
  unsealJson,
  writeIndex,
  writePart,
  CONVERSATIONS_INDEX_FORMAT,
  type ConversationsIndex,
} from "./conversationsStore.ts";
import { PasswordCustodyProvider, unlockVaultWith } from "../../src/security/keyVault.js";
import { exportVaultBackup, restoreVaultBackup } from "../../src/security/backupCaller.js";

const PASS = "sonda-escp1-particion";
const BACKUP_PW = "respaldo-escp1-particion";
const HEAVY = { timeout: 180_000 };

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

interface PhotoConversation {
  id: string;
  updatedAt: string;
  turns: Array<{ text: string }>;
}
interface Photo {
  conversations: PhotoConversation[];
  dataNotice: string | null;
}

let dek: Buffer;

function storeDir(): string {
  return dirs().store;
}
function convDir(): string {
  return conversationsDir(storeDir());
}

function conv(id: string, turnCount: number, updatedAt: string) {
  return {
    id,
    title: `Conversación ${id}`,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt,
    summary: null,
    summarizedTurns: 0,
    turns: Array.from({ length: turnCount }, (_, i) => ({
      role: i % 2 === 0 ? ("user" as const) : ("assistant" as const),
      text: `${id}-turno-${i}`,
      at: updatedAt,
    })),
  };
}

function wipeStore(): void {
  rmSync(convDir(), { recursive: true, force: true });
  rmSync(monolithPath(storeDir()), { force: true });
}

function seedMonolith(list: ReturnType<typeof conv>[]): void {
  wipeStore();
  writeFileSync(monolithPath(storeDir()), sealJson(dek, list));
}

function seedPartition(list: ReturnType<typeof conv>[], gone: string[] = []): void {
  wipeStore();
  mkdirSync(convDir(), { recursive: true });
  for (const c of list) writePart(storeDir(), dek, c);
  writeIndex(storeDir(), dek, {
    format: CONVERSATIONS_INDEX_FORMAT,
    parts: censusOf(list),
    gone,
  });
}

function readIndex(): ConversationsIndex {
  const idx = asIndex(unsealJson(dek, readFileSync(indexPath(storeDir()))));
  if (!idx) throw new Error("el índice en disco no tiene su forma");
  return idx;
}

async function lockUnlock(): Promise<Photo> {
  await call("nido:vault-lock");
  const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: PASS });
  expect(un.ok).toBe(true);
  return call<Photo>("nido:bootstrap");
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-escp1-"));
  await installServices();
  const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASS });
  expect(created.ok).toBe(true);
  const unwrapped = await unlockVaultWith(dirs().vault, [new PasswordCustodyProvider(PASS)]);
  dek = unwrapped.dek;
}, 180_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("ESC-P1 · la partición del historial", () => {
  it("1 · el monolito migra a partes con su índice y la foto sirve el historial entero", HEAVY, async () => {
    const list = [
      conv("alfa", 2, "2026-02-01T00:00:00.000Z"),
      conv("beta", 3, "2026-02-03T00:00:00.000Z"),
      conv("gamma", 1, "2026-02-02T00:00:00.000Z"),
    ];
    seedMonolith(list);
    const photo = await lockUnlock();
    expect(photo.conversations.map((c) => c.id).sort()).toEqual(["alfa", "beta", "gamma"]);
    expect(photo.conversations.find((c) => c.id === "beta")?.turns).toHaveLength(3);
    // En disco: el monolito se retiró y cada conversación
    // vive en su parte, nombrada por su sha256 (nunca el id
    // en claro), con el índice censando las tres.
    expect(existsSync(monolithPath(storeDir()))).toBe(false);
    for (const c of list) {
      const name = partFileFor(c.id);
      expect(name).toMatch(/^[0-9a-f]{64}\.sealed$/);
      expect(name.includes(c.id)).toBe(false);
      expect(existsSync(path.join(convDir(), name))).toBe(true);
    }
    const idx = readIndex();
    expect(idx.parts.map((p) => p.id)).toEqual(["alfa", "beta", "gamma"]);
    expect(idx.parts.find((p) => p.id === "beta")?.turns).toBe(3);
    expect(idx.gone).toEqual([]);
  });

  it("2 · una migración que no verifica deja el monolito intacto y sirve su lista", HEAVY, async () => {
    // La inyección de la no-verificación, sin ganchos: el
    // monolito trae dos conversaciones con el MISMO id, así
    // que las dos escriben la misma parte (la segunda pisa
    // la primera) y al desellar para verificar, la primera
    // ya no casa con su entrada en memoria. La migración
    // se aborta entera, como manda §3.2 paso 4.
    const list = [
      conv("delta", 2, "2026-03-01T00:00:00.000Z"),
      conv("delta", 3, "2026-03-02T00:00:00.000Z"),
    ];
    seedMonolith(list);
    const photo = await lockUnlock();
    expect(photo.conversations.map((c) => c.turns.length).sort()).toEqual([2, 3]);
    expect(existsSync(monolithPath(storeDir()))).toBe(true);
    expect(existsSync(indexPath(storeDir()))).toBe(false);
    expect(existsSync(path.join(convDir(), partFileFor("delta")))).toBe(false);
    // Con el monolito ya sano, el siguiente desbloqueo
    // reintenta la migración y la cierra.
    seedMonolith([conv("delta", 2, "2026-03-01T00:00:00.000Z")]);
    await lockUnlock();
    expect(existsSync(monolithPath(storeDir()))).toBe(false);
    expect(existsSync(indexPath(storeDir()))).toBe(true);
  });

  it("3 · una parte corrupta se pone en cuarentena sola y las demás cargan intactas", HEAVY, async () => {
    const list = [
      conv("alfa", 2, "2026-02-01T00:00:00.000Z"),
      conv("beta", 3, "2026-02-03T00:00:00.000Z"),
      conv("gamma", 1, "2026-02-02T00:00:00.000Z"),
    ];
    seedPartition(list);
    const betaPath = path.join(convDir(), partFileFor("beta"));
    const raw = readFileSync(betaPath);
    raw[raw.length - 5] = raw[raw.length - 5] ^ 0xff;
    writeFileSync(betaPath, raw);
    const photo = await lockUnlock();
    expect(photo.conversations.map((c) => c.id).sort()).toEqual(["alfa", "gamma"]);
    expect(photo.dataNotice).toBe("corrupt");
    expect(existsSync(betaPath)).toBe(false);
    const quarantined = readdirSync(convDir()).filter((n) => n.includes(".corrupt-"));
    expect(quarantined).toHaveLength(1);
    expect(readIndex().parts.map((p) => p.id).sort()).toEqual(["alfa", "gamma"]);
    // Y la cuarentena inmóvil no cierra la bóveda: un
    // directorio con el nombre de una parte huérfana no se
    // lee, y su renombrado durable no aterriza en Linux
    // (en Windows la cuarentena sí lo mueve: las dos
    // salidas son la misma conducta, la carga sigue con
    // las demás y la huérfana no se sirve, con su marca).
    // Antes de la guarda, este caso lanzaba fuera de la
    // carga y el desbloqueo entero caía.
    mkdirSync(path.join(convDir(), partFileFor("huerfana")), { recursive: true });
    const photo2 = await lockUnlock();
    expect(photo2.conversations.map((c) => c.id).sort()).toEqual(["alfa", "gamma"]);
    expect(photo2.dataNotice).toBe("corrupt");
    rmSync(path.join(convDir(), partFileFor("huerfana")), { recursive: true, force: true });
  });

  it("4 · sin índice válido, el índice se reconstruye por censo y nada se pierde", HEAVY, async () => {
    const list = [
      conv("alfa", 2, "2026-02-01T00:00:00.000Z"),
      conv("beta", 3, "2026-02-03T00:00:00.000Z"),
    ];
    seedPartition(list);
    rmSync(indexPath(storeDir()), { force: true });
    let photo = await lockUnlock();
    expect(photo.conversations.map((c) => c.id).sort()).toEqual(["alfa", "beta"]);
    expect(readIndex().parts.map((p) => p.id).sort()).toEqual(["alfa", "beta"]);
    // Y con el índice presente pero ilegible: la marca de
    // EV-P3 («no se pudo leer») y la misma reconstrucción.
    writeFileSync(indexPath(storeDir()), Buffer.from("esto no es un índice sellado"));
    photo = await lockUnlock();
    expect(photo.conversations.map((c) => c.id).sort()).toEqual(["alfa", "beta"]);
    expect(photo.dataNotice).toBe("unreadable");
    expect(readIndex().parts.map((p) => p.id).sort()).toEqual(["alfa", "beta"]);
  });

  it("5 · el guardado dirigido escribe la parte tocada y solo ella", HEAVY, async () => {
    const list = [
      conv("alfa", 2, "2026-02-01T00:00:00.000Z"),
      conv("beta", 3, "2026-02-03T00:00:00.000Z"),
      conv("gamma", 1, "2026-02-02T00:00:00.000Z"),
    ];
    seedPartition(list);
    await lockUnlock();
    const alfaBefore = readFileSync(path.join(convDir(), partFileFor("alfa")));
    const gammaBefore = readFileSync(path.join(convDir(), partFileFor("gamma")));
    const beta = conversations.find((c) => c.id === "beta");
    if (!beta) throw new Error("beta no está cargada");
    beta.turns.push({
      role: "user" as const,
      text: "beta-turno-3",
      at: "2026-02-04T00:00:00.000Z",
    });
    beta.updatedAt = "2026-02-04T00:00:00.000Z";
    await saveConversations("beta");
    expect(readFileSync(path.join(convDir(), partFileFor("alfa"))).equals(alfaBefore)).toBe(true);
    expect(readFileSync(path.join(convDir(), partFileFor("gamma"))).equals(gammaBefore)).toBe(true);
    const betaNow = unsealJson(dek, readFileSync(path.join(convDir(), partFileFor("beta")))) as {
      turns: unknown[];
    };
    expect(betaNow.turns).toHaveLength(4);
    expect(readIndex().parts.find((p) => p.id === "beta")?.turns).toBe(4);
  });

  it("6 · el borrado deja tumba antes de borrar la parte, y la tumba impide la resurrección", HEAVY, async () => {
    // El estado viene del grupo 5: alfa, beta (4 turnos) y
    // gamma particionadas y cargadas.
    const betaPart = readFileSync(path.join(convDir(), partFileFor("beta")));
    const at = conversations.findIndex((c) => c.id === "beta");
    if (at < 0) throw new Error("beta no está cargada");
    conversations.splice(at, 1);
    await saveConversations();
    const idx = readIndex();
    expect(idx.parts.map((p) => p.id).sort()).toEqual(["alfa", "gamma"]);
    expect(idx.gone).toContain("beta");
    expect(existsSync(path.join(convDir(), partFileFor("beta")))).toBe(false);
    // El corte de borrado: la parte reaparece en disco sin
    // que el índice la liste (el proceso murió tras escribir
    // la tumba y antes de borrar el fichero, y el fichero
    // vuelve por una copia). La tumba manda: no resucita.
    writeFileSync(path.join(convDir(), partFileFor("beta")), betaPart);
    const photo = await lockUnlock();
    expect(photo.conversations.map((c) => c.id).sort()).toEqual(["alfa", "gamma"]);
    expect(existsSync(path.join(convDir(), partFileFor("beta")))).toBe(false);
    expect(readIndex().gone).not.toContain("beta");
  });

  it("7 · la parte huérfana sin tumba se adopta: el corte de creación no pierde el turno", HEAVY, async () => {
    const list = [
      conv("alfa", 2, "2026-02-01T00:00:00.000Z"),
      conv("beta", 3, "2026-02-03T00:00:00.000Z"),
    ];
    seedPartition(list);
    // La parte de gamma aterrizó y el índice no: el corte
    // exacto de un asentamiento a mitad de su guardado.
    writePart(storeDir(), dek, conv("gamma", 1, "2026-02-02T00:00:00.000Z"));
    const photo = await lockUnlock();
    expect(photo.conversations.map((c) => c.id).sort()).toEqual(["alfa", "beta", "gamma"]);
    expect(readIndex().parts.map((p) => p.id)).toContain("gamma");
  });

  it("8 · el estado mixto fusiona: el monolito dona y la partición manda en lo suyo", HEAVY, async () => {
    seedPartition([
      conv("alfa", 2, "2026-02-01T00:00:00.000Z"),
      conv("beta", 3, "2026-02-03T00:00:00.000Z"),
    ]);
    // Una estancia en una build vieja dejó un monolito con
    // una beta más larga y una conversación que la
    // partición no tiene.
    writeFileSync(
      monolithPath(storeDir()),
      sealJson(dek, [
        conv("beta", 5, "2026-02-05T00:00:00.000Z"),
        conv("gamma", 1, "2026-02-02T00:00:00.000Z"),
      ]),
    );
    const photo = await lockUnlock();
    expect(photo.conversations.map((c) => c.id).sort()).toEqual(["alfa", "beta", "gamma"]);
    expect(photo.conversations.find((c) => c.id === "beta")?.turns).toHaveLength(5);
    expect(photo.conversations.find((c) => c.id === "alfa")?.turns).toHaveLength(2);
    expect(existsSync(monolithPath(storeDir()))).toBe(false);
  });

  it("9 · el registro de la rotación nombra el índice, cada parte y el monolito si vive", HEAVY, async () => {
    const files = conversationSealedFiles();
    const expected = [
      indexPath(storeDir()),
      path.join(convDir(), partFileFor("alfa")),
      path.join(convDir(), partFileFor("beta")),
      path.join(convDir(), partFileFor("gamma")),
    ];
    expect(new Set(files)).toEqual(new Set(expected));
    writeFileSync(monolithPath(storeDir()), sealJson(dek, []));
    expect(new Set(conversationSealedFiles())).toEqual(
      new Set([...expected, monolithPath(storeDir())]),
    );
    rmSync(monolithPath(storeDir()), { force: true });
  });

  it("12 · el respaldo lleva la partición y la restauración la sirve entera", HEAVY, async () => {
    const list = [
      conv("alfa", 2, "2026-02-01T00:00:00.000Z"),
      conv("beta", 3, "2026-02-03T00:00:00.000Z"),
    ];
    seedPartition(list);
    await lockUnlock();
    if (!session) throw new Error("sin sesión para respaldar");
    const dest = path.join(harness.userData, "respaldo-escp1.nidbackup");
    const manifest = await exportVaultBackup({
      dir: dirs().base,
      dbNames: managedDbNamesFromBase(),
      session,
      destPath: dest,
      backupPassword: BACKUP_PW,
    });
    const entryPaths = manifest.entries.map((e) => e.path);
    expect(entryPaths).toContain("store/conversations/index.sealed");
    expect(entryPaths).toContain(`store/conversations/${partFileFor("alfa")}`);
    expect(entryPaths).toContain(`store/conversations/${partFileFor("beta")}`);
    // El destino pierde su historial y lo recupera del
    // respaldo: la carga sirve las dos conversaciones con
    // sus turnos, desde las partes restauradas. La
    // restauración corre tras el desmontaje de cirugía,
    // como por su puerta (con mangos vivos sobre la base
    // de memoria, Windows no deja sustituirla).
    await dismantleVaultForSurgery();
    wipeStore();
    await restoreVaultBackup({
      dir: dirs().base,
      vaultDir: dirs().vault,
      srcPath: dest,
      providers: [new PasswordCustodyProvider(PASS)],
      backupPassword: BACKUP_PW,
    });
    const photo = await lockUnlock();
    expect(photo.conversations.map((c) => c.id).sort()).toEqual(["alfa", "beta"]);
    expect(photo.conversations.find((c) => c.id === "beta")?.turns).toHaveLength(3);
    expect(photo.conversations.find((c) => c.id === "beta")?.turns[0].text).toBe("beta-turno-0");
  });
});
