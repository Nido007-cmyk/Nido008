/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

// Espejo de la batería de H-1 del móvil (su PR #485, auditoría de
// Claude sobre la 0.1.141; la vigía de la casa confirmó el mismo
// defecto en PC y la cura se adoptó tal cual): un fallo pasajero
// de lectura (la comprobación de existencia o la lectura lanzan,
// sin juzgar el contenido) seguido de cualquier cambio del
// usuario sobrescribía el fichero SANO con los defaults
// degradados: se perdían los modelos elegidos, el idioma y la
// lista de herramientas apagadas, y encima se dejaba el aviso de
// «ajustes dañados», falso en ese caso. La cura distingue la
// salud de la lectura («ok» / «io» / «corrupt»): con «io» no hay
// marcador y la mutación aborta sin escribir; con «corrupt» el
// comportamiento sellado se conserva entero. Esta batería es la
// reproducción de la verificación convertida en suite permanente
// del repo.

import { describe, it, expect, vi, beforeEach } from "vitest";

const fx = vi.hoisted(() => {
  const DOC = "file:///docs/";
  const files = new Map<string, string>();
  const knobs = { failInfo: false, failRead: false, failUnseal: false };
  return {
    DOC,
    files,
    knobs,
    reset: () => {
      files.clear();
      knobs.failInfo = false;
      knobs.failRead = false;
      knobs.failUnseal = false;
    },
  };
});

vi.mock("../security/fileSystem.js", () => ({
  documentDirectory: fx.DOC,
  getInfoAsync: async (path: string) => {
    if (fx.knobs.failInfo) {
      // Un error del sistema de ficheros: lleva su code, como el real.
      throw Object.assign(new Error("la comprobación murió (E/S)"), { code: "EIO" });
    }
    return { exists: fx.files.has(path) };
  },
  readAsStringAsync: async (path: string) => {
    if (fx.knobs.failRead) {
      // El fallo pasajero de la hoja real: un error de E/S con code.
      throw Object.assign(new Error("la lectura murió (E/S)"), { code: "EIO" });
    }
    if (fx.knobs.failUnseal) {
      // La forma PC del daño al leer: la hoja desella y el sello
      // rechaza el contenido (el error de unseal no lleva code).
      throw new Error("Almacén cifrado de la app: contenido sin sellar o con cabecera desconocida.");
    }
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
    fx.files.set(to, fx.files.get(from) ?? "");
    fx.files.delete(from);
  },
}));

vi.mock("../privacy/keyManager.js", () => ({
  writePrivateSetting: async () => true,
  readPrivateSetting: async () => null,
}));

import {
  DisabledToolsUnconfirmedError,
  SettingsIoError,
  getDisabledToolNames,
  setActiveModelId,
  setCustomSystemPrompt,
  setDisabledToolNames,
  setLanguageId,
} from "./settings.js";
import {
  getToolPermissionsUnreadableKind,
  markToolPermissionsUnreadable,
  resetToolPermissionsForTests,
} from "../agent/tools/toolPermissions.js";

const SETTINGS = `${fx.DOC}settings.json`;
const MARKER = `${fx.DOC}settings-recovered.json`;

const HEALTHY = JSON.stringify({
  activeModelId: { llm: "qwen", embedding: "e5" },
  languageId: "es",
  fontScale: "large",
  disabledTools: ["save_note"],
  format_version: 1,
});

describe("H-1 (PC): un fallo pasajero de lectura no borra los ajustes", () => {
  beforeEach(() => {
    fx.reset();
    resetToolPermissionsForTests();
  });

  it("la comprobación muere + un cambio de modelo: el cambio aborta y el fichero queda byte a byte", async () => {
    fx.files.set(SETTINGS, HEALTHY);
    fx.knobs.failInfo = true;
    await expect(setActiveModelId("embedding", "e5b")).rejects.toBeInstanceOf(SettingsIoError);
    expect(fx.files.get(SETTINGS)).toBe(HEALTHY);
    expect(fx.files.has(MARKER)).toBe(false);
  });

  it("la lectura muere + un cambio de idioma: el cambio aborta y el fichero queda byte a byte", async () => {
    fx.files.set(SETTINGS, HEALTHY);
    fx.knobs.failRead = true;
    await expect(setLanguageId("en")).rejects.toBeInstanceOf(SettingsIoError);
    expect(fx.files.get(SETTINGS)).toBe(HEALTHY);
    expect(fx.files.has(MARKER)).toBe(false);
  });

  it("la lectura muere + guardar el prompt personalizado: aborta antes de tocar el fichero", async () => {
    fx.files.set(SETTINGS, HEALTHY);
    fx.knobs.failRead = true;
    await expect(setCustomSystemPrompt("mi prompt")).rejects.toBeInstanceOf(SettingsIoError);
    expect(fx.files.get(SETTINGS)).toBe(HEALTHY);
    expect(fx.files.has(MARKER)).toBe(false);
  });

  it("pasado el fallo pasajero, el mismo cambio sí se guarda y conserva todo lo demás", async () => {
    fx.files.set(SETTINGS, HEALTHY);
    fx.knobs.failRead = true;
    await expect(setActiveModelId("embedding", "e5b")).rejects.toBeInstanceOf(SettingsIoError);
    fx.knobs.failRead = false;
    await setActiveModelId("embedding", "e5b");
    const saved = JSON.parse(fx.files.get(SETTINGS)!);
    expect(saved.activeModelId).toEqual({ llm: "qwen", embedding: "e5b" });
    expect(saved.languageId).toBe("es");
    expect(saved.fontScale).toBe("large");
    expect(saved.disabledTools).toEqual(["save_note"]);
    expect(fx.files.has(MARKER)).toBe(false);
  });

  it("control sin fallo: varios cambios conservan el fichero entero y no hay marcador", async () => {
    fx.files.set(SETTINGS, HEALTHY);
    await setActiveModelId("llm", "otro");
    await setLanguageId("en");
    const saved = JSON.parse(fx.files.get(SETTINGS)!);
    expect(saved.activeModelId).toEqual({ llm: "otro", embedding: "e5" });
    expect(saved.languageId).toBe("en");
    expect(saved.fontScale).toBe("large");
    expect(saved.disabledTools).toEqual(["save_note"]);
    expect(fx.files.has(MARKER)).toBe(false);
  });
});

describe("H-1 (PC): la corrupción real conserva el comportamiento sellado", () => {
  beforeEach(() => {
    fx.reset();
    resetToolPermissionsForTests();
  });

  it("JSON roto + un cambio: se escribe con la marca de «sin confirmar» y hay marcador", async () => {
    fx.files.set(SETTINGS, "{roto");
    await setActiveModelId("llm", "m1");
    const saved = JSON.parse(fx.files.get(SETTINGS)!);
    expect(saved.activeModelId).toEqual({ llm: "m1" });
    expect(saved.disabledToolsUnconfirmed).toBe(true);
    expect(fx.files.has(MARKER)).toBe(true);
  });

  it("un JSON que no es un objeto + un cambio: la misma vía de corrupción", async () => {
    fx.files.set(SETTINGS, "42");
    await setActiveModelId("llm", "m1");
    const saved = JSON.parse(fx.files.get(SETTINGS)!);
    expect(saved.disabledToolsUnconfirmed).toBe(true);
    expect(fx.files.has(MARKER)).toBe(true);
  });

  it("confirmar la lista tras la corrupción sigue funcionando (la salida de H-10)", async () => {
    fx.files.set(SETTINGS, "{roto");
    await setDisabledToolNames(["save_note"]);
    expect(await getDisabledToolNames()).toEqual(["save_note"]);
    expect(JSON.parse(fx.files.get(SETTINGS)!).disabledToolsUnconfirmed).toBeUndefined();
  });

  it("la forma PC del daño: el sello rechaza el contenido al leer (unseal) y la vía es la de corrupción", async () => {
    // En PC la hoja desella al leer: un fichero dañado no llega
    // como texto roto, llega como un lanzamiento del sello. Ese
    // lanzamiento juzgó el contenido: es «corrupt», no «io» — la
    // mutación escribe con la marca, hay marcador, y la salida
    // de H-10 (guardar la lista completa) sigue abierta. Si esto
    // cayera en «io», la mutación abortaría para siempre y el
    // fallo cerrado no tendría salida.
    fx.files.set(SETTINGS, HEALTHY);
    fx.knobs.failUnseal = true;
    await setActiveModelId("llm", "m1");
    const saved = JSON.parse(fx.files.get(SETTINGS)!);
    expect(saved.activeModelId).toEqual({ llm: "m1" });
    expect(saved.disabledToolsUnconfirmed).toBe(true);
    expect(fx.files.has(MARKER)).toBe(true);
    fx.knobs.failUnseal = false;
    await setDisabledToolNames(["save_note"]);
    expect(await getDisabledToolNames()).toEqual(["save_note"]);
  });

  it("el bloqueo por el sello que rechaza es «damaged», no «transient»", async () => {
    fx.files.set(SETTINGS, HEALTHY);
    fx.knobs.failUnseal = true;
    await expect(getDisabledToolNames()).rejects.toBeInstanceOf(DisabledToolsUnconfirmedError);
    markToolPermissionsUnreadable();
    expect(getToolPermissionsUnreadableKind()).toBe("damaged");
  });
});

describe("H-3 (PC): la lectura que falla anota el tipo de bloqueo", () => {
  beforeEach(() => {
    fx.reset();
    resetToolPermissionsForTests();
  });

  it("fallo pasajero de E/S: el bloqueo es «transient» (un nuevo desbloqueo sí puede salir)", async () => {
    fx.files.set(SETTINGS, HEALTHY);
    fx.knobs.failRead = true;
    await expect(getDisabledToolNames()).rejects.toBeInstanceOf(DisabledToolsUnconfirmedError);
    markToolPermissionsUnreadable();
    expect(getToolPermissionsUnreadableKind()).toBe("transient");
  });

  it("JSON roto: el bloqueo es «damaged» (volver a leer lee lo mismo)", async () => {
    fx.files.set(SETTINGS, "{roto");
    await expect(getDisabledToolNames()).rejects.toBeInstanceOf(DisabledToolsUnconfirmedError);
    markToolPermissionsUnreadable();
    expect(getToolPermissionsUnreadableKind()).toBe("damaged");
  });

  it("la marca escrita en un fichero sano: el bloqueo es «damaged»", async () => {
    fx.files.set(
      SETTINGS,
      JSON.stringify({ disabledTools: ["save_note"], disabledToolsUnconfirmed: true, format_version: 1 }),
    );
    await expect(getDisabledToolNames()).rejects.toBeInstanceOf(DisabledToolsUnconfirmedError);
    markToolPermissionsUnreadable();
    expect(getToolPermissionsUnreadableKind()).toBe("damaged");
  });

  it("fichero sano y legible: la lista sale y no hay tipo de bloqueo", async () => {
    fx.files.set(SETTINGS, HEALTHY);
    expect(await getDisabledToolNames()).toEqual(["save_note"]);
    expect(getToolPermissionsUnreadableKind()).toBeNull();
  });
});
