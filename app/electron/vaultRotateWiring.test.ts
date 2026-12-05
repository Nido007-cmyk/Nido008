/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Superficies de bóveda · la petición de rotación y sus
 * desenlaces (caza post-E12, ronda 13: H-1, H-2 y H-5).
 * Gobierno: PREP-CURAS-CAZA-POST-E12-13.md §2, §3 y §6.
 *
 * Los defectos medidos: la petición asentaba su intención
 * con el error de escritura tragado y relanzaba igual
 * (H-1: un recibo por una promesa que no quedó guardada);
 * su salida era `session.lock()` y `app.exit(0)` en el
 * mismo acto, sin el desmontaje que sus dos cirugías
 * hermanas sí esperan (H-2: la cola del drenaje competía
 * con la salida); y el asiento del desbloqueo servía el
 * mismo desenlace «failed» para la rotación intentada y
 * revertida y para la rama fail-closed en la que no se
 * tocó nada (H-5: la letra de la primera no es verdad en
 * la segunda).
 *
 * Los cargos, con el arnés de servicios reales de la
 * casa (doble de Electron con la costura de reinicio
 * registrada, manejadores reales cobrados por canal) y,
 * para el turno en vuelo, la fachada espiada en la forma
 * de turnFailureIntegrity (la espía retiene la generación
 * hasta que el caso la suelta; todo lo demás es real):
 *
 * 1. H-5 V2 · sin staging y sin petición, el desbloqueo
 *    sirve rotationOutcome null.
 * 2. H-1 V2 · contraseña mala → reauth-failed, sin
 *    reinicio y sin bandera en disco.
 * 3. H-1 R1 · con la escritura de las prefs forzada a
 *    fallar (la ruta de las prefs ocupada por un
 *    directorio, para que la escritura durable lance),
 *    la petición con re-autenticación buena devuelve
 *    request-not-saved y las costuras de reinicio
 *    registran cero llamadas. El caso restaura la ruta
 *    al final y deja la escena convergente en los dos
 *    mundos (ver el comentario del caso).
 * 4. H-1 V1 · el camino bueno: re-autenticación buena y
 *    prefs escribibles → el reinicio se pide una vez, la
 *    salida es 0 y las prefs releídas de disco traen
 *    pendingRotation: true. El desbloqueo de higiene
 *    ejecuta la rotación pedida.
 * 5. H-5 V1 · una rotación pedida que falla dentro de
 *    rotateVaultKeys (el pre-vuelo descubre una base
 *    nombrada que no abre con la DEK actual: la base de
 *    conocimiento re-cifrada a una clave ajena por la
 *    primitiva, en la escena) sigue sirviendo «failed»,
 *    con la clave de siempre mandando.
 * 6. H-2 R1 · con un turno en vuelo cuya generación la
 *    espía retiene, la petición no toca las costuras de
 *    reinicio mientras el turno sigue en vuelo; soltada
 *    la generación, el desmontaje termina y solo
 *    entonces se piden el relanzamiento y la salida, y
 *    al reabrir el par del turno está asentado una sola
 *    vez.
 * 7. H-5 R1 · sembrado un staging cuya custodia no
 *    envuelve ni la DEK vieja ni la nueva (dos claves
 *    ajenas selladas con la contraseña de la escena, en
 *    la forma de la capa de keyRotation), el desbloqueo
 *    sirve rotationOutcome «blocked», no «failed», y no
 *    se tocó nada.
 *
 * La escena (bóveda creada por su canal, una nota
 * canario, las prefs escritas y el GGUF del 0.6B enlazado
 * para el turno) vive en el beforeAll: los siete casos
 * son los de la fórmula firmada de la prep.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
  relaunched: 0,
  exited: -1,
}));

vi.mock("electron", () => ({
  app: {
    getPath: (_name: string) => harness.userData,
    getAppPath: () => harness.userData,
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
    relaunch: () => {
      harness.relaunched += 1;
    },
    exit: (code: number) => {
      harness.exited = code;
    },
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
import { sceneSkipped } from "../../src/test/sceneGate.js";
import * as memoryStore from "../../src/agent/memory/memoryStore.js";
import { PasswordCustodyProvider } from "../../src/security/keyVault.js";
import { VaultSession } from "../../src/security/vaultSession.js";
import { openSecureDatabase, rekeyDatabaseFile } from "../../src/security/secureDatabase.js";
import { sealRotationStaging, rotationStagingPath } from "../../src/security/stagingSeal.js";
import { closeDatabase } from "../../src/security/databaseManager.js";
import { llamaEngine } from "../../src/inference/LlamaEngine.js";

const PASSWORD = "sonda-boveda-rotar";
const CANARIO = "CANARIO-ROTACION";
const TURNO_TEXTO = "Cuéntame un dato breve sobre el mar.";
const HEAVY = { timeout: 180_000 };
const HEAVY_TURN = { timeout: 300_000 };

const event = {
  sender: {
    send: (channel: string, payload?: { id?: string }) => {
      // Sin renderizador no hay quien responda a una
      // petición de confirmación: el arnés la deniega al
      // momento por el canal de respuesta, como en
      // turnFailureIntegrity.
      if (channel === "nido:confirm-request" && typeof payload?.id === "string") {
        const id = payload.id;
        setTimeout(() => {
          const fn = harness.listeners.get("nido:confirm-response");
          fn?.(
            { sender: { getURL: () => "nido://app/index.html" } },
            { id, approved: false },
          );
        }, 10);
      }
    },
  },
  senderFrame: { url: "nido://app/index.html" },
};

type RotateReply = { ok: boolean; reason?: string };
type Boot = {
  vault: { exists: boolean; unlocked: boolean };
  rotationOutcome?: "done" | "recovered" | "failed" | "blocked" | null;
  conversations: { id: string; turns: { role: string; text: string }[] }[];
};

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function bootstrap(): Promise<Boot> {
  return call<Boot>("nido:bootstrap");
}

async function ensureUnlocked(): Promise<void> {
  const boot = await bootstrap();
  if (!boot.vault.unlocked) {
    const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: PASSWORD });
    expect(un.ok).toBe(true);
  }
}

const prefsPath = () => path.join(harness.userData, "nido-prefs.json");
const vaultDir = () => path.join(harness.userData, "vault");
function prefsOnDisk(): Record<string, unknown> {
  return JSON.parse(readFileSync(prefsPath(), "utf8")) as Record<string, unknown>;
}

/** La espía de la fachada: transparente salvo cuando el
 * caso levanta la retención; entonces la generación
 * queda en vuelo hasta que el caso la suelta. */
let holdGeneration = false;
let generationInFlight = false;
let releaseGeneration: (() => void) | null = null;

function installGenerateSpy(): void {
  const realGenerate = llamaEngine.generate.bind(llamaEngine);
  vi.spyOn(llamaEngine, "generate").mockImplementation((async (args: unknown) => {
    if (holdGeneration) {
      generationInFlight = true;
      try {
        await new Promise<void>((resolve) => {
          releaseGeneration = resolve;
        });
      } finally {
        generationInFlight = false;
      }
    }
    return realGenerate(args as never);
  }) as never);
}

const SCENE_OFF = sceneSkipped("vaultRotateWiring", [
  path.join(process.cwd(), "models", "qwen3-0.6b-q4km.gguf"),
]);

beforeAll(async () => {
  if (SCENE_OFF) return;
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-boveda-rotar-"));
  const modelsDir = path.join(harness.userData, "models");
  mkdirSync(modelsDir, { recursive: true });
  linkSync(
    path.join(process.cwd(), "models", "qwen3-0.6b-q4km.gguf"),
    path.join(modelsDir, "qwen3-0.6b-q4km.gguf"),
  );
  await installServices();
  installGenerateSpy();
  const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
  await memoryStore.saveNote({ title: CANARIO, body: "la nota que ninguna rotación toca" });
  await call<{ ok: boolean }>("nido:prefs-set", { patch: { lang: "es" } });
  expect(existsSync(prefsPath())).toBe(true);
}, 120_000);

afterAll(() => {
  if (SCENE_OFF) return;
  rmSync(harness.userData, { recursive: true, force: true });
});

describe.skipIf(SCENE_OFF)("Superficies de bóveda · la petición de rotación (ronda 13)", () => {
  it("H-5 · guarda: sin staging y sin petición, el desbloqueo sirve rotationOutcome null", HEAVY, async () => {
    await call<{ ok: boolean }>("nido:vault-lock");
    const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: PASSWORD });
    expect(un.ok).toBe(true);
    const boot = await bootstrap();
    expect(boot.vault.unlocked).toBe(true);
    expect(boot.rotationOutcome ?? null).toBeNull();
  });

  it("H-1 · guarda: contraseña mala responde reauth-failed, sin reinicio y sin bandera en disco", HEAVY, async () => {
    await ensureUnlocked();
    const relaunchedBefore = harness.relaunched;
    const exitedBefore = harness.exited;
    const r = await call<RotateReply>("nido:vault-rotate-request", {
      password: "esta-no-es-la-contrasena",
    });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("reauth-failed");
    expect(harness.relaunched).toBe(relaunchedBefore);
    expect(harness.exited).toBe(exitedBefore);
    expect(prefsOnDisk().pendingRotation).not.toBe(true);
  });

  it("H-1 · la escritura que falla: la petición no ha ocurrido (request-not-saved) y no hay reinicio", HEAVY, async () => {
    await ensureUnlocked();
    const relaunchedBefore = harness.relaunched;
    const exitedBefore = harness.exited;
    // El sabotaje: la ruta de las prefs ocupada por un
    // directorio; la escritura durable escribe su
    // temporal y el renombrado sobre un directorio
    // lanza. Es la forma del arnés para un disco que
    // niega la escritura, sin tocar la primitiva.
    rmSync(prefsPath(), { force: true });
    mkdirSync(prefsPath(), { recursive: true });
    expect(statSync(prefsPath()).isDirectory()).toBe(true);
    let r: RotateReply;
    try {
      r = await call<RotateReply>("nido:vault-rotate-request", { password: PASSWORD });
    } finally {
      // La restauración de la ruta, en los dos mundos:
      // se retira el directorio y una escritura de prefs
      // por su canal recrea el fichero desde la memoria.
      rmSync(prefsPath(), { recursive: true, force: true });
      await call<{ ok: boolean }>("nido:vault-unlock", { password: PASSWORD }).catch(
        () => undefined,
      );
      await call<{ ok: boolean }>("nido:prefs-set", { patch: { lang: "es" } }).catch(
        () => undefined,
      );
      // El ciclo de cierre: consume cualquier bandera
      // que el mundo sin curar hubiera dejado viva en
      // memoria (su desbloqueo ejecuta la rotación
      // pedida y la casa queda convergente); en el mundo
      // curado la bandera ya es falsa y el ciclo es un
      // desbloqueo más. Los mangos se cierran antes,
      // como en la frontera del relanzamiento real.
      await closeDatabase().catch(() => undefined);
      await call<{ ok: boolean }>("nido:vault-lock").catch(() => undefined);
      await call<{ ok: boolean }>("nido:vault-unlock", { password: PASSWORD }).catch(
        () => undefined,
      );
    }
    expect(r!.ok).toBe(false);
    expect(r!.reason).toBe("request-not-saved");
    expect(harness.relaunched).toBe(relaunchedBefore);
    expect(harness.exited).toBe(exitedBefore);
    // La escena convergente: fichero recreado, sin
    // bandera viva en disco y la sesión sirviendo.
    expect(existsSync(prefsPath())).toBe(true);
    expect(prefsOnDisk().pendingRotation).not.toBe(true);
    const boot = await bootstrap();
    expect(boot.vault.unlocked).toBe(true);
  });

  it("H-1 · guarda: el camino bueno pide el reinicio una vez, sale con 0 y la bandera queda en disco", HEAVY, async () => {
    await ensureUnlocked();
    const relaunchedBefore = harness.relaunched;
    const r = await call<RotateReply>("nido:vault-rotate-request", { password: PASSWORD });
    expect(r.ok).toBe(true);
    expect(harness.relaunched).toBe(relaunchedBefore + 1);
    expect(harness.exited).toBe(0);
    expect(prefsOnDisk().pendingRotation).toBe(true);
    // Higiene: el desbloqueo ejecuta la rotación pedida
    // y la casa sigue con la contraseña de siempre. El
    // cierre de los mangos es el equivalente del arnés a
    // la frontera del relanzamiento real (un proceso
    // nuevo no hereda mangos: el asiento de la rotación
    // corre antes de que se abra base alguna, y un mango
    // heredado re-cifraría bajo una clave ya rotada).
    await closeDatabase().catch(() => undefined);
    const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: PASSWORD });
    expect(un.ok).toBe(true);
    const boot = await bootstrap();
    expect(boot.rotationOutcome).toBe("done");
    const notes = await memoryStore.listNotes(50);
    expect(notes.map((n) => n.title)).toContain(CANARIO);
  });

  it("H-5 · guarda: la rotación que falla dentro de rotateVaultKeys sigue sirviendo failed y la clave de siempre manda", HEAVY, async () => {
    await ensureUnlocked();
    // La siembra: la base de conocimiento nace con la
    // DEK de la sesión y se re-cifra a una clave ajena
    // con la primitiva, para que el pre-vuelo de la
    // rotación la descubra (existe, está nombrada y no
    // abre con la DEK actual) y rotateVaultKeys lance
    // sin tocar nada.
    const knowledgePath = path.join(harness.userData, "knowledge", "nido_knowledge.db");
    mkdirSync(path.dirname(knowledgePath), { recursive: true });
    const testSession = await VaultSession.unlock(vaultDir(), [
      new PasswordCustodyProvider(PASSWORD),
    ]);
    const db = openSecureDatabase(knowledgePath, testSession.dek);
    db.close();
    rekeyDatabaseFile(knowledgePath, Buffer.from(testSession.dek), randomBytes(32));
    testSession.lock();
    expect(existsSync(knowledgePath)).toBe(true);
    try {
      const r = await call<RotateReply>("nido:vault-rotate-request", { password: PASSWORD });
      expect(r.ok).toBe(true);
      const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: PASSWORD });
      expect(un.ok).toBe(true);
      const boot = await bootstrap();
      expect(boot.rotationOutcome).toBe("failed");
      // La clave de siempre sigue mandando: los datos se
      // sirven con la contraseña de siempre.
      const notes = await memoryStore.listNotes(50);
      expect(notes.map((n) => n.title)).toContain(CANARIO);
    } finally {
      // La base sembrada es un artefacto del caso: se
      // retira para que ningún caso posterior la herede.
      rmSync(knowledgePath, { force: true });
      rmSync(`${knowledgePath}.format.json`, { force: true });
    }
  });

  it("H-2 · la salida espera al desmontaje: con un turno en vuelo la petición no toca el reinicio hasta que la generación se suelta", HEAVY_TURN, async () => {
    await ensureUnlocked();
    if (!llamaEngine.isLoaded) {
      // La carga puede negarse bajo presión de memoria
      // del anfitrión (la puerta de presupuesto lee la
      // RAM libre del momento; la clase conocida de las
      // escenas de modelo bajo carga): se reintenta con
      // espera hasta un horizonte de dos minutos; el
      // cargo del caso es el orden de la salida, no la
      // carga.
      let load = await call<{ ok: boolean }>("nido:model-load", { id: "qwen3-0.6b-q4km" });
      const plazoCarga = Date.now() + 120_000;
      while (!load.ok && Date.now() < plazoCarga) {
        await sleep(5_000);
        load = await call<{ ok: boolean }>("nido:model-load", { id: "qwen3-0.6b-q4km" });
      }
      expect(load.ok).toBe(true);
      const plazo = Date.now() + 120_000;
      while (!llamaEngine.isLoaded && Date.now() < plazo) await sleep(500);
    }
    expect(llamaEngine.isLoaded).toBe(true);

    holdGeneration = true;
    const turnPromise = call<{ ok: boolean; reason?: string }>("nido:turn-send", {
      conversationId: "r13-turno-en-vuelo",
      text: TURNO_TEXTO,
    });
    const plazoGen = Date.now() + 90_000;
    while (!generationInFlight && Date.now() < plazoGen) await sleep(100);
    expect(generationInFlight).toBe(true);

    const relaunchedBefore = harness.relaunched;
    const exitedBefore = harness.exited;
    const rotatePromise = call<RotateReply>("nido:vault-rotate-request", {
      password: PASSWORD,
    });
    // La ventana del orden: con el turno en vuelo, las
    // costuras de reinicio no se mueven. En el mundo sin
    // curar el manejador sale en el mismo acto y la
    // ventana lo caza.
    await sleep(2_500);
    expect(harness.relaunched).toBe(relaunchedBefore);
    expect(harness.exited).toBe(exitedBefore);

    holdGeneration = false;
    releaseGeneration?.();
    const r = await rotatePromise;
    expect(r.ok).toBe(true);
    expect(harness.relaunched).toBe(relaunchedBefore + 1);
    expect(harness.exited).toBe(0);
    await Promise.race([turnPromise.catch(() => undefined), sleep(30_000)]);

    // Al reabrir, el par del turno está asentado una
    // sola vez: la mitad del asistente no murió con la
    // salida. (El cierre de mangos, el equivalente del
    // arnés a la frontera del relanzamiento, como en el
    // caso del camino bueno.)
    await closeDatabase().catch(() => undefined);
    const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: PASSWORD });
    expect(un.ok).toBe(true);
    const boot = await bootstrap();
    const conv = boot.conversations.find((c) => c.id === "r13-turno-en-vuelo");
    expect(conv?.turns.length).toBe(2);
    expect(conv?.turns[0]).toMatchObject({ role: "user", text: TURNO_TEXTO });
    expect(conv?.turns[1]?.role).toBe("assistant");
  });

  it("H-5 · la rama fail-closed sirve blocked, no failed, y no se tocó nada", HEAVY, async () => {
    await ensureUnlocked();
    // La siembra, en la forma de la capa de
    // keyRotation: un staging sellado con la contraseña
    // de la escena cuyas dos DEK son ajenas (ni la vieja
    // ni la nueva son la de la bóveda), nombrando la
    // base de memoria real. Al desbloquear, la
    // recuperación no puede desenvolver su mundo con
    // ninguna de las dos: fail-closed, no se toca nada.
    await sealRotationStaging(
      vaultDir(),
      {
        createdAt: new Date().toISOString(),
        oldDekHex: randomBytes(32).toString("hex"),
        newDekHex: randomBytes(32).toString("hex"),
        dbPaths: [path.join(harness.userData, "store", "nido_memory.db")],
      },
      [new PasswordCustodyProvider(PASSWORD)],
    );
    expect(existsSync(rotationStagingPath(vaultDir()))).toBe(true);
    try {
      await call<{ ok: boolean }>("nido:vault-lock");
      const un = await call<{ ok: boolean }>("nido:vault-unlock", { password: PASSWORD });
      expect(un.ok).toBe(true);
      const boot = await bootstrap();
      expect(boot.rotationOutcome).toBe("blocked");
      // No se tocó nada: el canario se sirve igual.
      const notes = await memoryStore.listNotes(50);
      expect(notes.map((n) => n.title)).toContain(CANARIO);
    } finally {
      // El staging sembrado se retira: su vía de vuelta
      // no es de esta tanda (residuo nombrado de la
      // prep) y ningún caso posterior debe heredarlo.
      rmSync(rotationStagingPath(vaultDir()), { force: true });
    }
  });
});
