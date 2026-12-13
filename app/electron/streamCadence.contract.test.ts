/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * streamCadence.contract.test.ts — los contratos de superficie de
 * OPT-3 (censo de optimización S-1): la cadencia de pintado del
 * streaming y la memoización de los turnos asentados, cobrados
 * sobre la fuente en la forma de la casa para los cargos de vista
 * (PC no tiene arnés de componentes: se cobra la cadena, no el
 * gesto en vivo; la fragilidad queda declarada, como en
 * chatWiring.contract.test.ts). La conducta de la pieza pura vive
 * en streamBuffer.test.ts; aquí se cobra el cableado: que los
 * trozos entran por el buffer con la guarda de conversación (L-5)
 * en la entrada, que solo el vaciado alimenta el estado durante
 * la generación, que el asentamiento vacía antes del refresco,
 * que la fila asentada es un componente memoizado con sus props
 * por fila, y que el exportar deja de recomponer sus mensajes en
 * cada repintado.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";

const appSrc = readAppSource();

/** La región de ChatView: de su firma a la siguiente función de primer nivel. */
function chatViewRegion(): string {
  const start = appSrc.indexOf("function ChatView(");
  const rest = appSrc.slice(start + 1);
  const next = indexOfTopLevel(rest, "\nfunction ");
  return next === -1 ? appSrc.slice(start) : appSrc.slice(start, start + 1 + next);
}

describe("OPT-3 · la cadencia y la memoización, como contratos sobre la fuente", () => {
  it("la suscripción onTurnToken ya no llama a setStreamed por trozo: los trozos entran por el buffer y la guarda L-5 sigue en la entrada", () => {
    const region = chatViewRegion();
    const subStart = region.indexOf("onTurnToken((p) => {");
    const subEnd = region.indexOf("const offPhase", subStart);
    expect(subStart).toBeGreaterThanOrEqual(0);
    expect(subEnd).toBeGreaterThan(subStart);
    const sub = region.slice(subStart, subEnd);
    expect(sub).toContain("p.conversationId !== activeTurnConv.current");
    expect(sub).toContain(".push(p.chunk)");
    expect(sub).not.toContain("setStreamed");
  });

  it("setStreamed durante la generación solo lo alimenta el onFlush del buffer, y la burbuja sigue pintando {streamed} con su condición de hoy", () => {
    expect(appSrc).not.toContain("prev + p.chunk");
    const bufStart = appSrc.indexOf("createStreamBuffer({");
    expect(bufStart).toBeGreaterThanOrEqual(0);
    const bufRegion = appSrc.slice(bufStart, bufStart + 400);
    expect(bufRegion).toContain("onFlush");
    expect(bufRegion).toContain("setStreamed");
    expect(appSrc).toContain("sending && streamed && activeTurnConv.current === currentId");
    expect(appSrc).toContain('<div className="bubble">{streamed}</div>');
  });

  it("el asentamiento vacía el buffer: flushNow se llama en el camino de send() antes del refresh() que trae el turno asentado, y dispose corre al desmontar", () => {
    const region = chatViewRegion();
    const sendStart = region.indexOf("const send = useCallback(");
    const sendEnd = region.indexOf("const sendFromComposer", sendStart);
    expect(sendStart).toBeGreaterThanOrEqual(0);
    expect(sendEnd).toBeGreaterThan(sendStart);
    const send = region.slice(sendStart, sendEnd);
    const flushAt = send.indexOf("flushNow()");
    const refreshAt = send.indexOf("await refresh()");
    expect(flushAt).toBeGreaterThanOrEqual(0);
    expect(refreshAt).toBeGreaterThan(flushAt);
    expect(region).toMatch(/return \(\) => [^;]*\.dispose\(\)/);
  });

  it("la lista se pinta con TurnRow memoizado y ChatView estabiliza P y openSourceSplit con useCallback", () => {
    expect(appSrc).toMatch(/const TurnRow = (React\.)?memo\(/);
    const region = chatViewRegion();
    expect(region).toContain("<TurnRow");
    expect(region).toMatch(/const P = useCallback\(/);
    expect(region).toMatch(/const openSourceSplit = useCallback\(/);
  });

  it("ExportControl recibe messages desde un useMemo sobre los turnos, con la misma forma por turno de hoy", () => {
    const region = chatViewRegion();
    // Nota de sucesión (2026-11-28, ronda de
    // superficies · Press): el DTO por turno gana las
    // fuentes como títulos (la tarjeta impresa las
    // nombra); la forma memoizada sobre los turnos,
    // que es lo que este contrato guarda, no cambia.
    expect(region).toMatch(/useMemo\(\s*\(\) => turns\.map\(\(t\) => \(\{ role: t\.role, text: t\.text, sources: \(t\.sources \?\? \[\]\)\.map\(\(s\) => s\.title\) \}\)\), \[turns\]\)/);
    expect(region).toMatch(/<ExportControl[\s\S]*?messages=\{exportMessages\}/);
  });
});

describe("Ronda 10 · paso 4: la marca de adjuntos obedece su regla", () => {
  // LA REGLA DE LA MARCA (prep de la ronda 10, paso 4): la
  // pone solo sendFromComposer; la consume solo el envío que
  // llega a turnSend con el texto del compositor (el directo
  // y el diferido del plan aprobado, que la hereda por
  // derecho); la limpian sin consumirla la salida temprana
  // de send, el cancelar del plan y todo envío que no nace
  // del compositor, en su propio llamante y antes de enviar.
  const region = chatViewRegion();
  const sendStart = region.indexOf("const send = useCallback(");
  const sendEnd = region.indexOf("const sendFromComposer", sendStart);
  const send = region.slice(sendStart, sendEnd);

  it("la salida temprana de send limpia la marca antes de volver", () => {
    const condicion = send.indexOf("if (!clean || sending || planning)");
    expect(condicion).toBeGreaterThan(-1);
    const salida = send.slice(condicion, condicion + 400);
    expect(salida).toContain("attachNextRef.current = false");
    expect(salida.indexOf("attachNextRef.current = false")).toBeLessThan(salida.indexOf("return"));
  });

  it("el cancelar del plan limpia la marca al devolver el borrador", () => {
    const cancel = region.indexOf("onCancel={() => {");
    expect(cancel).toBeGreaterThan(-1);
    const tramo = region.slice(cancel, cancel + 300);
    expect(tramo).toContain("attachNextRef.current = false");
    expect(tramo).toContain("setDraft(pendingPlan.text)");
  });

  it("los que jamás heredan limpian antes de enviar: emergencyNow y el botón de reanudación", () => {
    const emStart = region.indexOf("const emergencyNow");
    const emEnd = region.indexOf("const onScroll", emStart);
    const emergencia = region.slice(emStart, emEnd);
    expect(emergencia).toContain("attachNextRef.current = false");
    expect(emergencia.indexOf("attachNextRef.current = false")).toBeLessThan(
      emergencia.indexOf("send(P("),
    );
    const reanudar = region.indexOf("send(s.query, undefined, s.id)");
    expect(reanudar).toBeGreaterThan(-1);
    const antes = region.slice(Math.max(0, reanudar - 300), reanudar);
    expect(antes).toContain("attachNextRef.current = false");
  });

  it("guarda: la rama de planificación de send NO limpia la marca (el plan aprobado la hereda por derecho)", () => {
    const rama = send.slice(
      send.indexOf("if (research && !planOverride && !sessionId)"),
      send.indexOf("const id = currentId"),
    );
    expect(rama).not.toContain("attachNextRef.current = false");
  });
});
