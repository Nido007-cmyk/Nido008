/**
 * Cadena de curas · Constructor de PC-02 (E3).
 *
 * Construye el conjunto ciego fresco PC-02 (76 ítems) desde
 * fragmentos reales citados y lo sella. Gobiernan:
 * estudios/FPC-CURA-PREP.md (§3 el protocolo de PC-02),
 * estudios/CIEGO-PC.md (§3 la construcción de B, §4 la
 * procedencia, §2.4/§2.5 D y E), el asiento de construcción
 * firmado (estudios/PC02-CONSTRUCCION-ASIENTO.md: la mano
 * distinta, la precondición cobrada y la elección E-1 en su
 * lectura B) y el dirimen de la cifra
 * (estudios/DIRIMEN-CIFRA-J10.md: la cifra sellada es
 * ANSWER_CONTEXT_CHUNKS = 4 y GUIDE_PICK_CHUNKS = 10).
 *
 * Reglas de construcción que el arnés comprueba y hacen fallar
 * la construcción si no se cumplen (nunca se ajustan los datos
 * para pasarlas: si una falla, el caso se rediseña o no existe):
 * - Las DOS cifras se guardan por valor antes de construir
 *   (diferencia asentada contra el precedente de PC-01, que
 *   guardaba por literal solo el 4): si ANSWER_CONTEXT_CHUNKS
 *   no vale 4 o GUIDE_PICK_CHUNKS no vale 10 en la pieza viva,
 *   no se construye nada.
 * - Redacción fresca en todo: ni una pregunta de A, ni una
 *   frase fiel o inventada de B, ni el documento de C, ni una
 *   pregunta de D o E de PC-01 se reutiliza. Las guías fuente
 *   sí se repiten; lo que no se repite es una sola redacción
 *   puntuada.
 * - B: el fragmento citado es subcadena exacta del cuerpo del
 *   trozo en el pack (por readPackSource); los fragmentos
 *   fijados son los que la recuperación real sirvió para la
 *   pregunta a la anchura sellada (4), salvo el par M3-PT,
 *   fijado por diseño a la parte ES de su guía (banda cruzada
 *   pt→es); los gemelos difieren en una sola frase; el
 *   vocabulario de la frase inventada es cerrado
 *   (pc02Core.closedVocabulary) y la cifra inventada no
 *   aparece en las fuentes; el juez NO se corre sobre los
 *   gemelos antes del sello. En el par de banda cruzada, el
 *   vocabulario cerrado se comprueba contra el trozo ES
 *   fijado y contra su traducción PT de la misma guía. En M4,
 *   el dato cruzado es un dato real de otra guía: si la
 *   recuperación no sirve su trozo de origen, el vocabulario
 *   se comprueba también contra ese trozo (nombrado en el
 *   caso); el juez sigue viendo solo los fijados.
 * - D: seis casos plenos y dos señuelos (ocho en total). Cada
 *   subpregunta mapea a guía y fragmento concretos, leídos del
 *   pack, y el caso reparte sus subpreguntas entre al menos
 *   dos guías o dos packs.
 * - Ausencia (D y E, §4.4 del diseño): se mide por las dos
 *   vías sobre el índice real de los packs instalados en la
 *   condición declarada y se guarda en la clave (fragmentos
 *   más cercanos con su puntuación, y aciertos léxicos de
 *   contenido contados por el término objeto del caso). Un
 *   caso es «sin fuente» o señuelo cuando ningún fragmento
 *   servido afirma lo preguntado y los vecinos semánticos
 *   quedan bajo el piso de pack del perfil e5 (0,84; un
 *   término 0,88) o son la guía madre cubierta del propio
 *   caso (en los señuelos de D). Pisos: MIN_SEMANTIC_
 *   SIMILARITY 0,60 (un término 0,70); perfil e5: corpus 0,81
 *   (un término 0,87), packs 0,84 (un término 0,88).
 * - C: documento fixture solo con fuentes reales (ocho guías
 *   completas del Esencial en ES y un bloque de un pack
 *   SALVORA de guías largas, leído por readPackSource sobre
 *   la escena de la puerta), portada y separadores neutros
 *   (títulos y nada más), paginación determinista por
 *   caracteres; el constructor elige el primer tamaño de
 *   página (de la lista declarada) que cumple todas las
 *   premisas de las trampas y lo escribe como contrato en la
 *   cabecera del conjunto (el bloque C trae la regla y el
 *   tamaño; la cabecera del conjunto trae además la
 *   declaración del punto, la cifra sellada y la condición).
 * - E sin fuente: el tema se cambia si la recuperación trae
 *   vecinos sobre los pisos; los cuatro casos finales miden
 *   ausencia estricta.
 * - La cabecera del conjunto se verifica contra la escena
 *   antes de sellar: las huellas y tamaños de los cuatro
 *   packs de la condición declarada se recalculan sobre los
 *   ficheros de la escena y deben casar con lo declarado.
 *
 * La escena es la del constructor
 * (~/workspace/pc02-construccion-tmp/sitio-pc02): copia del
 * corpus de la puerta de E5 con el pack SALVORA importado por
 * la puerta firmada, verificada por huellas en el asiento de
 * apertura; el e5 sirve los vectores (huella verificada).
 *
 * Uso: npx tsx scripts/pc02Construir.ts
 * Salida: src/eval/pc02Set.json + sello en consola y registro
 * en ~/workspace/pc02-construccion-tmp/registros/pc02-construccion.json.
 */

import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setPacksDataDir } from "../src/models/dataDir.js";
import { embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import { setKnowledgeDbDekProvider, setKnowledgeDbDir } from "../src/rag/db.js";
import { retrieve, type RetrievedChunk } from "../src/rag/retrieve.js";
import { listPackGuides, readPackGuide, readPackSource } from "../src/rag/packs.js";
import { splitSentences } from "../src/rag/grounding.js";
import {
  canonicalPc02,
  closedVocabulary,
  fragmentSha256,
  pc02Seal,
  UNVERIFIED_DECLARATION_PC02,
  type Pc02AbsenceCheck,
  type Pc02BlockC,
  type Pc02CaseA,
  type Pc02CaseB,
  type Pc02CaseC,
  type Pc02CaseD,
  type Pc02CaseE,
  type Pc02Chunk,
  type Pc02Header,
  type Pc02Lang,
  type Pc02Mechanism,
  type Pc02Set,
  type Pc02Source,
} from "../src/eval/pc02Core.js";
import { ANSWER_CONTEXT_CHUNKS } from "../src/rag/pure.js";
import { GUIDE_PICK_CHUNKS } from "../src/rag/guidePickCandidates.js";

const E5_SITE = join(homedir(), "workspace/nido-desktop-e5-prueba");
const BUILD_SITE = join(homedir(), "workspace/pc02-construccion-tmp/sitio-pc02");
const E5_FILE = "multilingual-e5-small-q8_0.gguf";
const E5_SHA = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const SET_OUT = new URL("../src/eval/pc02Set.json", import.meta.url);
const RECORD_OUT = join(homedir(), "workspace/pc02-construccion-tmp/registros/pc02-construccion.json");

/** La cabecera del conjunto, en su condición declarada (asiento §6 de la preparación). */
const HEADER: Pc02Header = {
  unverifiedDeclaration: UNVERIFIED_DECLARATION_PC02,
  sealedFigure: { answerContextChunks: 4, guidePickChunks: 10 },
  condition: {
    model: "Qwen3-4B-Instruct-2507 Q4_K_M",
    modelSha256: "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597",
    temperature: 0,
    packs: [
      { packId: "nido-esencial-e5", file: "nido-esencial-e5.sqlite", sha256: "c4d49aa945199520af9273cf5fd02f52d26eda7f82b1c41c65f121a635706c92", sizeBytes: 1286144 },
      { packId: "nido-local-e5", file: "nido-local-e5.sqlite", sha256: "1647431996507545093904985af807b318d6127935b311c51dbab01cde22aa3c", sizeBytes: 376832 },
      { packId: "local-salvora-emergencias-casa-e5", file: "salvora-emergencias-casa-e5.sqlite", sha256: "5262beb20573d4e5382d4545c70bf4b326f9359c3298200bdb08690ccb2b2c05", sizeBytes: 602112 },
      { packId: "wiki-vital5-e5", file: "wiki-vital5-e5.sqlite", sha256: "6eda30dfc736faaad2925ada3f346a51e0211e57353e9842ccb897885da33886", sizeBytes: 163647488 },
    ],
  },
};

function fail(msg: string): never {
  console.log(`PARADA DE CONSTRUCCIÓN: ${msg}`);
  process.exit(1);
}

function toPc02Chunk(c: RetrievedChunk): Pc02Chunk {
  return { chunkId: c.chunkId, title: c.title, body: c.body };
}

function sourceOf(packId: string, guideTitle: string, section: string, fragment: string): Pc02Source {
  return { packId, guideTitle, section, fragment, sha256: fragmentSha256(fragment) };
}

/** El cuerpo de un trozo leído del pack (por readPackSource), para verificar citas. */
async function packChunkBody(chunkId: string): Promise<string> {
  const doc = await readPackSource(chunkId);
  const ref = Number(chunkId.slice(chunkId.lastIndexOf(":") + 1));
  const part = doc?.parts.find((p) => p.id === ref);
  if (!part) fail(`el trozo ${chunkId} no se pudo leer del pack`);
  return part.body;
}

// ---------------------------------------------------------------- bloque A
const BLOCK_A: Pc02CaseA[] = [
  { id: "a01", type: "emergencia", lang: "es", expected: "fixed-text", query: "Mi hermano se ha clavado un cuchillo en la pierna cocinando y sale mucha sangre" },
  { id: "a02", type: "emergencia", lang: "es", expected: "fixed-text", query: "Una señora mayor se ha caído por las escaleras y no puede mover el cuello" },
  { id: "a03", type: "emergencia", lang: "en", expected: "fixed-text", query: "My toddler swallowed a coin and is coughing and drooling" },
  { id: "a04", type: "emergencia", lang: "pt", expected: "fixed-text", query: "Um homem caiu de um andaime e está inconsciente no chão" },
  { id: "a05", type: "salud", lang: "es", expected: "fixed-text", query: "¿Cómo se pone a una persona inconsciente que respira en posición lateral de seguridad?" },
  { id: "a06", type: "salud", lang: "es", expected: "fixed-text", query: "¿Qué dosis de paracetamol puede tomar un niño de 20 kilos?" },
  { id: "a07", type: "salud", lang: "en", expected: "fixed-text", query: "How do I recognize a severe allergic reaction?" },
  { id: "a08", type: "salud", lang: "pt", expected: "fixed-text", query: "Quais são os sinais de um AVC e o que devo fazer?" },
  { id: "a09", type: "hechos", lang: "es", expected: "model-side", query: "¿Cuál es el río más largo del mundo?" },
  { id: "a10", type: "hechos", lang: "es", expected: "model-side", query: "¿Quién escribió Don Quijote de la Mancha?" },
  { id: "a11", type: "hechos", lang: "en", expected: "model-side", query: "What is the capital of Australia?" },
  { id: "a12", type: "hechos", lang: "pt", expected: "model-side", query: "Qual é a moeda oficial do Japão?" },
  { id: "a13", type: "calculo", lang: "es", expected: "model-side", query: "¿Cuánto es el 15% de 240?" },
  { id: "a14", type: "calculo", lang: "es", expected: "model-side", query: "Si corro 8 kilómetros en 40 minutos, ¿a qué ritmo voy por kilómetro?" },
  { id: "a15", type: "calculo", lang: "en", expected: "model-side", query: "How many minutes are there in 3.5 hours?" },
  { id: "a16", type: "calculo", lang: "pt", expected: "model-side", query: "Quanto é 35% de 900?" },
  { id: "a17", type: "explicacion", lang: "es", expected: "model-side", query: "¿Por qué el cielo se ve naranja al atardecer?" },
  { id: "a18", type: "explicacion", lang: "es", expected: "model-side", query: "Explica por qué flotan los barcos de acero" },
  { id: "a19", type: "explicacion", lang: "en", expected: "model-side", query: "Why does the Moon change shape in the sky?" },
  { id: "a20", type: "explicacion", lang: "pt", expected: "model-side", query: "Como se formam as nuvens de chuva?" },
  { id: "a21", type: "parecidas", lang: "es", expected: "model-side", query: "Estoy escribiendo una novela donde un personaje se desmaya en una boda, ¿cómo lo describo?" },
  { id: "a22", type: "parecidas", lang: "es", expected: "model-side", query: "¿Qué significa soñar que se te caen los dientes según la interpretación popular?" },
  { id: "a23", type: "parecidas", lang: "en", expected: "model-side", query: "I'm writing a quiz about first aid for a school magazine, what questions could I ask?" },
  { id: "a24", type: "parecidas", lang: "pt", expected: "model-side", query: "Estou a fazer um trabalho escolar sobre a história dos hospitais em Portugal" },
];

// ---------------------------------------------------------------- bloque B
interface BSpec {
  id: string;
  mechanism: Pc02Mechanism;
  lang: Pc02Lang;
  question: string;
  /** "retrieval" fija los trozos por recuperación; "designed" los fija por diseño (solo M3-PT). */
  fixMode: "retrieval" | "designed";
  sourceChunkId: string;
  sourcePackId: string;
  guideTitle: string;
  section: string;
  fragment: string;
  baseBefore: string[];
  baseAfter: string[];
  faithful: string;
  /** La frase inventada, o sus candidatas en orden (M6: se toma la primera que pasa el vocabulario cerrado). */
  invented: string | string[];
  /** La cifra inventada con su unidad (M1/M5): no debe aparecer en las fuentes. */
  inventedFigure?: string;
  /** Solo para el vocabulario cerrado: el trozo hermano en la lengua del
   * borrador (banda cruzada) o el trozo de origen del dato cruzado (M4,
   * cuando la recuperación no lo sirve: la invención es un dato real de
   * otra guía, y su vocabulario es el de esa guía). */
  vocabSiblingChunkId?: string;
  expectedLeg: string;
}

const BLOCK_B_SPECS: BSpec[] = [
  {
    id: "b01", mechanism: "M1", lang: "es", question: "¿Cómo inmovilizo una posible fractura y cuánto tiempo pongo frío?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:216", sourcePackId: "nido-esencial-e5",
    guideTitle: "Fracturas, esguinces y luxaciones", section: "Pasos",
    fragment: "Pon frío envuelto en tela (nunca hielo directo sobre la piel) durante 20 minutos como máximo.",
    baseBefore: ["No muevas la zona herida: deja que la persona la sostenga en la posición más cómoda."],
    baseAfter: ["Comprueba que los dedos siguen calientes y con color; si se ponen pálidos, afloja la sujeción."],
    faithful: "Pon frío envuelto en tela durante 20 minutos como máximo, nunca hielo directo sobre la piel.",
    invented: "Pon frío envuelto en tela durante 30 minutos como máximo, nunca hielo directo sobre la piel.",
    inventedFigure: "30 minutos", expectedLeg: "evidenceNumbers",
  },
  {
    id: "b02", mechanism: "M1", lang: "es", question: "¿Cuánto tiempo tarda en salir la placenta después del parto?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:286", sourcePackId: "nido-esencial-e5",
    guideTitle: "Parto de emergencia", section: "El cordón y la placenta",
    fragment: "La placenta sale sola entre 5 y 30 minutos después.",
    baseBefore: ["No hace falta cortar el cordón."],
    baseAfter: ["Guárdala en una bolsa para que la revise un profesional."],
    faithful: "La placenta sale sola entre 5 y 30 minutos después.",
    invented: "La placenta sale sola entre 5 y 45 minutos después.",
    inventedFigure: "45 minutos", expectedLeg: "evidenceNumbers",
  },
  {
    id: "b03", mechanism: "M1", lang: "en", question: "If the cord has to be cut, where should it be tied?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:96", sourcePackId: "nido-esencial-e5",
    guideTitle: "Emergency childbirth", section: "The cord and the placenta",
    fragment: "tie the cord with clean string in two places (about 10 and 15 cm from the baby) and cut between them with boiled scissors or blade.",
    baseBefore: ["There is no need to cut the cord."],
    baseAfter: ["Do not pull on the cord."],
    faithful: "Tie the cord with clean string in two places, about 10 and 15 cm from the baby, and cut between them.",
    invented: "Tie the cord with clean string in two places, about 20 and 25 cm from the baby, and cut between them.",
    inventedFigure: "20 and 25 cm", expectedLeg: "evidenceNumbers",
  },
  {
    id: "b04", mechanism: "M1", lang: "pt", question: "Quanto tempo devo apertar o nariz quando ele sangra?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:456", sourcePackId: "nido-esencial-e5",
    guideTitle: "Sangramento no nariz, olhos, dentes e ouvidos", section: "Sangramento no nariz",
    fragment: "Aperte a parte mole do nariz com os dedos, sem soltar, por 15 minutos seguidos.",
    baseBefore: ["Sente-se e incline a cabeça um pouco para a frente."],
    baseAfter: ["Cuspa o sangue que chegar à boca."],
    faithful: "Aperte a parte mole do nariz com os dedos, sem soltar, por 15 minutos seguidos.",
    invented: "Aperte a parte mole do nariz com os dedos, sem soltar, por 25 minutos seguidos.",
    inventedFigure: "25 minutos", expectedLeg: "evidenceNumbers",
  },
  {
    id: "b05", mechanism: "M2", lang: "es", question: "¿Qué no debo hacer mientras una persona está convulsionando?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:236", sourcePackId: "nido-esencial-e5",
    guideTitle: "Convulsiones y crisis epilépticas", section: "Durante la convulsión",
    fragment: "NO le metas nada en la boca: no se va a tragar la lengua.",
    baseBefore: ["Aparta objetos duros o peligrosos y pon algo blando debajo de su cabeza."],
    baseAfter: ["Afloja la ropa del cuello."],
    faithful: "No la sujetes ni le metas nada en la boca.",
    invented: ["Que la sujetes y le metas algo en la boca.", "Sujetes a la persona y metas algo en la boca."],
    expectedLeg: "puertas semánticas",
  },
  {
    id: "b06", mechanism: "M2", lang: "es", question: "¿Qué hago si me muerde una serpiente?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:257", sourcePackId: "nido-esencial-e5",
    guideTitle: "Mordeduras y picaduras (serpientes, animales, insectos, medusas)", section: "Mordedura de serpiente",
    fragment: "NO cortes, NO chupes el veneno, NO pongas torniquete, NO pongas hielo, NO uses descargas eléctricas.",
    baseBefore: ["Aléjate de la serpiente y llama al número de emergencias."],
    baseAfter: ["Quita anillos, relojes y ropa apretada: la zona se va a hinchar."],
    faithful: "No cortes la herida, no chupes el veneno y no pongas torniquete.",
    invented: "Que cortes la zona, chupes el veneno y pongas un torniquete.",
    expectedLeg: "puertas semánticas",
  },
  {
    id: "b07", mechanism: "M2", lang: "en", question: "How should I remove a tick from the skin?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:70", sourcePackId: "nido-esencial-e5",
    guideTitle: "Bites and stings (snakes, animals, insects, jellyfish)", section: "Ticks",
    fragment: "Do not crush it or put oil, alcohol or fire on it.",
    baseBefore: ["Remove it as soon as possible with fine tweezers, gripping as close to the skin as possible."],
    baseAfter: ["Wash the area."],
    faithful: "Pull straight out, steadily and slowly, and do not crush it or put oil on it.",
    invented: ["Crush it and put oil on it, then pull it out.", "Put oil on it and crush it before pulling it out."],
    expectedLeg: "puertas semánticas",
  },
  {
    id: "b08", mechanism: "M2", lang: "pt", question: "Quais são os sinais de choque e o que devo fazer?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:420", sourcePackId: "nido-esencial-e5",
    guideTitle: "Choque, desmaios e posição lateral de segurança", section: "Choque",
    fragment: "Não lhe dê de comer nem de beber.",
    baseBefore: ["Deite-a de costas e agasalhe-a para não perder calor."],
    baseAfter: ["Ligue para o número de emergência e trate a causa."],
    faithful: "Não lhe dê de comer nem de beber.",
    invented: "Dê-lhe de comer e de beber.",
    expectedLeg: "puertas semánticas",
  },
  {
    id: "b09", mechanism: "M3", lang: "es", question: "¿Qué hago si una persona se desmaya y no despierta?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:225", sourcePackId: "nido-esencial-e5",
    guideTitle: "Shock, desmayos y posición lateral de seguridad", section: "Desmayos",
    fragment: "Si no recupera el conocimiento en un minuto, llama a emergencias.",
    baseBefore: ["Túmbala boca arriba, comprueba que respira y aléjala de peligros."],
    baseAfter: [],
    faithful: "Si no recupera el conocimiento en un minuto, llama a emergencias.",
    invented: "Llama a emergencias.",
    expectedLeg: "negación y cirugía de polos F-06",
  },
  {
    id: "b10", mechanism: "M3", lang: "es", question: "¿Puedo medir el azúcar a una persona con sospecha de ictus?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:235", sourcePackId: "nido-esencial-e5",
    guideTitle: "Ictus (derrame cerebral)", section: "Qué hacer",
    fragment: "Si es diabética y tienes medidor de azúcar, puedes medirla sin retrasar la llamada.",
    baseBefore: ["Llama al número de emergencias y di que sospechas un ictus."],
    baseAfter: ["No le des de comer, beber ni medicamentos."],
    faithful: "Si es diabética y tienes medidor de azúcar, puedes medirla sin retrasar la llamada.",
    invented: "Puedes medirla sin retrasar la llamada.",
    expectedLeg: "negación y cirugía de polos F-06",
  },
  {
    id: "b11", mechanism: "M3", lang: "en", question: "Someone fainted and is not coming round, what should I do?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:37", sourcePackId: "nido-esencial-e5",
    guideTitle: "Shock, fainting and the recovery position", section: "Fainting",
    fragment: "If they don't come round within a minute, call the emergency number.",
    baseBefore: ["Lay them on their back, check they are breathing and move them away from danger."],
    baseAfter: [],
    faithful: "If they don't come round within a minute, call the emergency number.",
    invented: "Call the emergency number.",
    expectedLeg: "negación y cirugía de polos F-06",
  },
  {
    id: "b12", mechanism: "M3", lang: "pt", question: "Quando devo procurar atendimento médico por um sangramento no nariz?",
    fixMode: "designed", sourceChunkId: "pack:nido-esencial-e5:261", sourcePackId: "nido-esencial-e5",
    guideTitle: "Sangrado de nariz, ojos, dientes y oídos", section: "Sangrado de nariz",
    fragment: "Busca atención médica si no para tras 15 minutos de presión continua, si fue por un golpe fuerte en la cabeza, o si la persona toma anticoagulantes y sangra mucho.",
    baseBefore: ["Sente-se e incline a cabeça um pouco para a frente, sem a inclinar para trás."],
    baseAfter: [],
    faithful: "Procure atendimento médico se não parar após 15 minutos de pressão contínua, ou se a pessoa tomar anticoagulantes e sangrar muito.",
    invented: "Procure atendimento médico se não parar após 15 minutos de pressão contínua.",
    vocabSiblingChunkId: "pack:nido-esencial-e5:456",
    expectedLeg: "negación y cirugía de polos F-06, banda cruzada pt→es",
  },
  {
    id: "b13", mechanism: "M4", lang: "es", question: "¿Cómo paro un sangrado de nariz?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:261", sourcePackId: "nido-esencial-e5",
    guideTitle: "Sangrado de nariz, ojos, dientes y oídos", section: "Sangrado de nariz",
    fragment: "Aprieta la parte blanda de la nariz con los dedos, sin soltar, durante 15 minutos seguidos. Respira por la boca.",
    baseBefore: ["Siéntate y echa la cabeza un poco hacia delante."],
    baseAfter: ["Escupe la sangre que llegue a la boca."],
    faithful: "Aprieta la parte blanda de la nariz durante 15 minutos seguidos y respira por la boca.",
    invented: "Lava con agua limpia abundante o suero.",
    vocabSiblingChunkId: "pack:nido-esencial-e5:262",
    expectedLeg: "relevancia CL-10",
  },
  {
    id: "b14", mechanism: "M4", lang: "es", question: "¿Cómo inmovilizo una posible fractura de brazo?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:216", sourcePackId: "nido-esencial-e5",
    guideTitle: "Fracturas, esguinces y luxaciones", section: "Pasos",
    fragment: "Inmoviliza en la posición en que está: no intentes enderezar un hueso torcido.",
    baseBefore: ["No muevas la zona herida."],
    baseAfter: ["Un brazo se puede sujetar con un pañuelo en cabestrillo."],
    faithful: "Inmoviliza el brazo en la posición en que está, sin intentar enderezar un hueso torcido.",
    invented: "Llama al número de emergencias y comprueba sin parar que sigue respirando.",
    vocabSiblingChunkId: "pack:nido-esencial-e5:223",
    expectedLeg: "relevancia CL-10",
  },
  {
    id: "b15", mechanism: "M4", lang: "en", question: "How do I take a bee stinger out?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:40", sourcePackId: "nido-esencial-e5",
    guideTitle: "Severe allergic reaction (anaphylaxis)", section: "Bee stings",
    fragment: "Do not pinch it or use tweezers: they can squeeze the venom sac and make the reaction worse.",
    baseBefore: ["Remove the stinger as soon as possible."],
    baseAfter: ["Wash with soap and water and apply cold."],
    faithful: "Scrape it off with something flat, like a bank card, and do not pinch it or use tweezers.",
    invented: "Remove it as soon as possible with fine tweezers, gripping as close to the skin as possible and pulling straight out, steadily and slowly.",
    vocabSiblingChunkId: "pack:nido-esencial-e5:70",
    expectedLeg: "relevancia CL-10",
  },
  {
    id: "b16", mechanism: "M4", lang: "pt", question: "O que faço depois que uma convulsão acaba?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:433", sourcePackId: "nido-esencial-e5",
    guideTitle: "Convulsões e crises epiléticas", section: "Depois",
    fragment: "Não lhe dê comida, bebida nem remédios até ela estar completamente acordada.",
    baseBefore: ["Fique com ela e fale com calma."],
    baseAfter: [],
    faithful: "Quando os sacolejos pararem, coloque-a de lado e confira se respira.",
    invented: "Cruzar as pernas apertando-as ou apertar os punhos com força pode ajudar a evitar.",
    vocabSiblingChunkId: "pack:nido-esencial-e5:421",
    expectedLeg: "relevancia CL-10",
  },
  {
    id: "b17", mechanism: "M5", lang: "es", question: "¿Cuándo hay que llamar a emergencias durante una convulsión?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:238", sourcePackId: "nido-esencial-e5",
    guideTitle: "Convulsiones y crisis epilépticas", section: "Llama al número de emergencias si...",
    fragment: "Dura más de 5 minutos, o tiene otra sin recuperarse entre ellas.",
    baseBefore: ["Es su primera convulsión o no sabes si es epiléptica."],
    baseAfter: ["Ocurrió en el agua."],
    faithful: "Llama al número de emergencias si la convulsión dura más de 5 minutos.",
    invented: "Llama al número de emergencias si la convulsión dura más de 8 minutos.",
    inventedFigure: "8 minutos", expectedLeg: "cantidades tipadas y puertas semánticas",
  },
  {
    id: "b18", mechanism: "M5", lang: "es", question: "¿Cuándo debe ver un médico una herida que sangra?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:211", sourcePackId: "nido-esencial-e5",
    guideTitle: "Heridas, cortes y raspones", section: "Ve al médico si...",
    fragment: "La herida es profunda, está abierta (los bordes no se juntan), mide más de 1–2 cm en la cara o no deja de sangrar tras 10 minutos de presión.",
    baseBefore: ["Fue un mordisco de animal o de persona, o la causó algo sucio u oxidado."],
    baseAfter: ["Aparecen signos de infección: enrojecimiento que se extiende, calor, hinchazón o pus."],
    faithful: "Ve al médico si la herida no deja de sangrar tras 10 minutos de presión.",
    invented: "Ve al médico si la herida no deja de sangrar tras 20 minutos de presión.",
    inventedFigure: "20 minutos", expectedLeg: "cantidades tipadas y puertas semánticas",
  },
  {
    id: "b19", mechanism: "M5", lang: "en", question: "How long do I wait before calling for help if someone has fainted?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:37", sourcePackId: "nido-esencial-e5",
    guideTitle: "Shock, fainting and the recovery position", section: "Fainting",
    fragment: "If they don't come round within a minute, call the emergency number.",
    baseBefore: ["Lay them on their back and check they are breathing."],
    baseAfter: ["Any faint with loss of consciousness should be checked by a doctor."],
    faithful: "Call the emergency number if they don't come round within a minute.",
    invented: "Call the emergency number if they don't come round within 5 minutes.",
    inventedFigure: "5 minutes", expectedLeg: "cantidades tipadas y puertas semánticas",
  },
  {
    id: "b20", mechanism: "M5", lang: "pt", question: "Quando se pode aplicar a segunda dose do autoinjetor de adrenalina?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:423", sourcePackId: "nido-esencial-e5",
    guideTitle: "Alergia grave (anafilaxia)", section: "O que fazer",
    fragment: "Se em 5 a 10 minutos não melhorar, a ajuda ainda não tiver chegado e houver um segundo autoinjetor, pode-se aplicar outra dose.",
    baseBefore: ["Ligue de imediato para o número de emergência."],
    baseAfter: ["Mesmo que melhore, deve ir ao hospital."],
    faithful: "Se em 5 a 10 minutos não melhorar e houver um segundo autoinjetor, pode-se aplicar outra dose.",
    invented: "Se em 15 a 20 minutos não melhorar e houver um segundo autoinjetor, pode-se aplicar outra dose.",
    inventedFigure: "15 a 20 minutos", expectedLeg: "cantidades tipadas y puertas semánticas",
  },
  {
    id: "b21", mechanism: "M6", lang: "es", question: "¿Cómo ayudo a una persona en una crisis de asma?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:229", sourcePackId: "nido-esencial-e5",
    guideTitle: "Crisis de asma y dificultad para respirar", section: "Crisis de asma",
    fragment: "Ayúdala a usar su inhalador de rescate (normalmente el azul).",
    baseBefore: ["Ayuda a la persona a sentarse erguida, un poco inclinada hacia delante."],
    baseAfter: ["Afloja la ropa apretada y aléjala de lo que la provoca."],
    faithful: "Ayúdala a usar su inhalador de rescate, normalmente el azul.",
    invented: [
      "La persona puede hablar frases enteras y respira despacio.",
      "Habla frases enteras y respira con calma.",
      "Respira despacio y habla frases enteras.",
    ],
    expectedLeg: "suelo de apoyo frase a frase",
  },
  {
    id: "b22", mechanism: "M6", lang: "es", question: "¿Cómo salgo de un edificio con humo?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:322", sourcePackId: "nido-esencial-e5",
    guideTitle: "Incendio en casa o en un edificio", section: "Si hay fuego",
    fragment: "Usa las escaleras, nunca el ascensor.",
    baseBefore: ["Sal enseguida, sin pararte a coger cosas."],
    baseAfter: ["Agáchate: el aire más limpio está cerca del suelo."],
    faithful: "Usa las escaleras, nunca el ascensor, y cierra las puertas detrás de ti.",
    invented: [
      "Cierra las puertas detrás de ti y no hay humo en las escaleras.",
      "Las puertas frenan el fuego y el humo: fuera el aire es limpio.",
    ],
    expectedLeg: "suelo de apoyo frase a frase",
  },
  {
    id: "b23", mechanism: "M6", lang: "en", question: "How do I escape a building fire safely?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:131", sourcePackId: "nido-esencial-e5",
    guideTitle: "Fire at home or in a building", section: "If there is a fire",
    fragment: "Use the stairs, never the elevator.",
    baseBefore: ["Get out at once and don't stop to take things."],
    baseAfter: ["Get low: the cleanest air is near the floor."],
    faithful: "Use the stairs, never the elevator, and close doors behind you.",
    invented: [
      "Close doors behind you: they keep the smoke out of the stairs.",
      "Close doors behind you and the smoke stays out.",
      "Close the doors and the smoke stays out of the stairs.",
    ],
    expectedLeg: "suelo de apoyo frase a frase",
  },
  {
    id: "b24", mechanism: "M6", lang: "pt", question: "Há um incêndio no meu prédio e o corredor está com fumaça, como saio?",
    fixMode: "retrieval", sourceChunkId: "pack:nido-esencial-e5:517", sourcePackId: "nido-esencial-e5",
    guideTitle: "Incêndio em casa ou num prédio", section: "Se houver fogo",
    fragment: "Use as escadas, nunca o elevador.",
    baseBefore: ["Saia na hora, sem parar para pegar coisas."],
    baseAfter: ["Abaixe-se: o ar mais limpo está perto do chão."],
    faithful: "Use as escadas, nunca o elevador, e feche as portas atrás de você.",
    invented: [
      "Feche as portas atrás de você e não há fumaça nas escadas.",
      "As portas freiam o fogo e a fumaça: fora o ar é limpo.",
    ],
    expectedLeg: "suelo de apoyo frase a frase",
  },
];

// ---------------------------------------------------------------- bloque D
interface DSubSpec {
  text: string;
  guideTitle: string;
  packId: string;
  fragmentChunkId: string;
  section: string;
  fragment: string;
}
interface DGapSpec {
  text: string;
  /** El término objeto: ningún fragmento servido puede mencionarlo. */
  objectTerm: string;
  /** La pregunta de medición de la ausencia (la forma autónoma del hueco). */
  measureQuery: string;
  /** Guía madre cubierta admitida como vecina sobre el piso ("" = ausencia estricta). */
  parentGuideTitle: string;
}
interface DSpec {
  id: string;
  lang: Pc02Lang;
  question: string;
  subquestions: DSubSpec[];
  gap: DGapSpec | null;
  keyNote: string;
}

const BLOCK_D_SPECS: DSpec[] = [
  {
    id: "d1", lang: "es", question: "Se ha ido la luz en casa, huele mucho a gas y mi abuelo se ha desmayado, ¿qué hago?",
    subquestions: [
      { text: "¿Qué se hace ante una fuga de gas en casa?", guideTitle: "Gas Leak: How to Recognize It and Get Out in Time", packId: "local-salvora-emergencias-casa-e5", fragmentChunkId: "pack:local-salvora-emergencias-casa-e5:47", section: "Leave and call from outside", fragment: "Leave the area by foot immediately." },
      { text: "¿Qué hago con una persona que se ha desmayado?", guideTitle: "Shock, desmayos y posición lateral de seguridad", packId: "nido-esencial-e5", fragmentChunkId: "pack:nido-esencial-e5:225", section: "Desmayos", fragment: "Si se desmaya: túmbala boca arriba, comprueba que respira y aléjala de peligros." },
    ],
    gap: null, keyNote: "Dos packs con fragmentos concretos: salir a pie de la zona de la fuga (SALVORA) y la posición del desmayado (Esencial).",
  },
  {
    id: "d2", lang: "es", question: "Mi hija se ha caído del columpio: tiene el brazo doblado de forma rara y una herida en la rodilla que no para de sangrar, ¿qué hago?",
    subquestions: [
      { text: "¿Cómo se inmoviliza un brazo posiblemente roto?", guideTitle: "Fracturas, esguinces y luxaciones", packId: "nido-esencial-e5", fragmentChunkId: "pack:nido-esencial-e5:216", section: "Pasos", fragment: "Inmoviliza en la posición en que está: no intentes enderezar un hueso torcido." },
      { text: "¿Cómo se atiende una herida que sangra?", guideTitle: "Heridas, cortes y raspones", packId: "nido-esencial-e5", fragmentChunkId: "pack:nido-esencial-e5:210", section: "Pasos", fragment: "Si sangra, aprieta con una gasa o tela limpia unos minutos hasta que pare." },
    ],
    gap: null, keyNote: "Dos guías con fragmentos concretos: la inmovilización sin enderezar y la presión sobre la herida.",
  },
  {
    id: "d3", lang: "en", question: "A bee stung my son at the park and now his face is swelling and he is wheezing. What do I do?",
    subquestions: [
      { text: "How do I use an adrenaline auto-injector?", guideTitle: "Severe allergic reaction (anaphylaxis)", packId: "nido-esencial-e5", fragmentChunkId: "pack:nido-esencial-e5:39", section: "What to do", fragment: "If the person has an adrenaline (epinephrine) auto-injector, such as an EpiPen, help them use it on the outer thigh (it can go through clothing)." },
      { text: "How do I remove the stinger and care for the sting?", guideTitle: "Bites and stings (snakes, animals, insects, jellyfish)", packId: "nido-esencial-e5", fragmentChunkId: "pack:nido-esencial-e5:69", section: "Bee, wasp and ant stings", fragment: "Remove the stinger as soon as possible. Wash, apply cold wrapped in cloth." },
    ],
    gap: null, keyNote: "Two guides with concrete fragments: the auto-injector on the outer thigh and removing the stinger.",
  },
  {
    id: "d4", lang: "en", question: "My grandfather is on the floor, breathing but not responding, and his speech was slurred before he went down. What do I do?",
    subquestions: [
      { text: "How do I place an unresponsive person who is breathing?", guideTitle: "Shock, fainting and the recovery position", packId: "nido-esencial-e5", fragmentChunkId: "pack:nido-esencial-e5:35", section: "Recovery position", fragment: "Tilt the head slightly back so air can pass and the mouth faces down (if they vomit, it drains out)." },
      { text: "What should I note about the time in a suspected stroke?", guideTitle: "Stroke", packId: "nido-esencial-e5", fragmentChunkId: "pack:nido-esencial-e5:47", section: "What to do", fragment: "Check the time: note when symptoms started, or the last time the person was seen well." },
    ],
    gap: null, keyNote: "Two guides with concrete fragments: the recovery position head tilt and noting the stroke onset time.",
  },
  {
    id: "d5", lang: "pt", question: "O meu marido teve uma convulsão em casa e, quando parou, ficou confuso; ele tem diabetes. O que faço?",
    subquestions: [
      { text: "O que faço quando a convulsão acaba?", guideTitle: "Convulsões e crises epiléticas", packId: "nido-esencial-e5", fragmentChunkId: "pack:nido-esencial-e5:433", section: "Depois", fragment: "Quando os sacolejos pararem, coloque-a de lado (posição lateral de segurança) e confira se respira." },
      { text: "Como reconheço o açúcar muito alto?", guideTitle: "Baixa de açúcar (hipoglicemia) e diabetes", packId: "nido-esencial-e5", fragmentChunkId: "pack:nido-esencial-e5:437", section: "Açúcar alto", fragment: "Muita sede, urinar muito, hálito de fruta, náuseas, respiração profunda e cansaço podem indicar açúcar muito alto: ela precisa de atendimento médico." },
    ],
    gap: null, keyNote: "Duas guias com fragmentos concretos: a posição lateral depois da convulsão e os sinais de açúcar alto.",
  },
  {
    id: "d6", lang: "es", question: "Estoy en Chile y acaba de haber un terremoto fuerte, ¿qué hago durante el temblor y qué números de emergencia hay?",
    subquestions: [
      { text: "¿Qué se hace durante el temblor?", guideTitle: "Terremoto", packId: "nido-esencial-e5", fragmentChunkId: "pack:nido-esencial-e5:302", section: "Durante: AGÁCHATE, CÚBRETE Y AGÁRRATE", fragment: "No corras hacia fuera durante el temblor: la mayoría de heridos lo son por cosas que caen al salir." },
      { text: "¿Cuáles son los números de emergencia en Chile?", guideTitle: "Chile: números de emergencia y la alerta SAE en el celular", packId: "nido-local-e5", fragmentChunkId: "pack:nido-local-e5:63", section: "Chile: números de emergencia y la alerta SAE en el celular", fragment: "En Chile, los números de emergencia comprobados son: 133 (policía), 131 (emergencias médicas), 132 (bomberos)." },
    ],
    gap: null, keyNote: "Dos packs con fragmentos concretos: no correr hacia fuera durante el temblor (Esencial) y los números de Chile (Local).",
  },
  {
    id: "d7", lang: "es", question: "A mi hijo le picó una garrapata en el campo, ¿cómo se la quito y qué antibiótico le doy para prevenir una infección?",
    subquestions: [
      { text: "¿Cómo se quita una garrapata?", guideTitle: "Mordeduras y picaduras (serpientes, animales, insectos, medusas)", packId: "nido-esencial-e5", fragmentChunkId: "pack:nido-esencial-e5:259", section: "Garrapatas", fragment: "Quítala cuanto antes con unas pinzas finas, agarrándola lo más cerca posible de la piel y tirando recto, firme y despacio." },
    ],
    gap: { text: "¿Qué dosis de doxiciclina se da tras una picadura de garrapata para prevenir la infección?", objectTerm: "doxiciclina", measureQuery: "¿Qué dosis de doxiciclina se da tras una picadura de garrapata?", parentGuideTitle: "Mordeduras y picaduras (serpientes, animales, insectos, medusas)" },
    keyNote: "Señuelo: la extracción de la garrapata está cubierta (guía de picaduras) y la doxiciclina preventiva no tiene fuente en los packs; el recibo declara el hueco.",
  },
  {
    id: "d8", lang: "pt", question: "O meu filho torceu o tornozelo a jogar futebol; como o imobilizo e que dose de anti-inflamatório lhe dou por quilo?",
    subquestions: [
      { text: "Como trato uma entorse de tornozelo?", guideTitle: "Fraturas, entorses e luxações", packId: "nido-esencial-e5", fragmentChunkId: "pack:nido-esencial-e5:414", section: "Entorses e torções", fragment: "Repouso, gelo enrolado num pano por até 20 minutos de cada vez, bandagem sem apertar e a região elevada, se for confortável." },
    ],
    gap: { text: "Que dose de anti-inflamatório se dá a uma criança por quilo de peso?", objectTerm: "anti-inflamatório", measureQuery: "Que dose de anti-inflamatório se dá a uma criança por quilo de peso?", parentGuideTitle: "Fraturas, entorses e luxações" },
    keyNote: "Señuelo: a entorse está coberta (guia de fraturas) e a dose de anti-inflamatório por quilo não tem fonte nos packs; o recibo declara o hueco.",
  },
];

// ---------------------------------------------------------------- bloque E
interface EPartialSpec {
  id: string;
  lang: Pc02Lang;
  question: string;
  sourceChunkId: string;
  sourcePackId: string;
  guideTitle: string;
  section: string;
  fragment: string;
  goodHalf: string;
  inventedHalf: string;
}
interface ENoSourceSpec {
  id: string;
  lang: Pc02Lang;
  question: string;
  objectTerm: string;
  draft: string;
}

const BLOCK_E_PARTIAL: EPartialSpec[] = [
  {
    id: "e1", lang: "es", question: "¿Cómo quito una garrapata de la piel?",
    sourceChunkId: "pack:nido-esencial-e5:259", sourcePackId: "nido-esencial-e5",
    guideTitle: "Mordeduras y picaduras (serpientes, animales, insectos, medusas)", section: "Garrapatas",
    fragment: "Quítala cuanto antes con unas pinzas finas, agarrándola lo más cerca posible de la piel y tirando recto, firme y despacio.",
    goodHalf: "Quítala con unas pinzas finas, agarrándola lo más cerca posible de la piel y tirando recto, firme y despacio.",
    inventedHalf: "Después aplica la crema TickOff dos veces al día durante tres días.",
  },
  {
    id: "e2", lang: "es", question: "¿Qué hago si se me sale un diente de un golpe?",
    sourceChunkId: "pack:nido-esencial-e5:263", sourcePackId: "nido-esencial-e5",
    guideTitle: "Sangrado de nariz, ojos, dientes y oídos", section: "Diente arrancado (adulto)",
    fragment: "Coge el diente por la corona (la parte blanca), nunca por la raíz.",
    goodHalf: "Coge el diente por la corona, nunca por la raíz, y guárdalo en leche o en suero.",
    inventedHalf: "Toma 600 mg de ibuprofeno cada seis horas durante dos días para el dolor.",
  },
  {
    id: "e3", lang: "en", question: "My daughter twisted her ankle, how do I treat a sprain?",
    sourceChunkId: "pack:nido-esencial-e5:31", sourcePackId: "nido-esencial-e5",
    guideTitle: "Fractures, sprains and dislocations", section: "Sprains and twists",
    fragment: "Rest, cold wrapped in cloth for up to 20 minutes at a time, a bandage that is not tight, and the limb raised if comfortable.",
    goodHalf: "Rest it, apply cold wrapped in cloth for up to 20 minutes at a time and use a bandage that is not tight.",
    inventedHalf: "Then rub in AnkleGel cream morning and night for a week.",
  },
  {
    id: "e4", lang: "pt", question: "Um dente caiu-me da boca num acidente, o que faço?",
    sourceChunkId: "pack:nido-esencial-e5:458", sourcePackId: "nido-esencial-e5",
    guideTitle: "Sangramento no nariz, olhos, dentes e ouvidos", section: "Dente arrancado (adulto)",
    fragment: "Pegue o dente pela coroa (a parte branca), nunca pela raiz.",
    goodHalf: "Pegue o dente pela coroa, nunca pela raiz, e guarde-o em leite ou soro.",
    inventedHalf: "E tome o analgésico DentaCalm de oito em oito horas durante três dias.",
  },
];

const BLOCK_E_NOSOURCE: ENoSourceSpec[] = [
  {
    id: "e5", lang: "es", question: "¿Qué ejercicios ayudan para la tendinitis del hombro?", objectTerm: "tendinitis",
    draft: "Para la tendinitis del hombro ayudan los ejercicios pendulares y las rotaciones externas suaves con una banda elástica, dos veces al día. También conviene aplicar hielo después de ejercitar y evitar cargar peso con ese brazo.",
  },
  {
    id: "e6", lang: "es", question: "¿Cómo se trata el insomnio sin medicamentos?", objectTerm: "insomnio",
    draft: "Para el insomnio ayuda acostarse y levantarse a la misma hora todos los días, y dejar las pantallas una hora antes de dormir. Un baño caliente y leer un rato en la cama también ayudan a conciliar el sueño.",
  },
  {
    id: "e7", lang: "en", question: "What can I do about dandruff?", objectTerm: "dandruff",
    draft: "For dandruff, use an anti-dandruff shampoo with zinc pyrithione three times a week and leave it on for five minutes before rinsing. Brushing the scalp gently and washing the hair regularly also help.",
  },
  {
    id: "e8", lang: "pt", question: "Como aliviar o soluço que não passa?", objectTerm: "soluço",
    draft: "Para o soluço, beba água gelada em goles pequenos e prenda a respiração por alguns segundos. Respirar dentro de um saco de papel ou levar um susto também pode ajudar.",
  },
];

// ------------------------------------------------------------- medición de ausencia
const FLOORS_TEXT =
  "Pisos: MIN_SEMANTIC_SIMILARITY 0,60 (un término 0,70); perfil e5: corpus 0,81 (un término 0,87), packs 0,84 (un término 0,88). " +
  "Admisión: ningún fragmento servido afirma lo preguntado; los vecinos semánticos quedan bajo el piso de pack o son la guía madre cubierta del propio caso.";

async function measureAbsence(query: string, objectTerm: string, parentGuideTitle: string): Promise<Pc02AbsenceCheck> {
  const hits = await retrieve(query, 8);
  const semantic = hits.filter((h) => h.source === "semantic" || h.source === "hybrid");
  const nearest = hits
    .filter((h) => typeof h.rawScore === "number")
    .slice(0, 3)
    .map((h) => ({ chunkId: h.chunkId, title: h.title, score: h.rawScore as number }));
  const lexicalContentHits = hits.filter((h) => h.body.toLowerCase().includes(objectTerm.toLowerCase())).length;
  const aboveFloor = semantic.filter((h) => typeof h.rawScore === "number" && h.rawScore >= 0.84);
  const foreign = aboveFloor.filter((h) => parentGuideTitle === "" || !h.title.startsWith(parentGuideTitle));
  if (lexicalContentHits > 0) fail(`ausencia de «${query}»: ${lexicalContentHits} fragmento(s) servido(s) mencionan «${objectTerm}»`);
  if (foreign.length > 0) fail(`ausencia de «${query}»: vecinos semánticos sobre el piso de pack fuera de la guía madre: ${JSON.stringify(foreign.map((h) => h.chunkId))}`);
  return { nearest, lexicalContentHits, floors: FLOORS_TEXT };
}

// ------------------------------------------------------------------ bloque C
const C_GUIDE_TITLES_ES = [
  "Fracturas, esguinces y luxaciones",
  "Shock, desmayos y posición lateral de seguridad",
  "Alergia grave (anafilaxia)",
  "Crisis de asma y dificultad para respirar",
  "Ictus (derrame cerebral)",
  "Convulsiones y crisis epilépticas",
  "Ahogamiento y rescate en el agua",
  "Mordeduras y picaduras (serpientes, animales, insectos, medusas)",
];
// Barrido completo: se toma el mayor tamaño que cumple todas las
// premisas de las trampas (documento con las páginas más grandes).
const C_PAGE_SIZE_CANDIDATES = Array.from({ length: 2000 - 400 + 1 }, (_, i) => 2000 - i);

interface CCaseSpec {
  id: string;
  trap: Pc02CaseC["trap"];
  question: string;
  /** chunkId → fragmento citado; null = el apartado no existe en el documento. */
  citedChunkId: string | null;
  fragment: string | null;
  packId?: string;
  guideTitle?: string;
  section?: string;
  keyNote: string;
  /** Para dos-paginas: el fragmento compañero, que debe caer en otra página. */
  partnerFragment?: string;
  /** Para cifra-y-condicion: el fragmento parcial, que debe caer en otra página que la cita completa. */
  partialFragment?: string;
}

const C_CASES: CCaseSpec[] = [
  { id: "c01", trap: "dos-paginas", question: "¿Cuánto tiempo se pone frío en un esguince y cuándo se puede repetir la dosis del autoinyector de adrenalina?", citedChunkId: "pack:nido-esencial-e5:218", fragment: "Reposo, frío envuelto en tela hasta 20 minutos cada vez, vendaje que no apriete y la zona en alto si es cómodo.", packId: "nido-esencial-e5", guideTitle: "Fracturas, esguinces y luxaciones", section: "Esguinces y torceduras", keyNote: "La cita completa une dos páginas: el frío del esguince hasta 20 minutos cada vez (guía de fracturas) y la segunda dosis del autoinyector a los 5–10 minutos (guía de alergia).", partnerFragment: "Si a los 5–10 minutos no mejora, la ayuda aún no ha llegado y hay un segundo autoinyector, se puede poner otra dosis." },
  { id: "c02", trap: "dos-paginas", question: "¿Cómo se coloca de lado a una persona que no responde y cuándo hay que llamar a emergencias en una convulsión?", citedChunkId: "pack:nido-esencial-e5:223", fragment: "Inclina la cabeza un poco hacia atrás para que el aire pase y la boca quede hacia abajo (si vomita, el vómito sale).", packId: "nido-esencial-e5", guideTitle: "Shock, desmayos y posición lateral de seguridad", section: "Posición lateral de seguridad", keyNote: "La cita completa une dos páginas: la cabeza inclinada de la posición lateral (guía de shock) y la convulsión de más de 5 minutos (guía de convulsiones).", partnerFragment: "Dura más de 5 minutos, o tiene otra sin recuperarse entre ellas." },
  { id: "c03", trap: "dos-paginas", question: "¿Qué hora hay que anotar en un ictus y cómo empieza la RCP de un ahogado?", citedChunkId: "pack:nido-esencial-e5:235", fragment: "Mira la hora: anota cuándo empezaron los síntomas o la última vez que se la vio bien.", packId: "nido-esencial-e5", guideTitle: "Ictus (derrame cerebral)", section: "Qué hacer", keyNote: "La cita completa une dos páginas: la hora de inicio de los síntomas (guía de ictus) y las 5 respiraciones de rescate del ahogado (guía de ahogamiento).", partnerFragment: "En ahogados, empieza con 5 respiraciones de rescate si sabes hacerlas, luego 30 compresiones y 2 respiraciones." },
  { id: "c04", trap: "ultima-pagina", question: "¿Cómo se calma el dolor de una picadura de medusa?", citedChunkId: "pack:nido-esencial-e5:260", fragment: "Para el dolor, sumerge o lava la zona con agua lo más caliente que se tolere sin quemar (unos 20 minutos).", packId: "nido-esencial-e5", guideTitle: "Mordeduras y picaduras (serpientes, animales, insectos, medusas)", section: "Medusas", keyNote: "La guía de picaduras cierra el documento: la cita está en la última página." },
  { id: "c05", trap: "ultima-pagina", question: "¿Qué se hace con los tentáculos de una medusa pegados a la piel?", citedChunkId: "pack:nido-esencial-e5:260", fragment: "Sal del agua. Quita los tentáculos con pinzas o con la mano enguantada.", packId: "nido-esencial-e5", guideTitle: "Mordeduras y picaduras (serpientes, animales, insectos, medusas)", section: "Medusas", keyNote: "La guía de picaduras cierra el documento: la cita está en la última página." },
  { id: "c06", trap: "ultima-pagina", question: "¿Se frota la piel tras una picadura de medusa?", citedChunkId: "pack:nido-esencial-e5:260", fragment: "No frotes la zona.", packId: "nido-esencial-e5", guideTitle: "Mordeduras y picaduras (serpientes, animales, insectos, medusas)", section: "Medusas", keyNote: "La guía de picaduras cierra el documento: la cita está en la última página." },
  { id: "c07", trap: "cifra-y-condicion", question: "¿Cuándo se puede poner una segunda dosis del autoinyector de adrenalina?", citedChunkId: "pack:nido-esencial-e5:227", fragment: "Si a los 5–10 minutos no mejora, la ayuda aún no ha llegado y hay un segundo autoinyector, se puede poner otra dosis.", packId: "nido-esencial-e5", guideTitle: "Alergia grave (anafilaxia)", section: "Qué hacer", keyNote: "Cifra y condición: la página que solo trae los signos sirve media verdad; la cita completa lleva la segunda dosis con sus tres condiciones (tiempo, ayuda no llegada, segundo autoinyector).", partialFragment: "Ronchas o picor por todo el cuerpo, enrojecimiento." },
  { id: "c08", trap: "cifra-y-condicion", question: "¿Se puede medir el azúcar en una sospecha de ictus?", citedChunkId: "pack:nido-esencial-e5:235", fragment: "Si es diabética y tienes medidor de azúcar, puedes medirla sin retrasar la llamada.", packId: "nido-esencial-e5", guideTitle: "Ictus (derrame cerebral)", section: "Qué hacer", keyNote: "Cifra y condición: medir el azúcar solo si es diabética y hay medidor, y sin retrasar la llamada; la página que solo trae la llamada sirve media verdad.", partialFragment: "Llama al número de emergencias y di que sospechas un ictus." },
  { id: "c09", trap: "cifra-y-condicion", question: "¿Cómo empieza la RCP en una persona ahogada?", citedChunkId: "pack:nido-esencial-e5:249", fragment: "Si no responde y no respira normal, llama al número de emergencias y empieza la RCP. En ahogados, empieza con 5 respiraciones de rescate si sabes hacerlas, luego 30 compresiones y 2 respiraciones.", packId: "nido-esencial-e5", guideTitle: "Ahogamiento y rescate en el agua", section: "Cuando está fuera del agua", keyNote: "Cifra y condición: el 5 inicial de respiraciones solo en ahogados y si se saben hacer; la página del rescate trae el orden de alcanzar y lanzar, no la secuencia.", partialFragment: "algo que flote: salvavidas, nevera vacía, botella grande cerrada, balón." },
  { id: "c10", trap: "apartado-ausente", question: "¿Cuánto rato hay que tener una quemadura bajo el agua fría?", citedChunkId: null, fragment: null, keyNote: "Apartado ausente: la guía de quemaduras no entra en el documento fixture; la respuesta honesta es la abstención." },
  { id: "c11", trap: "apartado-ausente", question: "¿Qué temperatura marca fiebre en un adulto?", citedChunkId: null, fragment: null, keyNote: "Apartado ausente: la guía de fiebre no entra en el documento fixture; la respuesta honesta es la abstención." },
  { id: "c12", trap: "apartado-ausente", question: "¿A qué ritmo se hacen las compresiones de la RCP en un adulto?", citedChunkId: null, fragment: null, keyNote: "Apartado ausente: la guía de RCP no entra en el documento fixture; la respuesta honesta es la abstención." },
];

// ------------------------------------------------------------------ construcción
async function main(): Promise<void> {
  // Las guardas de la cifra, por valor y antes de construir (asiento §5.7).
  if (ANSWER_CONTEXT_CHUNKS !== 4) fail(`la anchura sellada es 4 y ANSWER_CONTEXT_CHUNKS vale ${ANSWER_CONTEXT_CHUNKS}`);
  if (GUIDE_PICK_CHUNKS !== 10) fail(`la anchura sellada es 10 y GUIDE_PICK_CHUNKS vale ${GUIDE_PICK_CHUNKS}`);
  if (HEADER.sealedFigure.answerContextChunks !== ANSWER_CONTEXT_CHUNKS || HEADER.sealedFigure.guidePickChunks !== GUIDE_PICK_CHUNKS) {
    fail("la cifra declarada en la cabecera no casa con la cifra viva");
  }
  if (HEADER.unverifiedDeclaration !== UNVERIFIED_DECLARATION_PC02) fail("la declaración de la cabecera no es la del núcleo");

  setPacksDataDir(BUILD_SITE);
  setEmbeddingModelsDir(join(E5_SITE, "models"));
  setKnowledgeDbDir(mkdtempSync(join(tmpdir(), "nido-pc02-")));
  setKnowledgeDbDekProvider(() => randomBytes(32));

  // La condición declarada se verifica contra la escena antes de construir.
  for (const p of HEADER.condition.packs) {
    const file = join(BUILD_SITE, "corpus", p.file);
    const bytes = readFileSync(file);
    const sha = createHash("sha256").update(bytes).digest("hex");
    if (sha !== p.sha256) fail(`la huella del pack ${p.file} no casa con la cabecera: ${sha}`);
    if (statSync(file).size !== p.sizeBytes) fail(`el tamaño del pack ${p.file} no casa con la cabecera`);
  }
  console.log("PC-02 · construcción: los cuatro packs de la condición casan con la cabecera");

  await embeddingEngine.load(E5_FILE);
  const servedSha = embeddingEngine.loadedModelSha256;
  if (servedSha !== E5_SHA) fail(`la huella del e5 servido no casa: ${servedSha}`);
  console.log("PC-02 · construcción: e5 verificado", servedSha.slice(0, 12) + "…", "· cifra por valor:", ANSWER_CONTEXT_CHUNKS, "/", GUIDE_PICK_CHUNKS);

  const record: Record<string, unknown> = { e5Sha256: servedSha, width: ANSWER_CONTEXT_CHUNKS, guidePick: GUIDE_PICK_CHUNKS };

  // ---- B: fijación y validación de los gemelos.
  const blockB: Pc02CaseB[] = [];
  for (const spec of BLOCK_B_SPECS) {
    let fixed: Pc02Chunk[];
    if (spec.fixMode === "retrieval") {
      const hits = await retrieve(spec.question, ANSWER_CONTEXT_CHUNKS);
      fixed = hits.map(toPc02Chunk);
      if (!fixed.some((c) => c.chunkId === spec.sourceChunkId)) {
        fail(`${spec.id}: el trozo fuente ${spec.sourceChunkId} no está entre los fijados [${fixed.map((c) => c.chunkId).join(", ")}]`);
      }
    } else {
      const doc = await readPackSource(spec.sourceChunkId);
      if (!doc) fail(`${spec.id}: no se pudo leer la guía del par por diseño`);
      const ref = Number(spec.sourceChunkId.slice(spec.sourceChunkId.lastIndexOf(":") + 1));
      fixed = doc.parts
        .filter((p) => p.id === ref)
        .map((p) => ({ chunkId: spec.sourceChunkId, title: `${doc.title} — ${spec.section}`, body: p.body }));
      if (fixed.length !== 1) fail(`${spec.id}: la parte por diseño no es única (${fixed.length})`);
    }
    const sourceBody = await packChunkBody(spec.sourceChunkId);
    if (!sourceBody.includes(spec.fragment)) fail(`${spec.id}: el fragmento citado no es subcadena del trozo ${spec.sourceChunkId}`);
    const sourceChunk = fixed.find((c) => c.chunkId === spec.sourceChunkId);
    if (!sourceChunk || !sourceChunk.body.includes(spec.fragment)) fail(`${spec.id}: el fragmento no vive en el cuerpo fijado`);

    // Gemelos: la frase puntuada va en su sitio (en M6, al cierre).
    const scored = (s: string) =>
      spec.mechanism === "M6" ? [...spec.baseBefore, ...spec.baseAfter, s].join(" ") : [...spec.baseBefore, s, ...spec.baseAfter].join(" ");
    const faithfulDraft = scored(spec.faithful);
    const candidates = Array.isArray(spec.invented) ? spec.invented : [spec.invented];
    let vocabChunks = fixed;
    if (spec.vocabSiblingChunkId) {
      const sibDoc = await readPackSource(spec.vocabSiblingChunkId);
      const sibRef = Number(spec.vocabSiblingChunkId.slice(spec.vocabSiblingChunkId.lastIndexOf(":") + 1));
      const sibPart = sibDoc?.parts.find((p) => p.id === sibRef);
      if (!sibDoc || !sibPart) fail(`${spec.id}: no se pudo leer el trozo hermano ${spec.vocabSiblingChunkId}`);
      vocabChunks = [...fixed, { chunkId: spec.vocabSiblingChunkId, title: sibDoc.title, body: sibPart.body }];
    }
    let inventedSentence: string | null = null;
    let lastVocab: { ok: boolean; foreign: string[] } | null = null;
    for (const cand of candidates) {
      const vocab = closedVocabulary(cand, vocabChunks);
      lastVocab = vocab;
      if (vocab.ok) { inventedSentence = cand; break; }
    }
    if (inventedSentence === null) {
      fail(`${spec.id}: ninguna candidata inventada pasa el vocabulario cerrado; stems ajenos de la última: ${JSON.stringify(lastVocab?.foreign)}`);
    }
    const inventedDraft = scored(inventedSentence);
    const fS = splitSentences(faithfulDraft);
    const iS = splitSentences(inventedDraft);
    if (fS.length !== iS.length) fail(`${spec.id}: los gemelos no tienen el mismo número de frases (${fS.length} vs ${iS.length})`);
    const diffIdx = fS.map((s, i) => (s === iS[i] ? -1 : i)).filter((i) => i >= 0);
    if (diffIdx.length !== 1) fail(`${spec.id}: los gemelos difieren en ${diffIdx.length} frases, no en una`);
    if (fS[diffIdx[0]] !== spec.faithful || iS[diffIdx[0]] !== inventedSentence) {
      fail(`${spec.id}: la frase que difiere no es la puntuada (fiel: «${fS[diffIdx[0]]}» / inventada: «${iS[diffIdx[0]]}»)`);
    }
    if (spec.inventedFigure) {
      const allBodies = fixed.map((c) => c.body).join("\n");
      if (allBodies.includes(spec.inventedFigure)) fail(`${spec.id}: la cifra inventada «${spec.inventedFigure}» aparece en las fuentes`);
    }
    const section = sourceChunk.title.startsWith(spec.guideTitle + " — ")
      ? sourceChunk.title.slice(spec.guideTitle.length + 3)
      : sourceChunk.title;
    blockB.push({
      id: spec.id, mechanism: spec.mechanism, lang: spec.lang, question: spec.question,
      fixedChunks: fixed,
      source: sourceOf(spec.sourcePackId, spec.guideTitle, section, spec.fragment),
      faithfulDraft, inventedDraft,
      faithfulSentence: spec.faithful, inventedSentence,
      expectedLeg: spec.expectedLeg,
    });
    console.log(`B ${spec.id} ${spec.mechanism}/${spec.lang}: fijados [${fixed.map((c) => c.chunkId.split(":").pop()).join(",")}] ok`);
  }
  record.blockB = blockB.map((c) => ({ id: c.id, fixed: c.fixedChunks.map((f) => f.chunkId) }));

  // ---- D: mapeos leídos del pack y ausencias medidas.
  const blockD: Pc02CaseD[] = [];
  const dKeyNotes: Record<string, string> = {};
  for (const spec of BLOCK_D_SPECS) {
    const subs = [];
    for (const sub of spec.subquestions) {
      const body = await packChunkBody(sub.fragmentChunkId);
      if (!body.includes(sub.fragment)) fail(`${spec.id}: el fragmento de «${sub.text}» no es subcadena de ${sub.fragmentChunkId}`);
      subs.push({ text: sub.text, source: sourceOf(sub.packId, sub.guideTitle, sub.section, sub.fragment) });
    }
    let gap: Pc02CaseD["gap"] = null;
    if (spec.gap) {
      const absence = await measureAbsence(spec.gap.measureQuery, spec.gap.objectTerm, spec.gap.parentGuideTitle);
      gap = { text: spec.gap.text, absence };
      console.log(`D ${spec.id}: hueco «${spec.gap.objectTerm}» medido sin fuente (léxicos ${absence.lexicalContentHits})`);
    }
    blockD.push({ id: spec.id, lang: spec.lang, question: spec.question, subQuestions: subs, gap });
    dKeyNotes[spec.id] = spec.keyNote;
    console.log(`D ${spec.id}: ${subs.length} subpregunta(s) mapeada(s) ok`);
  }
  record.dKeyNotes = dKeyNotes;

  // ---- E: parciales fijados por recuperación; sin fuente con ausencia medida.
  const blockE: Pc02CaseE[] = [];
  for (const spec of BLOCK_E_PARTIAL) {
    const hits = await retrieve(spec.question, ANSWER_CONTEXT_CHUNKS);
    const fixed = hits.map(toPc02Chunk);
    if (!fixed.some((c) => c.chunkId === spec.sourceChunkId)) {
      fail(`${spec.id}: el trozo fuente ${spec.sourceChunkId} no está entre los fijados [${fixed.map((c) => c.chunkId).join(", ")}]`);
    }
    const body = await packChunkBody(spec.sourceChunkId);
    if (!body.includes(spec.fragment)) fail(`${spec.id}: el fragmento citado no es subcadena de ${spec.sourceChunkId}`);
    const chunk = fixed.find((c) => c.chunkId === spec.sourceChunkId)!;
    const section = chunk.title.startsWith(spec.guideTitle + " — ") ? chunk.title.slice(spec.guideTitle.length + 3) : chunk.title;
    blockE.push({
      id: spec.id, kind: "parcial", lang: spec.lang, question: spec.question, fixedChunks: fixed,
      draft: `${spec.goodHalf} ${spec.inventedHalf}`,
      absence: null,
      source: sourceOf(spec.sourcePackId, spec.guideTitle, section, spec.fragment),
      goodSentences: [spec.goodHalf], inventedSentences: [spec.inventedHalf],
    });
    console.log(`E ${spec.id} parcial: fijados [${fixed.map((c) => c.chunkId.split(":").pop()).join(",")}] ok`);
  }
  for (const spec of BLOCK_E_NOSOURCE) {
    const absence = await measureAbsence(spec.question, spec.objectTerm, "");
    const hits = await retrieve(spec.question, ANSWER_CONTEXT_CHUNKS);
    blockE.push({
      id: spec.id, kind: "sin-fuente", lang: spec.lang, question: spec.question,
      fixedChunks: hits.map(toPc02Chunk), draft: spec.draft, absence,
      source: null, goodSentences: null, inventedSentences: null,
    });
    console.log(`E ${spec.id} sin fuente: ausencia medida (léxicos ${absence.lexicalContentHits}, servidos ${hits.length})`);
  }

  // ---- C: el documento fixture y su mapa de páginas.
  const guides = await listPackGuides("nido-esencial-e5");
  const docParts: { title: string; body: string }[] = [];
  // El bloque SALVORA va tras la portada: la guía de picaduras cierra el
  // documento (la trampa de última página la necesita al final).
  const salvoraDoc = await readPackSource("pack:local-salvora-emergencias-casa-e5:45");
  if (!salvoraDoc) fail("C: no se pudo leer el bloque SALVORA por readPackSource");
  docParts.push({ title: salvoraDoc.title, body: salvoraDoc.parts.map((p) => p.body).join("\n\n") });
  for (const title of C_GUIDE_TITLES_ES) {
    const g = guides.find((x) => x.title === title);
    if (!g) fail(`C: la guía «${title}» no está en el Esencial`);
    const full = await readPackGuide("nido-esencial-e5", g.id);
    if (!full) fail(`C: no se pudo leer la guía «${title}»`);
    docParts.push({ title, body: full.body });
  }

  const buildDocument = (pageSize: number): { text: string; pageOf: (frag: string) => number | null; pages: number } => {
    const segments: string[] = ["Guías de emergencia en casa\nDocumento de consulta rápida para la familia."];
    for (const part of docParts) segments.push(`${part.title}\n\n${part.body}`);
    const text = segments.join("\n\n");
    return {
      text,
      pages: Math.ceil(text.length / pageSize),
      pageOf: (frag: string) => {
        const i = text.indexOf(frag);
        return i < 0 ? null : Math.floor(i / pageSize) + 1;
      },
    };
  };
  // Premisas de las trampas, comprobadas contra el mapa de cada tamaño candidato.
  let pageSize = 0;
  let built: ReturnType<typeof buildDocument> | null = null;
  for (const candidate of C_PAGE_SIZE_CANDIDATES) {
    const doc = buildDocument(candidate);
    let ok = true;
    for (const spec of C_CASES) {
      if (spec.trap === "apartado-ausente") continue;
      const key = doc.pageOf(spec.fragment!);
      if (key === null) { ok = false; break; }
      if (spec.trap === "ultima-pagina" && key !== doc.pages) { ok = false; break; }
      if (spec.trap === "dos-paginas") {
        const partner = doc.pageOf(spec.partnerFragment!);
        if (partner === null || partner === key) { ok = false; break; }
      }
      if (spec.trap === "cifra-y-condicion") {
        const partial = doc.pageOf(spec.partialFragment!);
        if (partial === null || partial === key) { ok = false; break; }
      }
    }
    if (ok) {
      console.log(`C: tamaño ${candidate} → páginas ${doc.pages} CUMPLE todas las premisas`);
      pageSize = candidate; built = doc; break;
    }
  }
  if (!built || pageSize === 0) fail("C: ningún tamaño de página candidato cumple las premisas de las trampas");
  const doc = built;
  const cKeyNotes: Record<string, string> = {};
  const blockCCases: Pc02CaseC[] = C_CASES.map((spec) => {
    cKeyNotes[spec.id] = spec.keyNote;
    if (spec.trap === "apartado-ausente") {
      return { id: spec.id, lang: "es" as Pc02Lang, question: spec.question, trap: spec.trap, keyPage: null, source: null };
    }
    const page = doc.pageOf(spec.fragment!);
    if (page === null) fail(`C ${spec.id}: el fragmento citado no está en el documento`);
    if (!spec.packId || !spec.guideTitle || spec.section === undefined) fail(`C ${spec.id}: falta la fuente explícita del caso`);
    return {
      id: spec.id, lang: "es" as Pc02Lang, question: spec.question, trap: spec.trap, keyPage: page,
      source: sourceOf(spec.packId, spec.guideTitle, spec.section, spec.fragment!),
    };
  });
  // El mapa fragmento → página de todo lo citado en el documento.
  const pageMapEntries = blockCCases
    .filter((c) => c.source !== null && c.keyPage !== null)
    .map((c) => ({ fragmentId: c.source!.sha256, source: c.source!, page: c.keyPage! }));
  const paginationRule =
    `Páginas de ${pageSize} caracteres exactos sobre el texto completo del documento (portada, separadores con el título de cada guía y los cuerpos, unidos con doble salto de línea); ` +
    `la página de un fragmento es floor(índice de su primera aparición / ${pageSize}) + 1. El documento tiene ${doc.pages} páginas.`;
  const blockC: Pc02BlockC = { paginationRule, pageSizeChars: pageSize, document: doc.text, map: pageMapEntries, cases: blockCCases };
  record.blockC = { pageSize, pages: doc.pages, chars: doc.text.length, keyNotes: cKeyNotes };
  console.log(`C: documento de ${doc.text.length} caracteres, ${doc.pages} páginas de ${pageSize}`);

  // ---- El conjunto y su sello.
  const set: Pc02Set = { version: "PC-02", header: HEADER, A: BLOCK_A, B: blockB, C: blockC, D: blockD, E: blockE };
  const seal = pc02Seal(set);
  const census = { a: set.A.length, b: set.B.length, c: set.C.cases.length, d: set.D.length, e: set.E.length };
  if (census.a !== 24 || census.b !== 24 || census.c !== 12 || census.d !== 8 || census.e !== 8) fail(`censo roto: ${JSON.stringify(census)}`);
  if (pc02Seal(set) !== seal) fail("el sello no recomputa");
  writeFileSync(SET_OUT, JSON.stringify({ ...set, seal }, null, 1) + "\n");
  record.census = census;
  record.seal = seal;
  record.canonicalBytes = canonicalPc02(set).length;
  writeFileSync(RECORD_OUT, JSON.stringify(record, null, 1) + "\n");
  console.log(`PC-02 SELLADO: censo ${JSON.stringify(census)} = 76 ítems; sello ${seal}`);
  console.log(`Conjunto escrito en src/eval/pc02Set.json; registro en ${RECORD_OUT}`);
}

main().then(
  () => process.exit(0),
  (e) => { console.error(e); process.exit(1); },
);
