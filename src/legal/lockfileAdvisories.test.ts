/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * lockfileAdvisories.test.ts — guarda de los avisos de seguridad ya
 * cerrados en los ficheros de bloqueo.
 *
 * GHSA-rfgr-cjwv-66j6: node-semver 7.0.0 a 7.8.5 tiene una expresión
 * regular que se puede colgar (ReDoS) al leer rangos. electron-updater
 * (va dentro del instalador) y app-builder-lib (construye el
 * instalador) pedían ~7.7.3 y traían su propia copia 7.7.4. Los
 * overrides de app/package.json las llevan a 7.8.6 solo donde la copia
 * es de la serie 7, sin tocar la 5.x que tiny-async-pool necesita.
 * Si una subida de dependencias vuelve a traer una 7.x anterior a
 * 7.8.6, esta prueba lo dice antes de que llegue a una alpha.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type Lock = { packages: Record<string, { version?: string }> };

const ROOT = join(__dirname, "..", "..");

function readJson<T>(rel: string): T {
  return JSON.parse(readFileSync(join(ROOT, rel), "utf8")) as T;
}

function semverCopies(lock: Lock): Array<[string, string]> {
  return Object.entries(lock.packages)
    .filter(([path]) => path === "node_modules/semver" || path.endsWith("/node_modules/semver"))
    .map(([path, entry]) => [path, entry.version ?? ""]);
}

function parse(version: string): [number, number, number] {
  const [major, minor, patch] = version.split(/[.+-]/).map((part) => Number(part));
  return [major ?? 0, minor ?? 0, patch ?? 0];
}

function atLeast(version: string, floor: string): boolean {
  const a = parse(version);
  const b = parse(floor);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return true;
}

describe("GHSA-rfgr-cjwv-66j6 (semver ReDoS)", () => {
  for (const lockPath of ["package-lock.json", "app/package-lock.json"]) {
    it(`${lockPath}: toda copia 7.x de semver es 7.8.6 o posterior`, () => {
      const copies = semverCopies(readJson<Lock>(lockPath));
      const vulnerable = copies.filter(([, version]) => parse(version)[0] === 7 && !atLeast(version, "7.8.6"));
      expect(vulnerable).toEqual([]);
    });
  }

  it("app/package.json fija semver 7.8.6 bajo electron-updater y app-builder-lib", () => {
    const pkg = readJson<{ overrides: Record<string, unknown> }>("app/package.json");
    expect(pkg.overrides["electron-updater"]).toEqual({ "semver@7": "7.8.6" });
    expect(pkg.overrides["app-builder-lib"]).toMatchObject({ "semver@7": "7.8.6" });
  });

  it("la copia 5.x de tiny-async-pool sigue siendo 5.x", () => {
    const lock = readJson<Lock>("app/package-lock.json");
    const nested = lock.packages["node_modules/tiny-async-pool/node_modules/semver"];
    if (nested) expect(parse(nested.version ?? "")[0]).toBe(5);
  });
});
