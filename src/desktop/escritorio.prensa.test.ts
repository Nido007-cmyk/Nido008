/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Press · Pieza 1: el compositor puro (`src/desktop/prensa.ts`).
 * Gobierno: estudios/PREP-SUPERFICIE-PRESS.md §8 (nacimiento
 * firmado: 26R/0V). La cesta de los casos 23–26 son las cuatro
 * respuestas fijas de la reserva (§5): su estructura de bloques
 * se firma aquí; sus dos números servidos (páginas y líneas por
 * página llena) se firmaron en el acto 0 contra la construcción
 * real y viven en el cierre de la tanda.
 */
import { describe, it, expect } from "vitest";
import {
  composePressDocument,
  splitPressBlocks,
  pressFooterTemplate,
  type PressConversation,
  type PressFace,
  type PressLang,
} from "./prensa.js";

const LABELS = { user: "Tú", assistant: "NIDO", sources: "Fuentes" };

function doc(conv: PressConversation, face: PressFace = "serif", lang: PressLang = "es") {
  return composePressDocument(conv, { face, lang, labels: LABELS });
}

function one(text: string, sources?: string[]): PressConversation {
  return {
    title: "Conversación",
    messages: [{ role: "assistant", text, ...(sources ? { sources } : {}) }],
  };
}

const CESTA = [
  {
    "id": "prosa",
    "text": "El clima de un valle no lo decide un solo factor, sino la conversación constante entre la altura, el relieve que lo rodea y los vientos que consiguen entrar en él. Cuando el aire húmedo llega desde el llano y encuentra la primera ladera, se ve obligado a subir; al subir se enfría, y al enfriarse el vapor que lleva se condensa y forma nubes que a menudo se quedan pegadas a la cumbre durante horas. Por eso dos pueblos separados por una sola sierra pueden vivir climas muy distintos: el de barlovento recibe la lluvia y el de sotavento, el aire ya seco y más cálido que desciende por la otra cara.\n\nDurante el día, el sol calienta las laderas más deprisa que el fondo del valle, porque la capa de aire sobre la roca inclinada es más fina y porque la propia roca devuelve parte de ese calor al aire que la toca. Ese aire caliente pesa menos y empieza a subir por la ladera, arrastrando consigo la humedad del fondo. Es la brisa de valle, un viento puntual que nace casi a la misma hora cada mañana despejada y que los pastores y los pilotos de ala delta leen como un reloj: si la brisa tarda, el día viene revuelto; si llega temprano y con fuerza, la tarde será estable.\n\nPor la noche ocurre exactamente lo contrario. La roca y el suelo pierden calor radiándolo al cielo, el aire en contacto con las laderas se enfría, se hace más denso y resbala valle abajo como un río invisible. Ese río de aire frío se acumula en el fondo, donde forma un lago de aire helado que puede durar hasta bien entrada la mañana. En ese lago la temperatura puede ser varios grados menor que en las laderas de media altura, y por eso los frutales delicados se plantan tradicionalmente en la cintura térmica del valle y no junto al río, aunque el agua esté más cerca: el agricultor aprendió hace siglos que el fondo es una nevera.\n\nEl río que cruza el valle también modera el clima, aunque menos de lo que se suele creer. El agua guarda el calor del verano y lo devuelve despacio en invierno, así que las orillas tienen noches algo menos frías y nieblas más frecuentes. Esas nieblas, a su vez, protegen a veces de la helada fuerte, porque la capa de gotas frena la radiación que escapa al cielo. Pero el mismo río, en las noches claras de invierno, alimenta el lago de aire frío con humedad, y entonces la escarcha se hace más gruesa sobre los prados bajos. Cada elemento empuja en dos direcciones según la estación, y el resultado neto es lo que el habitante del valle llama, sencillamente, su tiempo.\n\nLas estaciones ordenan todo lo anterior con distinta intensidad. En primavera, el contraste entre las cumbres aún nevadas y el fondo ya templado dispara las brisas más fuertes del año. En verano, el lago de aire frío nocturno se acorta y las tormentas de tarde nacen de la humedad que el valle mismo evapora. En otoño, las inversiones de temperatura se hacen largas y la niebla puede durar días enteros en el fondo mientras las cumbres disfrutan de un sol limpio. Y en invierno, si entra aire polar, el valle lo retiene como una cazuela: el frío se estanca, la contaminación de las chimeneas no encuentra salida y la calidad del aire empeora hasta que un viento de altura barre la tapa. Entender el clima de un valle es, en el fondo, entender cómo respira un cuenco de piedra a lo largo del día y del año."
  },
  {
    "id": "saltos",
    "text": "Para regar un huerto pequeño sin gastar de más, lo primero es mirar el suelo que tienes.\nSi la tierra es arcillosa, guarda bien el agua pero se encharca con facilidad.\nSi es arenosa, el agua se va enseguida y hay que regar más a menudo, con menos cantidad cada vez.\nUn truco sencillo para saberlo: coge un puñado de tierra húmeda y apriétalo; si forma una bola que no se deshace, manda la arcilla.\n\nEl riego por goteo es la opción que menos agua pierde, porque entrega cada gota justo al pie de la planta y casi nada se evapora por el camino. La manguera exudante queda en segundo lugar: es más barata de instalar y sirve muy bien en bancales largos y estrechos. El aspersor, en cambio, moja las hojas, pierde agua con el viento y conviene reservarlo para el césped o para superficies grandes donde el goteo saldría carísimo. Regar a mano con regadera sigue siendo válido para pocas macetas, pero en cuanto el huerto crece se convierte en la tarea que más tiempo roba cada semana.\n\nLa hora importa tanto como el sistema.\nRegar al amanecer deja que la planta aproveche el agua durante el día y que las hojas se sequen con el primer sol.\nRegar al anochecer también ahorra evaporación, pero las hojas mojadas toda la noche invitan a los hongos.\nLa peor hora es el mediodía: el sol se lleva buena parte del agua antes de que baje a las raíces, y las gotas sobre las hojas pueden hacer de lupa.\nSi solo puedes regar a una hora, elige la mañana y riega al pie, sin mojar el follaje.\n\nEl acolchado es el aliado silencioso del riego: una capa de paja, corteza o restos de siega sobre la tierra reduce la evaporación de forma notable, frena las malas hierbas que competirían por el agua y, al descomponerse, alimenta el suelo. Con acolchado, un huerto puede pasar con dos riegos semanales profundos en vez de riegos diarios y cortos, y esa diferencia importa: el riego profundo enseña a las raíces a bajar, y una raíz profunda encuentra humedad incluso en la semana más seca. El riego corto y frecuente, en cambio, mantiene las raíces arriba, justo donde el suelo se seca primero, y la planta queda dependiente de que no faltes ni un día.\n\nPor último, conviene agrupar las plantas por necesidad de agua y no por cómo quedan de bonitas. Los tomates, los pimientos y las calabazas piden agua regular; las aromáticas mediterráneas, como el romero, el tomillo y la lavanda, prefieren pasar sed antes que tener los pies mojados, y mezclar los dos grupos en el mismo bancal garantiza que uno de los dos lo pase mal. Un cuaderno sencillo con las fechas de riego y alguna nota sobre el aspecto de las plantas vale más que cualquier aplicación: al cabo de una temporada, ese cuaderno dice exactamente cuánta agua pide tu suelo, que es un dato que ningún consejo general puede darte."
  },
  {
    "id": "lista",
    "text": "Preparar una excursión de dos días por la sierra pide poco material, pero el que pide es el que no puede fallar. Esta es la lista que uso yo, ordenada por el momento en que cada cosa se echa en falta:\n\n- La mochila, de unos cuarenta litros, con la espalda ajustada a tu medida antes de salir de casa.\n\n- La tienda o el vivac, probados en el jardín o en el salón, nunca estrenados en la montaña.\n\n- El saco de dormir adecuado a la temperatura de la noche más fría prevista, no a la media.\n\n- La esterilla, que aísla del suelo más de lo que abriga cualquier manta.\n\n- Dos litros de agua por persona y el medio de potabilizar la que recojas por el camino.\n\n- La comida de los dos días, contada por comidas y no por peso, con algo de reserva que no apetezca en circunstancias normales.\n\n- El mapa de papel y la brújula, aunque lleves el teléfono, porque la batería se acaba justo cuando más falta hace.\n\n- La linterna frontal, con las pilas cambiadas la víspera, y una luz roja para no deslumbrar en el campamento.\n\n- El botiquín pequeño: vendas, desinfectante, pinzas para las garrapatas y la medicación personal de cada uno.\n\n- La ropa de abrigo y de lluvia, aunque el pronóstico prometa sol, porque en la sierra el tiempo cambia en una hora.\n\nDos consejos que no caben en la lista pero pesan igual que ella. El primero: deja dicho a alguien de confianza el recorrido y la hora prevista de vuelta, y no te desvíes de ese recorrido sin avisar; la mayoría de los rescates empiezan con un «ya deberían haber llegado» que nadie puede comprobar. El segundo: camina la primera hora despacio, aunque las piernas pidan otra cosa. El ritmo de la primera hora decide el de todo el día, y quien sale disparado llega al refugio con las reservas gastadas y la moral por los suelos. La montaña premia la constancia y castiga el entusiasmo mal administrado, y esa lección, como la lista, se aprende una sola vez en serio."
  },
  {
    "id": "fuentes",
    "sources": [
      "Biología celular: la célula vegetal",
      "El ciclo del carbono en los ecosistemas",
      "Fisiología vegetal: luz y crecimiento"
    ],
    "text": "La fotosíntesis es el proceso por el que las plantas verdes fabrican su alimento usando la luz del sol, el agua y el dióxido de carbono del aire, y liberando oxígeno como producto de desecho [1]. Ocurre dentro de unos orgánulos llamados cloroplastos, que contienen el pigmento verde, la clorofila, encargado de captar la energía de la luz [2]. Sin ese pigmento no hay captación posible, y por eso las partes de la planta que no son verdes, como las raíces, no fotosintetizan: viven de lo que las hojas les envían.\n\nEl proceso se suele contar en dos fases. En la primera, que depende directamente de la luz, la energía captada se guarda en dos moléculas mensajeras y el agua se rompe, liberando el oxígeno que respiramos. En la segunda, que puede seguir en la oscuridad mientras duren las reservas de la primera, el dióxido de carbono se convierte en azúcares usando esa energía guardada [3]. Las dos fases están acopladas con precisión: si falta luz, la segunda se detiene en cuanto agota las mensajeras; si falta dióxido de carbono, la primera se frena porque no tiene dónde descargar.\n\nLa velocidad del proceso depende de tres factores principales: la intensidad de la luz, la concentración de dióxido de carbono y la temperatura [1]. Cada uno manda hasta que otro se convierte en el cuello de botella, de modo que dar más luz a una planta con sed no acelera nada: el factor que limita es siempre el que está en menor cantidad relativa. Los agricultores de invernadero lo saben y por eso algunos enriquecen el aire con dióxido de carbono cuando ya tienen la luz y el riego asegurados: es la única situación en la que ese gasto se devuelve en cosecha.\n\nA escala del planeta, la fotosíntesis es el origen de casi toda la vida que conocemos: fija el carbono que compone los seres vivos, produjo el oxígeno de la atmósfera a lo largo de miles de millones de años y guarda, en forma de madera, de carbón y de petróleo, la energía del sol de otros tiempos [2]. Cuando quemamos un tronco o un litro de combustible, estamos liberando en minutos una luz que una planta guardó despacio, y esa asimetría entre el tiempo de guardar y el tiempo de gastar es, contada en una frase, la historia entera del clima moderno."
  }
] as unknown as { id: string; text: string; sources?: string[] }[];

describe("Press · el partido", () => {
  it("1 · dos párrafos por línea en blanco dan dos bloques", () => {
    const blocks = splitPressBlocks("Primero.\n\nSegundo.");
    expect(blocks).toEqual([
      { kind: "paragraph", text: "Primero." },
      { kind: "paragraph", text: "Segundo." },
    ]);
  });

  it("2 · la lista con ítems separados por blancos cierra en un bloque con todos sus ítems", () => {
    const blocks = splitPressBlocks("La lista:\n\n- Primero esto.\n\n- Segundo esto.\n\n- Tercero esto.");
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual({ kind: "paragraph", text: "La lista:" });
    expect(blocks[1].kind).toBe("list");
    if (blocks[1].kind === "list") {
      expect(blocks[1].items).toEqual(["Primero esto.", "Segundo esto.", "Tercero esto."]);
    }
  });

  it("3 · la lista ya cerrada queda intacta", () => {
    const blocks = splitPressBlocks("- Uno\n- Dos\n- Tres");
    expect(blocks).toHaveLength(1);
    expect(blocks[0].kind).toBe("list");
    if (blocks[0].kind === "list") expect(blocks[0].items).toEqual(["Uno", "Dos", "Tres"]);
  });

  it("4 · los saltos simples se conservan dentro del párrafo", () => {
    const blocks = splitPressBlocks("línea uno\nlínea dos\nlínea tres");
    expect(blocks).toEqual([{ kind: "paragraph", text: "línea uno\nlínea dos\nlínea tres" }]);
  });

  it("5 · el texto corrido es un bloque", () => {
    const blocks = splitPressBlocks("Un solo párrafo corrido, sin cortes.");
    expect(blocks).toEqual([{ kind: "paragraph", text: "Un solo párrafo corrido, sin cortes." }]);
  });

  it("6 · los blancos múltiples y los bordes colapsan", () => {
    const blocks = splitPressBlocks("\n\n\nPrimero.\n\n\n\nSegundo.\n\n");
    expect(blocks).toEqual([
      { kind: "paragraph", text: "Primero." },
      { kind: "paragraph", text: "Segundo." },
    ]);
  });
});

describe("Press · el modelo del documento", () => {
  it("7 · título, etiquetas de rol recibidas y orden entero de los mensajes", () => {
    const d = doc({
      title: "Mi título",
      messages: [
        { role: "user", text: "hola" },
        { role: "assistant", text: "respuesta" },
        { role: "user", text: "gracias" },
        { role: "assistant", text: "de nada" },
      ],
    });
    expect(d.title).toBe("Mi título");
    expect(d.messages.map((m) => m.label)).toEqual(["Tú", "NIDO", "Tú", "NIDO"]);
    expect(d.messages.map((m) => m.blocks[0])).toEqual([
      { kind: "paragraph", text: "hola" },
      { kind: "paragraph", text: "respuesta" },
      { kind: "paragraph", text: "gracias" },
      { kind: "paragraph", text: "de nada" },
    ]);
  });

  it("8 · el bloque de fuentes bajo la respuesta que las trae, con sus títulos en orden", () => {
    const d = doc(one("Dato uno [1] y dato dos [2].", ["Fuente A", "Fuente B"]));
    expect(d.messages[0].sources).toEqual(["Fuente A", "Fuente B"]);
    const a = d.html.indexOf("Fuente A");
    const b = d.html.indexOf("Fuente B");
    expect(a).toBeGreaterThan(-1);
    expect(b).toBeGreaterThan(a);
    expect(a).toBeGreaterThan(d.html.indexOf("Dato uno"));
  });

  it("9 · sin fuentes, ningún marcador de cita queda colgando", () => {
    const d = doc(one("El dato [1] y el otro [n] quedan."));
    const block = d.messages[0].blocks[0];
    expect(block.kind).toBe("paragraph");
    if (block.kind === "paragraph") {
      expect(block.text).not.toContain("[1]");
      expect(block.text).not.toContain("[n]");
      expect(block.text).toContain("El dato");
    }
    expect(d.html).not.toContain("[1]");
    expect(d.html).not.toContain("[n]");
  });

  it("10 · el bloque visible de la materia adjunta viaja entero dentro del texto", () => {
    const adjunto =
      "PARTE DE OBRA — 12 de mayo\nSe terminó el encofrado de la planta baja.\nQuedan pendientes los pilares del ala este.";
    const d = doc({
      title: "Parte",
      messages: [
        { role: "user", text: `Te adjunto el parte de ayer:\n\n${adjunto}\n\n¿Lo ves correcto?` },
      ],
    });
    const blocks = d.messages[0].blocks;
    expect(blocks).toHaveLength(3);
    expect(blocks[1]).toEqual({ kind: "paragraph", text: adjunto });
  });
});

describe("Press · la maquetación", () => {
  it("11 · la CSS compuesta fija 12 pt e interlineado 1,15", () => {
    const d = doc(one("Texto."));
    expect(d.html).toContain("font-size: 12pt");
    expect(d.html).toContain("line-height: 1.15");
  });

  it("12 · el hueco entre párrafos es 6 pt y los ítems no lo llevan", () => {
    const d = doc(one("Texto."));
    expect(d.html).toMatch(/p\s*\{[^}]*margin:\s*0 0 6pt 0/);
    expect(d.html).toMatch(/li\s*\{[^}]*margin:\s*0[;}]/);
  });

  it("13 · las opciones de impresión compuestas fijan A4 y márgenes de 40 pt", () => {
    const d = doc(one("Texto."));
    expect(d.printOptions.pageSize).toBe("A4");
    const m = d.printOptions.margins;
    for (const side of [m.top, m.bottom, m.left, m.right]) {
      expect(Math.abs(side - 40 / 72)).toBeLessThan(1e-9);
    }
  });
});

describe("Press · las caras", () => {
  it("14 · serif compone su pila genérica del sistema", () => {
    const d = doc(one("Texto."), "serif");
    expect(d.html).toMatch(/font-family:[^;}]*serif/);
  });

  it("15 · sans compone su pila genérica del sistema", () => {
    const d = doc(one("Texto."), "sans");
    expect(d.html).toMatch(/font-family:[^;}]*sans-serif/);
  });

  it("16 · mono compone su pila genérica del sistema", () => {
    const d = doc(one("Texto."), "mono");
    expect(d.html).toMatch(/font-family:[^;}]*monospace/);
  });

  it("17 · el HTML no contiene ninguna referencia externa", () => {
    const d = doc({
      title: "Título",
      messages: [
        { role: "user", text: "hola" },
        { role: "assistant", text: "Respuesta con [1].", sources: ["Una fuente"] },
      ],
    });
    expect(d.html).not.toMatch(/<link|<img|<script|<iframe|src\s*=|href\s*=|url\(|@import/i);
  });
});

describe("Press · el texto", () => {
  it("18 · el texto de un mensaje se escapa: un <b> o un & se imprimen como texto", () => {
    const d = doc(one('Usa <b>negrita</b> & "comillas".'));
    expect(d.html).toContain("&lt;b&gt;");
    expect(d.html).toContain("&amp;");
    expect(d.html).not.toContain("<b>negrita");
  });

  it("19 · el nombre por defecto es el slug de la conversación más «.pdf»", () => {
    const d = doc({ title: "Cómo se forma el clima", messages: [{ role: "user", text: "hola" }] });
    expect(d.defaultName).toBe("como-se-forma-el-clima.pdf");
  });
});

describe("Press · el pie", () => {
  it("20 · la plantilla del pie en español: regla, título y «Página n de m» a 7,5 pt", () => {
    const f = pressFooterTemplate("es", "Mi título");
    expect(f).toContain("Página");
    expect(f).toContain('class="pageNumber"');
    expect(f).toContain('class="totalPages"');
    expect(f).toContain("7.5pt");
    expect(f).toContain("Mi título");
    expect(f).toContain("border-top");
  });

  it("21 · la plantilla del pie en inglés: «Page n of m»", () => {
    const f = pressFooterTemplate("en", "My title");
    expect(f).toContain("Page");
    expect(f).toContain("of");
    expect(f).toContain('class="pageNumber"');
    expect(f).toContain('class="totalPages"');
    expect(f).toContain("My title");
  });

  it("22 · la plantilla del pie en portugués: «Página n de m»", () => {
    const f = pressFooterTemplate("pt", "O meu título");
    expect(f).toContain("Página");
    expect(f).toContain('class="pageNumber"');
    expect(f).toContain('class="totalPages"');
    expect(f).toContain("O meu título");
  });
});

describe("Press · la cesta de la reserva", () => {
  it("23 · cesta de prosa: cinco párrafos y ninguna lista", () => {
    const d = doc(one(CESTA[0].text));
    const blocks = d.messages[0].blocks;
    expect(blocks).toHaveLength(5);
    expect(blocks.every((b) => b.kind === "paragraph")).toBe(true);
  });

  it("24 · cesta de prosa con saltos: cinco párrafos y los saltos simples conservados", () => {
    const d = doc(one(CESTA[1].text));
    const blocks = d.messages[0].blocks;
    expect(blocks).toHaveLength(5);
    expect(blocks.every((b) => b.kind === "paragraph")).toBe(true);
    const first = blocks[0];
    if (first.kind === "paragraph") expect(first.text).toContain("\n");
  });

  it("25 · cesta de lista: un párrafo, una lista cerrada de diez ítems y un párrafo", () => {
    const d = doc(one(CESTA[2].text));
    const blocks = d.messages[0].blocks;
    expect(blocks.map((b) => b.kind)).toEqual(["paragraph", "list", "paragraph"]);
    const list = blocks[1];
    if (list.kind === "list") {
      expect(list.items).toHaveLength(10);
      expect(list.items[0]).toContain("La mochila");
      expect(list.items[9]).toContain("ropa de abrigo");
    }
  });

  it("26 · cesta de fuentes: cuatro párrafos, el bloque con sus tres títulos y los marcadores válidos en su sitio", () => {
    const d = doc(one(CESTA[3].text, CESTA[3].sources));
    const blocks = d.messages[0].blocks;
    expect(blocks).toHaveLength(4);
    expect(blocks.every((b) => b.kind === "paragraph")).toBe(true);
    expect(d.messages[0].sources).toEqual(CESTA[3].sources);
    const first = blocks[0];
    if (first.kind === "paragraph") expect(first.text).toContain("[1]");
  });
});
