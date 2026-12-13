/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * H-8 del cargo 3 de la cadena reabierta pre-E12: la
 * puerta latente de la Agenda. Hoy ningún crudo se
 * pinta por esta vía, pero el mapeo depende de que la
 * prosa española del núcleo no cambie: una razón nueva
 * (o una palabra cambiada en una frase) se pintaría tal
 * cual, en español, en los tres idiomas, sin que
 * ninguna batería lo notara. Esta batería convierte la
 * fragilidad en regresión cobrada:
 *
 * - El vocabulario entero del núcleo, código a código:
 *   cada razón de descarte y cada frase de rechazo que
 *   `calendarIcs.ts` y `contactVcf.ts` pueden emitir se
 *   cobra como literal en su importador y como brazo en
 *   el DTO de `services.ts`. Son contratos sobre la
 *   fuente porque los DTO nacen sin exportar (su
 *   exportación es parte declarada de la cura); el
 *   comportamiento en vivo de estos códigos por la vía
 *   real ya lo ejercen las baterías de la puerta
 *   .ics/.vcf (`agendaImportWiring`), y las dos sondas
 *   de abajo llaman a los DTO exportados en cuanto la
 *   cura los exporta.
 * - Las dos sondas de prosa desconocida, una por DTO:
 *   el descarte cae en el código "other" con su letra
 *   `importDiscardOther`, y el rechazo sin código pinta
 *   la letra `importUnreadable`, nunca la prosa.
 * - Las dos guardas de fuente del renderizador: la
 *   entrada descartada ya no empuja `d.text` y el
 *   resumen ya no pinta `sm.rejectedText`.
 *
 * Nacimiento gobernado sobre la base sin la cura:
 * 4 rojos (las 2 sondas y las 2 guardas) / 10 verdes
 * (el vocabulario que hoy casa).
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

vi.mock("electron", () => ({
  app: {
    getPath: (_name: string) => "/tmp",
    getAppPath: () => "/tmp",
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
  },
  BrowserWindow: {
    fromWebContents: () => null,
    getAllWindows: () => [],
  },
  ipcMain: {
    handle: () => undefined,
    on: () => undefined,
  },
  clipboard: { writeText: () => undefined },
  shell: { openExternal: async () => undefined },
}));

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import * as services from "./services.ts";
import { readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const servicesSrc = readServicesSource();
const appSrc = readAppSource();
const icsSrc = readFileSync(
  fileURLToPath(new URL("../../src/agent/memory/calendarIcs.ts", import.meta.url)),
  "utf8",
);
const vcfSrc = readFileSync(
  fileURLToPath(new URL("../../src/agent/memory/contactVcf.ts", import.meta.url)),
  "utf8",
);

function locale(lang: string): Record<string, Record<string, unknown>> {
  return JSON.parse(
    readFileSync(fileURLToPath(new URL(`../../src/i18n/locales/${lang}.json`, import.meta.url)), "utf8"),
  ) as Record<string, Record<string, unknown>>;
}

function fnWindow(src: string, marker: string, size = 1800): string {
  const start = src.indexOf(marker);
  return start === -1 ? "" : src.slice(start, start + size);
}

const discardedDtoBody = fnWindow(servicesSrc, "function agendaDiscardedDto", 1500);
const summaryDtoBody = fnWindow(servicesSrc, "function agendaImportSummaryDto", 1500);
const summaryLines = fnWindow(appSrc, "const importSummaryLines", 4200);

interface RawSummary {
  rejected: string | null;
  total: number;
  enterCount: number;
  recurring: number;
  alreadyPresent: number;
  discarded: Array<{ what: string; reason: string }>;
  named: null;
}

const raw = (rejected: string | null): RawSummary => ({
  rejected,
  total: 0,
  enterCount: 0,
  recurring: 0,
  alreadyPresent: 0,
  discarded: [],
  named: null,
});

type DiscardedDtoFn = (what: string, reason: string) => { code: string };
type SummaryDtoFn = (rawSummary: RawSummary) => { rejectedCode: string | null };
const discardedDto = (services as Record<string, unknown>).agendaDiscardedDto as
  | DiscardedDtoFn
  | undefined;
const summaryDto = (services as Record<string, unknown>).agendaImportSummaryDto as
  | SummaryDtoFn
  | undefined;

describe("H-8 · el vocabulario de descarte del núcleo casa entero con su código", () => {
  it("«sin DTSTART» → event-no-start", () => {
    expect(icsSrc).toContain("reason: \"sin DTSTART\"");
    expect(discardedDtoBody).toContain("reason === \"sin DTSTART\"");
    expect(discardedDtoBody).toContain("\"event-no-start\"");
  });
  it("«DTSTART fuera del subconjunto de v1» → event-start-out-of-subset", () => {
    expect(icsSrc).toContain("reason: \"DTSTART fuera del subconjunto de v1\"");
    expect(discardedDtoBody).toContain("reason === \"DTSTART fuera del subconjunto de v1\"");
    expect(discardedDtoBody).toContain("\"event-start-out-of-subset\"");
  });
  it("«su recurrencia pasa de 2.000…» → event-too-many-occurrences", () => {
    expect(icsSrc).toContain(
      "reason: \"su recurrencia pasa de 2.000 ocurrencias en la ventana de 5 años\"",
    );
    expect(discardedDtoBody).toContain("reason.startsWith(\"su recurrencia pasa de 2.000\")");
    expect(discardedDtoBody).toContain("\"event-too-many-occurrences\"");
  });
  it("«RRULE fuera del subconjunto…» → recurrence-out-of-subset", () => {
    expect(icsSrc).toContain(
      "reason: \"RRULE fuera del subconjunto de v1 (diaria, semanal, mensual o anual); el evento entra como único\"",
    );
    expect(discardedDtoBody).toContain("reason.startsWith(\"RRULE fuera del subconjunto\")");
    expect(discardedDtoBody).toContain("\"recurrence-out-of-subset\"");
  });
  it("«pasa de 64 KB desplegada» → property-too-large (los dos importadores)", () => {
    expect(icsSrc).toContain("reason: \"pasa de 64 KB desplegada\"");
    expect(vcfSrc).toContain("reason: \"pasa de 64 KB desplegada\"");
    expect(discardedDtoBody).toContain("reason === \"pasa de 64 KB desplegada\"");
    expect(discardedDtoBody).toContain("\"property-too-large\"");
  });
  it("«la ficha de NIDO no guarda fotos en v1» → photo-not-stored", () => {
    expect(vcfSrc).toContain("reason: \"la ficha de NIDO no guarda fotos en v1\"");
    expect(discardedDtoBody).toContain("reason === \"la ficha de NIDO no guarda fotos en v1\"");
    expect(discardedDtoBody).toContain("\"photo-not-stored\"");
  });
  it("«sin FN» → card-no-name", () => {
    expect(vcfSrc).toContain("reason: \"sin FN\"");
    expect(discardedDtoBody).toContain("reason === \"sin FN\"");
    expect(discardedDtoBody).toContain("\"card-no-name\"");
  });
});

describe("H-8 · las frases de rechazo de los dos importadores casan con su código", () => {
  it("las de tamaño (25 MB, .ics y .vcf) → too-large", () => {
    expect(icsSrc).toContain(
      "\"El fichero pasa de 25 MB: no se importó nada. Parte el calendario en ficheros más pequeños y vuelve a intentarlo.\"",
    );
    expect(vcfSrc).toContain(
      "\"El fichero pasa de 25 MB: no se importó nada. Parte la agenda en ficheros más pequeños y vuelve a intentarlo.\"",
    );
    expect(summaryDtoBody).toContain("includes(\"25 MB\")");
    expect(summaryDtoBody).toContain("\"too-large\"");
  });
  it("las de línea física (1 MB, .ics y .vcf) → line-too-long", () => {
    expect(icsSrc).toContain(
      "\"El fichero trae una línea física que pasa de 1 MB: no se importó nada (un fichero .ics sano no trae líneas así).\"",
    );
    expect(vcfSrc).toContain(
      "\"El fichero trae una línea física que pasa de 1 MB: no se importó nada (un fichero .vcf sano no trae líneas así).\"",
    );
    expect(summaryDtoBody).toContain("includes(\"línea física\")");
    expect(summaryDtoBody).toContain("\"line-too-long\"");
  });
  it("las de conteo (20.000, .ics y .vcf) → too-many", () => {
    expect(icsSrc).toContain(
      "\"El fichero trae más de 20.000 eventos: no se importó nada. Parte el calendario y vuelve a intentarlo.\"",
    );
    expect(vcfSrc).toContain(
      "\"El fichero trae más de 20.000 fichas: no se importó nada. Parte la agenda y vuelve a intentarlo.\"",
    );
    expect(summaryDtoBody).toContain("includes(\"20.000\")");
    expect(summaryDtoBody).toContain("\"too-many\"");
  });
});

describe("H-8 · las sondas de prosa desconocida y las guardas del renderizador", () => {
  it("sonda · un descarte de prosa desconocida cae en «other» y el renderizador lo nombra con importDiscardOther", () => {
    expect(typeof discardedDto, "agendaDiscardedDto está exportado").toBe("function");
    const out = discardedDto!("el evento «Sonda»", "una razón que el núcleo no emite");
    expect(out.code).toBe("other");
    expect(summaryLines).toContain("\"importDiscardOther\"");
    for (const lang of ["es", "en", "pt"] as const) {
      const v = locale(lang).agenda?.importDiscardOther;
      expect(typeof v, `agenda.importDiscardOther en ${lang} existe`).toBe("string");
      expect(v as string, `agenda.importDiscardOther en ${lang} lleva el nombre`).toContain("{{name}}");
    }
  });
  it("sonda · un rechazo de prosa desconocida no trae código y el renderizador pinta importUnreadable", () => {
    expect(typeof summaryDto, "agendaImportSummaryDto está exportado").toBe("function");
    const out = summaryDto!(raw("Una prosa de rechazo que el núcleo no emite."));
    expect(out.rejectedCode).toBeNull();
    expect(summaryLines).toMatch(/key \? AG\(key\) : AG\("importUnreadable"\)/);
  });
  it("guarda · la entrada descartada ya no empuja el texto crudo del DTO", () => {
    expect(appSrc).not.toContain("lines.push(d.text)");
  });
  it("guarda · el resumen ya no pinta el texto crudo del rechazo", () => {
    expect(summaryLines).not.toMatch(/sm\.rejectedText \?\?/);
    expect(summaryLines).not.toMatch(/\(sm\.rejectedText/);
  });
});

describe("Ronda 5 · los códigos nuevos del vocabulario de descarte", () => {
  it("«fecha imposible» → card-bad-birthday, con su brazo, su clave y su letra con nombre en los tres idiomas", () => {
    expect(vcfSrc).toContain("reason: \"fecha imposible\"");
    expect(discardedDtoBody).toContain("reason === \"fecha imposible\"");
    expect(discardedDtoBody).toContain("\"card-bad-birthday\"");
    const out = discardedDto!("el cumpleaños de «Ana»", "fecha imposible");
    expect(out.code).toBe("card-bad-birthday");
    expect(summaryLines).toContain("\"importDiscardBadBirthday\"");
    for (const lang of ["es", "en", "pt"] as const) {
      const v = locale(lang).agenda?.importDiscardBadBirthday;
      expect(typeof v, `agenda.importDiscardBadBirthday en ${lang} existe`).toBe("string");
      expect(v as string, `agenda.importDiscardBadBirthday en ${lang} lleva el nombre`).toContain(
        "{{name}}",
      );
    }
  });
  it("«el fichero termina a mitad de bloque» → block-unclosed, emitido por los dos importadores", () => {
    expect(icsSrc).toContain("reason: \"el fichero termina a mitad de bloque\"");
    expect(vcfSrc).toContain("reason: \"el fichero termina a mitad de bloque\"");
    expect(discardedDtoBody).toContain("reason === \"el fichero termina a mitad de bloque\"");
    expect(discardedDtoBody).toContain("\"block-unclosed\"");
    const out = discardedDto!("un evento sin cerrar", "el fichero termina a mitad de bloque");
    expect(out.code).toBe("block-unclosed");
    expect(summaryLines).toContain("\"importDiscardUnclosed\"");
    for (const lang of ["es", "en", "pt"] as const) {
      const v = locale(lang).agenda?.importDiscardUnclosed;
      expect(typeof v, `agenda.importDiscardUnclosed en ${lang} existe`).toBe("string");
    }
  });
});
