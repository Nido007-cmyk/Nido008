/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Los ajustes de la API local: apagada por defecto, en el puerto 11470,
 * sin clave hasta que se crea una, y lo que no cabe en su dominio cae al
 * defecto al leer y se rechaza al escribir. Mismo arnés que
 * settings.validacion.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const files = new Map<string, string>();
vi.mock("../security/fileSystem.js", () => ({
  documentDirectory: "/doc/",
  getInfoAsync: vi.fn(async (p: string) => ({ exists: files.has(p) })),
  readAsStringAsync: vi.fn(async (p: string) => {
    if (!files.has(p)) throw new Error("missing");
    return files.get(p)!;
  }),
  writeAsStringAsync: vi.fn(async (p: string, v: string) => void files.set(p, v)),
  moveAsync: vi.fn(async ({ from, to }: { from: string; to: string }) => {
    files.set(to, files.get(from)!);
    files.delete(from);
  }),
  deleteAsync: vi.fn(async (p: string) => void files.delete(p)),
}));

import { createMemorySecureBackend, setTestSecureBackend } from "../privacy/keyManager.js";
import * as S from "./settings.js";

const SETTINGS = "/doc/settings.json";
const KEY = "a".repeat(64);

beforeEach(() => {
  files.clear();
  setTestSecureBackend(createMemorySecureBackend());
});
afterEach(() => setTestSecureBackend(null));

describe("ajustes de la API local", () => {
  it("sin nada guardado: apagada, puerto 11470 y sin clave", async () => {
    expect(await S.getLocalApiSettings()).toEqual({ enabled: false, port: 11470, token: "" });
    expect(S.DEFAULT_LOCAL_API_SETTINGS.enabled).toBe(false);
  });

  it("guarda y lee lo que la persona elige", async () => {
    await S.setLocalApiSettings({ enabled: true, port: 12000, token: KEY });
    expect(await S.getLocalApiSettings()).toEqual({ enabled: true, port: 12000, token: KEY });
    await S.setLocalApiSettings({ enabled: false });
    expect(await S.getLocalApiSettings()).toEqual({ enabled: false, port: 12000, token: KEY });
  });

  it("lo guardado fuera de dominio cae al defecto al leer", async () => {
    files.set(SETTINGS, JSON.stringify({ localApiEnabled: "yes", localApiPort: 80, localApiToken: "corta" }));
    expect(await S.getLocalApiSettings()).toEqual({ enabled: false, port: 11470, token: "" });
  });

  it("no escribe un puerto ni una clave fuera de dominio", async () => {
    await expect(S.setLocalApiSettings({ port: 80 })).rejects.toThrow();
    await expect(S.setLocalApiSettings({ port: 70000 })).rejects.toThrow();
    await expect(S.setLocalApiSettings({ token: "xyz" })).rejects.toThrow();
    expect(await S.getLocalApiSettings()).toEqual({ enabled: false, port: 11470, token: "" });
  });
});
