/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * H-3: el cableado de la superficie de emergencias con
 * la bóveda bloqueada. La batería instala los servicios
 * reales sobre el doble de Electron de la casa (la forma
 * del arnés de AJ-1, sin modelo: la foto bloqueada no lo
 * toca) y cobra la foto `emergencyLocked` del bootstrap,
 * el espejo público de la región en `nido-prefs.json` y
 * sus dos escritores.
 *
 * La costura nombrada: `deviceRegion` sale sustituida
 * por un doble gobernado (la región del dispositivo es
 * una entrada del sistema operativo, como la red
 * sustituida de la tanda D-8). La sustitución gobierna
 * la caída de la superficie; la caída interna de
 * `getEmergencyRegion` conserva la real (en esta casa,
 * «US»), y los casos que la ejercen van por la elección
 * sellada, que manda sobre las dos caídas.
 *
 * Los casos corren en orden sobre una sola escena y se
 * nombran por su número de la prep (§6): la foto de la
 * primera instalación y la del suelo honesto van antes
 * de crear la bóveda; la escritura del espejo por el
 * canal va con sesión; el espejo manda tras bloquear;
 * la re-sincronía al desbloquear se produce cambiando
 * la elección sellada sin pasar por el canal (la
 * escritura directa del almacén, el gemelo en miniatura
 * de una restauración por el canal D-1(a), que es la
 * causa nombrada de la prep); la tarjeta del pack se
 * siembra como en AJ-1; y el caso de `settings.json`
 * ilegible va el último de los bloqueados, restaurando
 * los bytes sellados al salir.
 *
 * Nacimiento sin la tanda: el campo `emergencyLocked`
 * no existe en la foto (los casos caen por undefined) y
 * el espejo no se escribe en ningún camino.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  deviceRegionValue: "US" as string | null,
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

vi.mock("../../src/models/settings.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../src/models/settings.js")>();
  return { ...real, deviceRegion: () => harness.deviceRegionValue };
});

import { installServices } from "./services.ts";
import { setEmergencyRegion } from "../../src/models/settings.js";
import { getPacksDataDir } from "../../src/models/dataDir.js";
import { closeAllPacks } from "../../src/rag/packs.js";
import {
  EMERGENCY_NUMBERS,
  emergencyTableTextForRegion,
  lockedEmergencyTable,
  unknownCountryText,
} from "../../src/agent/loop/safetyAnswers.js";

const PASSWORD = "sonda-h3-21";

const event = {
  sender: {
    send: (channel: string, payload: { id?: string }) => {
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

type LockedPhoto = {
  region: string | null;
  selfHarm: string;
  coSymptoms: string;
  coHazard: string;
  numberText: string | null;
  card: {
    code: string;
    name: string;
    numbers: Array<{ value: string; label: string }>;
    sources: Array<{ title: string; checked: string }>;
  } | null;
  crisis: { lines: Array<{ value: string }> } | null;
} | null;

type BootReply = {
  vault: { exists: boolean; unlocked: boolean };
  prefs: { lang: string };
  emergency?: unknown;
  emergencyLocked?: LockedPhoto;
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

function prefsOnDisk(): Record<string, unknown> {
  return JSON.parse(readFileSync(path.join(harness.userData, "nido-prefs.json"), "utf8")) as Record<
    string,
    unknown
  >;
}

// ---------------------------------------------------------------------------
// La siembra del pack, por la vía real de la casa (la de AJ-1).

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
  // Cerrar ANTES de reconstruir el fichero del pack: en Windows no se
  // borra un fichero abierto (auditoría n.º 3 de Claude a PC).
  await closeAllPacks();
  rmSync(path.join(corpusDir(), "nido-local.sqlite"), { force: true });
  rmSync(path.join(corpusDir(), "pack-install-records.json"), { force: true });
}

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-h3-"));
  await installServices();
}, 60_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("H-3 · la superficie bloqueada, cableada del bootstrap al espejo", () => {
  it("caso 1 · sin sesión ni espejo, la foto bloqueada sale de la región del dispositivo", async () => {
    const boot = await bootstrap();
    expect(boot.vault.exists).toBe(false);
    expect(boot.vault.unlocked).toBe(false);
    expect(boot.emergency).toBeNull();
    const locked = boot.emergencyLocked;
    expect(locked).not.toBeNull();
    expect(locked?.region).toBe("US");
    const table = lockedEmergencyTable("es", "US");
    expect(locked?.selfHarm).toBe(table.selfHarm);
    expect(locked?.coSymptoms).toBe(table.coSymptoms);
    expect(locked?.coHazard).toBe(table.coHazard);
  }, 60_000);

  it("caso 6 · sin packs, el número sale de la tabla de código", async () => {
    const boot = await bootstrap();
    expect(boot.emergencyLocked?.card).toBeNull();
    expect(boot.emergencyLocked?.crisis).toBeNull();
    expect(boot.emergencyLocked?.numberText).toBe(
      emergencyTableTextForRegion("es", "US")?.text,
    );
    expect(boot.emergencyLocked?.numberText).toContain("911");
  }, 60_000);

  it("caso 8 · sin región legible, la cara del número es el suelo honesto y la tabla va entera", async () => {
    harness.deviceRegionValue = null;
    try {
      const boot = await bootstrap();
      const locked = boot.emergencyLocked;
      expect(locked?.region).toBeNull();
      expect(locked?.card).toBeNull();
      const names = EMERGENCY_NUMBERS.map((x) => x.label.es);
      expect(locked?.numberText).toBe(unknownCountryText("es", false, names));
      const table = lockedEmergencyTable("es", null);
      expect(locked?.selfHarm).toBe(table.selfHarm);
      expect(locked?.coSymptoms).toBe(table.coSymptoms);
      expect(locked?.coHazard).toBe(table.coHazard);
    } finally {
      harness.deviceRegionValue = "US";
    }
  }, 60_000);

  it("caso 3 · settings-set con sesión escribe el espejo junto a la elección sellada", async () => {
    const created = await call<SetReply>("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
    const set = await call<SetReply>("nido:settings-set", { emergencyRegion: "MX" });
    expect(set.ok).toBe(true);
    expect(prefsOnDisk().emergencyRegion).toBe("MX");
    const boot = await bootstrap();
    expect((boot.emergency as { region?: string } | null)?.region).toBe("MX");
  }, 120_000);

  it("caso 2 · el espejo manda sobre el dispositivo con la bóveda cerrada", async () => {
    await call("nido:vault-lock");
    const boot = await bootstrap();
    expect(boot.vault.unlocked).toBe(false);
    expect(boot.emergencyLocked?.region).toBe("MX");
    expect(boot.emergencyLocked?.numberText).toBe(
      emergencyTableTextForRegion("es", "MX")?.text,
    );
  }, 60_000);

  it("caso 4 · el desbloqueo re-sincroniza un espejo atrasado", async () => {
    const unlocked = await call<SetReply>("nido:vault-unlock", { password: PASSWORD });
    expect(unlocked.ok).toBe(true);
    // La elección sellada cambia sin pasar por el canal:
    // el espejo queda atrasado en «MX» a propósito.
    await setEmergencyRegion("CL");
    expect(prefsOnDisk().emergencyRegion).toBe("MX");
    await call("nido:vault-lock");
    const again = await call<SetReply>("nido:vault-unlock", { password: PASSWORD });
    expect(again.ok).toBe(true);
    expect(prefsOnDisk().emergencyRegion).toBe("CL");
  }, 120_000);

  it("caso 9 · con sesión, emergencyLocked va null y la foto de siempre manda", async () => {
    const boot = await bootstrap();
    expect(boot.vault.unlocked).toBe(true);
    expect(boot.emergencyLocked).toBeNull();
    expect(boot.emergency).not.toBeNull();
    expect((boot.emergency as { region?: string }).region).toBe("CL");
  }, 60_000);

  it("caso 7 · con pack que cubre la región, la tarjeta es la del pack", async () => {
    seedPack();
    await call("nido:vault-lock");
    const boot = await bootstrap();
    const locked = boot.emergencyLocked;
    expect(locked?.region).toBe("CL");
    expect(locked?.card?.code).toBe("CL");
    expect(locked?.card?.numbers.map((n) => n.value)).toEqual(["131", "133", "132"]);
    expect(locked?.crisis?.lines.map((l) => l.value)).toEqual(["*4141"]);
    expect(locked?.numberText).toBeNull();
  }, 60_000);

  it("caso 5 · la foto bloqueada sirve entera con settings.json ilegible y sin DEK", async () => {
    const settingsPath = path.join(harness.userData, "store", "settings.json");
    expect(existsSync(settingsPath)).toBe(true);
    const sealed = readFileSync(settingsPath);
    writeFileSync(settingsPath, "esto no es el fichero sellado");
    try {
      const boot = await bootstrap();
      const locked = boot.emergencyLocked;
      expect(locked?.region).toBe("CL");
      const table = lockedEmergencyTable("es", "CL");
      expect(locked?.selfHarm).toBe(table.selfHarm);
      expect(locked?.coSymptoms).toBe(table.coSymptoms);
      expect(locked?.coHazard).toBe(table.coHazard);
      expect(locked?.card?.code).toBe("CL");
    } finally {
      writeFileSync(settingsPath, sealed);
      await unseedPack();
    }
  }, 60_000);
});
