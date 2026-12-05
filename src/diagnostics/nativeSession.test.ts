/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * La batería de la mitad pura de la sesión nativa (ronda 9,
 * paso 1): el registro que la fachada persiste junto a los
 * modelos, su lectura tolerante y el cruce que cobra una
 * desaparición generando. Hasta esta tanda el módulo solo
 * traía el trío M3: no había registro que cruzar, y la
 * bandera nacía sin levantar y nadie la levantaba (H-5).
 * La pieza es pura: el fichero y su IO viven en la fachada
 * (paso 3), como la cabecera de memoryLadder.ts manda para
 * el registro del CrashGuard.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
  crossNativeSessionRecord,
  holdBackgroundIndexingForSession,
  isBackgroundIndexingHeld,
  parseNativeSessionRecord,
  resetBackgroundIndexingHold,
  type NativeSessionRecord,
} from "./nativeSession.js";

const EMPTY: NativeSessionRecord = {
  at: 0,
  model: "",
  nCtx: 0,
  memoryProfile: null,
  reembed: { running: false, done: 0, total: 0 },
  generating: false,
  cleanExitAt: null,
  crossedAt: null,
  verdict: null,
};

/** Un registro entero, tal como la marca de la fachada lo escribe. */
function fullRecord(): NativeSessionRecord {
  return {
    at: 1_735_000_000_000,
    model: "qwen3-0.6b-q4km.gguf",
    nCtx: 8192,
    memoryProfile: "F16",
    reembed: { running: true, done: 12, total: 40 },
    generating: true,
    cleanExitAt: 1_735_000_060_000,
    crossedAt: null,
    verdict: {
      exitAt: 1_734_000_000_000,
      diedGenerating: true,
      reembedRunning: false,
      model: "qwen3-1.7b-q4km.gguf",
      nCtx: 4096,
      memoryProfile: null,
    },
  };
}

afterEach(() => {
  resetBackgroundIndexingHold();
});

describe("la sesión nativa: registro, lectura y cruce (ronda 9, paso 1)", () => {
  it("ida y vuelta: un registro escrito por la marca se lee entero, con todos sus campos", () => {
    const record = fullRecord();
    expect(parseNativeSessionRecord(JSON.stringify(record))).toEqual(record);
  });

  it("lectura tolerante: la basura y los campos de tipos cruzados caen al registro vacío por campos, sin lanzar", () => {
    expect(parseNativeSessionRecord("esto no es json")).toEqual(EMPTY);
    expect(parseNativeSessionRecord(null)).toEqual(EMPTY);
    expect(parseNativeSessionRecord(undefined)).toEqual(EMPTY);
    expect(
      parseNativeSessionRecord(
        JSON.stringify({
          at: "ayer",
          model: 42,
          nCtx: "8192",
          generating: "sí",
          reembed: 42,
          cleanExitAt: "nunca",
          verdict: "muerto",
        }),
      ),
    ).toEqual(EMPTY);
    // Por campos: lo bien tipado se conserva y el resto cae.
    expect(parseNativeSessionRecord(JSON.stringify({ at: 123, generating: true }))).toEqual({
      ...EMPTY,
      at: 123,
      generating: true,
    });
  });

  it("el cruce cuenta: generando sin salida limpia cobra el choque, levanta la bandera y asienta el veredicto una sola vez", () => {
    const record: NativeSessionRecord = {
      ...fullRecord(),
      generating: true,
      cleanExitAt: null,
      crossedAt: null,
      verdict: null,
    };
    const first = crossNativeSessionRecord(record);
    expect(first.countedCrash).toBe(true);
    expect(first.holdBackground).toBe(true);
    expect(first.record).not.toBe(record);
    expect(first.record.generating).toBe(false);
    expect(first.record.crossedAt).toBe(record.at);
    expect(first.record.verdict).toEqual({
      exitAt: record.at,
      diedGenerating: true,
      reembedRunning: true,
      model: record.model,
      nCtx: record.nCtx,
      memoryProfile: record.memoryProfile,
    });
    // La misma generación nunca se cruza dos veces: el segundo
    // cruce devuelve la misma referencia y no cuenta nada.
    const second = crossNativeSessionRecord(first.record);
    expect(second.record).toBe(first.record);
    expect(second.countedCrash).toBe(false);
    expect(second.holdBackground).toBe(false);
  });

  it("el cruce con salida limpia no cuenta ni apaga, pero cruza: el proceso salió por su puerta", () => {
    const record: NativeSessionRecord = {
      ...fullRecord(),
      generating: true,
      cleanExitAt: fullRecord().at + 1000,
      crossedAt: null,
      verdict: null,
    };
    const crossed = crossNativeSessionRecord(record);
    expect(crossed.countedCrash).toBe(false);
    expect(crossed.holdBackground).toBe(false);
    expect(crossed.record.crossedAt).toBe(record.at);
    expect(crossed.record.generating).toBe(false);
    expect(crossed.record.verdict).toBeNull();
  });

  it("el cruce sin generación en vuelo cruza en silencio, y el registro vacío ni se cruza", () => {
    const record: NativeSessionRecord = {
      ...fullRecord(),
      generating: false,
      cleanExitAt: null,
      crossedAt: null,
      verdict: null,
    };
    const crossed = crossNativeSessionRecord(record);
    expect(crossed.countedCrash).toBe(false);
    expect(crossed.holdBackground).toBe(false);
    expect(crossed.record.crossedAt).toBe(record.at);
    expect(crossed.record.verdict).toBeNull();

    const empty = parseNativeSessionRecord(null);
    const untouched = crossNativeSessionRecord(empty);
    expect(untouched.record).toBe(empty);
    expect(untouched.countedCrash).toBe(false);
    expect(untouched.holdBackground).toBe(false);
  });

  it("guarda: la bandera M3 de hoy — hold la levanta, reset la baja", () => {
    expect(isBackgroundIndexingHeld()).toBe(false);
    holdBackgroundIndexingForSession();
    expect(isBackgroundIndexingHeld()).toBe(true);
    resetBackgroundIndexingHold();
    expect(isBackgroundIndexingHeld()).toBe(false);
  });
});
