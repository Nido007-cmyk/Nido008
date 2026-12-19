/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Puerta de pines de PC (DEP-02, auditoría de dependencias del
 * 19-dic): el equivalente de la puerta F-8 del móvil. Una
 * regeneración del lockfile no puede cambiar el binario sin
 * revisión: toda dependencia de PRODUCCIÓN de los dos manifiestos
 * (raíz y app/) se declara con pin exacto, y el pin es la versión
 * que el lockfile resuelve.
 *
 * La deriva que la puerta cierra, medida al nacer: app/package.json
 * declaraba `react ^19.2.4` y el lockfile ya resolvía 19.3.1: el
 * suelo declarado y el binario servido no eran el mismo. Los
 * devDependencies quedan fuera a propósito (misma frontera que la
 * medición: la raíz ya iba 13/13 exacta en producción y sus rangos
 * viven solo en dev).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");

type Manifest = { dependencies?: Record<string, string> };
type Lock = {
  packages?: Record<string, { version?: string; dependencies?: Record<string, string> }>;
};

function readJson<T>(rel: string): T {
  return JSON.parse(readFileSync(join(ROOT, rel), "utf8")) as T;
}

// Pin exacto: versión pelada (con prerelease si lo trae) o el alias
// exacto «npm:paquete@versión». Nada de ^, ~, comparadores, «*»,
// «latest» ni rangos con espacios o barras.
const EXACT_PIN = /^(?:\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?|npm:[^@]+@\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

const SURFACES: Array<{ manifest: string; lock: string }> = [
  { manifest: "package.json", lock: "package-lock.json" },
  { manifest: "app/package.json", lock: "app/package-lock.json" },
];

describe("puerta de pines (DEP-02): producción con pin exacto y casado con el lock", () => {
  for (const { manifest, lock } of SURFACES) {
    it(`${manifest}: cada dependencia de producción es un pin exacto`, () => {
      const deps = readJson<Manifest>(manifest).dependencies ?? {};
      const abiertos = Object.entries(deps)
        .filter(([, v]) => !EXACT_PIN.test(v))
        .map(([k, v]) => `${k}: ${v}`);
      expect(abiertos).toEqual([]);
    });

    it(`${manifest}: el pin declarado es la versión que el lock resuelve`, () => {
      const deps = readJson<Manifest>(manifest).dependencies ?? {};
      const lockData = readJson<Lock>(lock);
      const rootEntry = lockData.packages?.[""]?.dependencies ?? {};
      const desajustes: string[] = [];
      for (const [name, pin] of Object.entries(deps)) {
        if (rootEntry[name] !== pin) {
          desajustes.push(`${name}: manifiesto «${pin}» ≠ lock «${rootEntry[name]}»`);
          continue;
        }
        const resolved = lockData.packages?.[`node_modules/${name}`]?.version;
        const pinVersion = pin.startsWith("npm:") ? pin.slice(pin.lastIndexOf("@") + 1) : pin;
        if (resolved !== pinVersion) {
          desajustes.push(`${name}: pin «${pinVersion}» ≠ resuelto «${resolved}»`);
        }
      }
      expect(desajustes).toEqual([]);
    });
  }
});
