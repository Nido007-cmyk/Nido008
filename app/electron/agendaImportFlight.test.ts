/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Cargo del censo de la repetición 2 del barrido pre-E12
 * (el hallazgo de §B-114): la importación .ics/.vcf de la
 * Agenda espera sin estado de vuelo. `pickImportFile` y
 * `confirmImport` aguardan sus canales sin una palabra de
 * carga, Guardar queda activo durante el commit, y el
 * testigo del commit es de un solo uso: un segundo clic
 * durante la espera pinta «No se pudo importar» tras una
 * importación buena. La batería es el contrato de la
 * vista, en la forma de la casa: el estado de vuelo existe,
 * cada espera lo levanta antes de aguardar y lo libera en
 * finally, Guardar se deshabilita con él, y la palabra de
 * carga se pinta con su clave en los tres idiomas.
 *
 * Nacimientos predichos: los tres casos en rojo (hoy no
 * hay estado de vuelo alguno en la sección).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { readAppSource } from "../src/App/appSource.testkit.js";

const app = readAppSource();

function region(from: string, to: string): string {
  const a = app.indexOf(from);
  const b = app.indexOf(to, a);
  expect(a).toBeGreaterThanOrEqual(0);
  expect(b).toBeGreaterThan(a);
  return app.slice(a, b);
}

describe("Cargo del censo · el vuelo de la importación de la Agenda", () => {
  it("(a) la vista previa: el vuelo se levanta antes de aguardar el canal y se libera en finally", () => {
    expect(app).toContain("const [importBusy, setImportBusy] = useState(false);");
    const pick = region("const pickImportFile", "const confirmImport");
    const lift = pick.indexOf("setImportBusy(true)");
    const awaited = pick.indexOf("agendaImportPreview(");
    expect(lift).toBeGreaterThanOrEqual(0);
    expect(lift).toBeLessThan(awaited);
    expect(pick).toContain("finally");
    expect(pick).toContain("setImportBusy(false)");
  });

  it("(b) el commit: el vuelo cubre la confirmación, se libera en finally y Guardar se deshabilita con él", () => {
    const confirm = region("const confirmImport", "const exportAgendaFile");
    expect(confirm).toContain("setImportBusy(true)");
    expect(confirm).toContain("finally");
    expect(confirm).toContain("setImportBusy(false)");
    const save = app.indexOf('onClick={() => void confirmImport()}');
    expect(save).toBeGreaterThanOrEqual(0);
    const button = app.slice(app.lastIndexOf("<button", save), app.indexOf(">", save));
    expect(button).toContain("disabled={importBusy}");
  });

  it("(c) la palabra de carga: la vista la pinta durante el vuelo y la clave vive en los tres idiomas", () => {
    expect(app).toContain('AG("importing")');
    expect(app).toContain("importBusy &&");
    const letters: Record<string, string> = {
      es: "Importando…",
      en: "Importing…",
      pt: "Importando…",
    };
    for (const [lang, letter] of Object.entries(letters)) {
      const locale = JSON.parse(
        readFileSync(path.join(process.cwd(), `src/i18n/locales/${lang}.json`), "utf8"),
      ) as { agenda: Record<string, string> };
      expect(locale.agenda.importing).toBe(letter);
    }
  });
});
