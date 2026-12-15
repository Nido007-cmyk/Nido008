/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * T-UI-D · UI-14 — el arranque se pinta.
 *
 * La forma es la de la casa para las superficies sin
 * arnés de componentes (`agendaNotice.contract`,
 * `panelFocus.contract`: PC no tiene arnés de
 * componentes, cero .test.tsx y sin jsdom; los cargos
 * de vista se cobran como contratos sobre la fuente,
 * con su fragilidad declarada: cobran la cadena, no
 * el gesto en vivo, que firma RC-UI-D en la pasada
 * final sobre el paquete instalado: el arranque se
 * pinta, en los dos temas, en frío sobre el paquete).
 *
 * Los casos:
 *  1. Sin bootstrap resuelto ni fallo, el render
 *     pinta la pantalla de comprobación (la mascota
 *     en su rol y una línea llana de estado, hermana
 *     de la pantalla de error que ya existe), no
 *     `null`. La línea es la hermana en presente de
 *     la del error, en los tres idiomas, en línea en
 *     el bloque del arranque como la suya (las
 *     cadenas llegan con el bootstrap: antes de él
 *     no hay locales que leer, y ninguna clave nueva
 *     nace).
 *  2. El fondo con el que la carcasa crea la
 *     ventana sigue el tema guardado, leído del
 *     fichero de preferencias por el camino que la
 *     carcasa ya usa para su estado (lectura
 *     síncrona de un JSON en userData con caída):
 *     con noche guardada, el fondo de Night Garden
 *     (#0E1411, el token --bg del tema); con día, el
 *     de Daylight (#F6F4EF); con «Como el sistema» o
 *     sin tema legible (UI común), el del sistema
 *     operativo, que es el tema de nacimiento.
 *
 * Nacimiento sin la cura: el render devuelve `null`
 * mientras el bootstrap no llega ni ha fallado
 * (App.tsx, `if (!bootFailed) return null;`), y la
 * ventana nace con #F7F5F0 fijo cualquiera que sea
 * el tema guardado (shell.ts, `backgroundColor`
 * literal en las opciones de la ventana).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { readAppSource } from "../src/App/appSource.testkit.js";

const readSource = (rel: string) =>
  readFile(path.join(process.cwd(), rel), "utf8");

let appSource = "";
let shellSource = "";

beforeAll(async () => {
  appSource = await readAppSource();
  shellSource = await readSource(path.join("app", "electron", "shell.ts"));
});

const window_ = (source: string, marker: string, length: number): string => {
  const i = source.indexOf(marker);
  expect(i, `ancla no encontrada: ${marker}`).toBeGreaterThanOrEqual(0);
  return source.slice(i, i + length);
};

describe("T-UI-D · UI-14 — el arranque se pinta", () => {
  it("caso 1 · sin bootstrap ni fallo, el render pinta la pantalla de comprobación (mascota y línea de estado ×3), no null", () => {
    expect(appSource).not.toContain("if (!bootFailed) return null;");
    const boot = window_(appSource, "if (!boot) {", 3000);
    // La línea de estado, en los tres idiomas, en el
    // bloque del arranque como la de su hermana.
    expect(boot).toContain(
      'checking: "Preparando la app en este dispositivo."',
    );
    expect(boot).toContain('checking: "Preparing the app on this device."');
    // Auditoría 2026-12-15 (PF16): portugués de Brasil, como el resto.
    expect(boot).toContain('checking: "Preparando o app neste dispositivo."');
    // La rama sin fallo pinta la pantalla hermana:
    // el mismo marco que la de error, la mascota en
    // su rol y la línea de estado como su contenido.
    const check = window_(boot, "if (!bootFailed) {", 700);
    expect(check).toContain('<div className="vault-gate">');
    expect(check).toContain('<img src="/mascot-nido.png"');
    expect(check).toContain("{bootText.checking}");
    // La hermana de error sigue entera tras ella.
    expect(boot).toContain("{bootText.title}");
    expect(boot).toContain("{bootText.retry}");
  });

  it("caso 2 · el fondo de la ventana sigue el tema guardado: noche #0E1411, día #F6F4EF, sin tema fijo el del sistema", () => {
    // La decisión vive en su función, sobre el
    // fichero de preferencias de la casa.
    const decide = window_(
      shellSource,
      "function startupBackgroundColor()",
      900,
    );
    expect(decide).toContain("nido-prefs.json");
    expect(decide).toContain('theme === "night"');
    // UI común: sin tema fijo («system» o sin fichero) manda
    // el tema del sistema operativo.
    expect(decide).toContain("nativeTheme.shouldUseDarkColors");
    expect(decide).toContain('"#0E1411"');
    expect(decide).toContain('"#F6F4EF"');
    // Y la ventana la sirve: nada de claro fijo como
    // opción de la ventana.
    expect(shellSource).toContain("backgroundColor: startupBackgroundColor()");
    expect(shellSource).not.toContain('backgroundColor: "#F6F4EF"');
  });
});
