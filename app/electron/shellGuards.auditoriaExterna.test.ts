/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría externa, carcasa: B-3 y B-8.
 *
 *  B-8 · los cuatro registros de la carcasa (ventanas,
 *     navegaciones, rechazos del canal y descargas) eran
 *     listas sin tope. El tope vive en el módulo puro
 *     shellLog.ts y aquí se ejercita de verdad.
 *  B-3 · la guardia de navegación cubría `will-navigate`,
 *     que no ve los subframes ni las redirecciones de
 *     servidor. Los dos eventos nuevos llevan la misma
 *     denegación con su registro. La forma es la de la casa
 *     para la carcasa: contrato sobre la fuente (cobra la
 *     cadena, no el gesto en vivo).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { SHELL_LOG_CAP, pushCapped } from "./shellLog";

let shellSource = "";

beforeAll(async () => {
  shellSource = await readFile(path.join(process.cwd(), "app", "electron", "shell.ts"), "utf8");
});

describe("B-8 · registros de la carcasa con tope", () => {
  it("guarda solo los últimos intentos y saca primero los más viejos", () => {
    const list: number[] = [];
    for (let i = 0; i < SHELL_LOG_CAP + 50; i++) pushCapped(list, i);
    expect(list.length).toBe(SHELL_LOG_CAP);
    expect(list[0]).toBe(50);
    expect(list.at(-1)).toBe(SHELL_LOG_CAP + 49);
  });

  it("por debajo del tope no quita nada", () => {
    const list: string[] = [];
    pushCapped(list, "a", 3);
    pushCapped(list, "b", 3);
    expect(list).toEqual(["a", "b"]);
    pushCapped(list, "c", 3);
    pushCapped(list, "d", 3);
    expect(list).toEqual(["b", "c", "d"]);
  });

  it("ningún registro de la carcasa crece ya con push directo", () => {
    for (const name of ["windowOpenAttempts", "navigationAttempts", "ipcRejectedAttempts", "downloadAttempts"]) {
      expect(shellSource, name).not.toContain(`${name}.push(`);
      expect(shellSource, name).toContain(`pushCapped(${name}, `);
    }
  });
});

describe("B-3 · marcos y redirecciones con la misma guardia", () => {
  const block = (event: string): string => {
    const i = shellSource.indexOf(`win.webContents.on("${event}"`);
    expect(i, `falta el manejador de ${event}`).toBeGreaterThanOrEqual(0);
    return shellSource.slice(i, i + 400);
  };

  it("will-frame-navigate deniega fuera de la casa y lo registra", () => {
    const b = block("will-frame-navigate");
    expect(b).toContain("isAppUrl(event.url)");
    expect(b).toContain("event.preventDefault()");
    expect(b).toContain("pushCapped(navigationAttempts, ");
  });

  it("will-redirect deniega fuera de la casa y lo registra", () => {
    const b = block("will-redirect");
    expect(b).toContain("isAppUrl(url)");
    expect(b).toContain("event.preventDefault()");
    expect(b).toContain("pushCapped(navigationAttempts, ");
  });

  it("will-navigate sigue en su sitio", () => {
    const b = block("will-navigate");
    expect(b).toContain("event.preventDefault()");
  });
});
