/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de la cura de A-U3 (auditoría de usuario, la
 * escena de s5l): dentro de una misma sesión, el índice de
 * Aprende pinta el progreso desde la foto del arranque y
 * las marcas hechas en la sesión desaparecen de la vista al
 * salir y volver («0 de 12» tras haberlas abierto todas),
 * aunque el dato vive sano en su almacén. La causa, cobrada
 * en el código (PREP-AU3): la foto se compone una vez por
 * arranque en el bootstrap, el canal de marca devuelve la
 * lista fresca entera y nadie la lee (no existe canal de
 * lectura), y los dos gestos que marcan (openLesson y el
 * aterrizaje por enlace nido://guia/) descartan ese retorno
 * con un void. El móvil no tiene el defecto: lee la verdad
 * al montar porque comparte proceso con su almacén; PC la
 * adopta por su costura, un canal espejo del de marca.
 *
 * La batería cobra las dos orillas:
 *
 * - Del principal (servicios reales con el doble de
 *   Electron de la casa): el canal de lectura devuelve la
 *   verdad viva del almacén, sin sesión contesta locked y
 *   sin lista, y la marca sigue devolviendo la lista fresca
 *   entera (la guarda: nace verde, sella la sede sana que
 *   la cura no toca).
 * - Del renderer (contratos estáticos sobre el cuerpo de
 *   LearnSection, cortado por sus marcas, como
 *   modelListSequence.test.ts: PC no tiene arnés de
 *   componentes; cobran la cadena, no el gesto en vivo, y
 *   el gesto lo re-conduce RC-AU3 sobre la punta curada):
 *   el efecto de montaje lee el canal y adopta por unión
 *   si contesta ok, con la siembra de la foto intacta, y
 *   los dos gestos adoptan el retorno de la marca, también
 *   por unión, conservando el añadido local delante.
 * - La escena de s5l en doble: una foto de arranque vieja
 *   y la lista viva por el canal dejan la lista pintada
 *   conteniendo la marca de la sesión: el remontaje no
 *   puede volver a la foto.
 *
 * Nacimiento esperado: 5 rojos / 1 verde (el caso 3).
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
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
    fromWebContents: () => ({ isDestroyed: () => false }),
    getAllWindows: () => [],
  },
  ipcMain: {
    handle: (channel: string, fn: unknown) => {
      harness.handlers.set(channel, fn as never);
    },
    on: () => undefined,
  },
  clipboard: { writeText: () => undefined },
  shell: { openExternal: async () => undefined },
}));

// La bendición de origen entra por su sede real (appUrl.ts, la
// misma que shell.ts re-exporta), como en modelLoadGuard.test.ts.
vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";
import { readAppSource } from "../src/App/appSource.testkit.js";

const event = { sender: {}, senderFrame: { url: "nido://app/index.html" } };

type Reply = {
  ok: boolean;
  reason?: string;
  guideVisited?: string[];
};

function call(channel: string, args?: unknown): Promise<Reply> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<Reply>;
}

const PASSWORD = "sonda-guia-visitada";
const KEY1 = "empezar.hablar-con-nido";
const KEY2 = "empezar.elegir-modelo";
const KEY3 = "cada-dia.hablar-y-escuchar";

// La adopción del refinamiento §4.5 de la prep, tal como la
// sección la ejecuta: unir, nunca sustituir (las marcas solo
// nacen y nunca mueren, así que la unión es segura).
const adoptUnion = (current: string[], fresh: string[]): string[] =>
  Array.from(new Set([...current, ...fresh]));

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-guide-visited-"));
  await installServices();
}, 60_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("A-U3 · el principal: el canal de lectura dice la verdad del almacén", () => {
  it("el canal de lectura devuelve la verdad viva: con sesión y dos marcas, devuelve las dos", async () => {
    const created = await call("nido:vault-create", { password: PASSWORD });
    expect(created.ok).toBe(true);
    // Las marcas se siembran por el canal de marca, cuyo
    // manejador persiste con markGuideVisited en la sede.
    const m1 = await call("nido:guide-mark", { key: KEY1 });
    expect(m1.ok).toBe(true);
    const m2 = await call("nido:guide-mark", { key: KEY2 });
    expect(m2.ok).toBe(true);
    // La lectura llega por OTRO canal: no es el eco de la
    // marca, es la verdad leída del almacén.
    const read = await call("nido:guide-visited");
    expect(read.ok).toBe(true);
    expect(read.guideVisited).toHaveLength(2);
    expect(read.guideVisited).toEqual(expect.arrayContaining([KEY1, KEY2]));
  }, 60_000);

  it("sin sesión, locked y sin lista: el espejo del desenlace de la marca", async () => {
    const locked = await call("nido:vault-lock");
    expect(locked.ok).toBe(true);
    const read = await call("nido:guide-visited");
    expect(read.ok).toBe(false);
    expect(read.reason).toBe("locked");
    expect(read.guideVisited).toBeUndefined();
  }, 60_000);

  it("la marca sigue devolviendo la lista fresca entera tras marcar una clave nueva (guarda)", async () => {
    const unlocked = await call("nido:vault-unlock", { password: PASSWORD });
    expect(unlocked.ok).toBe(true);
    const marked = await call("nido:guide-mark", { key: KEY3 });
    expect(marked.ok).toBe(true);
    // La lista vuelve leída del almacén, no del argumento:
    // trae las dos de antes y la nueva.
    expect(marked.guideVisited).toHaveLength(3);
    expect(marked.guideVisited).toEqual(expect.arrayContaining([KEY1, KEY2, KEY3]));
  }, 60_000);
});

describe("A-U3 · el renderer: la sección lee al montar y adopta el retorno", () => {
  const appSrc = readAppSource();
  const secStart = appSrc.indexOf("function LearnSection(");
  const secEnd = appSrc.indexOf("const MEMORY_TABS", secStart);
  const secSrc = appSrc.slice(secStart, secEnd > secStart ? secEnd : undefined);

  it("contrato de montaje: el efecto lee el canal y adopta por unión si contesta ok, con la siembra presente", () => {
    expect(secStart).toBeGreaterThan(-1);
    expect(secEnd).toBeGreaterThan(secStart);
    // La siembra desde la foto sigue presente como pintura
    // inmediata: quitarla pintaría la sección vacía en cada
    // remontaje hasta que el canal conteste.
    expect(secSrc).toContain("useState<string[]>(() => boot.guideVisited ?? [])");
    // El efecto de montaje lee la verdad por el canal nuevo.
    const mountAt = secSrc.indexOf("window.nido.guideVisited()");
    expect(mountAt).toBeGreaterThan(-1);
    // La adopción va condicionada a ok y es por unión: la
    // lista de la respuesta se liga a una constante (el
    // estrechamiento de tipos no cruza a la clausura del
    // actualizador) y esa constante es la que se une.
    const mountSrc = secSrc.slice(mountAt, mountAt + 400);
    expect(mountSrc).toContain("const fresh = r.guideVisited;");
    expect(mountSrc).toContain("r.ok");
    expect(mountSrc).toContain("Array.from(new Set([...v, ...fresh]))");
  });

  it("contrato de adopción en los dos sitios: ningún retorno de la marca se descarta y ambos gestos adoptan por unión", () => {
    // Ningún descarte queda en todo el renderer: la línea
    // del defecto, la marca lanzada al vacío con solo un
    // catch, ya no existe en su forma literal.
    expect(appSrc).not.toContain("void window.nido.guideMark(key).catch(() => undefined);");
    // Los dos gestos viven en la sección y son exactamente dos.
    const calls = secSrc.match(/window\.nido\.guideMark\(key\)/g) ?? [];
    expect(calls).toHaveLength(2);
    // Cada gesto conserva el añadido local delante de la
    // llamada y encadena la adopción por unión del retorno.
    const localAdd = "setVisited((v) => (v.includes(key) ? v : [...v, key]));";
    let at = -1;
    for (let n = 0; n < 2; n++) {
      const callAt = secSrc.indexOf("window.nido.guideMark(key)", at + 1);
      expect(callAt).toBeGreaterThan(-1);
      const before = secSrc.slice(Math.max(0, callAt - 200), callAt);
      expect(before).toContain(localAdd);
      const after = secSrc.slice(callAt, callAt + 400);
      expect(after).toContain(".then((r)");
      expect(after).toContain("const fresh = r.guideVisited;");
      expect(after).toContain("Array.from(new Set([...v, ...fresh]))");
      at = callAt;
    }
  });

  it("la escena de s5l en doble: la foto vieja del arranque y la lista viva del canal dejan la marca pintada", async () => {
    // El doble del puente: su foto de arranque es vieja (le
    // falta la marca hecha en la sesión) y su canal de
    // lectura trae la lista viva del principal real.
    const live = await call("nido:guide-visited");
    expect(live.ok).toBe(true);
    expect(live.guideVisited).toContain(KEY1);
    const bridgeDouble = {
      boot: { guideVisited: [KEY2] },
      guideVisited: () => call("nido:guide-visited"),
    };
    // La costura, en su forma: siembra desde la foto y
    // adopción por unión de la lectura si contesta ok.
    let painted: string[] = bridgeDouble.boot.guideVisited ?? [];
    const r = await bridgeDouble.guideVisited();
    if (r.ok && r.guideVisited) painted = adoptUnion(painted, r.guideVisited);
    // El remontaje no vuelve a la foto: la marca de la
    // primera lección, hecha en la sesión, sigue pintada, y
    // la de la foto no se pierde por el camino.
    expect(painted).toContain(KEY1);
    expect(painted).toContain(KEY2);
    expect(painted).toContain(KEY3);
    expect(painted).toHaveLength(3);
  }, 60_000);
});
