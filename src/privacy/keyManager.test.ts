/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Batería de keyManager (CPC-1, sitio 1): la clave de la base de la app
 * viaja como Buffer de punta a punta, nunca como cadena hex. El
 * proveedor (`appStoreDek`) ya entrega un Buffer y el motor ya lo
 * acepta (cierre B-5): la forma hex era un rodeo sin comprador, y la
 * cadena que producía es inmutable y no se puede poner a ceros.
 *
 * La importación es por espacio de nombres a propósito: si
 * `getDatabaseKey` no existe, la batería falla en la aserción de
 * existencia en vez de no compilar, y el rojo dice qué falta.
 */

import { afterEach, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { AppStoreLockedError, setAppStoreDekProvider } from "../security/appStore.js";
import * as keyManager from "./keyManager.js";

const getDatabaseKey = (
  keyManager as unknown as Record<string, unknown>
)["getDatabaseKey"] as (() => Promise<Buffer>) | undefined;

afterEach(() => {
  setAppStoreDekProvider(null);
});

describe("CPC-1 · getDatabaseKey entrega la DEK como Buffer", () => {
  it("existe la entrega en Buffer de la clave de la base", () => {
    expect(typeof getDatabaseKey).toBe("function");
  });

  it("devuelve un Buffer de 32 bytes igual a la DEK del proveedor", async () => {
    const session = randomBytes(32);
    setAppStoreDekProvider(() => session);
    const dek = await getDatabaseKey!();
    expect(Buffer.isBuffer(dek)).toBe(true);
    expect(dek.length).toBe(32);
    expect(dek.equals(session)).toBe(true);
  });

  it("devuelve una copia: ponerla a ceros no toca la DEK de la sesión", async () => {
    const session = randomBytes(32);
    const expected = Buffer.from(session);
    setAppStoreDekProvider(() => session);
    const dek = await getDatabaseKey!();
    expect(dek).not.toBe(session);
    dek.fill(0);
    expect(session.equals(expected)).toBe(true);
    const again = await getDatabaseKey!();
    expect(again.equals(expected)).toBe(true);
  });

  it("sin proveedor de DEK falla cerrada con AppStoreLockedError", async () => {
    setAppStoreDekProvider(null);
    await expect(getDatabaseKey!()).rejects.toBeInstanceOf(AppStoreLockedError);
  });
});
