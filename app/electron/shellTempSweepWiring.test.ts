/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de la cura de la ronda 3 de la caza post-E12
 * (temporales en claro fuera de la bóveda): los dos
 * directorios temporales de la carcasa, `export-tmp` (el
 * Markdown de la conversación que el arrastre del sistema
 * lee de un fichero real) y `paste-tmp` (el adjunto pegado
 * mientras se extrae su texto), quedaban en claro para
 * siempre: el arrastre no borraba nunca tras la entrega y
 * el temporal de pegado solo se borraba en el `finally`
 * de su turno, así que una muerte del proceso a mitad de
 * turno lo dejaba huérfano eterno. La cura es la barrida
 * de la vía hermana de colecciones llevada a los dos
 * bordes de la sesión: un ayudante, `sweepShellTempDirs`,
 * invocado al bloquear y al desbloquear. El arrastre NO
 * lleva borrado tras la entrega (startDrag no tiene fin
 * observable: el sistema lee el fichero a la suelta, tras
 * volver el manejador) y el caso 4 lo fija como guarda.
 *
 * La escena corre contra los servicios reales con el
 * doble de Electron de la casa y la bóveda real en un
 * directorio temporal; las invocaciones de la barrida son
 * `void`, así que los casos de borde esperan la condición
 * con sondeo acotado, como el arnés de la descarga.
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
  dragCalls: [] as { file: string }[],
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
    fromWebContents: () => ({ isDestroyed: () => false }),
    getAllWindows: () => [],
  },
  ipcMain: {
    handle: (channel: string, fn: unknown) => {
      harness.handlers.set(channel, fn as never);
    },
    on: () => undefined,
  },
  clipboard: { writeText: () => undefined },
  dialog: {
    showSaveDialog: async () => ({ canceled: true, filePath: "" }),
    showOpenDialog: async () => ({ canceled: true, filePaths: [] as string[] }),
  },
  nativeImage: { createFromPath: () => ({ isEmpty: () => false }) },
  shell: { openExternal: async () => undefined },
}));

// La bendición de origen entra por su sede real (appUrl.ts, la
// misma que shell.ts re-exporta), como en modelDownloadLock.test.ts.
vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import * as services from "./services.ts";
import { installServices } from "./services.ts";

// El ayudante bajo cura, leído por el espacio de nombres:
// antes de la cura no existe y los casos que lo nombran
// nacen en rojo sin tumbar las guardas del fichero.
const sweepShellTempDirs = (
  services as unknown as { sweepShellTempDirs?: () => Promise<number> }
).sweepShellTempDirs;

const event = {
  sender: {
    startDrag: (arg: { file: string }) => {
      harness.dragCalls.push(arg);
    },
  },
  senderFrame: { url: "nido://app/index.html" },
};

type Reply = { ok: boolean; reason?: string };

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor(cond: () => boolean, timeoutMs: number, label: string): Promise<void> {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > timeoutMs) throw new Error(`espera agotada: ${label}`);
    await sleep(100);
  }
}

const PASSWORD = "sonda-temporales-ronda-3";
const exportTmp = () => path.join(harness.userData, "export-tmp");
const pasteTmp = () => path.join(harness.userData, "paste-tmp");
const photoTmp = () => path.join(harness.userData, "photo-tmp");
const importCache = () => path.join(harness.userData, "store", "import-cache");

function seed(dir: string, name: string, content: string): string {
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  writeFileSync(file, content, "utf8");
  return file;
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-shell-temp-sweep-"));
  // El icono que el canal de arrastre busca en el camino de
  // la app: el doble de nativeImage lo da por bueno, pero el
  // canal exige primero que el fichero exista.
  mkdirSync(path.join(harness.userData, "public"), { recursive: true });
  writeFileSync(path.join(harness.userData, "public", "mascot-nido.png"), "icono-doble");
  await installServices();
}, 60_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("la barrida de temporales de la carcasa en los bordes de la sesión", () => {
  it("1 · la barrida vacía export-tmp y devuelve la cuenta", async () => {
    seed(exportTmp(), "conversacion-uno.md", "# Uno\n");
    seed(exportTmp(), "conversacion-dos.md", "# Dos\n");
    expect(sweepShellTempDirs).toBeTypeOf("function");
    const deleted = await sweepShellTempDirs!();
    expect(deleted).toBe(2);
    expect(readdirSync(exportTmp())).toEqual([]);
  }, 60_000);

  it("2 · al bloquear, el fichero de arrastre de la sesión desaparece", async () => {
    const created = await call("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
    const content = "# Conversación de prueba\n\nPersona: hola\n\nNIDO: hola\n";
    const drag = await call("nido:export-drag-start", {
      fileName: "conversacion.md",
      content,
    });
    expect(drag.ok).toBe(true);
    const file = path.join(exportTmp(), "conversacion.md");
    expect(existsSync(file)).toBe(true);
    const lock = await call("nido:vault-lock");
    expect(lock.ok).toBe(true);
    await waitFor(() => !existsSync(file), 12_000, "el fichero de arrastre desaparece al bloquear");
  }, 60_000);

  it("3 · a la apertura, los restos de export-tmp de un proceso anterior desaparecen", async () => {
    const leftover = seed(exportTmp(), "resto-proceso-anterior.md", "# Resto\n");
    const unlocked = await call("nido:vault-unlock", { password: PASSWORD });
    expect(unlocked.ok).toBe(true);
    await waitFor(
      () => !existsSync(leftover),
      12_000,
      "el resto de export-tmp desaparece al desbloquear",
    );
  }, 60_000);

  it("4 · guarda: el arrastre sigue entregando y su fichero sigue ahí al volver el manejador", async () => {
    const content = "# Otra conversación\n\nPersona: sigue\n";
    const before = harness.dragCalls.length;
    const drag = await call("nido:export-drag-start", {
      fileName: "otra.md",
      content,
    });
    expect(drag.ok).toBe(true);
    const file = path.join(exportTmp(), "otra.md");
    expect(harness.dragCalls.length).toBe(before + 1);
    expect(harness.dragCalls[harness.dragCalls.length - 1].file).toBe(file);
    // Sin borrado tras la entrega, hoy ni tras la cura: el
    // sistema lee el fichero a la suelta, que aún no ocurrió.
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, "utf8")).toBe(content);
    await sleep(300);
    expect(existsSync(file)).toBe(true);
  }, 60_000);

  it("5 · la barrida vacía también paste-tmp", async () => {
    const orphan = seed(pasteTmp(), "pegado-huerfano", "contenido pegado");
    expect(sweepShellTempDirs).toBeTypeOf("function");
    await sweepShellTempDirs!();
    expect(existsSync(orphan)).toBe(false);
  }, 60_000);

  it("6 · a la apertura, el huérfano de paste-tmp de una muerte del proceso desaparece", async () => {
    const lock = await call("nido:vault-lock");
    expect(lock.ok).toBe(true);
    const orphan = seed(pasteTmp(), "pegado-muerte-proceso", "documento entero pegado");
    const unlocked = await call("nido:vault-unlock", { password: PASSWORD });
    expect(unlocked.ok).toBe(true);
    await waitFor(
      () => !existsSync(orphan),
      12_000,
      "el huérfano de paste-tmp desaparece al desbloquear",
    );
  }, 60_000);

  it("6b · la barrida vacía también photo-tmp (las copias de las fotos preguntadas)", async () => {
    const orphan = seed(photoTmp(), "copia-foto-huerfana.png", "png");
    await sweepShellTempDirs!();
    expect(existsSync(orphan)).toBe(false);
  }, 60_000);

  it("7 · guarda: la barrida hermana de import-cache no se mueve a la apertura", async () => {
    const lock = await call("nido:vault-lock");
    expect(lock.ok).toBe(true);
    const orphan = seed(importCache(), "nido-export-huerfano.json", "{}");
    const telemetry = seed(importCache(), "execution_telemetry.json", "{}");
    const unlocked = await call("nido:vault-unlock", { password: PASSWORD });
    expect(unlocked.ok).toBe(true);
    await waitFor(
      () => !existsSync(orphan),
      12_000,
      "el huérfano de import-cache se barre al desbloquear",
    );
    expect(existsSync(telemetry)).toBe(true);
  }, 60_000);
});
