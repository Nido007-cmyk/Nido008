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
 * suelo declarado y el binario servido no eran el mismo.
 *
 * Ampliación de la segunda pasada (SP-DEP-PC, 19-dic): la puerta
 * nació mirando solo producción, y en PC la cadena que CONSTRUYE
 * el binario vive en los devDependencies de app/ con rangos
 * abiertos, empezando por `electron ^45.7.0`, el runtime que se
 * empaqueta y se entrega (el lock lo resolvía a 45.7.0, pero una
 * regeneración dentro del rango lo movía sin que la puerta lo
 * viera; y @types/react-dom, @vitejs/plugin-react, vite y
 * vite-plugin-electron ya resolvían por encima del suelo de su
 * rango). La puerta cubre ahora también los dev de app/, fijados
 * a la versión que el lock ya resolvía, y las hojas de los
 * `overrides` de los dos manifiestos (hoy exactas; un override
 * con rango reescribiría el árbol resuelto en silencio).
 *
 * Fronteras declaradas, para que el hueco no sea silencioso:
 * - Los dev de la RAÍZ quedan fuera a propósito: son tooling de
 *   pruebas y tipos (vitest, tsx, typescript) sin superficie de
 *   binario entregado; la puerta del móvil (F-8) sí los cubre
 *   allí porque su manifiesto es otro.
 * - `optionalDependencies`, `peerDependencies` y
 *   `bundleDependencies` no se leen: hoy ningún manifiesto de
 *   los dos declara esas secciones.
 * - Las transitivas no se miran: la puerta fija la directa y su
 *   versión resuelta; mover una transitiva en el lock lo sigue
 *   viendo solo la revisión de la PR.
 * - La expresión caza rangos, no estabilidad: un prerelease
 *   EXACTO (7.0.0-alpha.16) pasa la puerta. Que una serie sea
 *   estable lo guarda la revisión, no esta prueba (la lección
 *   de DEP-01).
 * - La rama de alias exacto no cruza el ámbito (`npm:@scope/pkg@…`
 *   se rechaza) ni admite metadatos de build en el alias: dos
 *   falsos positivos latentes que hoy no muerden (el único alias
 *   del repo, typescript-5, vive en dev de la raíz, fuera de la
 *   puerta); el día que producción necesite uno, la puerta se
 *   toca antes de fijarlo.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");

type Manifest = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  overrides?: Record<string, unknown>;
};
type Lock = {
  packages?: Record<
    string,
    { version?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
  >;
};

function readJson<T>(rel: string): T {
  return JSON.parse(readFileSync(join(ROOT, rel), "utf8")) as T;
}

// Pin exacto: versión pelada (con prerelease si lo trae) o el alias
// exacto «npm:paquete@versión». Nada de ^, ~, comparadores, «*»,
// «latest» ni rangos con espacios o barras.
const EXACT_PIN = /^(?:\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?|npm:[^@]+@\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/;

const SURFACES: Array<{ manifest: string; lock: string; dev: boolean }> = [
  { manifest: "package.json", lock: "package-lock.json", dev: false },
  { manifest: "app/package.json", lock: "app/package-lock.json", dev: true },
];

/** Las hojas de un árbol de overrides: cada valor final debe ser un pin exacto. */
function overrideLeaves(node: unknown, path: string, out: Array<[string, unknown]>): void {
  if (typeof node === "string") {
    out.push([path, node]);
    return;
  }
  if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      overrideLeaves(v, path ? `${path}>${k}` : k, out);
    }
    return;
  }
  out.push([path, node]);
}

describe("puerta de pines (DEP-02): pin exacto y casado con el lock", () => {
  for (const { manifest, lock, dev } of SURFACES) {
    const secciones: Array<{ nombre: string; deps: Record<string, string> }> = [
      { nombre: "producción", deps: readJson<Manifest>(manifest).dependencies ?? {} },
      ...(dev
        ? [{ nombre: "dev", deps: readJson<Manifest>(manifest).devDependencies ?? {} }]
        : []),
    ];

    for (const { nombre, deps } of secciones) {
      it(`${manifest} (${nombre}): cada dependencia es un pin exacto`, () => {
        const abiertos = Object.entries(deps)
          .filter(([, v]) => !EXACT_PIN.test(v))
          .map(([k, v]) => `${k}: ${v}`);
        expect(abiertos).toEqual([]);
      });

      it(`${manifest} (${nombre}): el pin declarado es la versión que el lock resuelve`, () => {
        const lockData = readJson<Lock>(lock);
        const rootEntry =
          (nombre === "dev"
            ? lockData.packages?.[""]?.devDependencies
            : lockData.packages?.[""]?.dependencies) ?? {};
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

    it(`${manifest}: cada hoja de overrides es un pin exacto`, () => {
      const leaves: Array<[string, unknown]> = [];
      overrideLeaves(readJson<Manifest>(manifest).overrides ?? {}, "", leaves);
      const abiertos = leaves
        .filter(([, v]) => typeof v !== "string" || !EXACT_PIN.test(v))
        .map(([k, v]) => `${k}: ${String(v)}`);
      expect(abiertos).toEqual([]);
    });
  }
});
