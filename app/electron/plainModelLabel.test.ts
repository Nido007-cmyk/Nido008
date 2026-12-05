/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Batería de F-1 (auditoría final de PC): el nombre llano
 * del modelo no puede salir con el guion colgante que deja
 * el recorte de sufijos («Qwen3 4B-», «Qwen2.5 1.5B-»,
 * «Qwen2.5 0.5B-» medidos en superficie en la tarjeta sin
 * modelo, la línea del modelo del chat y la tarjeta «Esta
 * computadora»). La cadena de recortes cierra los
 * separadores finales. Nace en rojo contra la punta
 * 7742b6f: las tres etiquetas medidas devuelven el guion.
 */
import { describe, it, expect, vi } from "vitest";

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

import { plainModelLabel } from "./services.ts";

describe("plainModelLabel: sin separador colgante (F-1)", () => {
  it("las etiquetas medidas en superficie salen limpias", () => {
    expect(plainModelLabel("Qwen3-4B-Instruct-2507 (Q4_K_M)")).toBe("Qwen3 4B");
    expect(plainModelLabel("Qwen2.5-1.5B-Instruct (Q4_K_M)")).toBe("Qwen2.5 1.5B");
    expect(plainModelLabel("Qwen2.5-0.5B-Instruct (Q4_K_M)")).toBe("Qwen2.5 0.5B");
    expect(plainModelLabel("LFM2.5-8B-A1B (Q4_K_M)")).toBe("LFM2.5 8B");
  });

  it("las que ya salían limpias no cambian", () => {
    expect(plainModelLabel("Qwen3-0.6B (Q4_K_M)")).toBe("Qwen3 0.6B");
    expect(plainModelLabel("Qwen3-1.7B (Q4_K_M)")).toBe("Qwen3 1.7B");
    expect(plainModelLabel("Qwen2.5-7B-Instruct (Q4_K_M)")).toBe("Qwen2.5 7B");
  });
});
