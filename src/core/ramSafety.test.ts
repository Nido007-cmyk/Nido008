/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * La batería del factor del CrashGuard en el planificador
 * (ronda 9, paso 2): `planDesktopContext` no tenía factor;
 * aunque el registro existiera, ningún plan podría cobrarlo
 * (H-1, su mitad pura). El factor reduce SOLO el presupuesto
 * contra el que se juzga la cabida: el techo de clase se
 * deriva del presupuesto crudo, como en el móvil — la
 * escalera baja bajo el mismo techo. Sin opts, el plan es
 * byte a byte el de hoy (la guarda de identidad lo fija).
 * Las tarjetas nunca pasan factor: el veredicto enseñado es
 * el de la máquina, con factor 1.
 */

import { describe, expect, it } from "vitest";
import { DESKTOP_CATALOG } from "./catalog.js";
import {
  kvCacheTypeAt,
  planDesktopContext,
  type MachineSnapshot,
  type ModelSpec,
} from "./ram.js";

const GIB = 1024 * 1024 * 1024;

const light = DESKTOP_CATALOG.find((e) => e.id === "qwen3-0.6b-q4km")!;

/** 8 GiB sin lectura en vivo: presupuesto 6.174.015.488, techo 16.384. */
const PHOTO_8GIB: MachineSnapshot = { totalRamBytes: 8 * GIB };

/**
 * Un espec sintético cuya cabida cae justo en el suelo q8 con
 * un presupuesto de 1.000 MB: ni el suelo fp16 (1.014.762.560)
 * ni el peldaño de 3072 (1.164.757.504) caben; el suelo q8
 * (896.322.048) sí.
 */
const FLOOR_SPEC: ModelSpec = {
  id: "sintetico-r9-suelo",
  fileBytes: 400_000_000,
  arch: { layers: 28, kvHeads: 8, headDim: 128, vocab: 151936 },
  maxContext: 32768,
};
const PHOTO_FLOOR: MachineSnapshot = {
  totalRamBytes: 16 * GIB,
  freeRamBytes: 1_000_000_000,
};

describe("el factor del CrashGuard en el planificador (ronda 9, paso 2)", () => {
  it("la misma foto al borde: con safety 0,5 el plan elige un peldaño menor que con safety 1", () => {
    const sin = planDesktopContext(light, PHOTO_8GIB)!;
    const con = planDesktopContext(light, PHOTO_8GIB, { safety: 0.5 })!;
    expect(sin.contextSize).toBe(16384);
    expect(con.contextSize).toBe(8192);
    expect(con.contextSize).toBeLessThan(sin.contextSize);
  });

  it("con safety 0,5 un plan que sin factor es amarillo de suelo q8 sale rojo", () => {
    const sin = planDesktopContext(FLOOR_SPEC, PHOTO_FLOOR)!;
    expect(sin.fit).toBe("yellow");
    expect(sin.kvCacheType).toBe("Q8_0");
    expect(sin.contextSize).toBe(2048);
    const con = planDesktopContext(FLOOR_SPEC, PHOTO_FLOOR, { safety: 0.5 })!;
    expect(con.fit).toBe("red");
    expect(con.budgetBytes).toBe(500_000_000);
  });

  it("el techo de clase no baja con el factor: solo baja el peldaño elegido", () => {
    const sin = planDesktopContext(light, PHOTO_8GIB)!;
    const con = planDesktopContext(light, PHOTO_8GIB, { safety: 0.5 })!;
    expect(con.ceiling).toBe(sin.ceiling);
    expect(con.ceiling).toBe(16384);
    // La conjunción es el caso: el techo se sostiene Y el
    // peldaño baja (sin la segunda mitad, el caso no
    // distingue un planificador que ignora el factor).
    expect(con.contextSize).toBe(8192);
    expect(con.contextSize).toBeLessThan(sin.contextSize);
  });

  it("la nota del plan degradado por el factor nombra el factor; sin factor, la nota es la de hoy", () => {
    const con = planDesktopContext(light, PHOTO_8GIB, { safety: 0.5 })!;
    expect(con.note).toContain("budget at 50% after a memory crash");
    const sin = planDesktopContext(light, PHOTO_8GIB)!;
    expect(sin.note).toBe("");
  });

  it("kvCacheTypeAt con safety devuelve Q8_0 en la foto donde sin él devuelve F16", () => {
    const photo: MachineSnapshot = {
      totalRamBytes: 16 * GIB,
      freeRamBytes: 2_500_000_000,
    };
    expect(kvCacheTypeAt(light, photo, 8192)).toBe("F16");
    expect(kvCacheTypeAt(light, photo, 8192, { safety: 0.5 })).toBe("Q8_0");
  });

  it("guarda de identidad: sin opts, planDesktopContext y kvCacheTypeAt devuelven exactamente lo de hoy", () => {
    const sinOpts = planDesktopContext(light, PHOTO_8GIB);
    const conUno = planDesktopContext(light, PHOTO_8GIB, { safety: 1 });
    expect(conUno).toEqual(sinOpts);
    expect(sinOpts).toMatchObject({ contextSize: 16384, ceiling: 16384, fit: "green" });
    const photo: MachineSnapshot = {
      totalRamBytes: 16 * GIB,
      freeRamBytes: 2_500_000_000,
    };
    expect(kvCacheTypeAt(light, photo, 8192, { safety: 1 })).toBe(
      kvCacheTypeAt(light, photo, 8192),
    );
    expect(kvCacheTypeAt(light, photo, 8192)).toBe("F16");
  });
});
