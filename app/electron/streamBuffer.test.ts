/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * streamBuffer.test.ts — la cadencia de pintado del streaming
 * (OPT-3, censo de optimización S-1). La pieza pura se cobra con
 * un planificador falso, sin DOM: la ventana es fija (un techo de
 * vaciados por segundo, no un retraso por trozo) y el invariante
 * de identidad manda — la concatenación de todo lo emitido por
 * `onFlush` es, tras cada vaciado y siempre al cerrar, exactamente
 * la concatenación de todo lo empujado. El buffer no trocea, no
 * reordena, no descarta: si un día lo hiciera, el último fotograma
 * de la burbuja llevaría una cola cortada y estos casos lo cazan.
 */
import { describe, expect, it } from "vitest";
import { createStreamBuffer } from "../src/App/streamBuffer.ts";

/** Planificador falso: el tiempo solo avanza cuando el caso lo dice. */
function fakeScheduler() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; cb: () => void }>();
  return {
    setTimer: (cb: () => void, ms: number) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, cb });
      return id;
    },
    clearTimer: (handle: unknown) => {
      timers.delete(handle as number);
    },
    advance: (ms: number) => {
      const target = now + ms;
      for (;;) {
        const due = [...timers.entries()]
          .filter(([, t]) => t.at <= target)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].cb();
      }
      now = target;
    },
    pending: () => timers.size,
  };
}

function rig(intervalMs = 100) {
  const sched = fakeScheduler();
  const flushed: string[] = [];
  const buffer = createStreamBuffer({
    intervalMs,
    onFlush: (text) => flushed.push(text),
    setTimer: sched.setTimer,
    clearTimer: sched.clearTimer,
  });
  return { sched, flushed, buffer };
}

describe("la cadencia del streaming (OPT-3)", () => {
  it("agrupación: N trozos dentro de una ventana salen en UN vaciado, con el texto concatenado entero", () => {
    const { sched, flushed, buffer } = rig();
    buffer.push("Hola");
    buffer.push(", ");
    buffer.push("mundo");
    expect(flushed).toEqual([]);
    sched.advance(100);
    expect(flushed).toEqual(["Hola, mundo"]);
  });

  it("ventana larga: los vaciados no pasan del techo de la ventana y la concatenación emitida es la empujada", () => {
    const { sched, flushed, buffer } = rig();
    const pushed: string[] = [];
    // Trozos a lo largo de 350 ms con ventana de 100 ms.
    for (const at of [0, 90, 180, 270, 349]) {
      const chunk = `<${at}>`;
      pushed.push(chunk);
      buffer.push(chunk);
      if (at < 349) sched.advance(90);
    }
    sched.advance(1); // t = 350
    buffer.flushNow();
    expect(flushed.length).toBeLessThanOrEqual(Math.ceil(350 / 100) + 1);
    expect(flushed.join("")).toBe(pushed.join(""));
  });

  it("flushNow emite al momento lo pendiente y cancela el temporizador: no hay segunda emisión", () => {
    const { sched, flushed, buffer } = rig();
    buffer.push("ya");
    buffer.flushNow();
    expect(flushed).toEqual(["ya"]);
    expect(sched.pending()).toBe(0);
    sched.advance(500);
    expect(flushed).toEqual(["ya"]);
  });

  it("dispose con pendiente emite el resto (nada se pierde) y no emite dos veces", () => {
    const { sched, flushed, buffer } = rig();
    buffer.push("cola");
    buffer.dispose();
    expect(flushed).toEqual(["cola"]);
    sched.advance(500);
    buffer.flushNow();
    expect(flushed).toEqual(["cola"]);
  });

  it("push tras dispose no emite ni acumula", () => {
    const { sched, flushed, buffer } = rig();
    buffer.push("a");
    buffer.dispose();
    expect(flushed).toEqual(["a"]);
    buffer.push("b");
    sched.advance(500);
    buffer.flushNow();
    expect(flushed).toEqual(["a"]);
  });

  it("sin trozos, flushNow y dispose no llaman a onFlush (nunca se emite cadena vacía)", () => {
    const { flushed, buffer } = rig();
    buffer.flushNow();
    buffer.dispose();
    expect(flushed).toEqual([]);
  });

  it("identidad con trozos vacíos y texto unicode intercalados: la concatenación final es la de entrada, carácter a carácter", () => {
    const { sched, flushed, buffer } = rig();
    const entrada = ["", "áé", "", "🚀", "ñ", ""];
    for (const chunk of entrada) buffer.push(chunk);
    sched.advance(100);
    buffer.push("fin");
    buffer.dispose();
    expect(flushed.join("")).toBe(entrada.join("") + "fin");
    expect(flushed.every((f) => f.length > 0)).toBe(true);
  });
});
