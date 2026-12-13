/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * expoCrypto.ts — EL CONTRATO `expo-crypto` DEL MÓVIL QUE USAN LAS PIEZAS
 * ADOPTADAS, SOBRE node:crypto.
 *
 * Solo entra lo que consume `p2p/packSharing.ts`: `digestStringAsync` con
 * `CryptoDigestAlgorithm`. Misma salida que el móvil: el resumen en hex
 * minúsculas del texto en UTF-8 (codificación por defecto de expo-crypto).
 */

import { createHash } from "node:crypto";

export enum CryptoDigestAlgorithm {
  SHA1 = "SHA-1",
  SHA256 = "SHA-256",
  SHA384 = "SHA-384",
  SHA512 = "SHA-512",
}

const NODE_ALGORITHM: Record<CryptoDigestAlgorithm, string> = {
  [CryptoDigestAlgorithm.SHA1]: "sha1",
  [CryptoDigestAlgorithm.SHA256]: "sha256",
  [CryptoDigestAlgorithm.SHA384]: "sha384",
  [CryptoDigestAlgorithm.SHA512]: "sha512",
};

export async function digestStringAsync(
  algorithm: CryptoDigestAlgorithm,
  data: string,
): Promise<string> {
  return createHash(NODE_ALGORITHM[algorithm]).update(data, "utf8").digest("hex");
}
