/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * classify.test.ts — la clasificación determinista de la tarea.
 *
 * Escrita de cero en la auditoría n.º 3 de Claude a PC (F-01), desde
 * la letra de `classify.ts`: lo social primero (saludo por segmentos,
 * charla, hora/fecha desnuda anclada, creación), después los patrones
 * de tarea en su orden, y al final la forma de la pregunta (búsqueda
 * puntual, investigación o el cajón de charla). Conserva las guardas
 * que la casa gobernó en esta pieza: la fecha y el teléfono no son una
 * cuenta (F1 B-2), la hora/fecha anclada (N-05), los gemelos es/pt
 * (N-06) y el objeto creado que manda sobre el verbo (N-07).
 */
import { describe, expect, it } from "vitest";
import { classifyTask, isCreativeRequest, isRetrievalIrrelevant } from "./classify.js";
import type { TaskType } from "./types.js";

const clase = (q: string) => classifyTask(q);

describe("classifyTask · entrada vacía", () => {
  it.each(["", "   ", "\n\t"])("«%s» es unknown", (q) => {
    expect(clase(q)).toBe("unknown");
  });
});

describe("classifyTask · saludos", () => {
  it.each([
    "hola", "Hola!", "¡Hola!", "buenos días", "Buenas tardes", "buenas", "¿qué tal?", "cómo estás",
    "gracias", "muchas gracias", "adiós", "hasta luego", "hi", "hello!", "hey", "good morning",
    "thanks", "thank you", "bye", "ok", "wake up", "whats up?", "what's up?!", "how are you",
  ])("«%s» es saludo", (q) => {
    expect(clase(q)).toBe("greeting");
  });

  it.each(["hola, ¿qué tal?", "hey, what's up?", "hola y gracias", "hi; thanks"])(
    "el saludo compuesto por segmentos sigue siendo saludo: «%s»",
    (q) => {
      expect(clase(q)).toBe("greeting");
    },
  );

  it.each([
    "hola, compara el café y el té",
    "hi, can you compare tea and coffee",
    "hola, resume este texto",
  ])("una petición pegada al saludo no se la traga la segmentación: «%s»", (q) => {
    expect(clase(q)).not.toBe("greeting");
  });

  it.each(["enciende las luces", "turn on the lights", "dime el número de emergencias de Chile", "hola mundo en python"])(
    "una orden o una petición de datos no se lee como saludo: «%s»",
    (q) => {
      expect(clase(q)).not.toBe("greeting");
    },
  );
});

describe("classifyTask · charla y creación", () => {
  it.each(["cuéntame un chiste", "¿quién eres?", "¿cómo te llamas?", "tell me a joke", "who are you", "what's your name"])(
    "«%s» es conversación",
    (q) => {
      expect(clase(q)).toBe("conversation");
    },
  );

  it.each([
    "dame 3 ideas para la cena",
    "¿qué puedo cocinar con arroz y frijoles?",
    "escríbeme un poema sobre el mar",
    "cuéntame un cuento largo sobre un zorro que vive en un faro",
    "¿me escribes un poema sobre la lluvia?",
    "¿puedes escribirme una canción?",
    "give me some ideas for a birthday",
    "write me a poem about autumn",
    "tell me a story",
    "me dê três ideias para o jantar",
    "podes escrever um poema sobre o mar?",
    "conta-me uma história",
  ])("la petición de creación es conversación y es creativa: «%s»", (q) => {
    expect(clase(q)).toBe("conversation");
    expect(isCreativeRequest(q)).toBe(true);
  });

  it.each([
    "cuéntame el número de emergencias de Chile",
    "¿me escribes la lista de la compra?",
    "¿me cuentas el número de emergencias de Perú?",
  ])("el objeto creado manda sobre el verbo: «%s» no es creativa", (q) => {
    expect(isCreativeRequest(q)).toBe(false);
  });

  it("isCreativeRequest tolera nulos y espacios", () => {
    expect(isCreativeRequest(undefined as unknown as string)).toBe(false);
    expect(isCreativeRequest("   ")).toBe(false);
  });
});

describe("classifyTask · hora y fecha desnudas (N-05)", () => {
  it.each(["¿qué hora es?", "qué fecha es hoy", "¿qué día es hoy?", "what time is it?", "what's the date today?", "what day is it", "que horas são?", "que dia é hoje?"])(
    "«%s» es conversación (es/en, y pt por paridad)",
    (q) => {
      expect(clase(q)).toBe("conversation");
    },
  );

  it.each(["Hola, ¿qué hora es?", "¿qué hora es, por favor?", "bom dia, que horas são?"])(
    "con saludo delante o cortesía detrás no se degrada: «%s»",
    (q) => {
      expect(clase(q)).toBe("conversation");
    },
  );

  it.each(["¿Qué hora es en Tokio?", "¿Qué fecha es el concierto?", "¿A qué hora es la cita?"])(
    "con zona, evento u objeto detrás deja de ser charla y recupera: «%s»",
    (q) => {
      expect(clase(q)).not.toBe("conversation");
      expect(isRetrievalIrrelevant(clase(q))).toBe(false);
    },
  );
});

describe("classifyTask · patrones de tarea", () => {
  const casos: Array<[TaskType, string[]]> = [
    ["compare", ["compare tea vs coffee", "difference between a virus and bacteria", "which is better, iOS or Android", "compara el café con el té", "diferencia entre gripe y resfriado", "¿cuál es mejor, el tren o el bus?", "qual é melhor, chá ou café?"]],
    ["summarize", ["summarize this article", "tl;dr please", "resume este documento", "hazme un resumen del capítulo", "resuma o texto"]],
    ["translate", ["translate this into French", "traduce esto al inglés", "¿puedes traducir la frase?", "traduza para o português", "traduse esto"]],
    ["code", ["write some code to sort a list", "debug this", "regex for emails", "```const x = 1```", "escribe un script que renombre fotos", "depura esta función", "refatora este código", "corrige esta función", "expresión regular para teléfonos"]],
    ["calculate", ["calculate 15% of 80", "how much is 12 times 4", "12 + 30", "7*6", "100 / 4", "15 - 9", "1200 - 300"]],
    ["extract", ["extract the dates from this text", "list all the names", "extrae los correos", "saca todas las fechas", "extraia os números"]],
  ];
  for (const [tipo, frases] of casos) {
    it.each(frases)(`«%s» es ${tipo}`, (q) => {
      expect(clase(q)).toBe(tipo);
    });
  }

  it("comparar gana a investigar aunque la frase suene a investigación", () => {
    expect(clase("research and compare solar versus wind power for a small farm")).toBe("compare");
  });

  it.each(["what happened on 2026-10-31", "llama al 555-1234", "nací el 12/05/1990", "el vuelo 2026/11/30 sale tarde"])(
    "una fecha o un teléfono no son una cuenta (F1 B-2): «%s»",
    (q) => {
      expect(clase(q)).not.toBe("calculate");
    },
  );

  it("«¿Cuál es el código postal de Madrid?» es una pregunta de datos, no código (N-06)", () => {
    expect(clase("¿Cuál es el código postal de Madrid?")).toBe("chat");
  });
});

describe("classifyTask · la forma de la pregunta", () => {
  it.each(["who wrote Don Quixote", "what is a black hole", "when did the war end", "where is Lima", "which planet is largest"])(
    "la pregunta corta con wh- es lookup: «%s»",
    (q) => {
      expect(clase(q)).toBe("lookup");
    },
  );

  it("una pregunta wh- de más de doce palabras ya no es lookup", () => {
    expect(clase("what are all of the different reasons that people give for moving to a new city every year")).not.toBe("lookup");
  });

  it("más de veinticinco palabras es investigación", () => {
    const larga = Array.from({ length: 30 }, (_, i) => `palabra${i}`).join(" ");
    expect(clase(larga)).toBe("research");
  });

  it.each(["research the history of the printing press", "analyze the causes of inflation", "explain in depth how vaccines work"])(
    "la señal de investigación decide: «%s»",
    (q) => {
      expect(clase(q)).toBe("research");
    },
  );

  it.each(["necesito ayuda con mi jardín", "dime el número de emergencias de Chile", "me duele un poco la espalda"])(
    "lo demás cae al cajón de charla: «%s»",
    (q) => {
      expect(clase(q)).toBe("chat");
    },
  );
});

describe("isRetrievalIrrelevant", () => {
  it.each<TaskType>(["greeting", "conversation", "calculate", "translate", "code"])("«%s» no recupera", (t) => {
    expect(isRetrievalIrrelevant(t)).toBe(true);
  });

  it.each<TaskType>(["chat", "lookup", "research", "summarize", "compare", "extract", "unknown"])("«%s» sí recupera", (t) => {
    expect(isRetrievalIrrelevant(t)).toBe(false);
  });

  it("un saludo en español no arrastra recuperación", () => {
    expect(isRetrievalIrrelevant(clase("¡Hola!"))).toBe(true);
  });
});

describe("classifyTask · determinismo", () => {
  it("la misma consulta da siempre la misma clase", () => {
    const q = "compara el café y el té para alguien con gastritis";
    const primera = clase(q);
    for (let i = 0; i < 5; i++) expect(clase(q)).toBe(primera);
  });
});
