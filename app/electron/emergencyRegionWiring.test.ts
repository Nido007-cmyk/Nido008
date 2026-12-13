/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * AJ-1: la región de emergencias gana su superficie. La
 * batería instala los servicios reales sobre el doble de
 * Electron de la casa, siembra la bóveda y el 1.5B genuino
 * por enlace duro como los arneses hermanos
 * (`turnSendDoor`, `confirmCardWiring`) y siembra el pack
 * del catálogo por la vía real de la casa (la
 * materialización de `packsRestIntegrity`: un SQLite real
 * bajo la costura del directorio de datos, con su prueba
 * de instalación escrita desde el fichero real), con los
 * hechos reales de Chile y España del pack NIDO Local y
 * la línea de crisis real de Chile.
 *
 * Los casos corren en orden sobre una sola escena, porque
 * la elección persiste: el caso del bloqueo va primero
 * (nada se ha guardado aún), la foto y la escritura van
 * sobre el pack sembrado, y el caso de los dos forks
 * retira el pack para su primera mitad (la tabla fija
 * sirve el país elegido sin pack que lo cubra) y lo
 * vuelve a sembrar para la segunda (la lista de la
 * pregunta sin país crece con los países de los packs).
 *
 * Nacimiento sin la cura: el campo `emergency` no existe
 * en la foto (los casos de foto y de bloqueo caen por
 * undefined), el canal de ajustes ignora el campo entero
 * (el caso de escritura cobra la persistencia, no el ok)
 * y el turno cae a la tabla fija, que responde
 * preguntando en qué país estás (los casos del turno y
 * de los forks).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { createHash } from "node:crypto";
import { linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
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
import { llamaEngine } from "../../src/inference/LlamaEngine.js";
import { deviceRegion, setLanguageId } from "../../src/models/settings.js";
import { getPacksDataDir } from "../../src/models/dataDir.js";
import { closeAllPacks, loadAllPackFacts } from "../../src/rag/packs.js";
import { emergencyRegions } from "../../src/rag/packFacts.js";
import { sceneSkipped } from "../../src/test/sceneGate.js";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";

const PASSWORD = "sonda-aj1-20";
/** La consulta exacta del tema del número de la vista. */
const PREGUNTA_VISTA = "¿Cuál es el número de emergencias?";

const event = {
  sender: {
    send: (channel: string, payload: { id?: string }) => {
      // Sin renderizador no hay quien responda a una
      // petición de confirmación: el arnés la deniega al
      // momento, como en los arneses hermanos.
      if (channel === "nido:confirm-request" && typeof payload?.id === "string") {
        const id = payload.id;
        setTimeout(() => {
          const fn = harness.listeners.get("nido:confirm-response");
          fn?.({ sender: { getURL: () => "nido://app/index.html" } }, { id, approved: false });
        }, 10);
      }
    },
  },
  senderFrame: { url: "nido://app/index.html" },
};

type EmergencyPhoto = {
  region: string | null;
  countries: Array<{ code: string; name: string }>;
  card: {
    code: string;
    name: string;
    numbers: Array<{ value: string; label: string }>;
    sources: Array<{ title: string; checked: string }>;
  } | null;
  crisis: { lines: Array<{ value: string }> } | null;
} | null;

type BootReply = {
  vault: { unlocked: boolean };
  emergency?: EmergencyPhoto;
  conversations?: Array<{ id: string; turns: Array<{ role: string; text: string }> }>;
};

type SetReply = { ok: boolean; reason?: string };

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

async function bootstrap(): Promise<BootReply> {
  return call<BootReply>("nido:bootstrap");
}

async function respuestaDe(conversationId: string): Promise<string> {
  const boot = await bootstrap();
  const conv = (boot.conversations ?? []).find((c) => c.id === conversationId);
  const turns = conv?.turns ?? [];
  return [...turns].reverse().find((t) => t.role === "assistant")?.text ?? "";
}

// ---------------------------------------------------------------------------
// La siembra del pack, por la vía real de la casa.

const factsDoc = JSON.parse(
  readFileSync(new URL("../../knowledge-packs/nido-local/facts.json", import.meta.url), "utf8"),
);

function regionRow(code: string) {
  const r = factsDoc.regions[code];
  return {
    code,
    names: JSON.stringify(r.names),
    aliases: JSON.stringify(r.aliases),
    phrases: JSON.stringify(r.in ?? {}),
  };
}

function factRows(region: string) {
  return (factsDoc.facts as Array<Record<string, any>>)
    .filter((f) => f.region === region)
    .map((f) => ({
      region: f.region,
      key: f.key,
      value: f.value,
      label: JSON.stringify(f.label),
      note: JSON.stringify(f.note ?? {}),
      source_title: f.source.title,
      source_url: f.source.url,
      quote: f.source.quote,
      checked: f.source.checked,
    }));
}

/** La línea de crisis real de Chile (pack NIDO Crisis, muestra de la auditoría 2026-10-30). */
const CL_CRISIS_ROW = {
  region: "CL",
  key: "crisis.hotline",
  value: "*4141",
  label: JSON.stringify({
    es: "línea de prevención del suicidio",
    en: "suicide prevention line",
    pt: "linha de prevenção do suicídio",
  }),
  note: JSON.stringify({}),
  source_title: "Ministerio de Salud de Chile",
  source_url: "https://www.minsal.cl/",
  quote: "la Línea de Prevención del Suicidio *4141",
  checked: "2026-10-30",
};

const sha256Hex = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");

function corpusDir(): string {
  return path.join(getPacksDataDir(), "corpus");
}

function seedPack() {
  const dir = corpusDir();
  mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, "nido-local.sqlite");
  rmSync(filePath, { force: true });
  const sql = new DatabaseSync(filePath);
  sql.exec(
    "CREATE TABLE meta (key TEXT, value TEXT);" +
      "CREATE TABLE regions (code TEXT, names TEXT, aliases TEXT, phrases TEXT);" +
      "CREATE TABLE facts (id INTEGER PRIMARY KEY, region TEXT, key TEXT, value TEXT, label TEXT, note TEXT, source_title TEXT, source_url TEXT, quote TEXT, checked TEXT);" +
      "CREATE TABLE chunks (id INTEGER, title TEXT, body TEXT, source TEXT, vec BLOB);",
  );
  const insMeta = sql.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
  for (const [k, v] of Object.entries({
    format: "nido-knowledge-pack",
    formatVersion: "2",
    dims: "384",
    embeddingModelSha256: "x",
  })) {
    insMeta.run(k, v);
  }
  const insRegion = sql.prepare("INSERT INTO regions (code, names, aliases, phrases) VALUES (?, ?, ?, ?)");
  for (const code of ["CL", "ES"]) {
    const r = regionRow(code);
    insRegion.run(r.code, r.names, r.aliases, r.phrases);
  }
  const insFact = sql.prepare(
    "INSERT INTO facts (region, key, value, label, note, source_title, source_url, quote, checked) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  for (const f of [...factRows("CL"), ...factRows("ES"), CL_CRISIS_ROW]) {
    insFact.run(f.region, f.key, f.value, f.label, f.note, f.source_title, f.source_url, f.quote, f.checked);
  }
  sql.close();
  const bytes = readFileSync(filePath);
  const proof = {
    "nido-local": {
      sizeBytes: bytes.length,
      sha256: sha256Hex(bytes),
      mtimeMs: statSync(filePath).mtimeMs,
    },
  };
  writeFileSync(path.join(dir, "pack-install-records.json"), JSON.stringify(proof));
}

async function unseedPack() {
  rmSync(path.join(corpusDir(), "nido-local.sqlite"), { force: true });
  rmSync(path.join(corpusDir(), "pack-install-records.json"), { force: true });
  await closeAllPacks();
}

const SCENE_OFF = sceneSkipped("emergencyRegionWiring", [
  path.join(process.cwd(), "models", "qwen2.5-1.5b-instruct-q4km.gguf"),
]);

beforeAll(async () => {
  if (SCENE_OFF) return;
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-aj1-"));
  const modelsDir = path.join(harness.userData, "models");
  mkdirSync(modelsDir, { recursive: true });
  linkSync(
    path.join(process.cwd(), "models", "qwen2.5-1.5b-instruct-q4km.gguf"),
    path.join(modelsDir, "qwen2.5-1.5b-instruct-q4km.gguf"),
  );
  await installServices();
}, 60_000);

afterAll(() => {
  if (SCENE_OFF) return;
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe.skipIf(SCENE_OFF)("AJ-1: la región de emergencias, cableada de la foto al turno", () => {
  it("la escena: la bóveda nace, el idioma queda en español y el 1.5B queda residente", async () => {
    const created = await call<SetReply>("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
    await setLanguageId("es");
    await call("nido:model-load", { id: "qwen2.5-1.5b-instruct-q4km" });
    expect(llamaEngine.isLoaded).toBe(true);
  }, 240_000);

  it("caso 10: con la bóveda bloqueada, la superficie falla cerrada y nada persiste", async () => {
    // La escena se restaura (desbloqueo y recarga del
    // residente) ANTES de cobrar, para que un rojo de este
    // caso no deje la escena bloqueada para los demás.
    await call("nido:vault-lock");
    const locked = await bootstrap();
    const denied = await call<SetReply>("nido:settings-set", { emergencyRegion: "CL" });
    const unlocked = await call<SetReply>("nido:vault-unlock", { password: PASSWORD });
    const after = await bootstrap();
    // El bloqueo descarga el modelo residente (la forma de
    // la carcasa al cerrar la sesión): la escena lo vuelve
    // a cargar para los casos del turno.
    await call("nido:model-load", { id: "qwen2.5-1.5b-instruct-q4km" });
    const reloaded = llamaEngine.isLoaded;

    expect(locked.vault.unlocked).toBe(false);
    expect(locked.emergency).toBeNull();
    expect(denied).toEqual({ ok: false, reason: "locked" });
    expect(unlocked.ok).toBe(true);
    // La escritura bloqueada no persistió: la región servida
    // es la del dispositivo, no la «CL» intentada a oscuras.
    expect(after.emergency?.region).toBe(deviceRegion());
    expect(after.emergency?.region).not.toBe("CL");
    expect(reloaded).toBe(true);
  }, 240_000);

  it("caso 5: la foto sirve la elección y la tarjeta del pack sembrado", async () => {
    seedPack();
    const fresh = await bootstrap();
    // Sin región guardada, la servida es la del dispositivo.
    expect(fresh.emergency?.region).toBe(deviceRegion());
    const { regions, facts } = await loadAllPackFacts();
    expect(fresh.emergency?.countries).toEqual(emergencyRegions("es", regions, facts));
    expect(fresh.emergency?.countries.map((c) => c.code)).toEqual(["CL", "ES"]);

    const set = await call<SetReply>("nido:settings-set", { emergencyRegion: "CL" });
    expect(set.ok).toBe(true);
    const boot = await bootstrap();
    expect(boot.emergency?.region).toBe("CL");
    expect(boot.emergency?.card?.code).toBe("CL");
    // El orden de la tarjeta es el de emergencyCard: la
    // ambulancia primero, después policía y bomberos.
    expect(boot.emergency?.card?.numbers.map((n) => n.value)).toEqual(["131", "133", "132"]);
    expect(boot.emergency?.crisis?.lines.map((l) => l.value)).toEqual(["*4141"]);
  }, 60_000);

  it("caso 6: la escritura valida la forma del código y persiste de verdad", async () => {
    // La región vigente es «CL» (caso 5). Lo mal formado no
    // la mueve; el caso cobra la persistencia, no el ok.
    await call("nido:settings-set", { emergencyRegion: "cl" });
    expect((await bootstrap()).emergency?.region).toBe("CL");
    await call("nido:settings-set", { emergencyRegion: "Chile" });
    expect((await bootstrap()).emergency?.region).toBe("CL");
    await call("nido:settings-set", { emergencyRegion: 123 });
    expect((await bootstrap()).emergency?.region).toBe("CL");
    const set = await call<SetReply>("nido:settings-set", { emergencyRegion: "ES" });
    expect(set.ok).toBe(true);
    expect((await bootstrap()).emergency?.region).toBe("ES");
  }, 60_000);

  it("caso 7: el turno honra la elección con la pregunta de la propia vista", async () => {
    await call("nido:settings-set", { emergencyRegion: "CL" });
    const reply = await call<{ ok: boolean }>("nido:turn-send", {
      conversationId: "aj1-eleccion",
      text: PREGUNTA_VISTA,
    });
    expect(reply.ok).toBe(true);
    const text = await respuestaDe("aj1-eleccion");
    expect(text).toContain("Números de emergencia en Chile:");
    expect(text).toContain("• 131");
    expect(text).not.toContain("¿En qué país estás?");
  }, 120_000);

  it("caso 8: el país nombrado manda también en vivo (par vivo de RC-AJ1)", async () => {
    const reply = await call<{ ok: boolean }>("nido:turn-send", {
      conversationId: "aj1-nombrado",
      text: "¿a qué número llamo para una ambulancia en España?",
    });
    expect(reply.ok).toBe(true);
    const text = await respuestaDe("aj1-nombrado");
    expect(text).toContain("En España, para una ambulancia:");
    expect(text).toContain("• 112");
  }, 120_000);

  it("caso 9: sin pack la tabla sirve el país elegido, y con pack la lista de la pregunta crece", async () => {
    // Fork §2.4: sin ningún pack y con «ES» guardado, la
    // pregunta sin país sirve la entrada de España de la
    // tabla fija, no la pregunta de vuelta.
    await unseedPack();
    await call("nido:settings-set", { emergencyRegion: "ES" });
    const sinPack = await call<{ ok: boolean }>("nido:turn-send", {
      conversationId: "aj1-tabla",
      text: PREGUNTA_VISTA,
    });
    expect(sinPack.ok).toBe(true);
    const tabla = await respuestaDe("aj1-tabla");
    expect(tabla).toContain("En España, el número de emergencias es 112");
    expect(tabla).not.toContain("¿En qué país estás?");

    // Fork §2.3: con el pack sembrado y una elección sin
    // cobertura ni entrada en la tabla («AR»), la caída
    // lista los países de los packs, no solo los 8 de la
    // tabla.
    seedPack();
    await call("nido:settings-set", { emergencyRegion: "AR" });
    const conPack = await call<{ ok: boolean }>("nido:turn-send", {
      conversationId: "aj1-lista-packs",
      text: PREGUNTA_VISTA,
    });
    expect(conPack.ok).toBe(true);
    const lista = await respuestaDe("aj1-lista-packs");
    expect(lista).toContain("¿En qué país estás?");
    expect(lista).toContain("Países comprobados por ahora (2): Chile, España.");
    expect(lista).not.toContain("Puerto Rico");
  }, 120_000);
});

/**
 * Ronda 11 · cura H-5: la tarjeta del estado degradado.
 *
 * Con sesión abierta y la foto de la sección en null por
 * un almacén degradado, EmergencyView no enseñaba ninguna
 * tarjeta: ni la del número, ni la de sin pack, ni la de
 * sin país — la sección quedaba muda justo en el estado
 * en que más falta hace una frase honesta. La tarjeta
 * nueva cubre ese estado con su letra ×3: antes que un
 * número sin comprobar, ninguno; los temas siguen
 * funcionando; si es urgente, llamar desde el teléfono.
 *
 * Contratos sobre la fuente, fuera de la escena viva de
 * arriba (la forma de la casa para los cargos de vista):
 * cobran la rama, las claves y su consumo, no el gesto.
 *
 * Nacimiento: 2 rojos / 3 guardas verdes.
 */
describe("ronda 11 · H-5: la tarjeta del estado degradado (contratos)", () => {
  const appSrc = readAppSource();
  const vista = (() => {
    const start = appSrc.indexOf("function EmergencyView");
    const next = indexOfTopLevel(appSrc, "\nfunction ", start + 10);
    return appSrc.slice(start, next === -1 ? appSrc.length : next);
  })();
  const localeEmergency = (lang: string): Record<string, string> =>
    (
      JSON.parse(
        readFileSync(
          fileURLToPath(new URL(`../../src/i18n/locales/${lang}.json`, import.meta.url)),
          "utf8",
        ),
      ) as { emergency: Record<string, string> }
    ).emergency;

  it("la vista renderiza la tarjeta del estado degradado cuando em es null", () => {
    expect(vista).toContain("em === null");
    expect(vista).toContain('E("unavailableTitle")');
    expect(vista).toContain('E("unavailableBody")');
  });

  it("las dos claves existen en los tres locales con paridad y la vista las consume", () => {
    for (const lang of ["es", "en", "pt"]) {
      const em = localeEmergency(lang);
      expect(typeof em.unavailableTitle, `${lang}.unavailableTitle`).toBe("string");
      expect(em.unavailableTitle.length).toBeGreaterThan(0);
      expect(typeof em.unavailableBody, `${lang}.unavailableBody`).toBe("string");
      expect(em.unavailableBody.length).toBeGreaterThan(0);
    }
    expect(vista).toContain('E("unavailableTitle")');
    expect(vista).toContain('E("unavailableBody")');
  });

  it("guarda: con em y cero países sigue la tarjeta de sin pack", () => {
    expect(vista).toContain("em && em.countries.length === 0");
    expect(vista).toContain('E("noPackTitle")');
  });

  it("guarda: con em.card sigue la tarjeta del número", () => {
    expect(vista).toContain("em?.card");
    expect(vista).toContain("em.card.numbers");
  });

  it("guarda: el selector sigue exigiendo em con países", () => {
    expect(vista).toContain("em && em.countries.length > 0");
    expect(vista).toContain('id="emergency-country"');
  });
});
