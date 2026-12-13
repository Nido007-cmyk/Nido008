/**
 * #118-B · El cableado de la casa Evaluation (adopción
 * de la cola, prep de adopciones Evaluation §3 y §5):
 * el canal del banco en sus tres caras, la entrada desde
 * el gestor y la vuelta, los cuatro grupos con el censo
 * de perillas del acto 0, la exclusión mutua con el motor
 * en la forma de PC (bloquear con la razón visible, no
 * ocultar) y la regla de una sola casa por perilla.
 *
 * Nacimiento firmado: 5R/3V.
 *
 * Extensión de la ronda de curas de la auditoría de
 * #118-B: E-1 (el cruce de las tres puertas y la
 * superficie frenada, 2R), E-2 (la puerta de parada en
 * sus tres caras y en la superficie, 1R) y E-3 (el botón
 * de medir no re-pulsable, 1R).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const read = (rel: string) =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const app = readAppSource();
const services = readServicesSource();
const preload = read("./preload.ts");

/** El cuerpo de la vista Evaluation dentro de App.tsx. */
function evaluationSlice(): string {
  const start = app.indexOf("function EvaluationView");
  if (start < 0) return "";
  const rest = app.slice(start + 10);
  const next = indexOfTopLevel(rest, "\nfunction ");
  return next < 0 ? app.slice(start) : app.slice(start, start + 10 + next);
}

/** El cuerpo de la vista de Ajustes dentro de App.tsx. */
function settingsSlice(): string {
  const start = app.indexOf("function SettingsView");
  if (start < 0) return "";
  const rest = app.slice(start + 10);
  const next = indexOfTopLevel(rest, "\nfunction ");
  return next < 0 ? app.slice(start) : app.slice(start, start + 10 + next);
}

/** El cuerpo de una función de App.tsx, desde su firma hasta la siguiente función. */
function functionSlice(name: string): string {
  const start = app.indexOf(`function ${name}`);
  if (start < 0) return "";
  const rest = app.slice(start + 10);
  const next = indexOfTopLevel(rest, "\nfunction ");
  return next < 0 ? app.slice(start) : app.slice(start, start + 10 + next);
}

/** La cabeza de un manejador de services.ts, desde su handle( hasta el corte dado. */
function handlerHead(channel: string, chars = 1200): string {
  const start = services.indexOf(`handle("${channel}"`);
  if (start < 0) return "";
  return services.slice(start, start + chars);
}

describe("#118-B · la casa Evaluation, su cableado", () => {
  it("el canal nido:speed-bench está en las tres caras: preload, tipos del puente y manejador (R)", () => {
    expect(preload).toContain("nido:speed-bench");
    expect(preload).toContain("speedBench");
    expect(app).toContain("speedBench(");
    expect(services).toContain('handle("nido:speed-bench"');
  });

  it("la tarjeta de entrada vive en el gestor, abre la vista y la vista vuelve al gestor (R)", () => {
    expect(app).toContain('useState<"manager" | "evaluation">');
    expect(app).toContain('setModelsSubView("evaluation")');
    expect(app).toContain('P("evalEntryOpen")');
    const ev = evaluationSlice();
    expect(ev).not.toBe("");
    expect(ev).toContain('P("evalBack")');
    expect(ev).toContain("onBack");
  });

  it("los cuatro grupos pintan su censo: controles vivos por el canal de ajustes y puertas a las casas que se quedan (R)", () => {
    const ev = evaluationSlice();
    // Grupo Motor: las tres perillas sin casa nacen aquí, por el canal.
    expect(ev).toContain("settingsSet({ routingPreset");
    expect(ev).toContain("settingsSet({ modelRoleAssignments");
    expect(ev).toContain("settingsSet({ adaptiveRoutingEnabled");
    // El adaptativo trae su letra de efecto verdadero en su fila (F-20).
    expect(ev).toContain('P("evalAdaptiveEffect")');
    // Grupo Respuesta: la investigación profunda, control vivo por el canal.
    expect(ev).toContain("settingsSet({ deepResearchMode");
    // Y las que se quedan (tope y prompt, en Tono) son puerta, no control.
    expect(ev).toContain('openSettings("tone")');
    expect(ev).toContain('P("evalDoorToneNote")');
    // Grupo Memoria: puerta a la sección Memoria, donde vive su tarjeta.
    expect(ev).toContain('P("evalDoorMemoryNote")');
    expect(ev).toContain('setSection("memory")');
    // Grupo Diagnóstico: puertas a la telemetría del gestor y al registro.
    expect(ev).toContain('P("evalDoorTelemetryNote")');
    expect(ev).toContain('P("evalDoorActionLogNote")');
    // Los cuatro encabezados de grupo se pintan.
    for (const k of ["evalGroupMotor", "evalGroupAnswer", "evalGroupMemory", "evalGroupDiag"]) {
      expect(ev).toContain(`P("${k}")`);
    }
  });

  it("con un turno en vuelo, las perillas se bloquean con la razón visible y el banco no arranca (R)", () => {
    const ev = evaluationSlice();
    expect(ev).toContain("sending");
    expect(ev).toContain("disabled={locked}");
    expect(ev).toContain('P("evalLockedReason")');
  });

  it("las perillas escriben por el canal de siempre y la vista no guarda ajustes en su estado (R)", () => {
    const ev = evaluationSlice();
    expect(ev).toContain("window.nido.settingsSet");
    expect(ev).not.toMatch(/useState[^;]*boot\.(routingPreset|modelRoleAssignments|adaptiveRoutingEnabled|deepResearchMode)/);
  });

  it("ninguna perilla queda con dos casas (V, contra el censo del acto 0)", () => {
    const settings = settingsSlice();
    // Las del Motor no aparecen en Ajustes: su única casa es Evaluation.
    expect(settings).not.toContain("routingPreset");
    expect(settings).not.toContain("modelRoleAssignments");
    expect(settings).not.toContain("adaptiveRoutingEnabled");
    // El tope de salida se queda en Tono: Evaluation no lo escribe.
    const ev = evaluationSlice();
    expect(ev).not.toContain("settingsSet({ maxTokens");
    expect(settings).toContain("settingsSet({ maxTokens");
  });

  it("sin modelo residente el banco no se ofrece y la letra nombra la ruta viva (V)", () => {
    const ev = evaluationSlice();
    expect(ev).toContain("residentModel");
    expect(ev).toContain('P("evalBenchNoModel")');
    expect(ev).toContain('P("evalBenchRun")');
  });

  it("con el banco en curso, la puerta de envío no abre turno: el estado manda en el renderizador y la bandera en el proceso (V)", () => {
    expect(app).toContain("benchRunning");
    expect(services).toContain("benchInFlight");
    const turnSend = services.slice(services.indexOf('handle("nido:turn-send"'));
    expect(turnSend.slice(0, 600)).toContain("benchInFlight");
    const bench = services.slice(services.indexOf('handle("nido:speed-bench"'));
    expect(bench.slice(0, 900)).toContain("inFlightTurn");
  });

  it("el cruce de las tres puertas: el banco cobra la carga en curso y las cargas cobran el banco en curso (R, curas #118-B E-1)", () => {
    const bench = handlerHead("nido:speed-bench");
    expect(bench).toContain("loadInFlight");
    expect(bench).toContain('"load-in-flight"');
    const load = handlerHead("nido:model-load");
    expect(load).toContain("benchInFlight");
    expect(load).toContain('"bench-in-flight"');
    const retry = handlerHead("nido:model-load-retry-less");
    expect(retry).toContain("benchInFlight");
    expect(retry).toContain('"bench-in-flight"');
    // El barrido del acto 0 de la ronda: el borrado del
    // residente también ve el banco (su guarda vieja solo
    // cobraba el aborto del turno, y el banco no lo toca).
    const del = handlerHead("nido:model-delete");
    expect(del).toContain("benchInFlight");
    expect(del).toContain('"bench-in-flight"');
  });

  it("la superficie frenada con el banco en curso: el gestor no ofrece entrar ni cargar, y la vista no deja volver (R, curas #118-B E-1)", () => {
    // La raíz pasa el estado a ModelsView, y de ahí a ModelsTab.
    const modelsCall = app.slice(app.indexOf("<ModelsView"), app.indexOf("<ModelsView") + 600);
    expect(modelsCall).toContain("benchRunning={benchRunning}");
    const view = functionSlice("ModelsView");
    expect(view).toContain("benchRunning");
    const tab = functionSlice("ModelsTab");
    expect(tab).toContain("benchRunning");
    // La tarjeta de entrada a Evaluation se deshabilita.
    const entry = app.indexOf('setModelsSubView("evaluation")');
    expect(app.slice(entry - 200, entry)).toContain("disabled={benchRunning}");
    // Las cargas del gestor: el disabled de la fila cobra el banco.
    expect(tab).toContain("busy === m.id || benchRunning");
    // La vista Evaluation no deja volver a mitad de corrida.
    const ev = evaluationSlice();
    const back = ev.indexOf("onClick={onBack}");
    expect(ev.slice(back - 200, back)).toContain("disabled={benchBusy}");
    // La letra del rechazo: el reintento de carga durante un
    // banco nombra el motor ocupado, no el fallo genérico.
    const loadError = tab.slice(tab.indexOf("const loadErrorText"), tab.indexOf("const loadErrorText") + 800);
    expect(loadError).toContain('case "bench-in-flight":');
  });

  it("la puerta de parada del banco vive en sus tres caras y en la superficie (R, curas #118-B E-2)", () => {
    expect(preload).toContain("nido:speed-bench-stop");
    expect(preload).toContain("speedBenchStop");
    expect(app).toContain("speedBenchStop()");
    const stop = handlerHead("nido:speed-bench-stop");
    expect(stop).toContain("benchAbort");
    expect(stop).toContain("abort()");
    const ev = evaluationSlice();
    expect(ev).toContain('P("evalBenchStop")');
    expect(ev).toContain("speedBenchStop(");
    expect(ev).toContain("benchBusy");
  });

  it("el botón de medir no se re-pulsa durante la corrida y runBench guarda su reentrada (R, curas #118-B E-3)", () => {
    const ev = evaluationSlice();
    expect(ev).toContain("disabled={locked || benchBusy}");
    const guard = ev.indexOf("if (benchBusy) return");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(ev.indexOf("speedBench()"));
  });
});
