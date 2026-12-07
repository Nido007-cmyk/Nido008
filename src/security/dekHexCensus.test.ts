/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Censo cerrado de CPC-1: los sitios donde la DEK aparece como texto
 * en la producción de `src/security` + `src/privacy`. La lista blanca
 * es explícita y cada entrada lleva su causa; todo lo demás falla, y
 * un sitio nuevo no puede nacer en silencio: o entra en la lista con
 * su asiento, o esta batería lo caza.
 *
 * Lista blanca (las únicas formas de DEK como texto que quedan):
 * 1. `backup.ts` · el campo `databaseKeyHex` del manifiesto v1 y su
 *    consumo vía `normalizeBackupKey` — lectura del formato legado 1:
 *    la cadena viene escrita en el propio fichero de respaldo que se
 *    trae a restaurar (en ese formato la clave ya viaja en claro por
 *    diseño), se convierte a Buffer en el punto de uso y no se retiene
 *    (sitio 3b de CPC-1: no-defecto con causa de formato).
 * 2. `stagingSeal.ts` · la región lectora v1 delimitada por las marcas
 *    «CPC-1 · COMPATIBILIDAD v1» — compatibilidad con un staging
 *    sellado por la versión anterior, para que una rotación cortada
 *    al actualizar siga siendo rescatable (sitio 2 de CPC-1). Fuera
 *    de esa región, ni ese fichero nombra la forma hex.
 * 3. `secureDatabase.ts` · el comentario del cierre B-5 cita la forma
 *    vieja a título histórico (texto en comentario, no código): no es
 *    una aparición de los nombres censados y por eso no necesita
 *    excepción mecánica; queda nombrado aquí por completitud.
 *
 * Retiradas por CPC-1 y prohibidas en todo el censo:
 * `getDatabaseKeyHex` (sitio 1), `exportDatabaseKey` (sitio 3a) y los
 * campos vivos `oldDekHex`/`newDekHex` fuera de la región 2.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const SCAN_DIRS = [join(ROOT, "src", "security"), join(ROOT, "src", "privacy")];
const SELF = join(HERE, "dekHexCensus.test.ts");

function productionFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      out.push(...productionFiles(p));
    } else if (name.endsWith(".ts") && !name.endsWith(".test.ts") && p !== SELF) {
      out.push(p);
    }
  }
  return out;
}

/** Quita de un fuente la región de compatibilidad v1 delimitada por sus marcas CPC-1. */
function sinRegionV1(src: string): string {
  const out: string[] = [];
  let inside = false;
  for (const line of src.split("\n")) {
    if (line.includes("CPC-1 · COMPATIBILIDAD v1")) inside = true;
    if (!inside) out.push(line);
    if (line.includes("FIN CPC-1 · COMPATIBILIDAD v1")) inside = false;
  }
  return out.join("\n");
}

describe("CPC-1 · censo cerrado de la DEK como texto en producción", () => {
  it("las formas retiradas no existen y las vivas quedan solo en su sitio de la lista blanca", () => {
    const violations: string[] = [];
    const files = SCAN_DIRS.flatMap(productionFiles);
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const rel = relative(ROOT, file).split(sep).join("/");
      const src = readFileSync(file, "utf8");
      if (src.includes("getDatabaseKeyHex")) violations.push(`${rel}: getDatabaseKeyHex`);
      if (src.includes("exportDatabaseKey")) violations.push(`${rel}: exportDatabaseKey`);
      const body = rel === "src/security/stagingSeal.ts" ? sinRegionV1(src) : src;
      if (body.includes("oldDekHex")) violations.push(`${rel}: oldDekHex fuera de la región v1`);
      if (body.includes("newDekHex")) violations.push(`${rel}: newDekHex fuera de la región v1`);
      if (rel !== "src/security/backup.ts" && src.includes("databaseKeyHex")) {
        violations.push(`${rel}: databaseKeyHex fuera de backup.ts`);
      }
    }
    expect(violations).toEqual([]);
  });
});
