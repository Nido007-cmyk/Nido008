/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La frescura de la foto tras mover un paquete
 * (el hallazgo del bloque 5 de la segunda
 * auditoría, §B-407).
 *
 * La medición: en la sesión en que NIDO Local se
 * instala por la vía real, la vista de Emergencia
 * seguía enseñando la foto del bootstrap de
 * arranque (sin países, sin selector), porque
 * ninguna vista refresca esa foto al moverse un
 * paquete: el principal la recalcula en cada
 * `bootstrap()`, pero el renderizador solo
 * refresca al montar, al bloquearse la bóveda y
 * tras `settingsSet`/`prefsSet`. La cura pone el
 * refresco de la raíz en el gesto que mueve el
 * hecho: `PacksTab` recibe `refresh` de
 * `SettingsView` y lo cobra tras instalar,
 * importar y quitar con éxito. Es la clase de
 * frescura que B-4 curó para la tarjeta de
 * Biblioteca derivando al entrar por su canal.
 *
 * La forma es la de la casa para las superficies
 * sin arnés de componentes (contratos sobre la
 * fuente, con su fragilidad declarada: cobran la
 * cadena, no el gesto en vivo; el gesto lo firma
 * la pasada de superficie sobre el paquete final,
 * con su sede nombrada en §B-407).
 *
 * Los casos:
 *  1. `SettingsView` pasa su `refresh` a
 *     `PacksTab` en el render de la pestaña de
 *     conocimiento.
 *  2. `PacksTab` declara el prop `refresh` con
 *     su tipo.
 *  3. El gesto de instalar cobra el refresco
 *     tras el éxito (`r.ok`) de `packInstall`.
 *  4. El gesto de quitar cobra el refresco tras
 *     el éxito (`r.ok`) de `packRemove`.
 *  5. La importación cobra el refresco cuando el
 *     desenlace es `imported`.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const appSrc = readFileSync(
  path.join(process.cwd(), "app", "src", "App", "App.tsx"),
  "utf8",
);

/** La rebanada de PacksTab entera: los gestos se buscan dentro de ella. */
const packsTabSrc = (() => {
  const from = appSrc.indexOf("function PacksTab");
  const to = appSrc.indexOf("function ModelsView", from);
  return from === -1 ? "" : appSrc.slice(from, to === -1 ? undefined : to);
})();

/** El cuerpo de una función, de su firma a la siguiente del mismo nivel. */
function bodyOf(signature: string, next: string): string {
  const from = packsTabSrc.indexOf(signature);
  if (from === -1) return "";
  const to = packsTabSrc.indexOf(next, from + signature.length);
  return packsTabSrc.slice(from, to === -1 ? undefined : to);
}

describe("La frescura de la foto tras mover un paquete (bloque 5)", () => {
  it("1 · SettingsView pasa su refresh a PacksTab", () => {
    expect(appSrc).toContain("<PacksTab boot={boot} refresh={refresh} />");
  });

  it("2 · PacksTab declara el prop refresh con su tipo", () => {
    expect(appSrc).toContain(
      "function PacksTab({ boot, refresh }: { boot: Boot; refresh: () => Promise<void> })",
    );
  });

  it("3 · instalar cobra el refresco tras el éxito", () => {
    const body = bodyOf("const install = async", "const importFromPath");
    expect(body).toContain("window.nido.packInstall(row.key)");
    expect(body).toContain("if (r.ok) await refresh();");
  });

  it("4 · quitar cobra el refresco tras el éxito", () => {
    const body = bodyOf("const remove = async", "return (");
    expect(body).toContain("window.nido.packRemove(row.key)");
    expect(body).toContain("if (r.ok) await refresh();");
  });

  it("5 · importar cobra el refresco cuando el paquete entra", () => {
    const body = bodyOf("const importFromPath", "const importFromFile");
    expect(body).toContain('if (o.status === "imported")');
    expect(body).toContain("await refresh();");
  });
});
