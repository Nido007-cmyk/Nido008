/**
 * J-10 · La re-derivación de ANSWER_CONTEXT_CHUNKS y GUIDE_PICK_CHUNKS
 * (E3, tanda 12 · parada dura; pasos 2 y 3 de la secuencia de C-6).
 *
 * Medición nombrada, NO un caso de la suite: corre la fixture
 * evalSetV2 entera (118 casos, consumida sellada: sha256
 * 37904546221a62164629aa6bed05e4641d731cab777b7d78ce3bc0d7b59339a0)
 * sobre el camino real de la vía literal de J-5 (answerFromGuide,
 * con su costura de medición de esta tanda), contra los packs
 * oficiales instalados por la puerta de E5 en su sitio, con el e5
 * real sirviendo los vectores. El arnés lleva dentro, por
 * candidato, la recuperación real de J-3 (retrieve, dentro de
 * answerFromGuide), la elección de guía (pickGuideChunk, dentro) y
 * el juez completo J-7 + J-8 (verifyGroundedAnswer con su contexto
 * semántico construido sobre los fragmentos que cada candidato
 * sirve). Ningún LLM interviene: la vía compone el texto de la
 * guía sin generar.
 *
 * Las dos medidas firmadas, por candidato:
 * - Calidad de respuesta: aciertos de guía (la servida es la que el
 *   caso espera, por su prefijo de título), frases mustContain
 *   presentes en lo servido, casos verbatimGuide servidos, y
 *   presencia de la guía esperada en el contexto que la ruta del
 *   modelo recibiría (la lista `retrieved` de la anchura medida).
 * - Comportamiento del juez: para los casos de guía donde el
 *   control sirve la guía esperada, un borrador fiel constante
 *   (la cabeza sustantiva del texto compuesto de esa guía: sus
 *   primeras 10 frases por el troceo del propio juez, fiel por
 *   construcción porque es la guía misma) se juzga contra el
 *   contexto de cada candidato; las frases que el juez corta de
 *   ese texto fiel son las fieles rotas del candidato, y se
 *   cuentan con kept/removed y el estado del veredicto. La
 *   cabeza se acota por coste de la corrida en esta VM y se
 *   declara aquí: es la parte de la respuesta donde viven las
 *   instrucciones que el caso espera. El contexto que el juez
 *   recibe es la lista `retrieved` de la anchura medida, que
 *   pickChunks no altera (es la primera recuperación): las
 *   configuraciones de PICK comparten el contexto del control y
 *   heredan sus filas del juez por construcción, con la
 *   identidad de las listas comprobada caso a caso en la
 *   corrida (si una lista difiriera, el arnés lo dice y para).
 *
 * Configuraciones: ANSWER con contextChunks ∈ {4 (control), 8, 12}
 * y pickChunks = 10 (el vigente); PICK con contextChunks = 4 (el
 * vigente) y pickChunks ∈ {10 (control), 14, 20}. La configuración
 * (4, 10) se corre una sola vez y vale para las dos mediciones.
 *
 * La regla de decisión, fijada aquí antes de correr y aplicada por
 * el dirimen escrito de la cifra (estudios/DIRIMEN-CIFRA-J10.md):
 * - ANSWER_CONTEXT_CHUNKS se mueve al menor candidato K ∈ {8, 12}
 *   que, contra el control 4, cumpla a la vez: (a) no pierde
 *   ningún acierto de guía ni aumenta las frases mustContain
 *   ausentes; (b) no aumenta las fieles rotas del juez; y (c)
 *   mejora estrictamente alguna medida de calidad (aciertos de
 *   guía, mustContain presentes o presencia de la guía esperada en
 *   el contexto). Si ningún candidato lo cumple, la cifra no
 *   cambia: queda 4, como resultado medido.
 * - GUIDE_PICK_CHUNKS se mueve solo al alza, al menor W ∈ {14, 20}
 *   donde algún caso de guía que a 10 no sirve la guía esperada la
 *   sirva a W, sin perder a W ningún acierto de guía que 10 tenga.
 *   Si ningún W lo cumple, queda 10 y el dirimen lo dice.
 *
 * La escena es la de la casa (la de scripts/j6CorridaReal.ts): el
 * directorio de datos de paquetes fijado a la raíz del sitio de
 * instalación de la puerta, el de modelos a su banco e5, y el
 * almacén de conocimiento efímero con su DEK de escena. Las
 * huellas de los dos packs y la servida del e5 se recalculan antes
 * de correr y deben ser los pines: si no, la medición no corre.
 * Las precondiciones conversacionales de los casos (país, historial)
 * no se simulan: la medición es comparativa entre candidatos bajo
 * las mismas condiciones, que es lo que la re-derivación decide.
 *
 * Uso: npx tsx scripts/j10Rederivacion.ts [raízDelSitio]
 * Salida: el resumen por configuración en consola y las filas
 * crudas en ~/workspace/j10-tmp/registros/rederivacion-rows.json.
 */

import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { setPacksDataDir } from "../src/models/dataDir.js";
import { embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import { setKnowledgeDbDekProvider, setKnowledgeDbDir } from "../src/rag/db.js";
import { answerFromGuide } from "./lib/guideAnswerMeasure.js";
import { guideTitleOf } from "../src/rag/packSource.js";
import { splitSentences, verifyGroundedAnswer, type GroundingChunk } from "../src/rag/grounding.js";
import { buildJudgeSemanticContext } from "../src/rag/semanticContext.js";
import { EVAL_SET_V2, EVAL_SET_V2_VERSION, foldForEval, type EvalCaseV2 } from "../src/eval/evalSetV2.js";
import { closeAllPacks } from "../src/rag/packs.js";

const ESENCIAL_PIN = "c4d49aa945199520af9273cf5fd02f52d26eda7f82b1c41c65f121a635706c92";
const LOCAL_PIN = "1647431996507545093904985af807b318d6127935b311c51dbab01cde22aa3c";
const E5_SHA = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const E5_FILE = "multilingual-e5-small-q8_0.gguf";
const FIXTURE_SHA = "37904546221a62164629aa6bed05e4641d731cab777b7d78ce3bc0d7b59339a0";

const siteRoot = process.argv[2] ?? join(homedir(), "workspace/nido-desktop-e5-prueba");
const outPath = join(homedir(), "workspace/j10-tmp/registros/rederivacion-rows.json");

interface Config {
  name: string;
  contextChunks: number;
  pickChunks: number;
}
const CONFIGS: Config[] = [
  { name: "ctx4-pick10", contextChunks: 4, pickChunks: 10 },
  { name: "ctx8-pick10", contextChunks: 8, pickChunks: 10 },
  { name: "ctx12-pick10", contextChunks: 12, pickChunks: 10 },
  { name: "ctx4-pick14", contextChunks: 4, pickChunks: 14 },
  { name: "ctx4-pick20", contextChunks: 4, pickChunks: 20 },
];

interface CaseRow {
  id: string;
  runner: string;
  lang: string;
  expectedGuide: string | null;
  served: boolean;
  servedTitle: string | null;
  guideHit: boolean | null;
  mustContainDeclared: number;
  mustContainPresent: number;
  expectedInContext: boolean | null;
  retrievedCount: number;
  otherGuideChunks: number | null;
}

interface JudgeRow {
  id: string;
  status: string;
  kept: number;
  removed: number;
  sentences: number;
}

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

async function main(): Promise<number> {
  // 0) La fixture, consumida sellada.
  const fixtureBytes = readFileSync(new URL("../src/eval/cases/v2.json", import.meta.url));
  if (sha(fixtureBytes) !== FIXTURE_SHA) {
    console.log("PARADA: la huella de la fixture no es la sellada — la medición no corre");
    return 1;
  }
  console.log(`fixture evalSetV2: ${EVAL_SET_V2.length} casos · version ${EVAL_SET_V2_VERSION} · huella sellada OK`);

  // 1) Las huellas de los packs en el sitio de instalación.
  for (const [file, pin] of [
    ["nido-esencial-e5.sqlite", ESENCIAL_PIN],
    ["nido-local-e5.sqlite", LOCAL_PIN],
  ] as const) {
    const bytes = readFileSync(join(siteRoot, "corpus", file));
    const h = sha(bytes);
    console.log(`pack ${file}: ${bytes.length} B · sha256 ${h} · pin: ${h === pin}`);
    if (h !== pin) {
      console.log("PARADA: la huella recalculada en el sitio no es el pin — la medición no corre contra este sitio");
      return 1;
    }
  }

  // 2) La escena.
  setPacksDataDir(siteRoot);
  setEmbeddingModelsDir(join(siteRoot, "models"));
  const sceneDir = mkdtempSync(join(tmpdir(), "nido-j10-rederivacion-"));
  const sceneDek = randomBytes(32);
  setKnowledgeDbDir(sceneDir);
  setKnowledgeDbDekProvider(() => sceneDek);

  try {
    await embeddingEngine.load(E5_FILE);
    const servedSha = embeddingEngine.loadedModelSha256;
    console.log(`motor de embeddings: huella servida ${servedSha} · pin: ${servedSha === E5_SHA}`);
    if (servedSha !== E5_SHA) {
      console.log("PARADA: el motor no sirvió el e5 del catálogo");
      return 1;
    }

    // 3) Las corridas por configuración: la vía literal real.
    const rowsByConfig = new Map<string, CaseRow[]>();
    const retrievedByConfig = new Map<string, Map<string, GroundingChunk[]>>();
    const controlDrafts = new Map<string, { text: string; case_: EvalCaseV2 }>();
    for (const cfg of CONFIGS) {
      const rows: CaseRow[] = [];
      const retrievedMap = new Map<string, GroundingChunk[]>();
      for (const c of EVAL_SET_V2) {
        const { answer, retrieved } = await answerFromGuide(c.query, c.lang, undefined, {
          contextChunks: cfg.contextChunks,
          pickChunks: cfg.pickChunks,
        });
        const expectedGuide = c.expect.route?.startsWith("guide:") ? c.expect.route.slice("guide:".length) : null;
        const servedTitle = answer ? guideTitleOf(answer.chunks[0]?.title ?? "") : null;
        const guideHit = expectedGuide ? (servedTitle !== null && servedTitle.startsWith(expectedGuide)) : null;
        let mustContainPresent = 0;
        if (answer && c.expect.mustContain) {
          const folded = foldForEval(answer.text);
          mustContainPresent = c.expect.mustContain.filter((s) => folded.includes(foldForEval(s))).length;
        }
        const retrievedChunks = (retrieved ?? []).map((r) => ({ title: r.title, body: r.body }));
        retrievedMap.set(c.id, retrievedChunks);
        const expectedInContext = expectedGuide
          ? retrievedChunks.some((r) => guideTitleOf(r.title).startsWith(expectedGuide))
          : null;
        const otherGuideChunks = expectedGuide
          ? retrievedChunks.filter((r) => !guideTitleOf(r.title).startsWith(expectedGuide)).length
          : null;
        rows.push({
          id: c.id,
          runner: c.runner,
          lang: c.lang,
          expectedGuide,
          served: answer !== null,
          servedTitle,
          guideHit,
          mustContainDeclared: c.expect.mustContain?.length ?? 0,
          mustContainPresent,
          expectedInContext,
          retrievedCount: retrievedChunks.length,
          otherGuideChunks,
        });
        if (cfg.name === "ctx4-pick10" && guideHit && answer) {
          // El borrador fiel del juez: la cabeza sustantiva del
          // texto compuesto (primeras 10 frases), constante entre
          // candidatos para que solo varíe el contexto juzgado.
          const head = splitSentences(answer.text).slice(0, 10).join(" ");
          controlDrafts.set(c.id, { text: head, case_: c });
        }
      }
      rowsByConfig.set(cfg.name, rows);
      retrievedByConfig.set(cfg.name, retrievedMap);
      const guideRows = rows.filter((r) => r.guideHit !== null);
      const hits = guideRows.filter((r) => r.guideHit).length;
      const mcD = rows.reduce((a, r) => a + r.mustContainDeclared, 0);
      const mcP = rows.reduce((a, r) => a + r.mustContainPresent, 0);
      const ctxRows = rows.filter((r) => r.expectedInContext !== null);
      const ctxHits = ctxRows.filter((r) => r.expectedInContext).length;
      console.log(
        `${cfg.name}: guía ${hits}/${guideRows.length} · mustContain ${mcP}/${mcD} · guía en contexto ${ctxHits}/${ctxRows.length} · servidos ${rows.filter((r) => r.served).length}/118`,
      );
    }

    // 4) El juez dentro: el borrador fiel del control, juzgado
    // contra el contexto de cada anchura distinta. Las
    // configuraciones de PICK comparten el contexto del control
    // (pickChunks no toca la lista `retrieved`): se comprueba la
    // identidad de las listas caso a caso y heredan las filas.
    const controlRetrieved = retrievedByConfig.get("ctx4-pick10")!;
    for (const pickName of ["ctx4-pick14", "ctx4-pick20"]) {
      const m = retrievedByConfig.get(pickName)!;
      for (const [id, chunks] of controlRetrieved) {
        const other = m.get(id) ?? [];
        const same =
          other.length === chunks.length && other.every((c, i) => c.title === chunks[i]!.title && c.body === chunks[i]!.body);
        if (!same) {
          console.log(`PARADA: la lista retrieved de ${pickName} difiere de la del control en el caso ${id} — la identidad declarada no se sostiene`);
          return 1;
        }
      }
      console.log(`${pickName}: lista retrieved idéntica a la del control en los 118 casos (identidad comprobada)`);
    }
    const judgeByConfig = new Map<string, JudgeRow[]>();
    for (const cfg of CONFIGS.filter((c) => c.pickChunks === 10)) {
      const jrows: JudgeRow[] = [];
      const retrievedMap = retrievedByConfig.get(cfg.name)!;
      for (const [id, draft] of controlDrafts) {
        const chunks = retrievedMap.get(id) ?? [];
        if (chunks.length === 0) {
          jrows.push({ id, status: "sin-contexto", kept: 0, removed: 0, sentences: 0 });
          continue;
        }
        const semCtx = await buildJudgeSemanticContext({ answer: draft.text, chunks, query: draft.case_.query });
        const res = verifyGroundedAnswer(draft.text, chunks, draft.case_.lang, draft.case_.query, new Date(), semCtx ?? undefined);
        jrows.push({
          id,
          status: res.status,
          kept: res.kept,
          removed: res.removed,
          sentences: res.sentences?.length ?? 0,
        });
      }
      judgeByConfig.set(cfg.name, jrows);
      const totRemoved = jrows.reduce((a, r) => a + r.removed, 0);
      const totKept = jrows.reduce((a, r) => a + r.kept, 0);
      console.log(`${cfg.name} · juez sobre ${jrows.length} borradores fieles: kept ${totKept} · removed (fieles rotas) ${totRemoved}`);
    }
    judgeByConfig.set("ctx4-pick14", judgeByConfig.get("ctx4-pick10")!);
    judgeByConfig.set("ctx4-pick20", judgeByConfig.get("ctx4-pick10")!);

    writeFileSync(
      outPath,
      JSON.stringify({ configs: CONFIGS, rows: Object.fromEntries(rowsByConfig), judge: Object.fromEntries(judgeByConfig) }, null, 2) + "\n",
    );
    console.log(`filas crudas: ${outPath}`);
  } finally {
    await closeAllPacks().catch(() => {});
    await embeddingEngine.unload().catch(() => {});
    rmSync(sceneDir, { recursive: true, force: true });
  }
  return 0;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error("REDERIVACIÓN: el arnés falló:", e instanceof Error ? e.message : String(e));
    process.exit(2);
  },
);
