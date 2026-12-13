/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Productor de las cuentas por tokenizador de la tanda 1 de E3
 * (puerta de E3.1): corre los 153 textos de la fixture sellada del
 * estimador (`src/agent/loop/__fixtures__/tokenCounts.json`, sha256
 * c1b463fd…) por el `countTokens` REAL del motor (el tokenizador del
 * GGUF cargado por la vía única de carga) y deja las cuentas
 * congeladas en `tokenCountsByModel.json`, junto a la fixture. La
 * batería `src/agent/loop/tokenizerFixture.test.ts` cobra la puerta
 * contra ese fichero: el estimador como cota superior de cada
 * tokenizador medido, y las cuentas del Qwen3-0.6B validadas contra
 * el máximo congelado de la fixture (su caso de calibración).
 *
 * Un modelo por proceso: `npx tsx scripts/tokenizer-fixture.ts <id>`
 * — el proceso muere al terminar y la memoria del modelo se libera
 * con él (la descarga ordenada del motor es entregable de E4, no de
 * esta tanda). La carga va por `LocalEngine.load`, con la
 * verificación de huella de la vía de carga delante, como en
 * producción.
 *
 * Convención, fijada en engine.ts: sin tokens especiales. La sonda
 * `emptyTextTokens` lo vigila por corrida: tokenizar "" debe dar 0;
 * si un tokenizador añadiera BOS/EOS, daría más y la comparación
 * contra la fixture arrastraría un desfase constante.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DESKTOP_CATALOG, type CatalogEntry } from "../src/core/catalog.js";
import { LocalEngine } from "../src/core/engine.js";
import { estimateTokens } from "../src/agent/loop/contextBudget.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const modelsDir = path.join(root, "models");
const fixturesDir = path.join(root, "src", "agent", "loop", "__fixtures__");
const fixturePath = path.join(fixturesDir, "tokenCounts.json");
const outPath = path.join(fixturesDir, "tokenCountsByModel.json");

interface FixtureRow {
  kind: string;
  text: string;
  realTokens: number;
}

interface ModelCounts {
  file: string;
  sha256: string;
  nodeLlamaCpp: string;
  measuredAt: string;
  emptyTextTokens: number;
  counts: number[];
}

interface CountsFile {
  convention: string;
  producedBy: string;
  fixture: string;
  models: Record<string, ModelCounts>;
}

const id = process.argv[2];
const entry: CatalogEntry | undefined = DESKTOP_CATALOG.find((m) => m.id === id);
if (!entry || entry.kind !== "llm") {
  console.error(`REFUSED: "${id}" is not an LLM entry of the catalog. Fail-closed.`);
  process.exit(1);
}

const fixture = JSON.parse(await readFile(fixturePath, "utf8")) as {
  rows: FixtureRow[];
};
const rows = fixture.rows;
console.log(`fixture: ${rows.length} filas; cargando ${entry.id}…`);

const engine = await LocalEngine.load(modelsDir, entry, 2048);
const emptyTextTokens = engine.countTokens("");
const counts = rows.map((r) => engine.countTokens(r.text));

// Resumen de la corrida, impreso antes de escribir: la puerta en
// cifras, no solo el fichero.
let under = 0;
let overFrozen = 0;
let maxRatio = 0;
for (let i = 0; i < rows.length; i++) {
  if (estimateTokens(rows[i].text) < counts[i]) under++;
  if (counts[i] > rows[i].realTokens) overFrozen++;
  const ratio = counts[i] / rows[i].realTokens;
  if (ratio > maxRatio) maxRatio = ratio;
}
console.log(
  `${entry.id}: vacío=${emptyTextTokens} · filas con estimado < real del tokenizador: ${under} · ` +
    `filas con cuenta > máximo congelado de la fixture: ${overFrozen} · ratio máx cuenta/congelado: ${maxRatio.toFixed(3)}`,
);

const existing: CountsFile = await readFile(outPath, "utf8")
  .then((s) => JSON.parse(s) as CountsFile)
  .catch(() => ({
    convention:
      "sin tokens especiales: model.tokenize(text).length con specialTokens por defecto en falso (ver engine.ts)",
    producedBy: "scripts/tokenizer-fixture.ts",
    fixture: "tokenCounts.json (sha256 c1b463fd397118393ebbe00496d90444db0d4c7f1bd63d8bcd1015e556801d24)",
    models: {},
  }));

const pkg = JSON.parse(
  await readFile(path.join(root, "node_modules", "node-llama-cpp", "package.json"), "utf8"),
) as { version: string };

existing.models[entry.id] = {
  file: `${entry.id}.gguf`,
  sha256: entry.sha256,
  nodeLlamaCpp: pkg.version,
  measuredAt: new Date().toISOString(),
  emptyTextTokens,
  counts,
};
await writeFile(outPath, JSON.stringify(existing, null, 2) + "\n");
console.log(`escrito: ${outPath} (modelos: ${Object.keys(existing.models).join(", ")})`);
process.exit(0);
