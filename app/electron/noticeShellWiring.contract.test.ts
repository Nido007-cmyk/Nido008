/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * noticeShellWiring.contract.test.ts — el contrato de fuente
 * de la escalera A-4 (H-Δ13, PREP-BATERIA-BANDEJA-PC §4):
 * cobra que los repliegues de la bandeja salieron de la
 * función y que la carcasa sirve la reserva, en la forma de
 * la casa (la de internalTextWiring.contract.test.ts: leen
 * la fuente y recortan la región de la función; su
 * fragilidad queda declarada aquí como en los contratos
 * vecinos).
 *
 * Lo que cobra, caso a caso:
 *   1. Ninguno de los 16 literales españoles queda en la
 *      región de `trayTextsFromStrings` de noticeShell.ts.
 *      El pin es sobre la FUENTE y solo sobre la región de
 *      la función: las locales no se tocan (la es sigue
 *      trayendo su letra, que es la suya) y la trampa de
 *      las cadenas que pt comparte con es no aplica aquí,
 *      porque lo prohibido es el literal EN LA FUNCIÓN,
 *      nunca el texto servido.
 *   2. La clase entera queda prohibida, no solo los 16
 *      nombres: la misma región no contiene ningún
 *      repliegue a literal de cadena (ningún `?? "`),
 *      porque tras la cura toda caída de la función es a
 *      la reserva o a la propia clave, que no son
 *      literales. Este caso cobra el literal nuevo que
 *      nadie censó.
 *   3. El cableado sirve la reserva: services.ts instala
 *      la carcasa con la llamada en su forma curada de dos
 *      argumentos, con la reserva saliendo del LOCALES que
 *      services ya tiene, sin tabla nueva ni segunda copia
 *      de la locale inglesa.
 *
 * La conducta de la escalera (vigente → reserva → clave)
 * la cobra la sede de unidad, noticeShell.test.ts; este
 * contrato cobra la fuente y el cableado.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readServicesSource } from "./servicesSource.testkit.js";

const shellSrc = readFileSync(
  fileURLToPath(new URL("./noticeShell.ts", import.meta.url)),
  "utf8",
);
const servicesSrc = readServicesSource();

/** La región de la función, hasta la definición siguiente. */
function trayFnRegion(): string {
  const a = shellSrc.indexOf("export function trayTextsFromStrings");
  const b = shellSrc.indexOf("export function autostartFilePath", a);
  expect(a).toBeGreaterThanOrEqual(0);
  expect(b).toBeGreaterThan(a);
  return shellSrc.slice(a, b);
}

/** Los 16 literales de hoy, por clave (la tabla de la prep). */
const LITERALES: Array<[string, string]> = [
  ["statusNext", "Próximo aviso: {when}"],
  ["statusTimer", "Un temporizador termina a las {time}"],
  ["statusUnattended", "{count} avisos sin atender"],
  ["statusNone", "Sin avisos próximos"],
  ["whenToday", "hoy a las {time}"],
  ["whenTomorrow", "mañana a las {time}"],
  ["whenDate", "el {date} a las {time}"],
  ["newChat", "Chat nuevo"],
  ["emergency", "Emergencia"],
  ["open", "Abrir NIDO"],
  ["quit", "Salir"],
  ["done", "Hecho"],
  ["snooze", "Posponer"],
  ["discard", "Descartar"],
  ["pause", "Pausar"],
  ["resume", "Reanudar"],
];

describe("Escalera A-4 · el contrato de fuente de la bandeja", () => {
  it("ninguno de los 16 literales queda en la región de la función", () => {
    const reg = trayFnRegion();
    for (const [, literal] of LITERALES) {
      expect(reg).not.toContain(literal);
    }
  });

  it("ningún repliegue a literal de cadena queda en la región de la función", () => {
    expect(trayFnRegion()).not.toContain('?? "');
  });

  it("el cableado sirve la reserva: la llamada lleva los dos argumentos", () => {
    expect(servicesSrc).toContain('trayTextsFromStrings(stringsFor(prefs.lang), stringsFor("en"))');
  });
});
