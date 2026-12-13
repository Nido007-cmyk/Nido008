/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común, grupo de ajustes (2026-12-12): Ajustes, sus tarjetas, la
 * memoria, los paquetes y las tareas programadas usan los botones del kit
 * con icono y clases en vez de estilos sueltos. Borrar la bóveda y
 * restaurar una copia, que sustituyen datos, van como botón de peligro.
 * Los conmutadores de memoria dicen si están pulsados, y el botón de solo
 * icono para borrar un recuerdo tiene nombre. Los selectores de fichero
 * ocultos usan el atributo hidden. Contrato sobre la fuente, como el resto
 * de vistas de PC.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const FILES = ["SettingsView", "SettingsCards", "MemoryView", "PacksTab", "ScheduledTasksCard"].map((f) => [
  f,
  read(`app/src/App/${f}.tsx`),
] as const);
const css = read("app/src/index.css");

const rule = (selector: string) => {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
};

describe("ajustes con el kit", () => {
  it("sin estilos sueltos ni botones .btn nativos", () => {
    for (const [f, src] of FILES) {
      expect(src, f).not.toContain("style={{");
      expect(src, f).not.toMatch(/className="btn[ "]/);
      expect(src, f).not.toContain('</button>{" "}');
    }
    expect(rule(".hint-line")).toContain("color: var(--muted)");
    expect(rule(".reminder-done")).toContain("text-decoration: line-through");
  });

  it("borrar la bóveda y restaurar una copia son botones de peligro", () => {
    const cards = FILES.find(([f]) => f === "SettingsCards")![1];
    expect(cards).toContain('label={busy ? P("vaultWiping") : P("vaultWipeButton")} icon="delete" variant="danger"');
    expect(cards).toContain('label={busy === "restore" ? P("vaultRestoring") : P("vaultRestoreButton")} icon="refresh" variant="danger"');
  });

  it("los conmutadores de memoria dicen si están pulsados y borrar tiene nombre", () => {
    const mem = FILES.find(([f]) => f === "MemoryView")![1];
    expect(mem).toContain("aria-pressed={threshold === opt}");
    expect(mem).toContain("aria-pressed={maxSessions === opt}");
    expect(mem).toContain("aria-pressed={tab === t}");
    expect(mem).toContain('<IconButton icon="delete" label={MM("deleteTitle")}');
  });

  it("borrar una tarea dice cuál es y va en texto de peligro", () => {
    const tasks = FILES.find(([f]) => f === "ScheduledTasksCard")![1];
    expect(tasks).toContain('ariaLabel={fill(T("deleteLabel"), { name: task.name })}');
    expect(rule(".k-btn.danger-text-btn")).toContain("color: var(--danger-text)");
  });

  it("los selectores de fichero ocultos usan el atributo hidden", () => {
    for (const [f, src] of FILES) {
      const pickers = src.match(/<input\s+hidden\s/g)?.length ?? 0;
      const files = src.match(/type="file"/g)?.length ?? 0;
      expect(pickers, f).toBe(files);
    }
  });
});
