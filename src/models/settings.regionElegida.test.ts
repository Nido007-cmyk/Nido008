/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría final de PC · H-4 (contraste con el móvil,
 * lote 0.1.130): el chat componía el número de
 * emergencias con `getEmergencyRegion()`, que cae a la
 * región del dispositivo cuando nadie eligió país, así
 * que la pregunta «¿cuál es el número de emergencias?»
 * recibía el número del país del sistema sin que nadie
 * lo hubiera elegido (medido en superficie en esta
 * pasada). La cura es la del móvil: un accesor de «solo
 * la elegida» para el chat, que devuelve null sin
 * elección guardada y deja al turno preguntar el país;
 * `getEmergencyRegion()` sigue sirviendo a la pestaña
 * de Emergencia, que preselecciona la del dispositivo.
 * Nace en rojo contra la punta 7742b6f: el accesor no
 * existe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const files = new Map<string, string>();
vi.mock("../security/fileSystem.js", () => ({
  documentDirectory: "/doc/",
  getInfoAsync: vi.fn(async (p: string) => ({ exists: files.has(p) })),
  readAsStringAsync: vi.fn(async (p: string) => {
    if (!files.has(p)) throw new Error("missing");
    return files.get(p)!;
  }),
  writeAsStringAsync: vi.fn(async (p: string, v: string) => void files.set(p, v)),
  moveAsync: vi.fn(async ({ from, to }: { from: string; to: string }) => {
    files.set(to, files.get(from)!);
    files.delete(from);
  }),
  deleteAsync: vi.fn(async (p: string) => void files.delete(p)),
}));

import { createMemorySecureBackend, setTestSecureBackend } from "../privacy/keyManager.js";
import * as S from "./settings.js";

const SETTINGS = "/doc/settings.json";

function seed(obj: Record<string, unknown>): void {
  files.set(SETTINGS, JSON.stringify(obj));
}

beforeEach(() => {
  files.clear();
  setTestSecureBackend(createMemorySecureBackend());
});
afterEach(() => setTestSecureBackend(null));

describe("auditoría final · H-4: la región elegida, sin la del dispositivo", () => {
  it("sin elección guardada devuelve null, aunque el dispositivo tenga región", async () => {
    seed({});
    expect(S.deviceRegion()).not.toBeNull();
    expect(await S.getChosenEmergencyRegion()).toBeNull();
  });

  it("una elección con forma inválida no cuenta como elegida", async () => {
    seed({ emergencyRegion: "fr" });
    expect(await S.getChosenEmergencyRegion()).toBeNull();
    seed({ emergencyRegion: "France" });
    expect(await S.getChosenEmergencyRegion()).toBeNull();
  });

  it("la elección guardada con la forma del setter pasa intacta", async () => {
    seed({ emergencyRegion: "MX" });
    expect(await S.getChosenEmergencyRegion()).toBe("MX");
  });

  it("el accesor de la pestaña conserva su caída al dispositivo", async () => {
    seed({});
    expect(await S.getEmergencyRegion()).toBe(S.deviceRegion());
    seed({ emergencyRegion: "MX" });
    expect(await S.getEmergencyRegion()).toBe("MX");
  });
});
