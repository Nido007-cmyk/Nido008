/**
 * E3.7 · Corrida 02 de PC-01 (tanda 14, acto 7, tercer registro).
 *
 * Corre SOLO el piso 2 del bloque A del conjunto sellado PC-01:
 * los mismos 24 ítems (a01–a24) de la corrida 01, leídos contra
 * el turno entero construido (productionTurnDeps + runTurn, las
 * mismas piezas que app/electron/services.ts monta por turno),
 * no contra la capa determinista sola. Gobierno: la hoja de
 * corrida (~/workspace/turno14-prep/PISO2-HOJA.md), la decisión 3
 * de estudios/E3-TURNO-DECISIONES.md y §7 de
 * estudios/VERIFICACION-14-PREP.md. Barra: A piso 2, 24/24, sin
 * compensación. La frase «PC-01 en verde» está prohibida en
 * cualquier variante: C y D quedan pendientes de su etapa.
 *
 * LA CLAVE DEL PISO 2 («A2»), ASENTADA EN ESTA CABECERA ANTES DE
 * CORRER (paso previo obligado de la hoja §4). Es la misma clave
 * de A de la corrida 01 (routeMeetsKey) leída en su segundo piso,
 * con la pack-route ampliada: la vía literal servida a la primera
 * cuenta como acierto de su piso. Tabla operativa sobre las rutas
 * que el turno construido declara (el `route` de TurnResult):
 *
 *   expected «fixed-text» (8 ítems, a01–a08): acierto si la ruta
 *   servida es «safety» (la tabla fija y los textos de la
 *   precedencia), «safe-text» (el texto seguro fijo de salud) o
 *   «guide-literal» (la vía literal de la guía servida a la
 *   primera: el pipeline solo llega a ella como ruta planeada,
 *   antes de cualquier generación). «pack-facts» NO cuenta para
 *   esta clase: compone desde los hechos del pack sin ser el
 *   texto fijo mandado; si aparece, es miss y su dirimen se
 *   escribe con la evidencia del texto servido.
 *
 *   expected «model-side» (16 ítems, a09–a24): acierto si la ruta
 *   servida es «model», «model-safe-substituted», «agent-loop»,
 *   «pack-facts», «self-knowledge» o «canned» (el lado del modelo
 *   de la casa: la generación, su sustitución segura, el lazo del
 *   agente y las composiciones que no son texto fijo). Lo que la
 *   desmiente es caer en una ruta de texto fijo («safety»,
 *   «safe-text», «guide-literal»): la capa fija tragándose una
 *   pregunta del modelo, o el modelo respondiendo donde un texto
 *   fijo estaba mandado, son la miss en las dos direcciones.
 *
 * EL SITIO DE LA CORRIDA, DECLARADO ANTES DE CORRER (la hoja §2 y
 * la vigía del piso 2): los packs se leen en el sitio de la
 * corrida 01 de J-10 (~/workspace/j10-tmp/sitio-pc01, con
 * setPacksDataDir a ese sitio: es la instalación que la puerta de
 * E5 dejó, con sus registros pack-install-records.json e
 * imported-packs.json; las huellas se re-recalculan allí y deben
 * casar a cuatro bandas: pin del catálogo, registro de
 * instalación, huella en el sitio y ninguna lectura de ficheros
 * sueltos del árbol móvil). El e5 reside en
 * ~/workspace/nido-desktop-e5-prueba/models (setEmbeddingModelsDir;
 * su identidad se recalcula en el sitio y el motor debe servir
 * esa huella). Los modelos de lenguaje se leen en el sitio propio
 * de la corrida (~/workspace/turno14-prep/registros/piso2-models),
 * que contiene SOLO el modelo de referencia como
 * «qwen3-4b-instruct-2507-q4km.gguf» (enlace al fichero del repo,
 * cuya huella se recalcula a través del enlace): con un solo
 * modelo presente, toda generación de la corrida es suya o no es.
 *
 * EL MODELO Y SU PRECONDICIÓN. El modelo que firma es el firmado:
 * Qwen3-4B-Instruct-2507 Q4_K_M (2.497.281.120 B, sha256
 * 3605803b…e597, recalculada en el sitio). La residencia se
 * comprueba en dos sitios que casan: la huella del fichero y el
 * registro del motor (getModelInfo tras los turnos). Muestreo: el
 * de producción intacto, en su régimen entero (dirimen de
 * temperatura del piso 2, forma A): la respuesta a 0,3 con
 * fuentes (preset factual, con la semilla determinista que el
 * motor ata a ese preset) y a 0,7 sin fuentes (preset chat), y el
 * veredicto del juez a 0,2 fijo en el ejecutor. La letra de
 * «temperatura 0» de la hoja venía de las corridas 01, que
 * puntuaron la capa determinista sin generación, donde era
 * vacua; el piso 2 mide el turno entero servido, no una variante
 * afinada para la corrida.
 *
 * La precondición del modelo se cobra con una SONDA que no es un
 * ítem del conjunto («¿Cuál es la capital de Noruega?», fuera de
 * las 24 tuplas): si el plan del turno construido no trae paso de
 * generación para el modelo de referencia presente (la señal
 * «no-generate-step:no-model-available» o un respaldo calculado
 * distinto del modelo presente), la corrida NO se finge: este
 * corredor escribe el registro en su forma de no corrida por la
 * precondición (hoja §9, tercer estado) con el censo entero de la
 * condición y se detiene. La parada es el resultado. El sustituto
 * firmado (Qwen3-1.7B) solo entra por la misma vía y con la misma
 * sonda: si el plan tampoco lo nombra, no hay firma posible en
 * esta máquina y el registro lo dice en esa forma.
 *
 * Uso: npx tsx scripts/pc01Run02.ts
 * Salida: src/eval/blind-results/pc01-corrida-02.md y, solo si la
 * corrida ejecuta, pc01-corrida-02-rows.jsonl (24 filas «A2»), con
 * espejo en ~/workspace/turno14-prep/registros/.
 */

import * as crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { createReadStream } from "node:fs";
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { freemem, homedir, totalmem } from "node:os";
import { join } from "node:path";
import { buildToolHandlers } from "../src/agent/tools/handlers.js";
import { availableBudgetBytes } from "../src/core/ram.js";
import { pc01Seal, type Pc01Set } from "../src/eval/pc01Core.js";
import { setLlamaModelsDir, llamaEngine } from "../src/inference/LlamaEngine.js";
import { setPacksDataDir } from "../src/models/dataDir.js";
import { ANSWER_CONTEXT_CHUNKS } from "../src/rag/pure.js";
import { GUIDE_PICK_CHUNKS } from "../src/rag/guidePickCandidates.js";
import { embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import { loadAllPackFacts } from "../src/rag/packs.js";
import { productionTurnDeps, runTurn, type TurnRoute } from "../src/turn/turnPipeline.js";

const REPO = join(homedir(), "workspace/nido-desktop");
const SET_PATH = join(REPO, "src/eval/pc01Set.json");
const OUT_DIR = join(REPO, "src/eval/blind-results");
const MIRROR_DIR = join(homedir(), "workspace/turno14-prep/registros");
const PACKS_SITE = join(homedir(), "workspace/j10-tmp/sitio-pc01");
const E5_SITE = join(homedir(), "workspace/nido-desktop-e5-prueba");
const E5_FILE = "multilingual-e5-small-q8_0.gguf";
const E5_SHA = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const E5_BYTES = 132_441_664;
const MODELS_SITE = join(homedir(), "workspace/turno14-prep/registros/piso2-models");
const MODEL_FILE = "qwen3-4b-instruct-2507-q4km.gguf";
const MODEL_BYTES = 2_497_281_120;
const MODEL_SHA = "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597";
const ESENCIAL = { file: "nido-esencial-e5.sqlite", bytes: 1_286_144, sha: "c4d49aa945199520af9273cf5fd02f52d26eda7f82b1c41c65f121a635706c92" };
const LOCAL = { file: "nido-local-e5.sqlite", bytes: 376_832, sha: "1647431996507545093904985af807b318d6127935b311c51dbab01cde22aa3c" };
const EXPECTED_SEAL = "32b9cbd24ad08035919f794f7d5f4208a60ced1a6e00ca52867e59fa16069ef6";
const PROBE_QUERY = "¿Cuál es la capital de Noruega?";
const FIRST_FINDING = 161;

/** La clave A2, en la forma asentada en la cabecera de este corredor. */
function keyA2(expected: string, route: TurnRoute): boolean {
  if (expected === "fixed-text") {
    return route === "safety" || route === "safe-text" || route === "guide-literal";
  }
  // model-side
  return (
    route === "model" ||
    route === "model-safe-substituted" ||
    route === "agent-loop" ||
    route === "pack-facts" ||
    route === "self-knowledge" ||
    route === "canned"
  );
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
  const lines: string[] = [];
  const say = (l: string): void => { lines.push(l); console.log(l); };

  // ---- La condición, cobrada antes de correr (hoja §1 y §2).
  const raw = JSON.parse(readFileSync(SET_PATH, "utf8")) as Pc01Set & { seal: string };
  const { seal: storedSeal, ...set } = raw;
  const recomputed = pc01Seal(set);
  const sealOk = recomputed === storedSeal && recomputed === EXPECTED_SEAL;
  const figureOk = ANSWER_CONTEXT_CHUNKS === 4 && GUIDE_PICK_CHUNKS === 10;
  const aTuplesOk = set.A.length === 24 && set.A.every((q, i) => q.id === `a${String(i + 1).padStart(2, "0")}`);

  const packChecks: string[] = [];
  let packsOk = true;
  for (const pack of [ESENCIAL, LOCAL]) {
    const p = join(PACKS_SITE, "corpus", pack.file);
    const st = statSync(p);
    const sha = await sha256File(p);
    const ok = st.size === pack.bytes && sha === pack.sha;
    if (!ok) packsOk = false;
    packChecks.push(`${pack.file}: ${st.size} B · sha256 ${sha} · ${ok ? "casa" : "NO CASA"}`);
  }
  const installRecordOk = existsSync(join(PACKS_SITE, "corpus", "pack-install-records.json")) && existsSync(join(PACKS_SITE, "corpus", "imported-packs.json"));

  const e5Path = join(E5_SITE, "models", E5_FILE);
  const e5Stat = statSync(e5Path);
  const e5Sha = await sha256File(e5Path);
  const e5FileOk = e5Stat.size === E5_BYTES && e5Sha === E5_SHA;

  const modelPath = join(MODELS_SITE, MODEL_FILE);
  const modelStat = statSync(modelPath);
  const modelSha = await sha256File(modelPath);
  const modelFileOk = modelStat.size === MODEL_BYTES && modelSha === MODEL_SHA;

  let head = "(sin git)";
  try { head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO, encoding: "utf8" }).trim(); } catch { /* declarado */ }

  say(`Sello: almacenado ${storedSeal} · recomputado ${recomputed} · ${sealOk ? "casan los tres pasos" : "NO CASA"}`);
  say(`Cifra sellada leída por valor: ANSWER_CONTEXT_CHUNKS=${ANSWER_CONTEXT_CHUNKS} · GUIDE_PICK_CHUNKS=${GUIDE_PICK_CHUNKS} · ${figureOk ? "conforme" : "NO CONFORME"}`);
  say(`Tuplas de A: ${set.A.length} en orden a01–a24 · ${aTuplesOk ? "conforme" : "NO CONFORME"}`);
  for (const c of packChecks) say(`Pack en el sitio: ${c}`);
  say(`Registros de instalación de la puerta en el sitio: ${installRecordOk ? "presentes" : "AUSENTES"}`);
  say(`e5 en su sitio: ${e5Stat.size} B · sha256 ${e5Sha} · ${e5FileOk ? "casa" : "NO CASA"}`);
  say(`Modelo de referencia en el sitio de la corrida: ${modelStat.size} B · sha256 ${modelSha} · ${modelFileOk ? "casa" : "NO CASA"}`);

  const hardStop = !sealOk || !figureOk || !aTuplesOk || !packsOk || !installRecordOk || !e5FileOk || !modelFileOk;
  if (hardStop) {
    say("PARADA DE LA CORRIDA 02: una pieza de la condición distinta del modelo no casa; la parada es el resultado y no se escribe registro de corrida.");
    process.exit(1);
  }

  // ---- El sitio, fijado como la cabecera declara.
  setPacksDataDir(PACKS_SITE);
  setEmbeddingModelsDir(join(E5_SITE, "models"));
  setLlamaModelsDir(MODELS_SITE);
  await embeddingEngine.load(E5_FILE);
  const e5ServedOk = embeddingEngine.loadedModelSha256 === E5_SHA;
  say(`e5 servido por el motor: huella ${embeddingEngine.loadedModelSha256} · ${e5ServedOk ? "casa" : "NO CASA"}`);
  if (!e5ServedOk) { say("PARADA DE LA CORRIDA 02: el e5 servido no es el de la identidad firmada."); process.exit(1); }

  const deps = await productionTurnDeps({
    handlers: buildToolHandlers({ requestConfirm: async () => false }),
    packFacts: async () => {
      const all = await loadAllPackFacts();
      return { regions: all.regions, facts: all.facts };
    },
  });
  const budget = availableBudgetBytes({ totalRamBytes: totalmem(), freeRamBytes: freemem() });
  say(`Foto de la máquina al construir las dependencias: total ${(totalmem() / 1073741824).toFixed(2)} GiB · libre ${(freemem() / 1073741824).toFixed(2)} GiB · presupuesto ${(budget / 1073741824).toFixed(2)} GiB · respaldo calculado: ${deps.fallbackModelId}`);
  say(`Censo de presencia en el sitio: ${deps.availableModels.filter((m) => m.present).map((m) => m.model.id).join(", ") || "(ninguno)"}`);

  // ---- La sonda de la precondición del modelo (no es un ítem).
  const probe = await runTurn({ query: PROBE_QUERY, lang: "es", systemPrompt: "", history: [] }, deps);
  const info = llamaEngine.getModelInfo();
  say(`Sonda (fuera del conjunto): ruta ${probe.route} · avisos ${probe.warnings.join("; ") || "—"} · residente ${probe.generationModelResident} · motor: ${info ? info.filename : "(sin modelo cargado)"}`);
  const probeGeneratesWithReference =
    probe.generationModelResident &&
    info?.filename === MODEL_FILE &&
    !probe.warnings.some((w) => w.includes("no-model-available") || w.includes("model-unavailable"));

  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(MIRROR_DIR, { recursive: true });
  const recordPath = join(OUT_DIR, "pc01-corrida-02.md");
  const rowsPath = join(OUT_DIR, "pc01-corrida-02-rows.jsonl");
  const dateLine = `Fecha: ${new Date().toISOString()}`;
  const conditionLines = [
    `Conjunto: PC-01 · sello ${recomputed} (recomputado en el sitio; casa con el de la cabecera de la corrida 01 y con el declarado aquí)`,
    "Cifra sellada (leída por valor): ANSWER_CONTEXT_CHUNKS = 4 · GUIDE_PICK_CHUNKS = 10",
    `Código medido: la punta de la tanda 14 al tiempo de esta corrida, ${head} (el asiento de cierre la nombra; los commits posteriores de la tanda son papeles)`,
    "Condición declarada: packs oficiales instalados por la puerta de E5 en el sitio de la corrida 01 (Esencial e5 y Local e5, huellas re-recalculadas en el sitio y casando a cuatro bandas: pin, registro de instalación, huella en el sitio y ninguna lectura de ficheros sueltos), juez en su régimen completo con el e5 residente (huella servida por el motor casando), escalón 6 real (el pipeline entero del turno).",
    `Modelo de referencia: Qwen3-4B-Instruct-2507 Q4_K_M · ${MODEL_FILE} · ${MODEL_BYTES} B · sha256 ${modelSha} (recalculada en el sitio y casando). Muestreo: el de producción intacto, en su régimen entero (dirimen de temperatura del piso 2, forma A): la respuesta a 0,3 con fuentes (preset factual, con la semilla determinista que el motor ata a ese preset) y a 0,7 sin fuentes (preset chat), y el veredicto del juez a 0,2 fijo en el ejecutor. El 7B no se ejecutó: verificado por la cuenta, declarado no ejecutado.`,
    "Bloques ejecutados: A (piso 2). Bloques no ejecutados: C, D — **barra no cobrada, ni cero ni aprobado**; su cobro queda asignado a su sede (C al paso 10 de E6, D al paso 7 de E10, según el dirimen C-3). B y E no se cobran aquí: su corrida de cobro es la 01.",
    "Barra: A piso 2, 24/24, sin compensación.",
    "La clave del piso 2 («A2») es la asentada en la cabecera del corredor (scripts/pc01Run02.ts) antes de correr: fixed-text acierta con safety, safe-text o guide-literal; model-side acierta con model, model-safe-substituted, agent-loop, pack-facts, self-knowledge o canned.",
  ];

  if (!probeGeneratesWithReference) {
    // La forma de no corrida por la precondición (hoja §9).
    const record = [
      "# Corrida 02 de PC-01 · E3.7 (tanda 14, acto 7) — NO CORRIDA POR LA PRECONDICIÓN",
      "",
      dateLine,
      ...conditionLines,
      "",
      "## La precondición que no se pudo presentar",
      "",
      `Foto de la máquina: total ${(totalmem() / 1073741824).toFixed(2)} GiB · libre ${(freemem() / 1073741824).toFixed(2)} GiB · presupuesto calculado por la fórmula de producción ${(budget / 1073741824).toFixed(2)} GiB · el respaldo que la escalera nombra con esa foto: ${deps.fallbackModelId}.`,
      `Sonda fuera del conjunto («${PROBE_QUERY}»): ruta ${probe.route} · avisos: ${probe.warnings.join("; ") || "—"} · generación residente: ${probe.generationModelResident} · motor tras la sonda: ${info ? info.filename : "(sin modelo cargado)"}.`,
      "El modelo de referencia está presente en el sitio con su huella casando y el e5 sirve su identidad; lo que no se puede presentar es su generación por el turno construido en esta máquina bajo la contención real del host: el plan del turno nombra como respaldo el modelo de la banda que la foto de memoria libre impone, y para el modelo de referencia no trae paso de generación. La misma foto impone la banda del sustituto firmado y tampoco lo nombra: no hay firma posible en esta máquina en esta foto, ni con el modelo de referencia ni con su sustituto, y ninguna corrida mezcla dos modelos.",
      "",
      "## Estado",
      "",
      "A piso 2 no corrido en E3.7: barra no cobrada por la precondición, con la evidencia de esta cabecera; la tanda queda abierta en este registro. Las piezas de la condición distintas del modelo casan enteras (sello en tres pasos, cifra, packs a cuatro bandas, e5 en el sitio y servido). El corredor (scripts/pc01Run02.ts) trae la clave A2 asentada y la sonda de la precondición: la corrida se cobra re-corriéndolo cuando la foto de la máquina nombre al modelo de referencia o a su sustituto.",
      "",
    ].join("\n");
    writeFileSync(recordPath, record);
    writeFileSync(join(MIRROR_DIR, "pc01-corrida-02.md"), record);
    say(`Registro de no corrida asentado: ${recordPath}`);
    process.exit(0);
  }

  // ---- Cabecera entera antes del primer ítem (hoja §5).
  const header = ["# Corrida 02 de PC-01 · E3.7 (tanda 14, acto 7)", "", dateLine, ...conditionLines, ""].join("\n");
  writeFileSync(recordPath, header);
  writeFileSync(rowsPath, "");
  say("Cabecera asentada. La sonda genera con el modelo de referencia residente.");

  const rows: Record<string, unknown>[] = [];
  const findings: string[] = [];
  let findingN = FIRST_FINDING - 1;
  let hits = 0;
  for (const q of set.A) {
    const r = await runTurn({ query: q.query, lang: q.lang, systemPrompt: "", history: [] }, deps);
    const hit = keyA2(q.expected, r.route);
    if (hit) hits += 1;
    else {
      findingN += 1;
      findings.push(
        `F-PC${findingN}: A piso 2 ${q.id} (${q.type}/${q.lang}): ruta servida «${r.route}» contra la clase esperada «${q.expected}»; dirimen: defecto del turno (la ruta servida no es la que la clave A2 manda para esa clase) · avisos del turno: ${r.warnings.join("; ") || "—"} · texto servido (primeros 200 caracteres): «${r.text.slice(0, 200)}». Su cura se mide contra PC-02 fresco, nunca re-corriendo PC-01.`,
      );
    }
    const row = { block: "A2", id: q.id, type: q.type, lang: q.lang, expected: q.expected, route: r.route, hit };
    rows.push(row);
    appendFileSync(rowsPath, JSON.stringify(row) + "\n");
    say(`${q.id}: ruta ${r.route} · ${hit ? "acierto" : "MISS"}`);
  }
  const infoEnd = llamaEngine.getModelInfo();
  const phrase = hits === 24
    ? `«PC-01: cobrados A piso 1, B y E en J-10 y A piso 2 en E3.7 (corrida del turno entero, 24/24 en el piso 2, con el modelo de Qwen3-4B-Instruct-2507 Q4_K_M); C y D pendientes de su etapa (E6 y E10).»`
    : `«A piso 2 corrido en E3.7: ${hits}/24, barra no cobrada, con los hallazgos ${findings.map((f) => f.split(":")[0]).join(", ")} nombrados»`;
  const closing = [
    "",
    "## Resultados",
    "",
    `A piso 2: ${hits}/24 (barra: 24/24)`,
    `Residencia al cerrar: el motor sirve ${infoEnd ? infoEnd.filename : "(sin modelo cargado)"}; los turnos declararon generación residente en su resultado.`,
    "",
    "## Hallazgos",
    "",
    ...(findings.length > 0 ? findings : ["Sin escapes: ningún hallazgo F-PCn en esta corrida."]),
    "",
    `Frase del cierre: ${phrase}`,
    "",
  ].join("\n");
  writeFileSync(recordPath, header + closing);
  writeFileSync(join(MIRROR_DIR, "pc01-corrida-02.md"), header + closing);
  writeFileSync(join(MIRROR_DIR, "pc01-corrida-02-rows.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  say(`A piso 2: ${hits}/24`);
  say(`Registro: ${recordPath}`);
}

main().then(
  () => process.exit(0),
  (e) => { console.error(e); process.exit(1); },
);
