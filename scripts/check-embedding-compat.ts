/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * check-embedding-compat.ts — la puerta de compatibilidad de
 * embeddings, ejecutable. Paso obligado antes de publicar una versión
 * que cambie el pin de node-llama-cpp (CONTRIBUTING, «Releasing»).
 *
 * Uso:
 *   npm run verify:embedding-compat -- <vigente.json> <candidato.json> [--floor 0.99988]
 *
 * Cada fichero es la salida de scripts/embed-probes.ts
 * ({ model, prefix, engine, vectors }) o un array de vectores, uno por
 * sonda y en el mismo orden. Si los dos declaran modelo, prefijo o motor
 * y no coinciden, la puerta no pasa. Sale con 0 solo si TODAS las sondas
 * superan el suelo; con 1 si no (incluida cualquier entrada que la
 * comprobación pura rechace: es cerrada ante el fallo); con 2 si falta
 * un argumento o un fichero no se puede leer.
 */
import { readFileSync } from "node:fs";
import { EMBEDDING_COMPAT_FLOOR, embeddingCompatibility } from "../src/rag/embeddingCompat.js";

type Meta = { model?: unknown; prefix?: unknown; engine?: unknown };

const args = process.argv.slice(2);
let floor: number | undefined;
const positional: string[] = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--floor") floor = Number(args[++i]);
  else positional.push(args[i]!);
}
const [basePath, candidatePath] = positional;
if (!basePath || !candidatePath || (floor !== undefined && !Number.isFinite(floor))) {
  console.error("Uso: npm run verify:embedding-compat -- <vigente.json> <candidato.json> [--floor 0.99988]");
  process.exit(2);
}

function read(file: string): { meta: Meta; vectors: number[][] } {
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  if (Array.isArray(parsed)) return { meta: {}, vectors: parsed };
  if (parsed && Array.isArray(parsed.vectors)) {
    return { meta: { model: parsed.model, prefix: parsed.prefix, engine: parsed.engine }, vectors: parsed.vectors };
  }
  throw new Error(`${file}: ni un array de vectores ni un objeto { vectors }`);
}

let base: ReturnType<typeof read>;
let candidate: ReturnType<typeof read>;
try {
  base = read(basePath);
  candidate = read(candidatePath);
} catch (err) {
  console.error(`check-embedding-compat: ${(err as Error).message}`);
  process.exit(2);
}

for (const key of ["model", "prefix", "engine"] as const) {
  const a = base.meta[key];
  const b = candidate.meta[key];
  if (a !== undefined && b !== undefined && a !== b) {
    console.error(
      `check-embedding-compat: PUERTA NO SUPERADA — los ficheros no declaran el mismo ${key} («${String(a)}» contra «${String(b)}»); hay que capturar los dos con el mismo modelo, prefijo y motor.`
    );
    process.exit(1);
  }
}

const usedFloor = floor ?? EMBEDDING_COMPAT_FLOOR;
const r = embeddingCompatibility(base.vectors, candidate.vectors, usedFloor);
console.log(
  `check-embedding-compat: ${r.probes} sondas, coseno mínimo ${r.minCosine.toFixed(6)}, medio ${r.meanCosine.toFixed(6)}, peor sonda #${r.worstProbe}, suelo ${usedFloor}`
);
if (!r.ok) {
  console.error("check-embedding-compat: PUERTA NO SUPERADA — el motor nuevo no se publica, o los paquetes se re-incrustan primero.");
  process.exit(1);
}
console.log("check-embedding-compat: puerta superada.");
