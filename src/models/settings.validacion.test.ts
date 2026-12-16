/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * settings.validacion.test.ts — RONDA DE CURAS N-1 del bucle.
 *
 * Los accesores de ajustes servían el valor guardado sin
 * validar contra su dominio (auditoría profunda cruzada
 * 2026-11-28, §N-1): un fichero con un valor fuera de
 * dominio (corrupción parcial que sobrevive como JSON
 * válido, o un dominio cambiado por una versión futura con
 * vuelta atrás) llegaba verbatim a los consumidores: el
 * tope de generación del turno, el idioma OCR del
 * importador, la poda de sesiones (con "muchos",
 * slice(0, NaN) borraba todas las sesiones guardadas).
 *
 * La cura vive en los accesores, al servir: lo válido pasa
 * intacto; lo inválido cae al defecto que el accesor ya
 * sirve cuando el campo falta; el fichero no se toca y
 * ningún paso entra en SETTINGS_MIGRATIONS.
 *
 * Arnés: el falso en memoria de settings.privatePrompt
 * (la escritura va en sitio) y el almacén privado sobre el
 * backend de memoria, que la pieza del prompt legado
 * necesita. Cada caso siembra su settings.json crudo y lee
 * por el accesor: la batería mide lo SERVIDO.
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

describe("N-1 pieza 1 · los enumerados caen a su defecto", () => {
  it("fontScale fuera de la unión cae a standard", async () => {
    seed({ fontScale: "huge" });
    expect(await S.getFontScale()).toBe("standard");
  });

  it("fontScale con tipo mentido cae a standard", async () => {
    seed({ fontScale: 42 });
    expect(await S.getFontScale()).toBe("standard");
  });

  it("fontScale válido pasa intacto", async () => {
    seed({ fontScale: "large" });
    expect(await S.getFontScale()).toBe("large");
  });

  it("languageId fuera de la unión cae al idioma del dispositivo", async () => {
    seed({ languageId: "fr" });
    const served = await S.getLanguageId();
    expect(served).toBe(S.deviceDefaultLanguage());
    expect(served).not.toBe("fr");
  });

  it("languageId válido pasa intacto", async () => {
    seed({ languageId: "es" });
    expect(await S.getLanguageId()).toBe("es");
  });

  it("personalityId fuera de la unión cae al defecto", async () => {
    seed({ personalityId: "banana" });
    expect(await S.getPersonalityId()).toBe("succinct");
  });

  it("personalityId válido pasa intacto", async () => {
    seed({ personalityId: "detailed" });
    expect(await S.getPersonalityId()).toBe("detailed");
  });

  it("routingPreset fuera de la unión cae a balanced", async () => {
    seed({ routingPreset: "turbo" });
    expect(await S.getRoutingPreset()).toBe("balanced");
  });

  it("routingPreset válido pasa intacto", async () => {
    seed({ routingPreset: "research" });
    expect(await S.getRoutingPreset()).toBe("research");
  });
});

describe("N-1 pieza 2 · los numéricos de tope, en su dominio o al defecto", () => {
  it("maxTokens texto cae al defecto", async () => {
    seed({ maxTokens: "muchos" });
    expect(await S.getMaxTokens()).toBe(S.DEFAULT_MAX_TOKENS);
  });

  it("maxTokens negativo cae al defecto", async () => {
    seed({ maxTokens: -50 });
    expect(await S.getMaxTokens()).toBe(S.DEFAULT_MAX_TOKENS);
  });

  it("maxTokens cero cae al defecto", async () => {
    seed({ maxTokens: 0 });
    expect(await S.getMaxTokens()).toBe(S.DEFAULT_MAX_TOKENS);
  });

  it("maxTokens en rango fuera de las píldoras pasa intacto", async () => {
    seed({ maxTokens: 300 });
    expect(await S.getMaxTokens()).toBe(300);
  });

  it("maxTokens en el borde superior pasa intacto", async () => {
    seed({ maxTokens: 2048 });
    expect(await S.getMaxTokens()).toBe(2048);
  });

  it("historyTurnThreshold texto cae a 6", async () => {
    seed({ historyTurnThreshold: "muchos" });
    expect((await S.getMemorySettings()).historyTurnThreshold).toBe(6);
  });

  it("historyTurnThreshold finito fuera del conjunto cae a 6", async () => {
    seed({ historyTurnThreshold: 5 });
    expect((await S.getMemorySettings()).historyTurnThreshold).toBe(6);
  });

  it("historyTurnThreshold del conjunto pasa intacto", async () => {
    seed({ historyTurnThreshold: 8 });
    expect((await S.getMemorySettings()).historyTurnThreshold).toBe(8);
  });

  it("maxSavedSessions texto cae a 10 (la clase que podaba todas las sesiones)", async () => {
    seed({ maxSavedSessions: "muchos" });
    expect((await S.getMemorySettings()).maxSavedSessions).toBe(10);
  });

  it("maxSavedSessions negativo cae a 10", async () => {
    seed({ maxSavedSessions: -5 });
    expect((await S.getMemorySettings()).maxSavedSessions).toBe(10);
  });

  it("maxSavedSessions cero pasa intacto (es el sin tope legítimo)", async () => {
    seed({ maxSavedSessions: 0 });
    expect((await S.getMemorySettings()).maxSavedSessions).toBe(0);
  });
});

describe("N-1 pieza 3 · los booleanos sirven booleanos", () => {
  it("la tabla de la clase: cada accesor con ?? cae a su defecto con un no-booleano", async () => {
    const rows: Array<[Record<string, unknown>, () => Promise<boolean>, boolean]> = [
      [{ hidePromptIdeas: "yes" }, () => S.getHidePromptIdeas(), false],
      [{ voiceInputEnabled: 0 }, () => S.getVoiceInputEnabled(), true],
      [{ voiceSystemReserveEnabled: "no" }, () => S.getVoiceSystemReserveEnabled(), true],
      [{ readAloudEnabled: "yes" }, () => S.getReadAloudEnabled(), false],
      [{ noticesShowText: 0 }, () => S.getNoticesShowText(), true],
      [{ noticesAutostart: "yes" }, () => S.getNoticesAutostart(), false],
      [{ deepResearchMode: "yes" }, () => S.getDeepResearchMode(), false],
      [{ sendOnEnter: "no" }, () => S.getSendOnEnter(), true],
      [{ adaptiveRoutingEnabled: "off" }, () => S.getAdaptiveRoutingEnabled(), true],
      [{ speculativeEnabled: "yes" }, () => S.getSpeculativeEnabled(), false],
    ];
    for (const [fixture, read, expected] of rows) {
      files.clear();
      seed(fixture);
      expect(await read()).toBe(expected);
    }
  });

  it("decodificación especulativa: apagada por defecto, se enciende y se apaga", async () => {
    seed({});
    expect(await S.getSpeculativeEnabled()).toBe(false);
    await S.setSpeculativeEnabled(true);
    expect(await S.getSpeculativeEnabled()).toBe(true);
    await S.setSpeculativeEnabled(false);
    expect(await S.getSpeculativeEnabled()).toBe(false);
  });

  it("la tabla de memoria: los booleanos de getMemorySettings caen a su defecto", async () => {
    seed({ autoSummarize: "no", autoGenerateTitles: 0 });
    const m = await S.getMemorySettings();
    expect(m.autoSummarize).toBe(true);
    expect(m.autoGenerateTitles).toBe(true);
  });

  it("noticesResident con tipo mentido sirve undefined (aún no decidido)", async () => {
    seed({ noticesResident: "yes" });
    expect(await S.getNoticesResident()).toBeUndefined();
  });

  it("los booleanos buenos pasan en las dos direcciones", async () => {
    seed({ voiceInputEnabled: false, hidePromptIdeas: true });
    expect(await S.getVoiceInputEnabled()).toBe(false);
    expect(await S.getHidePromptIdeas()).toBe(true);
  });

  it("noticesResident booleano pasa intacto", async () => {
    seed({ noticesResident: true });
    expect(await S.getNoticesResident()).toBe(true);
  });
});

describe("N-1 pieza 4 · región, registros y la cadena legada", () => {
  it("emergencyRegion en minúsculas cae a la región del dispositivo", async () => {
    seed({ emergencyRegion: "fr" });
    const served = await S.getEmergencyRegion();
    expect(served).toBe(S.deviceRegion());
    expect(served).not.toBe("fr");
  });

  it("emergencyRegion con nombre de país cae a la región del dispositivo", async () => {
    seed({ emergencyRegion: "France" });
    expect(await S.getEmergencyRegion()).toBe(S.deviceRegion());
  });

  it("emergencyRegion con la forma del setter pasa intacto", async () => {
    seed({ emergencyRegion: "MX" });
    expect(await S.getEmergencyRegion()).toBe("MX");
  });

  it("activeModelId con valor no cadena sirve null", async () => {
    seed({ activeModelId: { llm: 42 } });
    expect(await S.getActiveModelId("llm")).toBeNull();
  });

  it("activeModelId con cadena pasa intacto", async () => {
    seed({ activeModelId: { llm: "m1" } });
    expect(await S.getActiveModelId("llm")).toBe("m1");
  });

  it("activeModelId que no es un registro sirve null", async () => {
    seed({ activeModelId: "abc" });
    expect(await S.getActiveModelId("llm")).toBeNull();
  });

  it("modelRoleAssignments se reconstruye: caen el número y la clave desconocida", async () => {
    seed({ modelRoleAssignments: { fast: 42, general: "m1", bogus: "m2" } });
    expect(await S.getModelRoleAssignments()).toEqual({ general: "m1" });
  });

  it("modelRoleAssignments que no es un objeto sirve el registro vacío", async () => {
    seed({ modelRoleAssignments: "texto" });
    expect(await S.getModelRoleAssignments()).toEqual({});
  });

  it("el prompt legado con tipo mentido sirve la cadena vacía", async () => {
    seed({ customSystemPrompt: 42 });
    expect(await S.getCustomSystemPrompt()).toBe("");
  });

});
