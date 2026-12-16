/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * escritorio.panel — E11 paso 5: el panel de sesión que
 * crece el pie de cifras de la barra (`src/desktop/panel.ts`).
 * Contrato de cifras como conducta (el del móvil): cada
 * cifra enseñada tiene su fuente viva nombrada — las
 * mediciones del gestor de modelos que `boot.stats` ya trae
 * y `ram.ts` —; lo que no se puede medir no se enseña, con
 * su hueco declarado en la forma del pie de hoy. Ninguna
 * cifra fabricada, estimada ni heredada de un papel.
 *
 * Nacimiento (acto 1 de E11): rojo por ausencia entera.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readAppSource } from "../../app/src/App/appSource.testkit.js";

type Panel = typeof import("./panel.js");
let pieza: Panel | null = null;
beforeAll(async () => {
  pieza = await import("./panel.js").catch(() => null);
});
function P(): Panel {
  if (!pieza)
    throw new Error(
      "ausencia entera de la pieza: src/desktop/panel.ts (el panel de sesión de E11 paso 5 no está construido)",
    );
  return pieza;
}

type Sources = import("./panel.js").PanelSources;
const full: Sources = {
  ramUsedBytes: 5 * 2 ** 30,
  ramTotalBytes: 16 * 2 ** 30,
  diskUsedBytes: 120 * 2 ** 30,
  diskTotalBytes: 512 * 2 ** 30,
  lastGenRate: 42.5,
  modelName: "Qwen3 8B",
  modelSizeBytes: 5.2 * 2 ** 30,
  contextSize: 32768,
  contextUsedFraction: 0.25,
  memoryUsedBytes: () => 640 * 2 ** 20,
};
const byId = (figs: import("./panel.js").PanelFigure[], id: string) => figs.find((f) => f.id === id);

describe("escritorio.panel · cada cifra contra su fuente, al momento de leerla", () => {
  it("la cifra del modelo es la de su fuente: el modelo activo y su tamaño, ni otro ni estimado", () => {
    const m = P();
    const fig = byId(m.composePanelFigures(full), "model");
    expect(fig).toBeDefined();
    expect(fig!.hole).toBe(false);
    expect(fig!.text).toContain("Qwen3 8B");
    // Otra fuente, otra cifra: la figura sigue a la fuente.
    const other = byId(
      m.composePanelFigures({ ...full, modelName: "LFM2.5 1.2B", modelSizeBytes: 1.2 * 2 ** 30 }),
      "model",
    );
    expect(other!.text).toContain("LFM2.5 1.2B");
    expect(other!.text).not.toContain("Qwen3 8B");
  });

  it("la cifra de contexto es la de su fuente: el tamaño de contexto y su fracción usada", () => {
    const m = P();
    const fig = byId(m.composePanelFigures(full), "context");
    expect(fig).toBeDefined();
    expect(fig!.hole).toBe(false);
    expect(fig!.text).toContain("32768");
    const other = byId(m.composePanelFigures({ ...full, contextSize: 8192 }), "context");
    expect(other!.text).toContain("8192");
    expect(other!.text).not.toContain("32768");
  });

  it("la cifra de velocidad es la tasa real de la última generación de su fuente", () => {
    const m = P();
    const fig = byId(m.composePanelFigures(full), "rate");
    expect(fig).toBeDefined();
    expect(fig!.hole).toBe(false);
    // Auditoría 2026-12-15 (PF14): el separador decimal es el del
    // idioma de la interfaz (español por defecto: coma).
    expect(fig!.text).toBe("42,5 tok/s");
  });

  it("sin tasa real no hay cifra: la figura de velocidad cae en su hueco declarado, sin inventar un cero", () => {
    const m = P();
    const fig = byId(m.composePanelFigures({ ...full, lastGenRate: null }), "rate");
    expect(fig).toBeDefined();
    expect(fig!.hole).toBe(true);
    expect(fig!.text).not.toContain("0");
    expect(fig!.text.length).toBeGreaterThan(0); // el hueco se dice, no se calla
  });

  it("con su fuente apagada, la cifra de disco enseña el hueco del pie de hoy («—»)", () => {
    const m = P();
    const fig = byId(
      m.composePanelFigures({ ...full, diskUsedBytes: null, diskTotalBytes: null }),
      "disk",
    );
    expect(fig).toBeDefined();
    expect(fig!.hole).toBe(true);
    expect(fig!.text).toBe("—");
  });

  it("la foto de memoria se refresca: dos lecturas en dos momentos enseñan lo que la fuente dice en cada una", () => {
    const m = P();
    let now = 640 * 2 ** 20;
    const src = { ...full, memoryUsedBytes: () => now };
    const first = byId(m.composePanelFigures(src), "memory");
    now = 900 * 2 ** 20;
    const second = byId(m.composePanelFigures(src), "memory");
    expect(first!.text).not.toBe(second!.text);
    expect(second!.text).toContain("900");
  });
});

// ---------------------------------------------------------------------
// PC-A (adopciones del 2026-11-29, prep
// de adopciones de ese día): las cifras compuestas
// dicen la unidad en que computan. Los dos ayudantes gb() (el de
// panel.ts y el del renderer en App.tsx) dividen por 1024³ y la
// memoria del panel por 1024²: las cifras que componen son GiB y
// MiB, y así se etiquetan; ningún número cambia, porque el cómputo
// ya era binario. El caso de la superficie de Modelos es contrato
// de fuente (el gb() del renderer es privado de App.tsx; la casa
// pina el texto del renderer leyendo la fuente, como
// channelContract y escritorio.pegado) y cobra la familia entera
// del ayudante: sus 12 compuestos (la fila del modelo, la tarjeta
// de la máquina, las transferencias y el desglose del detalle).
// ---------------------------------------------------------------------

describe("escritorio.panel · PC-A: la unidad que se reporta es la unidad en que se computa", () => {
  it("la cifra de RAM dice GiB, que es lo que su cociente binario computa", () => {
    const m = P();
    const fig = byId(m.composePanelFigures(full), "ram");
    expect(fig!.text).toBe("5,0 / 16,0 GiB");
  });

  it("la cifra de disco dice GiB con sus cifras", () => {
    const m = P();
    const fig = byId(m.composePanelFigures(full), "disk");
    expect(fig!.text).toBe("120,0 / 512,0 GiB");
  });

  it("la cifra del modelo dice GiB con su cifra", () => {
    const m = P();
    const fig = byId(m.composePanelFigures(full), "model");
    expect(fig!.text).toBe("Qwen3 8B · 5,2 GiB");
  });

  it("la cifra de memoria dice MiB, que es lo que su cociente binario computa", () => {
    const m = P();
    const fig = byId(m.composePanelFigures(full), "memory");
    expect(fig!.text).toBe("640 MiB");
  });

  it("guarda: la cifra de contexto sale idéntica a la de hoy, dígito a dígito (su familia no se toca)", () => {
    const m = P();
    const fig = byId(m.composePanelFigures(full), "context");
    expect(fig!.text).toBe("25 % · 32768");
  });

  it("la superficie de Modelos: la fila del modelo dice GiB y ningún compuesto del gb() del renderer conserva «GB»", () => {
    const appSrc = readAppSource();
    expect(appSrc).toContain("{gb(m.sizeBytes)} GiB");
    expect(appSrc).not.toContain("} GB");
    // Visión (preguntar sobre fotos): la fila de los modelos de foto
    // suma su tamaño y su barra de progreso, en GiB (12 → 14).
    expect(appSrc.split("} GiB").length - 1).toBe(14);
  });
});
