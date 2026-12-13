/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Tanda del rojo de modelos, paso 2 · CM-2 en la
 * serialización: la fuente del rojo viaja al
 * renderizador por los dos canales que pintan modelos.
 * La vista solo recibía `fit`: `serializeCard` (la del
 * gestor) y `modelList()` (la del `nido:bootstrap`)
 * emiten el veredicto sin su fuente, y la disciplina de
 * esta pareja (§5 del bloque del loop, H-LOOP-7) manda
 * que lo que una emite lo emite la otra, con la misma
 * forma: si la fuente naciera solo en la lista del
 * gestor, la letra de una tarjeta cambiaría según qué
 * foto tenga la vista en la mano.
 *
 * Tres casos, todos de nacimiento en rojo:
 *
 * 1. Por `nido:models-list`, toda tarjeta trae el campo
 *    presente (nunca `undefined`); fit rojo ⇒ fuente en
 *    {«device», «moment»}; fit no rojo ⇒ null. La foto
 *    de la máquina de la ejecución decide qué rojos
 *    hay: lo cobrable por el canal es la presencia y la
 *    coherencia; la semántica nace en el paso 1, donde
 *    las fotos se inyectan.
 * 2. Por `nido:bootstrap`, en la escena del GGUF
 *    genuino del 0.6B sembrado (la de
 *    modelBootstrapBreakdown.test.ts): el modelo
 *    instalado trae la fuente presente y coherente con
 *    su fit, y un modelo no instalado la trae null,
 *    como su plan.
 * 3. La emisión en la fuente (contrato estático):
 *    `serializeCard` emite la fuente desde la tarjeta y
 *    `modelList()` la calcula con `redSourceForPlan`.
 *    Es la orilla que el arnés no puede forzar: la foto
 *    real de la máquina no se deja estrangular desde el
 *    doble.
 *
 * Sin canal nuevo y sin cambio de forma en ningún otro
 * campo: el censo de canales no cobra el payload.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
}));

vi.mock("electron", () => ({
  app: {
    getPath: (_name: string) => harness.userData,
    getAppPath: () => harness.userData,
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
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
}));

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";
import { DESKTOP_CATALOG } from "./core/catalog.ts";
import { MODEL_DESCRIPTIONS } from "../../src/content/support.ts";
import { licenseInfo, LLAMA_ATTRIBUTION } from "../../src/legal/licenses.ts";
import { sceneSkipped } from "../../src/test/sceneGate.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const PASSWORD = "sonda-rojo-serializacion";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type SerializedModel = {
  id: string;
  installed: boolean;
  fit: string;
  redSource?: "device" | "moment" | null;
};
type ListReply = { ok: boolean; models?: SerializedModel[] };
type BootReply = { ok: boolean; models?: SerializedModel[] };

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

function expectCoherent(m: SerializedModel): void {
  expect("redSource" in m, `${m.id}: el campo presente`).toBe(true);
  expect(m.redSource, `${m.id}: nunca undefined`).not.toBeUndefined();
  if (m.fit === "red") {
    expect(["device", "moment"], `${m.id}: rojo con su fuente`).toContain(m.redSource);
  } else {
    expect(m.redSource, `${m.id}: sin rojo no hay fuente`).toBeNull();
  }
}

const SCENE_OFF = sceneSkipped("modelRedSourceWiring", [
  path.join(process.cwd(), "models", "qwen3-0.6b-q4km.gguf"),
]);

beforeAll(async () => {
  if (SCENE_OFF) return;
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-rojo-wiring-"));
  // El GGUF genuino del 0.6B sembrado por enlace duro:
  // el modelo está INSTALADO en el arranque limpio.
  const modelsDir = path.join(harness.userData, "models");
  mkdirSync(modelsDir, { recursive: true });
  linkSync(
    path.join(process.cwd(), "models", "qwen3-0.6b-q4km.gguf"),
    path.join(modelsDir, "qwen3-0.6b-q4km.gguf"),
  );
  await installServices();
  const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  if (SCENE_OFF) return;
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe.skipIf(SCENE_OFF)("tanda del rojo · paso 2 · la fuente viaja al renderizador (CM-2)", () => {
  it("1 · la lista del gestor: toda tarjeta trae la fuente presente y coherente con su fit", async () => {
    const reply = await call<ListReply>("nido:models-list");
    expect(reply.ok).toBe(true);
    expect(reply.models!.length).toBeGreaterThan(0);
    for (const m of reply.models!) expectCoherent(m);
  }, 60_000);

  it("2 · la del bootstrap: el instalado trae la fuente coherente y el no instalado la trae null, como su plan", async () => {
    const boot = await call<BootReply>("nido:bootstrap");
    expect(boot.ok).toBe(true);
    const installed = boot.models?.find((m) => m.id === "qwen3-0.6b-q4km");
    expect(installed).toBeTruthy();
    expect(installed!.installed).toBe(true);
    expectCoherent(installed!);
    const absent = boot.models?.find((m) => m.id === "qwen3-32b-q4km");
    expect(absent).toBeTruthy();
    expect(absent!.installed).toBe(false);
    expect("redSource" in absent!).toBe(true);
    expect(absent!.redSource ?? null).toBeNull();
  }, 60_000);

  it("3 · la emisión en la fuente: serializeCard emite desde la tarjeta y modelList() calcula con redSourceForPlan (contrato estático)", () => {
    const src = readServicesSource();
    const cardStart = src.indexOf("function serializeCard(");
    expect(cardStart).toBeGreaterThan(-1);
    const cardEnd = src.indexOf("\nasync function modelManagerData", cardStart);
    expect(cardEnd).toBeGreaterThan(cardStart);
    expect(src.slice(cardStart, cardEnd)).toContain("redSource: card.redSource");

    const listStart = src.indexOf("function modelList(");
    expect(listStart).toBeGreaterThan(-1);
    const listEnd = src.indexOf("\nfunction recommendation(", listStart);
    expect(listEnd).toBeGreaterThan(listStart);
    const listSrc = src.slice(listStart, listEnd);
    expect(listSrc).toContain("redSourceForPlan(entry, snapshot, plan)");
    expect(listSrc).toContain("redSource:");
  });

  // F-22 · G-1: el asiento interno del catálogo no
  // viaja en el DTO. Dos mitades que fallan por
  // causas distintas: la clave presente (la junta
  // sirve el asiento) y el texto presente en algún
  // valor (la descripción compuesta recortando el
  // asiento, o el asiento disfrazado en otro campo).
  // Nacen en rojo: serializeCard sirve hoy
  // `note: card.entry.note` en las 20 tarjetas.
  it("4 · F-22 G-1: ninguna tarjeta del gestor trae clave note ni internalNote", async () => {
    const reply = await call<ListReply>("nido:models-list");
    expect(reply.ok).toBe(true);
    expect(reply.models!.length).toBe(DESKTOP_CATALOG.length);
    for (const m of reply.models!) {
      const card = m as unknown as Record<string, unknown>;
      expect("note" in card, `${m.id}: sin clave note`).toBe(false);
      expect("internalNote" in card, `${m.id}: sin clave internalNote`).toBe(false);
    }
  }, 60_000);

  it("5 · F-22 G-1: ningún valor de la tarjeta contiene el asiento de su entrada, entero ni en fragmentos", async () => {
    const reply = await call<ListReply>("nido:models-list");
    expect(reply.ok).toBe(true);
    for (const m of reply.models!) {
      const entry = DESKTOP_CATALOG.find((e) => e.id === m.id);
      expect(entry, `${m.id}: su entrada existe`).toBeTruthy();
      const seat = (entry as unknown as { note?: string; internalNote?: string }).note
        ?? (entry as unknown as { internalNote?: string }).internalNote;
      expect(typeof seat, `${m.id}: el asiento vive en el catálogo`).toBe("string");
      // Dirimen de la propia guarda (cierre de F-22):
      // las dos notas limpias (n.º 4 y 5 del censo) se
      // adoptan como descripción en el §5 del papel de
      // cura, y el borrador es de la n.º 4 es idéntico
      // al asiento al carácter. El texto del asiento
      // puede aparecer SOLO como el valor de la
      // descripción gobernada, verificado literal
      // contra el registro; en cualquier otro valor de
      // la tarjeta es un viaje y el caso cae. El
      // barrido corre sobre la tarjeta sin el campo
      // description.
      const card = { ...(m as unknown as Record<string, unknown>) };
      const served = card.description;
      delete card.description;
      if (served != null) {
        const registry = MODEL_DESCRIPTIONS[m.id];
        expect(registry, `${m.id}: la descripción servida sale del registro gobernado`).toBeTruthy();
        expect(Object.values(registry!), `${m.id}: la descripción es la letra del registro`).toContain(served);
      }
      const json = JSON.stringify(card);
      expect(json.includes(seat!), `${m.id}: el asiento entero no viaja`).toBe(false);
      const fragments = seat!
        .split(/(?<=[.!?])\s+/)
        .map((f) => f.trim())
        .filter((f) => f.length >= 24);
      for (const f of fragments) {
        expect(json.includes(f), `${m.id}: ningún fragmento del asiento viaja`).toBe(false);
      }
    }
  }, 60_000);
});

// F-26 · Pieza 2 de la batería (D1–D6): la licencia resuelta viaja
// en el DTO de la tarjeta por los dos canales que pintan modelos,
// con la misma disciplina de pareja que la fuente del rojo: nombre
// completo y URL oficial del registro (src/legal/licenses.ts) en
// las 20 tarjetas; la clave de la nota solo en las 4 con carga
// (LFM, Llama y los dos Gemma); y la atribución «Built with Llama»
// como dato propio, solo en la tarjeta del Llama. Nacen en rojo:
// hoy el DTO sirve solo la cadena desnuda de la etiqueta.
type LicenseCard = SerializedModel & {
  licenseName?: string;
  licenseUrl?: string;
  licenseNoteKey?: string | null;
  licenseAttribution?: string | null;
};
type LicenseListReply = { ok: boolean; models?: LicenseCard[] };

const OBLIGATION_IDS = [
  "lfm2.5-8b-a1b-q4km",
  "llama-3.1-8b-instruct-q4km",
  "gemma-3-12b-it-q4km",
  "gemma-3-27b-it-qat-q4_0",
];

async function licenseCards(): Promise<LicenseCard[]> {
  const reply = await call<LicenseListReply>("nido:models-list");
  expect(reply.ok).toBe(true);
  return reply.models!;
}

function expectLicense(card: LicenseCard, noteKey: string | null, attribution: string | null): void {
  const entry = DESKTOP_CATALOG.find((e) => e.id === card.id);
  expect(entry, `${card.id}: su entrada existe`).toBeTruthy();
  const info = licenseInfo(entry!.license);
  expect(info, `${card.id}: su etiqueta resuelve en el registro`).toBeTruthy();
  expect(card.licenseName, `${card.id}: el nombre completo viaja`).toBe(info!.name);
  expect(card.licenseUrl, `${card.id}: la URL oficial viaja`).toBe(info!.url);
  expect(card.licenseNoteKey ?? null, `${card.id}: la nota viaja solo con carga`).toBe(noteKey);
  expect(card.licenseAttribution ?? null, `${card.id}: la atribución viaja solo en el Llama`).toBe(attribution);
}

describe.skipIf(SCENE_OFF)("F-26 · pieza 2 · la licencia resuelta viaja en el DTO (D1–D6)", () => {
  it("D1 · el Llama: nombre, URL, nota y la atribución como dato propio", async () => {
    const card = (await licenseCards()).find((m) => m.id === "llama-3.1-8b-instruct-q4km");
    expect(card).toBeTruthy();
    expectLicense(card!, "licenses.notes.llama", LLAMA_ATTRIBUTION);
  }, 60_000);

  it("D2 · el Gemma 12B: nombre, URL y su nota, sin atribución", async () => {
    const card = (await licenseCards()).find((m) => m.id === "gemma-3-12b-it-q4km");
    expect(card).toBeTruthy();
    expectLicense(card!, "licenses.notes.gemma", null);
  }, 60_000);

  it("D3 · el Gemma 27B: la misma entrada del registro, por su tarjeta", async () => {
    const card = (await licenseCards()).find((m) => m.id === "gemma-3-27b-it-qat-q4_0");
    expect(card).toBeTruthy();
    expectLicense(card!, "licenses.notes.gemma", null);
  }, 60_000);

  it("D4 · el LFM: nombre, URL y la nota del tope comercial", async () => {
    const card = (await licenseCards()).find((m) => m.id === "lfm2.5-8b-a1b-q4km");
    expect(card).toBeTruthy();
    expectLicense(card!, "licenses.notes.lfm", null);
  }, 60_000);

  it("D5 · el barrido: las 20 con nombre y URL; la nota solo en las 4 con carga", async () => {
    const cards = await licenseCards();
    expect(cards.length).toBe(DESKTOP_CATALOG.length);
    for (const card of cards) {
      const entry = DESKTOP_CATALOG.find((e) => e.id === card.id)!;
      const info = licenseInfo(entry.license)!;
      expectLicense(
        card,
        OBLIGATION_IDS.includes(card.id) ? (info.noteKey ?? null) : null,
        card.id === "llama-3.1-8b-instruct-q4km" ? LLAMA_ATTRIBUTION : null,
      );
    }
  }, 60_000);

  it("D6 · coherencia del segundo canal: el bootstrap sirve la misma licencia que el gestor, por id", async () => {
    const fromList = await licenseCards();
    const boot = await call<{ ok: boolean; models?: LicenseCard[] }>("nido:bootstrap");
    expect(boot.ok).toBe(true);
    expect(boot.models!.length).toBe(fromList.length);
    for (const card of fromList) {
      const twin = boot.models!.find((m) => m.id === card.id);
      expect(twin, `${card.id}: su gemela del bootstrap`).toBeTruthy();
      // La gemela no solo coincide con la del gestor: resuelve
      // en el registro por sí misma, para que el caso nazca en
      // rojo mientras ningún canal sirva la licencia.
      const entry = DESKTOP_CATALOG.find((e) => e.id === card.id)!;
      const info = licenseInfo(entry.license)!;
      expectLicense(
        twin!,
        OBLIGATION_IDS.includes(card.id) ? (info.noteKey ?? null) : null,
        card.id === "llama-3.1-8b-instruct-q4km" ? LLAMA_ATTRIBUTION : null,
      );
      expect(twin!.licenseName, `${card.id}: mismo nombre en los dos canales`).toBe(card.licenseName);
      expect(twin!.licenseUrl, `${card.id}: misma URL en los dos canales`).toBe(card.licenseUrl);
      expect(twin!.licenseNoteKey ?? null, `${card.id}: misma nota en los dos canales`).toBe(card.licenseNoteKey ?? null);
      expect(twin!.licenseAttribution ?? null, `${card.id}: misma atribución en los dos canales`).toBe(card.licenseAttribution ?? null);
    }
  }, 60_000);
});
