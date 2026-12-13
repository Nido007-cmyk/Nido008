import { describe, expect, it } from "vitest";
import { CryptoDigestAlgorithm, digestStringAsync } from "./expoCrypto.js";

describe("expoCrypto (contrato del móvil sobre node:crypto)", () => {
  it("SHA-256 en hex minúsculas, como expo-crypto", async () => {
    expect(await digestStringAsync(CryptoDigestAlgorithm.SHA256, "abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
  it("UTF-8 por defecto", async () => {
    expect(await digestStringAsync(CryptoDigestAlgorithm.SHA256, "ñ")).toHaveLength(64);
  });
});
