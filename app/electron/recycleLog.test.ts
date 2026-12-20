/**
 * P-07 · El registro de reciclados (`m02-registro.jsonl`)
 * con tope y poda. La función pura cobra la cuenta (1.001
 * dentro → las 500 últimas fuera; 1.000 exactas → sin poda;
 * idempotente) y el caso de superficie cobra el escritor
 * entero: un fichero sembrado por encima del tope queda en
 * la poda tras un reciclado, con la línea nueva como última.
 * Mordida: quitar la llamada a la poda de `appendAndPrune`
 * deja el caso de superficie en rojo (el fichero sembrado
 * queda por encima del tope con la línea nueva al final).
 */
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  RECYCLE_LOG_KEEP_LINES,
  RECYCLE_LOG_MAX_LINES,
  appendRecycleLogLine,
  pruneRecycleLogContent,
  pruneRecycleLogLines,
} from "./recycleLog.ts";

function lines(n: number, prefix = "L"): string[] {
  return Array.from({ length: n }, (_, i) => `${prefix}${i}`);
}

describe("pruneRecycleLogLines (la cuenta de P-07)", () => {
  it("1.001 líneas dentro → las 500 más recientes fuera, en orden", () => {
    const input = lines(RECYCLE_LOG_MAX_LINES + 1);
    const out = pruneRecycleLogLines(input);
    expect(out).not.toBeNull();
    expect(out).toHaveLength(RECYCLE_LOG_KEEP_LINES);
    expect(out![0]).toBe(`L${RECYCLE_LOG_MAX_LINES + 1 - RECYCLE_LOG_KEEP_LINES}`);
    expect(out![out!.length - 1]).toBe(`L${RECYCLE_LOG_MAX_LINES}`);
  });

  it("el tope exacto no poda", () => {
    expect(pruneRecycleLogLines(lines(RECYCLE_LOG_MAX_LINES))).toBeNull();
    expect(pruneRecycleLogLines(lines(3))).toBeNull();
  });

  it("la poda es idempotente: podar lo podado no cambia nada", () => {
    const once = pruneRecycleLogLines(lines(RECYCLE_LOG_MAX_LINES + 1));
    expect(once).not.toBeNull();
    expect(pruneRecycleLogLines(once!)).toBeNull();
  });

  it("el contenido conserva el terminador y las últimas líneas", () => {
    const content = lines(RECYCLE_LOG_MAX_LINES + 1).join("\n") + "\n";
    const out = pruneRecycleLogContent(content);
    expect(out).not.toBeNull();
    const outLines = out!.split("\n");
    expect(outLines[outLines.length - 1]).toBe("");
    expect(outLines).toHaveLength(RECYCLE_LOG_KEEP_LINES + 1);
    expect(outLines[RECYCLE_LOG_KEEP_LINES - 1]).toBe(`L${RECYCLE_LOG_MAX_LINES}`);
  });
});

describe("appendRecycleLogLine (la superficie de P-07)", () => {
  it("un fichero sembrado por encima del tope queda podado tras un reciclado, con la línea nueva como última", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "nido-recycle-log-"));
    const file = path.join(dir, "m02-registro.jsonl");
    await writeFile(file, lines(RECYCLE_LOG_MAX_LINES + 5, "S").join("\n") + "\n", "utf8");
    await appendRecycleLogLine(file, "NUEVA\n");
    const content = await readFile(file, "utf8");
    const out = content.split("\n").filter((l) => l.length > 0);
    expect(out.length).toBeLessThanOrEqual(RECYCLE_LOG_MAX_LINES);
    expect(out[out.length - 1]).toBe("NUEVA");
  });

  it("por debajo del tope solo añade, sin reescribir", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "nido-recycle-log-"));
    const file = path.join(dir, "m02-registro.jsonl");
    await writeFile(file, "A\nB\n", "utf8");
    await appendRecycleLogLine(file, "C\n");
    expect(await readFile(file, "utf8")).toBe("A\nB\nC\n");
  });

  it("un camino imposible no rechaza: el fallo queda dentro", async () => {
    const file = path.join(tmpdir(), "nido-no-existe-esta-carpeta", "m02-registro.jsonl");
    await expect(appendRecycleLogLine(file, "X\n")).resolves.toBeUndefined();
  });
});
