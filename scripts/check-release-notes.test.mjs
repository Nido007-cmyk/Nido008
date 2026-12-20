/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */
import { describe, expect, it } from "vitest";
import { checkNotes } from "./lib/release-notes-lib.mjs";

const n = (name, text) => ({ name, text });

describe("puerta de notas de release", () => {
  it("la versión en curso puede llevar PENDING en CI, pero no al publicar", () => {
    const files = [n("v0.1.10-alpha.md", "Huella PENDING.")];
    expect(checkNotes(files, "0.1.10")).toEqual([]);
    expect(checkNotes(files, "0.1.10", { publish: true })).toHaveLength(1);
  });
  it("una versión anterior con PENDING falla siempre (quedó sin cerrar)", () => {
    expect(checkNotes([n("v0.1.9-alpha.md", "PENDIENTE")], "0.1.10")).toHaveLength(1);
  });
  it("ordena por número, no por texto: 0.1.9 es anterior a 0.1.10", () => {
    expect(checkNotes([n("v0.1.10-alpha.md", "PENDING"), n("v0.1.9-alpha.md", "ok")], "0.1.10")).toEqual([]);
  });
  it("la frase prohibida falla en cualquier versión, también en la en curso", () => {
    const files = [n("v0.1.10-alpha.md", "- **0.1.10 has not been tested on a physical phone yet.**")];
    expect(checkNotes(files, "0.1.10")[0].message).toMatch(/prohibida/);
  });
  it("al publicar, también los README y que exista la nota de la versión", () => {
    expect(checkNotes([], "0.1.10", { publish: true })[0].message).toMatch(/no hay notas/);
    const out = checkNotes([n("v0.1.10-alpha.md", "ok")], "0.1.10", { publish: true, extra: [n("README.md", "SHA `PENDING: copied`")] });
    expect(out.map((p) => p.file)).toEqual(["README.md"]);
  });
});
