/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Ronda 14 · H-2 — la guarda de vuelo de la familia de
 * paquetes en el principal, y los gestos que leen su `busy`.
 *
 * La caza midió los tres manejadores de la familia
 * (`nido:pack-install`, `nido:pack-import-path`,
 * `nido:pack-remove`) sin guarda ninguna: sesión, y al
 * acto. Dos actos concurrentes comparten el `.part` y los
 * dos diarios leer-modificar-escribir, y se pisan. La cura
 * es la forma de la casa (`loadInFlight`): una sola bandera
 * de familia en el principal con rechazo nombrado
 * (`pack-busy`) y limpieza en `finally`, y la cabeza de los
 * tres gestos de la vista leyendo el `busy` que sus botones
 * ya leen por ellos.
 *
 * La escena es el arnés de servicios reales de la casa
 * (doble de Electron y manejadores cobrados por canal),
 * con la diferencia que esta pieza necesita: la
 * confirmación de la importación se DETIENE (el doble no
 * responde hasta que el caso la suelta), así que el acto
 * queda en vuelo de verdad mientras el caso llama a los
 * otros dos canales. El fichero de la puerta es el pack
 * real del Esencial, con su manifiesto firmado real, del
 * zip de la tienda que la batería de la puerta ya consume.
 *
 * Nacimiento: R1 y R2 en rojo (el acto concurrente corre:
 * la retirada devuelve su desenlace de siempre y la
 * instalación procede a descargar), R3 en rojo (ningún
 * gesto lee `busy` en su cabeza), V1 y V2 verdes en las
 * dos formas (la bandera se libera en el éxito y en el
 * fallo, y los actos secuenciales salen como siempre).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
  confirmRequests: [] as Array<Record<string, unknown>>,
  confirmMode: "approve" as "approve" | "hold",
  heldConfirmId: null as string | null,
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

import { installServices } from "./services.ts";
import { sceneSkipped } from "../../src/test/sceneGate.js";
import { readAppSource } from "../src/App/appSource.testkit.js";

const PASSWORD = "sonda-r14-vuelo";
const ESENCIAL_ZIP = path.join(
  homedir(),
  "workspace/your_files/salvora-packs/salvora-esencial-edicion-2026-11.zip",
);

// F-14 (auditoría de Claude a PC): el zip de la tienda
// vive fuera del repo, en los ficheros del dueño; la
// suite entera lo consume y pasa por la puerta de escena
// declarada, en la forma de las demás baterías de escena
// de la casa: con el fichero presente corre entera; en un
// clon sin él, el salto se declara con
// NIDO_TEST_ALLOW_MISSING_RESOURCES=1 o la ausencia
// truena con su nombre, nunca en silencio.
const SCENE_OFF = sceneSkipped("packFlightWiring", [ESENCIAL_ZIP]);

const event = {
  sender: {
    send: (channel: string, payload: { id?: string }) => {
      if (channel === "nido:confirm-request" && typeof payload?.id === "string") {
        harness.confirmRequests.push({ ...payload });
        if (harness.confirmMode === "hold") {
          harness.heldConfirmId = payload.id;
          return;
        }
        const id = payload.id;
        setTimeout(() => respondConfirm(id, true), 10);
      }
    },
  },
  senderFrame: { url: "nido://app/index.html" },
};

function respondConfirm(id: string, approved: boolean): void {
  const fn = harness.listeners.get("nido:confirm-response");
  fn?.({ sender: { getURL: () => "nido://app/index.html" } }, { id, approved });
}

type PackReply = {
  ok: boolean;
  reason?: string;
  rows?: unknown[];
  outcome?: { status: string; reason?: string };
};

function call(channel: string, args?: unknown): Promise<PackReply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<PackReply>;
}

/** Espera a que la confirmación de la importación quede detenida en el doble. */
async function waitHeldConfirm(): Promise<void> {
  for (let i = 0; i < 240; i++) {
    if (harness.heldConfirmId) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error("la confirmación de la importación nunca llegó al doble");
}

/** Las entradas de un zip, leídas sin herramientas externas (la forma de la batería de la puerta). */
function zipEntries(zipPath: string): Map<string, Buffer> {
  const buf = readFileSync(zipPath);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65536); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error(`no end-of-central-directory in ${zipPath}`);
  const count = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error("bad central directory");
    const method = buf.readUInt16LE(off + 10);
    const csize = buf.readUInt32LE(off + 20);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const name = buf.toString("utf8", off + 46, off + 46 + nameLen);
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(dataStart, dataStart + csize);
    out.set(name, method === 8 ? inflateRawSync(raw) : Buffer.from(raw));
    off += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

let staging = "";
let corpusDir = "";

function stageFromZip(sqliteName: string): string {
  const entries = zipEntries(ESENCIAL_ZIP);
  const bytes = entries.get(sqliteName);
  const manifest = entries.get(`${sqliteName}.json`);
  if (!bytes || !manifest) throw new Error(`el zip no trae ${sqliteName} con su manifiesto`);
  const chosen = path.join(staging, sqliteName);
  writeFileSync(chosen, bytes);
  writeFileSync(`${chosen}.json`, manifest);
  return chosen;
}

beforeAll(async () => {
  if (SCENE_OFF) return;
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-r14-vuelo-"));
  staging = path.join(harness.userData, "elegidos");
  mkdirSync(staging, { recursive: true });
  corpusDir = path.join(harness.userData, "store", "packs", "corpus");
  await installServices();
  const created = await call("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  if (SCENE_OFF) return;
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe.skipIf(SCENE_OFF)("ronda 14 · H-2 · la guarda de vuelo de la familia de paquetes", () => {
  it("R1 · una retirada durante una importación detenida en su confirmación sale pack-busy sin tocar nada", async () => {
    const chosen = stageFromZip("nido-esencial.sqlite");
    harness.confirmMode = "hold";
    const importing = call("nido:pack-import-path", { path: chosen });
    await waitHeldConfirm();
    const rem = await call("nido:pack-remove", { filename: "nido-esencial" });
    // Sin tocar nada: el fichero aún no se ha copiado a la
    // carpeta de paquetes (la confirmación sigue detenida).
    const copied = existsSync(path.join(corpusDir, "nido-esencial.sqlite"));
    // La confirmación se suelta ANTES de afirmar: un rojo de
    // nacimiento no puede dejar el acto detenido ni el doble
    // en modo detención para los casos siguientes.
    respondConfirm(harness.heldConfirmId!, true);
    harness.heldConfirmId = null;
    harness.confirmMode = "approve";
    const imp = await importing;
    expect(rem.ok).toBe(false);
    expect(rem.reason).toBe("pack-busy");
    expect(copied).toBe(false);
    expect(imp.ok).toBe(true);
    expect(imp.outcome?.status).toBe("imported");
  }, 120_000);

  it("R2 · una instalación durante la misma detención sale pack-busy, con la foto del acto en curso y sin descarga", async () => {
    const chosen = stageFromZip("nido-esencial-e5.sqlite");
    harness.confirmMode = "hold";
    const importing = call("nido:pack-import-path", { path: chosen });
    await waitHeldConfirm();
    const inst = await call("nido:pack-install", { id: "nido-crisis" });
    const rowsIsPhoto = Array.isArray(inst.rows);
    // Ninguna descarga arrancó: ni el fichero ni su .part.
    const crisisCopied = existsSync(path.join(corpusDir, "nido-crisis.sqlite"));
    const crisisPart = existsSync(path.join(corpusDir, "nido-crisis.sqlite.part"));
    // La confirmación se suelta ANTES de afirmar, como en R1.
    respondConfirm(harness.heldConfirmId!, true);
    harness.heldConfirmId = null;
    harness.confirmMode = "approve";
    const imp = await importing;
    expect(inst.ok).toBe(false);
    expect(inst.reason).toBe("pack-busy");
    expect(rowsIsPhoto).toBe(true);
    expect(crisisCopied).toBe(false);
    expect(crisisPart).toBe(false);
    expect(imp.ok).toBe(true);
    expect(imp.outcome?.status).toBe("imported");
  }, 120_000);

  it("R3 · contrato de la vista: los tres gestos leen busy en su cabeza antes de fijarlo, y el arrastre entra por el gesto guardado", () => {
    const src = readAppSource();
    const gestures: Array<[string, string]> = [
      ["const install = async (row: PackRowView)", "const importFromPath"],
      ["const importFromPath = async (path: string, ignoredNames: string[] = [])", "const importFromFile"],
      ["const remove = async (row: PackRowView)", "return ("],
    ];
    for (const [start, end] of gestures) {
      const i = src.indexOf(start);
      expect(i, start).toBeGreaterThan(-1);
      const body = src.slice(i, src.indexOf(end, i));
      const read = body.indexOf("if (busy != null) return;");
      const set = body.indexOf("setBusy(");
      expect(read, start).toBeGreaterThan(-1);
      expect(set, start).toBeGreaterThan(-1);
      expect(read).toBeLessThan(set);
    }
    // El arrastre no gana camino propio: entra por
    // importFromFile → importFromPath, el gesto guardado.
    // §B-397: los literales cobran la forma de la tanda
    // de los gestos (la caída se lee entera y los demás
    // ficheros viajan nombrados en ignoredNames); la
    // conducta guardada es la misma: sin camino propio.
    expect(src).toContain("importFromFile(files?.[0], ignored)");
    expect(src).toContain("void importFromPath(window.nido.packFilePath(file), ignoredNames)");
  });

  it("V1 · tras un acto que la puerta rechaza, el acto siguiente de la familia procede: la bandera se libera también en el fallo", async () => {
    const garbage = path.join(staging, "danado.sqlite");
    writeFileSync(garbage, Buffer.from("esto no es un paquete sqlite"));
    const entries = zipEntries(ESENCIAL_ZIP);
    writeFileSync(`${garbage}.json`, entries.get("nido-esencial.sqlite.json")!);
    const rejected = await call("nido:pack-import-path", { path: garbage });
    expect(rejected.ok).toBe(true);
    expect(rejected.outcome?.status).toBe("rejected");
    // El acto siguiente procede (la retirada del Esencial
    // importado en R1): no sale pack-busy.
    const rem = await call("nido:pack-remove", { filename: "nido-esencial" });
    expect(rem.reason).toBeUndefined();
    expect(rem.ok).toBe(true);
  }, 120_000);

  it("V2 · dos actos secuenciales ordinarios (importar y después quitar el mismo paquete) salen con sus desenlaces de siempre", async () => {
    const chosen = stageFromZip("nido-esencial.sqlite");
    const imp = await call("nido:pack-import-path", { path: chosen });
    expect(imp.ok).toBe(true);
    expect(imp.outcome?.status).toBe("imported");
    const rem = await call("nido:pack-remove", { filename: "nido-esencial" });
    expect(rem.ok).toBe(true);
    expect(rem.reason).toBeUndefined();
  }, 120_000);
});
