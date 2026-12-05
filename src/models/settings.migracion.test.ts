/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * settings.migracion.test.ts — #117 (cola de adopciones de la casa,
 * guardas de migración de ajustes): la cadena
 * de migración de `settings.json` nace dentro de
 * `readSettings`, el único sitio por el que pasa toda
 * lectura, con las tres guardas que la adopción cobró:
 *
 * 1. Migrar ANTES de la primera lectura servida
 *    (la migración tardía, tras el arranque de la
 *    actividad principal, dejaba actuar una vez con los
 *    valores viejos).
 * 2. «Fresco» = nada almacenado, y solo eso
 *    (el proxy «sin perfil y sin modelo» despojó
 *    instalaciones viejas sin modelo activo).
 * 3. Con el fichero ilegible, la migración espera y
 *    no escribe nada.
 *
 * La cadena de producción nace con CERO pasos: esta
 * batería registra un paso de prueba solo en su
 * ámbito (reconoce la clave legada `idiomaLegado` y
 * la deja como `languageId`) y lo retira al salir.
 * Sin pasos o sin cambios, la lectura no escribe
 * nada: cero escrituras nuevas es invariante, no
 * preferencia. 7 casos (4R / 3V firmados). Las curas
 * de la auditoría profunda de #117 añaden 7 casos más
 * en sus propios describe (G-1 ×2, G-4, G-5 ×2, G-2,
 * G-3): 14 en total; los de G-6 viven en la batería
 * del marcador (settings.recovery.test.ts).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";

const fx = vi.hoisted(() => {
  const DOC = "file:///docs/";
  const files: Map<string, string> = new Map();
  // Perillas del movimiento (curas de la auditoría #117):
  // failNextMove hace lanzar al próximo moveAsync una vez
  // (la sonda D4 de G-2); holdMove lo retiene hasta que el
  // caso suelta el diferido (la carrera H1 de G-3).
  const knobs: {
    failNextMove: boolean;
    holdMove: Promise<void> | null;
    moveCalls: number;
  } = {
    failNextMove: false,
    holdMove: null,
    moveCalls: 0,
  };
  return {
    DOC,
    files,
    knobs,
    reset: () => {
      files.clear();
      knobs.failNextMove = false;
      knobs.holdMove = null;
      knobs.moveCalls = 0;
    },
  };
});

vi.mock("../security/fileSystem.js", () => ({
  documentDirectory: fx.DOC,
  getInfoAsync: async (path: string) => ({ exists: fx.files.has(path) }),
  readAsStringAsync: async (ruta: string) => {
    const v = fx.files.get(ruta);
    if (v === undefined) throw new Error(`no existe: ${ruta}`);
    return v;
  },
  writeAsStringAsync: async (path: string, content: string) => {
    fx.files.set(path, content);
  },
  deleteAsync: async (path: string) => {
    fx.files.delete(path);
  },
  // Con moveAsync presente, writeSettings ejerce su camino
  // real (temporal + movimiento) en toda la batería. El
  // contenido se captura al llamar: cada escritura mueve
  // SU temporal, y la carrera de G-3 se mide sobre el
  // estado final, como la sonda H1 de la auditoría.
  moveAsync: async ({ from, to }: { from: string; to: string }): Promise<void> => {
    fx.knobs.moveCalls++;
    const content = fx.files.get(from) ?? "";
    fx.files.delete(from);
    if (fx.knobs.failNextMove) {
      fx.knobs.failNextMove = false;
      throw new Error("el movimiento murió a mitad (sonda D4)");
    }
    if (fx.knobs.holdMove) {
      const hold = fx.knobs.holdMove;
      fx.knobs.holdMove = null;
      await hold;
    }
    fx.files.set(to, content);
  },
}));

import { SettingsVersionError } from "../security/formatVersion.js";
import * as settings from "./settings.js";

const SETTINGS_PATH = `${fx.DOC}settings.json`;

function writeRaw(content: string): void {
  fx.files.set(SETTINGS_PATH, content);
}

function fixture(name: string): string {
  return readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");
}

/** El registro de la pieza; su ausencia es el rojo de nacimiento. */
function REG(): settings.SettingsMigrationStep[] {
  const reg = (settings as { SETTINGS_MIGRATIONS?: settings.SettingsMigrationStep[] })
    .SETTINGS_MIGRATIONS;
  if (!reg) {
    throw new Error(
      "ausencia de la pieza: SETTINGS_MIGRATIONS no existe en settings.ts (la cadena de migración de #117 no está construida)",
    );
  }
  return reg;
}

/** El paso de prueba: cuenta reconocimientos y aplicaciones. */
function testStep() {
  const step: settings.SettingsMigrationStep & {
    restartEffectNoteKey?: string | null;
    recognitions: number;
    applications: number;
  } = {
    id: "prueba-idioma-legado",
    // La letra de efecto diferido (G-5): este paso no mueve
    // ningún ajuste con efecto tras reiniciar y lo declara.
    // Su tipo local la gana como opcional en la intersección
    // hasta que la cura de G-5 la haga obligatoria en el
    // contrato; la declaración es la que el tipo exigirá.
    restartEffectNoteKey: null,
    recognitions: 0,
    applications: 0,
    recognizes(parsed: Record<string, unknown>): boolean {
      this.recognitions++;
      return typeof parsed.idiomaLegado === "string";
    },
    apply(parsed: Record<string, unknown>): boolean {
      this.applications++;
      parsed.languageId = parsed.idiomaLegado;
      delete parsed.idiomaLegado;
      return true;
    },
  };
  return step;
}

let active: ReturnType<typeof testStep> | null = null;

/**
 * El paso fantasma de G-1 (ronda de curas de la auditoría
 * #117): muta valores ANIDADOS (empuja al array de
 * herramientas apagadas y escribe en el objeto de roles)
 * y después lanza. Si la foto de restauración comparte
 * lo anidado con el original, su mutación sobrevive a la
 * restauración y se sirve (G-1a) o se persiste cuando
 * otro paso toca (G-1b). Se registra y se retira dentro
 * de cada caso, sin apoyarse en el `active` del fichero.
 * Su tipo local declara ya la letra de efecto diferido
 * como opcional: la pieza G-5 la hará obligatoria en el
 * contrato y este paso la declara desde su nacimiento.
 */
function ghostStep() {
  const step: settings.SettingsMigrationStep & {
    restartEffectNoteKey?: string | null;
    applications: number;
  } = {
    id: "prueba-fantasma-g1",
    restartEffectNoteKey: null,
    applications: 0,
    recognizes(parsed: Record<string, unknown>): boolean {
      return Array.isArray(parsed.disabledTools);
    },
    apply(parsed: Record<string, unknown>): boolean {
      this.applications++;
      (parsed.disabledTools as string[]).push("herramientaFantasma");
      (parsed.modelRoleAssignments as Record<string, string>).chat = "fantasma";
      throw new Error("el paso fantasma lanza tras mutar lo anidado");
    },
  };
  return step;
}

function unregisterStep(step: settings.SettingsMigrationStep): void {
  const reg = REG();
  const i = reg.indexOf(step);
  if (i >= 0) reg.splice(i, 1);
}

beforeEach(() => {
  fx.reset();
  active = null;
});

afterEach(() => {
  const reg = (settings as { SETTINGS_MIGRATIONS?: settings.SettingsMigrationStep[] })
    .SETTINGS_MIGRATIONS;
  if (reg && active) {
    const i = reg.indexOf(active);
    if (i >= 0) reg.splice(i, 1);
  }
  active = null;
});

function registerStep() {
  active = testStep();
  REG().push(active);
  return active;
}

describe("#117 · la cadena de migración dentro de la lectura", () => {
  it("orden: el primer accesor que el proceso llama sirve ya el valor migrado", async () => {
    const step = registerStep();
    writeRaw(JSON.stringify({ activeModelId: {}, idiomaLegado: "pt" }));
    // La migración corrió dentro de la lectura, antes de
    // servir: el primer accesor ya ve el valor nuevo.
    await expect(settings.getLanguageId()).resolves.toBe("pt");
    expect(step.applications).toBe(1);
    // Y la forma legada ya no está en lo servido ni en el fichero.
    const raw = JSON.parse(fx.files.get(SETTINGS_PATH) ?? "null");
    expect(raw.idiomaLegado).toBeUndefined();
    expect(raw.languageId).toBe("pt");
  });

  it("una sola vez por cambio: dos lecturas seguidas corren el paso una vez y sirven lo mismo", async () => {
    const step = registerStep();
    writeRaw(JSON.stringify({ activeModelId: {}, idiomaLegado: "pt" }));
    const first = await settings.getLanguageId();
    const second = await settings.getLanguageId();
    expect(first).toBe("pt");
    expect(second).toBe(first);
    // La escritura de vuelta dejó la forma migrada en el
    // fichero: la segunda lectura ya no reconoce la forma
    // legada y el paso no corre otra vez.
    expect(step.applications).toBe(1);
  });

  it("fresco de verdad: sin fichero, no corre ningún paso y no se escribe ningún fichero", async () => {
    const step = registerStep();
    await settings.getLanguageId();
    expect(step.recognitions).toBe(0);
    expect(fx.files.has(SETTINGS_PATH)).toBe(false);
  });

  it("no fresco con fichero vacío de claves conocidas: la cadena sí corre (la señal es la existencia)", async () => {
    const step = registerStep();
    writeRaw("{}");
    await settings.getLanguageId();
    // El fichero existe: la cadena lo atravesó (el paso
    // fue consultado), aunque no reconociera nada en él.
    expect(step.recognitions).toBeGreaterThan(0);
    expect(step.applications).toBe(0);
    // Y sin cambios, la lectura no escribió nada.
    expect(fx.files.get(SETTINGS_PATH)).toBe("{}");
  });
});

describe("#117 · curas de la auditoría profunda · G-1 la foto de restauración", () => {
  it("G-1a (lo servido): un paso que muta lo anidado y lanza no deja su mutación en lo que se sirve", async () => {
    const ghost = ghostStep();
    REG().push(ghost);
    try {
      writeRaw(
        JSON.stringify({
          activeModelId: {},
          disabledTools: ["realApagada"],
          modelRoleAssignments: { fast: "modelo-rapido" },
        }),
      );
      // La sonda D2 de la auditoría: con la foto superficial,
      // lo servido traía la herramienta fantasma y el rol
      // fantasma, porque la restauración compartía lo anidado.
      await expect(settings.getDisabledToolNames()).resolves.toEqual(["realApagada"]);
      await expect(settings.getModelRoleAssignments()).resolves.toEqual({
        fast: "modelo-rapido",
      });
      // El paso corrió en cada lectura (siempre lanza y nada
      // se asienta): su aislamiento no está en duda, solo su
      // foto.
      expect(ghost.applications).toBe(2);
    } finally {
      unregisterStep(ghost);
    }
  });

  it("G-1b (lo persistido): la mutación anidada de un paso que lanza no llega al fichero cuando otro paso toca", async () => {
    const ghost = ghostStep();
    const flat = testStep();
    REG().push(ghost);
    REG().push(flat);
    try {
      writeRaw(
        JSON.stringify({
          activeModelId: {},
          disabledTools: ["realApagada"],
          idiomaLegado: "pt",
        }),
      );
      await expect(settings.getLanguageId()).resolves.toBe("pt");
      // La sonda D2b: el segundo paso tocó una clave plana y
      // la escritura de vuelta asentó el objeto; con la foto
      // superficial, la mutación fantasma viajaba dentro.
      const raw = JSON.parse(fx.files.get(SETTINGS_PATH) ?? "null");
      expect(raw.languageId).toBe("pt");
      expect(raw.idiomaLegado).toBeUndefined();
      expect(raw.disabledTools).toEqual(["realApagada"]);
    } finally {
      unregisterStep(ghost);
      unregisterStep(flat);
    }
  });
});

describe("#117 · curas de la auditoría profunda · G-4 el diagnóstico y G-5 la letra como contrato", () => {
  /** Un paso que toca una clave plana y lanza: su fallo se reintenta en cada lectura. */
  function flatThrowStep() {
    const step: settings.SettingsMigrationStep & {
      restartEffectNoteKey?: string | null;
      applications: number;
    } = {
      id: "prueba-plano-que-lanza-g4",
      restartEffectNoteKey: null,
      applications: 0,
      recognizes(parsed: Record<string, unknown>): boolean {
        return typeof parsed.claveG4 === "string";
      },
      apply(parsed: Record<string, unknown>): boolean {
        this.applications++;
        parsed.languageId = "pt";
        throw new Error("el paso plano lanza tras tocar");
      },
    };
    return step;
  }

  it("G-4: el diagnóstico de un paso roto se asienta una vez, no una por lectura", async () => {
    const step = flatThrowStep();
    REG().push(step);
    try {
      writeRaw(JSON.stringify({ activeModelId: {}, claveG4: "x" }));
      const countFor = () =>
        settings.settingsMigrationDiagnostics().filter((e) => e.includes(step.id)).length;
      const before = countFor();
      await settings.getLanguageId();
      await settings.getLanguageId();
      await settings.getLanguageId();
      // El paso se reintentó en las tres lecturas (nada se
      // asentó: siempre lanza), pero su diagnóstico es uno:
      // «asentado una vez», no una entrada idéntica por
      // lectura sin tope ni deduplicación.
      expect(step.applications).toBe(3);
      expect(countFor() - before).toBe(1);
    } finally {
      unregisterStep(step);
    }
  });

  it("G-5a: un paso sin declaración de efecto diferido no entra: ni se le consulta", async () => {
    // Construido con un molde, como llegaría un paso por
    // una vía sin tipos: la propiedad no existe en el objeto.
    const bare = {
      id: "prueba-sin-letra-g5",
      recognitions: 0,
      applications: 0,
      recognizes(parsed: Record<string, unknown>): boolean {
        this.recognitions++;
        return typeof parsed.claveG5 === "string";
      },
      apply(parsed: Record<string, unknown>): boolean {
        this.applications++;
        parsed.fontScale = "extra-large";
        return true;
      },
    };
    const step = bare as unknown as settings.SettingsMigrationStep;
    REG().push(step);
    try {
      writeRaw(JSON.stringify({ activeModelId: {}, claveG5: "x" }));
      await expect(settings.getFontScale()).resolves.toBe("standard");
      expect(bare.recognitions).toBe(0);
      expect(bare.applications).toBe(0);
      const entries = settings
        .settingsMigrationDiagnostics()
        .filter((e) => e.includes(bare.id));
      expect(entries).toEqual([
        `settings-migration ${bare.id}: sin declaración de efecto diferido; paso no admitido`,
      ]);
    } finally {
      unregisterStep(step);
    }
  });

  it("G-5b (censo de forma): todo paso del registro declara su efecto diferido", () => {
    registerStep();
    // Con el registro de producción en cero pasos, el censo
    // cobra sobre el paso de prueba: la propiedad está
    // presente y su valor es una clave de letra o null.
    // El diente en caliente es el caso G-5a; este guarda la
    // forma el día que el registro tenga pasos reales.
    for (const step of REG()) {
      expect("restartEffectNoteKey" in step).toBe(true);
      expect(
        step.restartEffectNoteKey === null ||
          typeof step.restartEffectNoteKey === "string",
      ).toBe(true);
    }
  });
});

describe("#117 · curas de la auditoría profunda · G-2 la escritura de vuelta no rompe la lectura", () => {
  it("G-2: si el movimiento de la escritura de vuelta muere, la lectura sirve lo migrado y la cadena re-corre en la siguiente", async () => {
    const step = registerStep();
    writeRaw(JSON.stringify({ activeModelId: {}, idiomaLegado: "pt" }));
    fx.knobs.failNextMove = true;
    // La sonda D4 de la auditoría: hoy la primera lectura
    // RECHAZA con el error del movimiento, contra lo que el
    // comentario de la propia escritura de vuelta promete.
    await expect(settings.getLanguageId()).resolves.toBe("pt");
    expect(step.applications).toBe(1);
    // El fallo quedó asentado en el diagnóstico, una vez.
    const entries = settings
      .settingsMigrationDiagnostics()
      .filter((e) => e.includes("escritura de vuelta"));
    expect(entries).toEqual([
      "settings-migration: la escritura de vuelta falló; lo servido va migrado y la cadena re-correrá en la próxima lectura",
    ]);
    // Sin .tmp huérfano, y el fichero sigue en su forma legada.
    expect(fx.files.has(`${SETTINGS_PATH}.tmp`)).toBe(false);
    const legacy = JSON.parse(fx.files.get(SETTINGS_PATH) ?? "null");
    expect(legacy.idiomaLegado).toBe("pt");
    // La segunda lectura (ya sin fallo) re-corre la cadena
    // entera y el fichero queda migrado.
    await expect(settings.getLanguageId()).resolves.toBe("pt");
    expect(step.applications).toBe(2);
    const migrated = JSON.parse(fx.files.get(SETTINGS_PATH) ?? "null");
    expect(migrated.languageId).toBe("pt");
    expect(migrated.idiomaLegado).toBeUndefined();
    expect(fx.files.has(`${SETTINGS_PATH}.tmp`)).toBe(false);
  });
});

describe("#117 · curas de la auditoría profunda · G-3 la escritura de vuelta bajo la cola", () => {
  it("G-3: una mutación concurrente sobrevive a la escritura de vuelta de una lectura", async () => {
    const step = registerStep();
    writeRaw(JSON.stringify({ activeModelId: {}, idiomaLegado: "es" }));
    let releaseMove!: () => void;
    fx.knobs.holdMove = new Promise<void>((resolve) => {
      releaseMove = resolve;
    });
    const reading = settings.getLanguageId();
    // La escritura de la lectura está en vuelo y retenida
    // en su movimiento antes de lanzar la mutación: el
    // orden de la carrera no depende del azar.
    for (let i = 0; i < 1000 && fx.knobs.moveCalls < 1; i++) {
      await new Promise<void>((listo) => setTimeout(listo, 1));
    }
    expect(fx.knobs.moveCalls).toBeGreaterThanOrEqual(1);
    // La mutación del usuario corre mientras la escritura
    // de la lectura sigue retenida: hoy completa entera
    // (la escritura de vuelta no va por la cola); tras la
    // cura correrá encolada tras la re-validación y
    // completará al soltar. El caso cobra el estado
    // final, que es lo que la cura promete.
    let mutDone = false;
    const mutating = settings.setFontScale("large").then(() => {
      mutDone = true;
    });
    for (let i = 0; i < 300 && !mutDone; i++) {
      await new Promise<void>((listo) => setTimeout(listo, 1));
    }
    releaseMove();
    await mutating;
    await expect(reading).resolves.toBe("es");
    // La sonda H1 de la auditoría: hoy la foto vieja de la
    // lectura aterriza después y fontScale desaparece del
    // fichero final. El fichero final guarda las dos
    // cosas: la forma migrada y el cambio concurrente.
    const raw = JSON.parse(fx.files.get(SETTINGS_PATH) ?? "null");
    expect(raw.languageId).toBe("es");
    expect(raw.idiomaLegado).toBeUndefined();
    expect(raw.fontScale).toBe("large");
    expect(step.applications).toBeGreaterThanOrEqual(1);
  });
});

describe("#117 · las guardas que ya vivían, cobradas contra la cadena", () => {
  it("ilegible espera: el fichero queda byte a byte igual tras la lectura y la degradación de hoy se sirve", async () => {
    const corrupt = "{esto no es json";
    writeRaw(corrupt);
    // No lanza: sirve los defaults con su marcador, como hoy.
    await settings.getLanguageId();
    expect(fx.files.get(SETTINGS_PATH)).toBe(corrupt);
    expect(fx.files.has(`${fx.DOC}settings-recovered.json`)).toBe(true);
  });

  it("versión futura no se toca: la fixture v99 sigue fallando cerrado y la cadena no corre antes de ese fallo", async () => {
    const v99 = fixture("settings.v99.json");
    writeRaw(v99);
    await expect(settings.getLanguageId()).rejects.toBeInstanceOf(SettingsVersionError);
    expect(fx.files.get(SETTINGS_PATH)).toBe(v99);
  });

  it("pre-versionado como hoy: la fixture pre-l1 se acepta y se estampa en la próxima escritura, sin escritura nueva al leer", async () => {
    const pre = fixture("settings.pre-l1.json");
    writeRaw(pre);
    await settings.getLanguageId();
    // Leer no escribió nada: el fichero sigue byte a byte.
    expect(fx.files.get(SETTINGS_PATH)).toBe(pre);
    // La próxima mutación estampa la versión, como hoy.
    await settings.setFontScale("large");
    const raw = JSON.parse(fx.files.get(SETTINGS_PATH) ?? "null");
    expect(raw.format_version).toBe(1);
  });
});
