/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría 2026-12-15, hallazgos de función de NIDO PC.
 * - PF4: un fallo de una tarea de fondo ya no cierra la app.
 * - PF2: el tamaño del texto elegido se respeta con la bóveda cerrada.
 * - PF3, PF23, PF24, PF25, PF29: Esc, Ctrl+K, el zoom, la búsqueda
 *   y el Intro de una composición hacen lo que dicen.
 * - PF19: el interruptor de investigación y los enlaces externos
 *   dicen cuando fallan.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { runInBackground } from "./background.ts";
import { resolveShortcut } from "../../src/desktop/atajos.js";

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

describe("PF4 · las tareas de fondo", () => {
  it("un rechazo se anota con su nombre y no queda sin atender", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      runInBackground("prueba", Promise.reject(new Error("se cayó")));
      runInBackground("nada", undefined);
      await new Promise((r) => setTimeout(r, 20));
      expect(unhandled).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("«prueba» falló: se cayó"));
    } finally {
      process.off("unhandledRejection", unhandled);
      warn.mockRestore();
    }
  });

  it("ninguna de las tareas que cerraban la app se lanza ya sin catch", () => {
    const services = read("app/electron/services.ts");
    for (const bare of [
      "void notifyNow(",
      "void onLocked();",
      "void noticeVaultUnlocked();",
      "void nidoMessaging.onUnlocked();",
      "void nidoMessaging.onLocked();",
      "void expirePendingDelete(",
      "void maybeSummarize(",
      "void voiceProcessManager?.releaseSpeech();",
    ]) {
      expect(services, bare).not.toContain(bare);
    }
    expect(read("app/electron/noticeShell.ts")).not.toContain("void rebuildTrayMenu()");
    expect(read("app/electron/taskRuntime.ts")).not.toContain("void runTaskPassOnce()");
    expect(read("app/electron/voiceProcess.ts")).not.toContain("void this.releaseRecognizer();");
    const notices = read("app/electron/noticeRuntime.ts");
    expect(notices).not.toContain("void noticeReturnToLife()");
    expect(notices).not.toContain("void clock?.recalculate();");
  });
});

describe("PF2 · el tamaño del texto con la bóveda cerrada", () => {
  it("las prefs públicas guardan un espejo del escalón, validado al cargar", () => {
    const services = read("app/electron/services.ts");
    expect(services).toContain("fontScaleStep: isFontScale(parsed.fontScaleStep) ? parsed.fontScaleStep : undefined,");
    expect(services).toContain("await mirrorFontScale(args.fontScaleStep);");
    expect(services).toContain('await mirrorFontScale(await getFontScale().catch(() => prefs.fontScaleStep ?? "standard"));');
  });

  it("la foto sin sesión sirve el espejo, no el estándar fijo", () => {
    const vault = read("app/electron/ipcVault.ts");
    expect(vault).toContain('(prefs.fontScaleStep ?? "standard")');
    expect(vault).not.toContain('fontScaleStep: session ? await getFontScale().catch(() => "standard" as const) : "standard",');
  });
});

describe("PF29 · el Intro de una composición", () => {
  it("el mapa no envía ni salta de línea mientras se compone", () => {
    const ctx = { generating: true, emergencyPill: false, sheetOpen: false, inComposer: true, sendOnEnter: true };
    const ev = { key: "Enter", ctrlKey: false, shiftKey: false, altKey: false, metaKey: false };
    expect(resolveShortcut(ev, ctx)).toEqual({ kind: "send" });
    expect(resolveShortcut({ ...ev, isComposing: true }, ctx)).toBeNull();
    expect(resolveShortcut({ ...ev, key: "Escape", isComposing: true }, ctx)).toBeNull();
    expect(resolveShortcut({ ...ev, key: "Escape" }, ctx)).toEqual({ kind: "stop" });
  });

  it("los campos que envían con Intro miran la composición", () => {
    expect(read("app/src/App/ChatView.tsx")).toContain("isComposing: e.nativeEvent.isComposing,");
    expect(read("app/src/App/App.tsx")).toContain("isComposing: e.isComposing,");
    expect(read("app/src/kit/TextField.tsx")).toContain('e.key === "Enter" && !e.nativeEvent.isComposing && onEnter');
    expect(read("app/src/App/EmergencyView.tsx")).toContain('e.key === "Enter" && !e.nativeEvent.isComposing');
    expect(read("app/src/App/ResearchPanels.tsx")).toContain('e.key === "Enter" && !e.nativeEvent.isComposing');
    expect(read("app/src/App/Palette.tsx")).toContain('e.key === "Enter" && !e.nativeEvent.isComposing');
  });
});

describe("la superficie hace lo que dice", () => {
  it("PF3 · Esc en la paleta y en la búsqueda no para la respuesta", () => {
    expect(read("app/src/App/Palette.tsx")).toContain('if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }');
    const chat = read("app/src/App/ChatView.tsx");
    expect(chat).toMatch(/if \(e\.key === "Escape"\) \{\s*e\.preventDefault\(\);\s*e\.stopPropagation\(\);\s*setFindOpen\(false\);/);
  });

  it("PF23 · Ctrl+K no abre la paleta con la bóveda cerrada", () => {
    const app = read("app/src/App/App.tsx");
    expect(app).toContain("const vaultUnlocked = boot?.vault.unlocked === true;");
    expect(app).toMatch(/if \(!vaultUnlocked\) \{\s*setPaletteOpen\(false\);\s*return;\s*\}/);
  });

  it("PF24 · dos pasos de zoom seguidos cuentan los dos", () => {
    const app = read("app/src/App/App.tsx");
    expect(app).toContain('const current = (pendingFontStep.current ?? boot.fontScaleStep ?? "standard") as FontScale;');
    expect(app).toContain("pendingFontStep.current = next;");
  });

  it("PF25 · una búsqueda vieja no pisa la nueva", () => {
    const shell = read("app/src/App/Shell.tsx");
    expect(shell).toContain("let stale = false;");
    expect(shell.match(/if \(stale\) return;/g)?.length).toBe(2);
  });

  it("PF19 · el interruptor y los enlaces avisan si fallan", () => {
    const chat = read("app/src/App/ChatView.tsx");
    expect(chat).not.toContain("void window.nido.settingsSet({ deepResearchMode: next });");
    expect(chat).toContain('notify(P("settingNotSaved"));');
    const about = read("app/src/App/AboutTab.tsx");
    expect(about).not.toContain("void window.nido.openExternal(");
    expect(about).toContain('.catch(() => notify(P("openExternalFailed")));');
    for (const lang of ["es", "en", "pt"]) {
      const loc = JSON.parse(read(`src/i18n/locales/${lang}.json`)) as { pcSurface: Record<string, string> };
      expect(loc.pcSurface.settingNotSaved, lang).toBeTruthy();
      expect(loc.pcSurface.openExternalFailed, lang).toBeTruthy();
    }
  });

  it("PF1 · el aviso de versión de memoria no deja llaves sin rellenar", () => {
    for (const lang of ["es", "en", "pt"]) {
      const loc = JSON.parse(read(`src/i18n/locales/${lang}.json`)) as { pcSurface: Record<string, string> };
      expect(loc.pcSurface.vaultMemoryUnsupportedVersion, lang).not.toMatch(/\{/);
    }
  });

  it("PA17 · en portugués los ajustes de NIDO se llaman Ajustes", () => {
    const pt = read("src/i18n/locales/pt.json");
    expect(pt).not.toContain("Configurações");
    expect(read("src/rag/grounding.ts")).not.toContain("Configurações");
    expect(read("src/agent/loop/placesRouter.ts")).not.toContain("Configurações");
  });
});
