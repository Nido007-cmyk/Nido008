// AJ-3 + AJ-4 · El canal de ajustes escribe el tope y la
// bandera del carrusel, y la foto los sirve (PREP-AJBREVE
// §5, PREP-VERIFICACION-AJ §V-3 AJ-3/AJ-4).
//
// Los dos accesores existían sin llamador: el canal
// nido:settings-set saltaba los campos en silencio y la
// foto no los servía, así que ni la fila de píldoras del
// móvil ni el gesto de no mostrar de nuevo tenían dónde
// apoyarse. Esta batería cobra el canal y la foto con
// servicios reales (la forma de permissionsWiring), y los
// contratos de fuente de las tres superficies: la tarjeta
// de Tono (las píldoras y la nota), la bienvenida (la
// casilla) y el chat vacío (la misma bandera).
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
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

import { installServices } from "./services.ts";
import {
  getHidePromptIdeas,
  getMaxTokens,
} from "../../src/models/settings.js";

const PASSWORD = "sonda-aj34-superficie";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type Reply = { ok: boolean; reason?: string };
type BootReply = { maxTokens?: number; hidePromptIdeas?: boolean };

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

function callBoot(): Promise<BootReply> {
  const fn = harness.handlers.get("nido:bootstrap");
  if (!fn) throw new Error("sin manejador registrado: nido:bootstrap");
  return fn(event, undefined) as Promise<BootReply>;
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-aj34-"));
  await installServices();
  const created = await call("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("AJ-3 + AJ-4 · el tope y la bandera del carrusel por el canal y la foto", () => {
  it("el canal de AJ-3 persiste el tope y la foto lo sirve: 512 escrito, 512 releído, 512 en la foto", async () => {
    // Sin valor guardado, la foto sirve el defecto del
    // módulo, el del móvil: 1024.
    const boot0 = await callBoot();
    expect(boot0.maxTokens).toBe(1024);
    const written = await call("nido:settings-set", { maxTokens: 512 });
    expect(written.ok).toBe(true);
    expect(await getMaxTokens()).toBe(512);
    const boot = await callBoot();
    expect(boot.maxTokens).toBe(512);
  });

  it("fuera del conjunto, nada se mueve, encadenado sobre el anterior: 999 no toca ni el almacén ni la foto", async () => {
    const written = await call("nido:settings-set", { maxTokens: 999 });
    expect(written.ok).toBe(true);
    expect(await getMaxTokens()).toBe(512);
    const boot = await callBoot();
    expect(boot.maxTokens).toBe(512);
  });

  it("el canal de AJ-4 persiste la bandera y la foto la sirve: marcada, releída y servida", async () => {
    const boot0 = await callBoot();
    expect(boot0.hidePromptIdeas).toBe(false);
    const written = await call("nido:settings-set", {
      hidePromptIdeas: true,
    });
    expect(written.ok).toBe(true);
    expect(await getHidePromptIdeas()).toBe(true);
    const boot = await callBoot();
    expect(boot.hidePromptIdeas).toBe(true);
  });

  it("contrato de fuente, Tono: la tarjeta pinta las píldoras desde MAX_TOKENS_OPTIONS con su clave y su nota, y escribe por el canal", async () => {
    const appSource = await readFile(
      path.join(process.cwd(), "app", "src", "App", "App.tsx"),
      "utf8",
    );
    expect(appSource).toContain("MAX_TOKENS_OPTIONS");
    expect(appSource).toContain(
      'lookup(s, "personalitySettings", "maxOutputTokens")',
    );
    expect(appSource).toContain(
      'lookup(s, "personalitySettings", "maxOutputTokensNote")',
    );
    expect(appSource).toContain("settingsSet({ maxTokens:");
    // La nota existe en los tres locales, con letra.
    for (const lang of ["es", "en", "pt"]) {
      const locale = JSON.parse(
        await readFile(
          path.join(process.cwd(), "src", "i18n", "locales", `${lang}.json`),
          "utf8",
        ),
      );
      const note = locale?.personalitySettings?.maxOutputTokensNote;
      expect(typeof note).toBe("string");
      expect(note.length).toBeGreaterThan(0);
    }
  });

  it("contrato de fuente, bienvenida y chat: el gesto de no mostrar de nuevo escribe la bandera por el canal y las dos superficies la honran desde la foto", async () => {
    const appSource = await readFile(
      path.join(process.cwd(), "app", "src", "App", "App.tsx"),
      "utf8",
    );
    // La casilla de la bienvenida, con la letra que ya
    // existe, y su escritura por el canal.
    expect(appSource).toContain(
      'lookup(s, "promptIdeasCarousel", "dontShowAgain")',
    );
    expect(appSource).toContain("settingsSet({ hidePromptIdeas: true })");
    // Las dos superficies pintan sus ideas solo con la
    // bandera apagada: la bandera se consulta desde la
    // foto en más de un sitio (bienvenida y chat).
    const honours = appSource.split("boot.hidePromptIdeas").length - 1;
    expect(honours).toBeGreaterThanOrEqual(2);
  });
});

describe("ronda 6, cura V2 · la fontanería muerta de noticesPermissionAsked se retira", () => {
  function findSettingsFile(dir: string): string | null {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) {
        const found = findSettingsFile(full);
        if (found) return found;
      } else if (name === "settings.json") {
        return full;
      }
    }
    return null;
  }

  it("el campo ya no se guarda ni se sirve: ni en el fichero del almacén ni en la foto", async () => {
    const written = await call("nido:settings-set", {
      noticesPermissionAsked: true,
    });
    expect(written.ok).toBe(true);
    const file = findSettingsFile(harness.userData);
    expect(file).not.toBeNull();
    const onDisk = await readFile(file as string, "utf8");
    expect(onDisk).not.toContain("noticesPermissionAsked");
    const boot = (await callBoot()) as unknown as Record<string, unknown>;
    expect("noticesPermissionAsked" in boot).toBe(false);
  });

  it("guarda: la fila de permiso no nota la retirada: la foto sigue sirviendo noticesOsChannel y el canal acepta noticesShowText en la misma llamada", async () => {
    const written = await call("nido:settings-set", {
      noticesPermissionAsked: true,
      noticesShowText: false,
    });
    expect(written.ok).toBe(true);
    const boot = (await callBoot()) as unknown as Record<string, unknown>;
    expect(typeof boot.noticesOsChannel).toBe("boolean");
    expect(boot.noticesShowText).toBe(false);
  });
});
