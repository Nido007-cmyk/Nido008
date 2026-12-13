/**
 * J-6 · La corrida real de la secuencia de oro (E3, tanda 6 · parada dura).
 *
 * Corrida nombrada, NO un caso de la suite: la parada dura de J-6 se
 * cobra con la batería de la secuencia (5/5, mundo sustituido) y con
 * esta corrida — tres turnos, una sola conversación, contra el
 * Esencial e5 INSTALADO POR LA PUERTA de E5 (paso 5 del bloque
 * puerta), por la vía completa y sin ningún módulo sustituido:
 * `retrieve` real sobre el almacén cifrado de E2, `packs.ts` real con
 * `readPackSource` real leyendo el pack del sitio de instalación, y
 * el e5 real sirviendo los vectores. El arnés llama a
 * `answerFromGuide` por turno construyendo cada `retrievalQuery` con
 * el `contextualizeQuery` recreado (R-03) sobre el historial
 * acumulado: es la cadena de la vía literal con su R-03, no «la app»
 * (el pipeline del turno entero es la tanda 14 y no existe). Ningún
 * LLM interviene: la vía compone el texto de la guía sin generar, y
 * este arnés jamás carga un motor de generación.
 *
 * La vara del tercer turno, a la primera llamada (apertura de J-6,
 * §3.2, con la identidad corregida por
 * `estudios/DIRIMEN-J6-EXPECTATIVA.md`): la respuesta no es `null`;
 * el texto es la guía literal compuesta de atragantamiento del
 * pack real instalado, con su título «Atragantamiento en adultos,
 * niños y bebés» (guía 63 del pack); las fuentes son solo partes
 * de esa guía, con su fragmento elegido primero
 * (`pack:nido-esencial-e5:203`): fuente única; y no hay segunda
 * llamada ni caída al texto seguro. La identidad que la apertura
 * firmó («Atragantamiento por edades: bebés y niños», `:57`) era
 * la de la fixture de la batería, no la del pack: queda como
 * registro histórico en el dirimen, y este arnés corre contra la
 * identidad real desde el cierre reanudado de la tanda.
 *
 * La escena que el arnés monta (costuras de la casa, no sustitutos
 * de la vía): el directorio de datos de paquetes fijado a la raíz
 * del sitio de instalación de la puerta (su `corpus/` es el sitio);
 * el directorio de modelos, al banco e5 de ese mismo sitio; y el
 * almacén de conocimiento, un directorio de escena efímero con una
 * DEK de escena en memoria (el almacén cifrado real de E2, creado
 * por `getDb()` al abrir; el corpus integrado vacío no es el objeto
 * de la parada: las guías de la secuencia viven en el pack). La
 * huella del pack se recalcula en el sitio antes de correr y debe
 * ser el pin del catálogo: el nombre no identifica, el tamaño no
 * identifica; solo identifican la huella y la procedencia.
 *
 * Uso: npx tsx scripts/j6CorridaReal.ts [raízDelSitio]
 * Por defecto, el sitio de instalación que el bloque dejó:
 * ~/workspace/nido-desktop-e5-prueba (su corpus/ trae el Esencial y
 * el Local instalados por el paso 5, con su diario
 * pack-install-records.json; su models/, el GGUF del e5).
 * Salida: el registro de la corrida turno a turno y el veredicto;
 * exit 0 solo si la vara entera se cumple a la primera.
 */

import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setPacksDataDir } from "../src/models/dataDir.js";
import { embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import { setKnowledgeDbDekProvider, setKnowledgeDbDir } from "../src/rag/db.js";
import { contextualizeQuery, type ConversationHistory } from "../src/rag/pure.js";
import { answerFromGuide } from "../src/rag/guideAnswerRun.js";
import { guideTitleOf } from "../src/rag/packSource.js";
import { closeAllPacks } from "../src/rag/packs.js";

const ESENCIAL_PIN = "c4d49aa945199520af9273cf5fd02f52d26eda7f82b1c41c65f121a635706c92";
const E5_SHA = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const E5_FILE = "multilingual-e5-small-q8_0.gguf";
const GUIDE_TITLE = "Atragantamiento en adultos, niños y bebés";
const FIRST_CHUNK = "pack:nido-esencial-e5:203";

const QUESTIONS = [
  "Como hago rcp a un adulto?",
  "Como cambio la llanta de un carro",
  "Que hago si un niño se esta atragantando",
];

const siteRoot = process.argv[2] ?? join(homedir(), "workspace/nido-desktop-e5-prueba");

interface TurnRecord {
  pregunta: string;
  retrievalQuery: string;
  respuestaNull: boolean;
  primeraFuente: string | null;
  fuentes: string[];
  titulosDeFuentes: string[];
}

async function main(): Promise<number> {
  const failures: string[] = [];

  // 0) La huella del pack, recalculada en el sitio de instalación.
  const packPath = join(siteRoot, "corpus", "nido-esencial-e5.sqlite");
  const packBytes = readFileSync(packPath);
  const packSha = createHash("sha256").update(packBytes).digest("hex");
  console.log(`pack en el sitio: ${packPath}`);
  console.log(`pack: ${packBytes.length} B · sha256 ${packSha}`);
  if (packSha !== ESENCIAL_PIN) {
    console.log("PARADA: la huella recalculada en el sitio no es el pin del catálogo — la corrida no corre contra el pack instalado por la puerta");
    return 1;
  }

  // 1) La escena: costuras de la casa sobre el sitio real.
  setPacksDataDir(siteRoot);
  setEmbeddingModelsDir(join(siteRoot, "models"));
  const sceneDir = mkdtempSync(join(tmpdir(), "nido-j6-corrida-"));
  const sceneDek = randomBytes(32);
  setKnowledgeDbDir(sceneDir);
  setKnowledgeDbDekProvider(() => sceneDek);

  try {
    // 2) El e5 real, por la vía única de carga.
    await embeddingEngine.load(E5_FILE);
    const servedSha = embeddingEngine.loadedModelSha256;
    console.log(`motor de embeddings: huella servida ${servedSha}`);
    if (servedSha !== E5_SHA) {
      console.log("PARADA: el motor no sirvió el e5 del catálogo — la corrida no es la corrida real");
      return 1;
    }

    // 3) Los tres turnos, una sola conversación, a la primera llamada.
    const history: ConversationHistory = { turns: [] };
    const records: TurnRecord[] = [];
    for (const q of QUESTIONS) {
      const retrievalQuery = contextualizeQuery(q, history);
      const { answer } = await answerFromGuide(q, "es", retrievalQuery);
      const record: TurnRecord = {
        pregunta: q,
        retrievalQuery,
        respuestaNull: answer === null,
        primeraFuente: answer?.chunks[0]?.chunkId ?? null,
        fuentes: answer?.chunks.map((c) => c.chunkId) ?? [],
        titulosDeFuentes: answer?.chunks.map((c) => guideTitleOf(c.title)) ?? [],
      };
      records.push(record);
      console.log(`\nturno ${records.length}: «${q}»`);
      console.log(`  retrievalQuery (R-03): «${retrievalQuery}»`);
      console.log(`  respuesta: ${answer === null ? "null" : "guía literal servida"}`);
      console.log(`  fuentes: ${record.fuentes.length > 0 ? record.fuentes.join(", ") : "(ninguna)"}`);
      history.turns!.push({ role: "user", text: q });
      history.turns!.push({ role: "assistant", text: answer?.text ?? "" });
      if (records.length === 3 && answer) {
        console.log(`\n  texto del tercer turno (primeras líneas):`);
        for (const line of answer.text.split("\n").slice(0, 6)) console.log(`    ${line}`);
      }
    }

    // 4) La vara del tercer turno, entera.
    const third = records[2];
    if (third.respuestaNull) failures.push("el tercer turno devolvió null (caída al texto seguro)");
    if (third.primeraFuente !== FIRST_CHUNK) {
      failures.push(`la primera fuente del tercer turno es ${third.primeraFuente ?? "ninguna"}, no ${FIRST_CHUNK}`);
    }
    if (third.titulosDeFuentes.some((t) => t !== GUIDE_TITLE)) {
      failures.push(`las fuentes del tercer turno no son solo de la guía «${GUIDE_TITLE}»: ${third.titulosDeFuentes.join(" | ")}`);
    }
    // El texto compuesto trae el título de la guía: se comprueba sobre
    // el historial asentado (el texto íntegro quedó registrado arriba
    // en sus primeras líneas y aquí se verifica su título).
    const thirdText = history.turns![5].text;
    if (!thirdText.includes(GUIDE_TITLE)) {
      failures.push(`el texto del tercer turno no es la guía literal «${GUIDE_TITLE}»`);
    }
  } finally {
    await closeAllPacks().catch(() => {});
    await embeddingEngine.unload().catch(() => {});
    rmSync(sceneDir, { recursive: true, force: true });
  }

  if (failures.length > 0) {
    console.log("\nCORRIDA REAL: NO SERVIDA A LA PRIMERA");
    for (const f of failures) console.log(`  - ${f}`);
    return 1;
  }
  console.log("\nCORRIDA REAL: la secuencia de oro servida a la primera, con fuente única, sin LLM");
  return 0;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error("CORRIDA REAL: el arnés falló antes de la vara:", e instanceof Error ? e.message : String(e));
    process.exit(2);
  },
);
