/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Cura F-13 de la auditoría de Claude a PC (27620e2;
 * verificación de la casa): en el instalado, el botón
 * «Buscar actualizaciones» tenía una única salida posible
 * — la nota «Esta instalación no busca actualizaciones
 * sola.» — porque el paquete no trae fuente (sin publish,
 * sin app-update.yml): el rótulo prometía lo que su única
 * salida negaba. La forma gobernada de la cola de curas:
 * ocultar el botón mientras no haya fuente y dejar la
 * línea fija de comprobación manual en la tarjeta.
 *
 * La superficie queda así: la carcasa responde por un
 * canal de solo lectura si hay fuente configurada (sin
 * contadores, sin registro, sin lanzar comprobación
 * alguna: no es una comprobación en segundo plano); la
 * tarjeta pinta el botón solo con fuente, y sin fuente
 * pinta la línea fija, que dice lo mismo que la nota
 * decía tras el clic y manda al repositorio de la misma
 * pestaña. El día que el paquete traiga su app-update.yml
 * el botón despierta solo, con su canal intacto (la
 * condición de despertar de §B-287 no cambia).
 *
 * Contrato sobre la fuente, la forma de la casa para el
 * renderizador y la carcasa, contra los locales reales.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import es from "../../src/i18n/locales/es.json" with { type: "json" };
import en from "../../src/i18n/locales/en.json" with { type: "json" };
import pt from "../../src/i18n/locales/pt.json" with { type: "json" };
import { readAppSource } from "../src/App/appSource.testkit.js";

const read = (rel: string) =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const appTsx = readAppSource();
const shellTs = read("./shell.ts");
const preloadTs = read("./preload.ts");
const catalogTs = read("../../src/guide/catalog.ts");

type Rec = Record<string, unknown>;
const pcSurface = (loc: Rec) => (loc as { pcSurface: Rec }).pcSurface;
const guideText = (loc: Rec): string => JSON.stringify(loc);

describe("F-13 · la línea fija de comprobación manual, ×3", () => {
  it("la clave existe en los tres locales con su letra fijada", () => {
    expect(pcSurface(es as Rec)["updatesManualLine"]).toBe(
      "Esta instalación no busca actualizaciones sola. Las versiones nuevas se publican en el repositorio y se instalan a mano: la tarjeta del repositorio está en esta misma pestaña.",
    );
    expect(pcSurface(en as Rec)["updatesManualLine"]).toBe(
      "This installation does not check for updates on its own. New versions are published in the repository and installed by hand: the repository card is on this same tab.",
    );
    expect(pcSurface(pt as Rec)["updatesManualLine"]).toBe(
      "Esta instalação não procura atualizações por conta própria. As versões novas são publicadas no repositório e instaladas manualmente: o cartão do repositório está nesta mesma aba.",
    );
  });

  it("la tarjeta pinta la línea fija y el botón solo bajo la condición de fuente", () => {
    expect(appTsx).toContain('P("updatesManualLine")');
    expect(appTsx).toContain(".updateSourceConfigured()");
    // El botón sigue existiendo, tras la condición: con
    // fuente, la superficie de siempre, intacta.
    expect(appTsx).toContain('P("updatesCheck")');
    expect(appTsx).toContain("window.nido.checkForUpdates()");
  });

  it("el puente expone la pregunta por su canal propio", () => {
    expect(preloadTs).toContain("updateSourceConfigured");
    expect(preloadTs).toContain("nido:update-source");
  });

  it("el canal de la carcasa es de solo lectura: responde la fuente sin contadores ni registro", () => {
    const start = shellTs.indexOf('ipcMain.handle("nido:update-source"');
    expect(start).toBeGreaterThan(-1);
    const handler = shellTs.slice(start, start + 1400);
    expect(handler).toContain("updateSourceConfigured()");
    expect(handler).not.toContain("updateChecksRequested");
    expect(handler).not.toContain("auditUpdateCheck");
    expect(handler).not.toContain("checkForUpdates()");
  });

  it("la guía enseña la línea fija, no el botón que ya no se pinta sin fuente", () => {
    expect(catalogTs).toContain('"pcSurface.updatesManualLine"');
    expect(guideText(es as Rec)).not.toContain("Pulsa «Buscar actualizaciones»");
    expect(guideText(en as Rec)).not.toContain('Press \\"Check for updates\\"');
    expect(guideText(pt as Rec)).not.toContain("Toque em «Procurar atualizações»");
    expect(guideText(es as Rec)).toContain("la app lo dice claramente");
    // Cobertura AC (F-13, fila 6): la frase de la lección en
    // las otras dos lenguas, con su letra fijada.
    expect(guideText(en as Rec)).toContain("the app says it plainly");
    expect(guideText(pt as Rec)).toContain("o app diz com todas as letras");
  });
});
