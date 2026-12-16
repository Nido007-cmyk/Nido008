#!/usr/bin/env node
/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * third-party-notices.mjs — regenera THIRD_PARTY_NOTICES.md desde los
 * package-lock.json de la raíz y de app (la lista de cierre de
 * CONTRIBUTING, «Releasing», lo pide en cada versión).
 *
 * Uso:
 *   npm run notices              # escribe el fichero
 *   npm run notices -- --check   # falla si no coincide con los locks
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { productionPackages, renderMarkdown } from "./lib/third-party-notices-lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), "utf8"));
const OUT = join(ROOT, "THIRD_PARTY_NOTICES.md");

const version = readJson("package.json").version;
const packages = productionPackages([readJson("package-lock.json"), readJson("app/package-lock.json")]);
const text = renderMarkdown(packages, version);

if (process.argv.includes("--check")) {
  const current = readFileSync(OUT, "utf8");
  if (current !== text) {
    console.error("THIRD_PARTY_NOTICES.md no coincide con los package-lock.json. Corre `npm run notices`.");
    process.exit(1);
  }
  console.log(`third-party notices: al día (${packages.length} paquetes).`);
} else {
  writeFileSync(OUT, text);
  console.log(`third-party notices: ${packages.length} paquetes escritos en THIRD_PARTY_NOTICES.md.`);
}
