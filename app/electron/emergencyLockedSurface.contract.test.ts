/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * H-3 · el contrato de la superficie bloqueada: la
 * puerta ofrece la tabla fija de emergencias sin
 * desbloquear, y la vista es estática entera — se
 * pinta desde la foto del bootstrap y el `CPR_GUIDE`
 * del paquete, sin llamar a ningún canal.
 *
 * La forma de la casa para los cargos de vista:
 * contratos sobre la fuente real del renderizador y
 * del principal. Cobran la rama de la puerta, el botón
 * de apertura y la vuelta, el orden sellado de las
 * caras con la tarjeta del número la última, el censo
 * cero de llamadas `window.nido.*` dentro del
 * componente, el desenlace bloqueado de la señal de la
 * bandeja y que ningún canal nace: la foto viaja por
 * el bootstrap existente.
 *
 * Nacimiento: 5 rojos (ni el componente, ni el estado,
 * ni el botón existen).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const appSrc = readAppSource();
const servicesSrc = readServicesSource();

function cut(src: string, from: string, to: string): string {
  const a = src.indexOf(from);
  // Sin ancla, el corte es vacío y los casos caen en
  // rojo uno a uno (el nacimiento de esta batería es
  // justo ese estado: el componente aún no existe).
  if (a < 0) return "";
  const b = to === "" ? -1 : src.indexOf(to, a + from.length);
  return src.slice(a, b === -1 ? undefined : b);
}
const count = (haystack: string, needle: string): number =>
  haystack.split(needle).length - 1;

const gate = cut(appSrc, "function VaultGate(", "\n}\n");
const view = cut(appSrc, "function LockedEmergencyView(", "\n}\n");
const noticesEffect = cut(appSrc, "const off = window.nido?.onNoticesShow(", "}, []);");
const bootstrap = cut(servicesSrc, 'handle("nido:bootstrap"', "}));");

describe("H-3 · el contrato de la superficie de emergencias bloqueada", () => {
  it("1 · la puerta pinta el botón de apertura y la vista vuelve al formulario", () => {
    expect(gate).toContain('P("emergencyLockedOpen")');
    expect(gate).toContain("onOpenEmergency");
    // La rama de la puerta consume el estado: con la
    // superficie abierta pinta la vista, no el formulario.
    expect(appSrc).toContain("lockedEmergencyOpen");
    expect(appSrc).toContain("<LockedEmergencyView");
    expect(appSrc).toContain("setLockedEmergencyOpen(true)");
    // La vista vuelve con su única letra de vuelta.
    expect(view).toContain('P("emergencyLockedBack")');
    expect(view).toContain("onBack");
    // Y la foto caída a null enseña la frase honesta de
    // la ronda 11, no media tabla.
    expect(view).toContain('E("unavailableTitle")');
    expect(view).toContain('E("unavailableBody")');
  });

  it("2 · la vista pinta las caras en el orden sellado y la tarjeta del número la última", () => {
    const iBody = view.indexOf('P("emergencyLockedBody")');
    const iSelfHarm = view.indexOf("locked.selfHarm");
    const iSymptoms = view.indexOf("locked.coSymptoms");
    const iHazard = view.indexOf("locked.coHazard");
    const iCpr = view.indexOf("CPR_GUIDE");
    const iCard = view.indexOf("locked.card");
    const iDial = view.indexOf('P("emergencyDialFromPhone")');
    for (const i of [iBody, iSelfHarm, iSymptoms, iHazard, iCpr, iCard, iDial]) {
      expect(i).toBeGreaterThanOrEqual(0);
    }
    expect(iBody).toBeLessThan(iSelfHarm);
    expect(iSelfHarm).toBeLessThan(iSymptoms);
    expect(iSymptoms).toBeLessThan(iHazard);
    expect(iHazard).toBeLessThan(iCpr);
    expect(iCpr).toBeLessThan(iCard);
    expect(iCard).toBeLessThan(iDial);
    expect(view).toContain('P("emergencyTitle")');
  });

  it("3 · censo cero: la vista no llama a ningún canal y su único gesto es volver", () => {
    expect(view.length).toBeGreaterThan(0);
    expect(view).not.toContain("window.nido");
    expect(count(view, "onClick")).toBe(count(view, "onClick={onBack}"));
    expect(view).not.toContain("turnSend");
    expect(view).not.toContain("settingsSet");
    expect(view).not.toContain("<select");
    expect(view).not.toContain("<input");
  });

  it("4 · la señal de la bandeja levanta la superficie sin sesión y la sección con sesión", () => {
    expect(noticesEffect).toContain('p.target === "emergency"');
    expect(noticesEffect).toContain('setSection("emergency")');
    expect(noticesEffect).toContain("setLockedEmergencyOpen(true)");
    // Al desbloquear, la pieza de estado se baja: el
    // onDone de la puerta la limpia antes de refrescar.
    expect(appSrc).toContain("setLockedEmergencyOpen(false)");
  });

  it("5 · la biyección IPC no cambia: la foto bloqueada viaja solo por el bootstrap", () => {
    expect(bootstrap).toContain("emergencyLocked");
    // ARR-P2: la composición se lanza en paralelo con
    // los demás getters de la foto (sin await en el
    // literal, con su guarda de caída a null) y el campo
    // se sirve desde la variable desestructurada; la
    // guarda de sesión es la misma: solo sin sesión.
    expect(bootstrap).toContain("session ? null : lockedEmergencyPhoto(prefs.lang).catch(() => null)");
    // La composición se define una vez y se llama una
    // vez: ningún otro manejador la sirve. El nombre del
    // campo aparece dos veces en la forma nueva (la
    // desestructuración de la foto y el campo servido),
    // y la foto lo sirve una sola vez, en este manejador.
    expect(count(servicesSrc, "lockedEmergencyPhoto")).toBe(2);
    expect(count(servicesSrc, "emergencyLocked")).toBe(2);
  });
});
