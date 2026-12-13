/**
 * F-2 (pierna de reapertura) — procedimiento de la etapa E2, paso 2.
 *
 * Se corre en un árbol reinstalado desde el lockfile (npm ci) tras
 * scripts/f2-create.ts: reabre la base con la función única de
 * apertura, verifica integrity_check y contenido, y deja el sha256 en
 * JSON por stdout para compararlo con el de la creación.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { openSecureDatabase } from "../src/security/secureDatabase.js";
import { F2_DB_NAME, F2_ROWS, F2_TEST_DEK_HEX } from "./f2-shared.js";

const dir = process.argv[2];
if (!dir) {
  console.error("uso: f2-reopen.ts <directorio>");
  process.exit(2);
}
const dbPath = path.join(dir, F2_DB_NAME);
const dek = Buffer.from(F2_TEST_DEK_HEX, "hex");
const db = openSecureDatabase(dbPath, dek);
const integrity = db.pragma("integrity_check", { simple: true });
const rows = (db.prepare("SELECT v FROM f2 ORDER BY id").all() as Array<{ v: string }>).map((r) => r.v);
db.close();
const sha256 = createHash("sha256").update(readFileSync(dbPath)).digest("hex");
const contenidoIdentico = JSON.stringify(rows) === JSON.stringify(F2_ROWS);
console.log(JSON.stringify({ paso: "reapertura", sha256, integrity, contenidoIdentico, filas: rows.length }));
if (integrity !== "ok" || !contenidoIdentico) process.exit(1);
