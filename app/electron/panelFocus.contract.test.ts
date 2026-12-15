/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * T-UI-B · Panel de fuentes y foco (UI-6, UI-8, UI-11-foco)
 * + S-3 + el `canWrite` cobrado por C-10.
 *
 * La forma es la de la casa para las superficies del
 * renderizador (`chatWiring.contract`, `noModelGate.
 * contract`: PC no tiene arnés de componentes, cero
 * .test.tsx y sin jsdom; los cargos de vista se cobran
 * como contratos sobre la fuente, con su fragilidad
 * declarada: cobran la cadena, no el gesto en vivo, que
 * firma RC-UI-B en la pasada final sobre el paquete
 * instalado). La excepción es el caso 1 en su primera
 * mitad: el ancho se cobra contra el canal de
 * preferencias REAL (los servicios reales instalados
 * sobre el doble de Electron de la casa, la forma de
 * `settingsSurfaceWiring`; las prefs son texto llano y
 * la batería no necesita escena ni GGUF), no contra un
 * doble.
 *
 * Sin duplicar cobros (C-5): `escritorio.paleta` cobra
 * el índice puro de la paleta y `escritorio.panel` las
 * cifras del panel del pie; ninguno cobra foco, ni el
 * panel de fuentes, ni el canal de preferencias.
 *
 * Los casos:
 *  1. UI-6 · El ancho del panel se recuerda por el
 *     canal de preferencias real: escrito 420, servido
 *     420 en la foto, con su grampa 320–480 en la
 *     escritura y en la carga; y la superficie lo
 *     gobierna con el mismo gesto que la barra (la
 *     variable fijada en vivo y el `prefsSet` al
 *     soltar), con 360 por defecto en la hoja.
 *  2. UI-6 · La cabecera y el par de foco: los dos
 *     botones de cierre a 32×32 con la clave nueva
 *     `pcSurface.sourcesClose` ×3 (el `aria-label`
 *     fijo en inglés muere), el título a 14/20 en una
 *     línea con elipsis en una cabecera de 48, el
 *     foco al botón de cerrar al abrir y la vuelta
 *     al control que lo abrió al cerrar.
 *  3. UI-8 · La paleta contiene y devuelve: el
 *     tabulador circula dentro de la hoja mientras
 *     vive y al desmontar el foco vuelve a quien la
 *     abrió.
 *  4. UI-11 · Al confirmarse el borrado de una
 *     conversación, el foco aterriza en la vecina
 *     (la siguiente, o la anterior si era la última),
 *     no en el cuerpo de la ventana.
 *  5. S-3 · Fuera del chat, `search-in-chat` y
 *     `go-end` no callan: dejan su acción pendiente,
 *     llevan al chat y se ejecutan al montar la vista
 *     por la misma costura `keysRef` (la forma fijada
 *     en el acto 0 de la tanda, dirimen B-1).
 *  6. C-10 · El `canWrite` de la paleta muere: su
 *     premisa era la puerta cerrada y PV-puerta la
 *     abrió (el chat y su composer existen siempre);
 *     el botón «ir a escribir» se pinta siempre, sin
 *     prop que lo esconda (dirimen B-2 del acto 0).
 *
 * Nacimiento sin la cura: el canal ignora el campo
 * entero (el caso 1 cobra la persistencia servida, no
 * el ok), la hoja fija el panel en 340 px y los
 * cierres hablan inglés fijo, la paleta no contiene
 * ni devuelve, el borrado deja el foco en el cuerpo,
 * las dos acciones callan fuera del chat tras su
 * guarda, y la prop `canWrite` sigue viva en la
 * llamada, el tipo y el uso.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { readFile } from "node:fs/promises";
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
import { readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const PASSWORD = "sonda-tuib-panel";

const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

type PrefsReply = {
  ok: boolean;
  prefs?: { sourcesPanelWidth?: number };
};
type BootReply = { prefs?: { sourcesPanelWidth?: number } };

function call<T>(channel: string, args?: unknown): Promise<T> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<T>;
}

async function readSource(rel: string): Promise<string> {
  return readFile(path.join(process.cwd(), rel), "utf8");
}

/** El cuerpo de una función o bloque, desde su nombre hasta el siguiente marcador. */
function sliceBetween(source: string, start: string, end: string): string {
  const a = source.indexOf(start);
  expect(a, `no se encontró el ancla: ${start}`).toBeGreaterThanOrEqual(0);
  const b = source.indexOf(end, a + start.length);
  expect(b, `no se encontró el fin tras: ${start}`).toBeGreaterThan(a);
  return source.slice(a, b);
}

/** La regla de una clase en la hoja: desde su selector hasta su cierre. */
function cssRule(css: string, selector: string): string {
  const a = css.indexOf(selector);
  expect(a, `no se encontró la regla: ${selector}`).toBeGreaterThanOrEqual(0);
  const b = css.indexOf("}", a);
  return css.slice(a, b);
}

let appSource = "";
let cssSource = "";
let servicesSource = "";

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-tuib-"));
  await installServices();
  const created = await call<{ ok: boolean }>("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
  appSource = await readAppSource();
  cssSource = await readSource(path.join("app", "src", "index.css"));
  servicesSource = await readServicesSource();
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("T-UI-B · panel de fuentes y foco (UI-6, UI-8, UI-11) + S-3 + canWrite", () => {
  it("caso 1 · el ancho del panel se recuerda por el canal de preferencias real, con su grampa, y la superficie lo gobierna con el gesto de la barra", async () => {
    // El canal real: sin valor, la foto sirve el
    // defecto sellado (360); escrito 420, la respuesta
    // y la foto sirven 420; la grampa 320–480 manda en
    // la escritura.
    const boot0 = await call<BootReply>("nido:bootstrap");
    expect(boot0.prefs?.sourcesPanelWidth).toBe(360);
    const written = await call<PrefsReply>("nido:prefs-set", {
      patch: { sourcesPanelWidth: 420 },
    });
    expect(written.ok).toBe(true);
    expect(written.prefs?.sourcesPanelWidth).toBe(420);
    const boot = await call<BootReply>("nido:bootstrap");
    expect(boot.prefs?.sourcesPanelWidth).toBe(420);
    const over = await call<PrefsReply>("nido:prefs-set", {
      patch: { sourcesPanelWidth: 999 },
    });
    expect(over.prefs?.sourcesPanelWidth).toBe(480);
    const under = await call<PrefsReply>("nido:prefs-set", {
      patch: { sourcesPanelWidth: 100 },
    });
    expect(under.prefs?.sourcesPanelWidth).toBe(320);

    // La forma en el principal: el campo vive en las
    // prefs con su grampa en la carga y en la
    // escritura (dos sitios con la misma grampa).
    const clamps = servicesSource.split("Math.min(480, Math.max(320").length - 1;
    expect(clamps).toBeGreaterThanOrEqual(2);
    expect(servicesSource).toContain("sourcesPanelWidth: 360");

    // La superficie: la foto declara el campo, la
    // raíz fija la variable desde la foto, el arrastre
    // del panel vive con la misma grampa y escribe
    // por el canal al soltar, y la hoja pinta el ancho
    // desde la variable con 360 por defecto.
    expect(appSource).toContain("sourcesPanelWidth: number");
    expect(appSource).toContain('setProperty("--sources-panel-width"');
    const drag = sliceBetween(appSource, "const onSourcesResizeDown", "const openSourceSplit");
    expect(drag).toContain("Math.min(480, Math.max(320");
    expect(drag).toContain("prefsSet({ sourcesPanelWidth:");
    const panelRule = cssRule(cssSource, ".sources-panel {");
    expect(panelRule).toContain("width: var(--sources-panel-width, 360px)");
    expect(cssSource).not.toContain("width: 340px");
  });

  it("caso 2 · la cabecera del panel: título a 14/20 con elipsis en cabecera de 48, los dos cierres a 32×32 con la clave nueva, y el par de foco entero", async () => {
    // La clave nueva, con su letra fijada ×3.
    const expected: Record<string, string> = {
      es: "Cerrar fuentes",
      en: "Close sources",
      pt: "Fechar fontes",
    };
    for (const lang of ["es", "en", "pt"]) {
      const locale = JSON.parse(
        await readSource(path.join("src", "i18n", "locales", `${lang}.json`)),
      );
      expect(locale?.pcSurface?.sourcesClose).toBe(expected[lang]);
    }
    // Los dos cierres hablan por la clave; el fijo en
    // inglés murió en la superficie entera.
    const labelled = appSource.split('aria-label={P("sourcesClose")}').length - 1;
    expect(labelled).toBe(2);
    expect(appSource).not.toContain('aria-label="close"');
    // Los dos cierres llevan la clase de su medida y
    // el gancho del foco; la cabecera lleva la suya.
    const closes = appSource.split('className="panel-close"').length - 1;
    expect(closes).toBe(2);
    expect(appSource).toContain("ref={panelCloseRef}");
    const heads = appSource.split('className="sources-panel-head"').length - 1;
    expect(heads).toBe(2);
    const headRule = cssRule(cssSource, ".sources-panel-head {");
    expect(headRule).toContain("height: 48px");
    // La regla propia del panel, no la combinada de
    // `.card h3, .sources-panel h3` que la precede.
    const titleRule = cssRule(cssSource, "\n.sources-panel h3 {");
    // 14/20 escalados con el tamaño de letra elegido
    // (auditoría de accesibilidad, diciembre de 2026).
    expect(titleRule).toContain("font-size: calc(14px * var(--font-scale, 1))");
    expect(titleRule).toContain("line-height: calc(20px * var(--font-scale, 1))");
    expect(titleRule).toContain("white-space: nowrap");
    expect(titleRule).toContain("text-overflow: ellipsis");
    const closeRule = cssRule(cssSource, ".sources-panel .panel-close {");
    expect(closeRule).toContain("width: 32px");
    expect(closeRule).toContain("height: 32px");

    // El par de foco: quien abre guarda el control que
    // lo abrió (las dos aperturas), al abrir el foco va
    // al botón de cerrar, y al cerrar vuelve al guardado.
    const srcOpen = sliceBetween(appSource, "const openSourceSplit", "const openConversationSplit");
    expect(srcOpen).toContain("splitOpenerRef.current = document.activeElement");
    const convOpen = sliceBetween(appSource, "const openConversationSplit", "const closeSplitSurface");
    expect(convOpen).toContain("splitOpenerRef.current = document.activeElement");
    expect(appSource).toContain("panelCloseRef.current?.focus()");
    const close = sliceBetween(appSource, "const closeSplitSurface", "const [noModelTurn");
    expect(close).toContain("splitOpenerRef.current?.focus()");
  });

  it("caso 3 · la paleta contiene el tabulador dentro de la hoja y devuelve el foco a quien la abrió", () => {
    // Palette es la última función del fichero: su
    // cuerpo va hasta el final.
    const palette = appSource.slice(appSource.indexOf("function Palette("));
    // Auditoría 2026-12-15 (PF8): la contención y la devolución
    // salieron al gancho común useDialogFocus, que también usan el
    // buscador global y la hoja de atajos.
    expect(palette).toContain("useDialogFocus<HTMLDivElement>()");
    expect(palette).toContain("ref={dialog.ref}");
    expect(palette).toContain("onKeyDown={dialog.onKeyDown}");
    const hook = sliceBetween(appSource, "export function useDialogFocus", "return { ref, onKeyDown }");
    // La devolución: quien tenía el foco se guarda en el primer
    // render, antes del autoFocus del diálogo, y al desmontar se
    // le devuelve.
    expect(hook).toContain("useState<HTMLElement | null>(() =>");
    expect(hook).toContain("document.activeElement");
    expect(hook).toContain("opener.focus()");
    // La contención: la hoja oye el tabulador y lo
    // circula entre sus elementos enfocables.
    expect(hook).toContain('e.key !== "Tab"');
    expect(hook).toContain("querySelectorAll");
    expect(hook).toContain("shiftKey");
    for (const fn of ["function GlobalSearch(", "function ShortcutSheet("]) {
      const body = sliceBetween(appSource, fn, "// ----");
      expect(body, fn).toContain("useDialogFocus<HTMLDivElement>()");
      expect(body, fn).toContain("onKeyDown={dialog.onKeyDown}");
    }
  });

  it("caso 4 · al confirmarse el borrado, el foco aterriza en la conversación vecina", () => {
    // La barra lateral (el cajón de conversaciones) es
    // el componente Sidebar del fichero.
    const drawer = sliceBetween(appSource, "function Sidebar(", "function WelcomeView(");
    // El ayudante del aterrizaje: tras el refresco,
    // enfoca el título de la vecina por su índice
    // (la siguiente, o la anterior si era la última,
    // por la grampa del propio ayudante).
    expect(drawer).toContain("focusRecentNeighbor");
    const helper = sliceBetween(drawer, "const focusRecentNeighbor", "const newChat");
    expect(helper).toContain(".recent-item");
    expect(helper).toContain("Math.min(idx, titles.length - 1)");
    expect(helper).toContain(".focus()");
    // El gesto: el índice de la borrada se cobra antes
    // de borrar y el aterrizaje cuelga del refresco.
    // Nota de sucesión (2026-11-27, UI B · UI-5): el
    // gesto confirmado ya no llama al borrado inmediato
    // sino al pendiente con deshacer; la sustancia del
    // caso (el índice cobrado antes y el foco en la
    // vecina tras el refresco) no cambia (Δ 0 casos).
    const confirm = sliceBetween(drawer, "const neighborIdx", "{D(\"deleteConfirm\")}");
    expect(confirm).toContain("findIndex");
    expect(confirm).toContain("conversationDeletePending(c.id)");
    expect(confirm).toContain("focusRecentNeighbor(neighborIdx)");
  });

  it("caso 5 · S-3: fuera del chat las dos acciones dejan su pendiente, llevan al chat y se ejecutan al montar por la costura keysRef", () => {
    const apply = sliceBetween(appSource, "const applyShortcutAction", "const runPaletteAction");
    const searchCase = sliceBetween(apply, 'case "search-in-chat":', 'case "go-end":');
    expect(searchCase).toContain('setPendingChatAction("search-in-chat")');
    expect(searchCase).toContain('setSection("chat")');
    const endCase = sliceBetween(apply, 'case "go-end":', 'case "stop":');
    expect(endCase).toContain('setPendingChatAction("go-end")');
    expect(endCase).toContain('setSection("chat")');
    // El consumo al montar: ChatView recibe el
    // pendiente y su efecto lo ejecuta por la misma
    // costura que el gesto dentro del chat, y lo
    // consume.
    expect(appSource).toContain("pendingChatAction={pendingChatAction}");
    const consume = sliceBetween(appSource, "// El pendiente de S-3", "// E11 (pasos 2 y 3)");
    expect(consume).toContain('pendingChatAction === "search-in-chat"');
    expect(consume).toContain("keysRef.current.openFind?.()");
    expect(consume).toContain("keysRef.current.goEnd?.()");
    expect(consume).toContain("clearPendingChatAction()");
  });

  it("caso 6 · el canWrite muere entero: el botón de ir a escribir se pinta siempre, sin prop que lo esconda", () => {
    expect(appSource).not.toContain("canWrite");
    expect(appSource).toContain('P("goToWrite")');
    const palette = appSource.slice(appSource.indexOf("function Palette("));
    expect(palette).toContain('P("goToWrite")');
  });
});
