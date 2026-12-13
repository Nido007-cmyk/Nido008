/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común · «Como el sistema» (aprobado por Aldo el 2026-12-11).
 * La preferencia de tema de PC admite «system», que sigue al sistema
 * operativo; es el defecto cuando no hay tema guardado, y quien tiene
 * día o noche guardado lo conserva. Se prueba la resolución pura y el
 * cableado por las piezas que lo llevan: la carga de preferencias, el
 * canal de escritura, el fondo de arranque, la raíz del documento y el
 * selector de Ajustes.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolvedTheme } from "../../app/src/App/themePref.js";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

describe("UI común · tema «Como el sistema»", () => {
  it("resolvedTheme: «system» sigue al sistema y un tema fijo lo ignora", () => {
    expect(resolvedTheme("system", true)).toBe("night");
    expect(resolvedTheme("system", false)).toBe("daylight");
    expect(resolvedTheme("daylight", true)).toBe("daylight");
    expect(resolvedTheme("night", false)).toBe("night");
  });

  it("las preferencias nacen en «system» y conservan día o noche guardados", () => {
    const services = read("../../app/electron/services.ts");
    expect(services).toContain('theme: "daylight" | "night" | "system";');
    expect(services).toMatch(/theme: "system",\n/);
    expect(services).toContain('theme: parsed.theme === "night" || parsed.theme === "daylight" ? parsed.theme : "system",');
  });

  it("el canal de preferencias acepta «system»", () => {
    expect(read("../../app/electron/ipcVault.ts")).toContain('patch.theme === "system"');
  });

  it("el fondo de arranque sigue al sistema cuando no hay tema fijo", () => {
    const shell = read("../../app/electron/shell.ts");
    const fn = shell.slice(shell.indexOf("function startupBackgroundColor"));
    expect(fn.slice(0, fn.indexOf("\n}\n"))).toContain("nativeTheme.shouldUseDarkColors");
  });

  it("la raíz del documento pinta el tema resuelto y vuelve a pintarlo si cambia el sistema", () => {
    const app = read("../../app/src/App/App.tsx");
    expect(app).toContain('resolvedTheme(boot.prefs.theme, systemDark) === "night"');
    expect(app).toContain("}, [systemDark]);");
  });

  it("Ajustes ofrece «Como el sistema» en los tres idiomas", () => {
    expect(read("../../app/src/App/SettingsView.tsx")).toContain('prefsSet({ theme: "system" })');
    for (const lang of ["es", "en", "pt"]) {
      expect(read(`../i18n/locales/${lang}.json`)).toMatch(/"themeSystem": "[^"]+"/);
    }
  });
});
