/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Cargo 4 (cableado) de la cadena pre-E12 reabierta · la
 * batería de contratos del censo de cableado: cada control
 * visible honra lo que pinta. Gobierno:
 * PREP-CARGO4-CABLEADO.md (el censo en
 * CENSO-CABLEADO-PC.md). La batería entera del cargo son
 * 74 casos: 62 aquí y 12 en las baterías dueñas
 * (memoryList +3, agendaWiring +1, vaultRestoreWiring +2,
 * vaultWipeWiring +1, tasksSurface +2, packSection +3).
 * Nacimiento predicho del cargo: 67 rojos / 7 verdes.
 *
 * La forma de cada caso es la de la casa: conducta por los
 * canales reales donde la partida la tiene (P-A1 la foto,
 * P-T2 la lista, P-L1 el canal de quitar, P-B el desenlace
 * de la cirugía), y contrato de fuente donde la partida
 * vive en el renderizador (la forma sellada de las
 * baterías de cableado de los cargos 2 y 3: la letra se
 * cobra verbatim y la costura por su patrón).
 *
 * El arnés dobla Electron SIN `Notification` a propósito:
 * es el mundo en el que `Notification.isSupported()` no
 * puede cobrarse, y la forma de reserva de la PREP (§6.5)
 * manda cobrar el campo de la foto como booleano servido,
 * no su valor.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
  sabotageWipe: false,
  sabotagePackImport: false,
}));

vi.mock("electron", () => ({
  app: {
    getPath: (name: string) => {
      if (name === "documents") return path.join(harness.userData, "docs");
      if (name === "appData") return path.join(harness.userData, "appdata");
      if (name === "temp") return path.join(harness.userData, "tmp");
      return harness.userData;
    },
    getAppPath: () => process.cwd(),
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
    relaunch: () => undefined,
    exit: () => undefined,
  },
  BrowserWindow: {
    fromWebContents: () => ({
      isDestroyed: () => false,
      webContents: { send: () => undefined },
    }),
    getAllWindows: () => [],
  },
  ipcMain: {
    handle: (channel: string, fn: unknown) => {
      harness.handlers.set(channel, fn as never);
    },
    on: (channel: string, fn: unknown) => {
      harness.listeners.set(channel, fn as never);
    },
  },
  clipboard: { writeText: () => undefined },
  shell: { openExternal: async () => undefined },
  // Sin Notification: ver la cabecera.
}));

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

// La costura de sabotaje del borrado, la misma forma que
// la batería dueña de la superficie (vaultWipeWiring):
// la primitiva corre entera y solo la hoja de `assets`
// finge fallar mientras la bandera esté puesta.
vi.mock("../../src/security/vaultWipe.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../src/security/vaultWipe.ts")>();
  return {
    ...real,
    wipeAllState: (base: string) =>
      real.wipeAllState(base, (abs: string) => {
        if (harness.sabotageWipe && abs === path.join(base, "assets")) {
          throw new Error("sabotaje de la batería: assets no se deja borrar");
        }
        rmSync(abs, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      }),
  };
});

// Cura 20 de la ronda 2 (H-22): el doble del importador
// de paquetes, para cobrar la respuesta del canal cuando
// la importación misma cae. Todo lo demás de la sección
// corre real.
vi.mock("../../src/services/packSection.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../src/services/packSection.js")>();
  return {
    ...real,
    importPackRow: async (...args: Parameters<typeof real.importPackRow>) => {
      if (harness.sabotagePackImport) {
        throw new Error("sabotaje de la batería: el importador cae");
      }
      return real.importPackRow(...args);
    },
  };
});

import { installServices } from "./services.ts";
import { PACK_CATALOG } from "../../src/models/packCatalog.js";
import { packsDataPath } from "../../src/models/dataDir.js";
import { readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const PASSWORD = "sonda-cargo4-cableado";
const HEAVY = { timeout: 180_000 };

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

type Boot = {
  ok: boolean;
  noticesOsChannel?: unknown;
  surgeryOutcome?: { gesture: string; reason: string; names?: string[] } | null;
};

const root = process.cwd();
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const appTsx = () => readAppSource();
const cardTsx = () => read("app/src/App/ScheduledTasksCard.tsx");
const servicesTs = () => readServicesSource();

function locale(lang: string): Record<string, unknown> {
  return JSON.parse(read(`src/i18n/locales/${lang}.json`)) as Record<string, unknown>;
}
function leaf(obj: Record<string, unknown>, dotted: string): unknown {
  let cur: unknown = obj;
  for (const part of dotted.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-cargo4-"));
  process.env.HOME = harness.userData;
  await installServices();
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

// ---------------------------------------------------------------------------
// P-G2 · Agenda: la ficha conserva los teléfonos y correos secundarios (3)
// ---------------------------------------------------------------------------

describe("P-G2 · la ficha de contacto conserva sus secundarios", () => {
  it("el borrador declara los secundarios y contactToDraft los siembra desde el segundo", () => {
    const src = appTsx();
    expect(src).toMatch(/ContactDraft[\s\S]{0,500}morePhones: string\[\]/);
    expect(src).toMatch(/ContactDraft[\s\S]{0,500}moreEmails: string\[\]/);
    expect(src).toMatch(/function contactToDraft[\s\S]{0,800}morePhones: c\.phones\.slice\(1\)/);
    expect(src).toMatch(/function contactToDraft[\s\S]{0,800}moreEmails: c\.emails\.slice\(1\)/);
  });

  it("saveContact envía los arrays enteros, no el de un elemento", () => {
    const src = appTsx();
    expect(src).toMatch(/saveContact[\s\S]{0,1500}morePhones/);
    expect(src).toMatch(/saveContact[\s\S]{0,1500}moreEmails/);
    expect(src).not.toContain("phones: contactDraft.phone.trim()");
    expect(src).not.toContain("emails: contactDraft.email.trim()");
  });

  it("guarda: las dos entradas de la ficha pasan por contactToDraft", () => {
    const src = appTsx();
    const calls = src.match(/contactToDraft\(/g) ?? [];
    // La definición y las dos entradas (el efecto de
    // contactId y el botón de editar): la cura vive en la
    // función y ambas la heredan.
    expect(calls.length).toBeGreaterThanOrEqual(3);
  });
});

// ---------------------------------------------------------------------------
// P-V1 · Voz: sin sesión huérfana en el principal (2)
// ---------------------------------------------------------------------------

describe("P-V1 · el dictado no deja sesión huérfana", () => {
  it("startListening cierra la sesión del principal si la captura rechaza", () => {
    const src = read("app/src/App/voicePort.ts");
    // El cierre vive DENTRO de startListening, tras un
    // catch: el voiceDictationStop del stopListening
    // hermano no cobra este caso.
    expect(src).toMatch(/async startListening\(\) \{[\s\S]{0,650}catch[\s\S]{0,450}voiceDictationStop/);
  });

  it("guarda: la captura cobra su rechazo cerrando en silencio, sin tocar la sesión", () => {
    const src = read("src/voice/voiceInput.ts");
    expect(src).toContain("startListening().catch(() => finish(null))");
    expect(src).not.toContain("voiceDictationStop");
  });
});

// ---------------------------------------------------------------------------
// P-A1 · la foto sirve el canal del sistema (2 de los 9 de la partida)
// ---------------------------------------------------------------------------

describe("P-A1 · la foto del arranque sirve noticesOsChannel", () => {
  it("con la bóveda sin crear, el campo se sirve booleano", HEAVY, async () => {
    const boot = await call<Boot>("nido:bootstrap");
    expect(typeof boot.noticesOsChannel).toBe("boolean");
  });

  it("con la bóveda abierta, el campo se sirve booleano", HEAVY, async () => {
    const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
    const boot = await call<Boot>("nido:bootstrap");
    expect(typeof boot.noticesOsChannel).toBe("boolean");
  });
});

// ---------------------------------------------------------------------------
// P-A1 · la fila pinta desde la foto y la letra nueva (7 de los 9)
// ---------------------------------------------------------------------------

const A1_TEXT: Record<string, { on: string; off: string; body: string }> = {
  es: {
    on: "Activado: los avisos llegan por el sistema",
    off: "Sin canal del sistema: los avisos se quedan dentro de la app",
    body: "NIDO enseña sus avisos con el sistema cuando el canal del sistema está activo. Si está apagado, los avisos se quedan dentro de la app y los ves al abrirla.",
  },
  en: {
    on: "On: notices arrive through the system",
    off: "No system channel: notices stay inside the app",
    body: "NIDO shows its notices through the system when the system channel is active. If it is off, notices stay inside the app and you see them when you open it.",
  },
  pt: {
    on: "Ativado: os avisos chegam pelo sistema",
    off: "Sem canal do sistema: os avisos ficam dentro do app",
    body: "O NIDO mostra seus avisos pelo sistema quando o canal do sistema está ativo. Se estiver desligado, os avisos ficam dentro do app e você os vê ao abri-lo.",
  },
};
const A1_RETIRED = ["permissionAsk", "stateGranted", "stateDenied", "stateAsked", "stateDefault"];

describe("P-A1 · la fila de avisos pinta el canal real", () => {
  it("la fila pinta desde la foto y el botón de la Web API desaparece", () => {
    const src = appTsx();
    expect(src).toContain("noticesOsChannel");
    expect(src).toMatch(
      /noticesOsChannel \? lookup\(s, "noticesSettings", "stateChannelOn"\) : lookup\(s, "noticesSettings", "stateChannelOff"\)/,
    );
    expect(src).not.toContain("Notification.requestPermission");
    expect(src).not.toContain("noticePerm");
  });

  for (const lang of ["es", "en", "pt"] as const) {
    it(`letra ${lang}: las dos claves del canal y el cuerpo reescrito, verbatim`, () => {
      const loc = locale(lang);
      expect(leaf(loc, "noticesSettings.stateChannelOn")).toBe(A1_TEXT[lang].on);
      expect(leaf(loc, "noticesSettings.stateChannelOff")).toBe(A1_TEXT[lang].off);
      expect(leaf(loc, "noticesSettings.permissionBody")).toBe(A1_TEXT[lang].body);
    });

    it(`letra ${lang}: las cinco claves retiradas ya no existen`, () => {
      const loc = locale(lang);
      for (const key of A1_RETIRED) {
        expect(leaf(loc, `noticesSettings.${key}`), `${lang}.${key}`).toBeUndefined();
      }
    });
  }
});

// ---------------------------------------------------------------------------
// P-T2 · Tareas: la casilla de aviso por tarea (5)
// ---------------------------------------------------------------------------

describe("P-T2 · la casilla de aviso de la tarea", () => {
  it("TaskRow declara el campo que la fila enseña", () => {
    const src = cardTsx();
    expect(src).toMatch(/TaskRow[\s\S]{0,400}notifyOnComplete: boolean/);
  });

  it("el alta guarda la casilla, no un true fijo", () => {
    const src = cardTsx();
    expect(src).toMatch(/handleCreate[\s\S]{0,1500}notifyOnComplete: notify/);
  });

  it("la fila guarda su casilla por tasksSave con el valor nuevo", () => {
    const src = cardTsx();
    expect(src).toContain("onChange={(e) => void handleNotify(task, e.target.checked)}");
  });

  it("la nota de sin modelo se pinta bajo su triple condición", () => {
    const src = cardTsx();
    expect(src).toMatch(/modelReady === false[\s\S]{0,600}T\("noModel"\)|T\("noModel"\)[\s\S]{0,600}modelReady === false/);
  });

  it("guarda: la lista devuelve el campo con su valor por defecto verdadero", HEAVY, async () => {
    const saved = await call<{ ok: boolean; task?: { id: string } }>("nido:tasks-save", {
      name: "Sonda cableado T2",
      schedule: "0 7 * * *",
      instruction: "Resume las notas",
      enabled: true,
    });
    expect(saved.ok).toBe(true);
    const list = await call<{ ok: boolean; tasks?: Array<{ id: string; notifyOnComplete?: unknown }> }>(
      "nido:tasks-list",
    );
    const row = list.tasks?.find((t) => t.id === saved.task?.id);
    expect(row?.notifyOnComplete).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// P-T3 · Tareas: la nota de la corrida perdida (5)
// ---------------------------------------------------------------------------

describe("P-T3 · la nota de la corrida perdida sin modelo", () => {
  it("el canal de la lista sirve modelReady", () => {
    const src = servicesTs();
    expect(src).toMatch(/"nido:tasks-list"[\s\S]{0,2500}modelReady/);
  });

  it("la tarjeta guarda el dato de la lista en su estado", () => {
    const src = cardTsx();
    expect(src).toMatch(/const \[modelReady, setModelReady\]/);
  });

  it("la nota se pinta una sola vez", () => {
    const src = cardTsx();
    expect(src.match(/T\("noModel"\)/g) ?? []).toHaveLength(1);
  });

  it("la corrida perdida se cobra contra la hora guardada", () => {
    const src = cardTsx();
    expect(src).toMatch(/nextRunAt != null && t\.nextRunAt < Date\.now\(\)/);
  });

  it("solo las tareas activas cuentan para la nota", () => {
    const src = cardTsx();
    expect(src).toMatch(/t\.enabled && t\.nextRunAt != null/);
  });
});

// ---------------------------------------------------------------------------
// P-L1 · Paquetes: quitar una fila de catálogo por su canal (1 de los 4)
// ---------------------------------------------------------------------------

describe("P-L1 · quitar por el canal alcanza a las filas de catálogo", () => {
  it("pack-remove retira el fichero de una entrada de catálogo y responde ok", HEAVY, async () => {
    const entry = PACK_CATALOG[0];
    const file = packsDataPath(entry.filename);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, Buffer.alloc(64, 3));
    expect(existsSync(file)).toBe(true);
    const r = await call<{ ok: boolean; reason?: string }>("nido:pack-remove", {
      filename: entry.id,
    });
    expect(r.ok).toBe(true);
    expect(existsSync(file)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// P-G1 · Agenda: buscar en los contactos (5)
// ---------------------------------------------------------------------------

describe("P-G1 · buscar en los contactos", () => {
  it("la cabecera de Contactos trae el campo con su clave", () => {
    const src = appTsx();
    expect(src).toContain('AG("searchContacts")');
  });

  it("la consulta vive en el estado de la vista", () => {
    const src = appTsx();
    expect(src).toMatch(/const \[contactQuery, setContactQuery\]/);
  });

  it("la lista pintada sale del filtrado", () => {
    const src = appTsx();
    expect(src).toMatch(/shownContacts\.map\(/);
    expect(src).toMatch(/data !== null && contacts\.length === 0/);
  });

  it("el plegado ignora mayúsculas y acentos", () => {
    const src = appTsx();
    expect(src).toContain("foldContactText(contactQuery");
    expect(src).toMatch(/normalize\("NFD"\)[\s\S]{0,120}toLowerCase\(\)/);
  });

  it("el filtro mira también los teléfonos y los correos", () => {
    const src = appTsx();
    expect(src).toMatch(/shownContacts =[\s\S]{0,900}phones\.some/);
    expect(src).toContain("emails.some");
  });
});

// ---------------------------------------------------------------------------
// P-V3 · Voz: el interruptor cobra la escritura (1)
// ---------------------------------------------------------------------------

describe("P-V3 · el interruptor de voz cobra la escritura", () => {
  it("el toggle aplica el estado solo cuando la escritura responde ok", () => {
    const src = appTsx();
    expect(src).toMatch(/settingsSet\(\{ \[key\]: next \}\)\.then\(\(r\) => \{\s*if \(r\.ok\) \{\s*apply\(next\)/);
  });
});

// ---------------------------------------------------------------------------
// Menores huérfanos · los fallos que se perdían (11 contratos)
// ---------------------------------------------------------------------------

describe("menores huérfanos · ninguna caída muda", () => {
  it("§10.1 exportar el respaldo pinta su nota cuando el canal cae", () => {
    const src = appTsx();
    expect(src).toMatch(/const doExport[\s\S]{0,1500}catch \{[\s\S]{0,200}backupFailNote\("backup-failed"\)/);
  });

  it("§10.2 pedir la rotación con el canal caído pinta su clave", () => {
    const src = appTsx();
    expect(src).toContain('P("vaultRotateRequestFailed")');
  });

  it("§10.3 el gesto de la puerta suelta busy también al caer", () => {
    const src = appTsx();
    expect(src).toMatch(/const submit = async \(\) => \{[\s\S]{0,1400}finally/);
  });

  it("§10.4 instalar e importar paquetes cobran su caída con la nota tipada", () => {
    const src = appTsx();
    expect(src).toMatch(/const install = async[\s\S]{0,900}catch/);
    // §B-397: la ventana de importFromPath crece a 1400:
    // el cuerpo cobró el ayudante withIgnored de la tanda
    // de los gestos (el catch medido vive a 1279) y la
    // conducta guardada es la misma (catch con su nota).
    expect(src).toMatch(/const importFromPath = async[\s\S]{0,1400}catch/);
    expect(src).toContain("installFailText(r.reason)");
  });

  it("§10.5 borrar un documento pinta su clave al fallar", () => {
    const src = appTsx();
    expect(src).toMatch(/const doDelete[\s\S]{0,900}libDocsDeleteFailed/);
  });

  it("§10.6 importar la agenda con ok falso escribe su nota", () => {
    const src = appTsx();
    expect(src).toMatch(/confirmImport[\s\S]{0,1200}AG\("importFailed"\)/);
  });

  it("§10.7 exportar la agenda cobra cada caída con su nota", () => {
    const src = appTsx();
    expect(src).toMatch(/exportAgendaFile[\s\S]{0,1200}AG\("exportFailed"\)/);
  });

  it("§10.8 los dos botones de pausa releen la lista al cobrar", () => {
    const src = appTsx();
    expect(src.match(/modelDownloadPause\(m\.id\)\.then\(\(\) => pull\(true\)\)/g) ?? []).toHaveLength(2);
  });

  it("§10.9 el Acerca de pinta el resultado de comprobar, no solo la ausencia de fuente", () => {
    const src = appTsx();
    expect(src).toMatch(/checkUpdates[\s\S]{0,1200}updatesCheckFailed/);
    expect(src).toContain('P("updatesChecked"');
  });

  it("§10.10 el botón de bloquear solo se pinta con la bóveda abierta", () => {
    const src = appTsx();
    expect(src).toMatch(/vault\.unlocked \? \([\s\S]{0,150}vaultLock/);
  });

  it("§10.11 la disponibilidad de voz es la regla compuesta de la sección", () => {
    const src = appTsx();
    expect(src).toMatch(/useSpeechAvailable[\s\S]{0,600}voiceSurfaceState/);
  });
});

// ---------------------------------------------------------------------------
// Menores huérfanos · la letra de las claves nuevas (18)
// ---------------------------------------------------------------------------

const ORPHAN_TEXT: Record<string, Record<string, string>> = {
  // Re-fijado en la ronda 13 (H-4): la letra curada nombra
  // la rotación de la clave; la forma anterior («cambio de
  // contraseña») era el defecto. Nota de sucesión: este pin
  // cobra ahora la letra nueva, y el caso H-4 de la ronda
  // cobra que ninguna forma prohibida vuelva.
  "pcSurface.vaultRotateRequestFailed": {
    es: "No se pudo pedir la rotación de la clave. Inténtalo de nuevo.",
    en: "The key rotation could not be requested. Try again.",
    pt: "Não foi possível solicitar a troca da chave. Tente novamente.",
  },
  "pcSurface.libDocsDeleteFailed": {
    es: "No se pudo borrar el documento.",
    en: "The document could not be deleted.",
    pt: "Não foi possível excluir o documento.",
  },
  "agenda.importFailed": {
    es: "No se pudo importar. Revisa el archivo e inténtalo de nuevo.",
    en: "The import failed. Check the file and try again.",
    pt: "Não foi possível importar. Verifique o arquivo e tente novamente.",
  },
  "agenda.exportFailed": {
    es: "No se pudo exportar el archivo.",
    en: "The file could not be exported.",
    pt: "Não foi possível exportar o arquivo.",
  },
  "pcSurface.updatesChecked": {
    es: "Comprobado: ya tienes la última versión disponible ({{version}}).",
    en: "Checked: you already have the latest available version ({{version}}).",
    pt: "Verificado: você já tem a versão mais recente disponível ({{version}}).",
  },
  "pcSurface.updatesCheckFailed": {
    es: "No se pudo comprobar si hay actualizaciones.",
    en: "Could not check for updates.",
    pt: "Não foi possível verificar se há atualizações.",
  },
};

describe("menores huérfanos · la letra nueva, verbatim ×3", () => {
  for (const [key, byLang] of Object.entries(ORPHAN_TEXT)) {
    for (const lang of ["es", "en", "pt"] as const) {
      it(`${key} · ${lang}`, () => {
        expect(leaf(locale(lang), key)).toBe(byLang[lang]);
      });
    }
  }
});

// ---------------------------------------------------------------------------
// P-B1+P-B2 · el desenlace de la cirugía sobrevive al desmontaje (2 de los 5)
// Las escenas de restaurar viajan en su batería dueña
// (vaultRestoreWiring +2) y la guarda del borrado bueno
// en vaultWipeWiring (+1); aquí van el borrado incompleto
// servido tras reabrir y el descarte del arranque.
// ---------------------------------------------------------------------------

async function wipeIncompleteScene(): Promise<void> {
  const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
  mkdirSync(path.join(harness.userData, "assets"), { recursive: true });
  writeFileSync(path.join(harness.userData, "assets", "voz.onnx"), "voz-senuelo");
  harness.sabotageWipe = true;
  const r = await call<{ ok: boolean; reason?: string; names?: string[] }>("nido:vault-wipe", {
    password: PASSWORD,
    scopeAccepted: true,
  });
  harness.sabotageWipe = false;
  expect(r.ok).toBe(false);
  expect(r.reason).toBe("wipe-incomplete");
  expect(r.names).toEqual(["assets"]);
}

describe("P-B · el desenlace del borrado incompleto", () => {
  it("sin sesión no se sirve ni se consume; tras reabrir, la foto lo sirve entero", HEAVY, async () => {
    const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
    harness.userData = mkdtempSync(path.join(fixtureBase, "nido-cargo4-wipe-"));
    process.env.HOME = harness.userData;
    await installServices();
    await wipeIncompleteScene();
    const locked = await call<Boot>("nido:bootstrap");
    expect(locked.surgeryOutcome ?? null).toBeNull();
    const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
    const boot = await call<Boot>("nido:bootstrap");
    expect(boot.surgeryOutcome).toEqual({
      gesture: "wipe",
      reason: "wipe-incomplete",
      names: ["assets"],
    });
  });

  it("el arranque que completa un borrado marcado descarta el desenlace", HEAVY, async () => {
    const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
    // Escena 1 (el ancla roja): el desenlace existe y se
    // sirve tras reabrir, en su propio mundo.
    harness.userData = mkdtempSync(path.join(fixtureBase, "nido-cargo4-wipe-a-"));
    process.env.HOME = harness.userData;
    await installServices();
    await wipeIncompleteScene();
    const created1 = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
    expect(created1.ok).toBe(true);
    const boot1 = await call<Boot>("nido:bootstrap");
    expect(boot1.surgeryOutcome).toEqual({
      gesture: "wipe",
      reason: "wipe-incomplete",
      names: ["assets"],
    });
    // Escena 2: el desenlace queda asentado y el proceso
    // muere; el arranque completa el borrado marcado y el
    // desenlace no se sirve a la bóveda nueva.
    harness.userData = mkdtempSync(path.join(fixtureBase, "nido-cargo4-wipe-b-"));
    process.env.HOME = harness.userData;
    await installServices();
    await wipeIncompleteScene();
    await installServices();
    const created2 = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
    expect(created2.ok).toBe(true);
    const boot2 = await call<Boot>("nido:bootstrap");
    expect(boot2.surgeryOutcome ?? null).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Cura 20 de la ronda 2 · el canal de importación nombra su caída (H-22)
// ---------------------------------------------------------------------------

describe("Cura 20 de la ronda 2 · pack-import-path responde su caída (H-22)", () => {
  it("el importador cae: el canal responde import-failed con su error, en la forma de su familia", HEAVY, async () => {
    harness.sabotagePackImport = true;
    try {
      const r = await call<{ ok: boolean; reason?: string; error?: string; rows?: unknown }>(
        "nido:pack-import-path",
        { path: "/elegidos/cualquiera.sqlite" },
      );
      expect(r.ok).toBe(false);
      expect(r.reason).toBe("import-failed");
      expect(r.error).toContain("el importador cae");
      // La sección sigue en pie: la respuesta trae su foto.
      expect(r.rows).toBeDefined();
    } finally {
      harness.sabotagePackImport = false;
    }
  });
});

// ---------------------------------------------------------------------------
// Cura 6a de la ronda 4 · la forma muerta `fired-pending` está retirada
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Ronda 13 · la bóveda: contratos del gesto y de la letra (H-1, H-2, H-4, H-6)
// Gobierno: PREP-CURAS-CAZA-POST-E12-13.md §2, §3, §5 y §7. Los cargos de
// conducta viajan en su batería dueña (vaultRotateWiring); aquí va la forma
// que vive en el renderizador y en los locales: la razón nueva traducida a
// su clave, la salida por el desmontaje cobrada en la fuente del manejador,
// la letra de la rotación que nombra la rotación y el gesto del respaldo
// que cuenta puntos de código como el núcleo.
// ---------------------------------------------------------------------------

describe("Ronda 13 · la petición de rotación, su letra y el gesto del respaldo", () => {
  it("H-1 · el gesto traduce request-not-saved a la nota de la petición", () => {
    const src = appTsx();
    expect(src).toMatch(
      /r\.reason === "request-not-saved"[\s\S]{0,160}P\("vaultRotateRequestFailed"\)/,
    );
  });

  it("H-2 · el manejador de la petición sale por el desmontaje, antes del relanzamiento, sin session.lock suelto", () => {
    const src = servicesTs();
    const start = src.indexOf('handle("nido:vault-rotate-request"');
    expect(start).toBeGreaterThanOrEqual(0);
    const rest = src.slice(start);
    const end = rest.indexOf('handle("nido:', 10);
    const body = end > 0 ? rest.slice(0, end) : rest;
    expect(body).toContain("await dismantleVaultForSurgery()");
    expect(body.indexOf("dismantleVaultForSurgery")).toBeLessThan(
      body.indexOf("app.relaunch()"),
    );
    // Sin session.lock() como sentencia (la mención en el
    // comentario de la cura no es la sentencia).
    expect(body).not.toMatch(/^\s*session\.lock\(\);?\s*$/m);
  });

  it("H-4 · la letra del fallo de la petición nombra la rotación de la clave en los tres idiomas", () => {
    const naming: Record<string, string> = {
      es: "rotación de la clave",
      en: "key rotation",
      pt: "troca da chave",
    };
    const forbidden: Record<string, string> = {
      es: "cambio de contraseña",
      en: "password change",
      pt: "troca de senha",
    };
    for (const lang of ["es", "en", "pt"] as const) {
      const text = leaf(locale(lang), "pcSurface.vaultRotateRequestFailed");
      expect(typeof text).toBe("string");
      expect(text as string).toContain(naming[lang]);
      expect(text as string).not.toContain(forbidden[lang]);
    }
  });

  it("H-4 · guarda: la clave del fallo existe en los tres locales y su consumidor en el gesto sigue en su sitio", () => {
    for (const lang of ["es", "en", "pt"] as const) {
      const text = leaf(locale(lang), "pcSurface.vaultRotateRequestFailed");
      expect(typeof text).toBe("string");
      expect((text as string).length).toBeGreaterThan(0);
    }
    expect(appTsx()).toContain('P("vaultRotateRequestFailed")');
  });

  it("H-6 · el gesto de exportar cuenta la contraseña en puntos de código, como el núcleo", () => {
    const src = appTsx();
    // Hay dos doExport en la superficie (el de exportar
    // datos y el de la tarjeta de la bóveda): el cargo es
    // el de la contraseña del respaldo, el que pinta
    // vaultBackupPasswordShort.
    const starts = [...src.matchAll(/const doExport/g)].map((m) => m.index);
    const bodies = starts.map((i) => src.slice(i, i + 1400));
    const gesture = bodies.find((b) => b.includes("vaultBackupPasswordShort"));
    expect(gesture).toBeDefined();
    expect(gesture!).toMatch(/\[\.\.\.backupPassword\]\.length < 8/);
  });
});

// ---------------------------------------------------------------------------
// Cura 6a de la ronda 4 · la forma muerta `fired-pending` está retirada
// ---------------------------------------------------------------------------

describe("Cura 6a de la ronda 4 · la forma muerta fired-pending está retirada", () => {
  it("guarda-censo: el literal no aparece en ninguna fuente de producción de src/ ni de app/", () => {
    const roots = ["src", path.join("app", "electron"), path.join("app", "src")];
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "node_modules") continue;
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
          if (readFileSync(full, "utf8").includes("fired-pending")) offenders.push(full);
        }
      }
    };
    for (const r of roots) walk(path.join(root, r));
    expect(offenders).toEqual([]);
  });
});
