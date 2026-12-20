/**
 * Los paquetes de idioma del proceso principal, perezosos
 * (ARR-P4, la forma de PC de ARR-M3).
 *
 * Hasta esta cura, services.ts importaba los tres JSON de
 * `src/i18n/locales/` al cargar el módulo: unos 457 KB
 * parseados por Node en cada arranque del proceso, aunque
 * la sesión usa un idioma. Ahora los imports son dinámicos
 * y el registro guarda solo los paquetes YA cargados.
 *
 * El conjunto residente tras la instalación es el idioma
 * de las prefs y el inglés (si coinciden, uno): es el
 * primer momento en que el idioma de la persona se conoce
 * (`loadPrefs`), y la instalación lo espera antes de que
 * ningún consumidor llame a `stringsFor`. El tercer idioma
 * se carga la primera vez que la persona cambia a él: el
 * canal `nido:prefs-set` lo espera con `ensureLocaleLoaded`
 * ANTES de componer su respuesta, de modo que la respuesta
 * ya trae los textos nuevos enteros, como antes.
 *
 * `residentLocale` conserva la firma síncrona de
 * `stringsFor`: para un idioma residente devuelve su
 * paquete; para uno no residente devuelve el paquete
 * inglés (la degradación declarada, el mismo papel que
 * `fallbackLng` hace por clave en el móvil, aquí por
 * paquete). Ningún camino de producción puede llegar a
 * ella, porque los dos únicos productores de un tercer
 * idioma (el arranque con ese idioma en las prefs y el
 * cambio en Ajustes) cargan el paquete antes de servirlo;
 * la batería la espía y exige cero caídas en esos caminos.
 */

export type LocaleLang = "es" | "en" | "pt";

const LOADERS: Record<LocaleLang, () => Promise<Record<string, unknown>>> = {
  es: async () => (await import("../../src/i18n/locales/es.json")).default as Record<string, unknown>,
  en: async () => (await import("../../src/i18n/locales/en.json")).default as Record<string, unknown>,
  pt: async () => (await import("../../src/i18n/locales/pt.json")).default as Record<string, unknown>,
};

const bundles = new Map<LocaleLang, Record<string, unknown>>();
const inFlight = new Map<LocaleLang, Promise<void>>();

/** Cuántas veces `residentLocale` cayó a la degradación. */
let degradationCount = 0;
export function localeDegradationCount(): number {
  return degradationCount;
}

const EMPTY: Record<string, unknown> = {};

/** El paquete de un idioma residente; si no lo es, el inglés. */
export function residentLocale(lang: LocaleLang): Record<string, unknown> {
  const own = bundles.get(lang);
  if (own) return own;
  degradationCount++;
  return bundles.get("en") ?? EMPTY;
}

/** Los idiomas con paquete residente, en orden de carga. */
export function residentLocaleLangs(): LocaleLang[] {
  return [...bundles.keys()];
}

/** Carga y registra el paquete de un idioma, una sola vez. */
export function ensureLocaleLoaded(lang: LocaleLang): Promise<void> {
  if (bundles.has(lang)) return Promise.resolve();
  let pending = inFlight.get(lang);
  if (!pending) {
    pending = LOADERS[lang]()
      .then((bundle) => {
        bundles.set(lang, bundle);
      })
      .finally(() => {
        inFlight.delete(lang);
      });
    inFlight.set(lang, pending);
  }
  return pending;
}

/**
 * El conjunto residente de la instalación: el idioma de
 * las prefs y el inglés. Lo espera `installServices` tras
 * `loadPrefs`, antes de que ningún consumidor sirva textos.
 */
export async function loadResidentLocalesFor(prefsLang: LocaleLang): Promise<void> {
  await Promise.all([ensureLocaleLoaded(prefsLang), ensureLocaleLoaded("en")]);
}
