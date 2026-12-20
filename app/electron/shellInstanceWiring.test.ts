/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Ronda 17 ordinaria de la caza post-E12 (la carcasa y
 * el primer arranque): las curas H-1, H-3 y H-4.
 *
 * La forma es la de la casa para la carcasa
 * (`startupScreen.contract`: contratos sobre la fuente,
 * con su fragilidad declarada: cobran la cadena, no el
 * gesto en vivo; el arranque real de dos procesos lo
 * ejerce el banco en sus corridas, no la suite).
 *
 * Los casos:
 *  H-1 · la cerradura se pide en un paso temprano que
 *     las dos entradas comparten, antes de instalar
 *     servicio alguno: la segunda instancia que hoy
 *     ejecuta la instalación entera (la compleción del
 *     borrado interrumpido, los dos ejecutores, el
 *     autostart, la bandeja) antes de rendirse pasa a
 *     salir sin haber instalado nada, y el proceso que
 *     se queda corre todo eso una sola vez.
 *  H-3 · el manejador de la segunda instancia despierta
 *     por la vía de la casa, `showMainWindow` (restaurar,
 *     enseñar, enfocar): relanzar el app con la ventana
 *     oculta en la bandeja enfocaba una ventana
 *     invisible.
 *  H-4 · la guarda de descargas: la cabecera de la
 *     carcasa firma que toda navegación y todo
 *     `window.open` «se deniega y queda registrado», y
 *     `will-download` era el único evento de la misma
 *     clase sin su pieza.
 *
 * Nacimiento sin las curas: la cerradura vive al final
 * de `bootShell`, tras `installServices()` entero; el
 * manejador trae el par en línea (restaurar + enfocar)
 * sin enseñar; y `will-download` da cero apariciones
 * en todo el árbol.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";

const readSource = (rel: string) =>
  readFile(path.join(process.cwd(), rel), "utf8");

let shellSource = "";
let indexSource = "";

beforeAll(async () => {
  shellSource = await readSource(path.join("app", "electron", "shell.ts"));
  indexSource = await readSource(path.join("app", "electron", "index.ts"));
});

const window_ = (source: string, marker: string, length: number): string => {
  const i = source.indexOf(marker);
  expect(i, `ancla no encontrada: ${marker}`).toBeGreaterThanOrEqual(0);
  return source.slice(i, i + length);
};

const between = (source: string, from: string, to: string): string => {
  const a = source.indexOf(from);
  expect(a, `ancla no encontrada: ${from}`).toBeGreaterThanOrEqual(0);
  const b = source.indexOf(to, a);
  expect(b, `ancla no encontrada: ${to}`).toBeGreaterThan(a);
  return source.slice(a, b);
};

describe("ronda 17 · H-1 — la cerradura en un paso temprano", () => {
  it("R · la entrada invoca el paso antes de installServicesHead y termina si el paso devuelve falso", () => {
    const claimAt = indexSource.indexOf("claimSingleInstanceEarly(");
    const servicesAt = indexSource.indexOf("await installServicesHead()");
    expect(claimAt, "la entrada no invoca el paso temprano").toBeGreaterThanOrEqual(0);
    expect(claimAt).toBeLessThan(servicesAt);
    // Entre la invocación y la instalación, la IIFE
    // termina: ni servicios, ni diálogo, ni carcasa.
    expect(indexSource.slice(claimAt, servicesAt)).toContain("return");
  });

  it("R · el paso temprano: la guardia D-7 antes de la cerradura, el manejador al ganar y la bandera; bootShell consulta la bandera", () => {
    const claim = window_(shellSource, "export function claimSingleInstanceEarly", 1600);
    expect(claim.indexOf("remote-debugging-port")).toBeGreaterThanOrEqual(0);
    expect(claim.indexOf("remote-debugging-port")).toBeLessThan(
      claim.indexOf("requestSingleInstanceLock()"));
    expect(claim).toContain("GUARDIA D-7");
    expect(claim).toContain("app.exit(1)");
    expect(claim).toContain("app.quit()");
    expect(claim).toContain('app.on("second-instance"');
    expect(claim).toContain("singleInstanceClaimed = true");
    const boot = between(shellSource, "export function bootShell", "setAsDefaultProtocolClient");
    expect(boot.indexOf("!singleInstanceClaimed")).toBeGreaterThanOrEqual(0);
    expect(boot.indexOf("!singleInstanceClaimed")).toBeLessThan(
      boot.indexOf("requestSingleInstanceLock()"));
  });

  it("V · la vía de reserva de bootShell sigue entera: su guardia D-7, su petición y su registro del manejador", () => {
    const boot = between(shellSource, "export function bootShell", "setAsDefaultProtocolClient");
    expect(boot).toContain("remote-debugging-port");
    expect(boot).toContain("requestSingleInstanceLock()");
    expect(boot).toContain('app.on("second-instance"');
  });
});

describe("ronda 17 · H-3 — la segunda instancia despierta enseñando", () => {
  it("R · el manejador compartido despierta por showMainWindow, sin el par en línea, y entrega el enlace tras el despertar", () => {
    const wake = window_(shellSource, "function wakeForSecondInstance", 600);
    expect(wake).toContain("showMainWindow();");
    expect(wake).not.toContain("isMinimized");
    expect(wake).not.toContain(".focus()");
    expect(wake.indexOf("showMainWindow();")).toBeLessThan(
      wake.indexOf("onSecondInstanceArgv"));
    // El par en línea murió: el único isMinimized del
    // fichero es el de la propia showMainWindow.
    expect(shellSource.split("isMinimized()").length - 1).toBe(1);
  });

  it("V · la vía de la casa no se mueve: showMainWindow conserva su guarda y sus tres pasos en orden", () => {
    const show = window_(shellSource, "export function showMainWindow", 300);
    expect(show).toContain("if (!win)");
    const restore = show.indexOf("win.restore()");
    const enseñar = show.indexOf("win.show()");
    const focus = show.indexOf("win.focus()");
    expect(restore).toBeGreaterThanOrEqual(0);
    expect(restore).toBeLessThan(enseñar);
    expect(enseñar).toBeLessThan(focus);
  });
});

describe("ronda 17 · H-4 — la guarda de descargas", () => {
  it("R · la guarda existe, deniega y asienta en downloadAttempts, y el whenReady la instala junto a la de permisos", () => {
    expect(shellSource).toContain("export const downloadAttempts");
    const guard = window_(shellSource, "function installDownloadGuard", 800);
    expect(guard).toContain('"will-download"');
    expect(guard).toContain("event.preventDefault()");
    expect(guard).toContain("pushCapped(downloadAttempts, ");
    expect(guard).toContain("DOWNLOAD-DENIED");
    const ready = window_(shellSource, "app.whenReady().then", 400);
    expect(ready).toContain("installPermissionHandlers()");
    expect(ready).toContain("installDownloadGuard()");
  });

  it("V · los registros hermanos no se mueven: window.open y will-navigate conservan su denegación con su registro", () => {
    expect(shellSource).toContain("export const windowOpenAttempts");
    expect(shellSource).toContain("export const navigationAttempts");
    expect(shellSource).toContain("export const ipcRejectedAttempts");
    expect(shellSource).toContain("setWindowOpenHandler");
    expect(shellSource).toContain("pushCapped(windowOpenAttempts, ");
    expect(shellSource).toContain('"will-navigate"');
    expect(shellSource).toContain("pushCapped(navigationAttempts, ");
  });
});
