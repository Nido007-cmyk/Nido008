/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Auditoría del PC (2026-12-09): el motor (node-llama-cpp) iba con «^»
// y Dependabot podía proponer su subida en el grupo de menores, sin
// ninguna puerta. Esta guarda fija las tres piezas del blindaje.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p: string) => readFileSync(path.join(root, p), "utf8");

describe("el motor fijado y fuera de Dependabot", () => {
  it("node-llama-cpp va exacto y el mismo en el núcleo y en la carcasa", () => {
    const core = JSON.parse(read("package.json")).dependencies["node-llama-cpp"];
    const app = JSON.parse(read("app/package.json")).dependencies["node-llama-cpp"];
    expect(core).toMatch(/^\d+\.\d+\.\d+$/);
    expect(app).toBe(core);
    for (const lock of ["package-lock.json", "app/package-lock.json"]) {
      const l = JSON.parse(read(lock));
      expect(l.packages[""].dependencies["node-llama-cpp"], lock).toBe(core);
      expect(l.packages["node_modules/node-llama-cpp"].version, lock).toBe(core);
    }
  });

  it("Dependabot no propone el motor en ninguno de los dos directorios npm", () => {
    const yml = read(".github/dependabot.yml");
    const blocks = yml.split(/\n  - package-ecosystem: /).filter((b) => b.startsWith('"npm"'));
    expect(blocks).toHaveLength(2);
    for (const b of blocks) expect(b).toMatch(/- dependency-name: "node-llama-cpp"/);
  });

  it("la puerta tiene sus dos órdenes y su sitio en la lista de publicación", () => {
    const scripts = JSON.parse(read("package.json")).scripts;
    expect(scripts["embed:probes"]).toBe("tsx scripts/embed-probes.ts");
    expect(scripts["verify:embedding-compat"]).toBe("tsx scripts/check-embedding-compat.ts");
    // La lista de publicación vive en el repo público (Nido008); el de
    // desarrollo (nido-pc-dev) es espejo del código y no la lleva. Donde
    // está, tiene que nombrar la puerta.
    if (existsSync(path.join(root, "CONTRIBUTING.md"))) {
      expect(read("CONTRIBUTING.md")).toMatch(/Embedding-compatibility gate/);
      expect(read("CONTRIBUTING.es.md")).toMatch(/Puerta de compatibilidad de embeddings/);
    }
  });
});
