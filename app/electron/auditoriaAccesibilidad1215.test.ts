/**
 * Auditoría 2026-12-15 · accesibilidad y acabado de NIDO PC.
 *
 * Fija las curas de la tanda (PF6 a PF30 y la letra PC). La ventana
 * de deshacer del borrado (PF10) se prueba de verdad con relojes
 * falsos; las piezas de la carcasa se fijan por su texto, como el
 * resto de las baterías de cableado de esta carpeta.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

vi.mock("electron", () => ({
  app: {
    getPath: () => "/nonexistent-nido-a11y",
    getAppPath: () => "/nonexistent-nido-a11y",
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
  },
  BrowserWindow: { fromWebContents: () => null, getAllWindows: () => [] },
  ipcMain: { handle: () => undefined, on: () => undefined },
  clipboard: { writeText: () => undefined },
  shell: { openExternal: async () => undefined },
}));
vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import {
  DELETE_RESUME_MIN_MS,
  cancelPendingDelete,
  holdPendingDelete,
  pendingDeletes,
  schedulePendingDelete,
  setDeleteUndoWindowMsForTests,
} from "./services.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const locale = (lang: string) => JSON.parse(read(`src/i18n/locales/${lang}.json`));

afterEach(() => {
  for (const id of [...pendingDeletes.keys()]) cancelPendingDelete(id);
  vi.useRealTimers();
});

describe("PF10 · la ventana de deshacer se retiene mientras la persona la mira", () => {
  it("retener para el reloj del principal y soltar devuelve lo que quedaba", () => {
    vi.useFakeTimers();
    setDeleteUndoWindowMsForTests(8_000);
    schedulePendingDelete("pf10-a");
    vi.advanceTimersByTime(3_000);
    expect(holdPendingDelete("pf10-a", true)).toBe(true);
    expect(pendingDeletes.get("pf10-a")).toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(pendingDeletes.has("pf10-a")).toBe(true);
    expect(holdPendingDelete("pf10-a", false)).toBe(true);
    vi.advanceTimersByTime(4_900);
    expect(pendingDeletes.has("pf10-a")).toBe(true);
    vi.advanceTimersByTime(200);
    expect(pendingDeletes.has("pf10-a")).toBe(false);
  });

  it("soltar casi al final da al menos el mínimo, y retener dos veces no cambia nada", () => {
    vi.useFakeTimers();
    setDeleteUndoWindowMsForTests(8_000);
    schedulePendingDelete("pf10-b");
    vi.advanceTimersByTime(7_900);
    holdPendingDelete("pf10-b", true);
    holdPendingDelete("pf10-b", true);
    holdPendingDelete("pf10-b", false);
    vi.advanceTimersByTime(DELETE_RESUME_MIN_MS - 50);
    expect(pendingDeletes.has("pf10-b")).toBe(true);
    vi.advanceTimersByTime(100);
    expect(pendingDeletes.has("pf10-b")).toBe(false);
  });

  it("deshacer vale también con el aviso retenido, y lo que no está pendiente no se retiene", () => {
    vi.useFakeTimers();
    setDeleteUndoWindowMsForTests(8_000);
    schedulePendingDelete("pf10-c");
    holdPendingDelete("pf10-c", true);
    expect(cancelPendingDelete("pf10-c")).toBe(true);
    expect(pendingDeletes.has("pf10-c")).toBe(false);
    expect(holdPendingDelete("pf10-c", false)).toBe(false);
    expect(holdPendingDelete("nunca-pedido", true)).toBe(false);
  });

  it("el canal, el puente y el toast llevan la retención de punta a punta", () => {
    expect(read("app/electron/ipcConversations.ts")).toContain('handle("nido:conversation-delete-hold"');
    expect(read("app/electron/preload.ts")).toContain("conversationDeleteHold:");
    const shared = read("app/src/App/appShared.tsx");
    expect(shared).toContain("onMouseEnter={onPause}");
    expect(shared).toContain("onFocus={onPause}");
    expect(shared).toContain("onHold?: (held: boolean) => void;");
    const app = read("app/src/App/App.tsx");
    expect(app).toContain("onPause={pauseToast}");
    expect(app).toContain("onResume={resumeToast}");
    expect(app).toContain("Math.max(left, TOAST_RESUME_MIN_MS)");
    expect(read("app/src/App/Shell.tsx")).toContain(".conversationDeleteHold(c.id, held)");
  });
});

describe("PF6, PF8, PF9 · diálogos y paleta para teclado y lector", () => {
  it("las confirmaciones son alertdialog con nombre y descripción, y toman el foco", () => {
    const shared = read("app/src/App/appShared.tsx");
    expect(shared).toContain('role="alertdialog"');
    expect(shared).toContain("aria-describedby");
    for (const f of ["ChatView.tsx", "EmergencyView.tsx", "PacksTab.tsx"]) {
      expect(read(`app/src/App/${f}`), f).toContain("<ConfirmFrame");
    }
  });

  it("los tres diálogos modales contienen y devuelven el foco con el gancho común", () => {
    const shell = read("app/src/App/Shell.tsx");
    expect(shell.match(/useDialogFocus<HTMLDivElement>\(\)/g)?.length).toBe(2);
    expect(read("app/src/App/Palette.tsx")).toContain("useDialogFocus<HTMLDivElement>()");
  });

  it("la paleta es un combobox con su listbox y su opción activa", () => {
    const pal = read("app/src/App/Palette.tsx");
    expect(pal).toContain('role="combobox"');
    expect(pal).toContain("aria-activedescendant=");
    expect(pal).toContain('role="listbox"');
    expect(pal).toContain('role="option"');
    expect(pal).toContain("aria-selected={i === idx}");
  });
});

describe("PF7, PF26 · la respuesta se anuncia y la fase es de su conversación", () => {
  it("la línea de fase es región viva, sus puntos no se leen y solo se pinta en la conversación del turno", () => {
    const chat = read("app/src/App/ChatView.tsx");
    expect(chat).toContain('<div className="phase-line" role="status" aria-live="polite">');
    expect(chat).toContain('<span className="phase-dots" aria-hidden="true">');
    expect(chat).toContain("phase && activeTurnConv.current === currentId");
    expect(chat).toContain('setAnswerAnnounce(P("answerReady"))');
    expect(chat).toContain('<div className="turn-assistant" aria-busy="true">');
  });

  for (const lang of ["es", "en", "pt"]) {
    it(`${lang}: el aviso de respuesta lista y los textos nuevos existen`, () => {
      const pc = locale(lang).pcSurface;
      for (const k of ["answerReady", "vaultGateFailed", "resizeSidebar", "resizeSources"]) {
        expect(typeof pc[k], `${lang}.${k}`).toBe("string");
        expect(pc[k]).not.toContain("—");
      }
    });
  }
});

describe("PF11 a PF13, PF28 y la letra PC · lo visual", () => {
  it("ningún tamaño de letra en px queda fuera de la escala de letra", () => {
    const css = read("app/src/index.css");
    const bare = css
      .split("\n")
      .filter((l) => /^\s*(font-size|line-height)\s*:\s*\d+(\.\d+)?px\s*;/.test(l));
    expect(bare).toEqual([]);
  });

  it("los campos tienen borde visible y la barra de progreso no se queda sin contraste", () => {
    const css = read("app/src/index.css");
    expect(css).toMatch(/\.field select,[\s\S]{0,120}border: 1px solid var\(--border-strong\)/);
    expect(css).toMatch(/\.progress-fill[\s\S]{0,400}opacity: 0\.3;/);
  });
});

describe("PF16 a PF21, PF27 · acabado", () => {
  it("la pantalla de arranque habla portugués de Brasil y el diálogo fatal usa el idioma elegido", () => {
    const app = read("app/src/App/App.tsx");
    expect(app).not.toContain("A preparar o app");
    expect(app).not.toContain("não pôde arrancar");
    const idx = read("app/electron/index.ts");
    expect(idx).toContain("chosenLangIfLoaded() ?? app.getLocale()");
    expect(idx).toContain("FATAL_DETAIL_MAX");
  });

  it("el cumpleaños es un grupo con nombre y pistas en el idioma de la persona", () => {
    const ag = read("app/src/App/AgendaView.tsx");
    expect(ag).toContain('role="group" aria-labelledby="agenda-ct-birthday"');
    expect(ag).not.toContain('placeholder="AAAA"');
  });

  it("los radios de Apariencia e Idioma van en grupos con nombre", () => {
    const sv = read("app/src/App/SettingsView.tsx");
    expect(sv.match(/role="radiogroup"/g)?.length).toBe(3);
  });

  it("una caída del canal de modelos no deja la fila ocupada, y la puerta de la bóveda lo dice", () => {
    const mv = read("app/src/App/ModelsView.tsx");
    expect(mv.match(/catch \{\n\s*setBusy\(null\);/g)?.length).toBe(4);
    expect(read("app/src/App/VaultGate.tsx")).toContain('setError(P("vaultGateFailed"))');
  });

  it("los tiradores de ancho se manejan con teclado y el botón del cajón dice si está abierto", () => {
    expect(read("app/src/App/Shell.tsx")).toContain("onKeyDown={onResizeKey}");
    expect(read("app/src/App/ChatView.tsx")).toContain("onKeyDown={onSourcesResizeKey}");
    const app = read("app/src/App/App.tsx");
    expect(app).toContain("aria-expanded={drawerOpen}");
    expect(app).toContain('<div className="link-notice" role="status">');
  });
});
