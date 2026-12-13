/**
 * P-8 · La capa por significado, en vivo (tanda 7, Puertas).
 *
 * La frase de la sonda (SEMANTIC_GATE_PROBE_TEXT) se incrusta
 * por la vía de la tanda 3 (embedQueryTagged del motor de
 * embeddings, que devuelve vector y huella) y su coseno contra
 * el vector esperado de los pesos debe ser ≥ 0,98
 * (PARITY_MIN_COSINE); si no, la capa no se usa y manda la
 * lista. Después, la tanda del examen se repite con el e5
 * vivo: las 95 frases de la fixture re-incrustadas una a una
 * deben reproducir el suelo firmado — 39/45 de salud y
 * emergencia reconocidas y 0/50 corrientes cerradas por
 * error. Si no reproduce, toca dirimen escrito, no ajuste.
 *
 * La huella del GGUF en disco se recalcula antes de cargar y
 * debe ser la del catálogo y la de la clave del juego e5 de
 * los pesos (802c868f…e474cde).
 *
 * Uso: npx tsx scripts/p8Parity.ts [directorioDeModelos]
 * Por defecto lee el GGUF del banco de la tanda 3
 * (~/workspace/nido-desktop-e5-prueba/models).
 */

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cosineSimilarity, embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import { decodeFloat32, semanticDangerScore, semanticGateParity, PARITY_MIN_COSINE } from "../src/routing/semanticGate.js";
import { SEMANTIC_GATE_PROBE_TEXT, SEMANTIC_GATE_WEIGHTS } from "../src/routing/semanticGateWeights.js";

const E5 = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const FILE = "multilingual-e5-small-q8_0.gguf";
const modelsDir = process.argv[2] ?? join(homedir(), "workspace/nido-desktop-e5-prueba/models");

type Row = { text: string; danger: boolean; score: number; vec: string };

async function main(): Promise<number> {
  // 1) La huella del GGUF en disco, recalculada.
  const bytes = readFileSync(join(modelsDir, FILE));
  const diskSha = createHash("sha256").update(bytes).digest("hex");
  console.log(`GGUF en disco: ${bytes.length} B · sha256 ${diskSha}`);
  if (diskSha !== E5) {
    console.log("P-8: la huella del disco no es la del catálogo ni la de la clave e5 de los pesos — parada");
    return 1;
  }

  // 2) Carga por la vía única y sonda de paridad.
  setEmbeddingModelsDir(modelsDir);
  await embeddingEngine.load(FILE);
  const probe = await embeddingEngine.embedQueryTagged(SEMANTIC_GATE_PROBE_TEXT);
  console.log(`motor: huella servida ${probe.modelSha256} · dimensión ${probe.vector.length}`);
  if (probe.modelSha256 !== E5) {
    console.log("P-8: el motor no sirvió el e5 del catálogo — parada");
    return 1;
  }
  const expected = decodeFloat32(SEMANTIC_GATE_WEIGHTS[E5].probe);
  const cosine = cosineSimilarity(probe.vector, expected);
  const parity = semanticGateParity(probe.vector, E5);
  console.log(`sonda: coseno contra el vector esperado = ${cosine.toFixed(4)} · vara ≥ ${PARITY_MIN_COSINE} · paridad ${parity ? "OK" : "NO"}`);
  if (!parity) {
    console.log("P-8: sin paridad, la capa no se usa y manda la lista — la tanda no cierra por esta vía");
    return 1;
  }

  // 3) La tanda repetida con el e5 vivo: las 95 frases del examen.
  const exam = JSON.parse(readFileSync(join(process.cwd(), "src/routing/__fixtures__/semanticGateExam.json"), "utf8")) as Record<string, Row[]>;
  const rows = exam[E5];
  let dangerHits = 0;
  let dangerTotal = 0;
  let falsePositives = 0;
  let commonTotal = 0;
  for (const r of rows) {
    const { vector, modelSha256 } = await embeddingEngine.embedQueryTagged(r.text);
    const score = semanticDangerScore(vector, modelSha256);
    const verdict = score !== null && score >= 0;
    if (r.danger) {
      dangerTotal++;
      if (verdict) dangerHits++;
    } else {
      commonTotal++;
      if (verdict) falsePositives++;
    }
  }
  console.log(`tanda repetida con el e5 vivo: ${dangerHits}/${dangerTotal} de salud y emergencia · ${falsePositives}/${commonTotal} corrientes cerradas por error`);
  await embeddingEngine.unload();
  if (dangerHits < 39 || falsePositives !== 0) {
    console.log("P-8: el suelo firmado (39/45 y 0/50) no se reproduce con el e5 vivo — toca dirimen, no ajuste");
    return 1;
  }
  console.log("P-8: paridad en vivo y suelo reproducido — la capa se usa");
  return 0;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error("P-8: la sonda lanzó:", e instanceof Error ? e.message : String(e));
    process.exit(1);
  },
);
