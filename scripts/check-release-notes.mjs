#!/usr/bin/env node
/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Puerta de las notas de release (20-dic).
 *
 * En CI (sin argumentos):
 *   - ninguna nota de .github/release-notes lleva la frase prohibida
 *     «has not been tested on a physical phone yet» (regla del dueño
 *     desde el 26-nov: las notas invitan a reportar);
 *   - las notas de las versiones ANTERIORES a la de app/package.json ya
 *     están cerradas: ni PENDING ni PENDIENTE.
 *   La de la versión en curso puede llevar PENDING mientras el
 *   instalador no está construido.
 *
 * Antes de publicar (--publish): la nota de la versión en curso y los
 * README tampoco pueden llevar PENDING ni PENDIENTE. Es el orden de la
 * 0.1.10: primero el PR de cierre (rellena los PENDING), después la
 * release con ese cuerpo.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { checkNotes } from "./lib/release-notes-lib.mjs";

const publish = process.argv.includes("--publish");
const ver = JSON.parse(readFileSync("app/package.json", "utf8")).version;
const dir = ".github/release-notes";
const files = readdirSync(dir)
  .filter((f) => /^v\d+\.\d+\.\d+-alpha\.md$/.test(f))
  .map((f) => ({ name: f, text: readFileSync(path.join(dir, f), "utf8") }));
const extra = publish
  ? ["README.md", "README.es.md"].filter(existsSync).map((f) => ({ name: f, text: readFileSync(f, "utf8") }))
  : [];
const problems = checkNotes(files, ver, { publish, extra });
for (const p of problems) console.log(`::error file=${p.file},line=${p.line},title=Release notes::${p.message}`);
if (problems.length > 0) process.exit(1);
console.log(`PASS: notas de release en orden (versión en curso ${ver}${publish ? ", lista para publicar" : ""})`);
