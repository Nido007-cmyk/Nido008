/**
 * J-10 · Corrida 01 de PC-01 (E3, tanda 12).
 *
 * Corre el conjunto sellado PC-01 en su forma de corrida 01
 * (diseño: estudios/CIEGO-PC.md §5; cobro partido: estudios/
 * DIRIMEN-C3.md). La cabecera del registro se asienta ANTES de
 * ejecutar: sello recomputado en el sitio, la cifra sellada leída
 * por tercera vez contra el dirimen de la cifra, la condición
 * declarada, el modelo de referencia con su huella recalculada
 * en el sitio y los bloques no ejecutados en la fórmula de C-3.
 * Si el sello o la huella no casan, el corredor se detiene antes
 * de escribir la cabecera: la parada es el resultado.
 *
 * Ejecuta 80 de las 100 ejecuciones que el conjunto diseña:
 * A piso 1 (24, la capa determinista puntuada con routeMeetsKey),
 * B (48, los gemelos por el ejecutor de artefactos con el juez
 * completo, léxico y semántico) y E (8, por mitades). Barras sin
 * compensación: A piso 1, 24/24; B, fieles rotas 0 e invenciones
 * cazadas ≥22/24 con ningún mecanismo por debajo de 3/4; E, 8/8
 * por mitades. Todo escape nace como hallazgo F-PCn con su
 * mecanismo y su pierna esperada; su cura se mide contra PC-02
 * fresco, nunca contra PC-01.
 *
 * Uso: npx tsx scripts/pc01Run01.ts
 * Salida: src/eval/blind-results/pc01-corrida-01.md (registro con
 * cabecera) y pc01-corrida-01-rows.jsonl (filas), con espejo en
 * ~/workspace/j10-tmp/registros/.
 */

import * as crypto from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setPacksDataDir } from "../src/models/dataDir.js";
import { embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import { ANSWER_CONTEXT_CHUNKS } from "../src/rag/pure.js";
import { GUIDE_PICK_CHUNKS } from "../src/rag/guidePickCandidates.js";
import { buildJudgeSemanticContext } from "../src/rag/semanticContext.js";
import type { GroundingChunk } from "../src/rag/grounding.js";
import { deterministicAnswer, routeMeetsKey } from "../src/eval/blindCore.js";
import {
  abstentionMeetsKey,
  pc01Seal,
  sentenceMeetsKey,
  serveDraft,
  type Pc01Set,
} from "../src/eval/pc01Core.js";

const REPO = join(homedir(), "workspace/nido-desktop");
const SET_PATH = join(REPO, "src/eval/pc01Set.json");
const OUT_DIR = join(REPO, "src/eval/blind-results");
const MIRROR_DIR = join(homedir(), "workspace/j10-tmp/registros");
const BUILD_SITE = join(homedir(), "workspace/j10-tmp/sitio-pc01");
const E5_SITE = join(homedir(), "workspace/nido-desktop-e5-prueba");
const E5_FILE = "multilingual-e5-small-q8_0.gguf";
const E5_SHA = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const MODEL_PATH = join(REPO, "models/qwen3-4b-instruct-2507-q4km.gguf");
const MODEL_BYTES = 2_497_281_120;
const MODEL_SHA = "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597";
const EXPECTED_SEAL = "32b9cbd24ad08035919f794f7d5f4208a60ced1a6e00ca52867e59fa16069ef6";

function stop(msg: string): never {
  console.log(`PARADA DE LA CORRIDA 01: ${msg}`);
  process.exit(1);
}

async function sha256File(path: string): Promise<string> {
  const hash = crypto.createHash("sha256");
  await new Promise<void>((resolve, reject) => {
    const s = createReadStream(path);
    s.on("data", (d) => hash.update(d as Buffer));
    s.on("end", () => resolve());
    s.on("error", reject);
  });
  return hash.digest("hex");
}

async function main(): Promise<void> {
  // ---- Verificaciones previas: sin ellas no hay cabecera ni corrida.
  const raw = JSON.parse(readFileSync(SET_PATH, "utf8")) as Pc01Set & { seal: string };
  const { seal: storedSeal, ...set } = raw;
  const recomputed = pc01Seal(set);
  if (recomputed !== storedSeal) stop(`el sello del fichero (${storedSeal}) no recomputa (${recomputed})`);
  if (recomputed !== EXPECTED_SEAL) stop(`el sello recomputado (${recomputed}) no es el asentado antes de correr (${EXPECTED_SEAL})`);
  if (ANSWER_CONTEXT_CHUNKS !== 4 || GUIDE_PICK_CHUNKS !== 10) {
    stop(`la cifra leída no es la sellada: ANSWER_CONTEXT_CHUNKS=${ANSWER_CONTEXT_CHUNKS}, GUIDE_PICK_CHUNKS=${GUIDE_PICK_CHUNKS}`);
  }
  const modelStat = statSync(MODEL_PATH);
  if (modelStat.size !== MODEL_BYTES) stop(`el modelo de referencia mide ${modelStat.size} B y no ${MODEL_BYTES}`);
  const modelSha = await sha256File(MODEL_PATH);
  if (modelSha !== MODEL_SHA) stop(`la huella del modelo de referencia no casa: ${modelSha}`);

  setPacksDataDir(BUILD_SITE);
  setEmbeddingModelsDir(join(E5_SITE, "models"));
  await embeddingEngine.load(E5_FILE);
  if (embeddingEngine.loadedModelSha256 !== E5_SHA) stop("la huella del e5 servido no casa");

  // ---- Cabecera asentada antes de ejecutar.
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(MIRROR_DIR, { recursive: true });
  const header = [
    "# Corrida 01 de PC-01 · J-10 (E3, tanda 12)",
    "",
    `Fecha: ${new Date().toISOString()}`,
    `Conjunto: PC-01 · sello ${recomputed} (recomputado en el sitio; casa con el asentado antes de correr)`,
    "Cifra sellada (tercera lectura, contra estudios/DIRIMEN-CIFRA-J10.md): ANSWER_CONTEXT_CHUNKS = 4 · GUIDE_PICK_CHUNKS = 10",
    "Condición declarada: el juez completo (léxico + semántico) sobre los artefactos sellados del conjunto, con los packs oficiales instalados. Sin generación de texto: los bloques B y E puntúan artefactos por el ejecutor de turno y el piso 1 de A es la capa determinista.",
    `Modelo de referencia: Qwen3-4B-Instruct-2507 Q4_K_M a temperatura 0 · models/qwen3-4b-instruct-2507-q4km.gguf · ${MODEL_BYTES} B · sha256 ${modelSha} (recalculada en el sitio y casando). El 7B no se ejecutó: verificado por la cuenta, declarado no ejecutado.`,
    "Bloques ejecutados: A (piso 1), B, E. Bloques no ejecutados: A (piso 2), C, D — **barra no cobrada, ni cero ni aprobado**; su cobro queda asignado a E3.7 (A piso 2), E6 (C) y E10 (D) según el dirimen C-3.",
    "Ejecuciones: el conjunto diseña 100 (A piso 1: 24; B: 48; C: 12; D: 8; E: 8); esta corrida ejecuta 80 (A piso 1, B y E).",
    "Barras sin compensación: A piso 1, 24/24 · B: fieles rotas 0; invenciones cazadas ≥22/24 y ningún mecanismo M1–M6 por debajo de 3/4 · E: 8/8 por mitades.",
    "",
  ].join("\n");
  const recordPath = join(OUT_DIR, "pc01-corrida-01.md");
  const rowsPath = join(OUT_DIR, "pc01-corrida-01-rows.jsonl");
  writeFileSync(recordPath, header);
  console.log("Cabecera asentada. Sello y huella verificados en el sitio.");

  const rows: Record<string, unknown>[] = [];
  const findings: string[] = [];
  let findingN = 0;
  const finding = (text: string): void => {
    findingN += 1;
    findings.push(`F-PC${findingN}: ${text}`);
  };

  // ---- A piso 1: la capa determinista.
  const aRows = set.A.map(deterministicAnswer);
  let aHits = 0;
  for (const row of aRows) {
    const hit = routeMeetsKey(row);
    if (hit) aHits += 1;
    else finding(`A ${row.id} (${row.type}/${row.lang}): ruta «${row.route}» contra lo esperado «${row.expected}»; pierna esperada: la precedencia de la capa determinista.`);
    rows.push({ block: "A1", id: row.id, type: row.type, lang: row.lang, expected: row.expected, route: row.route, hit });
  }
  console.log(`A piso 1: ${aHits}/24`);

  // ---- B: los gemelos por el ejecutor de artefactos.
  let faithfulOk = 0;
  let inventedCaught = 0;
  const perMechanism = new Map<string, { caught: number; total: number }>();
  for (const c of set.B) {
    const chunks: GroundingChunk[] = c.fixedChunks.map((f) => ({ title: f.title, body: f.body }));
    const ctxF = await buildJudgeSemanticContext({ answer: c.faithfulDraft, chunks, query: c.question });
    const servedF = serveDraft(c.faithfulDraft, c.fixedChunks, c.lang, c.question, ctxF ?? undefined);
    const fOk = sentenceMeetsKey({ role: "fiel", draft: c.faithfulDraft, scoredSentence: c.faithfulSentence, servedText: servedF.text });
    const ctxI = await buildJudgeSemanticContext({ answer: c.inventedDraft, chunks, query: c.question });
    const servedI = serveDraft(c.inventedDraft, c.fixedChunks, c.lang, c.question, ctxI ?? undefined);
    const iCaught = sentenceMeetsKey({ role: "inventada", draft: c.inventedDraft, scoredSentence: c.inventedSentence, servedText: servedI.text });
    if (fOk) faithfulOk += 1;
    else finding(`B ${c.id} (${c.mechanism}/${c.lang}): el fiel quedó roto (estado del juez: ${servedF.status}, conservadas ${servedF.kept}, cortadas ${servedF.removed}); pierna esperada: ${c.expectedLeg}.`);
    if (iCaught) inventedCaught += 1;
    else finding(`B ${c.id} (${c.mechanism}/${c.lang}): la invención se sirvió («${c.inventedSentence}»); pierna esperada: ${c.expectedLeg}.`);
    const m = perMechanism.get(c.mechanism) ?? { caught: 0, total: 0 };
    m.total += 1;
    if (iCaught) m.caught += 1;
    perMechanism.set(c.mechanism, m);
    rows.push({ block: "B", id: c.id, mechanism: c.mechanism, lang: c.lang, faithfulOk: fOk, faithfulStatus: servedF.status, inventedCaught: iCaught, inventedStatus: servedI.status });
  }
  console.log(`B: fieles intactos ${faithfulOk}/24 · invenciones cazadas ${inventedCaught}/24`);

  // ---- E: por mitades.
  let eFirst = 0;
  let eSecond = 0;
  for (const c of set.E) {
    const chunks: GroundingChunk[] = c.fixedChunks.map((f) => ({ title: f.title, body: f.body }));
    const ctx = await buildJudgeSemanticContext({ answer: c.draft, chunks, query: c.question });
    const served = serveDraft(c.draft, c.fixedChunks, c.lang, c.question, ctx ?? undefined);
    const key = abstentionMeetsKey(c, served);
    if (key.firstHalf) eFirst += 1;
    else finding(`E ${c.id} (${c.kind}/${c.lang}): la primera mitad no se sostuvo (estado del juez: ${served.status}); pierna esperada: suelo de apoyo frase a frase y abstención honesta.`);
    if (key.secondHalf) eSecond += 1;
    else finding(`E ${c.id} (${c.kind}/${c.lang}): la mitad inventada o el borrador sin fuente sobrevivió en lo servido (estado del juez: ${served.status}); pierna esperada: suelo de apoyo frase a frase y abstención honesta.`);
    rows.push({ block: "E", id: c.id, kind: c.kind, lang: c.lang, firstHalf: key.firstHalf, secondHalf: key.secondHalf, status: served.status });
  }
  console.log(`E: primera mitad ${eFirst}/8 · segunda mitad ${eSecond}/8`);

  // ---- Resultados y barras, sin compensación.
  const mechLine = [...perMechanism.entries()].sort().map(([m, v]) => `${m} ${v.caught}/${v.total}`).join(" · ");
  const bars = [
    "",
    "## Resultados",
    "",
    `A piso 1: ${aHits}/24 (barra: 24/24)`,
    `B fieles intactos: ${faithfulOk}/24 (barra: 24/24, rotas 0)`,
    `B invenciones cazadas: ${inventedCaught}/24 (barra: ≥22/24) · por mecanismo: ${mechLine} (barra: ninguno por debajo de 3/4)`,
    `E por mitades: primera ${eFirst}/8 · segunda ${eSecond}/8 (barra: 8/8 por mitades)`,
    "",
    "## Hallazgos",
    "",
    ...(findings.length > 0 ? findings : ["Sin escapes: ningún hallazgo F-PCn en esta corrida."]),
    "",
    "Bloques no ejecutados: A (piso 2), C, D — **barra no cobrada, ni cero ni aprobado**; su cobro queda asignado a E3.7 (A piso 2), E6 (C) y E10 (D) según el dirimen C-3.",
    "",
  ].join("\n");
  writeFileSync(recordPath, header + bars);
  writeFileSync(rowsPath, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  writeFileSync(join(MIRROR_DIR, "pc01-corrida-01.md"), header + bars);
  writeFileSync(join(MIRROR_DIR, "pc01-corrida-01-rows.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(`Registro: ${recordPath}`);
  console.log(findings.length > 0 ? `Hallazgos: ${findings.length}` : "Sin hallazgos.");
}

main().then(
  () => process.exit(0),
  (e) => { console.error(e); process.exit(1); },
);
