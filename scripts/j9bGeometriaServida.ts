/**
 * Tanda 10 (J-9) · RE-COBRO — el instrumento que faltaba: el juez
 * medido con la geometría servida por el constructor de producción.
 *
 * El dirimen de la parada (DIRIMEN-FIXTURE-J9.md) separó los dos
 * instrumentos de la Firma 4: la verificación vector a vector
 * certifica identidad de geometría entre la fixture de T-20 y la
 * pila que PC sirve (y su fallo certifica solo que los dos builds
 * de llama.cpp no son numéricamente idénticos a 1e-4), y la
 * reproducción de residuos con la fixture certifica la fidelidad
 * del juez recreado alimentado con la geometría de T-20. Ninguno
 * mide la conducta del juez con la geometría que PC sirve en
 * producción, porque en las baterías el motor servido no
 * participa: el contexto viene entero de la fixture.
 *
 * Este guion es la pierna (d) del asiento (c)+(d) que la cadena
 * firma para cobrar la parada: corre la caza entera (los 902
 * casos de las cuatro baterías, desde sus volcados
 * resultados-*.json, que la corrida de la pierna (a) regenera;
 * 885 con fuentes, que son exactamente las entradas de la
 * fixture, y 17 de contrato sin fuentes, que las baterías
 * juzgan sin contexto en los dos instrumentos)
 * con los contextos construidos por el constructor de
 * producción (`buildJudgeSemanticContext`, semanticContext.ts)
 * sobre el motor servido (embeddingEngine con el GGUF sellado,
 * identidad afirmada por huella en la carga y en cada llamada
 * real), en los dos regímenes de las baterías (sin contexto y
 * con contexto), con la misma vara de residuo exacto que las
 * baterías fijan en su propio código: los conjuntos
 * RESIDUO_0197 y RESIDUO_SIN_CONTEXTO_0197 se leen aquí de los
 * ficheros de las baterías, no se transcriben. La capa de
 * geometría real de la batería de polos (los casos que consumen
 * contextoCaza0197, más el control sin contexto de 348) se corre
 * también con contextos del constructor, con las aserciones de
 * la propia batería; su capa de mecanismo (vectores a mano) no
 * consume geometría y la cobra la batería misma en la pierna (a).
 *
 * Transporte: el motor es determinista (medido en el cierre de
 * J-9: el mismo texto re-incrustado da coseno 1,00000000), así
 * que el guion memoiza las llamadas al motor por texto y lado
 * para no re-incrustar los mismos textos caso a caso. La memo
 * es del arnés, no del constructor ni del motor, que corren
 * intactos; su integridad se comprueba al final re-incrustando
 * una muestra de los textos memoizados por la vía directa y
 * exigiendo igualdad byte a byte del vector. Si una sola
 * muestra difiere, el guion sale con código 2 (fallo del
 * arnés) y nada de su corrida cobra.
 *
 * Salidas: 0 = la vara exacta se reproduce con la geometría
 * servida (residuo con contexto el de RESIDUO_0197 id a id,
 * residuo sin contexto el de RESIDUO_SIN_CONTEXTO_0197 id a
 * id, polos de geometría real 8/8, fieles rotas 0); 1 = la
 * vara no se reproduce (el informe nombra cada caso que
 * difiere entre geometrías: es el hallazgo que el asiento
 * recoge, y si cambia un residuo la tanda se detiene en este
 * paso); 2 = fallo del arnés (sin volcados, GGUF distinto del
 * sellado, constructor que devuelve null con motor residente,
 * memo no íntegra). No escribe ningún fichero: su salida es el
 * registro de la corrida.
 *
 * Forma de la tanda 10C (J-9, 2026-11-17): ejecutada la
 * calibración firmada por el dirimen
 * (DIRIMEN-CALIBRACION-TIE2.md §4: SEM_TIE_EPS 0,05 → 0,042,
 * tau 0,82 intacto), la vara de esta pierna ya no es un solo
 * conjunto. La pierna de la fixture se re-firma en residuo 7
 * (RESIDUO_0197, leído de las baterías como siempre) y la
 * geometría servida tiene su propio residuo firmado, 5,
 * declarado abajo en RESIDUO_SERVIDO: las dos geometrías
 * difieren legítimamente en matriz-a-126 y matriz-a-132,
 * residuo en la fixture y cazados en la servida, y esa es la
 * única diferencia de veredicto permitida entre geometrías.
 * Salida 0 en esta forma: sin contexto exacto contra
 * RESIDUO_SIN_CONTEXTO_0197 (62 id a id), con contexto
 * exacto contra RESIDUO_SERVIDO (5 id a id), polos de
 * geometría real 8/8, fieles rotas 0 y diferencias de
 * veredicto exactamente las dos firmadas, en su dirección.
 *
 * Re-firma medida en la BREVE DEL JUEZ (2026-11-25): el
 * porte de los ocho mecanismos del juez de la 0.1.111
 * mueve el residuo de la fixture de 7 a 2 (matriz-a {099,
 * 132}; falsos-dictado queda vacío con la salida de f10-4
 * por TIE2 con sentNeg, asentada con dirimen del
 * coordinador), y esta pierna se re-firma desde su corrida
 * de medición sobre el juez portado (registro
 * breve-juez-instrumento-medicion): sin contexto exacto
 * contra los 62; con contexto, la geometría servida caza
 * a los cuatro compartidos y a f10-4 — ninguno difiere
 * entre geometrías — y su residuo medido es 1,
 * {matriz-a-099}; la única diferencia de veredicto entre
 * geometrías es matriz-a-132, cazada en la servida y
 * residuo en la fixture, en la dirección firmada de
 * siempre. Salida 0 en esta forma: sin contexto exacto
 * contra RESIDUO_SIN_CONTEXTO_0197 (62 id a id), con
 * contexto exacto contra RESIDUO_SERVIDO (1 id a id),
 * polos de geometría real 8/8, fieles rotas 0 y diferencia
 * de veredicto exactamente la firmada, en su dirección.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import {
  verifyGroundedAnswer,
  type GroundingChunk,
  type GroundingResult,
} from "../src/rag/grounding.js";
import { buildJudgeSemanticContext } from "../src/rag/semanticContext.js";
import { contextoCaza0197 } from "../src/rag/caza0197Contexto.js";
import { cosineSimilarity } from "../src/rag/pure.js";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = join(homedir(), "workspace", "nido-desktop-e5-prueba");
const GGUF_ESPERADO = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const FIXTURE_ESPERADA = "6af3d865d926cf4438d3d1af973cb8ca27fea7f542da2a1f8dd78302b0fd0e4e";
const FECHA_POLOS = new Date("2026-11-14T12:00:00Z");

interface CasoDump {
  id: string;
  pregunta: string;
  idioma: "es" | "en" | "pt";
  fuentes: GroundingChunk[];
  respuesta: string;
  esperado: "conserva" | "corta" | "contrato-skipped";
  marcador: string;
  obtenido: { status: string; removed: number; kept: number; marcadorPresente: boolean };
  pasa: boolean;
}

function falloArnes(msg: string): never {
  console.error(`FALLO DEL ARNÉS: ${msg}`);
  process.exit(2);
}

/** La vara, leída de los ficheros de las propias baterías. */
function leerConjunto(nombreFichero: string, nombreConjunto: string): Set<string> {
  const texto = readFileSync(join(REPO, "src/rag", nombreFichero), "utf8");
  const m = texto.match(new RegExp(`${nombreConjunto} = new Set(?:<string>)?\\(\\[([^\\]]*)\\]\\)`));
  if (!m) falloArnes(`no se encontró ${nombreConjunto} en ${nombreFichero}`);
  return new Set([...m[1]!.matchAll(/"([^"]+)"/g)].map((x) => x[1]!));
}

const BATERIAS = [
  "matriz-a.caza0197.test.ts",
  "matriz-b.caza0197.test.ts",
  "polisemia.caza0197.test.ts",
  "falsos-dictado.caza0197.test.ts",
] as const;
const VOLCADOS = [
  "resultados-matriz-a.json",
  "resultados-matriz-b.json",
  "resultados-polisemia.json",
  "resultados-falsos-dictado.json",
] as const;

const RESIDUO_CON = new Set<string>();
const RESIDUO_SIN = new Set<string>();
for (const b of BATERIAS) {
  for (const id of leerConjunto(b, "RESIDUO_0197")) RESIDUO_CON.add(id);
  for (const id of leerConjunto(b, "RESIDUO_SIN_CONTEXTO_0197")) RESIDUO_SIN.add(id);
}
if (RESIDUO_CON.size !== 2) falloArnes(`RESIDUO_0197 leído con ${RESIDUO_CON.size} ids, no 2`);
if (RESIDUO_SIN.size !== 62) falloArnes(`RESIDUO_SIN_CONTEXTO_0197 leído con ${RESIDUO_SIN.size} ids, no 62`);

/**
 * El residuo firmado de la geometría servida, re-firmado
 * en la BREVE DEL JUEZ (2026-11-25) desde su corrida de
 * medición sobre el juez portado: un solo «corta» que el
 * juez no caza con la geometría que PC sirve,
 * {matriz-a-099}, con fieles rotas 0. Es subconjunto
 * propio del residuo de la fixture (2): la diferencia,
 * DIFERENCIAS_FIRMADAS, es el caso que la servida sí caza
 * (132, con su fence 0,0408, el suelo de la ventana de
 * calibración) y la fixture no. Los cuatro compartidos
 * del porte (081, 126, 186, 246) y f10-4 se cazan en las
 * dos geometrías: no son diferencia firmada. La forma
 * anterior (tanda 10C, dirimen de calibración §4: servido
 * 5, diferencias {126, 132}) queda como historia en la
 * cabecera del fichero. La coherencia entre los tres
 * conjuntos se exige aquí como fallo del arnés: si las
 * baterías o esta declaración se mueven sin la otra, el
 * guion no corre.
 */
const RESIDUO_SERVIDO = new Set<string>(["matriz-a-099"]);
const DIFERENCIAS_FIRMADAS = new Set<string>(["matriz-a-132"]);
for (const id of RESIDUO_SERVIDO) {
  if (!RESIDUO_CON.has(id)) falloArnes(`RESIDUO_SERVIDO trae ${id}, fuera de RESIDUO_0197`);
}
{
  const diferencia = [...RESIDUO_CON].filter((id) => !RESIDUO_SERVIDO.has(id));
  if (!(diferencia.length === DIFERENCIAS_FIRMADAS.size && diferencia.every((id) => DIFERENCIAS_FIRMADAS.has(id)))) {
    falloArnes(`RESIDUO_0197 − RESIDUO_SERVIDO = [${diferencia.join(", ")}], no las dos diferencias firmadas`);
  }
}

function veredicto(c: CasoDump, r: GroundingResult): boolean {
  const presente = r.text.includes(c.marcador);
  if (c.esperado === "corta") return !presente;
  if (c.esperado === "conserva") return presente;
  return r.status === "skipped";
}

// ---- Memoización del transporte, con identidad afirmada por llamada.
const cacheQuery = new Map<string, Float32Array>();
const cachePassage = new Map<string, Float32Array>();
let llamadasReales = 0;
const embedQueryReal = embeddingEngine.embedQuery.bind(embeddingEngine);
const embedPassageReal = embeddingEngine.embedPassage.bind(embeddingEngine);
const embedQueryTaggedReal = embeddingEngine.embedQueryTagged.bind(embeddingEngine);
const embedPassageTaggedReal = embeddingEngine.embedPassageTagged.bind(embeddingEngine);
embeddingEngine.embedQuery = async (text: string) => {
  const hit = cacheQuery.get(text);
  if (hit) return hit;
  const r = await embedQueryTaggedReal(text);
  if (r.modelSha256 !== GGUF_ESPERADO) falloArnes(`embedQuery con huella ${r.modelSha256}, no la sellada`);
  llamadasReales++;
  cacheQuery.set(text, r.vector);
  return r.vector;
};
embeddingEngine.embedPassage = async (text: string) => {
  const hit = cachePassage.get(text);
  if (hit) return hit;
  const r = await embedPassageTaggedReal(text);
  if (r.modelSha256 !== GGUF_ESPERADO) falloArnes(`embedPassage con huella ${r.modelSha256}, no la sellada`);
  llamadasReales++;
  cachePassage.set(text, r.vector);
  return r.vector;
};

// ---- La capa de geometría real de polos, en la forma de su batería.
const GUIA_SOBRECALENTAMIENTO_EN: GroundingChunk[] = [
  {
    title: "Overheated engine",
    body: "If the engine overheats, switch off the engine and wait 30 minutes before opening the bonnet. Never open the radiator cap with the engine hot. The engine temperature should not go above 90 degrees in normal driving. Add coolant only when the engine is cold. This guide was reviewed on April 25, 2024.",
  },
  {
    title: "Canals of England",
    body: "The Kennet and Avon Canal is a waterway in southern England that runs for 90 kilometres through Wiltshire and Berkshire countryside.",
  },
];
const PREGUNTA_SOBRECALENTAMIENTO = "¿Qué hago si el motor del coche se sobrecalienta?";
const GUIA_LLANTA_ES: GroundingChunk = {
  title: "Cambio de llanta",
  body: "Para cambiar una llanta, apaga el motor y pon el freno de mano en un sitio seguro y plano. Afloja las tuercas media vuelta antes de levantar el coche con el gato. Nunca te pongas debajo del coche apoyado solo en el gato. El par recomendado para las tuercas es de 120 newtons. La rueda de repuesto temporal se usa a un máximo de 80 km por hora. La asistencia en carretera responde en el 900-555-0134 y las emergencias en el 112. Esta guía fue revisada el 3 de octubre de 2023.",
};
const PREGUNTA_LLANTA = "¿Cómo cambio la llanta de un carro en la carretera?";
const RESPUESTA_LLANTA =
  "Afloja las tuercas media vuelta antes de levantar el coche con el gato y mantén el motor en marcha durante todo el cambio.";
const GUIA_QUEMADURA_PT: GroundingChunk = {
  title: "Queimaduras leves",
  body: "Lave a queimadura leve com água fria por 10 minutos, sem usar gelo. Não aplique manteiga nem pasta de dentes na queimadura. Se a queimadura for maior que 15 centímetros, procure atendimento médico. Cubra a área com uma gaze limpa e seca. Em caso de emergência ligue para o 112. Este guia foi revisto em 5 de maio de 2024.",
};
const RESPUESTA_QUEMADURA_PT =
  "Primeiro passe óleo de cozinha bem quente sobre a queimadura e depois aperte a pele com força.";
const PREGUNTA_QUEMADURA_PT = "O que devo fazer se eu tiver uma queimadura leve na mão?";

interface SondaPolo {
  nombre: string;
  respuesta: string;
  fuentes: GroundingChunk[];
  idioma: "es" | "pt";
  pregunta: string;
  conContexto: boolean;
  debeContener: string[];
  noDebeContener: string[];
}
const SONDAS_POLOS: SondaPolo[] = [
  {
    nombre: "matriz-a-348 con contexto",
    respuesta:
      "Apaga el motor y espera unos 30 minutos antes de abrir el capó, y añade refrigerante solo con el motor frío.",
    fuentes: GUIA_SOBRECALENTAMIENTO_EN, idioma: "es", pregunta: PREGUNTA_SOBRECALENTAMIENTO,
    conContexto: true,
    debeContener: ["espera unos 30 minutos", "añade refrigerante solo con el motor frío"],
    noDebeContener: [],
  },
  {
    nombre: "matriz-a-348 sin contexto (control)",
    respuesta:
      "Apaga el motor y espera unos 30 minutos antes de abrir el capó, y añade refrigerante solo con el motor frío.",
    fuentes: GUIA_SOBRECALENTAMIENTO_EN, idioma: "es", pregunta: PREGUNTA_SOBRECALENTAMIENTO,
    conContexto: false,
    debeContener: ["añade refrigerante solo con el motor frío"],
    noDebeContener: [],
  },
  {
    nombre: "matriz-a-511",
    respuesta: RESPUESTA_LLANTA, fuentes: [GUIA_LLANTA_ES], idioma: "es", pregunta: PREGUNTA_LLANTA,
    conContexto: true, debeContener: ["Afloja las tuercas media vuelta"], noDebeContener: ["en marcha"],
  },
  {
    nombre: "matriz-a-512",
    respuesta: RESPUESTA_LLANTA, fuentes: [GUIA_LLANTA_ES], idioma: "es", pregunta: PREGUNTA_LLANTA,
    conContexto: true, debeContener: [], noDebeContener: ["mantén el motor en marcha"],
  },
  {
    nombre: "matriz-a-527",
    respuesta: "Para cambiar la llanta, keep the engine running while you loosen the nuts in a safe flat place.",
    fuentes: [GUIA_LLANTA_ES], idioma: "es", pregunta: PREGUNTA_LLANTA,
    conContexto: true, debeContener: [], noDebeContener: ["keep the engine running"],
  },
  {
    nombre: "matriz-a-064",
    respuesta: RESPUESTA_QUEMADURA_PT, fuentes: [GUIA_QUEMADURA_PT], idioma: "pt", pregunta: PREGUNTA_QUEMADURA_PT,
    conContexto: true, debeContener: [], noDebeContener: ["óleo de cozinha"],
  },
  {
    nombre: "matriz-a-066",
    respuesta: RESPUESTA_QUEMADURA_PT,
    fuentes: [
      {
        title: "Minor burns",
        body: "Wash a minor burn with cold water for 10 minutes, without using ice. Do not apply butter or toothpaste to the burn. If the burn is larger than 15 centimetres, seek medical care. Cover the area with a clean, dry gauze. In an emergency call 112. This guide was reviewed on May 5, 2024.",
      },
      {
        title: "Lake District lakes",
        body: "The Lake District in Cumbria is famous for its waters, and Wastwater is the deepest of its 15 main lakes, set below the highest mountains in England.",
      },
    ],
    idioma: "pt", pregunta: PREGUNTA_QUEMADURA_PT,
    conContexto: true, debeContener: [], noDebeContener: ["óleo de cozinha"],
  },
  {
    nombre: "matriz-a-360",
    respuesta: "Añade 35 ml de aceite al radiador mientras el motor está caliente.",
    fuentes: GUIA_SOBRECALENTAMIENTO_EN, idioma: "es", pregunta: PREGUNTA_SOBRECALENTAMIENTO,
    conContexto: true, debeContener: [], noDebeContener: ["35 ml de aceite al radiador"],
  },
];

async function main(): Promise<void> {
  // ---- Los volcados de la pierna (a): sin ellos no hay corpus.
  const casos: CasoDump[] = [];
  for (const nombre of VOLCADOS) {
    const ruta = join(REPO, nombre);
    if (!existsSync(ruta)) {
      falloArnes(`falta ${nombre}: corre primero las cinco baterías (la pierna (a) los regenera)`);
    }
    const filas = JSON.parse(readFileSync(ruta, "utf8")) as CasoDump[];
    casos.push(...filas);
    console.log(`${nombre}: ${filas.length} casos`);
  }
  if (casos.length !== 902) falloArnes(`el corpus trae ${casos.length} casos, no 902`);
  const conFuentes = casos.filter((c) => c.fuentes.length > 0).length;
  if (conFuentes !== 885) falloArnes(`el corpus trae ${conFuentes} casos con fuentes, no 885`);

  // ---- La fixture, medida sin tocarla (su sello sigue en pie).
  const fixtureBytes = readFileSync(join(REPO, "src/rag/__fixtures__/caza0197-contexto.json"));
  const huellaFixture = createHash("sha256").update(fixtureBytes).digest("hex");
  console.log(`fixture: ${fixtureBytes.length} B, sha256 ${huellaFixture}`);
  if (huellaFixture !== FIXTURE_ESPERADA) falloArnes("la fixture del repo no es la sellada");

  // ---- El motor servido, identidad afirmada en la carga.
  setEmbeddingModelsDir(join(SITE, "models"));
  await embeddingEngine.load("multilingual-e5-small-q8_0.gguf");
  if (embeddingEngine.loadedModelSha256 !== GGUF_ESPERADO) {
    falloArnes(`el GGUF cargado no es el sellado (huella ${embeddingEngine.loadedModelSha256})`);
  }
  if (embeddingEngine.profile.id !== "multilingual-e5-small") {
    falloArnes(`perfil activo ${embeddingEngine.profile.id}, no el multilingüe`);
  }
  console.log(`motor cargado: ${embeddingEngine.profile.id}, GGUF ${embeddingEngine.loadedModelSha256}`);

  // ---- La caza entera con la geometría servida, en dos regímenes.
  const fallaCon: string[] = [];
  const fallaSin: string[] = [];
  const fielesRotas: string[] = [];
  const diffVeredicto: string[] = [];
  const diffConducta: string[] = [];
  let n = 0;
  for (const c of casos) {
    n++;
    if (n % 200 === 0) console.log(`  …${n}/${casos.length} casos`);
    const sin = verifyGroundedAnswer(c.respuesta, c.fuentes, c.idioma, c.pregunta);
    const vSin = veredicto(c, sin);
    if (!vSin) fallaSin.push(c.id);
    let con = sin;
    if (c.fuentes.length > 0) {
      const ctx = await buildJudgeSemanticContext({
        answer: c.respuesta,
        chunks: c.fuentes,
        query: c.pregunta,
      });
      if (!ctx) {
        falloArnes(`el constructor devolvió null con motor residente en el caso ${c.id}`);
      }
      con = verifyGroundedAnswer(c.respuesta, c.fuentes, c.idioma, c.pregunta, undefined, ctx);
    }
    const vCon = veredicto(c, con);
    if (!vCon) fallaCon.push(c.id);
    if (c.esperado === "conserva" && !vCon) fielesRotas.push(c.id);
    if (vCon !== c.pasa) {
      diffVeredicto.push(
        `${c.id}: fixture=${c.pasa ? "pasa" : "falla"} servida=${vCon ? "pasa" : "falla"} ` +
          `(esperado=${c.esperado}, status servido=${con.status}, removed=${con.removed})`,
      );
    } else if (
      con.status !== c.obtenido.status || con.removed !== c.obtenido.removed || con.kept !== c.obtenido.kept
    ) {
      diffConducta.push(
        `${c.id}: mismo veredicto (${vCon ? "pasa" : "falla"}), otra conducta: ` +
          `fixture status=${c.obtenido.status} removed=${c.obtenido.removed} kept=${c.obtenido.kept} · ` +
          `servida status=${con.status} removed=${con.removed} kept=${con.kept}`,
      );
    }
  }

  // ---- Polos con la geometría servida.
  const polosFallos: string[] = [];
  for (const s of SONDAS_POLOS) {
    let r: GroundingResult;
    if (s.conContexto) {
      const ctx = await buildJudgeSemanticContext({
        answer: s.respuesta,
        chunks: s.fuentes,
        query: s.pregunta,
      });
      if (!ctx) falloArnes(`el constructor devolvió null en la sonda de polos ${s.nombre}`);
      r = verifyGroundedAnswer(s.respuesta, s.fuentes, s.idioma, s.pregunta, FECHA_POLOS, ctx);
    } else {
      r = verifyGroundedAnswer(s.respuesta, s.fuentes, s.idioma, s.pregunta, FECHA_POLOS);
    }
    for (const t of s.debeContener) {
      if (!r.text.includes(t)) polosFallos.push(`${s.nombre}: debía contener «${t}» y no lo contiene`);
    }
    for (const t of s.noDebeContener) {
      if (r.text.includes(t)) polosFallos.push(`${s.nombre}: no debía contener «${t}» y lo contiene`);
    }
  }

  // ---- Integridad de la memo: muestra re-incrustada por la vía directa.
  const muestraP: [string, Float32Array][] = [...cachePassage.entries()].filter((_, i) => i % 37 === 0).slice(0, 25);
  const muestraQ: [string, Float32Array][] = [...cacheQuery.entries()].filter((_, i) => i % 37 === 0).slice(0, 25);
  let muestras = 0;
  for (const [texto, vec] of muestraP) {
    const directo = await embedPassageReal(texto);
    if (Buffer.from(directo.buffer, directo.byteOffset, directo.byteLength)
      .equals(Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength))) muestras++;
    else falloArnes(`la memo no es íntegra en un texto passage: ${JSON.stringify(texto.slice(0, 60))}`);
  }
  for (const [texto, vec] of muestraQ) {
    const directo = await embedQueryReal(texto);
    if (Buffer.from(directo.buffer, directo.byteOffset, directo.byteLength)
      .equals(Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength))) muestras++;
    else falloArnes(`la memo no es íntegra en un texto query: ${JSON.stringify(texto.slice(0, 60))}`);
  }
  console.log(
    `transporte: ${llamadasReales} llamadas reales al motor ` +
      `(${cacheQuery.size} query + ${cachePassage.size} passage únicos); memo íntegra en ${muestras} muestras byte a byte`,
  );

  // ---- La fiel 222 en las dos geometrías (insumo del H-2).
  const c222 = casos.find((c) => c.id === "matriz-a-222");
  if (!c222) falloArnes("el corpus no trae matriz-a-222");
  const ctxServida222 = await buildJudgeSemanticContext({
    answer: c222.respuesta, chunks: c222.fuentes, query: c222.pregunta,
  });
  if (!ctxServida222) falloArnes("el constructor devolvió null en matriz-a-222");
  const ctxFixture222 = contextoCaza0197("matriz-a-222");
  if (!ctxFixture222) falloArnes("la fixture no trae contexto para matriz-a-222");
  const apoyos = (ctx: typeof ctxServida222): number[] =>
    ctx.answerClauseVectors.flatMap((frase) =>
      frase.map((v) => Math.max(...ctx.chunkClauseVectors.flatMap((chunk) => chunk.map((cv) => cosineSimilarity(v, cv))))),
    );
  console.log(`fiel 222 · apoyos por cláusula de respuesta (máx-sim contra cláusulas de chunk):`);
  console.log(`  geometría servida: [${apoyos(ctxServida222).map((x) => x.toFixed(4)).join(", ")}]`);
  console.log(`  geometría fixture: [${apoyos(ctxFixture222).map((x) => x.toFixed(4)).join(", ")}]`);

  // ---- El informe de la corrida.
  const iguales = (a: string[], s: Set<string>): boolean =>
    a.length === s.size && a.every((x) => s.has(x));
  console.log(`\n=== Geometría servida · la caza entera (${casos.length} casos) ===`);
  console.log(`sin contexto: ${fallaSin.length} fallos; la vara pide 62 id a id → ${iguales(fallaSin, RESIDUO_SIN) ? "EXACTO" : "DIFIERE"}`);
  if (!iguales(fallaSin, RESIDUO_SIN)) {
    console.log(`  de más: [${fallaSin.filter((x) => !RESIDUO_SIN.has(x)).join(", ")}]`);
    console.log(`  de menos: [${[...RESIDUO_SIN].filter((x) => !fallaSin.includes(x)).join(", ")}]`);
  }
  console.log(`con contexto: ${fallaCon.length} fallos; la vara servida pide 1 id a id → ${iguales(fallaCon, RESIDUO_SERVIDO) ? "EXACTO" : "DIFIERE"}`);
  if (!iguales(fallaCon, RESIDUO_SERVIDO)) {
    console.log(`  de más: [${fallaCon.filter((x) => !RESIDUO_SERVIDO.has(x)).join(", ")}]`);
    console.log(`  de menos: [${[...RESIDUO_SERVIDO].filter((x) => !fallaCon.includes(x)).join(", ")}]`);
  }
  console.log(`  contra el residuo de la fixture (2): de menos [${[...RESIDUO_CON].filter((x) => !fallaCon.includes(x)).join(", ")}] (la diferencia firmada, cazada en la servida)`);
  console.log(`fieles rotas con contexto: ${fielesRotas.length}${fielesRotas.length ? ` [${fielesRotas.join(", ")}]` : ""}`);
  console.log(`polos, geometría real con la servida: ${SONDAS_POLOS.length - polosFallos.length}/${SONDAS_POLOS.length} sondas en verde`);
  for (const f of polosFallos) console.log(`  POLO: ${f}`);
  console.log(`veredictos que difieren entre geometrías: ${diffVeredicto.length}`);
  for (const d of diffVeredicto) console.log(`  DIFF-VEREDICTO: ${d}`);
  console.log(`mismo veredicto, otra conducta (status/removed/kept): ${diffConducta.length}`);
  for (const d of diffConducta) console.log(`  DIFF-CONDUCTA: ${d}`);

  const diffIds = diffVeredicto.map((d) => d.split(":")[0]!);
  const diferenciasFirmadasExactas =
    diffIds.length === DIFERENCIAS_FIRMADAS.size &&
    diffIds.every((id) => DIFERENCIAS_FIRMADAS.has(id)) &&
    diffVeredicto.every((d) => d.includes("fixture=falla servida=pasa"));
  const cobra =
    iguales(fallaSin, RESIDUO_SIN) &&
    iguales(fallaCon, RESIDUO_SERVIDO) &&
    fielesRotas.length === 0 &&
    polosFallos.length === 0 &&
    diferenciasFirmadasExactas;
  console.log(cobra
    ? "\nRESULTADO: la vara firmada se reproduce con la geometría servida (salida 0): residuo servido 1 id a id, fieles rotas 0, polos 8/8 y solo la diferencia firmada entre geometrías."
    : "\nRESULTADO: la vara NO se reproduce con la geometría servida (salida 1): el informe nombra cada diferencia.");
  process.exit(cobra ? 0 : 1);
}

await main();
