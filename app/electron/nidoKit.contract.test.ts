/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común, grupo de Nido (2026-12-12): el panel de Nido usa los botones
 * del kit con icono y clases en vez de estilos sueltos. Los botones de
 * cada contacto conservan su nombre accesible con «ariaLabel», porque la
 * etiqueta sola («Bloquear») no dice a quién. Las burbujas de mensajes
 * van a la derecha o a la izquierda por clase.
 * Contrato sobre la fuente, como el resto de vistas de PC.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const src = read("app/src/App/NidoPanel.tsx");
const button = read("app/src/kit/Button.tsx");
const css = read("app/src/index.css");

const rule = (selector: string) => {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
};

describe("Nido con el kit", () => {
  it("sin estilos sueltos ni botones nativos", () => {
    expect(src).not.toContain("style={{");
    expect(src).not.toContain("<button");
    expect(src).not.toContain('/>{" "}');
    expect(rule(".pre-line")).toContain("white-space: pre-line");
  });

  it("el botón del kit acepta un nombre accesible propio", () => {
    expect(button).toContain("ariaLabel?: string;");
    expect(button).toContain("aria-label={ariaLabel}");
  });

  it("verificar, bloquear y borrar dicen a qué contacto afectan", () => {
    expect(src).toContain('ariaLabel={fill(N("verifyContact"), { name: c.name })}');
    expect(src).toContain('ariaLabel={fill(N(c.blocked ? "unblockContact" : "blockContact"), { name: c.name })}');
    expect(src).toContain('ariaLabel={fill(N("deleteContactLabel"), { name: c.name })}');
    expect(rule(".k-btn.nido-delete")).toContain("color: var(--danger-text)");
  });

  it("las acciones llevan icono", () => {
    for (const icon of ["check", "back", "send", "chat", "security", "lock", "delete", "copy", "pairing", "swap", "user", "link"]) {
      expect(src, icon).toContain(`icon="${icon}"`);
    }
    expect(src).toContain('icon={st?.linking ? "stop" : "link"}');
  });

  it("las burbujas se alinean por clase y los códigos van en monoespaciada", () => {
    expect(src).toContain('className={m.dir === "out" ? "nido-bubble nido-bubble-out" : "nido-bubble nido-bubble-in"}');
    expect(rule(".nido-bubble-out")).toContain("margin-left: auto");
    expect(rule(".nido-bubble-in")).toContain("margin-right: auto");
    expect(rule(".nido-code")).toContain("var(--font-mono)");
    expect(rule(".nido-fingerprint")).toContain("var(--font-mono)");
  });

  it("las confirmaciones usan la variante peligro o principal del kit", () => {
    expect(src).toContain('variant={danger ? "danger" : "primary"}');
    expect(src).toContain('<Button label={N("pairReplaceAction")} icon="swap" variant="danger"');
  });
});
