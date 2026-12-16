/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { describe, expect, it, vi } from "vitest";
import { buildToolHandlers } from "../agent/tools/handlers.js";
import { SENSITIVE_TOOLS } from "../agent/tools/confirm.js";
import { IRREVERSIBLE_TOOLS } from "../agent/policy/irreversibleTools.js";
import {
  LOCAL_API_ALREADY_CONFIRMED_TOOLS,
  LOCAL_API_READ_ONLY_TOOLS,
  describeLocalApiWrite,
  guardLocalApiHandlers,
  type LocalApiT,
} from "./writeGuard.js";

const t: LocalApiT = (key, vars) => (vars ? `${key}:${JSON.stringify(vars)}` : key);

const WRITES: Record<string, Record<string, unknown>> = {
  save_note: { title: "Lista", body: "pan" },
  create_reminder: { text: "regar", at: "2027-01-02T09:00:00" },
  remember_fact: { content: "le gusta el té", category: "preference" },
  save_person: { name: "Ana" },
};

describe("API local · lo que otra app no puede guardar en silencio", () => {
  it("las cuatro escrituras del chat preguntan y no tocan nada si la persona dice que no", async () => {
    const real = vi.fn(async () => "hecho");
    const handlers = Object.fromEntries(Object.keys(WRITES).map((k) => [k, real]));
    const asked: string[] = [];
    const guarded = guardLocalApiHandlers(
      handlers,
      async (req) => {
        asked.push(req.tool);
        return false;
      },
      t,
    );
    for (const [tool, args] of Object.entries(WRITES)) {
      const out = await guarded[tool]!(args);
      expect(out).not.toBe("hecho");
    }
    expect(asked.sort()).toEqual(Object.keys(WRITES).sort());
    expect(real).not.toHaveBeenCalled();
  });

  it("con el sí de la persona se ejecutan, con los mismos argumentos", async () => {
    const real = vi.fn(async () => "hecho");
    const guarded = guardLocalApiHandlers({ save_note: real }, async () => true, t);
    expect(await guarded.save_note!(WRITES.save_note!)).toBe("hecho");
    expect(real).toHaveBeenCalledWith(WRITES.save_note);
  });

  it("si la tarjeta falla, no se escribe nada (falla cerrado)", async () => {
    const real = vi.fn(async () => "hecho");
    const guarded = guardLocalApiHandlers(
      { create_reminder: real },
      async () => {
        throw new Error("sin ventana");
      },
      t,
    );
    await guarded.create_reminder!(WRITES.create_reminder!);
    expect(real).not.toHaveBeenCalled();
  });

  it("una herramienta nueva sin clasificar pregunta", async () => {
    const real = vi.fn(async () => "hecho");
    const ask = vi.fn(async () => false);
    const guarded = guardLocalApiHandlers({ herramienta_futura: real }, ask, t);
    await guarded.herramienta_futura!({});
    expect(ask).toHaveBeenCalledOnce();
    expect(real).not.toHaveBeenCalled();
  });

  it("las de solo lectura y las que ya preguntan pasan tal cual (no se pregunta dos veces)", () => {
    const real = async () => "x";
    const ask = vi.fn(async () => true);
    const names = [...LOCAL_API_READ_ONLY_TOOLS, ...LOCAL_API_ALREADY_CONFIRMED_TOOLS];
    const guarded = guardLocalApiHandlers(Object.fromEntries(names.map((n) => [n, real])), ask, t);
    for (const n of names) expect(guarded[n]).toBe(real);
  });

  it("las que «ya preguntan» de verdad preguntan: sensibles o irreversibles", () => {
    for (const n of LOCAL_API_ALREADY_CONFIRMED_TOOLS) {
      expect(SENSITIVE_TOOLS.has(n) || IRREVERSIBLE_TOOLS.has(n), n).toBe(true);
    }
  });

  it("ninguna escritura conocida está en la lista de lectura, y el catálogo real queda cubierto", () => {
    for (const w of Object.keys(WRITES)) {
      expect(LOCAL_API_READ_ONLY_TOOLS.has(w)).toBe(false);
      expect(LOCAL_API_ALREADY_CONFIRMED_TOOLS.has(w)).toBe(false);
    }
    const real = buildToolHandlers({ requestConfirm: async () => false });
    const passThrough = Object.keys(real).filter(
      (n) => LOCAL_API_READ_ONLY_TOOLS.has(n) || LOCAL_API_ALREADY_CONFIRMED_TOOLS.has(n),
    );
    const guardedNames = Object.keys(real).filter((n) => !passThrough.includes(n));
    // Las cuatro escrituras y la lectura de la bandeja, que marca los mensajes como leídos.
    expect(guardedNames.sort()).toEqual([...Object.keys(WRITES), "nido_read_inbox"].sort());
  });

  it("leer la bandeja NIDO por la API pregunta antes (marca como leídos mensajes privados; auditoría en solo lectura, 2026-12-16)", async () => {
    expect(LOCAL_API_READ_ONLY_TOOLS.has("nido_read_inbox")).toBe(false);
    const real = vi.fn(async () => "mensajes");
    const asked: { title: string; message: string }[] = [];
    const guarded = guardLocalApiHandlers({ nido_read_inbox: real }, async (req) => (asked.push(req), false), t);
    expect(await guarded.nido_read_inbox!({})).not.toBe("mensajes");
    expect(real).not.toHaveBeenCalled();
    expect(asked[0]).toMatchObject({ title: "readInboxTitle", message: "readInbox" });
  });

  it("la tarjeta nombra lo que se va a guardar, con sus propios argumentos", () => {
    const r = describeLocalApiWrite("save_note", WRITES.save_note!, t);
    expect(r.tool).toBe("save_note");
    expect(r.title).toBe("writeTitle");
    expect(r.message).toContain("Lista");
    expect(r.scope).toContain("Lista");
    const long = describeLocalApiWrite("remember_fact", { content: "x".repeat(1000) }, t);
    expect(long.message.length).toBeLessThan(400);
    expect(describeLocalApiWrite("create_reminder", { text: "regar" }, t).message).toContain("writeReminder:");
  });

  it("la descripción de reserva no enseña el nombre interno de la herramienta (101-1)", () => {
    const r = describeLocalApiWrite("herramienta_futura", {}, t);
    expect(r.message).toBe("writeOther");
    expect(r.message).not.toContain("herramienta_futura");
    expect(r.scope).not.toContain("herramienta_futura");
  });
});
