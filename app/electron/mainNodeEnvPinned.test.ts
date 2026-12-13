/**
 * Las puertas de solo-pruebas del núcleo P2P (termsGate, nodeLanManager,
 * nativeTransport) se abren con process.env.NODE_ENV === "test". El
 * principal empaquetado fija ese valor a "production" en su configuración
 * de vite, para que ninguna variable del sistema las abra en la app.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const viteSrc = readFileSync(fileURLToPath(new URL("../vite.config.ts", import.meta.url)), "utf8");

describe("el principal empaquetado nunca corre como «test»", () => {
  it("la entrada main fija process.env.NODE_ENV a production", () => {
    const main = viteSrc.indexOf("main: {");
    const preload = viteSrc.indexOf("preload: {", main);
    expect(main).toBeGreaterThanOrEqual(0);
    const block = viteSrc.slice(main, preload);
    expect(block).toContain('"process.env.NODE_ENV": JSON.stringify("production")');
  });
});
