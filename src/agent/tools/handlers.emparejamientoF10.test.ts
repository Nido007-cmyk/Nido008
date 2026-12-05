/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Cura F-10 de la auditoría de Claude a PC (27620e2;
 * verificación de la casa): nido_my_code invitaba a
 * mostrar el código «para que el otro dispositivo lo
 * escanee», en la respuesta del handler y en la
 * descripción del manifiesto, cuando en PC no hay
 * transporte NIDO a NIDO y la identidad vive solo en
 * memoria mientras la app está abierta: la invitación
 * prometía un escaneo que no puede ocurrir. La forma
 * honesta es la que ya usan las descripciones de envío y
 * bandeja del mismo manifiesto: nombrar la ausencia de
 * transporte y la vida de sesión, sin invitar a escanear.
 * La batería cobra las tres lenguas del handler, la
 * descripción y la red de localización del router.
 */
import { afterEach, describe, expect, it } from "vitest";
import { buildToolHandlers, setHandlerLangForTest } from "./handlers.js";
import { LOCAL_TOOLS } from "./manifest.js";
import { localizeHandlerText } from "../loop/toolRouter.js";

const H = () => buildToolHandlers({ requestConfirm: async () => true });

afterEach(() => {
  setHandlerLangForTest(null);
});

describe("F-10 · nido_my_code ya no invita a escanear desde otro aparato", () => {
  it.each([
    ["es", "todavía no hay transporte NIDO a NIDO", "escanee"],
    ["en", "no NIDO-to-NIDO transport yet", "scan it"],
    ["pt", "ainda não há transporte NIDO a NIDO", "escaneie"],
  ] as const)("en %s declara la ausencia de transporte y no invita a escanear", async (lang, honesta, invitacion) => {
    setHandlerLangForTest(lang);
    const out = await H()["nido_my_code"]({});
    expect(out).toContain(honesta);
    expect(out.toLowerCase()).not.toContain(invitacion);
    expect(out).toContain("NIDO1:");
  });

  it("la descripción del manifiesto declara lo mismo y no invita", () => {
    const d = LOCAL_TOOLS.find((t) => t.name === "nido_my_code")?.description ?? "";
    expect(d).toContain("todavía no hay transporte NIDO a NIDO");
    expect(d.toLowerCase()).not.toContain("escanee");
  });

  it("la red de localización traduce la forma nueva, no la invitación", () => {
    const es =
      "Tu código de emparejamiento NIDO de esta sesión:\nNIDO1:abc\nHuella para verificar en persona: 1234\nEn PC todavía no hay transporte NIDO a NIDO: ningún otro dispositivo puede escanear este código, y la identidad que representa vive solo mientras la app esté abierta.";
    const en = localizeHandlerText(es, "en");
    expect(en).toContain("for this session:");
    expect(en).toContain("no NIDO-to-NIDO transport yet");
    expect(en).not.toContain("scan it");
    const pt = localizeHandlerText(es, "pt");
    expect(pt).toContain("desta sessão:");
    expect(pt).toContain("ainda não há transporte NIDO a NIDO");
    expect(pt).not.toContain("escanear):");
  });
});
