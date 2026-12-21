/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * memoryExport: el camino entero sobre una base de memoria real, con
 * el arnés de la casa en PC (el de memoryStore.persistencia.test.ts:
 * directorio temporal, appStore.setAppStoreDir +
 * setAppStoreDekProvider con una DEK de prueba, importaciones
 * dinámicas tras vi.resetModules() por encarnación y cierre con
 * databaseManager.closeDatabase()).
 *
 * Los casos son los del móvil adaptados: la colecta filtra los hechos
 * de un par, el fichero solo se abre con su clave, la importación a
 * memoria fresca conserva las fechas de las notas (la cura I-1 de
 * CPC-3) y la segunda importación no añade nada, el duplicado de
 * recordatorio se dirime contra TODOS los pendientes, el tope
 * compartido de 500 del store (I-2) queda fijado, y el recordatorio
 * importado con hora queda entre los pendientes que el despachador
 * de avisos de PC consume (en PC no hay registro ante el SO por
 * recordatorio, así que no hace falta el `schedule` de Android).
 *
 * La prueba reina (prep-cpc3 §5.4) vive al final: el claro canónico
 * construido desde la especificación, cifrado con el age OFICIAL
 * 1.1.1 y la identidad de prueba de age.test.ts, incrustado en
 * base64. Oficial → PC con conteos exactos y la fecha de la nota
 * conservada, y PC → oficial con el bloque del binario oficial.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

type Store = typeof import("../agent/memory/memoryStore.js");
type Dbm = typeof import("./databaseManager.js");
type AppStore = typeof import("./appStore.js");
type Service = typeof import("./memoryExport.js");
type Age = typeof import("./age.js");
type Pure = typeof import("./memoryExport.pure.js");

let dir: string;
const KEY = randomBytes(32);
let store: Store;
let dbm: Dbm;
let appStore: AppStore;
let service: Service;
let age: Age;
let pure: Pure;

/** Una encarnación nueva de los módulos sobre el mismo directorio. */
async function encarnacion(): Promise<void> {
  vi.resetModules();
  appStore = await import("./appStore.js");
  dbm = await import("./databaseManager.js");
  appStore.setAppStoreDir(dir);
  appStore.setAppStoreDekProvider(() => Buffer.from(KEY));
  store = await import("../agent/memory/memoryStore.js");
  service = await import("./memoryExport.js");
  age = await import("./age.js");
  pure = await import("./memoryExport.pure.js");
}

/** El reinicio: la base se cierra y los módulos nacen de nuevo. */
async function reiniciar(): Promise<void> {
  await dbm.closeDatabase();
  await encarnacion();
}

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "nido-cpc3-"));
  await encarnacion();
});

afterEach(async () => {
  await dbm.closeDatabase();
  appStore.setAppStoreDekProvider(null);
  appStore.setAppStoreDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

async function seed(): Promise<void> {
  await store.saveFact({ content: "my sister is called Ana", category: "general", confidence: 1, source: "user" });
  await store.saveFact({ content: "likes green tea", category: "preference", confidence: 0.6, source: "inferred" });
  await store.saveFact({ content: "peer:abc: something a contact wrote", category: "general", confidence: 1, source: "peer" });
  await store.savePerson({ name: "Ana", relationship: "sister", notes: "lives in Tucson" });
  await store.saveNote({ title: "Shopping", body: "rice, beans" });
  await store.saveNote({ title: "Idea", body: "" });
  await store.saveReminder({ text: "call mom", dueAt: "2099-01-01T15:00:00.000Z", repeat: "week" });
  await store.saveReminder({ text: "buy stamps", dueAt: null });
  await store.setPreference("tone", "warm");
  await store.logDay("walked 5 km", "2026-12-04");
}

describe("memory export: from the database to an age file and back", () => {
  it("exports the owner's memory, never a peer's facts", async () => {
    await seed();
    const m = await service.collectMemory(new Date("2026-12-05T12:00:00Z"));
    expect(m.format).toBe("nido-memory");
    expect(m.version).toBe(1);
    expect(m.appVersion).toBe(service.APP_VERSION);
    expect(m.facts.map((f) => f.content).sort()).toEqual(["likes green tea", "my sister is called Ana"]);
    expect(m.facts.every((f) => f.source !== ("peer" as string))).toBe(true);
    expect(m.people).toEqual([expect.objectContaining({ name: "Ana", relationship: "sister", notes: "lives in Tucson" })]);
    expect(m.notes.map((n) => n.title).sort()).toEqual(["Idea", "Shopping"]);
    expect(m.reminders).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ text: "call mom", dueAt: "2099-01-01T15:00:00.000Z", repeat: "week" }),
        expect.objectContaining({ text: "buy stamps", dueAt: null, repeat: null }),
      ]),
    );
    expect(m.preferences).toEqual([expect.objectContaining({ key: "tone", value: "warm" })]);
    expect(m.dailyLog).toEqual([expect.objectContaining({ day: "2026-12-04", entry: "walked 5 km" })]);
    // What it writes is what the validator accepts.
    expect(pure.parseMemoryExport(pure.serializeMemoryExport(m))).toEqual(m);
  });

  it("the file opens only with its key, and contains readable JSON", async () => {
    await seed();
    const out = await service.exportMemoryEncrypted();
    expect(out.identity).toMatch(/^AGE-SECRET-KEY-1[0-9A-Z]+$/);
    expect(out.counts).toEqual({ facts: 2, people: 1, notes: 2, reminders: 2, preferences: 1, dailyLog: 1 });
    // The file is not JSON in the clear.
    expect(new TextDecoder().decode(out.file.subarray(0, 21))).toBe("age-encryption.org/v1");
    expect(new TextDecoder().decode(out.file)).not.toContain("Tucson");
    const json = JSON.parse(new TextDecoder().decode(age.ageDecrypt(out.file, out.identity)));
    expect(json.people[0].notes).toBe("lives in Tucson");
    expect(() => service.decryptMemoryFile(out.file, "AGE-SECRET-KEY-1QQQQ")).toThrow(service.MemoryImportError);
    // A different valid key says wrong-key, not damaged.
    const other = age.generateAgeKeyPair();
    expect(() => service.decryptMemoryFile(out.file, other.identity)).toThrow(
      expect.objectContaining({ code: "wrong-key" }),
    );
  });

  it("F6-4: si algo falla a mitad, la memoria queda como estaba", async () => {
    await seed();
    const m = await service.collectMemory(new Date("2026-12-05T12:00:00Z"));
    await dbm.closeDatabase();
    rmSync(dir, { recursive: true, force: true });
    dir = mkdtempSync(join(tmpdir(), "nido-cpc3-"));
    await encarnacion();
    await store.saveFact({ content: "ya estaba aqui", category: "general", confidence: 1, source: "user" });
    // El último bloque revienta: hechos, personas, notas y avisos ya fueron.
    const roto = { ...m, dailyLog: [{ day: "2026-12-04", get entry(): string { throw new Error("corte a mitad"); } }] };
    const programados: string[] = [];
    await expect(
      service.importMemory(roto as unknown as typeof m, async (id) => programados.push(id)),
    ).rejects.toThrow("corte a mitad");
    expect((await store.getFacts(100)).map((f) => f.content)).toEqual(["ya estaba aqui"]);
    expect(await store.getPeople()).toEqual([]);
    expect(await store.listNotes(100)).toEqual([]);
    expect(await store.listReminders(100)).toEqual([]);
    expect(programados).toEqual([]);
    // Y la misma importación, sana, entra entera después.
    expect((await service.importMemory(m)).people).toBe(1);
  });

  it("imports into a fresh memory, then a second import adds nothing", async () => {
    await seed();
    const notesBefore = await store.listNotes(100);
    const out = await service.exportMemoryEncrypted();

    // Fresh memory: a second incarnation over a second directory.
    await dbm.closeDatabase();
    dir = mkdtempSync(join(tmpdir(), "nido-cpc3-fresh-"));
    await encarnacion();
    expect(await store.getPeople()).toEqual([]);
    const memory = service.decryptMemoryFile(out.file, `# a key file\n${out.identity}\n`);
    const first = await service.importMemory(memory);
    expect(first).toEqual({ facts: 2, people: 1, notes: 2, reminders: 2, preferences: 1, dailyLog: 1, skipped: 0 });
    expect((await store.getFacts(100)).map((f) => f.content).sort()).toEqual([
      "likes green tea",
      "my sister is called Ana",
    ]);
    expect((await store.getPeople())[0]).toEqual(expect.objectContaining({ name: "Ana", notes: "lives in Tucson" }));
    // Notes keep their original dates (I-1).
    const shopping = (await store.listNotes(100)).find((n) => n.title === "Shopping")!;
    expect(shopping.created_at).toBe(notesBefore.find((n) => n.title === "Shopping")!.created_at);
    expect(shopping.updated_at).toBe(notesBefore.find((n) => n.title === "Shopping")!.updated_at);
    expect((await store.listReminders(100)).find((r) => r.text === "call mom")!.repeat).toBe("week");
    expect(await store.getRecentLog(100)).toEqual([
      expect.objectContaining({ day: "2026-12-04", entry: "walked 5 km" }),
    ]);
    // The imported reminder with a time is among the pending ones the
    // PC notice dispatcher reads (no per-reminder OS registration).
    const due = await store.getDueReminders("2100-01-01T00:00:00.000Z");
    expect(due.map((r) => r.text)).toContain("call mom");

    // A second import of the same file adds nothing, and says so.
    const second = await service.importMemory(memory);
    expect(second).toEqual({ facts: 0, people: 0, notes: 0, reminders: 0, preferences: 0, dailyLog: 0, skipped: 9 });
    expect(await store.listNotes(100)).toHaveLength(2);
    expect(await store.listReminders(100)).toHaveLength(2);
    expect(await store.getPeople()).toHaveLength(1);
    expect(await store.getFacts(100)).toHaveLength(2);
  });

  it("does not duplicate a reminder already pending beyond the first 50", async () => {
    for (let i = 0; i < 60; i++) await store.saveReminder({ text: `task ${i}`, dueAt: null });
    const out = await service.exportMemoryEncrypted();
    const memory = service.decryptMemoryFile(out.file, out.identity);
    const again = await service.importMemory(memory);
    expect(again.reminders).toBe(0);
    expect(again.skipped).toBe(60);
    expect(await store.listReminders(1000)).toHaveLength(60);
  });

  it("fixes the shared 500-char store cap (I-2): a 600-char fact imports at 500", async () => {
    const long = "x".repeat(600);
    const crafted: Awaited<ReturnType<Service["collectMemory"]>> = {
      format: "nido-memory",
      version: 1,
      exportedAt: "2026-12-05T12:00:00.000Z",
      appVersion: "crafted",
      facts: [
        {
          content: long,
          category: "general",
          confidence: 1,
          source: "user",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      people: [],
      notes: [],
      reminders: [],
      preferences: [],
      dailyLog: [],
    };
    const counts = await service.importMemory(crafted);
    expect(counts.facts).toBe(1);
    const facts = await store.getFacts(10);
    expect(facts).toHaveLength(1);
    expect(facts[0].content).toHaveLength(500);
  });
});

/* -------------------------------------------------- la prueba reina */

const FIXTURE_IDENTITY = "AGE-SECRET-KEY-1R6X8SJNG5WAV35J8TVEEVFPFC5LEH88Q9W7N9WJ99RJWZXGA2EPQXARS02";
// El claro canónico de prep-cpc3 §5.4, cifrado con el age OFICIAL
// 1.1.1 (`age -r age17tgufu26kmmh25rtqpark5atcy8cjhmq2f9l8ukc6kjuz0k3n4kqjj33ey`)
// el 2026-12-07. Fichero .age sha256
// 898413f61707c1435e13d87af0a06af8d1bbb204d3c4a5fded729fdb807bc0d9.
const CANONICAL_FILE_B64 =
  "YWdlLWVuY3J5cHRpb24ub3JnL3YxCi0+IFgyNTUxOSBRRENLblQ1NmRocUNTWHlrN21aUXlhM01adDJHNyt2Q1lGdnBZd1MxTUN3CkkzNnNqZHN3cTlnRUIyY2FFM0luYnpOdXdKTElMNzFWbTdBOVlGSEcyM1EKLS0tIFhJYnZ1RzBoT0paYjZJa3NpS1BUV0lYT01JdFdKbGlTa3o4WnpVblhZT1kKXLt8K+BeRBLpqj+YzuM5OW43djZJVHILTb+lAVeccEDjK6DUkqUwCErO4TMFCrzdjFCnBEfVtsH6T7bRTMweSsD2k2AsW2UfYOUXhzdlogr9f1/5cT64PMuhqMvYiuoqyK49pdNyuMPrn9VQtspcFMDj9e5dlo0PXHJ4EuildoOkoDxUrhBGjxJmDuYD9XbZr2G71pkSBTLVwQKC9irBMYmcx1swd0JTk2OMQzrC7rhm4FcCXapmM+JihfF/ueX5aNWOKxwA8h94S1edp/SSejWTkasF1AO60bHhzqvTpqO7Cqk28OTsOWHLjL9ZNdkUuP/VHjYNiiNKEtofzQ5lwYLZ6wTgxZ+zr27ZEBWUOa5rt6wO2cl4RUUz8FTNXL2P9oQQHnTeXkwScOyInV505jz/4id8GOeB2X0ZF0puF9V8qLp1OtK2PRQhEBh26omMdwodAfC4zuZJILmi8h8XJQEm9MbJH3pF33WdIdpZHYav3ww1y8K9p92uX2CrCNgToLKB/r8Ay9jx3G0w4NUWLaQ1zzz7Rl4GbS0kHCqhnKDs0PtspWMUEcVnPtObL8pZvBwpanCzUSFICjDnO7tzjreQAns5VAzibsI+bLm7htMQEl1St1v4CbpFpRnntxr6rgrqkxsgKOFbY2R2LpmMeBrRCejxtEMxyh2qqoVCAmI79dbAutLAzZ8rS1v7FBgHHTdPrEFEZBcFOqvEz7Am71tNboFcprq6HZq3+qL24cPo9ZZVCEtMCjbXeje22Or88AuQtMfSgEHJk43Ek/+ON9SmxIHshIQY5GDrtGyxo8KZvpdLN+9hWJZFFlbbvOhgrGMf0hwe7tCzBI++7ewYsS8FzWhSqP4vU+VXNuTxiW3n5W8/TzrJpuyKy61QW9rb5AuvAqEkYJ6SOTzYbU1rTwf6VZ8hcivEKTq2EBcQtbdN7jC0l1deKqxYQWZwdStvV7Z/Y3TRYa6uP6crgSxLpRd5D6RNAToc7ROVusnd9Vq9KtjfbP1S7qE5Zd0CZTpD2uG/tcFSgY3yOKNUW+8R22rmQHEXTMX5QTrJNFb5AtYA+55QQxRT9wFtFKbcCZxHyxP3OqaPLDS7eFraJTCwG5VEUZA3NL9LCbDxTwUEkEsL6/oQRCdusEFC/1ztVjTOqRhOzJZQyOnoJhWqjXuc4a35ij11zEaX38KYCDdl7WcTsi7jFpmUb3Il4r95FiH0oG8eXmN9Yhu9agtx6xmz6eLwj77IzNQ/AxTrh6Wnjml4Z/wW3zkSMFZgePqq6dqWl3NCxPtHAXNLtGqNNIPa9FqP+JZ8ZtrybRPk3/cPGJvN4CIF+hjZYYhjgWxVtvdY4dS2Go+3LsYkR6yvrm63/KUGeaBowQfzdkPkwriOe9YA3TfoLvkLHEJgbbsSSV59FApeXtm9/wNy+6D9aO7wD+/pveoTJenKVSjsc8KoHso/BsBGXFviXwN8wmTVCRLoeOo1VC8gO9fhvE7ZAai8Eq2mjbmBehiEdS/lwczmrgHBUFSMsv1Q7N+3DZQ3MNDZWlLAjXWgTnIJx/s9ysnpLTyS4TnCgG5IvER8vb+SJl28Ho2y3nAH0QyjeWUNFQxUJn+r+k8+jl/4LYMcdRSGhLMdzWHhYY6mTZefN24ucrsKGVkl/xiaU0kPDq8u10nGSMJyjNUtV6k8Z589+3Wnuhap8ex4II4f+stDyfY5nMJIsYXfkXtWdcBFAkiH";
const canonicalFile = () => new Uint8Array(Buffer.from(CANONICAL_FILE_B64, "base64"));

const CANONICAL = {
  format: "nido-memory",
  version: 1,
  exportedAt: "2026-12-05T19:00:00.000Z",
  appVersion: "prep-cpc3",
  facts: [
    { content: "my sister is called Ana", category: "general", confidence: 1, source: "user", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
    { content: "likes green tea", category: "preference", confidence: 0.6, source: "inferred", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" },
  ],
  people: [{ name: "Ana", relationship: "sister", notes: "lives in Tucson", updatedAt: "2026-01-01T00:00:00.000Z" }],
  notes: [{ title: "Shopping", body: "rice, beans", createdAt: "2026-01-02T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z" }],
  reminders: [
    { text: "call mom", dueAt: "2099-01-01T15:00:00.000Z", repeat: "week", createdAt: "2026-01-01T00:00:00.000Z" },
    { text: "buy stamps", dueAt: null, repeat: null, createdAt: "2026-01-01T00:00:00.000Z" },
  ],
  preferences: [{ key: "tone", value: "warm", updatedAt: "2026-01-01T00:00:00.000Z" }],
  dailyLog: [{ day: "2026-12-04", entry: "walked 5 km", createdAt: "2026-12-04T20:00:00.000Z" }],
} as const;

function hasAge(): boolean {
  try {
    execFileSync("age", ["--version"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}
const AGE_ON_PATH = hasAge();
if (process.env.NIDO_REQUIRE_AGE === "1" && !AGE_ON_PATH) {
  throw new Error("NIDO_REQUIRE_AGE=1 but the official `age` binary is not on PATH");
}


/**
 * La proyección de contenido de un export: lo que el formato SÍ
 * promete en la ida y vuelta. Las fechas de hechos, personas,
 * preferencias y recordatorios y la hora del diario NO se
 * restauran al importar en ninguna plataforma (prep-cpc3 §3,
 * I-4: es la definición de la fusión v1, no una pérdida); solo
 * las notas conservan sus fechas, y por eso las notas se
 * comparan enteras y el resto por su contenido.
 */
function contenido(m: import("./memoryExport.pure.js").MemoryExportV1) {
  return {
    facts: m.facts
      .map((f) => ({ content: f.content, category: f.category, confidence: f.confidence, source: f.source }))
      .sort((a, b) => a.content.localeCompare(b.content)),
    people: m.people.map((x) => ({ name: x.name, relationship: x.relationship, notes: x.notes })),
    notes: m.notes,
    reminders: m.reminders
      .map((r) => ({ text: r.text, dueAt: r.dueAt, repeat: r.repeat }))
      .sort((a, b) => a.text.localeCompare(b.text)),
    preferences: m.preferences.map((x) => ({ key: x.key, value: x.value })),
    dailyLog: m.dailyLog.map((e) => ({ day: e.day, entry: e.entry })),
  };
}

describe("la prueba reina (prep-cpc3 §5.4): specification → official age → PC", () => {
  it("decrypts the official-made canonical file to exactly the canonical object", () => {
    const m = service.decryptMemoryFile(canonicalFile(), FIXTURE_IDENTITY);
    expect(m).toEqual(CANONICAL);
  });

  it("imports it into a fresh memory with exact counts and the note's dates kept", async () => {
    const m = service.decryptMemoryFile(canonicalFile(), FIXTURE_IDENTITY);
    const counts = await service.importMemory(m);
    expect(counts).toEqual({ facts: 2, people: 1, notes: 1, reminders: 2, preferences: 1, dailyLog: 1, skipped: 0 });
    const note = (await store.listNotes(10)).find((n) => n.title === "Shopping")!;
    expect(note.created_at).toBe("2026-01-02T00:00:00.000Z");
    expect(note.updated_at).toBe("2026-01-02T00:00:00.000Z");
    expect((await store.listReminders(10)).find((r) => r.text === "call mom")!.repeat).toBe("week");
  });

  it("exports exactly that content back out, readable by the format validator", async () => {
    const m = service.decryptMemoryFile(canonicalFile(), FIXTURE_IDENTITY);
    await service.importMemory(m);
    const out = await service.exportMemoryEncrypted();
    const back = pure.parseMemoryExport(age.ageDecrypt(out.file, out.identity));
    // The content is the canonical one, notes with their dates
    // included; the header is this export's own (see contenido()
    // for what the format does not promise, I-4).
    expect(contenido(back)).toEqual(contenido(m));
    expect(back.appVersion).toBe(service.APP_VERSION);
  });
});

describe.skipIf(!AGE_ON_PATH)("la prueba reina: PC → the official binary", () => {
  it("the official `age -d` opens what PC exports, to the canonical content", async () => {
    const m = service.decryptMemoryFile(canonicalFile(), FIXTURE_IDENTITY);
    await service.importMemory(m);
    const out = await service.exportMemoryEncrypted();
    const d = mkdtempSync(join(tmpdir(), "nido-cpc3-age-"));
    try {
      writeFileSync(join(d, "key.txt"), out.identity + "\n");
      writeFileSync(join(d, "out.json.age"), out.file);
      const opened = execFileSync("age", ["-d", "-i", join(d, "key.txt"), join(d, "out.json.age")]);
      const parsed = pure.parseMemoryExport(new Uint8Array(opened));
      expect(contenido(parsed)).toEqual(contenido(m));
      // And the bytes on disk are the ones this test just opened.
      expect(readFileSync(join(d, "out.json.age")).length).toBe(out.file.length);
    } finally {
      rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});
