/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría 2026-12-15 (PF14/PF15): las cifras con decimales y las
 * fechas siguen el idioma de la interfaz. Antes la superficie
 * forzaba la coma en inglés («3,4 GiB»), dejaba el punto en español
 * y portugués en Biblioteca y en el registro de red, y algunas
 * fechas salían con el idioma del sistema o en ISO crudo.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { fixedDecimal, localeTag, numberLang, setNumberLang } from "./numberFormat.js";
import { formatRate } from "../../app/src/App/downloadRate.js";
import { composePanelFigures } from "../desktop/panel.js";

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

afterEach(() => setNumberLang("es"));

describe("las cifras en el idioma de la interfaz", () => {
  it("coma en español y portugués, punto en inglés; español sin preferencia", () => {
    expect(numberLang()).toBe("es");
    expect(fixedDecimal(3.36, 1)).toBe("3,4");
    expect(fixedDecimal(3.36, 1, "pt")).toBe("3,4");
    expect(fixedDecimal(3.36, 1, "en")).toBe("3.4");
    setNumberLang("xx");
    expect(numberLang()).toBe("es");
  });

  it("los ayudantes de la superficie leen el idioma vigente", () => {
    setNumberLang("en");
    expect(formatRate(2 * 1024 ** 2)).toBe("2.0");
    setNumberLang("pt");
    expect(formatRate(2 * 1024 ** 2)).toBe("2,0");
    // gb(), rate() y fmtBytes() viven en módulos .tsx de la superficie;
    // se cobra que pasan por fixedDecimal y no fuerzan la coma.
    const shared = read("app/src/App/appShared.tsx");
    expect(shared).toContain("return fixedDecimal(bytes / 1024 ** 3, 1);");
    expect(shared).toContain("return fixedDecimal(tokPerSec, 1);");
    const library = read("app/src/App/LibraryView.tsx");
    expect(library).toContain("${fixedDecimal(n / 1024, 1)} KiB");
    for (const f of ["app/src/App/appShared.tsx", "app/src/App/LibraryView.tsx", "app/src/App/downloadRate.ts", "src/desktop/panel.ts"]) {
      expect(read(f), f).not.toContain('.replace(".", ",")');
    }
  });

  it("el pie de memoria del panel también", () => {
    setNumberLang("en");
    const figures = composePanelFigures({
      ramUsedBytes: 1.5 * 1024 ** 3,
      ramTotalBytes: 16 * 1024 ** 3,
      diskUsedBytes: null,
      diskTotalBytes: null,
      lastGenRate: null,
      modelName: null,
      modelSizeBytes: null,
      contextSize: null,
      contextUsedFraction: null,
      memoryUsedBytes: () => 0,
    });
    expect(figures.find((f) => f.id === "ram")?.text).toBe("1.5 / 16.0 GiB");
  });

  it("una sola etiqueta de región por idioma: el portugués es el de Brasil", () => {
    expect(localeTag("es")).toBe("es-ES");
    expect(localeTag("en")).toBe("en-US");
    expect(localeTag("pt")).toBe("pt-BR");
    expect(read("app/src/App/ScheduledTasksCard.tsx")).not.toContain('"pt-PT"');
  });

  it("ninguna fecha de la superficie sale con el idioma del sistema ni en ISO crudo", () => {
    for (const f of ["app/src/App/SettingsCards.tsx", "app/src/App/ScheduledTasksCard.tsx", "app/src/App/VaultGate.tsx"]) {
      const src = read(f);
      expect(src, f).not.toMatch(/toLocale(?:Date|Time)?String\(\)/);
    }
    expect(read("app/src/App/VaultGate.tsx")).not.toContain("date: recoverPreview.createdAt,");
    expect(read("app/src/App/App.tsx")).toContain("setNumberLang(boot.prefs.lang);");
  });
});
