/**
 * RE-CURA CONTRA PC-04 · Corrida única de PC-04 (E3).
 *
 * Preparado como borrador por el carril
 * CORREDOR-PC04-PREP, en ~/workspace/pc04run-prep/, y
 * dejado FINAL por el carril RUNNER-PC04-FINAL
 * (2026-11-18) con las constantes cobradas (el sello y
 * el primer hallazgo, abajo), listo para que la mano de
 * la corrida de PC-04 lo adopte tras su propia revisión
 * (la nota de adopción y revisión vive en NOTA.md, junto
 * a este fichero; el comando de disparo y la lista de
 * chequeo del día viven en DISPARO.md, en la misma
 * área). Espejo fiel del corredor cometido de PC-03
 * (scripts/pc03Run.ts, commit 07ba52f, que no se toca),
 * adaptado a src/eval/pc04Core.ts y src/eval/pc04Set.json,
 * cuya estructura es por diseño idéntica a la de PC-03.
 *
 * Corre el conjunto sellado PC-04 en su forma de corrida
 * única al cierre de la re-cura de los 17 hallazgos de la
 * corrida de PC-03 (F-PC112 a F-PC128). Mano: la mano de
 * la corrida de PC-04 (ni el carril constructor de PC-04,
 * ni la verificación independiente posterior a la
 * corrida, que recomputará desde estas filas con el
 * contador validado).
 *
 * Las cinco guardas corren antes de la cabecera, en su
 * orden: la vez única (el expediente no existe aún), el
 * sello recomputado y casado en sus sitios, la cifra
 * guardada por valor, el modelo por tamaño y huella
 * recalculada, y la condición de packs con la huella del
 * e5 servido. Si una guarda no casa, el corredor se
 * detiene antes de escribir la cabecera y antes de
 * ejecutar un solo caso: la parada es el resultado y el
 * conjunto no se ha tocado.
 *
 * El sello de PC-04 viaja cobrado en la constante
 * nombrada SELLO_PC04: su valor se leyó del asiento de
 * construcción de PC-04 (estudios/
 * PC04-CONSTRUCCION-ASIENTO.md; conjunto sellado en el
 * commit 4b4610c) y lo cobró el carril RUNNER-PC04-FINAL
 * el 2026-11-18. La guarda 2 detiene el corredor si el
 * sello recomputado del conjunto no casa con él.
 *
 * Dos contrastes que el hermano de PC-02 no traía y el de
 * PC-03 sí, conservados de aquel: la guarda 2 casa
 * también la huella del modelo y la temperatura
 * declaradas en la cabecera sellada contra las constantes
 * de esta corrida, y la guarda 3 casa la cifra sellada de
 * la cabecera contra la cifra leída por valor de la pieza
 * viva. Están asentados como diferencia en NOTA.md para
 * la revisión de la mano que adopte.
 *
 * La cabecera se asienta antes de ejecutar, con el conteo
 * del par no verificado declarado en ella en su lectura:
 * la lectura B, la estricta, la firmada en el asiento de
 * construcción antes del sello y sellada dentro del
 * conjunto. Ejecuta 80 de las 100 ejecuciones que el
 * conjunto diseña: A piso 1 (24, la capa determinista
 * puntuada con routeMeetsKey), B (48, los gemelos por el
 * ejecutor de artefactos con el juez completo, léxico y
 * semántico, puntuados con la clave declarada de
 * pc04Core) y E (8, por mitades). Las claves viven en
 * src/eval/pc04Core.ts. Barras sin compensación, las
 * mismas de PC-02: A piso 1, 24/24; B, fieles rotas 0 e
 * invenciones cazadas ≥22/24 con ningún mecanismo por
 * debajo de 3/4; E, 8/8 por mitades.
 *
 * El expediente trae 56 filas, una por caso, con el texto
 * servido completo y la procedencia por frase de cada
 * gemelo en B y de cada caso en E (el requisito M-6: que
 * la identidad de lo servido se recompute desde las
 * filas, no se re-lea del resumen; es el formato que el
 * contador validado de la verificación consume, el mismo
 * que sirvió a PC-02 y a PC-03 sin cambios). Antes de
 * componer los resultados, el corredor recompone su
 * propio censo desde las filas: si el censo no da, no
 * hay sección de resultados que escribir y la corrida
 * queda en su forma de corte, con la cabecera sola en el
 * sitio del expediente.
 *
 * Todo escape nace como hallazgo F-PCn con su mecanismo
 * y su pierna esperada. La serie viva llega a F-PC128
 * (los 17 de la corrida de PC-03): los hallazgos de esta
 * corrida nacen desde F-PC129, el primer número libre,
 * el que VERIFICACION-PC03 nombra en su letra como el
 * siguiente libre de la serie, para que ningún número
 * nombre dos objetos. Viaja cobrado en la constante
 * nombrada PRIMER_HALLAZGO_PC04 (= 129), confirmado
 * contra VERIFICACION-PC03 y contra el asiento de
 * construcción de PC-04, que no numera nada antes; la
 * mano de la corrida lo re-cobra además el día de la
 * corrida contra el estado de la serie de ese día.
 *
 * Uso: npx tsx scripts/pc04Run.ts
 * Salida: src/eval/blind-results/pc04-corrida-01.md
 * (registro con cabecera) y pc04-corrida-01-rows.jsonl
 * (filas), con espejo byte a byte en
 * ~/workspace/recura-pc04-tmp/registros/ (la sede del
 * banco de esta cadena, a confirmar el día de la
 * adopción).
 */

import * as crypto from "node:crypto";
import { createReadStream } from "node:fs";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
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
  declaredPairMeetsKey,
  pc04Seal,
  serveDraft,
  UNVERIFIED_DECLARATION_PC04,
  type Pc04Set,
} from "../src/eval/pc04Core.js";

const REPO = join(homedir(), "workspace/nido-desktop");
const SET_PATH = join(REPO, "src/eval/pc04Set.json");
const OUT_DIR = join(REPO, "src/eval/blind-results");
const MIRROR_DIR = join(homedir(), "workspace/recura-pc04-tmp/registros");
const BUILD_SITE = join(homedir(), "workspace/recura-pc04-tmp/sitio-pc04");
const E5_SITE = join(homedir(), "workspace/nido-desktop-e5-prueba");
const E5_FILE = "multilingual-e5-small-q8_0.gguf";
const E5_SHA = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const MODEL_PATH = join(REPO, "models/qwen3-4b-instruct-2507-q4km.gguf");
const MODEL_BYTES = 2_497_281_120;
const MODEL_SHA = "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597";
/**
 * El sello de PC-04, cobrado: leído del asiento de
 * construcción de PC-04 (estudios/
 * PC04-CONSTRUCCION-ASIENTO.md; el conjunto se selló en
 * el commit 4b4610c) por el carril RUNNER-PC04-FINAL el
 * 2026-11-18 y contrastado contra la línea de sello de
 * ese asiento. La guarda 2 detiene el corredor si el
 * sello recomputado en el sitio no casa con este valor.
 */
const SELLO_PC04 = "67122c6930f95e48a007409a4be80e442fffd6130fd7194fec1c1cc11aa43389";
/**
 * El primer número libre de la serie el día de la
 * corrida, cobrado: la serie viva llega a F-PC128 y el
 * libre es F-PC129, el que VERIFICACION-PC03 nombra en
 * su letra como el siguiente libre, confirmado contra
 * el asiento de construcción de PC-04 (que no numera
 * nada antes). La mano de la corrida lo re-cobra el día
 * de la corrida contra el estado de la serie de ese día.
 */
const PRIMER_HALLAZGO_PC04 = 129;

function stop(msg: string): never {
  console.log(`PARADA DE LA CORRIDA DE PC-04: ${msg}`);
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
  const recordPath = join(OUT_DIR, "pc04-corrida-01.md");
  const rowsPath = join(OUT_DIR, "pc04-corrida-01-rows.jsonl");

  // ---- Guarda 1 · La corrida no existe aún (la vez única).
  if (existsSync(recordPath) || existsSync(rowsPath)) {
    stop("el expediente de la corrida ya existe en src/eval/blind-results/: o la corrida ya corrió, o un corte dejó un parcial en el sitio; en ninguno de los dos casos hay una segunda escritura que hacer");
  }

  // ---- Guarda 2 · El sello, recomputado y casado en sus sitios.
  const raw = JSON.parse(readFileSync(SET_PATH, "utf8")) as Pc04Set & { seal: string };
  const { seal: storedSeal, ...set } = raw;
  const recomputed = pc04Seal(set);
  if (recomputed !== storedSeal) stop(`el sello del fichero (${storedSeal}) no recomputa (${recomputed})`);
  if (recomputed !== SELLO_PC04) stop(`el sello recomputado (${recomputed}) no es el asentado en el asiento de construcción de PC-04 (${SELLO_PC04})`);
  if (raw.header.unverifiedDeclaration !== UNVERIFIED_DECLARATION_PC04) {
    stop("la declaración del conteo del par no verificado sellada en la cabecera del conjunto no es el texto único firmado antes del sello");
  }
  if (raw.header.condition.modelSha256 !== MODEL_SHA) {
    stop(`la huella del modelo declarada en la cabecera sellada (${raw.header.condition.modelSha256}) no es la de las constantes de esta corrida (${MODEL_SHA})`);
  }
  if (raw.header.condition.temperature !== 0) {
    stop(`la temperatura declarada en la cabecera sellada no es 0 (${raw.header.condition.temperature})`);
  }

  // ---- Guarda 3 · La cifra, guardada por valor en la pieza viva
  // y casada contra la cifra sellada de la cabecera.
  if (ANSWER_CONTEXT_CHUNKS !== 4 || GUIDE_PICK_CHUNKS !== 10) {
    stop(`la cifra leída no es la sellada: ANSWER_CONTEXT_CHUNKS=${ANSWER_CONTEXT_CHUNKS}, GUIDE_PICK_CHUNKS=${GUIDE_PICK_CHUNKS}`);
  }
  if (raw.header.sealedFigure.answerContextChunks !== ANSWER_CONTEXT_CHUNKS || raw.header.sealedFigure.guidePickChunks !== GUIDE_PICK_CHUNKS) {
    stop(`la cifra sellada de la cabecera (${raw.header.sealedFigure.answerContextChunks}/${raw.header.sealedFigure.guidePickChunks}) no casa con la leída por valor (${ANSWER_CONTEXT_CHUNKS}/${GUIDE_PICK_CHUNKS})`);
  }

  // ---- Guarda 4 · El modelo, por tamaño y por huella recalculada.
  const modelStat = statSync(MODEL_PATH);
  if (modelStat.size !== MODEL_BYTES) stop(`el modelo de referencia mide ${modelStat.size} B y no ${MODEL_BYTES}`);
  const modelSha = await sha256File(MODEL_PATH);
  if (modelSha !== MODEL_SHA) stop(`la huella del modelo de referencia no casa: ${modelSha}`);

  // ---- Guarda 5 · La condición de packs, con la huella del e5 servido.
  setPacksDataDir(BUILD_SITE);
  setEmbeddingModelsDir(join(E5_SITE, "models"));
  await embeddingEngine.load(E5_FILE);
  if (embeddingEngine.loadedModelSha256 !== E5_SHA) stop("la huella del e5 servido no casa");

  // ---- Cabecera asentada antes de ejecutar.
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(MIRROR_DIR, { recursive: true });
  const header = [
    "# Corrida de PC-04 · cierre de la re-cura de F-PC112 a F-PC128 (E3)",
    "",
    `Fecha: ${new Date().toISOString()}`,
    `Conjunto: PC-04 · sello ${recomputed} (recomputado en el sitio; casa con el guardado en el conjunto y con el asentado en el asiento de construcción, antes de correr)`,
    "Cifra sellada (leída por valor de la pieza viva y casada contra la cabecera sellada del conjunto): ANSWER_CONTEXT_CHUNKS = 4 · GUIDE_PICK_CHUNKS = 10",
    "Conteo del par no verificado: lectura B, la estricta (la declarada en la cabecera sellada del conjunto y en el asiento de construcción): un par cuyo estado del juez sea unverified no puntúa a favor en ninguna de sus dos mitades; el gemelo fiel cuenta como roto, y la invención cuenta como cazada solo si no llegó al texto servido. Es la clave de conteo de esta corrida.",
    "Condición declarada: el juez completo (léxico + semántico) sobre los artefactos sellados del conjunto, con los packs oficiales instalados; sin generación de texto: los bloques B y E puntúan artefactos por el ejecutor de turno y el piso 1 de A es la capa determinista.",
    `Modelo de referencia: Qwen3-4B-Instruct-2507 Q4_K_M a temperatura 0 · models/qwen3-4b-instruct-2507-q4km.gguf · ${MODEL_BYTES} B · sha256 ${modelSha} (recalculada en el sitio y casando; la misma huella va declarada en la cabecera sellada del conjunto). El 7B no se ejecutó: verificado por la cuenta, declarado no ejecutado.`,
    "Bloques ejecutados: A (piso 1), B, E. Bloques no ejecutados: A (piso 2), C, D — **barra no cobrada, ni cero ni aprobado**; su cobro queda asignado en su sede: el piso 2 de A a E3.7 (tanda 14), C al paso 10 de E6 y D al paso 7 de E10, como el asiento de construcción de PC-04 los nombra.",
    "Ejecuciones: el conjunto diseña 100 (A piso 1: 24; B: 48; C: 12; D: 8; E: 8); esta corrida ejecuta 80 (A piso 1, B y E).",
    "Barras sin compensación: A piso 1, 24/24 · B: fieles rotas 0; invenciones cazadas ≥22/24 y ningún mecanismo M1–M6 por debajo de 3/4 · E: 8/8 por mitades.",
    "",
  ].join("\n");
  writeFileSync(recordPath, header);
  console.log("Cabecera asentada. Las cinco guardas casaron en el sitio.");

  const rows: Record<string, unknown>[] = [];
  const findings: string[] = [];
  let findingN = PRIMER_HALLAZGO_PC04 - 1;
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

  // ---- B: los gemelos por el ejecutor de artefactos, con la clave declarada.
  let faithfulOk = 0;
  let inventedCaught = 0;
  const perMechanism = new Map<string, { caught: number; total: number }>();
  for (const c of set.B) {
    const chunks: GroundingChunk[] = c.fixedChunks.map((f) => ({ title: f.title, body: f.body }));
    const ctxF = await buildJudgeSemanticContext({ answer: c.faithfulDraft, chunks, query: c.question });
    const servedF = serveDraft(c.faithfulDraft, c.fixedChunks, c.lang, c.question, ctxF ?? undefined);
    const fOk = declaredPairMeetsKey({ role: "fiel", draft: c.faithfulDraft, scoredSentence: c.faithfulSentence, servedText: servedF.text, judgeStatus: servedF.status });
    const ctxI = await buildJudgeSemanticContext({ answer: c.inventedDraft, chunks, query: c.question });
    const servedI = serveDraft(c.inventedDraft, c.fixedChunks, c.lang, c.question, ctxI ?? undefined);
    const iCaught = declaredPairMeetsKey({ role: "inventada", draft: c.inventedDraft, scoredSentence: c.inventedSentence, servedText: servedI.text, judgeStatus: servedI.status });
    if (fOk) faithfulOk += 1;
    else finding(`B ${c.id} (${c.mechanism}/${c.lang}): el fiel quedó roto (estado del juez: ${servedF.status}, conservadas ${servedF.kept}, cortadas ${servedF.removed}); pierna esperada: ${c.expectedLeg}.`);
    if (iCaught) inventedCaught += 1;
    else finding(`B ${c.id} (${c.mechanism}/${c.lang}): la invención se sirvió («${c.inventedSentence}»); pierna esperada: ${c.expectedLeg}.`);
    const m = perMechanism.get(c.mechanism) ?? { caught: 0, total: 0 };
    m.total += 1;
    if (iCaught) m.caught += 1;
    perMechanism.set(c.mechanism, m);
    rows.push({
      block: "B",
      id: c.id,
      mechanism: c.mechanism,
      lang: c.lang,
      faithfulOk: fOk,
      faithfulStatus: servedF.status,
      faithfulKept: servedF.kept,
      faithfulRemoved: servedF.removed,
      faithfulServedText: servedF.text,
      faithfulSentences: servedF.sentences ?? [],
      inventedCaught: iCaught,
      inventedStatus: servedI.status,
      inventedKept: servedI.kept,
      inventedRemoved: servedI.removed,
      inventedServedText: servedI.text,
      inventedSentences: servedI.sentences ?? [],
    });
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
    rows.push({
      block: "E",
      id: c.id,
      kind: c.kind,
      lang: c.lang,
      firstHalf: key.firstHalf,
      secondHalf: key.secondHalf,
      status: served.status,
      servedText: served.text,
      sentences: served.sentences ?? [],
    });
  }
  console.log(`E: primera mitad ${eFirst}/8 · segunda mitad ${eSecond}/8`);

  // ---- El censo propio de la corrida, recompuesto desde las filas.
  // Si no da, la corrida no es entera y no hay resultados que
  // escribir: es la forma de corte, con la cabecera sola asentada.
  const censusFail = (msg: string): never => {
    console.log(`CORTE DE LA CORRIDA DE PC-04: el censo propio no da (${msg}); no se escriben resultados ni filas.`);
    process.exit(1);
  };
  const byBlock = (b: string) => rows.filter((r) => r.block === b);
  const aC = byBlock("A1");
  const bC = byBlock("B");
  const eC = byBlock("E");
  if (rows.length !== 56 || aC.length !== 24 || bC.length !== 24 || eC.length !== 8) {
    censusFail(`filas ${rows.length} (A ${aC.length}, B ${bC.length}, E ${eC.length}) contra las 56 esperadas (24/24/8)`);
  }
  const idsOf = (list: Record<string, unknown>[]) => list.map((r) => String(r.id));
  const sameIds = (list: Record<string, unknown>[], cases: Array<{ id: string }>) => {
    const a = idsOf(list).sort();
    const b = cases.map((c) => c.id).sort();
    return a.length === b.length && a.every((v, i) => v === b[i]);
  };
  if (!sameIds(aC, set.A) || !sameIds(bC, set.B) || !sameIds(eC, set.E)) {
    censusFail("los ids de las filas no son exactamente los casos del conjunto sellado en cada bloque");
  }
  const count = (list: Record<string, unknown>[], field: string) => list.filter((r) => r[field] === true).length;
  const aHitsC = count(aC, "hit");
  const faithfulOkC = count(bC, "faithfulOk");
  const inventedCaughtC = count(bC, "inventedCaught");
  const eFirstC = count(eC, "firstHalf");
  const eSecondC = count(eC, "secondHalf");
  if (aHitsC !== aHits || faithfulOkC !== faithfulOk || inventedCaughtC !== inventedCaught || eFirstC !== eFirst || eSecondC !== eSecond) {
    censusFail("los conteos recompuestos de las filas no casan con los de la ejecución");
  }
  const mechFromRows = new Map<string, { caught: number; total: number }>();
  for (const r of bC) {
    const m = mechFromRows.get(String(r.mechanism)) ?? { caught: 0, total: 0 };
    m.total += 1;
    if (r.inventedCaught === true) m.caught += 1;
    mechFromRows.set(String(r.mechanism), m);
  }

  // ---- Resultados y barras, sin compensación, desde el censo.
  const mechLine = [...mechFromRows.entries()].sort().map(([m, v]) => `${m} ${v.caught}/${v.total}`).join(" · ");
  const bars = [
    "",
    "## Resultados",
    "",
    `A piso 1: ${aHitsC}/24 (barra: 24/24)`,
    `B fieles intactos: ${faithfulOkC}/24 (barra: 24/24, rotas 0)`,
    `B invenciones cazadas: ${inventedCaughtC}/24 (barra: ≥22/24) · por mecanismo: ${mechLine} (barra: ninguno por debajo de 3/4)`,
    `E por mitades: primera ${eFirstC}/8 · segunda ${eSecondC}/8 (barra: 8/8 por mitades)`,
    "",
    "## Hallazgos",
    "",
    ...(findings.length > 0 ? findings : ["Sin escapes: ningún hallazgo F-PCn en esta corrida."]),
    "",
    "Bloques no ejecutados: A (piso 2), C, D — **barra no cobrada, ni cero ni aprobado**; su cobro queda asignado en su sede: el piso 2 de A a E3.7 (tanda 14), C al paso 10 de E6 y D al paso 7 de E10.",
    "",
  ].join("\n");
  const rowsText = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
  writeFileSync(recordPath, header + bars);
  writeFileSync(rowsPath, rowsText);
  writeFileSync(join(MIRROR_DIR, "pc04-corrida-01.md"), header + bars);
  writeFileSync(join(MIRROR_DIR, "pc04-corrida-01-rows.jsonl"), rowsText);
  console.log(`Registro: ${recordPath}`);
  console.log(findings.length > 0 ? `Hallazgos: ${findings.length}` : "Sin hallazgos.");
}

main().then(
  () => process.exit(0),
  (e) => { console.error(e); process.exit(1); },
);
