/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Auditoría final de PC · contraste H-6 + L-30 contra la
 * forma final del móvil (0.1.131): la negación con
 * intensificador desnudo y sobrante de «nada», y la
 * énclise «chama-se». Medido por saveFact de punta a
 * punta, como la sonda del móvil: un par dirimido deja
 * UNA fila (gana la última); las guardas de
 * cuantificador dejan DOS. Nace en rojo contra la
 * punta 5a19e18 en los pares que el gemelo ya cura.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { setAppStoreDekProvider, setAppStoreDir } from "../../security/appStore.js";
import { closeDatabase } from "../../security/databaseManager.js";
import { extractImplicitFact, extractRememberFact } from "../loop/rememberRouter.js";
import { getFacts, saveFact as saveFactRaw } from "./memoryStore.js";

const saveFact = (content: string) => saveFactRaw({ content });

let dir: string;
const KEY = randomBytes(32);

beforeEach(async () => {
  await closeDatabase();
  dir = mkdtempSync(join(tmpdir(), "nido-h6-contraste-"));
  setAppStoreDir(dir);
  setAppStoreDekProvider(() => Buffer.from(KEY));
});

afterEach(async () => {
  await closeDatabase();
  setAppStoreDekProvider(null);
  setAppStoreDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

async function contents(): Promise<string[]> {
  return (await getFacts()).map((f) => f.content);
}

describe("auditoría final · H-6: los pares que el móvil 0.1.131 ya dirime", () => {
  it("«no me gusta nada el té» dirime «me gusta el té» (sobrante de «nada»)", async () => {
    await saveFact("me gusta el té");
    await saveFact("no me gusta nada el té");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("no me gusta");
  });

  it("«I don't like coffee at all» dirime «I like coffee» (pareja pegada)", async () => {
    await saveFact("I like coffee");
    await saveFact("I don't like coffee at all");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("don't like");
  });

  it("«I really don't like coffee» dirime «I like coffee» (relleno «really»)", async () => {
    await saveFact("I like coffee");
    await saveFact("I really don't like coffee");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("don't like");
  });

  it("«realmente no me gusta el café» dirime «me gusta el café» (relleno «realmente»)", async () => {
    await saveFact("me gusta el café");
    await saveFact("realmente no me gusta el café");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("no me gusta");
  });
});

describe("auditoría final · H-6: las guardas de cuantificador siguen conviviendo", () => {
  it("«I don't like all the coffee» NO dirime «I like coffee»", async () => {
    await saveFact("I like coffee");
    await saveFact("I don't like all the coffee");
    expect(await contents()).toHaveLength(2);
  });

  it("«no me gusta todo el café» NO dirime «me gusta el café»", async () => {
    await saveFact("me gusta el café");
    await saveFact("no me gusta todo el café");
    expect(await contents()).toHaveLength(2);
  });

  it("«at all in the morning» NO es la pareja pegada: convive", async () => {
    await saveFact("I like coffee");
    await saveFact("I don't like coffee at all in the morning");
    expect(await contents()).toHaveLength(2);
  });
});

describe("auditoría final · L-30: la énclise «chama-se» colapsa antes de comparar", () => {
  it("«o meu cão não se chama Toby» dirime «o meu cão chama-se Toby»", async () => {
    await saveFact("o meu cão chama-se Toby");
    await saveFact("o meu cão não se chama Toby");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("não");
  });
});

// ---------------------------------------------------------------------------
// Segunda auditoría · unidad H-6 (la junta de entrada): la frase entera de
// corrección con reemplazo que repite el marco. En el móvil la recepción se
// gobierna en dos capas (la cláusula (B) con matchFrameLeftover en la vía
// medial y las reescrituras A-3 en factAttribute); PC recibió las dos a
// medias y los pares de abajo convivían con guardado perfecto (medición 2.4,
// §B-346). La batería nace en rojo en las filas 1 a 3 y en la cadena; la fila
// 4 ya dirime por la vía de prefijo y queda como guarda de la tanda. Un par
// dirimido deja UNA fila (gana la última que se guarda), en los dos órdenes.

describe("segunda auditoría · H-6: la corrección con reemplazo dirime en los dos órdenes", () => {
  it("fila 1 · «mi perro se llama Toby» → «ya no se llama Toby, se llama Max»", async () => {
    await saveFact("mi perro se llama Toby");
    await saveFact("mi perro ya no se llama Toby, se llama Max");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("Max");
  });

  it("fila 1 · orden contrario: la corrección primero y el afirmado después", async () => {
    await saveFact("mi perro ya no se llama Toby, se llama Max");
    await saveFact("mi perro se llama Toby");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("Toby");
    expect(all[0]).not.toContain("Max");
  });

  it("fila 2 · «mi perro se llama Toby» → «no se llama Toby, se llama Max»", async () => {
    await saveFact("mi perro se llama Toby");
    await saveFact("mi perro no se llama Toby, se llama Max");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("Max");
  });

  it("fila 2 · orden contrario: la corrección primero y el afirmado después", async () => {
    await saveFact("mi perro no se llama Toby, se llama Max");
    await saveFact("mi perro se llama Toby");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("Toby");
    expect(all[0]).not.toContain("Max");
  });

  it("fila 3 · «my cat is called Luna» → «isn't called Luna, she's called Nala» (cláusula (B), no corrEn)", async () => {
    await saveFact("my cat is called Luna");
    await saveFact("my cat isn't called Luna, she's called Nala");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("Nala");
  });

  it("fila 3 · orden contrario: la corrección primero y el afirmado después", async () => {
    await saveFact("my cat isn't called Luna, she's called Nala");
    await saveFact("my cat is called Luna");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("Luna");
    expect(all[0]).not.toContain("Nala");
  });

  it("fila 4 · «trabajo en un banco» → «ya no trabajo en un banco, ahora trabajo en una escuela» (guarda: ya dirime)", async () => {
    await saveFact("trabajo en un banco");
    await saveFact("ya no trabajo en un banco, ahora trabajo en una escuela");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("escuela");
  });

  it("fila 4 · orden contrario: la corrección primero y el afirmado después", async () => {
    await saveFact("ya no trabajo en un banco, ahora trabajo en una escuela");
    await saveFact("trabajo en un banco");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("banco");
    expect(all[0]).not.toContain("escuela");
  });

  it("la cadena A-3 · Toby → negado a Max → Rocky: una fila, Rocky", async () => {
    await saveFact("mi perro se llama Toby");
    await saveFact("mi perro ya no se llama Toby, se llama Max");
    await saveFact("mi perro se llama Rocky");
    const all = await contents();
    expect(all).toHaveLength(1);
    expect(all[0]).toContain("Rocky");
  });
});

describe("segunda auditoría · H-6: las guardas de la cláusula siguen conviviendo", () => {
  it("«no me gusta nada el té verde» NO dirime «me gusta el té» (contenido nuevo que no repite el marco)", async () => {
    await saveFact("me gusta el té");
    await saveFact("no me gusta nada el té verde");
    expect(await contents()).toHaveLength(2);
  });

  it("«mi perro no se llama Toby ni Rex» NO dirime «mi perro se llama Toby» (el sobrante no repite el marco)", async () => {
    await saveFact("mi perro se llama Toby");
    await saveFact("mi perro no se llama Toby ni Rex");
    expect(await contents()).toHaveLength(2);
  });
});

describe("segunda auditoría · H-6: la entrada compartida queda fijada (documento)", () => {
  it("las seis frases de H-6 dan null en los dos extractores de PC, como en el móvil (§B-344)", () => {
    const frases = [
      "Mi perro ya no se llama Toby, se llama Max",
      "My cat isn't called Luna, she's called Nala",
      "Ya no trabajo en un banco, ahora trabajo en una escuela",
      "No me gusta nada el té",
      "I don't like coffee at all",
      "I really don't like coffee",
    ];
    for (const frase of frases) {
      expect(extractRememberFact(frase)).toBeNull();
      expect(extractImplicitFact(frase)).toBeNull();
    }
  });
});
