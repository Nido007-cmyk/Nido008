/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * platformResidue.test.ts — guarda permanente del residuo de
 * móvil en los textos de PC (censo del residuo, §9; acto 1 del
 * bloque de piezas sueltas, forma A del catálogo).
 *
 * La clase: todo texto visible o alcanzable por la persona en
 * la app de PC que nombra el móvil, la tableta, el teléfono o
 * Android COMO SI la app fuera esa, o que describe conducta de
 * la app móvil en vez de la de PC. En PC, desde la computadora
 * no se llama ni se envía SMS ni hoy ni en ninguna etapa: la
 * app enseña el número guardado para que la persona marque
 * desde su teléfono. Esta batería vigila que esa clase no
 * vuelva, con cuatro cobros:
 *
 * 1. Superficie limpia: cero términos de la clase en las
 *    secciones y claves que el renderizador consume (la lista
 *    del censo §0.2), en los tres idiomas, con las claves
 *    legítimas por diseño exentas por su nombre.
 * 2. Identidad: los tres asientos del clúster B (la línea del
 *    prompt, NIDO_IDENTITY y la respuesta enlatada) dicen
 *    computadora en su frase de identidad, y ningún asiento
 *    en código de src/agent/loop/ ni src/constants/ afirma
 *    que NIDO vive en un teléfono.
 * 3. Listas firmadas: toda clave de locales con un término de
 *    la clase pertenece a la lista dormida (con su etapa) o a
 *    la lista legítima por diseño; una clave nueva con
 *    residuo que no esté en ninguna falla el día que aterriza.
 * 4. Sin marcador en código servido: ninguna tabla de
 *    confirmación ni de resultados contiene «marcador»,
 *    «dialer» ni «discador» como acción de la app. Tras la
 *    forma A su objeto son las tablas que quedan (la de
 *    reserva de handlers.ts y confirmText.ts), como alambre
 *    de disparo: si las palabras vuelven, la batería falla
 *    ese día.
 *
 * El matcher está calibrado contra el censo con sus
 * artefactos nombrados: términos con frontera de palabra
 * (así «microphone» no caza «phone») y las siglas SMS/SIM
 * solo en mayúsculas (así el «Sim» portugués, sí, no caza, y
 * la lista de esquemas «https, tel, sms, mailto», en
 * minúsculas, tampoco; el ejemplo que fijó esta calibración
 * fue agentConfirm.openAppRejected, clave retirada por la
 * cura O-1 al salir open_app del catálogo de PC).
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import en from "./locales/en.json" with { type: "json" };
import es from "./locales/es.json" with { type: "json" };
import pt from "./locales/pt.json" with { type: "json" };

const locales = { es, en, pt } as const;
type Lang = keyof typeof locales;

/** Aplana un local a rutas con su valor (los arrays por índice). */
function flat(obj: unknown, path = "", out = new Map<string, string>()): Map<string, string> {
  if (obj !== null && typeof obj === "object") {
    if (Array.isArray(obj)) {
      obj.forEach((v, i) => flat(v, `${path}[${i}]`, out));
    } else {
      for (const [k, v] of Object.entries(obj)) flat(v, path ? `${path}.${k}` : k, out);
    }
  } else if (typeof obj === "string") {
    out.set(path, obj);
  }
  return out;
}

const WORD_TERMS = [
  "mobile", "android", "smartphone", "tablet", "phone",
  "teléfono", "telefónica", "móvil", "celular", "tableta",
  "telefone", "telemóvel", "keystore", "marcador", "discador",
  "dialer", "táctil", "touchscreen",
];
const termCI = new RegExp(`\\b(?:${WORD_TERMS.join("|")})\\b|modo avión`, "i");
const termCS = /\b(?:SMS|SIM)\b/;
const hasTerm = (v: string): boolean => termCI.test(v) || termCS.test(v);

/**
 * La lista dormida firmada: claves con residuo que se quedan
 * porque una etapa nombrada las heredará, y cuya apertura las
 * retira o reescribe (su quite se cobra en el ACTO 0 de cada
 * etapa). Ninguna entrada sin etapa ni pieza.
 */
const DORMANT: Record<string, string> = {
  // Nota de sucesión (2026-11-29, bucle · huérfanas):
  // las 5 de voz de E9 que esta lista nombraba
  // (voiceSettings.engineOnDevice, onDeviceOnlyValue,
  // onDeviceOnlyLabel, onlineOnlyNote y
  // voiceInputAlert.onlineOnlyMessage) ya no existían
  // en los locales: el asiento E9 de voz queda vacío
  // y cobrado, y cuando E9 abra, su letra nacerá con
  // su superficie y su asiento será el de su tanda.
  // El cobro 5 de esta batería guarda desde entonces
  // que toda clave nombrada aquí existe.
  // E11 (respaldo): sus textos nacen con O-1 en esa tanda.
  // (backup.errors.noDeviceKey, backup.restoreWithKeyTitle
  // y backup.restoreWithKeyBody salieron de esta lista en
  // E13: decidida D-1 por la rama (a), las 4 claves de la
  // vía de clave pegada retiraron de los locales sin
  // cablearse, con sede en la tanda del canal
  // PREP-CANAL-D1A, cuya letra nace nueva en pcSurface.)
  // E7/E8 (tareas y avisos): su superficie escribe su letra al construirse.
  // (exactAlarm.off y las dos de dailySummary salieron de
  // esta lista en E13: su letra retiró con la apertura de
  // la letra muerta, así que ya no hay clave que guardar.)
  "scheduledTasks.body": "E7/E8",
  // (agentConfirm.pairInvalidChoice salió de esta lista en la
  // segunda auditoría, unidad F-19 (C-12): su letra dejó de
  // nombrar el teléfono como el marco («otro dispositivo» /
  // «another device» / «outro dispositivo») en los tres locales
  // y en su asiento gemelo en código, así que ya no hay residuo
  // que guardar.)
};

/**
 * La lista legítima por diseño: rutas del clúster D del censo.
 * Traen un término de la clase y se quedan, porque hablan del
 * teléfono como el otro aparato de la persona o como objeto
 * del mundo, no como esta app.
 */
const LEGITIMATE: Record<string, string> = {
  // La tarjeta cruzada del Acerca de: anuncia la app de Android como otro producto.
  "aboutScreen.mobileTitle": "tarjeta cruzada del Acerca de",
  "aboutScreen.mobileBody": "tarjeta cruzada del Acerca de",
  "aboutScreen.mobileOpen": "tarjeta cruzada del Acerca de",
  // La comparación honesta de la propia guía de PC.
  "guide.modules[0].lessons[0].tip": "la guía compara PC con una tableta",
  // La lección de emergencias declara la conducta sellada de PC.
  "guide.modules[2].lessons[0].what": "la lección de emergencias declara la conducta sellada",
  // AJ-1: el paso nuevo de la lección (elegir el país en la
  // propia sección) corre el paso de la conducta sellada del
  // índice 3 al 4: el mismo texto, con la misma causa.
  "guide.modules[2].lessons[0].steps[4]": "la lección de emergencias declara la conducta sellada",
  // AJ-1: la línea de la tarjeta de emergencias declara la
  // misma conducta sellada (la computadora enseña el número;
  // se marca desde el teléfono de la persona).
  "pcSurface.emergencyDialFromPhone": "la tarjeta de emergencias declara la conducta sellada",
  // Ronda 11 (H-5): la tarjeta del estado degradado de la
  // sección de Emergencia declara la misma conducta: si es
  // urgente, se llama desde el teléfono de la persona.
  "emergency.unavailableBody": "la tarjeta del estado degradado declara la conducta sellada",
  // E7 (paso 6): la lección de la Agenda declara la honestidad
  // de PC (H-1): en este PC no se llama; el teléfono de la
  // persona es el aparato desde el que se marca.
  "guide.modules[1].lessons[2].what": "la lección de la Agenda declara la honestidad de PC (H-1)",
  "guide.modules[1].lessons[2].steps[3]": "la lección de la Agenda declara la honestidad de PC (H-1)",
  // La etiqueta del campo de la ficha: el teléfono de la
  // persona guardado en su ficha, no esta app.
  "agenda.fieldPhone": "la etiqueta del teléfono de la ficha",
  // Auditoría de paridad (PA19): el aviso de que el fichero
  // elegido es un respaldo del móvil, que solo se restaura allí;
  // habla del teléfono como el otro aparato de la persona.
  "pcSurface.vaultRestoreFromPhone": "el aviso del respaldo del móvil (PA19)",
};

/**
 * La variedad saliente del español de PC (IDIOMA-01, tanda de
 * idioma del 2026-12-19): la mezcla peninsular que el censo de
 * PREP-IDIOMA contó en 74 claves y 93 ocurrencias («fichero»,
 * el imperativo «pulsa» y el «toca» de clic contado con el
 * verbo del móvil). La variedad que queda es la americana
 * uniforme de la casa: «archivo», «haz clic en» para el ratón
 * y «Presiona» para la tecla. El cobro 6 vigila que la clase
 * no vuelva a ninguna cadena del español, consumida o no: la
 * letra nueva (la guía-verdad que aterriza tras esta tanda)
 * nace ya en la variedad unificada y esta guarda la cobra el
 * mismo día si entra con la saliente.
 *
 * La lista legítima de la variedad nace vacía a propósito:
 * las formas defendidas del censo (el gesto «mantén pulsado»
 * del móvil) no existen en el español de PC, cuyo censo tras
 * la cura es cero entero; si un día una cadena las necesita,
 * su entrada aquí nombra su causa, como las demás listas.
 */
const VARIETY_OUT = /fichero|\bpuls\w*|\btoca\b|\btocas\b/i;
const VARIETY_LEGITIMATE: Record<string, string> = {};

/** Las claves del Acerca de que el renderizador consume (lista cerrada, App.tsx). */
const ABOUT_CONSUMED = [
  "developmentBaseLabel", "developmentBody", "developmentCopied", "developmentCopy",
  "developmentSolanaLabel", "developmentTitle", "guideLink", "heroSubtitle",
  "licensesBody", "licensesTitle", "mobileBody", "mobileOpen", "mobileTitle",
  "repoBody", "repoTitle", "reportBody", "reportCopied", "reportCopy",
  "reportOpen", "reportTitle", "versionBadge",
];

/** ¿La ruta la consume el renderizador? (censo §0.2, por sección y clave). */
function isConsumed(route: string): boolean {
  if (route.startsWith("pcSurface.")) return true;
  if (["drawer.newChat", "drawer.recentSessions", "drawer.deleteConfirm"].includes(route)) return true;
  if (route === "drawerFooterStats.lastQuery") return true;
  if (route === "chatScreen.inputPlaceholder") return true;
  if (route === "personalitySettings.title") return true;
  if (/^personalities\.[^.]+\.(label|description)$/.test(route)) return true;
  if (route.startsWith("library.")) return true;
  if (route.startsWith("memorySettings.")) return true;
  if (route.startsWith("aboutScreen.") && ABOUT_CONSUMED.includes(route.slice("aboutScreen.".length))) return true;
  if (route.startsWith("guide.")) return true;
  return false;
}

const srcPath = (rel: string) => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const readSrc = (rel: string) => readFileSync(srcPath(rel), "utf8");

describe("guarda del residuo de móvil en PC (censo §9)", () => {
  // Cobro 1 · Superficie limpia, una pasada por idioma.
  for (const lang of Object.keys(locales) as Lang[]) {
    it(`cobro 1 · superficie limpia (${lang}): cero términos de la clase en lo que el renderizador consume`, () => {
      const bad: string[] = [];
      for (const [route, value] of flat(locales[lang])) {
        if (route in LEGITIMATE) continue;
        if (isConsumed(route) && hasTerm(value)) bad.push(route);
      }
      expect(bad, `rutas consumidas con residuo en ${lang}`).toEqual([]);
    });
  }

  // Cobro 3 · Listas firmadas, una pasada por idioma.
  for (const lang of Object.keys(locales) as Lang[]) {
    it(`cobro 3 · listas firmadas (${lang}): toda clave con término está en la lista dormida o en la legítima`, () => {
      const bad: string[] = [];
      for (const [route, value] of flat(locales[lang])) {
        if (hasTerm(value) && !(route in DORMANT) && !(route in LEGITIMATE)) bad.push(route);
      }
      expect(bad, `claves con residuo fuera de las listas firmadas en ${lang}`).toEqual([]);
    });
  }

  // Cobro 5 · La lista dormida solo nombra claves que
  // existen (bucle · huérfanas): una entrada dormida
  // cuyo quite ya ocurrió, o cuya clave salió sin
  // salir de la lista, es un asiento vacío que ningún
  // otro cobro anuncia. Nació en rojo sobre las 5 de
  // voz de E9, que ya no existían en los locales.
  it("cobro 5 · toda clave nombrada en la lista dormida existe en los tres locales", () => {
    for (const lang of Object.keys(locales) as Lang[]) {
      const routes = new Set([...flat(locales[lang])].map(([route]) => route));
      for (const route of Object.keys(DORMANT)) {
        expect(routes.has(route), `${route} nombrada en DORMANT existe en ${lang}`).toBe(true);
      }
    }
  });

  // Cobro 6 · Variedad (IDIOMA-01): ninguna cadena del
  // español trae la variedad saliente fuera de su lista
  // legítima firmada. Corre sobre el local entero, no solo
  // sobre lo consumido: la clase es de letra, y una clave
  // dormida con «fichero» es la misma mezcla esperando su
  // superficie.
  it("cobro 6 · variedad (IDIOMA-01): cero «fichero», «pulsa» y «toca» de clic en el español entero", () => {
    const bad: string[] = [];
    for (const [route, value] of flat(locales.es)) {
      if (route in VARIETY_LEGITIMATE) continue;
      if (VARIETY_OUT.test(value)) bad.push(route);
    }
    expect(bad, "claves del español con la variedad saliente").toEqual([]);
  });

  // Cobro 2 · Identidad, un caso por asiento y el barrido de la afirmación.
  it("cobro 2 · la línea de identidad del prompt dice computadora en los tres idiomas", () => {
    const src = readSrc("agent/loop/agentLoop.ts");
    expect(src).toContain("on the user's computer");
    expect(src).toContain("en la computadora del usuario");
    expect(src).toContain("no computador do usuário");
    expect(src).not.toContain("on the user's phone");
    expect(src).not.toContain("en el teléfono del usuario");
    expect(src).not.toContain("no telefone do usuário");
  });

  it("cobro 2 · NIDO_IDENTITY dice computadora y no teléfono", () => {
    const src = readSrc("constants/personalities.ts");
    expect(src).toContain("on the user's computer");
    expect(src).not.toContain("on the user's phone");
  });

  it("cobro 2 · la respuesta enlatada de identidad dice computadora en los tres idiomas", () => {
    const src = readSrc("agent/loop/cannedResponses.ts");
    expect(src).toContain("Vivo en tu computadora");
    expect(src).toContain("I live on your computer");
    expect(src).toContain("Moro no seu computador");
    expect(src).not.toContain("Vivo en tu teléfono");
    expect(src).not.toContain("I live on your phone");
    expect(src).not.toContain("Moro no seu telefone");
  });

  it("cobro 2 · ningún asiento en código del loop ni de constants afirma que NIDO vive en un teléfono", () => {
    const claim = /en tu teléfono|on your phone|no seu telefone|teléfono del usuario|user's phone|telefone do usuário/i;
    const bad: string[] = [];
    for (const dir of ["agent/loop", "constants"]) {
      for (const name of readdirSync(srcPath(dir))) {
        if (!name.endsWith(".ts") || name.endsWith(".test.ts")) continue;
        const src = readFileSync(srcPath(`${dir}/${name}`), "utf8");
        if (claim.test(src)) bad.push(`${dir}/${name}`);
      }
    }
    expect(bad, "ficheros con la afirmación de identidad en un teléfono").toEqual([]);
  });

  // Cobro 4 · Sin marcador en las tablas servidas que quedan.
  it("cobro 4 · ninguna tabla de confirmación ni de resultados nombra el marcador como acción de la app", () => {
    const bad: string[] = [];
    for (const rel of ["agent/tools/handlers.ts", "agent/policy/confirmText.ts"]) {
      if (/marcador|dialer|discador/i.test(readSrc(rel))) bad.push(rel);
    }
    expect(bad, "ficheros con marcador/dialer/discador en sus tablas").toEqual([]);
  });

  // Ronda 12 · H-3: la letra de la guía no presupone lo que la
  // primera instalación no tiene. El paquete sale con cero
  // paquetes de conocimiento y sin modelo de búsqueda hasta
  // que la persona los descarga: las dos lecciones del módulo
  // de conocimiento que hablan de ellos nombran la descarga y
  // los requisitos, en los tres idiomas, por marcadores de
  // cada idioma (no por cadena entera: la prosa puede
  // respirar sin perder la verdad que se cobra).
  const lesson = (lang: Lang, id: string): Record<string, unknown> => {
    const guide = locales[lang].guide as unknown as {
      modules: { lessons: Record<string, unknown>[] }[];
    };
    for (const m of guide.modules) {
      const found = m.lessons.find((l) => l.id === id);
      if (found) return found;
    }
    throw new Error(`la lección ${id} existe en ${lang}`);
  };

  it("ronda 12 · H-3: «preguntar-sin-internet» nombra la descarga y la lección que la enseña, en los tres locales", () => {
    const markers: Record<Lang, string[]> = {
      es: ["La primera instalación no trae ninguno", "se descargan"],
      en: ["The first installation ships with none", "packs are downloaded"],
      pt: ["A primeira instalação não traz nenhum", "são baixados"],
    };
    for (const lang of Object.keys(locales) as Lang[]) {
      const what = String(lesson(lang, "preguntar-sin-internet").what ?? "");
      for (const marker of markers[lang]) {
        expect(what, `${lang}: el what nombra «${marker}»`).toContain(marker);
      }
      // La remisión cita el título real de la lección de
      // paquetes en el idioma propio, cobrado del local.
      const title = String(lesson(lang, "paquetes-y-salvora").title ?? "");
      expect(title.length, `${lang}: la lección de paquetes tiene título`).toBeGreaterThan(0);
      expect(what, `${lang}: el what cita el título de su propio idioma`).toContain(title);
    }
  });

  it("ronda 12 · H-3: «busqueda-en-espanol-y-portugues» nombra sus dos requisitos y el tip condiciona la traducción, en los tres locales", () => {
    const whatMarkers: Record<Lang, string[]> = {
      es: ["necesita su modelo de búsqueda", "sin guías o sin ese modelo"],
      en: ["needs its search model", "with no guides or no such model"],
      pt: ["precisa do seu modelo de busca", "sem guias ou sem esse modelo"],
    };
    const tipMarkers: Record<Lang, string> = {
      es: "cuando la búsqueda multilingüe está instalada",
      en: "once multilingual search is installed",
      pt: "quando a busca multilíngue está instalada",
    };
    for (const lang of Object.keys(locales) as Lang[]) {
      const found = lesson(lang, "busqueda-en-espanol-y-portugues");
      const what = String(found.what ?? "");
      const tip = String(found.tip ?? "");
      for (const marker of whatMarkers[lang]) {
        expect(what, `${lang}: el what nombra «${marker}»`).toContain(marker);
      }
      expect(tip, `${lang}: el tip condiciona la traducción`).toContain(tipMarkers[lang]);
    }
  });
});
