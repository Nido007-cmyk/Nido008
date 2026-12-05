/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * La batería de la fuente del rojo (tanda del rojo de
 * modelos, paso 1 · CM-2): el veredicto canónico por
 * tarjeta y su fuente, «device» o «moment», la
 * distinción que el móvil selló en la 0.1.116. Con el
 * arnés de modelCards.test.ts (la misma `derive` con
 * fotos inyectadas): sin red y sin disco. Las escenas
 * están cobradas por sonda contra las funciones
 * reales del núcleo antes de nacer (checkpoint de la
 * tanda): a 8 GiB limpia el presupuesto es 5,75 GiB;
 * a 32 GiB con el libre estrangulado a 512 MiB, el
 * vivo cae a 0,50 GiB contra 25,35 GiB canónicos.
 *
 * Nota de nacimiento: antes de la cura el campo
 * `redSource` no existe en la tarjeta; las guardas lo
 * leen con `?? null` para nacer verdes sobre su
 * sustancia (sin rojo no hay fuente) y los rojos lo
 * cobran por su valor exacto.
 */

import { describe, expect, it } from "vitest";
import { DESKTOP_CATALOG } from "./catalog.js";
import type { DiskState } from "./library.js";
import { canonicalBudgetBytes } from "./machine.js";
import { deriveCards, type ModelCard, type ModelTransfer } from "./modelCards.js";
import {
  availableBudgetBytes,
  planDesktopContext,
  type MachineSnapshot,
  type RedSource,
} from "./ram.js";

const GiB = 1024 * 1024 * 1024;
const MiB = 1024 * 1024;
const byId = (cards: ModelCard[], id: string): ModelCard => {
  const c = cards.find((x) => x.entry.id === id);
  if (!c) throw new Error(`no card ${id}`);
  return c;
};
const sourceOf = (card: ModelCard): RedSource | null => card.redSource ?? null;
const NO_CENSUS = new Map<string, DiskState>();
const NO_TRANSFERS = new Map<string, ModelTransfer>();
const derive = (snapshot: MachineSnapshot, extra?: Partial<Parameters<typeof deriveCards>[0]>) =>
  deriveCards({
    snapshot,
    canonicalBudget: canonicalBudgetBytes(snapshot.totalRamBytes || 8 * GiB),
    census: NO_CENSUS,
    residentId: null,
    transfers: NO_TRANSFERS,
    ...extra,
  });

describe("tanda del rojo · paso 1 · la fuente del rojo en el núcleo (CM-2)", () => {
  it("1 · rojo de aparato: a 8 GiB limpia, el 14B y el 32B son rojos en las dos fotos y su fuente es «device»", () => {
    const cards = derive({ totalRamBytes: 8 * GiB });
    for (const id of ["qwen3-14b-q4km", "qwen3-32b-q4km"]) {
      const card = byId(cards, id);
      expect(card.plan!.fit, id).toBe("red");
      expect(sourceOf(card), id).toBe("device");
    }
  });

  it("2 · rojo de momento: a 32 GiB con el libre a 512 MiB, el 7B es rojo en vivo y verde en la canónica: «moment»", () => {
    const cards = derive({ totalRamBytes: 32 * GiB, freeRamBytes: 512 * MiB });
    const card = byId(cards, "qwen2.5-7b-instruct-q4km");
    expect(card.plan!.fit).toBe("red");
    expect(sourceOf(card)).toBe("moment");
  });

  it("3 · rojo de momento en la fila de búsqueda: en la misma foto, el e5 de búsqueda es rojo en vivo y «moment» (la escena de CM-1 en el núcleo)", () => {
    const cards = derive({ totalRamBytes: 32 * GiB, freeRamBytes: 512 * MiB });
    const card = byId(cards, "multilingual-e5-small-q8");
    expect(card.plan!.fit).toBe("red");
    expect(sourceOf(card)).toBe("moment");
  });

  it("4 · la fuente es por tarjeta, no por foto: en una foto mezclada (16 GiB, libre 512 MiB, crédito 2,4 GiB) el 32B sale «device» y el 14B «moment» en la misma derivación", () => {
    const cards = derive({
      totalRamBytes: 16 * GiB,
      freeRamBytes: 512 * MiB,
      releasableBytes: Math.floor(2.4 * GiB),
    });
    const big = byId(cards, "qwen3-32b-q4km");
    expect(big.plan!.fit).toBe("red");
    expect(sourceOf(big)).toBe("device");
    const mid = byId(cards, "qwen3-14b-q4km");
    expect(mid.plan!.fit).toBe("red");
    expect(sourceOf(mid)).toBe("moment");
  });

  it("5 · guarda: sin rojo no hay fuente — a 32 GiB limpia ninguna tarjeta trae fuente, y un amarillo (el 14B a 16384 con 16 GiB) tampoco", () => {
    const clean = derive({ totalRamBytes: 32 * GiB });
    expect(clean.every((c) => sourceOf(c) === null)).toBe(true);
    const yellow = byId(derive({ totalRamBytes: 16 * GiB }), "qwen3-14b-q4km");
    expect(yellow.plan!.fit).toBe("yellow");
    expect(yellow.plan!.contextSize).toBe(16384);
    expect(sourceOf(yellow)).toBeNull();
  });

  it("6 · guarda: sin lectura (total 0) el plan es null y la fuente null en todas; y con el crédito de la prueba 1 de modelCards, la tarjeta del residente no es roja ni trae fuente", () => {
    const noReading = derive({ totalRamBytes: 0 }, { canonicalBudget: canonicalBudgetBytes(8 * GiB) });
    expect(noReading.every((c) => c.plan === null && sourceOf(c) === null)).toBe(true);

    const total = 8 * GiB;
    const cleanSnap: MachineSnapshot = { totalRamBytes: total };
    const resident = DESKTOP_CATALOG.find((e) => e.id === "qwen3-4b-instruct-2507-q4km")!;
    const footprint = planDesktopContext(resident, cleanSnap)!.workingSet.totalBytes;
    const credited: MachineSnapshot = {
      totalRamBytes: total,
      freeRamBytes: availableBudgetBytes(cleanSnap) - footprint,
      releasableBytes: footprint,
    };
    const card = byId(derive(credited, { residentId: resident.id }), resident.id);
    expect(card.plan!.fit).not.toBe("red");
    expect(sourceOf(card)).toBeNull();
  });
});
