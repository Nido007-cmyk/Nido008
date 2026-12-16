/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Batería C de la tanda D-8: la tarjeta del registro de red
 * y su buscador. +12 casos (10R/2V) según la fórmula de la
 * prep y su enmienda (C12). En la forma de la casa para la
 * carcasa: la derivación pura se ejerce de verdad
 * (`app/src/App/networkLogRows.ts`, alimentada con los
 * locales reales), la propiedad del índice se cobra contra
 * el módulo real del buscador y los tres locales, y el
 * pintado de la vista se cobra como contrato sobre la
 * fuente de App.tsx (sin arnés de componentes; el gesto en
 * vivo lo firma la auditoría final sobre el instalado).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  formatNetworkBytes,
  networkLogView,
  type NetworkLogEntryLike,
} from "../src/App/networkLogRows.ts";
import {
  buildSettingsSearchIndex,
  settingsSearchLanding,
  settingsSearchMatches,
} from "../src/App/settingsSearch.ts";
import { readAppSource } from "../src/App/appSource.testkit.js";
import { setNumberLang } from "../../src/i18n/numberFormat.js";

const readSource = (rel: string) => readFile(path.join(process.cwd(), rel), "utf8");

let appSource = "";
const locales: Record<string, Record<string, any>> = {};

beforeAll(async () => {
  appSource = await readAppSource();
  for (const lang of ["es", "en", "pt"]) {
    locales[lang] = JSON.parse(
      await readSource(path.join("src", "i18n", "locales", `${lang}.json`)),
    );
  }
});

const kindLabel = (lang: string) => (kind: string) =>
  locales[lang].networkLog.kind[kind] as string;

const entry = (over: Partial<NetworkLogEntryLike> = {}): NetworkLogEntryLike => ({
  ts: "2026-11-27T10:00:00.000Z",
  kind: "download_complete",
  endpoint: "huggingface.co/org/modelo/m.gguf",
  assetId: "modelo-1",
  bytesExpected: 2048,
  bytesReceived: 2048,
  ...over,
});

describe("C · la tarjeta del registro de red y su buscador", () => {
  it("C1 (R) · contrato: la pestaña security pinta la sección settingsMore.checkSection y bajo ella la tarjeta, que consume la foto del canal nuevo", () => {
    const cardAt = appSource.indexOf("function NetworkLogCard(");
    expect(cardAt).toBeGreaterThanOrEqual(0);
    const card = appSource.slice(cardAt, cardAt + 4000);
    expect(card).toContain("window.nido.networkLog()");
    const sectionAt = appSource.indexOf("settingsMore\", \"checkSection\"");
    expect(sectionAt).toBeGreaterThanOrEqual(0);
    const section = appSource.slice(sectionAt - 400, sectionAt + 400);
    expect(section).toContain('shownTab === "security"');
    expect(section).toContain("<NetworkLogCard");
    expect(section).toContain('data-search-anchor="networkLog settingsMore"');
  });

  it("C2 (R) · la derivación pura convierte la foto en filas: tipo localizado, fecha, destino, bytes y el error solo en la fallida", () => {
    const view = networkLogView(
      [
        entry({ kind: "download_failed", bytesReceived: 512, error: "fetch failed" }),
        entry({ kind: "download_start", bytesReceived: 0 }),
      ],
      2,
      kindLabel("es"),
    );
    expect(view.empty).toBe(false);
    expect(view.rows[0]).toMatchObject({
      kind: "download_failed",
      kindLabel: "Descarga fallida",
      endpoint: "huggingface.co/org/modelo/m.gguf",
      bytesText: "512 B / 2,0 KiB",
      error: "fetch failed",
    });
    expect(view.rows[1].kindLabel).toBe("Descarga iniciada");
    expect(view.rows[1].error).toBeNull();
  });

  it("C3 (R) · sin entradas, la derivación produce el estado vacío y la tarjeta pinta networkLog.empty, sin conteo", () => {
    const view = networkLogView([], 0, kindLabel("es"));
    expect(view).toMatchObject({ empty: true, shown: 0, total: 0, rows: [] });
    const cardAt = appSource.indexOf("function NetworkLogCard(");
    const card = appSource.slice(cardAt, cardAt + 4000);
    expect(card).toContain('N("empty")');
    // El conteo solo se pinta fuera del estado vacío.
    expect(card.indexOf('N("showing")')).toBeGreaterThan(card.indexOf('N("empty")'));
  });

  it("C4 (R) · con más de 30 entradas, la tarjeta muestra 30 y el conteo showing con shown = 30 y el total real", () => {
    const many = Array.from({ length: 35 }, (_, i) => entry({ assetId: `m${i}` }));
    const view = networkLogView(many, 35, kindLabel("es"));
    expect(view.rows.length).toBe(30);
    expect(view.shown).toBe(30);
    expect(view.total).toBe(35);
  });

  it("C5 (R) · el formato de bytes cobra los cortes del móvil: «0 B» en cero, sin decimales en B, uno en KiB y MiB, dos en GiB, con el separador del idioma", () => {
    try {
      expect(formatNetworkBytes(0)).toBe("0 B");
      expect(formatNetworkBytes(-5)).toBe("0 B");
      expect(formatNetworkBytes(512)).toBe("512 B");
      setNumberLang("es");
      expect(formatNetworkBytes(2048)).toBe("2,0 KiB");
      expect(formatNetworkBytes(3 * 1024 * 1024)).toBe("3,0 MiB");
      expect(formatNetworkBytes(2.5 * 1024 * 1024 * 1024)).toBe("2,50 GiB");
      setNumberLang("pt");
      expect(formatNetworkBytes(2048)).toBe("2,0 KiB");
      setNumberLang("en");
      expect(formatNetworkBytes(2048)).toBe("2.0 KiB");
      expect(formatNetworkBytes(2.5 * 1024 * 1024 * 1024)).toBe("2.50 GiB");
    } finally {
      setNumberLang("es");
    }
  });

  it("C6 (R) · el buscador: la propiedad de security gana el espacio networkLog y la clave settingsMore.checkSection; buscar el título de la sección en es, en y pt aterriza en security", () => {
    for (const lang of ["es", "en", "pt"]) {
      const strings = locales[lang];
      const index = buildSettingsSearchIndex(strings);
      const title = strings.settingsMore.checkSection as string;
      expect(settingsSearchMatches(index, "security", title), lang).toBe(true);
      expect(settingsSearchLanding(strings, "security", title), lang).toBe("settingsMore");
    }
  });

  it("C7 (R) · el cuerpo de la letra encuentra la pestaña: «red», «network» y «rede» encuentran security y aterrizan en la tarjeta", () => {
    const words: Record<string, string> = { es: "red", en: "network", pt: "rede" };
    for (const lang of ["es", "en", "pt"]) {
      const index = buildSettingsSearchIndex(locales[lang]);
      expect(settingsSearchMatches(index, "security", words[lang]), lang).toBe(true);
    }
    expect(settingsSearchLanding(locales.es, "security", "red")).toBe("networkLog");
    expect(settingsSearchLanding(locales.en, "security", "network")).toBe("networkLog");
    // En pt, «rede» es palabra completa de la tarjeta
    // del registro de red y solo prefijo de «redefina»
    // en keyStore: con el aterrizaje en dos pasadas de
    // la cura B-2 del bucle (palabra completa primero),
    // aterriza en su tarjeta. La desviación que la
    // tanda D-8 midió y este pin fijaba quedó curada
    // allí; su centinela vive en la batería de la cura
    // (settingsSearchWordLanding, caso R-10).
    expect(settingsSearchLanding(locales.pt, "security", "rede")).toBe("networkLog");
  });

  it("C8 (R) · la tarjeta es de solo lectura: ningún gesto de escritura ni de borrado nace en ella", () => {
    const cardAt = appSource.indexOf("function NetworkLogCard(");
    const card = appSource.slice(cardAt, cardAt + 4000);
    expect(card).not.toMatch(/<button/);
    expect(card).not.toMatch(/networkLog(Clear|Delete|Undo)|actionLogClear|vaultWipe/);
    expect(card).not.toContain("onClick");
  });

  it("C9 (R) · la tarjeta pide su foto al enseñarse la pestaña y al recuperar el foco la ventana, sin sondeo", () => {
    const cardAt = appSource.indexOf("function NetworkLogCard(");
    const card = appSource.slice(cardAt, cardAt + 4000);
    expect(card).toContain('addEventListener("focus"');
    expect(card).toContain("void load()");
    expect(card).not.toMatch(/setInterval/);
  });

  it("C10 (V) · ninguna otra pestaña gana la tarjeta ni su propiedad de búsqueda", () => {
    for (const lang of ["es", "en", "pt"]) {
      const index = buildSettingsSearchIndex(locales[lang]);
      for (const tab of Object.keys(index)) {
        if (tab === "security") continue;
        expect(
          settingsSearchMatches(index, tab, locales[lang].settingsMore.checkSection),
          `${lang}/${tab}`,
        ).toBe(false);
      }
    }
    const occurrences = appSource.split("<NetworkLogCard").length - 1;
    expect(occurrences).toBe(1);
  });

  it("C11 (V) · el índice conserva todas sus entradas anteriores: la propiedad nueva se suma, no sustituye", () => {
    const index = buildSettingsSearchIndex(locales.es);
    // Palabras de la propiedad que security ya tenía antes de D-8.
    expect(settingsSearchMatches(index, "security", "contraseña")).toBe(true);
    expect(settingsSearchMatches(index, "security", "respaldo")).toBe(true);
    // Y las demás pestañas siguen encontrando lo suyo.
    expect(settingsSearchMatches(index, "about", "licencias")).toBe(true);
    expect(settingsSearchMatches(index, "voice", "voz")).toBe(true);
  });

  it("C12 (R) · la derivación pinta una entrada update_check localizada en es, en y pt; con destino lo pinta, y sin destino no pinta línea de destino ni error", () => {
    const labels: Record<string, string> = {
      es: "Comprobación de actualizaciones",
      en: "Update check",
      pt: "Verificação de atualizações",
    };
    for (const lang of ["es", "en", "pt"]) {
      const sinDestino = networkLogView(
        [entry({ kind: "update_check", endpoint: "", assetId: "", bytesExpected: 0, bytesReceived: 0 })],
        1,
        kindLabel(lang),
      );
      expect(sinDestino.rows[0].kindLabel, lang).toBe(labels[lang]);
      expect(sinDestino.rows[0].endpoint, lang).toBeNull();
      expect(sinDestino.rows[0].error, lang).toBeNull();
      expect(sinDestino.rows[0].bytesText, lang).toBe("");
      const conDestino = networkLogView(
        [entry({ kind: "update_check", endpoint: "example.com/nido-updates", assetId: "", bytesExpected: 0, bytesReceived: 0 })],
        1,
        kindLabel(lang),
      );
      expect(conDestino.rows[0].endpoint, lang).toBe("example.com/nido-updates");
    }
  });
});
