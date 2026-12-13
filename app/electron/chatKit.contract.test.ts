/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * UI común, grupo del chat (2026-12-12): la vista de chat y sus turnos usan
 * el kit (Button, EmptyState) y la hoja sigue las reglas del kit. Contrato
 * sobre la fuente, como el resto de vistas de PC. Los ganchos del banco de
 * pruebas (.chat-column .card, .chat-scroll, .composer .send-box y
 * .send-box.stop) siguen en su sitio.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf8");
const chatSrc = read("app/src/App/ChatView.tsx");
const turnSrc = read("app/src/App/ChatTurn.tsx");
const css = read("app/src/index.css");

const rule = (selector: string) => {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThanOrEqual(0);
  return css.slice(at, css.indexOf("}", at));
};

describe("chat de PC con el kit", () => {
  it("la vista y los turnos no usan el botón viejo ni estilos en línea", () => {
    for (const src of [chatSrc, turnSrc]) {
      expect(src).not.toMatch(/className="btn[ "]/);
      expect(src).not.toContain("style={{");
    }
    expect(chatSrc).toContain('from "../kit/index.ts"');
    expect(chatSrc).toContain("<EmptyState");
    expect(turnSrc).toContain('<Button label={P("editAnswerSave")}');
  });

  it("los ganchos del banco siguen: la tarjeta, el desplazamiento y los botones de enviar y parar", () => {
    expect(chatSrc).toContain('<div className="card">');
    expect(chatSrc).toContain('className="chat-scroll"');
    expect(chatSrc).toContain('className="send-box stop"');
    expect(chatSrc).toContain('className="send-box"');
  });

  it("enviar, parar y la búsqueda tienen nombre accesible e iconos, no flechas de texto", () => {
    expect(chatSrc).toContain('aria-label={P("stop")}');
    expect(chatSrc).toContain('aria-label={P("send")}');
    expect(chatSrc).not.toMatch(/>\s*[↑↓×]\s*</);
    expect(chatSrc).toContain('aria-pressed={research}');
  });

  it("«parar» es tinta y el rojo queda para la emergencia", () => {
    expect(rule(".send-box.stop")).toContain("background: var(--text)");
    expect(rule(".emergency-pill")).toContain("background: var(--danger)");
  });

  it("el botón de dictar es píldora con texto y dictando usa el aviso suave", () => {
    expect(rule(".send-box.voice")).toContain("width: auto");
    const on = rule(".send-box.voice.on");
    expect(on).toContain("background: var(--warning-soft)");
    expect(on).toContain("color: var(--amber-ink)");
  });

  it("las acciones de la respuesta no tienen ancho fijo y los interruptores siguen al Chip", () => {
    expect(rule(".read-btn")).not.toMatch(/width: 32px/);
    expect(rule(".chip-toggle")).toContain("min-height: 32px");
    expect(rule(".chip-toggle.on")).toContain("background: var(--accent-soft)");
  });

  it("los campos del chat tienen el borde visible del kit", () => {
    expect(rule(".find-bar input")).toContain("var(--border-strong)");
    expect(rule(".edit-answer-box textarea")).toContain("var(--border-strong)");
  });
});
