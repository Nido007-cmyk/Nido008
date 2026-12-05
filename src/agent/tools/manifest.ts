/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * NIDO — manifiesto de herramientas LOCALES.
 * Regla de privacidad: ninguna herramienta de esta lista toca la red.
 * Si una herramienta futura necesitara red, no entra aquí: iría a un
 * manifiesto separado con consentimiento explícito por uso.
 */

export interface ToolParameter {
  type: "string" | "number" | "boolean";
  description: string;
  required?: boolean;
  /**
   * T-10 (0.1.99, M-17): restricciones que la validación central impone
   * además del tipo, pobladas SOLO donde la descripción del parámetro
   * ya las promete. Sin poblar, la validación es la de siempre.
   */
  /** Valores admitidos (solo strings). */
  enum?: string[];
  /** Longitud máxima (solo strings). */
  maxLength?: number;
  /** Valor mínimo (solo numbers). */
  min?: number;
  /** Valor máximo (solo numbers). */
  max?: number;
  /** Formato con nombre: "iso-datetime" = fecha y hora ISO-8601 con «T». */
  format?: "iso-datetime";
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, ToolParameter>;
}

export const LOCAL_TOOLS: ToolDefinition[] = [
  {
    name: "save_note",
    description: "Guarda una nota de texto en el almacén local cifrado.",
    parameters: {
      title: { type: "string", description: "Título de la nota", required: true },
      body: { type: "string", description: "Contenido", required: true },
    },
  },
  {
    name: "list_notes",
    description: "Lista las notas guardadas (títulos y fechas, sin contenido).",
    parameters: {},
  },
  {
    name: "read_note",
    description: "Lee el contenido de una nota por su id.",
    parameters: {
      id: { type: "string", description: "Id de la nota", required: true },
    },
  },
  {
    name: "delete_note",
    description:
      "Borra una nota por su id. Es irreversible y pide confirmación al usuario; el título va en la confirmación para que sepa qué se borra.",
    parameters: {
      id: { type: "string", description: "Id de la nota", required: true },
      title: { type: "string", description: "Título de la nota (se muestra en la confirmación)" },
    },
  },
  {
    name: "delete_memory",
    description:
      "Olvida un recuerdo guardado (un dato o una persona) por su id. Es irreversible y pide confirmación al usuario; el recuerdo va en la confirmación para que sepa qué se borra.",
    parameters: {
      id: { type: "string", description: "Id del recuerdo", required: true },
      kind: { type: "string", description: "fact o person", enum: ["fact", "person"] },
      content: { type: "string", description: "El recuerdo tal como está guardado (se muestra en la confirmación)" },
    },
  },
  {
    name: "create_reminder",
    description: "Crea un recordatorio local (alarma del sistema, sin nube).",
    parameters: {
      text: { type: "string", description: "Qué recordar", required: true },
      at: { type: "string", description: "Fecha/hora ISO local", required: true, format: "iso-datetime" },
      // Porte del lote 0.1.132 del móvil (S-E1; en PC,
      // hallazgo F-12 de la auditoría de Claude): la
      // repetición declarada también en el esquema; sin
      // este parámetro el modelo no podía ni pedirla y
      // «cada día» nacía como aviso único.
      repeat: { type: "string", description: "Repetición opcional: day, week, month o year" },
    },
  },
  {
    name: "delete_reminder",
    description:
      "Borra un recordatorio por su id y cancela su aviso. Es irreversible y pide confirmación al usuario; el texto va en la confirmación para que sepa qué se borra.",
    parameters: {
      id: { type: "string", description: "Id del recordatorio", required: true },
      text: { type: "string", description: "Texto del recordatorio (se muestra en la confirmación)" },
    },
  },
  {
    name: "remember_fact",
    description: "Guarda un dato sobre el usuario en la memoria persistente.",
    parameters: {
      content: { type: "string", description: "El dato, en palabras del usuario", required: true },
      category: { type: "string", description: "general | preference | goal | event", enum: ["general", "preference", "goal", "event"] },
    },
  },
  {
    // T-11 (0.1.99, P-09): el handler existía desde PEOPLE-FIX
    // 2026-10-07 pero nunca entró en el manifiesto: el modelo no podía
    // invocarla y «guarda a Ana como mi hermana» no guardaba a nadie.
    name: "save_person",
    description: "Guarda una persona en la agenda de NIDO (nombre, parentesco o relación, notas, teléfono y cumpleaños). Si trae cumpleaños, NIDO arma su aviso anual.",
    parameters: {
      name: { type: "string", description: "Nombre de la persona", required: true },
      relationship: { type: "string", description: "Parentesco o relación con el usuario (p. ej. hermana, médico, jefe)" },
      notes: { type: "string", description: "Notas sobre la persona" },
      phone: { type: "string", description: "Teléfono de la persona, tal como lo dictó el usuario" },
      birthday: { type: "string", description: "Cumpleaños en formato AAAA-MM-DD, o MM-DD si no se sabe el año" },
    },
  },
  {
    name: "device_time",
    description: "Devuelve la fecha y hora actual del dispositivo.",
    parameters: {},
  },
  {
    name: "calculate",
    description:
      "Calculadora determinista: evalúa una expresión aritmética sin internet. " +
      "Operadores: + - * / % ^ y paréntesis. Funciones: sqrt abs round floor ceil sin cos tan ln log exp. " +
      "Constantes: pi, e. Para porcentajes usa x/100*y (p.ej. «15/100*200» para el 15% de 200).",
    parameters: {
      expression: { type: "string", description: "Expresión a evaluar, p.ej. «(15/100*200)+30»", required: true },
    },
  },
  {
    name: "convert_units",
    description:
      "Convierte entre unidades de longitud, peso, temperatura, volumen y tiempo. " +
      "Acepta nombres en español e inglés («metros», «libras», «pulgadas»). " +
      "Unidades: m km cm mm mi ft in | kg g lb oz | c f k | l ml gal cup | s min h day.",
    parameters: {
      value: { type: "number", description: "Cantidad a convertir", required: true },
      from: { type: "string", description: "Unidad origen, p.ej. «km» o «millas»", required: true },
      to: { type: "string", description: "Unidad destino, p.ej. «m» o «metros»", required: true },
    },
  },
  {
    name: "create_calendar_event",
    description: "Crea un evento en el calendario de NIDO de esta computadora, guardado en su base cifrada. No toca el calendario del sistema.",
    parameters: {
      title: { type: "string", description: "Título del evento", required: true },
      start: { type: "string", description: "Inicio en ISO-8601 local, p.ej. «2026-09-27T10:00:00»", required: true, format: "iso-datetime" },
      end: { type: "string", description: "Fin en ISO-8601 local (opcional)", format: "iso-datetime" },
      notes: { type: "string", description: "Notas del evento (opcional)" },
      location: { type: "string", description: "Lugar (opcional)" },
    },
  },
  {
    name: "list_calendar_events",
    description: "Lista eventos del calendario de NIDO de esta computadora en un rango de fechas.",
    parameters: {
      from: { type: "string", description: "Desde, ISO-8601 (por defecto: ahora)", format: "iso-datetime" },
      to: { type: "string", description: "Hasta, ISO-8601 (por defecto: 7 días)", format: "iso-datetime" },
      limit: { type: "number", description: "Máximo de eventos (por defecto 20)" },
    },
  },
  {
    name: "find_contact",
    description: "Busca por nombre en la agenda de NIDO de esta computadora, guardada en su base cifrada. No vuelca la agenda completa.",
    parameters: {
      query: { type: "string", description: "Nombre o parte del nombre a buscar", required: true },
    },
  },
  {
    name: "find_help_nearby",
    description:
      "Busca ayuda cerca de un lugar nombrado en el paquete de lugares instalado (agua potable, hospitales, clínicas, farmacias, bomberos, policía y refugios de asistencia o de intemperie): devuelve lo más cercano en línea recta con la fecha de los datos. Sin paquete instalado o sin lugar nombrado, lo dice y no inventa nada.",
    parameters: {
      category: {
        type: "string",
        description: "La clase de ayuda buscada",
        required: true,
        enum: ["water", "hospital", "clinic", "pharmacy", "fire_station", "police", "shelter_assistance", "shelter_weather"],
      },
      origin: {
        type: "string",
        description: "El lugar nombrado desde el que buscar (una población del paquete). Sin origen, se usa la población guardada de la persona; si no hay ninguna, la herramienta pide el lugar.",
      },
      radius_km: { type: "number", description: "El radio de búsqueda en kilómetros (por defecto, 25)", min: 1, max: 30 },
    },
  },
  {
    name: "read_picked_file",
    description:
      "Lee el contenido como texto de un archivo que el usuario elija (máx. 200 KB). " +
      "En PC el selector de archivos todavía no está disponible en esta etapa: la herramienta " +
      "responde eso mismo y remite a importar el documento desde la Biblioteca de NIDO " +
      "o a pegar su texto en el chat.",
    parameters: {},
  },
  {
    name: "use_skill",
    description:
      "Carga las instrucciones detalladas de una skill (guía paso a paso en español). " +
      "Úsala cuando la tarea encaje con una skill listada en tu prompt.",
    parameters: {
      name: { type: "string", description: "Nombre de la skill, p.ej. «analiza-datos»", required: true },
    },
  },
  {
    name: "analyze_table",
    description:
      "Analiza datos tabulares (CSV/TSV) que ya tengas como texto: columnas, estadísticas " +
      "numéricas (suma, promedio, min, max), valores de texto y primeras filas. " +
      "Soporta filter («producto=pan», «importe>100», combina con «;»), sort_by («-columna» = descendente) y top_n.",
    parameters: {
      text: { type: "string", description: "Contenido de la tabla (p.ej. el texto de un CSV que el usuario te pase)", required: true },
      filter: { type: "string", description: "Filtros «columna=valor», separados por «;» (opcional)" },
      sort_by: { type: "string", description: "Columna para ordenar; «-col» = descendente (opcional)" },
      top_n: { type: "number", description: "Filas a mostrar (por defecto 5, máx. 20)", max: 20 },
    },
  },
  // Fase E: mensajería NIDO a NIDO (la costura en memoria de PC, sin transporte en esta etapa).
  {
    name: "nido_send_message",
    description:
      "Guarda un mensaje para un contacto NIDO ya emparejado en la cola de salida de esta sesión, sin cifrar. " +
      "En PC todavía no hay transporte NIDO a NIDO: el mensaje no se entrega solo y se pierde al cerrar la app. " +
      "Si el nombre no es de un contacto emparejado, la herramienta no guarda nada y lo dice.",
    parameters: {
      to: { type: "string", description: "Nombre del contacto NIDO emparejado", required: true },
      text: { type: "string", description: "Texto del mensaje (máx. 4000 caracteres)", required: true },
    },
  },
  {
    name: "nido_read_inbox",
    description:
      "Lee los mensajes NIDO recibidos que aún no se han leído. En PC la bandeja está siempre vacía en esta etapa: todavía no hay transporte que reciba mensajes.",
    parameters: {},
  },
  {
    name: "nido_my_code",
    description:
      "Muestra tu código de emparejamiento NIDO y tu huella para verificar en persona. " +
      "En PC todavía no hay transporte NIDO a NIDO: nadie puede escanearlo y la identidad vive solo con la app abierta.",
    parameters: {},
  },
  {
    name: "nido_pair",
    description:
      "Empareja un contacto NIDO pegando su código (el texto del QR que te muestra su NIDO). Solo así se aceptan contactos: opt-in mutuo. Si el código colisiona en nombre con otro contacto vivo de OTRA identidad, debes pedir al usuario una elección explícita (ver disambiguation): sin elección, el emparejamiento se cancela; jamás asumas «replace».",
    parameters: {
      code: { type: "string", description: "Texto del código QR del otro NIDO (empieza con «NIDO1:»)", required: true },
      disambiguation: {
        type: "string",
        description:
          "Requerido cuando el QR colisiona en nombre con un contacto vivo de otra identidad (la herramienta te lo indicará con las 3 opciones). «replace»: es la misma persona con un dispositivo nuevo — retira la identidad vieja de la lista de contactos (destructivo, pide confirmación explícita al usuario). «different_person»: otra persona — requiere new_name único y ambas identidades conviven. «cancel»: no hacer nada. Sin elección explícita del usuario, usa «cancel».",
        required: false,
      },
      new_name: {
        type: "string",
        description: "Requerido con disambiguation=different_person: nombre único para el contacto nuevo (no puede repetirse entre contactos vivos).",
        required: false,
      },
    },
  },
  // M-6: bandeja de aprobación para tareas remotas encoladas. Las tareas
  // nunca se auto-ejecutan; aprobar/rechazar son acciones sensibles con
  // confirmación explícita.
  {
    name: "nido_review_tasks",
    description:
      "Muestra las tareas NIDO remotas pendientes de tu aprobación: quién las pide, qué piden y cuándo llegaron. Solo lectura.",
    parameters: {},
  },
  {
    name: "nido_approve_task",
    description:
      "Aprueba una tarea NIDO remota encolada (decisión explícita del usuario). No la ejecuta: solo registra la aprobación.",
    parameters: {
      id: { type: "string", description: "Id de la tarea pendiente (ver nido_review_tasks)", required: true },
    },
  },
  {
    name: "nido_reject_task",
    description: "Rechaza una tarea NIDO remota encolada (decisión explícita del usuario).",
    parameters: {
      id: { type: "string", description: "Id de la tarea pendiente (ver nido_review_tasks)", required: true },
    },
  },
];
