/**
 * ARR-P4 · Los paquetes de idioma del principal, perezosos.
 *
 * Lo que cobra, en la forma de la casa (contrato sobre la
 * fuente para el cableado, conducta sobre el módulo del
 * registro):
 *  - Con las prefs en español, tras la instalación el
 *    registro residente es exactamente {es, en} y
 *    `stringsFor` sirve los paquetes reales sin caer en la
 *    degradación (la cuenta de degradación queda en cero).
 *  - El tercer idioma llega con `ensureLocaleLoaded` (el
 *    camino del canal de prefs): el registro pasa a
 *    {es, en, pt} y el paquete servido es el portugués.
 *  - La degradación existe y es la declarada: un idioma no
 *    residente recibe el paquete inglés, y la caída se
 *    cuenta (la espía que los caminos de producción deben
 *    dejar en cero).
 *  - El cableado: services.ts ya no importa los tres JSON
 *    en estático y espera el conjunto residente tras
 *    `loadPrefs`; el canal `nido:prefs-set` espera la carga
 *    del paquete nuevo antes de componer su respuesta.
 *
 * Mordidas: volver a los imports estáticos deja rojo el
 * primer contrato; quitar el `ensureLocaleLoaded` del canal
 * deja rojo el segundo; quitar la espera de la instalación
 * deja rojo el tercero.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import esJson from "../../src/i18n/locales/es.json" with { type: "json" };
import enJson from "../../src/i18n/locales/en.json" with { type: "json" };
import ptJson from "../../src/i18n/locales/pt.json" with { type: "json" };

function read(rel: string): string {
  return readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
}

async function freshBundles() {
  vi.resetModules();
  return import("./localeBundles.ts");
}

describe("el registro perezoso de paquetes (conducta)", () => {
  it("tras la instalación con prefs en español, residentes = {es, en} y cero degradaciones", async () => {
    const b = await freshBundles();
    expect(b.residentLocaleLangs()).toEqual([]);
    await b.loadResidentLocalesFor("es");
    expect(new Set(b.residentLocaleLangs())).toEqual(new Set(["es", "en"]));
    expect(b.residentLocale("es")).toEqual(esJson);
    expect(b.residentLocale("en")).toEqual(enJson);
    expect(b.localeDegradationCount()).toBe(0);
  });

  it("el tercer idioma llega por ensureLocaleLoaded y se sirve entero", async () => {
    const b = await freshBundles();
    await b.loadResidentLocalesFor("es");
    await b.ensureLocaleLoaded("pt");
    expect(new Set(b.residentLocaleLangs())).toEqual(new Set(["es", "en", "pt"]));
    expect(b.residentLocale("pt")).toEqual(ptJson);
    expect(b.localeDegradationCount()).toBe(0);
  });

  it("con las prefs en inglés, el conjunto residente es un solo paquete", async () => {
    const b = await freshBundles();
    await b.loadResidentLocalesFor("en");
    expect(b.residentLocaleLangs()).toEqual(["en"]);
    expect(b.residentLocale("en")).toEqual(enJson);
  });

  it("la degradación declarada: un idioma no residente recibe el inglés, y la caída se cuenta", async () => {
    const b = await freshBundles();
    await b.ensureLocaleLoaded("en");
    expect(b.residentLocale("pt")).toEqual(enJson);
    expect(b.localeDegradationCount()).toBe(1);
  });
});

describe("el cableado de ARR-P4 (contratos sobre la fuente)", () => {
  it("services.ts ya no importa los tres JSON en estático", () => {
    const src = read("./services.ts");
    expect(src).not.toContain('from "../../src/i18n/locales/es.json"');
    expect(src).not.toContain('from "../../src/i18n/locales/en.json"');
    expect(src).not.toContain('from "../../src/i18n/locales/pt.json"');
  });

  it("la instalación espera el conjunto residente tras loadPrefs", () => {
    const src = read("./services.ts");
    const prefsAt = src.indexOf("await loadPrefs();");
    const localesAt = src.indexOf("await loadResidentLocalesFor(prefs.lang);");
    expect(prefsAt).toBeGreaterThan(-1);
    expect(localesAt).toBeGreaterThan(prefsAt);
  });

  it("el canal de prefs espera la carga del paquete nuevo antes de responder con sus textos", () => {
    const src = read("./ipcVault.ts");
    const handlerAt = src.indexOf('handle("nido:prefs-set"');
    expect(handlerAt).toBeGreaterThan(-1);
    const region = src.slice(handlerAt);
    const ensureAt = region.indexOf("await ensureLocaleLoaded(patch.lang);");
    const answerAt = region.indexOf("strings: stringsFor(prefs.lang)");
    expect(ensureAt).toBeGreaterThan(-1);
    expect(answerAt).toBeGreaterThan(ensureAt);
  });

  it("stringsFor sirve desde el registro perezoso", () => {
    const src = read("./turnMaterial.ts");
    expect(src).toContain("return residentLocale(lang);");
  });
});
