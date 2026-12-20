/**
 * EV-P3 · La marca de los datos que no se pudieron leer.
 *
 * Contratos sobre la fuente, en la forma de la casa
 * (PREP-EV §10 manda este fichero y estas aserciones):
 *
 *  - services.ts: la lectura de conversations.sealed
 *    discrimina ENOENT (ausencia de verdad, silencio) de
 *    cualquier otro error (lista vacía + lastError
 *    «conversations-read-failed» + marca «unreadable»); la
 *    rama de corrupto asienta la marca «corrupt»; la marca
 *    nace a null en cada carga y onLocked la limpia.
 *  - ipcVault.ts: el DTO del bootstrap sirve `dataNotice`
 *    desde la marca, y null sin sesión.
 *  - App.tsx: la sustitución defensiva de refresh asienta
 *    la marca local, y la tarjeta se pinta condicionada a
 *    la marca con su título, su cuerpo según el valor, el
 *    reintento y el descarte.
 *  - Las tres claves nuevas existen en es/en/pt con los
 *    textos exactos de la especificación.
 *
 * Mordidas: quitar la discriminación ENOENT deja el
 * primer contrato en rojo; quitar el campo del DTO, el
 * segundo; quitar la tarjeta, el tercero.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const services = readFileSync(new URL("./services.ts", import.meta.url), "utf8");
const ipcVault = readFileSync(new URL("./ipcVault.ts", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App/App.tsx", import.meta.url), "utf8");

function region(text: string, from: string, to: string): string {
  const a = text.indexOf(from);
  const b = text.indexOf(to, a);
  expect(a).toBeGreaterThan(-1);
  expect(b).toBeGreaterThan(a);
  return text.slice(a, b);
}

describe("EV-P3 · la marca dataNotice", () => {
  it("la lectura discrimina ENOENT y la rama contraria marca «unreadable» con su registro", () => {
    const load = region(services, "async function loadConversations", "async function borrarInformesDe");
    expect(load).toContain("conversationsDataNotice = null;");
    expect(load).toContain('?.code === "ENOENT"');
    expect(load).toContain('conversationsDataNotice = "unreadable";');
    expect(load).toContain('reason: "conversations-read-failed"');
    // El ENOENT vuelve en silencio: entre la discriminación
    // y la marca no hay registro asentado para la ausencia.
    const enoentAt = load.indexOf('?.code === "ENOENT"');
    const markAt = load.indexOf('conversationsDataNotice = "unreadable";');
    expect(load.slice(enoentAt, markAt)).toContain("return;");
  });

  it("la rama de corrupto asienta la marca «corrupt» junto a su registro de siempre", () => {
    const load = region(services, "async function loadConversations", "async function borrarInformesDe");
    expect(load).toContain('conversationsDataNotice = "corrupt";');
    expect(load).toContain('reason: "conversations-corrupt-quarantined"');
    expect(load.indexOf('conversationsDataNotice = "corrupt";')).toBeLessThan(
      load.indexOf('reason: "conversations-corrupt-quarantined"'),
    );
  });

  it("onLocked limpia la marca con la lista", () => {
    const locked = region(services, "export async function onLocked", "export async function dismantleVaultForSurgery");
    expect(locked).toContain("conversationsDataNotice = null;");
  });

  it("el DTO del bootstrap sirve dataNotice desde la marca, null sin sesión", () => {
    expect(ipcVault).toContain("dataNotice: session ? conversationsDataNotice : null,");
  });

  it("el renderizador: la sustitución asienta la marca local y la tarjeta la pinta con sus claves", () => {
    expect(app).toContain('setLocalDataNotice(dtoMalformed ? "unreadable" : null);');
    expect(app).toContain('(boot.dataNotice ?? localDataNotice) != null && !dataNoticeDismissed');
    expect(app).toContain('P("dataNoticeTitle")');
    expect(app).toContain('"dataNoticeCorrupt" : "dataNoticeUnreadable"');
    expect(app).toContain('P("actionRetry")');
    expect(app).toContain('aria-label={P("toastDismiss")}');
    // El descarte es de la sesión de pantalla: el refresco
    // que trae la marca la vuelve a enseñar.
    expect(app).toContain("if (b.dataNotice || dtoMalformed) setDataNoticeDismissed(false);");
  });

  it("las tres claves existen en es/en/pt con los textos de la especificación", () => {
    for (const lang of ["es", "en", "pt"] as const) {
      const locale = JSON.parse(
        readFileSync(new URL(`../../src/i18n/locales/${lang}.json`, import.meta.url), "utf8"),
      ) as { pcSurface: Record<string, string> };
      const ps = locale.pcSurface;
      expect(ps.dataNoticeTitle).toBe(
        {
          es: "No se pudieron leer tus datos guardados",
          en: "Your saved data could not be read",
          pt: "Não foi possível ler seus dados salvos",
        }[lang],
      );
      expect(ps.dataNoticeUnreadable).toContain(
        { es: "No se ha borrado nada", en: "Nothing was deleted", pt: "Nada foi apagado" }[lang],
      );
      expect(ps.dataNoticeCorrupt).toContain(
        { es: "está dañado", en: "is damaged", pt: "está danificado" }[lang],
      );
    }
  });
});
