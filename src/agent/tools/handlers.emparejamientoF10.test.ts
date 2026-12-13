/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Cura F-10 de la auditoría de Claude a PC (27620e2), al día con la
 * mensajería real: mientras el PC no tenía transporte NIDO a NIDO,
 * nido_my_code no podía invitar a que otro aparato usara el código. Ahora
 * el PC lleva el mismo mensajero que el móvil (cifrado, por la Wi-Fi local)
 * y la identidad se guarda en el almacén seguro del sistema, así que la
 * forma honesta es la del móvil: el código se comparte como QR o como
 * texto para que el otro NIDO lo empareje, con la huella para verificarla
 * en persona. La batería cobra las tres lenguas del handler, la
 * descripción y la red de localización del router.
 */
import { afterEach, describe, expect, it } from "vitest";
import { buildToolHandlers, setHandlerLangForTest } from "./handlers.js";
import { LOCAL_TOOLS } from "./manifest.js";
import { localizeHandlerText } from "../loop/toolRouter.js";
import { withTempNidoDb } from "../../test/tempNidoDb.js";

const H = () => buildToolHandlers({ requestConfirm: async () => true });

afterEach(() => {
  setHandlerLangForTest(null);
});

describe("F-10 · nido_my_code dice la verdad de hoy", () => {
  it.each([
    ["es", "Tu código de emparejamiento NIDO (compártelo como QR o como texto para que el otro NIDO lo empareje):", "sesión"],
    ["en", "Your NIDO pairing code (share it as a QR or as text so the other NIDO can pair it):", "session"],
    ["pt", "Seu código de emparelhamento NIDO (compartilhe-o como QR ou como texto para que o outro NIDO o emparelhe):", "sessão"],
  ] as const)("en %s da el código con su cabecera y sin la vida de sesión que ya no es verdad", async (lang, cabecera, sesion) => {
    await withTempNidoDb(async () => {
      setHandlerLangForTest(lang);
      const out = await H()["nido_my_code"]({});
      expect(out.startsWith(cabecera)).toBe(true);
      expect(out).toContain("NIDO1:");
      expect(out.toLowerCase()).not.toContain(sesion);
    });
  });

  it("la descripción del manifiesto dice lo mismo", () => {
    const d = LOCAL_TOOLS.find((t) => t.name === "nido_my_code")?.description ?? "";
    expect(d).toBe(
      "Muestra tu código de emparejamiento NIDO (para que el otro NIDO lo empareje, como QR o como texto) y tu huella para verificarla en persona.",
    );
  });

  it("la red de localización traduce la cabecera nueva", () => {
    const es =
      "Tu código de emparejamiento NIDO (compártelo como QR o como texto para que el otro NIDO lo empareje):\nNIDO1:abc";
    expect(localizeHandlerText(es, "en")).toContain(
      "Your NIDO pairing code (share it as a QR or as text so the other NIDO can pair it):",
    );
    expect(localizeHandlerText(es, "pt")).toContain(
      "Seu código de emparelhamento NIDO (compartilhe-o como QR ou como texto para que o outro NIDO o emparelhe):",
    );
  });
});
