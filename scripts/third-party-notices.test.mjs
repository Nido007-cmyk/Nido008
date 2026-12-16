/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */
import { describe, expect, it } from "vitest";
import { groupByLicense, packageName, productionPackages, renderMarkdown } from "./lib/third-party-notices-lib.mjs";

const lock = (packages) => ({ packages });

describe("third-party notices", () => {
  it("deja fuera la raíz, lo de desarrollo y los enlaces locales", () => {
    const pkgs = productionPackages([
      lock({
        "": { name: "nido-desktop", version: "0.1.7" },
        "node_modules/a": { version: "1.0.0", license: "MIT" },
        "node_modules/b": { version: "2.0.0", license: "MIT", dev: true },
        "node_modules/c": { version: "3.0.0", license: "MIT", devOptional: true },
        "node_modules/d": { resolved: "../d", link: true },
        "node_modules/e": { version: "1.0.0", license: "Apache-2.0", optional: true },
      }),
    ]);
    expect(pkgs.map((p) => p.name).sort()).toEqual(["a", "e"]);
  });

  it("une los dos locks sin repetir nombre y versión, y conserva dos versiones distintas", () => {
    const pkgs = productionPackages([
      lock({ "node_modules/x": { version: "1.0.0", license: "MIT" } }),
      lock({
        "node_modules/x": { version: "1.0.0", license: "MIT" },
        "node_modules/y/node_modules/x": { version: "2.0.0", license: "MIT" },
      }),
    ]);
    expect(pkgs.map((p) => `${p.name}@${p.version}`).sort()).toEqual(["x@1.0.0", "x@2.0.0"]);
  });

  it("lee el nombre con ámbito y con alias", () => {
    expect(packageName("node_modules/a/node_modules/@scope/pkg", {})).toBe("@scope/pkg");
    expect(packageName("node_modules/typescript-5", { name: "typescript" })).toBe("typescript");
  });

  it("agrupa por licencia en orden ASCII y marca la que falta", () => {
    const groups = groupByLicense([
      { name: "z", version: "1.0.0", license: "MIT" },
      { name: "a", version: "1.0.0", license: "MIT" },
      { name: "b", version: "1.0.0", license: "BlueOak-1.0.0" },
      { name: "c", version: "1.0.0", license: "BSD-3-Clause" },
      ...productionPackages([lock({ "node_modules/n": { version: "1.0.0" } })]),
    ]);
    expect(groups.map(([license]) => license)).toEqual(["BSD-3-Clause", "BlueOak-1.0.0", "MIT", "UNKNOWN"]);
    expect(groups[2][1].map((p) => p.name)).toEqual(["a", "z"]);
  });

  it("escribe la versión de la candidata y una línea por paquete", () => {
    const md = renderMarkdown([{ name: "a", version: "1.2.3", license: "MIT" }], "0.1.7");
    expect(md).toContain("files of the 0.1.7 candidate");
    expect(md).toContain("## MIT\n\n- `a` 1.2.3\n");
    expect(md.endsWith("\n")).toBe(true);
  });
});
