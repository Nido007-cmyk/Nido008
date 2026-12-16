/**
 * settingsSearch — el índice del buscador de Ajustes
 * (T-UI-C, UI-13).
 *
 * El defecto cobrado: el filtro de la vista casaba
 * solo el título de cada pestaña, así que buscar
 * «contraseña» no encontraba la Seguridad aunque la
 * pestaña entera habla de ella. El móvil no comparte
 * el defecto (pre-vuelo de la tanda, §4.1): su
 * buscador casa la consulta contra el título de la
 * sección y los títulos de las filas y tarjetas que
 * contiene, plegando mayúsculas y acentos y exigiendo
 * cada palabra de la consulta. PC adopta esa forma.
 *
 * El índice se construye desde los propios locales:
 * los valores salen de las hojas de los espacios y
 * claves que cada pestaña pinta (la propiedad por
 * pestaña se declara una sola vez, aquí, junto a la
 * lista de pestañas), nunca de una lista de palabras
 * escrita a mano. Si una pestaña gana una tarjeta,
 * su espacio o su prefijo entra en su declaración y
 * el índice lo cobra en los tres idiomas a la vez,
 * porque los locales son la única fuente.
 */

export const SETTINGS_SEARCH_TABS = [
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
] as const;

export type SettingsSearchTab = (typeof SETTINGS_SEARCH_TABS)[number];

interface TabOwnership {
  /** Espacios enteros de los locales que la pestaña pinta. */
  spaces: string[];
  /** Prefijos de claves de `pcSurface` que la pestaña pinta. */
  pcPrefixes: string[];
  /** Claves sueltas de `pcSurface` que la pestaña pinta. */
  pcKeys: string[];
  /** Títulos que la vista pinta como literales (los nombres de idioma). */
  extraText: string[];
  /** Espacios enteros que se miran después de todo lo anterior. */
  trailingSpaces?: string[];
}

const OWNERSHIP: Record<SettingsSearchTab, TabOwnership> = {
  security: {
    // D-8: la tarjeta del registro de red vive en esta
    // pestaña: gana el espacio entero `networkLog` y el
    // espacio `settingsMore`, que trae una sola clave, el
    // título de su sección (`checkSection`), así que la
    // clave suelta entra con su espacio y nada más entra
    // con ella (cobrado en el ACTO 0 de la tanda).
    // Herencia C-1 completada (unidad 25 del circuito):
    // la sección `backup` de los locales salió por el
    // acto 0 de E11 (letra del respaldo del móvil que
    // ningún código de PC leía); su asiento sale de esta
    // declaración en la misma cura, porque un espacio
    // retirado no puede seguir declarado como pintado.
    // La tarjeta de respaldo de esta pestaña pinta su
    // letra de `pcSurface` (prefijo `vault`, dueño
    // `pc:vault`), que es donde su búsqueda aterriza.
    // A-1 (Mensajes NIDO reales en PC): `keyStore` vuelve a
    // los locales como letra de los errores de cierre de las
    // claves P2P, que ninguna tarjeta de esta pestaña pinta;
    // su espacio sale de la búsqueda para que sus palabras
    // («could», «here», «chave»…) no le roben el aterrizaje
    // a la tarjeta que sí las enseña.
    spaces: ["vault", "keyRecovery", "securityStatus", "networkLog", "settingsMore"],
    pcPrefixes: ["vault", "security", "password"],
    pcKeys: [],
    extraText: [],
    // La API local: su tarjeta pinta el espacio entero
    // `pcLocalApi` (los textos de su tarjeta de confirmación
    // viven aparte, en `pcLocalApiConfirm`, porque esta
    // pestaña no los pinta). Va detrás de las demás tarjetas:
    // la tarjeta nueva no le quita a ninguna vieja las
    // palabras que ya aterrizaban en ella («cambiar», «copiar»).
    trailingSpaces: ["pcLocalApi"],
  },
  tone: {
    spaces: ["personalitySettings", "personalities", "agentPermissions"],
    pcPrefixes: [],
    pcKeys: ["toneCustomLabel", "toneCustomPlaceholder", "toneCustomSave"],
    extraText: [],
    // Las herramientas MCP (pieza 7): su tarjeta, detrás de la
    // de permisos del agente, pinta el espacio entero `pcMcp`
    // (los textos de la confirmación de cada llamada viven
    // aparte, en `pcMcpConfirm`, porque esta pestaña no los
    // pinta). Va detrás de las demás tarjetas: la nueva no les
    // quita las palabras que ya aterrizaban en ellas.
    trailingSpaces: ["pcMcp"],
  },
  models: {
    spaces: ["modelLoadErrorCard", "catalogItemCard", "ramBudget"],
    pcPrefixes: ["model", "measured", "load", "recommendation", "machine"],
    pcKeys: [],
    extraText: [],
  },
  knowledge: {
    spaces: ["knowledgeBaseScreen", "personalDocumentsManager", "packImport", "library", "guideLibrary"],
    pcPrefixes: ["packs", "pack", "docs", "lib"],
    pcKeys: [],
    extraText: [],
  },
  appearance: {
    spaces: ["interfaceSettings", "themeSelector"],
    pcPrefixes: ["font"],
    pcKeys: ["appearance", "sendWithEnter", "sendWithEnterHint", "themeSystem", "themeDaylight", "themeNight"],
    extraText: [],
  },
  language: {
    spaces: ["multilingual"],
    pcPrefixes: [],
    pcKeys: ["language"],
    extraText: ["Español", "English", "Português"],
  },
  voice: {
    spaces: ["voiceSettings", "voiceInputAlert"],
    pcPrefixes: [],
    pcKeys: [],
    extraText: [],
  },
  memory: {
    spaces: ["memoryManager", "memorySettings"],
    pcPrefixes: ["memory"],
    pcKeys: [],
    extraText: [],
  },
  notices: {
    spaces: ["noticesSettings", "noticesView", "noticesDispatch", "noticesResidentCard"],
    pcPrefixes: [],
    pcKeys: [],
    extraText: [],
  },
  about: {
    spaces: ["aboutScreen", "licenses"],
    pcPrefixes: [],
    pcKeys: ["about", "licensesOpenNote"],
    extraText: [],
  },
};

/** El plegado del móvil: minúsculas y sin acentos. */
export function foldSettingsSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

const collectLeaves = (node: unknown, out: string[]): void => {
  if (typeof node === "string") {
    out.push(node);
  } else if (Array.isArray(node)) {
    for (const item of node) collectLeaves(item, out);
  } else if (node !== null && typeof node === "object") {
    for (const value of Object.values(node as Record<string, unknown>)) {
      collectLeaves(value, out);
    }
  }
};

/**
 * Construye el índice: por pestaña, el texto plegado
 * de todo lo que pinta, leído de los locales que la
 * vista recibió.
 */
export function buildSettingsSearchIndex(
  strings: Record<string, unknown>,
): Record<SettingsSearchTab, string> {
  const pcSurface = (strings["pcSurface"] ?? {}) as Record<string, unknown>;
  const index = {} as Record<SettingsSearchTab, string>;
  for (const tab of SETTINGS_SEARCH_TABS) {
    const own = OWNERSHIP[tab];
    const leaves: string[] = [...own.extraText];
    for (const space of [...own.spaces, ...(own.trailingSpaces ?? [])]) collectLeaves(strings[space], leaves);
    for (const [key, value] of Object.entries(pcSurface)) {
      if (
        own.pcKeys.includes(key) ||
        own.pcPrefixes.some((prefix) => key.startsWith(prefix))
      ) {
        collectLeaves(value, leaves);
      }
    }
    index[tab] = foldSettingsSearchText(leaves.join(" "));
  }
  return index;
}

/**
 * La regla del móvil: cada palabra de la consulta
 * tiene que estar en el contenido de la pestaña.
 */
export function settingsSearchMatches(
  index: Record<string, string>,
  tab: string,
  query: string,
): boolean {
  const haystack = index[tab];
  if (haystack === undefined) return false;
  const words = foldSettingsSearchText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  return words.every((word) => haystack.includes(word));
}

/**
 * Bucle B-2: la noción de palabra completa que el
 * casado por subcadena no tiene. Un token es una
 * corrida maximal de letras o dígitos Unicode
 * sobre el texto ya plegado; todo lo demás
 * (espacios, puntuación, guiones, el guion bajo)
 * es frontera. La definición es la que la sonda
 * de la medición validó contra el censo entero
 * de colisiones: ninguna otra tokenización está
 * autorizada sin re-correr aquella validación.
 */
const SETTINGS_SEARCH_TOKEN_RE = /[\p{L}\p{N}]+/gu;

function settingsSearchTokens(foldedText: string): string[] {
  return foldedText.match(SETTINGS_SEARCH_TOKEN_RE) ?? [];
}

/**
 * Bucle B-2: el casado por palabra completa contra
 * el índice de una pestaña. La derivación de la
 * vista lo usa para preferir, entre las pestañas
 * que casan por subcadena, la primera que contiene
 * la consulta como palabra entera: así la primitiva
 * de subcadena ya no roba el cuerpo hacia una
 * pestaña que solo contiene la palabra dentro de
 * otra. El casado de la lista (settingsSearchMatches)
 * no se toca: sigue enseñando toda pestaña que casa.
 */
export function settingsSearchWholeWordMatches(
  index: Record<string, string>,
  tab: string,
  query: string,
): boolean {
  const haystack = index[tab];
  if (haystack === undefined) return false;
  const words = foldSettingsSearchText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  const queryTokens = words.flatMap((word) => settingsSearchTokens(word));
  if (queryTokens.length === 0) return false;
  const haystackTokens = new Set(settingsSearchTokens(haystack));
  return queryTokens.every((token) => haystackTokens.has(token));
}

/**
 * UI B · UI-10: el aterrizaje del buscador. Casar la
 * pestaña no basta: la persona tiene que VER dónde
 * está lo que buscó. El resolvedor reparte la
 * propiedad de la pestaña en dueños, en el orden
 * declarado de OWNERSHIP (espacios, prefijos de
 * pcSurface, claves sueltas), construye el texto
 * plegado de cada dueño desde los locales crudos y
 * devuelve el ancla del primero que contiene cada
 * palabra de la consulta: el nombre del espacio para
 * los espacios y `pc:<prefijo>` / `pc:<clave>` para
 * las hojas de pcSurface. El texto extra de la
 * pestaña (los literales que la vista pinta, los
 * nombres de idioma) se pliega en el dueño de su
 * primera clave suelta, que es la tarjeta que los
 * acompaña. Sin dueño que las contenga todas, null:
 * la vista se queda en la pestaña que el casado de
 * siempre derivó, sin prometer una tarjeta.
 */
export function settingsSearchLanding(
  strings: Record<string, unknown>,
  tab: string,
  query: string,
): string | null {
  const own = OWNERSHIP[tab as SettingsSearchTab];
  if (!own) return null;
  const words = foldSettingsSearchText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const pcSurface = (strings["pcSurface"] ?? {}) as Record<string, unknown>;
  const owners: { anchor: string; text: string }[] = [];
  for (const space of own.spaces) {
    const leaves: string[] = [];
    collectLeaves(strings[space], leaves);
    owners.push({ anchor: space, text: foldSettingsSearchText(leaves.join(" ")) });
  }
  for (const prefix of own.pcPrefixes) {
    const leaves: string[] = [];
    for (const [key, value] of Object.entries(pcSurface)) {
      if (key.startsWith(prefix)) collectLeaves(value, leaves);
    }
    owners.push({ anchor: `pc:${prefix}`, text: foldSettingsSearchText(leaves.join(" ")) });
  }
  own.pcKeys.forEach((key, i) => {
    const leaves: string[] = [];
    collectLeaves(pcSurface[key], leaves);
    if (i === 0) leaves.push(...own.extraText);
    owners.push({ anchor: `pc:${key}`, text: foldSettingsSearchText(leaves.join(" ")) });
  });
  if (own.pcKeys.length === 0 && own.extraText.length > 0 && owners.length > 0) {
    owners[0].text = foldSettingsSearchText(`${owners[0].text} ${own.extraText.join(" ")}`);
  }
  for (const space of own.trailingSpaces ?? []) {
    const leaves: string[] = [];
    collectLeaves(strings[space], leaves);
    owners.push({ anchor: space, text: foldSettingsSearchText(leaves.join(" ")) });
  }
  // Bucle B-2 · pasada 1: palabra completa. El primer
  // dueño, en el orden declarado, que contiene cada
  // palabra de la consulta como palabra entera. Sin
  // esta pasada, una consulta que es palabra completa
  // de una tarjeta aterrizaba en la primera que la
  // contuviera como prefijo o interior de otra
  // («rede» en keyStore por «redefina»).
  const queryTokens = words.flatMap((word) => settingsSearchTokens(word));
  if (queryTokens.length > 0) {
    for (const owner of owners) {
      const ownerTokens = new Set(settingsSearchTokens(owner.text));
      if (queryTokens.every((token) => ownerTokens.has(token))) {
        return owner.anchor;
      }
    }
  }
  // Pasada 2: la de siempre, intacta. Subcadena pura,
  // para que la escritura parcial («contrase») siga
  // aterrizando donde aterriza hoy. Si la consulta no
  // produjo ningún token (puntuación pura), la pasada
  // 1 no aplicó y manda esta, como hoy.
  for (const owner of owners) {
    if (words.every((word) => owner.text.includes(word))) return owner.anchor;
  }
  return null;
}
