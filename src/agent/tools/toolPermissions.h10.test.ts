/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Espejo de H-10 del móvil (PR #470), decisión del dueño: los permisos
 * del agente fallan cerrado. Mientras la lista del usuario no se ha
 * leído, o si no se pudo leer, ninguna herramienta se ejecuta y ningún
 * interruptor se puede cambiar (guardar la lista parcial pisaría la
 * del usuario). La adaptación de PC: al bloquear la bóveda el estado
 * vuelve a «pending», porque nada cuenta como leído en la sesión que
 * viene (el móvil no tiene bloqueo de bóveda).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchToolCall } from "./dispatcher.js";
import {
  getToolPermissionsState,
  isToolDisabled,
  markToolPermissionsPending,
  markToolPermissionsUnreadable,
  onToolPermissionsChange,
  resetToolPermissionsForTests,
  setDisabledTools,
  setToolDisabled,
  toolOffReason,
} from "./toolPermissions.js";
import { actionLog } from "../actionLog.js";

beforeEach(() => {
  resetToolPermissionsForTests();
});

afterEach(() => {
  setDisabledTools([]);
  actionLog.clear();
});

describe("H-10 en PC: estado de arranque y de fallo", () => {
  it("al arrancar (sin lista leída) todas cuentan como apagadas", () => {
    expect(getToolPermissionsState()).toBe("pending");
    expect(isToolDisabled("device_time")).toBe(true);
    expect(toolOffReason("device_time")).toBe("pending");
  });

  it("con la lista leída, solo las que el usuario apagó", () => {
    setDisabledTools(["delete_note"]);
    expect(getToolPermissionsState()).toBe("loaded");
    expect(isToolDisabled("delete_note")).toBe(true);
    expect(toolOffReason("delete_note")).toBe("user");
    expect(isToolDisabled("device_time")).toBe(false);
    expect(toolOffReason("device_time")).toBeNull();
  });

  it("si la lista no se pudo leer, todas apagadas, incluso tras haber leído antes", () => {
    setDisabledTools([]);
    markToolPermissionsUnreadable();
    expect(getToolPermissionsState()).toBe("unreadable");
    expect(isToolDisabled("device_time")).toBe(true);
    expect(toolOffReason("device_time")).toBe("unreadable");
  });

  it("sin lista leída no se cambia ningún interruptor (no se pisa la lista guardada)", () => {
    expect(() => setToolDisabled("delete_note", true)).toThrow(/no se han leído/);
    markToolPermissionsUnreadable();
    expect(() => setToolDisabled("delete_note", false)).toThrow(/no se han leído/);
  });

  it("avisa a los oyentes al leer, al fallar y al cambiar", () => {
    const seen: string[] = [];
    const off = onToolPermissionsChange(() => seen.push(getToolPermissionsState()));
    markToolPermissionsUnreadable();
    setDisabledTools(["x"]);
    setToolDisabled("y", true);
    off();
    setToolDisabled("y", false);
    expect(seen).toEqual(["unreadable", "loaded", "loaded"]);
  });

  it("la adaptación de PC: al bloquear, el estado vuelve a pending y todo cuenta apagado", () => {
    setDisabledTools(["delete_note"]);
    markToolPermissionsPending();
    expect(getToolPermissionsState()).toBe("pending");
    expect(isToolDisabled("device_time")).toBe(true);
    expect(isToolDisabled("delete_note")).toBe(true);
  });
});

describe("H-10 en PC: el despachador no ejecuta mientras no hay lista leída", () => {
  it("pendiente: no llega al handler y el desenlace es disabled", async () => {
    const handler = vi.fn(async () => "12:00");
    const out = await dispatchToolCall({ name: "device_time", arguments: {} }, { device_time: handler });
    expect(handler).not.toHaveBeenCalled();
    // H-3 portado de móvil: pendiente no es «desactivada», es «aún cargando».
    expect(out).toContain("aún se están cargando");
    expect(out).not.toContain("desactivada");
    expect(actionLog.list()[0]).toMatchObject({ tool: "device_time", outcome: "disabled" });
  });

  it("ilegible: no llega al handler y el desenlace es disabled", async () => {
    markToolPermissionsUnreadable();
    const handler = vi.fn(async () => "12:00");
    await dispatchToolCall({ name: "device_time", arguments: {} }, { device_time: handler });
    expect(handler).not.toHaveBeenCalled();
    expect(actionLog.list()[0]).toMatchObject({ tool: "device_time", outcome: "disabled" });
  });
});
