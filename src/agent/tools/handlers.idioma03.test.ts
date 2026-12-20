/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * IDIOMA-03 (tanda de idioma de PC, 2026-12-19): la pregunta de
 * desambiguación del emparejamiento se contesta en el chat con
 * las palabras de la persona, y la letra servida en español y
 * portugués enseñaba a teclear los tokens en inglés («replace»,
 * «different person», «cancel»), que eran los únicos que la
 * validación aceptaba: quien contestaba en su idioma recibía
 * el aviso de respuesta no válida, y el descriptor de
 * confirmación, que leía el mismo argumento sin normalizar,
 * ni siquiera componía el texto de confirmación de
 * «reemplazar». La cura trae texto y parser en la misma PR:
 * la letra enseña «reemplazar» / «otra persona» / «cancelar»
 * (y «substituir» / «outra pessoa» / «cancelar») y una
 * normalización única en handlers.ts lleva cada forma
 * aceptada, en los tres idiomas, a su token canónico, que es
 * el único que pairWith sigue recibiendo. Los tokens en
 * inglés siguen aceptados, la cadena vacía sigue siendo «sin
 * elección» y una palabra fuera del mapa sigue devolviendo el
 * aviso de respuesta no válida, ya con la letra nueva.
 *
 * La mordida: quitar «otra persona» del mapa deja su caso en
 * rojo; quitar la normalización del descriptor deja en rojo
 * el caso que exige el texto de confirmación de «reemplazar»
 * en el diálogo, aunque el handler siguiera aceptándola.
 */
import { afterEach, describe, expect, it } from "vitest";
import { buildToolHandlers, setHandlerLangForTest } from "./handlers.js";
import { withTempNidoDb } from "../../test/tempNidoDb.js";
import i18n from "../../i18n/index.js";

type Handlers = ReturnType<typeof buildToolHandlers>;
type ConfirmReq = { title: string; message: string };

afterEach(() => {
  setHandlerLangForTest(null);
});

async function setLang(lang: "es" | "en" | "pt"): Promise<void> {
  setHandlerLangForTest(lang);
  await i18n.changeLanguage(lang);
}

async function codeFor(h: Handlers, name: string): Promise<string> {
  const { generateIdentity } = await import("../../p2p/crypto.js");
  const { encodePairingPayload } = await import("../../p2p/pairing.js");
  const id = generateIdentity();
  const sign = generateIdentity();
  return encodePairingPayload(name, id.publicKey, sign.publicKey);
}

/** Empareja a «Beto» y devuelve el código de un segundo «Beto» con otra identidad: la colisión viva. */
async function collisionCode(h: Handlers): Promise<string> {
  await h["nido_pair"]({ code: await codeFor(h, "Beto") });
  return codeFor(h, "Beto");
}

const approving = () => buildToolHandlers({ requestConfirm: async () => true });

function recording(seen: ConfirmReq[]) {
  return buildToolHandlers({
    requestConfirm: async (req) => {
      seen.push(req as ConfirmReq);
      return false;
    },
  });
}

describe("IDIOMA-03 · la respuesta del emparejamiento ambiguo en el idioma de la persona", () => {
  it("«reemplazar» compone el texto de reemplazar en el diálogo y reemplaza de verdad (es)", async () => {
    await setLang("es");
    await withTempNidoDb(async () => {
      const code = await collisionCode(approving());
      const seen: ConfirmReq[] = [];
      await recording(seen)["nido_pair"]({ code, disambiguation: "reemplazar" });
      expect(seen).toHaveLength(1);
      expect(seen[0].message).toContain("¿REEMPLAZAR la identidad de «Beto»?");
      const out = await approving()["nido_pair"]({ code, disambiguation: "reemplazar" });
      expect(out).not.toContain("no aclara el emparejamiento");
      expect(out).toContain("La identidad anterior quedó retirada en todas partes");
      expect(out).toContain("haz clic en «Verificar»");
    });
  });

  it("«otra persona» compone su texto y empareja como persona distinta con su nombre (es)", async () => {
    await setLang("es");
    await withTempNidoDb(async () => {
      const code = await collisionCode(approving());
      const seen: ConfirmReq[] = [];
      await recording(seen)["nido_pair"]({ code, disambiguation: "otra persona", new_name: "Beto2" });
      expect(seen).toHaveLength(1);
      expect(seen[0].message).toContain("PERSONA DISTINTA llamada «Beto2»");
      const out = await approving()["nido_pair"]({ code, disambiguation: "otra persona", new_name: "Beto2" });
      expect(out).toContain("«Beto2» emparejado");
      expect(out).not.toContain("identidad anterior quedó retirada");
    });
  });

  it("«cancelar» no escribe nada y la colisión sigue viva (es)", async () => {
    await setLang("es");
    await withTempNidoDb(async () => {
      const code = await collisionCode(approving());
      const out = await approving()["nido_pair"]({ code, disambiguation: "cancelar" });
      expect(out).toBe("Emparejamiento cancelado: no se escribió nada.");
      // Sin elección, el diálogo sigue preguntando con la letra nueva.
      const seen: ConfirmReq[] = [];
      await recording(seen)["nido_pair"]({ code });
      expect(seen).toHaveLength(1);
      expect(seen[0].message).toContain("Este código es de «Beto»");
      expect(seen[0].message).toContain("«reemplazar»");
      expect(seen[0].message).not.toContain("«replace»");
    });
  });

  it("«substituir» llega a reemplazar en portugués (pt)", async () => {
    await setLang("pt");
    await withTempNidoDb(async () => {
      const code = await collisionCode(approving());
      const seen: ConfirmReq[] = [];
      await recording(seen)["nido_pair"]({ code, disambiguation: "substituir" });
      expect(seen).toHaveLength(1);
      expect(seen[0].message).toContain("SUBSTITUIR a identidade de “Beto”?");
      const out = await approving()["nido_pair"]({ code, disambiguation: "substituir" });
      expect(out).not.toContain("não esclarece o emparelhamento");
      expect(out).toContain("A identidade anterior foi retirada de todos os lugares");
    });
  });

  it("los tokens en inglés siguen aceptados (en)", async () => {
    await setLang("en");
    await withTempNidoDb(async () => {
      const code = await collisionCode(approving());
      const outCancel = await approving()["nido_pair"]({ code, disambiguation: "cancel" });
      expect(outCancel).toBe("Pairing cancelled. Nothing was written.");
      const out = await approving()["nido_pair"]({ code, disambiguation: "replace" });
      expect(out).toContain("The previous identity was retired everywhere");
    });
  });

  it("una palabra fuera del mapa sigue sin aclarar, con la letra nueva (es)", async () => {
    await setLang("es");
    await withTempNidoDb(async () => {
      const code = await collisionCode(approving());
      const out = await approving()["nido_pair"]({ code, disambiguation: "quizás" });
      expect(out).toContain("no aclara el emparejamiento");
      expect(out).toContain("«reemplazar»");
      expect(out).toContain("«otra persona»");
      expect(out).toContain("«cancelar»");
      expect(out).not.toContain("«replace»");
    });
  });
});
