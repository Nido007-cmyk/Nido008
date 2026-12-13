/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * startupBackground.test.ts: el fallo al guardar una entrada del registro
 * de acciones queda contado y en el diagnóstico (gemela del H-06 del
 * móvil, auditoría 0.1.138).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as fs from "node:fs";
import {
  getActionLogPersistenceState,
  getActionLogSaveFailures,
  markActionLogPersistenceStarted,
  reportActionLogSaveFailure,
  resetActionLogPersistenceStateForTests,
} from "./startupBackground.js";

beforeEach(() => resetActionLogPersistenceStateForTests());

describe("H-06: fallos al guardar el registro de acciones", () => {
  it("arranca en pending y pasa a started al conectar el registro", () => {
    expect(getActionLogPersistenceState()).toBe("pending");
    markActionLogPersistenceStarted();
    expect(getActionLogPersistenceState()).toBe("started");
  });

  it("cada fallo se cuenta, el estado queda en failed y solo el primero deja línea", () => {
    markActionLogPersistenceStarted();
    const warn = vi.fn();
    reportActionLogSaveFailure(new Error("database is locked"), warn);
    reportActionLogSaveFailure(new Error("database is locked"), warn);
    expect(getActionLogSaveFailures()).toBe(2);
    expect(getActionLogPersistenceState()).toBe("failed");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![1]).toBe("database is locked");
  });

  it("un fallo no vuelve a started al reconectar", () => {
    reportActionLogSaveFailure(new Error("x"), vi.fn());
    markActionLogPersistenceStarted();
    expect(getActionLogPersistenceState()).toBe("failed");
  });

  it("el sumidero de actionLogStore informa el fallo en vez de un catch vacío", () => {
    const store = fs.readFileSync(new URL("../agent/actionLogStore.ts", import.meta.url), "utf-8");
    expect(store).toContain("appendAction(entry).catch((e) => reportActionLogSaveFailure(e));");
    expect(store).not.toContain("appendAction(entry).catch(() => {})");
    expect(store).toContain("markActionLogPersistenceStarted();");
  });
});
