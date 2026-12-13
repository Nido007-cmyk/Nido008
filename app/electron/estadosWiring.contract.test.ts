/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La familia de estados E-EST (cargo 2 de la cadena
 * reabierta pre-E12): los contratos de superficie de las
 * listas por canal (el trío de §0.3 de la prep: cargando /
 * no se pudo cargar / vacío solo con dato), de los vuelos
 * con nombre (EST-VUELOS) y del dato de la tarea en
 * ejecución (E-EST-13), en la forma de la casa para sus
 * cargos de vista (PC no tiene arnés de componentes: cero
 * .test.tsx, sin jsdom; los cargos se cobran como
 * contratos sobre la fuente, y su fragilidad queda
 * declarada: cobran la cadena, no el gesto en vivo), más
 * la letra verbatim ×3 de cada clave nueva, generada
 * desde las tablas de la prep por partida.
 *
 * Cada bloque nace en rojo contra la punta sin su cura,
 * por su causa: la bandera que no existe, la clave que no
 * está en ningún local, la etiqueta que no cambia con el
 * vuelo, el dato que no viaja. La regla del trío manda
 * entera en cada lista: la bandera de fallo solo pinta
 * antes de la primera carga buena; con dato presente, una
 * releída que falla conserva la pintura del dato.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const appSrc = readAppSource();
const cardSrc = readFileSync(
  fileURLToPath(new URL("../src/App/ScheduledTasksCard.tsx", import.meta.url)),
  "utf8",
);
const servicesSrc = readServicesSource();

function locale(lang: string): Record<string, Record<string, unknown>> {
  return JSON.parse(
    readFileSync(fileURLToPath(new URL(`../../src/i18n/locales/${lang}.json`, import.meta.url)), "utf8"),
  ) as Record<string, Record<string, unknown>>;
}

/** La región de una componente: de su declaración a la siguiente función de primer nivel. */
function region(src: string, startMarker: string): string {
  const start = src.indexOf(startMarker);
  expect(start, `la componente ${startMarker} existe`).toBeGreaterThan(-1);
  const next = indexOfTopLevel(src, "\nfunction ", start + startMarker.length);
  return src.slice(start, next === -1 ? src.length : next);
}

/** La letra verbatim de una partida: un caso por clave y por idioma, contra la tabla de la prep. */
function letraCases(
  table: ReadonlyArray<{ section: string; key: string; values: readonly [string, string, string] }>,
): void {
  for (const { section, key, values } of table) {
    (["es", "en", "pt"] as const).forEach((lang, i) => {
      it(`letra · ${section}.${key} en ${lang}`, () => {
        const sec = locale(lang)[section];
        expect(sec?.[key], `${section}.${key} en ${lang}`).toBe(values[i]);
      });
    });
  }
}

describe("E-EST-3 · la Agenda no declara vacíos que no ha comprobado", () => {
  it("la bandera de fallo nace en la vista y se asienta en los dos caminos de fallo de load()", () => {
    const view = region(appSrc, "function AgendaView");
    expect(view).toContain("const [loadFailed, setLoadFailed] = useState(false);");
    const start = view.indexOf("const load = useCallback");
    const end = view.indexOf("}, []);", start);
    expect(start).toBeGreaterThan(-1);
    const load = view.slice(start, end);
    expect(load).toContain("catch");
    expect(load.match(/setLoadFailed\(true\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(load).toContain("setLoadFailed(false)");
    expect(load).toContain("setData(");
  });

  it("la línea del trío pinta cargando o no-se-pudo tras las pestañas, guardada por data === null", () => {
    const view = region(appSrc, "function AgendaView");
    expect(view).toContain("data === null");
    expect(view).toContain('loadFailed ? AG("loadFailed") : AG("loading")');
  });

  it("los tres vacíos solo se pintan con dato (data !== null)", () => {
    const view = region(appSrc, "function AgendaView");
    expect(view).toContain("data !== null && visibleEvents.length === 0");
    expect(view).toContain("data !== null && contacts.length === 0");
    expect(view).toContain("data !== null && notices.length === 0");
  });

  letraCases([
    { section: "agenda", key: "loading", values: ["Cargando tu agenda…", "Loading your agenda…", "Carregando sua agenda…"] },
    { section: "agenda", key: "loadFailed", values: ["No se pudo cargar tu agenda.", "Your agenda could not be loaded.", "Não foi possível carregar sua agenda."] },
  ]);
});

describe("E-EST-4 · la lista de Memoria tiene estado de carga y de fallo", () => {
  it("la bandera de fallo se asienta en los dos caminos de fallo de load(), con el rechazo capturado", () => {
    const view = region(appSrc, "function MemoryView");
    expect(view).toContain("const [loadFailed, setLoadFailed] = useState(false);");
    const start = view.indexOf("const load = useCallback");
    const end = view.indexOf("}, []);", start);
    expect(start).toBeGreaterThan(-1);
    const load = view.slice(start, end);
    expect(load).toContain("catch");
    expect(load.match(/setLoadFailed\(true\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(load).toContain("setLoadFailed(false)");
    expect(load).toContain("setData(");
  });

  it("la pintura del trío va guardada por data === null y las cuatro guardas de lista quedan intactas", () => {
    const view = region(appSrc, "function MemoryView");
    expect(view).toContain('loadFailed ? MM("loadFailed") : MM("loading")');
    expect(view.match(/data !== null && tab ===/g)?.length ?? 0).toBe(4);
  });

  letraCases([
    { section: "memoryManager", key: "loading", values: ["Cargando tu memoria…", "Loading your memory…", "Carregando sua memória…"] },
    { section: "memoryManager", key: "loadFailed", values: ["No se pudo cargar tu memoria.", "Your memory could not be loaded.", "Não foi possível carregar sua memória."] },
  ]);
});

describe("E-EST-5 · el historial del agente tiene estado de carga y de fallo", () => {
  it("la bandera de fallo se asienta en los dos caminos de fallo de load(), con el rechazo capturado", () => {
    const view = region(appSrc, "function AgentHistory");
    expect(view).toContain("const [loadFailed, setLoadFailed] = useState(false);");
    const start = view.indexOf("const load = useCallback");
    const end = view.indexOf("}, []);", start);
    expect(start).toBeGreaterThan(-1);
    const load = view.slice(start, end);
    expect(load).toContain("catch");
    expect(load.match(/setLoadFailed\(true\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(load).toContain("setLoadFailed(false)");
    expect(load).toContain("setActions(");
  });

  it("la pintura del trío va guardada por actions === null y el vacío conserva su guarda", () => {
    const view = region(appSrc, "function AgentHistory");
    expect(view).toContain('loadFailed ? H("historyLoadFailed") : H("historyLoading")');
    expect(view).toContain("actions !== null && actions.length === 0");
  });

  letraCases([
    { section: "agentPermissions", key: "historyLoading", values: ["Cargando el historial…", "Loading the history…", "Carregando o histórico…"] },
    { section: "agentPermissions", key: "historyLoadFailed", values: ["No se pudo cargar el historial.", "The history could not be loaded.", "Não foi possível carregar o histórico."] },
  ]);
});

describe("E-EST-6 · el índice del lector no disfraza el fallo de vacío (adopción del móvil)", () => {
  it("la bandera de fallo se asienta en los dos caminos de fallo del efecto del índice, con el rechazo capturado", () => {
    const view = region(appSrc, "function GuideReaderView");
    expect(view).toContain("const [loadFailed, setLoadFailed] = useState(false);");
    const start = view.indexOf("void window.nido.packGuides()");
    expect(start).toBeGreaterThan(-1);
    const effect = view.slice(start, view.indexOf("}, []);", start));
    expect(effect).toContain("catch");
    expect(effect.match(/setLoadFailed\(true\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(effect).toContain("setSections([])");
  });

  it("el orden de la pintura del índice: cargando, luego el fallo con su clave, luego el vacío", () => {
    const view = region(appSrc, "function GuideReaderView");
    const iLoading = view.indexOf('sections === null');
    const iFailed = view.indexOf('loadFailed ? (');
    const iEmpty = view.indexOf("sections.length === 0");
    expect(iLoading).toBeGreaterThan(-1);
    expect(iFailed).toBeGreaterThan(iLoading);
    expect(iEmpty).toBeGreaterThan(iFailed);
    expect(view).toContain('G("loadFailed")');
    expect(view).toContain('G("noPacks")');
  });

  letraCases([
    { section: "guideLibrary", key: "loadFailed", values: ["No se pudieron cargar las guías.", "Your guides could not be loaded.", "Não foi possível carregar seus guias."] },
  ]);
});

describe("E-EST-7 · la lista de documentos no se queda en «cargando» eterno", () => {
  it("la bandera de fallo se asienta en los dos caminos de fallo del efecto, con el rechazo capturado", () => {
    const view = region(appSrc, "function LibraryDocsSection");
    expect(view).toContain("const [loadFailed, setLoadFailed] = useState(false);");
    const start = view.indexOf("void window.nido.documentsList()");
    expect(start).toBeGreaterThan(-1);
    const effect = view.slice(start, view.indexOf("}, []);", start));
    expect(effect).toContain("catch");
    expect(effect.match(/setLoadFailed\(true\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(effect).toContain("setLoadFailed(false)");
  });

  it("la pintura de rows === null se bifurca con la bandera", () => {
    const view = region(appSrc, "function LibraryDocsSection");
    expect(view).toContain('loadFailed ? P("libDocsLoadFailed") : P("libDocsLoading")');
  });

  letraCases([
    { section: "pcSurface", key: "libDocsLoadFailed", values: ["No se pudieron cargar tus documentos.", "Your documents could not be loaded.", "Não foi possível carregar seus documentos."] },
  ]);
});

describe("E-EST-8 · la pestaña de paquetes tiene estado de carga (pierna de carga)", () => {
  it("la bandera y el trío de la carga: la bandera se asienta en los dos caminos de fallo y la línea se guarda por data === null", () => {
    const view = region(appSrc, "function PacksTab");
    expect(view).toContain("const [loadFailed, setLoadFailed] = useState(false);");
    const start = view.indexOf("void window.nido.packsList()");
    expect(start).toBeGreaterThan(-1);
    const effect = view.slice(start, view.indexOf("}, []);", start));
    expect(effect).toContain("catch");
    expect(effect.match(/setLoadFailed\(true\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(effect).toContain("setLoadFailed(false)");
    expect(view).toContain("data === null");
    expect(view).toContain('loadFailed ? P("packsLoadFailed") : P("packsLoading")');
  });

  letraCases([
    { section: "pcSurface", key: "packsLoading", values: ["Cargando los paquetes…", "Loading packs…", "Carregando os pacotes…"] },
    { section: "pcSurface", key: "packsLoadFailed", values: ["No se pudieron cargar los paquetes.", "Packs could not be loaded.", "Não foi possível carregar os pacotes."] },
  ]);
});

describe("E-EST-12 · los activos de voz tienen estados (pierna de lista)", () => {
  it("el trío de la lista: rows nace null, loadRows asienta la bandera en el fallo y la línea se guarda por rows === null", () => {
    const view = region(appSrc, "function VoiceSection");
    expect(view).toContain("useState<VoiceAssetRow[] | null>(null)");
    expect(view).toContain("const [loadFailed, setLoadFailed] = useState(false);");
    const start = view.indexOf("const loadRows = useCallback");
    expect(start).toBeGreaterThan(-1);
    const loadRows = view.slice(start, view.indexOf("}, []);", start));
    expect(loadRows).toContain("setLoadFailed(true)");
    expect(loadRows).toContain("setLoadFailed(false)");
    expect(view).toContain("rows === null");
    expect(view).toContain('loadFailed ? V("assetsLoadFailed") : V("assetsLoading")');
  });

  letraCases([
    { section: "voiceSettings", key: "assetsLoading", values: ["Cargando los modelos de voz…", "Loading voice models…", "Carregando os modelos de voz…"] },
    { section: "voiceSettings", key: "assetsLoadFailed", values: ["No se pudieron cargar los modelos de voz.", "Voice models could not be loaded.", "Não foi possível carregar os modelos de voz."] },
  ]);
});

describe("E-EST-13 · la tarjeta de tareas no pinta el vacío antes de cargar (bandera, adopción del móvil)", () => {
  it("la bandera loaded se asienta en el finally de reload() y la pintura sigue el orden del móvil: fallo, cargando, vacío", () => {
    expect(cardSrc).toContain("const [loaded, setLoaded] = useState(false);");
    const start = cardSrc.indexOf("const reload = useCallback");
    expect(start).toBeGreaterThan(-1);
    const reload = cardSrc.slice(start, cardSrc.indexOf("}, []);", start));
    expect(reload).toContain("finally");
    expect(reload).toContain("setLoaded(true)");
    expect(cardSrc).toContain("!loadFailed && !loaded");
    expect(cardSrc).toContain('T("loading")');
    expect(cardSrc).toContain("loaded && tasks.length === 0");
  });

  letraCases([
    { section: "scheduledTasks", key: "loading", values: ["Cargando tus tareas", "Loading your tasks", "Carregando suas tarefas"] },
  ]);
});

describe("E-EST-13 · el dato de la tarea en ejecución viaja (ejecutor → canal → tarjeta)", () => {
  it("el canal compone running: desde el accesor del ejecutor, y la tarjeta lo declara en su fila y lo pinta", () => {
    const start = servicesSrc.indexOf('handle("nido:tasks-list"');
    expect(start).toBeGreaterThan(-1);
    const handler = servicesSrc.slice(start, servicesSrc.indexOf('handle("nido:tasks-save"', start));
    expect(handler).toContain("currentRunningTaskId");
    expect(handler).toContain("running:");
    expect(cardSrc).toContain("running: boolean");
    expect(cardSrc).toContain("task.running");
    expect(cardSrc).toContain('T("running")');
  });

  letraCases([
    { section: "scheduledTasks", key: "running", values: ["En ejecución", "Running", "Em execução"] },
  ]);
});

describe("E-EST-2 · la espera de la puerta de la bóveda tiene palabra", () => {
  it("la etiqueta del botón es ternaria sobre busy, con su palabra de vuelo al crear y al abrir", () => {
    const view = region(appSrc, "function VaultGate");
    expect(view).toContain('P("vaultCreating")');
    expect(view).toContain('P("vaultUnlocking")');
    expect(view).toContain("busy ?");
    expect(view).toContain('P("vaultCreate")');
    expect(view).toContain('P("vaultUnlock")');
  });

  letraCases([
    { section: "pcSurface", key: "vaultCreating", values: ["Creando la bóveda…", "Creating the vault…", "Criando o cofre…"] },
    { section: "pcSurface", key: "vaultUnlocking", values: ["Abriendo la bóveda…", "Opening the vault…", "Abrindo o cofre…"] },
  ]);
});

describe("E-EST-11 · la importación de documentos nombra su vuelo", () => {
  it("la etiqueta del botón Añadir cambia con busy a su palabra de vuelo", () => {
    const view = region(appSrc, "function DocumentsCard");
    expect(view).toContain('busy ? P("docsImporting") : P("docsAdd")');
  });

  letraCases([
    { section: "pcSurface", key: "docsImporting", values: ["Importando…", "Importing…", "Importando…"] },
  ]);
});

describe("E-EST-8 (vuelo) · los gestos de paquetes nombran su vuelo en la fila que corre", () => {
  it("la fila en vuelo pinta su palabra al instalar, al quitar y al importar", () => {
    const view = region(appSrc, "function PacksTab");
    expect(view).toContain('busy === row.key ? P("packsInstalling")');
    expect(view).toContain('busy === row.key ? P("packsRemoving")');
    expect(view).toContain('busy === "import" ? P("packsImporting")');
  });

  it("las etiquetas de reposo siguen: instalar, actualizar, quitar y añadir fichero", () => {
    const view = region(appSrc, "function PacksTab");
    expect(view).toContain('P("packsInstall")');
    expect(view).toContain('P("packsUpdate")');
    expect(view).toContain('P("packsRemove")');
    expect(view).toContain('P("packsAddFile")');
  });

  letraCases([
    { section: "pcSurface", key: "packsInstalling", values: ["Instalando…", "Installing…", "Instalando…"] },
    { section: "pcSurface", key: "packsRemoving", values: ["Quitando…", "Removing…", "Removendo…"] },
    { section: "pcSurface", key: "packsImporting", values: ["Importando…", "Importing…", "Importando…"] },
  ]);
});

describe("E-EST-14 · los gestos largos de la bóveda y los guardados nombran su vuelo", () => {
  it("exportar el respaldo pinta su palabra mientras corre", () => {
    const view = region(appSrc, "function VaultBackupCard");
    expect(view).toContain('busy === "export" ? P("vaultBackupExporting")');
  });

  it("la vista previa de restaurar pinta su palabra mientras comprueba", () => {
    const view = region(appSrc, "function VaultBackupCard");
    expect(view).toContain('busy === "preview" ? P("vaultRestoreChecking")');
  });

  it("restaurar pinta su palabra mientras corre", () => {
    const view = region(appSrc, "function VaultBackupCard");
    expect(view).toContain('busy === "restore" ? P("vaultRestoring")');
  });

  it("rotar la contraseña pinta su palabra mientras corre", () => {
    const view = region(appSrc, "function VaultBackupCard");
    expect(view).toContain('busy === "rotate" ? P("vaultRotating")');
  });

  it("borrar todo pinta su palabra mientras corre", () => {
    const view = region(appSrc, "function VaultWipeCard");
    expect(view).toContain('busy ? P("vaultWiping")');
  });

  it("menor: el guardado de la Agenda (evento y contacto) pinta su palabra", () => {
    const view = region(appSrc, "function AgendaView");
    expect(view).toContain('saving ? P("agendaSaving") : AG("save")');
  });

  it("menor: el guardado de la tarjeta de tareas pinta su palabra", () => {
    expect(cardSrc).toContain('busy ? T("saving")');
  });

  letraCases([
    { section: "pcSurface", key: "vaultBackupExporting", values: ["Exportando el respaldo…", "Exporting the backup…", "Exportando o backup…"] },
    { section: "pcSurface", key: "vaultRestoreChecking", values: ["Comprobando el respaldo…", "Checking the backup…", "Verificando o backup…"] },
    { section: "pcSurface", key: "vaultRestoring", values: ["Restaurando…", "Restoring…", "Restaurando…"] },
    { section: "pcSurface", key: "vaultRotating", values: ["Preparando la rotación…", "Preparing the rotation…", "Preparando a rotação…"] },
    { section: "pcSurface", key: "vaultWiping", values: ["Borrando todo…", "Erasing everything…", "Apagando tudo…"] },
    { section: "pcSurface", key: "agendaSaving", values: ["Guardando…", "Saving…", "Salvando…"] },
    { section: "scheduledTasks", key: "saving", values: ["Guardando…", "Saving…", "Salvando…"] },
  ]);
});

describe("E-EST-10 · el envío de Emergencia nombra su vuelo y su fallo propio", () => {
  it("una línea guardada por busy nombra el envío en curso", () => {
    const view = region(appSrc, "function EmergencyView");
    const at = view.indexOf('P("emergencySending")');
    expect(at, "la vista de Emergencia pinta su palabra de envío").toBeGreaterThan(-1);
    expect(view.slice(Math.max(0, at - 120), at)).toContain("busy &&");
  });

  it("el fallo del envío pinta su frase propia, no la de la fase del chat", () => {
    const view = region(appSrc, "function EmergencyView");
    expect(view).toContain('P("emergencySendFailed")');
    expect(view).not.toContain('P("phaseFailed")');
  });

  letraCases([
    { section: "pcSurface", key: "emergencySending", values: ["Enviando…", "Sending…", "Enviando…"] },
    { section: "pcSurface", key: "emergencySendFailed", values: ["No se pudo enviar. Inténtalo otra vez.", "It could not be sent. Please try again.", "Não foi possível enviar. Tente de novo."] },
  ]);
});

describe("E-EST-12 (veredicto) · la sección de voz no dicta veredicto antes de comprobar", () => {
  it("la bandera de comprobación se asienta al resolverse o rechazarse la sonda, y el veredicto espera a la bandera", () => {
    const view = region(appSrc, "function VoiceSection");
    expect(view.split("setChecked(true)").length - 1).toBeGreaterThanOrEqual(2);
    expect(view).toContain('!checked ? V("stateChecking")');
    expect(view).toContain('V("stateLocal")');
    expect(view).toContain('V("stateNone")');
  });

  it("la fila que instala nombra la descarga junto a su porcentaje", () => {
    const view = region(appSrc, "function VoiceSection");
    expect(view).toContain("installing === row.id");
    expect(view).toContain('V("downloading")');
  });

  letraCases([
    { section: "voiceSettings", key: "stateChecking", values: ["Comprobando la voz…", "Checking the voice…", "Verificando a voz…"] },
    { section: "voiceSettings", key: "downloading", values: ["Descargando", "Downloading", "Baixando"] },
  ]);
});

describe("E-EST-15 · el chat enseña sus estados de voz en texto y el buscador global nombra su fallo", () => {
  it("el botón de lectura del turno enseña su palabra como texto visible, no solo en title y aria-label", () => {
    const needle = '? P("stopReading") : P("readAloud")}';
    expect(appSrc.split(needle).length - 1).toBeGreaterThanOrEqual(3);
  });

  it("el botón de dictado enseña «Escuchando…» como texto visible, no solo en title y aria-label", () => {
    const needle = 'dictating ? P("listening") : P("dictate")}';
    expect(appSrc.split(needle).length - 1).toBeGreaterThanOrEqual(3);
  });

  it("el buscador global captura el rechazo de su canal y pinta su frase de fallo", () => {
    const view = region(appSrc, "function GlobalSearch");
    expect(view).toContain("conversationSearch");
    expect(view).toContain(".catch(");
    expect(view).toContain('P("searchFailed")');
  });

  letraCases([
    { section: "pcSurface", key: "searchFailed", values: ["La búsqueda falló. Inténtalo otra vez.", "The search failed. Please try again.", "A busca falhou. Tente de novo."] },
  ]);
});

describe("E-EST-16 · las ausencias se nombran: la guía y los ajustes de memoria", () => {
  it("la sección Aprender no devuelve null sin guía: pinta su frase de ausencia", () => {
    const view = region(appSrc, "function LearnSection");
    expect(view).not.toContain("if (!guide) return null;");
    expect(view).toContain('P("guideUnavailable")');
  });

  it("la tarjeta de memoria pinta su frase cuando la foto de ajustes no llegó (initial == null)", () => {
    const view = region(appSrc, "function MemoryView");
    expect(view).toContain("initial == null");
    expect(view).toContain('P("memorySettingsUnavailable")');
  });

  letraCases([
    { section: "pcSurface", key: "guideUnavailable", values: ["La guía no está disponible en esta instalación.", "The guide is not available in this installation.", "O guia não está disponível nesta instalação."] },
    { section: "pcSurface", key: "memorySettingsUnavailable", values: ["Los ajustes de memoria no están disponibles ahora.", "Memory settings are not available right now.", "As configurações de memória não estão disponíveis agora."] },
  ]);
});
