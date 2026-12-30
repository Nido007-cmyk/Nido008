/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { TaskType } from "./types.js";

/**
 * La clasificación de la tarea, por reglas deterministas.
 *
 * No es una llamada al modelo: pedirle al modelo que se
 * invente la ruta sería lento, caro y distinto cada vez,
 * y lo que esta puerta necesita es lo contrario — la
 * misma entrada da siempre la misma clase, y la clase se
 * puede probar en una batería. Es heurística por
 * naturaleza (casar palabras y formas sobre una consulta
 * corta no «entiende» la intención), y se acepta así: lo
 * que se le pide es determinación y ser comprobable.
 */
interface PatternRule {
  type: TaskType;
  test: RegExp;
}

const PATTERNS: PatternRule[] = [
  // Núcleo 3 · N-06 (auditoría 2026-11-01): gemelos es/pt de cada
  // patrón, con el inventario cerrado de la preparación. Solo
  // `translate` y `code` cambian CONDUCTA (están en
  // isRetrievalIrrelevant: en es/pt esas peticiones arrastraban
  // recuperación que no necesitan); compare/summarize/extract son
  // etiqueta de telemetría. El gemelo de code exige verbo ancla,
  // espejo del EN («write code», nunca «code» a secas): «¿Cuál es el
  // código postal de Madrid?» es una pregunta de datos y sigue chat.
  { type: "compare", test: /\b(compare|versus|vs\.?|difference between|which is better)\b|\b(compara|compare)\b|\b(diferencia entre|diferença entre)\b|\b(cu[aá]l es mejor|qual [eé] melhor)\b/i },
  // El tallo `resum` caza resume/resumen/resumir/resuma/resumo.
  // Colisión declarada y aceptada en la preparación: «¿cuál es el
  // resumen de emergencias de Chile?» gana la etiqueta summarize —
  // sin conducta (no es retrieval-irrelevant), no pierde su ruta.
  { type: "summarize", test: /\b(summarize|summarise|summary of|tl;?dr)\b|\bresum/i },
  // El tallo `tradu[csz]` caza traduce/traducir/traducción,
  // traduzir/tradução y el dictado «traduse» (la raíz queda «tradus»).
  { type: "translate", test: /\b(translate|translation)\b|\btradu[csz]/i },
  { type: "code", test: /```|\b(write (a |some )?code|debug this|refactor|fix this function|regex for)\b|\b(?:escribe|escribir|escriba|crea|crear|escreve|escrever|escreva|cria|criar)\s+(?:un\s+|um\s+|uma\s+)?(?:c[oó]digo|programa|script)\b|\b(?:depura|depurar|refactoriza|refactorizar|refatora|refatorar)\b|\b(?:corrige|arregla|corrija)\s+(?:esta|este|essa)\s+(?:funci[oó]n|fun[cç][aã]o)\b|\b(?:regex|expresi[oó]n regular|express[aã]o regular)\s+(?:for|para)\b/i },
  // Auditoría completa 2026-10-31 (F1 B-2): el operador desnudo
  // también casaba dentro de cadenas de números con guion o barra:
  // «what happened on 2026-10-31» y «555-1234» clasificaban como
  // cuenta, y en la vía adaptativa eso apaga la búsqueda local. Las
  // guardas espejan la doctrina de la ruta de cálculo (una fecha
  // con barras no es una división; un teléfono con guiones no es
  // una resta): el operador no puede formar parte de una cadena
  // número-separador-número, y la resta pegada exige un lado corto
  // (la resta con espacios sí vale con lados largos).
  { type: "calculate", test: /\b(calculate|compute|how much is)\b|(?<!\d)(?<!\d[-/])\d+\s*[+*/×÷]\s*\d+(?!\d)(?![-/]\d)|(?<!\d)(?<!\d[-/])(?:\d+\s+-\s+\d+|\d{1,2}\s*-\s*\d{1,2})(?!\d)(?![-/]\d)/i },
  { type: "extract", test: /\b(extract|list all|pull out|find every)\b|\b(extrae|extraer|extraia|extrair)\b|\b(saca|lista|encuentra|liste|puxe)\s+todas\b/i },
];

// Casa UNA frase de saludo, con su puntuación final y
// nada más: no casa la consulta entera. El ancla es por
// segmento (ver isGreeting), no por consulta: «hi, can you
// compare X and Y» no debe salir saludo en conjunto, y un
// «hi» a secas sí. Bilingüe EN/ES: la superficie de la app
// es español primero y un «Hola» no puede caer a la
// recuperación de conocimiento (T-saludo-2026-10-06). Se
// admiten ¡ y ¿ iniciales, como se escriben en español.
const GREETING_PHRASE_RE =
  /^[¡¿]?(hi|hello|hey|hey there|yo|sup|wake up|good (morning|afternoon|evening|night)|how(?:'s| is| are) it going|how are you|what'?s up|thanks?( you)?|thank you|bye|goodbye|see ya|see you|ok(ay)?|cool|nice|hola|buen(os|as) d[ií]as|buen d[ií]a|buenas (tardes|noches)|buenas|qu[eé] tal|c[oó]mo (est[aá]s|est[aá]|vas?|te va)|qu[eé] (pasa|hay|cuentas)|saludos|adi[oó]s|hasta luego|nos vemos|hasta pronto|gracias|muchas gracias|mil gracias|de nada)[!.?~]*$/i;

/**
 * Una consulta es saludo puro si está hecha ENTERA de
 * frases de saludo, también compuesta: «hey, what's up?»
 * son dos frases unidas por una coma, no una sola frase
 * literal. Partir por los conectores comunes (coma, punto
 * y coma, «and», «y») y exigir que cada segmento case por
 * su cuenta generaliza a cualquier combinación de las
 * frases conocidas sin escribir cada combinación como su
 * propia cadena; y «hi, can you compare X and Y» sigue
 * fallando, porque «can you compare X» no es un segmento
 * de saludo.
 */
function isGreeting(text: string): boolean {
  let segments = 0;
  for (const raw of text.split(/[,;]|\band\b|\by\b/i)) {
    const seg = raw.trim();
    if (seg.length === 0) continue;
    if (!GREETING_PHRASE_RE.test(seg)) return false;
    segments += 1;
  }
  return segments > 0;
}

const CONVERSATION_RE =
  /\b(tell me a joke|make me laugh|another joke|who are you|what are you|your name|how old are you|where are you from|cu[eé]ntame un chiste|hazme re[ií]r|otro chiste|qui[eé]n eres|qu[eé] eres|c[oó]mo te llamas|cu[aá]ntos a[ñn]os tienes|de d[oó]nde eres)\b/i;

/**
 * Núcleo 3 · N-05 (auditoría 2026-11-01): la hora/fecha DESNUDA sale de
 * CONVERSATION_RE a un conjunto ANCLADO propio, espejo del que R-06
 * selló en intent.ts. Sin anclar, «¿Qué hora es en Tokio?» y «¿Qué
 * fecha es el concierto?» clasificaban `conversation` y la recuperación
 * se apagaba para preguntas que sí tienen respuesta en las fuentes; y
 * el portugués ni siquiera tenía la forma desnuda. Anclado de principio
 * a fin: el objeto tras «es» («…es la cita», «…es en Tokio») descalifica
 * — la pregunta deja de ser charla y recupera. Se admite el saludo
 * inicial («Hola, ¿qué hora es?» era conversación por la vía antigua y
 * no se degrada) y las coletillas corteses, como en intent.ts. Paridad:
 * es/en como en intent y pt nuevo («que horas são», «que dia é hoje»)
 * por decisión de paridad de la preparación. Los dos ficheros mantienen
 * sus copias a propósito (no comparten código, como hoy).
 */
const BARE_TIME_DATE_RE = new RegExp(
  [
    "^(?:(?:hola|buenas|buenos d[ií]as|buenas tardes|buenas noches|hello|hi|hey|bom dia|boa tarde|boa noite)[,!\\s]+)?[¿¡]?\\s*(?:dime\\s+|decime\\s+)?qu[eé] hora es(?:\\s+(?:ahora(?:\\s+mismo)?|hoy))?(?:[,\\s]+(?:por favor|porfa|please))?\\s*[?!]?$",
    "^(?:(?:hola|buenas|buenos d[ií]as|buenas tardes|buenas noches|hello|hi|hey|bom dia|boa tarde|boa noite)[,!\\s]+)?[¿¡]?\\s*(?:dime\\s+|decime\\s+)?qu[eé] fecha es(?:\\s+hoy)?(?:[,\\s]+(?:por favor|porfa|please))?\\s*[?!]?$",
    "^(?:(?:hola|buenas|buenos d[ií]as|buenas tardes|buenas noches|hello|hi|hey|bom dia|boa tarde|boa noite)[,!\\s]+)?[¿¡]?\\s*qu[eé] d[ií]a es hoy(?:[,\\s]+(?:por favor|porfa|please))?\\s*[?!]?$",
    "^[¿¡]?\\s*what time is it(?:\\s+(?:right\\s+)?now)?(?:[,\\s]+please)?\\s*[?!]?$",
    "^[¿¡]?\\s*what(?:'s| is) the (?:time|date|day)(?:\\s+today)?\\s*[?!]?$",
    "^[¿¡]?\\s*what day is (?:it|today)(?:\\s+today)?\\s*[?!]?$",
    "^(?:(?:hola|buenas|buenos d[ií]as|buenas tardes|buenas noches|hello|hi|hey|bom dia|boa tarde|boa noite)[,!\\s]+)?[¿¡]?\\s*que horas s[aã]o(?:\\s+agora)?\\s*[?!]?$",
    "^(?:(?:hola|buenas|buenos d[ií]as|buenas tardes|buenas noches|hello|hi|hey|bom dia|boa tarde|boa noite)[,!\\s]+)?[¿¡]?\\s*que dia [eé] hoje\\s*[?!]?$",
  ].join("|"),
  "i",
);

/**
 * Una consulta es conversación si casa los patrones de
 * charla sobre el propio asistente o de bromas, o la
 * pregunta DESNUDA de hora/fecha del conjunto anclado de
 * arriba: cosas que nunca ganan nada trayendo trozos de
 * la base de conocimiento.
 */
function isConversation(trimmed: string): boolean {
  return CONVERSATION_RE.test(trimmed) || BARE_TIME_DATE_RE.test(trimmed);
}

/**
 * 0.1.34 (prueba física, Tab A9+): «Tengo arroz, frijoles… ¿Qué puedo
 * cocinar? Dame 3 ideas con instrucciones» buscaba en la enciclopedia
 * offline, traía «Quesadilla» y «Ginataang langka» y la respuesta quedaba
 * en esos dos títulos. Pedir ideas, recetas con lo que tengo o un texto
 * creativo no mejora con artículos sueltos: lo responde el modelo sin
 * búsqueda (como la charla). es/en/pt.
 */
const CREATIVE_RE = new RegExp(
  [
    // es
    "\\b(?:dame|sugi[eé]reme|sugiere|prop[oó]n(?:me)?|recomi[eé]ndame)\\s+(?:\\d+\\s+|unas?\\s+|algunas?\\s+|dos\\s+|tres\\s+|cinco\\s+)?ideas?\\b",
    "\\bqu[eé]\\s+puedo\\s+(?:cocinar|preparar|hacer\\s+de\\s+(?:comer|cenar|desayunar))\\b",
    "\\b(?:escr[ií]be(?:me)?|inv[eé]nta(?:me)?|redacta(?:me)?|crea(?:me)?)\\s+(?:un|una)\\s+(?:poema|cuento|historia|canci[oó]n|carta)\\b",
    // 2026-12-30 (relevo, prueba rápida; puerto del móvil, PR #898): el mensaje corriente
    // CON contenido también es una creación: «Escribe un mensaje corto y amable para mi
    // vecina: mañana no puedo regar sus plantas» buscaba en los paquetes y traía «Setas
    // venenosas». La señal de contenido es un adjetivo que describe el mensaje, o el
    // texto dictado (tras los dos puntos, o con «diciendo»/«que diga»; el dictado solo
    // vale para «mensaje», para que «escribe una nota: comprar leche» siga fuera). El
    // mensaje pelado a una persona, sin adjetivo ni contenido, sigue fuera a propósito
    // (decisión 2026-12-24): «escribe un mensaje a Ana» no entra.
    "\\b(?:escr[ií]be(?:me)?|redacta(?:me)?|crea(?:me)?)\\s+(?:un|una)\\s+(?:mensaje|texto|correo|nota)\\s+(?:[^\\s]+\\s+){0,2}?(?:corto|corta|breve|amable|cordial|formal|sencillo|sencilla|bonito|bonita|cariñoso|cariñosa|largo|larga)\\b",
    "\\b(?:escr[ií]be(?:me)?|redacta(?:me)?|crea(?:me)?)\\s+(?:un|una)\\s+mensaje\\b[^:]{0,60}?:\\s*\\S",
    "\\b(?:escr[ií]be(?:me)?|redacta(?:me)?|crea(?:me)?)\\s+(?:un|una)\\s+mensaje\\s+(?:diciendo|que\\s+diga)\\b",
    // 2026-10-30 (prueba física): «Cuéntame un cuento largo sobre un zorro
    // que vive en un faro» no era creativo para esta lista y la respuesta
    // quedó capturada por un documento del propio usuario. La familia de
    // «cuéntame» entra SOLO con el objeto creado detrás (un cuento, una
    // historia…): «cuéntame el número de emergencias de Chile» sigue
    // siendo una pregunta de datos y va a datos.
    "\\bcu[eé]nta(?:me|nos)?\\s+(?:un|una)\\s+(?:cuento|historia|relato|leyenda|f[aá]bula)\\b",
    "\\bme\\s+cu[eé]ntas\\s+(?:un|una)\\s+(?:cuento|historia|relato|leyenda|f[aá]bula)\\b",
    // Núcleo 3 · N-07 (auditoría 2026-11-01): la forma cortés de
    // pregunta fuera de la familia «cuentas» no entraba («¿Me
    // escribes un poema sobre el mar?» → false). Mismo precedente
    // que la familia cuentas: manda el OBJETO creado, con la lista
    // cerrada de objetos; el verbo conjugado tras «me» o tras
    // «puedes» solo abre si el objeto es de la lista — «¿Me escribes
    // la lista de la compra?» sigue false y «¿Me cuentas el número
    // de emergencias…?» también (cuentas no está en estos verbos).
    "\\bme\\s+(?:escribes|inventas|redactas|creas)\\s+(?:un|una)\\s+(?:poema|cuento|historia|canci[oó]n|carta|chiste|adivinanza|relato|leyenda|f[aá]bula)\\b",
    "\\b(?:me\\s+)?puedes\\s+escribir(?:me)?\\s+(?:un|una)\\s+(?:poema|cuento|historia|canci[oó]n|carta|chiste|adivinanza|relato|leyenda|f[aá]bula)\\b",
    "\\b(?:n[aá]rra(?:me)?|relata(?:me)?)\\s+(?:un|una)\\s+(?:cuento|historia|relato|leyenda|f[aá]bula)\\b",
    // en
    "\\b(?:give\\s+me|suggest|brainstorm)\\s+(?:\\d+\\s+|some\\s+|a\\s+few\\s+|two\\s+|three\\s+|five\\s+)?ideas?\\b",
    "\\bwhat\\s+can\\s+i\\s+(?:cook|make\\s+for\\s+(?:dinner|lunch|breakfast))\\b",
    "\\bwrite\\s+(?:me\\s+)?(?:a|an)\\s+(?:poem|story|song|letter)\\b",
    "\\btell\\s+(?:me\\s+)?(?:a|an)\\s+(?:story|tale)\\b",
    // 2026-12-30 (relevo, prueba rápida; puerto del móvil, PR #898): the ordinary message
    // WITH content is a creation too: "Write a short, kind message to my neighbor: I
    // can't water her plants tomorrow" retrieved guides. The content signal is a
    // describing adjective or the dictated text (after a colon, or with "saying"/"that
    // says"; dictation counts only for "message", so "write a note: buy milk" stays
    // out). The bare message to a person, with neither, stays out on purpose
    // (2026-12-24 decision): "write a message to Ana" does not match.
    "\\b(?:write|compose|draft)\\s+(?:me\\s+)?(?:a|an)\\s+(?:short|kind|brief|friendly|formal|polite|nice|sweet|simple|long|quick)\\b\\s*(?:[^\\s]+\\s+){0,2}?(?:message|text|email|note)\\b",
    "\\b(?:write|compose|draft)\\s+(?:me\\s+)?(?:a|an)\\s+(?:[^\\s]+\\s+){0,2}?message\\b[^:]{0,60}?:\\s*\\S",
    "\\b(?:write|compose|draft)\\s+(?:me\\s+)?(?:a|an)\\s+(?:[^\\s]+\\s+){0,2}?message\\s+(?:saying|that\\s+says)\\b",
    // pt
    "\\b(?:me\\s+d[aáê]|sugira|sugere)\\s+(?:\\d+\\s+|algumas\\s+|umas\\s+|duas\\s+|tr[eê]s\\s+)?ideias?\\b",
    "\\bo\\s+que\\s+(?:eu\\s+)?posso\\s+(?:cozinhar|preparar|fazer\\s+para\\s+(?:o\\s+)?(?:jantar|almo[cç]o))\\b",
    "\\b(?:escreva|escreve)\\s+(?:um|uma)\\s+(?:poema|hist[oó]ria|can[cç][aã]o|carta)\\b",
    // 2026-12-30 (relevo, prueba rápida; puerto del móvil, PR #898): a mensagem corrente
    // COM conteúdo também é uma criação: «Escreva uma mensagem curta e gentil para minha
    // vizinha: amanhã não posso regar as plantas dela» buscava nos pacotes. O sinal de
    // conteúdo é um adjetivo que descreve a mensagem, ou o texto ditado (depois dos dois
    // pontos, ou com «dizendo»; o ditado só vale para «mensagem»). A mensagem pelada a
    // uma pessoa, sem adjetivo nem conteúdo, fica fora de propósito (decisão 2026-12-24):
    // «escreva uma mensagem para a Ana» não entra.
    "\\b(?:escreva|escreve|crie|cria|redija)(?:-me)?\\s+(?:um|uma)\\s+(?:mensagem|texto|e-mail|nota)\\s+(?:[^\\s]+\\s+){0,2}?(?:curta|curto|breve|gentil|am[aá]vel|formal|simples|carinhosa|carinhoso|longa|longo)\\b",
    "\\b(?:escreva|escreve|crie|cria|redija)(?:-me)?\\s+(?:um|uma)\\s+mensagem\\b[^:]{0,60}?:\\s*\\S",
    "\\b(?:escreva|escreve|crie|cria|redija)(?:-me)?\\s+(?:um|uma)\\s+mensagem\\s+(?:dizendo|explicando)\\b",
    // N-07 (pt): el infinitivo tras la cortesía («Podes escrever um
    // poema…?» → false; la forma «Você me escreve…» ya entraba por
    // subcadena de escreve). Mismo guarda: objeto creado de la lista.
    "\\b(?:podes|pode|posso)\\s+(?:me\\s+)?escrever\\s+(?:um|uma)\\s+(?:poema|conto|hist[oó]ria|can[cç][aã]o|carta)\\b",
    "\\bconta(?:-me)?\\s+(?:um|uma)\\s+(?:conto|hist[oó]ria|f[aá]bula|lenda)\\b",
    "\\bconte(?:-me)?\\s+(?:um|uma)\\s+(?:conto|hist[oó]ria|f[aá]bula|lenda)\\b",
  ].join("|"),
  "i",
);

/**
 * ¿Es una petición de CREACIÓN (un cuento, un poema, unas ideas…)? Es la
 * misma regla que clasifica el turno como conversación; se exporta porque
 * ChatScreen la consulta también DESPUÉS de generar, con las fuentes ya
 * traídas: si la petición es creativa, el verificador de anclaje no puede
 * sustituir la creación por el «no lo sé» con extracto aunque un documento
 * case por palabras sueltas (2026-10-30, prueba física del dueño). El
 * objeto creado manda sobre el verbo: «cuéntame el número de emergencias
 * de Chile» NO es creativa y sigue yendo a datos.
 */
export function isCreativeRequest(query: string): boolean {
  return CREATIVE_RE.test((query ?? "").trim());
}

const LOOKUP_OPENING_RE = /^(who|what|when|where|which)\b/i;
const RESEARCH_SIGNAL_RE =
  /\b(research|analyze|analyse|investigate|explore|explain in depth)\b/i;

export function classifyTask(query: string): TaskType {
  const trimmed = query.trim();
  if (trimmed.length === 0) return "unknown";

  // Lo social primero: saludo, charla y creación no
  // llegan nunca a los patrones de tarea.
  const social: TaskType | null = isGreeting(trimmed)
    ? "greeting"
    : isConversation(trimmed) || CREATIVE_RE.test(trimmed)
      ? "conversation"
      : null;
  if (social !== null) return social;

  for (const rule of PATTERNS) {
    if (rule.test.test(trimmed)) return rule.type;
  }

  // Sin patrón: la forma de la pregunta decide entre la
  // búsqueda puntual y la investigación, y el resto es
  // el cajón de charla.
  const words = trimmed.split(/\s+/).length;
  if (words <= 12 && LOOKUP_OPENING_RE.test(trimmed)) return "lookup";
  if (words > 25 || RESEARCH_SIGNAL_RE.test(trimmed)) return "research";
  return "chat";
}

/**
 * Si la recuperación en la base local es de verdad
 * irrelevante para esta clase de tarea. La regla vive en
 * un solo sitio y la comparten el enrutador y la vía viva
 * de chat: una traducción, una cuenta, una petición de
 * código, un saludo puro o la charla no mejoran trayendo
 * trozos sin relación; cualquier otra clase (también el
 * cajón amplio de «chat», que recoge peticiones de
 * información dichas como orden) sigue recuperando.
 */
const RETRIEVAL_IRRELEVANT: ReadonlySet<TaskType> = new Set([
  "calculate",
  "translate",
  "code",
  "greeting",
  "conversation",
]);

export function isRetrievalIrrelevant(taskType: TaskType): boolean {
  return RETRIEVAL_IRRELEVANT.has(taskType);
}
