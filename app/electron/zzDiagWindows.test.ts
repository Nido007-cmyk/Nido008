// Diagnóstico temporal de la rama de trabajo (no viaja a main).
import { mkdirSync, mkdtempSync } from "node:fs";
import path from "node:path";
import { beforeAll, it, vi } from "vitest";

const harness = vi.hoisted(() => ({ handlers: new Map<string, (...a: unknown[]) => unknown>(), userData: "" }));
vi.mock("electron", () => ({
  app: { getPath: () => harness.userData, isPackaged: false, getVersion: () => "0.1.1", getLocale: () => "es", on: () => undefined },
  BrowserWindow: { fromWebContents: () => ({ isDestroyed: () => false, webContents: { send: () => undefined } }), getAllWindows: () => [] },
  ipcMain: { handle: (c: string, fn: unknown) => harness.handlers.set(c, fn as never), on: () => undefined },
  clipboard: { writeText: () => undefined },
  shell: { openExternal: async () => undefined },
}));
vi.mock("./shell.ts", async () => ({ isAppUrl: (await import("./appUrl.ts")).isAppUrl }));
import { installServices } from "./services.ts";
const ev = { sender: { send: () => undefined }, senderFrame: { url: "nido://app/index.html" } };
const call = (c: string, a?: unknown) => (harness.handlers.get(c) as (...x: unknown[]) => Promise<unknown>)(ev, a);
beforeAll(async () => {
  const base = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(base, { recursive: true });
  harness.userData = mkdtempSync(path.join(base, "nido-diag-"));
  await installServices();
}, 120_000);
it("diag", async () => {
  try { console.log("DIAG create", JSON.stringify(await call("nido:vault-create", { password: "sonda-diag-windows-1" }))); } catch (e) { console.log("DIAG create threw", String((e as Error).stack).slice(0, 1500)); }
  try { const b = await call("nido:bootstrap") as Record<string, unknown>; console.log("DIAG boot keys", Object.keys(b).length, JSON.stringify(b).slice(0, 1500)); } catch (e) { console.log("DIAG boot threw", String((e as Error).stack).slice(0, 1500)); }
  try { console.log("DIAG set", JSON.stringify(await call("nido:settings-set", { maxTokens: 512 }))); } catch (e) { console.log("DIAG set threw", String((e as Error).stack).slice(0, 1500)); }
}, 120_000);
