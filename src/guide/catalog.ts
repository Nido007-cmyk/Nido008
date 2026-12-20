/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * catalog.ts — el catálogo de la guía integrada de PC.
 *
 * Declara la estructura y las promesas; nunca guarda prosa (el
 * contenido vive solo en el subárbol `guide.*` de los locales).
 * Por lección: su `id`, su módulo, las herramientas de las que
 * depende (para el aviso de herramienta apagada) y las etiquetas
 * visibles que su texto cita (claves de los locales que el cobro
 * 5 resuelve y cobra en su letra). Por ejemplo: la clase de ruta
 * que el turno real de PC toma, medida contra la app construida
 * el día de la pasada, y la cifra servida cuando la promesa es
 * una cifra. Sin ruta declarada, el ejemplo no entra.
 *
 * Las clases de ruta son las del turno construido
 * (`src/turn/turnPipeline.ts` en su composición): `canned` (la
 * capa determinista responde sin modelo), `device-time`,
 * `calculate` y `convert-units` (respuestas exactas de la app
 * por el bucle), `tool` (la herramienta nombrada en `tool`),
 * `guide-literal` (la guía servida tal cual, con su fuente),
 * `semantic-judged` (búsqueda con procedencia y juez),
 * `model-judged` (el modelo con el juez), `model-judged-tone`
 * (el modelo con el juez y el tono elegido aplicado),
 * `self-knowledge` (la identidad de la casa) y `abstention` (la
 * abstención honesta, sin fuente inventada).
 *
 * La bienvenida tiene su lista propia: sus ejemplos tocables son
 * promesas bajo la misma garantía, censados sobre la app
 * construida. Su ruta puede declararse por idioma cuando la capa
 * determinista responde distinto en cada uno. El primero entró
 * al bucle en los tres idiomas tras la cura H-GUIA-1, que abrió
 * la puerta de la bifurcación a la orden explícita de memoria:
 * la declaración cobra esa ruta medida, no la anterior a la cura.
 */

export type GuideLang = "es" | "en" | "pt";

export type GuideRouteClass =
  | "canned"
  | "device-time"
  | "calculate"
  | "convert-units"
  | "tool"
  | "agent-loop"
  | "places"
  | "guide-literal"
  | "semantic-judged"
  | "model-judged"
  | "model-judged-tone"
  | "self-knowledge"
  | "deep-research"
  | "abstention";

export interface GuideExampleDecl {
  route: GuideRouteClass;
  /** La herramienta que el turno ejecuta, cuando la clase es `tool`. */
  tool?: string;
  /** El corpus de la fixture que la batería sirve, cuando la ruta lo pide. */
  corpus?: "cpr" | "burn" | "aqueduct";
  /** La cifra que la respuesta servida trae, por idioma, cuando la promesa es una cifra. */
  expectContains?: Partial<Record<GuideLang, string>>;
}

export interface GuideLessonDecl {
  id: string;
  module: string;
  /** Herramientas reales de PC de las que la lección depende. */
  tools?: string[];
  /** Claves de los locales cuyas cadenas la lección cita en su letra. */
  labels?: string[];
  examples: GuideExampleDecl[];
}

export const GUIDE_MODULES: { id: string }[] = [
  { id: "empezar" },
  { id: "cada-dia" },
  { id: "seguridad" },
  { id: "conocimiento" },
  { id: "la-app" },
];

export const lessons: GuideLessonDecl[] = [
  {
    // A24 (pieza 7 de la ronda de guía completa, dirimen
    // (b) de MEDICION-GUIA-A24): el borrado de una
    // conversación con su deshacer vive como frase en el
    // `what` de esta lección, en la forma de la frase de
    // Press, y sus dos etiquetas se declaran aquí para
    // que el cobro 5 las cobre en la letra: la papelera
    // de la fila y el «Deshacer» del aviso, con su
    // ventana de 8 segundos (DELETE_UNDO_WINDOW_MS en
    // la carcasa), pasados la cual el borrado es
    // definitivo y sin papelera.
    id: "hablar-con-nido",
    module: "empezar",
    labels: [
      "pcSurface.judgeFull",
      "pcSurface.judgeLexical",
      "pcSurface.exportConversation",
      "pcSurface.deleteChat",
      "pcSurface.undoAction",
    ],
    examples: [{ route: "canned" }, { route: "model-judged" }],
  },
  {
    id: "editar-una-respuesta",
    module: "empezar",
    labels: ["pcSurface.editAnswer", "pcSurface.editAnswerSave", "pcSurface.answerEdited"],
    examples: [{ route: "model-judged" }],
  },
  {
    // Ronda de guía completa (pieza 6): la lectura al
    // lado, una superficie del chat (otro botón, otro
    // panel, otra idea: leer sin perder el hilo), lección
    // propia y no una frase en hablar-con-nido. Sin
    // ejemplos de chat: gesto puro de la superficie,
    // precedente emergencias.
    id: "lectura-al-lado",
    module: "empezar",
    labels: ["pcSurface.splitOpen", "pcSurface.splitReadBeside"],
    examples: [],
  },
  {
    id: "elegir-modelo",
    module: "empezar",
    labels: ["pcSurface.navModels"],
    examples: [{ route: "model-judged" }],
  },
  {
    id: "hora-calculos-y-conversiones",
    module: "cada-dia",
    tools: ["device_time", "calculate", "convert_units"],
    examples: [
      { route: "device-time" },
      { route: "calculate", expectContains: { es: "9310", en: "9310", pt: "9310" } },
      {
        route: "convert-units",
        expectContains: { es: "16.0934", en: "16.0934", pt: "16.0934" },
      },
    ],
  },
  {
    id: "recordatorios-notas-y-memoria",
    module: "cada-dia",
    tools: ["create_reminder", "save_note", "remember_fact", "list_notes"],
    examples: [
      { route: "tool", tool: "create_reminder" },
      { route: "tool", tool: "save_note" },
      { route: "tool", tool: "remember_fact" },
      { route: "tool", tool: "list_notes" },
    ],
  },
  {
    // E7 (paso 6): la lección de la Agenda nace con la etapa;
    // sus ejemplos corren por la gramática real de las dos
    // herramientas que declara.
    id: "calendario-y-contactos",
    module: "cada-dia",
    tools: ["create_calendar_event", "list_calendar_events", "find_contact", "save_person"],
    labels: ["pcSurface.navAgenda"],
    examples: [
      { route: "tool", tool: "create_calendar_event" },
      { route: "tool", tool: "find_contact" },
    ],
  },
  {
    // E8 (paso 9): la lección de las tareas programadas nace
    // con la etapa que las construye. Sin ejemplos de chat:
    // las tareas se crean en su tarjeta de Ajustes, no por el
    // chat, y la lección enseña esa tarjeta y su trato
    // honesto (corren con NIDO abierto y la bóveda
    // desbloqueada; si estaba cerrado, al abrir).
    id: "tareas-programadas",
    module: "cada-dia",
    labels: ["scheduledTasks.title", "noticesSettings.residentTitle", "noticesSettings.autostartTitle"],
    examples: [],
  },
  {
    // Ronda de guía completa (pieza 4): la bandeja de
    // avisos de la Agenda, la otra mitad de la pestaña
    // que tareas-programadas enseña por su tarjeta de
    // Ajustes. Sin ejemplos de chat: la bandeja se
    // ejerce tocándola, como su lección vecina.
    id: "bandeja-de-avisos",
    module: "cada-dia",
    labels: ["noticesView.waiting", "noticesView.snooze", "noticesView.done", "noticesView.discard"],
    examples: [],
  },
  {
    // E9 (paso 5): la lección de la voz nace con la etapa que
    // la construye. Sin ejemplos de chat: la voz se usa
    // hablando y tocando el altavoz, no escribiendo una
    // frase de ejemplo; la lección enseña el dictado por
    // frases (nunca «manos libres»), la lectura y el estado
    // honesto de la sección Voz.
    id: "hablar-y-escuchar",
    module: "cada-dia",
    labels: ["voiceSettings.title", "pcSurface.dictate", "pcSurface.readAloud"],
    examples: [],
  },
  {
    // G-P1: la sección NIDO (mensajes entre aparatos) no
    // tenía lección y la guía callaba una superficie entera
    // de la navegación. Nace en cada-dia tras la de la voz:
    // es uso diario y su puerta es la bóveda abierta, como
    // la voz. Sin ejemplos de chat: su ejemplo es la propia
    // sección (emparejar con el código y conectar), una ruta
    // real de la app; sus etiquetas son las de las tarjetas
    // que la lección recorre.
    id: "mensajes-nido",
    module: "cada-dia",
    labels: ["pcSurface.navNido", "nido.termsAccept", "nido.myCodeTitle", "pcNido.fingerprintLabel", "nido.pairTitle", "nido.pairButton", "nido.nearbyTitle", "pcNido.linkStart", "nido.connect", "nido.verify"],
    examples: [],
  },
  {
    id: "emergencias",
    module: "seguridad",
    labels: ["pcSurface.navEmergency"],
    examples: [],
  },
  {
    // E14: la lección de la capa de lugares, en el módulo de
    // seguridad tras la de emergencias (su materia es buscar
    // ayuda). Su ejemplo cobra la ruta nueva del turno
    // («places», la vía determinista sobre el paquete
    // instalado): la lección promete solo lo que esa ruta
    // sirve, medido contra el turno real.
    id: "buscar-ayuda-cerca",
    module: "seguridad",
    tools: ["find_help_nearby"],
    labels: ["pcSurface.navLibrary"],
    examples: [{ route: "places" }],
  },
  {
    // D-8: la lección del registro de red nace con la tanda
    // que construye la tarjeta. Sin ejemplos de chat: su
    // ejemplo es la propia tarjeta (abrir Ajustes, entrar en
    // Seguridad y mirar el registro), una ruta real de PC.
    // Su prosa nombra solo lo que el registro recoge de
    // verdad: la comprobación de actualizaciones salió de
    // su letra con la cura F-07 de la segunda auditoría
    // (el instalado no tiene fuente y nada la lanza), y la
    // frase de la lista vacía dice lo medido, no la prueba
    // absoluta que el residuo de arranque desmiente.
    id: "el-registro-de-red",
    module: "seguridad",
    labels: ["settingsMore.checkSection", "networkLog.title"],
    examples: [],
  },
  {
    // Ronda de guía completa (pieza 2, en su forma
    // re-firmada): la tarjeta de estado de la pestaña de
    // Seguridad y su botón «Bloquear». El id firmado,
    // comprobacion-de-seguridad, nombraba una función que
    // PC no tiene (no hay tarjeta de comprobación ni
    // activación de protección por hardware: el censo de
    // la re-firma, §3); el id nuevo nombra el gesto vivo.
    // Solo dos etiquetas declaradas: las demás claves de
    // la tarjeta son frases enteras y el catálogo no
    // declara etiquetas de frase entera.
    id: "bloquear-la-boveda",
    module: "seguridad",
    labels: ["pcSurface.security", "pcSurface.vaultLock"],
    examples: [],
  },
  {
    id: "memoria-cifrada-y-su-puerta",
    module: "seguridad",
    examples: [],
  },
  {
    // Ronda de guía completa (pieza 1): la tarjeta vive en
    // Ajustes › Tono, pero su materia es seguridad (la bóveda
    // guarda los datos; esta lección guarda las acciones) y
    // cierra el módulo, tras la de la puerta. Sin `tools`
    // declaradas: declararlas encendería el aviso de
    // herramienta apagada sobre la propia lección que enseña
    // a apagarlas. Su ejemplo se cobra medido al nacer, en
    // la forma de Editar: la declaración sigue a la medición.
    id: "permisos-del-agente",
    module: "seguridad",
    labels: ["agentPermissions.toolsTitle", "agentPermissions.historyTitle", "agentPermissions.undo"],
    examples: [{ route: "model-judged" }],
  },
  {
    // G-P2: la API local y los servidores MCP no tenían
    // lección: dos puertas reales de la app (una hacia
    // fuera, otra hacia dentro) sin letra en la guía. Nace
    // en seguridad tras la de permisos, su pariente: las
    // dos tratan de quién puede pedirle qué a NIDO. Sin
    // ejemplos de chat: su ejemplo son las dos tarjetas de
    // Ajustes; sin `tools` declaradas, como la de permisos,
    // para no encender avisos sobre la propia lección.
    id: "api-local-y-mcp",
    module: "seguridad",
    labels: ["pcLocalApi.title", "pcLocalApi.toggle", "pcLocalApi.keyShow", "pcLocalApi.keyRotate", "pcMcp.title", "pcMcp.addTitle", "pcMcp.add", "pcMcp.reconnect", "pcMcp.remove"],
    examples: [],
  },
  {
    id: "preguntar-sin-internet",
    module: "conocimiento",
    examples: [
      { route: "guide-literal", corpus: "cpr" },
      { route: "abstention" },
    ],
  },
  {
    id: "busqueda-en-espanol-y-portugues",
    module: "conocimiento",
    examples: [{ route: "semantic-judged", corpus: "burn" }],
  },
  {
    id: "paquetes-y-salvora",
    module: "conocimiento",
    labels: ["pcSurface.packsTab", "pcSurface.packsAddFile"],
    examples: [],
  },
  {
    // E6 (paso 7): la lección de los documentos personales
    // nace con la etapa, en su forma honesta de este paso:
    // importar, preguntar y abrir la cita en su página ya
    // funciona; la gestión con su presupuesto (paso 8) cierra
    // su bucle y su letra entonces. Sin ejemplos de ruta: lo
    // que promete es la superficie, no un turno medido, y no
    // promete velocidades (las sella el paso 9) ni formatos
    // que no entran (HEIC/HEIF/AVIF quedan fuera en v1).
    id: "documentos-personales",
    module: "conocimiento",
    labels: ["pcSurface.packsTab", "pcSurface.docsTitle", "pcSurface.docsAdd", "pcSurface.attachedMaterial"],
    examples: [],
  },
  {
    // E10 (paso 5): la lección de la investigación profunda
    // nace con su etapa, en la sede de su paso 5 (GUIA.md
    // §2): enseña los latidos 1 a 9 y el 11 — el modo y su
    // plan con coste, la edición y el ámbito, el juez por
    // pasada, el suelo sin fuentes, los huecos declarados,
    // los cuatro estilos, los dos recibos y la emergencia
    // que nunca se investiga. El latido 10 (parar y seguir
    // mañana) se escribió en el paso 6, cuando las sesiones
    // existieron: es el sexto paso de la letra, y con él el
    // loop de la lección queda cerrado.
    id: "investigacion-profunda",
    module: "conocimiento",
    labels: [
      "pcSurface.research",
      "pcSurface.researchPlanTitle",
      "pcSurface.researchStyleCompleto",
      "pcSurface.researchReceiptClaims",
    ],
    examples: [{ route: "deep-research", corpus: "aqueduct" }],
  },
  {
    id: "acerca-de-y-donaciones",
    module: "la-app",
    labels: [
      "pcSurface.about",
      "pcSurface.updatesManualLine",
      "pcSurface.updatesNoSource",
      "aboutScreen.developmentTitle",
      "aboutScreen.developmentCopy",
      "aboutScreen.developmentCopied",
      "aboutScreen.reportTitle",
      "aboutScreen.reportCopy",
    ],
    examples: [],
  },
  {
    id: "tono-y-si-algo-falla",
    module: "la-app",
    labels: [
      "personalitySettings.title",
      "personalities.succinct.label",
      "personalities.detailed.label",
      "personalities.summary.label",
      "personalities.custom.label",
      "pcSurface.about",
      "aboutScreen.reportTitle",
      "aboutScreen.reportCopy",
    ],
    examples: [{ route: "model-judged-tone" }],
  },
  {
    // Ronda de guía completa (pieza 3, en su forma
    // corregida): los cuatro ajustes de la tarjeta
    // «Historial de chat y memoria» con la que abre la
    // vista de Memoria. La forma firmada primera
    // enseñaba una fila de borrado total que la tarjeta
    // no tiene (su cadena era letra heredada del porte
    // E3, nunca cableada): la corrección de la prep la
    // retiró antes de construir, y la pieza firma 5
    // etiquetas y 4 pasos, sin esa fila.
    id: "ajustes-de-memoria",
    module: "la-app",
    labels: [
      "memorySettings.title",
      "memorySettings.autoSummarizeLabel",
      "memorySettings.autoTitlesLabel",
      "memorySettings.maxSavedSessions",
      "memorySettings.turnsBeforeSummarizing",
    ],
    examples: [],
  },
  {
    // E11 (paleta M-2): nace con la paleta crecida, en la
    // misma tanda que la construye.
    id: "paleta-de-comandos",
    module: "la-app",
    labels: ["pcSurface.palettePlaceholder", "pcSurface.paletteEmpty"],
    examples: [{ route: "model-judged" }],
  },
  {
    // E11 (paso 1 y paso 6): nace con el mapa de atajos y
    // su hoja, en la misma tanda que los construye.
    id: "atajos-de-teclado",
    module: "la-app",
    labels: ["pcSurface.shortcutsTitle"],
    examples: [{ route: "model-judged" }],
  },
  {
    // Ronda de guía completa (pieza 5, re-derivada en la
    // re-firma): la tarjeta de Apariencia con sus etiquetas
    // reales de pcSurface. Las firmadas primero
    // (themeSelector.paletteTitle / textTitle) vivían en
    // una sección que la ronda de huérfanas del bucle
    // retiró como letra muerta; la tarjeta viva pinta
    // pcSurface y la pieza declara las dos equivalentes
    // (el título de la tarjeta y el nombre del ajuste),
    // con su fórmula intacta. Los nombres de los temas
    // van en la prosa, no declarados.
    id: "apariencia",
    module: "la-app",
    labels: ["pcSurface.appearance", "pcSurface.fontSize"],
    examples: [],
  },
  {
    id: "idioma-de-la-app",
    module: "la-app",
    labels: ["pcSurface.language"],
    examples: [],
  },
  {
    // #118-B (GD-2): nace con la casa Evaluation, en la
    // misma tanda que la construye.
    id: "evaluacion-y-banco",
    module: "la-app",
    labels: ["pcSurface.evalTitle"],
    examples: [{ route: "model-judged" }],
  },
];

/**
 * Los ejemplos tocables de la ventana de bienvenida, en el orden
 * en que `promptIdeasCarousel.items` los sirve. La ruta se
 * declara por idioma cuando la capa determinista responde
 * distinto en cada uno (así quedó medido el primero: la orden
 * compuesta de recordatorio y dato entra al bucle en inglés y
 * cae al modelo con juez en español y portugués).
 */
export interface GuideWelcomeDecl {
  route: GuideRouteClass | Partial<Record<GuideLang, GuideRouteClass>>;
  tool?: string;
}

export const welcome: GuideWelcomeDecl[] = [
  { route: "agent-loop" },
  { route: "self-knowledge" },
  { route: "model-judged" },
  { route: "agent-loop" },
  { route: "model-judged" },
  { route: "self-knowledge" },
];
