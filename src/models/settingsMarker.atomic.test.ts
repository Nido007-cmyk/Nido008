/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * settingsMarker.atomic.test.ts — la escritura atómica del
 * marcador de ajustes restablecidos (cura de la cola de PC,
 * espejo del #473 del móvil).
 *
 * El marcador (settings-recovered.json) es el mecanismo que
 * hace honesto el falla-cerrado de los ajustes dañados: la
 * lectura que degrada lo deja y la pantalla lo consume una
 * sola vez para avisar. Va sellado con la DEK por la costura
 * de fileSystem, así que su cura no es writeFileDurable
 * (que escribiría en claro) sino la forma de la propia
 * settings.ts: temporal fijo + moveAsync por la costura,
 * como writeSettings.
 *
 * Escrito directo, un corte a mitad lo dejaba con el JSON
 * roto: takeSettingsRecoveryNotice caía a null SIN
 * consumirlo, el aviso se perdía para siempre y el marcador
 * roto tapaba los siguientes. La muerte se simula armando
 * el moveAsync del doble para que lance: el marcador nuevo
 * no nace, el temporal se barre, la lectura degrada igual
 * y un marcador anterior queda intacto.
 *
 * El arnés es el de settings.recovery.test.ts (la costura
 * fingida en memoria) con la perilla del renombrado.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const fx = vi.hoisted(() => {
  const DOC = "file:///docs/";
  const files = new Map<string, string>();
  const knobs = { failMove: false };
  return {
    DOC,
    files,
    knobs,
    reset: () => {
      files.clear();
      knobs.failMove = false;
    },
  };
});

vi.mock("../security/fileSystem.js", () => ({
  documentDirectory: fx.DOC,
  getInfoAsync: async (path: string) => ({ exists: fx.files.has(path) }),
  readAsStringAsync: async (path: string) => {
    const v = fx.files.get(path);
    if (v === undefined) throw new Error(`no existe: ${path}`);
    return v;
  },
  writeAsStringAsync: async (path: string, content: string) => {
    fx.files.set(path, content);
  },
  deleteAsync: async (path: string) => {
    fx.files.delete(path);
  },
  moveAsync: async ({ from, to }: { from: string; to: string }) => {
    if (fx.knobs.failMove) {
      throw new Error("el renombrado murió (muerte simulada)");
    }
    fx.files.set(to, fx.files.get(from) ?? "");
    fx.files.delete(from);
  },
}));

import { getActiveModelId, takeSettingsRecoveryNotice } from "./settings.js";

const SETTINGS = `${fx.DOC}settings.json`;
const MARKER = `${fx.DOC}settings-recovered.json`;
const MARKER_TMP = `${MARKER}.tmp`;

describe("el marcador de ajustes restablecidos nace atómico", () => {
  beforeEach(() => fx.reset());

  it("la degradación deja el marcador por renombrado, sin temporal colgando, y se consume una sola vez", async () => {
    fx.files.set(SETTINGS, "{esto no es json");
    expect(await getActiveModelId("llm")).toBeNull();
    expect(fx.files.has(MARKER)).toBe(true);
    expect(fx.files.has(MARKER_TMP)).toBe(false);
    const marker = JSON.parse(fx.files.get(MARKER) ?? "{}") as { at?: string };
    expect(marker.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const first = await takeSettingsRecoveryNotice();
    expect(first).toBe(marker.at);
    expect(await takeSettingsRecoveryNotice()).toBeNull();
  });

  it("muerte en el renombrado: no nace marcador, el temporal se barre y la lectura degrada igual", async () => {
    fx.knobs.failMove = true;
    fx.files.set(SETTINGS, "{roto");
    expect(await getActiveModelId("llm")).toBeNull();
    expect(fx.files.has(MARKER)).toBe(false);
    expect(fx.files.has(MARKER_TMP)).toBe(false);
    expect(await takeSettingsRecoveryNotice()).toBeNull();
  });

  it("muerte en el renombrado con un aviso anterior pendiente: el anterior queda intacto y consumible", async () => {
    const previous = JSON.stringify({ at: "2020-01-01T00:00:00.000Z" });
    fx.files.set(MARKER, previous);
    fx.knobs.failMove = true;
    fx.files.set(SETTINGS, "{roto");
    expect(await getActiveModelId("llm")).toBeNull();
    expect(fx.files.get(MARKER)).toBe(previous);
    fx.knobs.failMove = false;
    expect(await takeSettingsRecoveryNotice()).toBe("2020-01-01T00:00:00.000Z");
  });
});
