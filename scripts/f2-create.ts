/**
 * F-2 (pierna de creación) — procedimiento de la etapa E2, paso 2.
 *
 * Crea una base cifrada con la versión fijada de la librería usando la
 * función única de apertura, con filas conocidas, y deja su sha256
 * impreso en JSON por stdout. La pierna de reapertura
 * (scripts/f2-reopen.ts) se corre DESPUÉS de reinstalar dependencias
 * desde el lockfile (npm ci) en un árbol limpio: si la base reabre
 * íntegra con el mismo sha256, F-2 pasa entero como test de la etapa.
 *
 * La DEK es material sintético de prueba, fijo a propósito: no protege
 * nada real y permite que las dos piernas hablen de la misma base.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { openSecureDatabase } from "../src/security/secureDatabase.js";
import { F2_DB_NAME, F2_ROWS, F2_TEST_DEK_HEX } from "./f2-shared.js";

const dir = process.argv[2];
if (!dir) {
  console.error("uso: f2-create.ts <directorio>");
  process.exit(2);
}
const dbPath = path.join(dir, F2_DB_NAME);
const dek = Buffer.from(F2_TEST_DEK_HEX, "hex");
const db = openSecureDatabase(dbPath, dek);
db.exec("CREATE TABLE f2 (id INTEGER PRIMARY KEY, v TEXT NOT NULL)");
const ins = db.prepare("INSERT INTO f2 (v) VALUES (?)");
for (const v of F2_ROWS) ins.run(v);
db.pragma("wal_checkpoint(TRUNCATE)");
db.close();
const sha256 = createHash("sha256").update(readFileSync(dbPath)).digest("hex");
console.log(JSON.stringify({ paso: "creacion", sha256, filas: F2_ROWS.length }));
