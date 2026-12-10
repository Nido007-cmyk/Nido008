/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * embed-probes.ts — captura el conjunto sonda fijo
 * (src/rag/embeddingProbes.json) con el motor de embeddings de NIDO PC
 * (la misma EmbeddingEngine de la app, sobre el node-llama-cpp
 * instalado), para la puerta de compatibilidad de embeddings
 * (src/rag/embeddingCompat.ts, scripts/check-embedding-compat.ts).
 *
 * Uso:
 *   npm run embed:probes -- <modelo.gguf> <salida.json> [--prefix "passage: "]
 *
 * Se captura dos veces con el MISMO fichero de modelo y el mismo
 * prefijo: una con el motor vigente y otra con el candidato instalado.
 * El prefijo por defecto es "" (bge-small); para multilingual-e5 se
 * pasa --prefix "passage: ", el de los paquetes.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import PROBES from "../src/rag/embeddingProbes.json" with { type: "json" };

const args = process.argv.slice(2);
let prefix = "";
const positional: string[] = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--prefix") prefix = args[++i] ?? "";
  else positional.push(args[i]!);
}
const [modelPath, outPath] = positional;
if (!modelPath || !outPath) {
  console.error('Uso: npm run embed:probes -- <modelo.gguf> <salida.json> [--prefix "passage: "]');
  process.exit(2);
}
if (!Array.isArray(PROBES) || PROBES.length === 0 || PROBES.some((p) => typeof p !== "string" || p.length === 0)) {
  console.error("src/rag/embeddingProbes.json no es una lista de textos válida.");
  process.exit(2);
}

// La versión del motor que hizo la captura, para el acta. El paquete no
// exporta su package.json: se sube desde su punto de entrada hasta él.
function engineVersionOf(): string | null {
  try {
    let dir = path.dirname(createRequire(import.meta.url).resolve("node-llama-cpp"));
    for (let i = 0; i < 6; i++) {
      const pkgPath = path.join(dir, "package.json");
      if (existsSync(pkgPath)) {
        const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
        if (pkg.name === "node-llama-cpp") return String(pkg.version);
      }
      dir = path.dirname(dir);
    }
  } catch {
    // sin versión: la captura sigue valiendo, sin la anotación
  }
  return null;
}
const engineVersion = engineVersionOf();

setEmbeddingModelsDir(path.dirname(path.resolve(modelPath)));
await embeddingEngine.load(path.basename(modelPath));
const vectors: number[][] = [];
for (const probe of PROBES as string[]) {
  vectors.push(Array.from(await embeddingEngine.embed(prefix + probe)));
}
const sha = embeddingEngine.loadedModelSha256;
await embeddingEngine.unload();
if (!sha) {
  console.error("embed-probes: el motor no dio la huella del modelo cargado; sin ella la captura no es comparable.");
  process.exit(1);
}
writeFileSync(
  outPath,
  `${JSON.stringify({ model: `sha256:${sha}`, prefix, engine: "node-llama-cpp", engineVersion, vectors }, null, 1)}\n`
);
console.log(`embed-probes: ${vectors.length} sondas × ${vectors[0]?.length ?? 0} dimensiones (node-llama-cpp ${engineVersion ?? "?"}) → ${outPath}`);
