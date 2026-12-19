/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * T-UI-C · UI-13 + UI-15 (dos casos) + S-2.
 *
 * UI-13 se cobra contra el módulo puro real
 * (`app/src/App/settingsSearch.ts`) alimentado con
 * los tres locales reales: el índice se construye
 * desde los propios locales, sin lista de palabras
 * escrita a mano, con el plegado y la regla de cada
 * palabra que el móvil ya sirve (su contraste,
 * cobrado en el pre-vuelo §4.1: el móvil NO comparte
 * el defecto; PC adopta su forma). El acuerdo de
 * lista y cuerpo en la vista se cobra como contrato
 * sobre la fuente, la forma de la casa para el
 * renderizador (sin arnés de componentes; el gesto
 * en vivo lo firma RC-UI-C en la pasada final).
 *
 * Los casos:
 *  4. UI-13 · El índice en los tres idiomas: una
 *     palabra del contenido de una pestaña la
 *     encuentra en su idioma («contraseña»,
 *     «permisos», «copia» y sus hermanas), una
 *     palabra que no está en ningún contenido no
 *     encuentra ninguna, y la vista deriva el
 *     cuerpo del filtro (lista y cuerpo nunca
 *     enseñan dos verdades).
 *  5. UI-15 · La voz del aviso de documentos: el
 *     fallo se pinta con la voz de fallo (--danger-text
 *     desde la UI común: el rojo de texto, que de noche
 *     es más claro que el de relleno)
 *     y el éxito con la neutra (--muted).
 *  6. UI-15 · El diagnóstico llano del gestor: la
 *     tarjeta de error de carga enseña el texto
 *     llano y el dato crudo solo tras el gesto de
 *     detalle (<details> con la clave que ya
 *     existe), nunca en la cara.
 *  7. S-2 · El botón de actualizaciones existe en
 *     la tarjeta de versión (Acerca de), llama la
 *     función ya expuesta por el preload y su
 *     letra es la fijada en la prep, ×3.
 *  8. S-2 · La letra del resultado es la honesta
 *     para el estado medido en el paquete real
 *     (ACTO 0 de la tanda: sin `app-update.yml` en
 *     el paquete, la función resuelve
 *     `no-update-source`): la superficie pinta esa
 *     letra para ese estado, ×3, y ninguna clave de
 *     actualizaciones promete un «estás al día».
 *  9–15. UI-10 (UI B) · El aterrizaje del buscador:
 *     el resolvedor por dueño (settingsSearchLanding)
 *     cobra contra los locales reales en los tres
 *     idiomas: el primer dueño en el orden declarado
 *     que contiene cada palabra de la consulta manda
 *     (espacios, prefijos pc: y claves sueltas), y sin
 *     dueño que las contenga todas, null sin divergir
 *     del casado de pestaña.
 *  16–19. H-2 (ronda 17, acto 0 del reempaque) · El
 *     canal de actualizaciones dirime por
 *     disponibilidad: el mapeo de la carcasa leía
 *     `updateInfo.version` (la versión ENCONTRADA)
 *     como si fuera la instalada, así que el día que
 *     haya una versión más nueva el app diría «ya
 *     tienes la última» con el número de la nueva.
 *     La cura dirime en tres ramas por
 *     `isUpdateAvailable`, la rama «checked» toma su
 *     versión de `app.getVersion()`, el nulo resuelve
 *     «check-failed» y la superficie pinta la rama
 *     nueva con su letra firmada ×3
 *     (pcSurface.updatesAvailable). Hoy la rama es
 *     inalcanzable (sin app-update.yml todo resuelve
 *     no-update-source): su plazo lo pone P-1.
 *
 * Nacimiento sin la cura: el módulo del índice no
 * existe y el filtro solo casa títulos de pestaña;
 * la nota de documentos pinta fallo y éxito con la
 * misma voz; el mensaje crudo está en la cara de la
 * tarjeta; no hay botón ni llamador de interfaz
 * para la función expuesta, ni sus claves.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { readAppSource } from "../src/App/appSource.testkit.js";

const readSource = (rel: string) =>
  readFile(path.join(process.cwd(), rel), "utf8");

let appSource = "";
let shellSource = "";
const locales: Record<string, Record<string, unknown>> = {};

beforeAll(async () => {
  appSource = await readAppSource();
  shellSource = await readSource(path.join("app", "electron", "shell.ts"));
  for (const lang of ["es", "en", "pt"]) {
    locales[lang] = JSON.parse(
      await readSource(path.join("src", "i18n", "locales", `${lang}.json`)),
    ) as Record<string, unknown>;
  }
});

const pcSurface = (lang: string): Record<string, string> =>
  locales[lang]["pcSurface"] as Record<string, string>;

const aboutTabWindow = (): string => {
  const i = appSource.indexOf("function AboutTab(");
  expect(i, "AboutTab no encontrada").toBeGreaterThanOrEqual(0);
  return appSource.slice(i, i + 5000);
};

describe("T-UI-C · UI-13, UI-15 y S-2", () => {
  it("caso 4 · UI-13: el índice construido desde los locales encuentra el contenido de cada pestaña en los tres idiomas, y la vista deriva el cuerpo del filtro", async () => {
    const mod = (await import("../src/App/settingsSearch.ts").catch(
      () => null,
    )) as {
      buildSettingsSearchIndex: (
        strings: Record<string, unknown>,
      ) => Record<string, string>;
      settingsSearchMatches: (
        index: Record<string, string>,
        tab: string,
        query: string,
      ) => boolean;
    } | null;
    expect(mod, "el módulo del índice existe").not.toBeNull();
    const { buildSettingsSearchIndex, settingsSearchMatches } = mod!;
    const samples: Record<string, [string, string][]> = {
      es: [
        ["contraseña", "security"],
        ["permisos", "tone"],
        ["copia", "about"],
      ],
      en: [
        ["password", "security"],
        ["permissions", "tone"],
        ["copy", "about"],
      ],
      pt: [
        ["senha", "security"],
        ["permissões", "tone"],
        ["cópia", "about"],
      ],
    };
    const allTabs = [
      "security",
      "tone",
      "models",
      "knowledge",
      "appearance",
      "language",
      "voice",
      "memory",
      "notices",
      "about",
    ];
    for (const lang of ["es", "en", "pt"]) {
      const index = buildSettingsSearchIndex(locales[lang]);
      expect(Object.keys(index).sort(), `índice de ${lang}`).toEqual(
        [...allTabs].sort(),
      );
      for (const [word, tab] of samples[lang]) {
        expect(
          settingsSearchMatches(index, tab, word),
          `«${word}» encuentra ${tab} en ${lang}`,
        ).toBe(true);
      }
      for (const tab of allTabs) {
        expect(
          settingsSearchMatches(index, tab, "qwxyz"),
          `«qwxyz» no encuentra ${tab} en ${lang}`,
        ).toBe(false);
      }
    }
    // El acuerdo de lista y cuerpo en la vista: el
    // cuerpo pinta la pestaña derivada del filtro.
    expect(appSource).toContain("buildSettingsSearchIndex");
    expect(appSource).toContain("shownTab");
  });

  it("caso 5 · UI-15: la nota de documentos pinta el fallo con la voz de fallo y el éxito con la neutra", () => {
    // UI común (2026-12-12): la misma voz por clase, sin estilo suelto;
    // .lib-note-failed pinta --danger-text y .muted pinta --muted.
    expect(appSource).toContain('className={noteFailed ? "lib-note-failed" : "muted"}');
    expect(appSource).toContain("setNoteFailed(true)");
    expect(appSource).toContain("const [noteFailed, setNoteFailed]");
  });

  it("caso 6 · UI-15: la tarjeta de error del gestor deja el dato crudo tras el gesto de detalle, no en la cara", () => {
    expect(appSource).not.toContain(
      '{loadError.message && <p className="mono-box">{loadError.message}</p>}',
    );
    expect(appSource).toContain('<summary>{P("detailTitle")}</summary>');
    expect(appSource).toContain(
      '<p className="mono-box">{loadError.message}</p>',
    );
  });

  it("caso 7 · S-2: el botón de actualizaciones vive en la tarjeta de versión, llama la función expuesta y su letra es la fijada ×3", () => {
    const about = aboutTabWindow();
    expect(about).toContain('P("updatesCheck")');
    expect(about).toContain("window.nido.checkForUpdates()");
    const letters: Record<string, string> = {
      es: "Buscar actualizaciones",
      en: "Check for updates",
      pt: "Procurar atualizações",
    };
    for (const lang of ["es", "en", "pt"]) {
      expect(pcSurface(lang)["updatesCheck"], `botón en ${lang}`).toBe(
        letters[lang],
      );
    }
  });

  it("caso 8 · S-2: la letra del resultado es la del estado medido (no-update-source), ×3, y ninguna clave promete un «estás al día»", () => {
    const about = aboutTabWindow();
    expect(about).toContain('"no-update-source"');
    expect(about).toContain('P("updatesNoSource")');
    const letters: Record<string, string> = {
      es: "Esta instalación no busca actualizaciones sola.",
      en: "This installation does not check for updates on its own.",
      pt: "Esta instalação não procura atualizações por conta própria.",
    };
    for (const lang of ["es", "en", "pt"]) {
      expect(pcSurface(lang)["updatesNoSource"], `resultado en ${lang}`).toBe(
        letters[lang],
      );
      for (const [key, value] of Object.entries(pcSurface(lang))) {
        if (key.startsWith("updates")) {
          expect(
            value,
            `${key} en ${lang} no promete un «estás al día»`,
          ).not.toMatch(/al día|up to date|atualizad/i);
        }
      }
    }
  });
  it("caso 9 · UI-10: «copia» en Seguridad aterriza en la tarjeta de la bóveda (pc:vault), cuya letra pintada la contiene", async () => {
    const mod = (await import("../src/App/settingsSearch.ts").catch(
      () => null,
    )) as {
      settingsSearchLanding: (
        strings: Record<string, unknown>,
        tab: string,
        query: string,
      ) => string | null;
    } | null;
    expect(mod?.settingsSearchLanding, "el resolvedor de aterrizaje existe").toBeTypeOf(
      "function",
    );
    // Re-firma del bucle · huérfanas: «copia» aterrizaba
    // en el espacio backup por la letra del respaldo por
    // fichero del móvil; retirada esa letra, el espacio
    // queda con sus 5 dormidas, que no la traen, y la
    // palabra aterriza en la letra pintada de pc:vault.
    expect(mod!.settingsSearchLanding(locales["es"], "security", "copia")).toBe("pc:vault");
  });

  it("caso 10 · UI-10: «permanentemente» ya no aterriza: su única letra salió con el espacio retirado de la clave («permanentemente» → null)", async () => {
    const mod = (await import("../src/App/settingsSearch.ts").catch(
      () => null,
    )) as {
      settingsSearchLanding: (
        strings: Record<string, unknown>,
        tab: string,
        query: string,
      ) => string | null;
    } | null;
    // Re-firma del bucle · huérfanas: la palabra solo
    // vivía en el texto largo de detención de keyStore,
    // sección retirada entera; sale del índice y ningún
    // dueño la contiene (su casado muere con ella: lo
    // guarda el caso HUE-1).
    expect(
      mod!.settingsSearchLanding(locales["es"], "security", "permanentemente"),
    ).toBeNull();
  });

  it("caso 11 · UI-10: el aterrizaje en inglés («copies» → null, su única letra era el respaldo del móvil)", async () => {
    const mod = (await import("../src/App/settingsSearch.ts").catch(
      () => null,
    )) as {
      settingsSearchLanding: (
        strings: Record<string, unknown>,
        tab: string,
        query: string,
      ) => string | null;
    } | null;
    // Re-firma del bucle · huérfanas: como el caso 10,
    // en inglés: «copies» solo vivía en la letra del
    // respaldo por fichero del móvil, retirada.
    expect(mod!.settingsSearchLanding(locales["en"], "security", "copies")).toBeNull();
  });

  it("caso 12 · UI-10: el aterrizaje en portugués («cópia» → pc:vault)", async () => {
    const mod = (await import("../src/App/settingsSearch.ts").catch(
      () => null,
    )) as {
      settingsSearchLanding: (
        strings: Record<string, unknown>,
        tab: string,
        query: string,
      ) => string | null;
    } | null;
    // Re-firma del bucle · huérfanas: la gemela del
    // caso 9 en portugués.
    expect(mod!.settingsSearchLanding(locales["pt"], "security", "cópia")).toBe(
      "pc:vault",
    );
  });

  it("caso 13 · UI-10: el orden declarado manda entre los dueños que quedan (en idioma gana el primer dueño declarado)", async () => {
    const mod = (await import("../src/App/settingsSearch.ts").catch(
      () => null,
    )) as {
      settingsSearchLanding: (
        strings: Record<string, unknown>,
        tab: string,
        query: string,
      ) => string | null;
    } | null;
    // Re-firma del bucle · huérfanas: «copia» ya solo
    // está en el dueño del prefijo pc:vault (el espacio
    // backup perdió su letra: caso 9). En la pestaña de
    // idioma, el nombre literal «português» vivía en el
    // espacio multilingual, retirado entero, y en el
    // texto extra de la tarjeta, que el resolvedor
    // pliega en el dueño de su primera clave suelta:
    // gana ese dueño, pc:language.
    expect(mod!.settingsSearchLanding(locales["es"], "security", "copia")).toBe("pc:vault");
    expect(mod!.settingsSearchLanding(locales["es"], "language", "português")).toBe(
      "pc:language",
    );
  });

  it("caso 14 · UI-10: sin dueño que contenga cada palabra, el aterrizaje es null y no diverge del casado de pestaña", async () => {
    const mod = (await import("../src/App/settingsSearch.ts").catch(
      () => null,
    )) as {
      buildSettingsSearchIndex: (
        strings: Record<string, unknown>,
      ) => Record<string, string>;
      settingsSearchMatches: (
        index: Record<string, string>,
        tab: string,
        query: string,
      ) => boolean;
      settingsSearchLanding: (
        strings: Record<string, unknown>,
        tab: string,
        query: string,
      ) => string | null;
    } | null;
    // El par firmado es «red bóveda», medido sobre la
    // letra superviviente: «red» aterriza en networkLog
    // y «bóveda» en pc:vault, dos dueños vivos
    // distintos: la pestaña casa (su índice es junto)
    // y ningún dueño solo contiene las dos. (El par
    // original, «proteger generara», murió con el
    // retiro de las huérfanas del bucle: sus dos
    // palabras vivían en secciones retiradas y el
    // casado mismo pasó a falso.)
    const index = mod!.buildSettingsSearchIndex(locales["es"]);
    expect(mod!.settingsSearchMatches(index, "security", "red bóveda")).toBe(true);
    expect(mod!.settingsSearchLanding(locales["es"], "security", "red bóveda")).toBeNull();
    expect(mod!.settingsSearchLanding(locales["es"], "security", "")).toBeNull();
    expect(mod!.settingsSearchLanding(locales["es"], "security", "qwxyz")).toBeNull();
  });

  it("caso 15 · UI-10: las hojas de pcSurface anclan a su prefijo («cambiar» → pc:password)", async () => {
    const mod = (await import("../src/App/settingsSearch.ts").catch(
      () => null,
    )) as {
      settingsSearchLanding: (
        strings: Record<string, unknown>,
        tab: string,
        query: string,
      ) => string | null;
    } | null;
    expect(mod!.settingsSearchLanding(locales["es"], "security", "cambiar")).toBe(
      "pc:password",
    );
  });

  it("caso B-3.1 · bucle B-3: «ocupa» (es) deja de casar la pestaña de modelos al retirarse la letra muerta que la traía", async () => {
    const mod = (await import("../src/App/settingsSearch.ts").catch(
      () => null,
    )) as {
      buildSettingsSearchIndex: (
        strings: Record<string, unknown>,
      ) => Record<string, string>;
      settingsSearchMatches: (
        index: Record<string, string>,
        tab: string,
        query: string,
      ) => boolean;
    } | null;
    expect(mod, "el módulo del índice existe").not.toBeNull();
    // Hoy casa solo por pcSurface.recommendationSize
    // («Ocupa {{gb}} GB al descargarse»), letra que
    // ninguna tarjeta pinta: el censo B-3 la retira y
    // el casado pasa a decir la verdad.
    const index = mod!.buildSettingsSearchIndex(locales["es"]);
    expect(mod!.settingsSearchMatches(index, "models", "ocupa")).toBe(false);
  });

  it("caso B-3.2 · bucle B-3: «takes» (en) deja de casar la pestaña de modelos al retirarse la letra muerta que la traía", async () => {
    const mod = (await import("../src/App/settingsSearch.ts").catch(
      () => null,
    )) as {
      buildSettingsSearchIndex: (
        strings: Record<string, unknown>,
      ) => Record<string, string>;
      settingsSearchMatches: (
        index: Record<string, string>,
        tab: string,
        query: string,
      ) => boolean;
    } | null;
    expect(mod, "el módulo del índice existe").not.toBeNull();
    // Hoy casa solo por pcSurface.recommendationSize
    // («It takes {{gb}} GB when downloaded»).
    const index = mod!.buildSettingsSearchIndex(locales["en"]);
    expect(mod!.settingsSearchMatches(index, "models", "takes")).toBe(false);
  });

  it("caso B-3.3 · bucle B-3: «ocupa» (pt) sigue casando modelos y aterriza en pc:load, por el «ocupado» del texto vivo de error de carga", async () => {
    const mod = (await import("../src/App/settingsSearch.ts").catch(
      () => null,
    )) as {
      buildSettingsSearchIndex: (
        strings: Record<string, unknown>,
      ) => Record<string, string>;
      settingsSearchMatches: (
        index: Record<string, string>,
        tab: string,
        query: string,
      ) => boolean;
      settingsSearchLanding: (
        strings: Record<string, unknown>,
        tab: string,
        query: string,
      ) => string | null;
    } | null;
    expect(mod, "el módulo del buscador existe").not.toBeNull();
    // Verde antes y después de la retirada: fija el
    // camino que sobrevive (loadErrorBody, texto
    // pintado) para que nadie lo «arregle» creyendo
    // que era el residuo.
    const index = mod!.buildSettingsSearchIndex(locales["pt"]);
    expect(mod!.settingsSearchMatches(index, "models", "ocupa")).toBe(true);
    expect(mod!.settingsSearchLanding(locales["pt"], "models", "ocupa")).toBe(
      "pc:load",
    );
  });

  it("caso HUE-1 · bucle · huérfanas: las palabras que solo vivían en la letra retirada ya no encuentran la pestaña de seguridad", async () => {
    const mod = (await import("../src/App/settingsSearch.ts").catch(
      () => null,
    )) as {
      buildSettingsSearchIndex: (
        strings: Record<string, unknown>,
      ) => Record<string, string>;
      settingsSearchMatches: (
        index: Record<string, string>,
        tab: string,
        query: string,
      ) => boolean;
      settingsSearchLanding: (
        strings: Record<string, unknown>,
        tab: string,
        query: string,
      ) => string | null;
    } | null;
    expect(mod, "el módulo del buscador existe").not.toBeNull();
    // «permanentemente» vivía solo en el texto largo
    // de keyStore, «copies» en el respaldo por fichero
    // del móvil y «redefina» en keyStore: letra
    // heredada que ninguna tarjeta de PC pinta. Hoy
    // las tres encuentran security por ella; con el
    // retiro de las huérfanas, ninguna la encuentra
    // ni aterriza en tarjeta alguna.
    const words: Record<string, string> = {
      es: "permanentemente",
      en: "copies",
      pt: "redefina",
    };
    for (const lang of ["es", "en", "pt"]) {
      const index = mod!.buildSettingsSearchIndex(locales[lang]);
      expect(
        mod!.settingsSearchMatches(index, "security", words[lang]),
        `«${words[lang]}» ya no encuentra security en ${lang}`,
      ).toBe(false);
      expect(
        mod!.settingsSearchLanding(locales[lang], "security", words[lang]),
        `«${words[lang]}» no aterriza en ${lang}`,
      ).toBeNull();
    }
  });

  it("caso 16 · H-2: el canal dirime por disponibilidad (update-available con la versión encontrada; checked con la versión de la app)", () => {
    const i = shellSource.indexOf("autoUpdater.checkForUpdates()");
    expect(i, "el lanzamiento de la comprobación").toBeGreaterThanOrEqual(0);
    const block = shellSource.slice(i, i + 1400);
    expect(block).toContain("result.isUpdateAvailable");
    expect(block).toContain('state: "update-available"');
    expect(block).toContain("version: result.updateInfo.version");
    expect(block).toContain('state: "checked"');
    expect(block).toContain("version: app.getVersion()");
    // El mapeo de hoy ya no está: la versión encontrada
    // no se presenta como la instalada.
    expect(shellSource).not.toContain("result?.updateInfo?.version ?? null");
  });

  it("caso 17 · H-2: la superficie pinta la rama update-available antes que la de checked, con la letra firmada ×3", () => {
    const i = appSource.indexOf("const checkUpdates = async () => {");
    expect(i, "checkUpdates en el renderizador").toBeGreaterThanOrEqual(0);
    const win = appSource.slice(i, i + 900);
    const availAt = win.indexOf('r?.state === "update-available"');
    const checkedAt = win.indexOf('r?.state === "checked"');
    expect(availAt).toBeGreaterThanOrEqual(0);
    expect(checkedAt).toBeGreaterThan(availAt);
    expect(win).toContain('fill(P("updatesAvailable"), { version: r.version })');
    const letters: Record<string, string> = {
      es: "Comprobado: hay una versión más nueva de NIDO, la {{version}}. Se descarga desde el repositorio y se instala a mano: la tarjeta del repositorio está en esta misma pestaña.",
      en: "Checked: a newer version of NIDO is available, {{version}}. New versions are downloaded from the repository and installed by hand: the repository card is on this same tab.",
      pt: "Verificado: há uma versão mais recente do NIDO, a {{version}}. As versões novas são baixadas do repositório e instaladas manualmente: o cartão do repositório está nesta mesma aba.",
    };
    for (const lang of ["es", "en", "pt"]) {
      expect(pcSurface(lang)["updatesAvailable"], `letra en ${lang}`).toBe(
        letters[lang],
      );
    }
  });

  it("caso 18 · H-2: la segunda cara muere por construcción (el nulo resuelve check-failed y la única emisión checked lleva la versión de la app)", () => {
    const i = shellSource.indexOf("autoUpdater.checkForUpdates()");
    expect(i).toBeGreaterThanOrEqual(0);
    const block = shellSource.slice(i, i + 1400);
    expect(block).toContain("result == null");
    expect(block).toContain('state: "check-failed"');
    expect(block).not.toContain("?? null");
    const checkedAt = block.indexOf('state: "checked"');
    expect(checkedAt).toBeGreaterThanOrEqual(0);
    expect(block.slice(checkedAt, checkedAt + 120)).toContain("app.getVersion()");
    expect(block.indexOf('state: "checked"', checkedAt + 1)).toBe(-1);
  });

  it("caso 19 · H-2: los estados de siempre no se mueven (sin fuente antes de lanzar; updaterState con las dos banderas en falso y sus dos contadores)", () => {
    const chanAt = shellSource.indexOf("function installUpdateChannel()");
    expect(chanAt).toBeGreaterThanOrEqual(0);
    const chan = shellSource.slice(chanAt, chanAt + 3200);
    const noSourceAt = chan.indexOf("!updateSourceConfigured()");
    const launchAt = chan.indexOf("autoUpdater.checkForUpdates()");
    expect(noSourceAt).toBeGreaterThanOrEqual(0);
    expect(launchAt).toBeGreaterThan(noSourceAt);
    expect(chan).toContain('return {state: "no-update-source"}');
    expect(shellSource).toContain("autoUpdater.autoDownload = false;");
    expect(shellSource).toContain("autoUpdater.autoInstallOnAppQuit = false;");
    // DEP-01: la serie estable de electron-updater no trae la
    // decisión de cabeceras de la alpha; la carcasa no la nombra.
    expect(shellSource).not.toContain("crossOriginHeaders");
    // SP-DEP-PC: la afirmación «sin cabeceras configuradas, ninguna
    // credencial viaja a la fuente» descansa en esta ausencia: la
    // carcasa no fija cabeceras de petición ni añade autenticación
    // al actualizador por ningún camino.
    expect(shellSource).not.toContain("requestHeaders");
    expect(shellSource).not.toContain("addAuthHeader");
    const stAt = shellSource.indexOf("export function updaterState()");
    expect(stAt).toBeGreaterThanOrEqual(0);
    const st = shellSource.slice(stAt, stAt + 400);
    expect(st).toContain("updateChecksRequested");
    expect(st).toContain("updateChecksLaunched");
  });

});
