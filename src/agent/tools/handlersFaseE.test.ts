/**
 * handlersFaseE.test.ts: la superficie del agente del mensajero NIDO
 * (F-PC68, F-PC72 y la superficie de F-PC69), ahora contra el mensajero
 * real que comparte el móvil y no contra la cola falsa de esta sesión.
 *
 * Los textos que se cobran aquí son los verdaderos de hoy: el mensaje se
 * cifra y se entrega por la Wi-Fi local, o espera cifrado en la cola si el
 * otro NIDO no está al alcance; el reemplazo retira la identidad vieja en
 * todas partes. Cada caso que toca contactos o mensajes abre su base
 * cifrada temporal (withTempNidoDb) y fija el idioma expresamente.
 */
import { describe, it, expect, afterEach } from "vitest";
import { buildToolHandlers, setHandlerLangForTest } from "./handlers.js";
import { LOCAL_TOOLS } from "./manifest.js";
import { getSharedNidoMessenger } from "../../services/nidoMessenger.js";
import { withTempNidoDb } from "../../test/tempNidoDb.js";
import { fingerprint, generateIdentity, generateSigningKeypair } from "../../p2p/crypto.js";
import { encodePairingPayload } from "../../p2p/pairing.js";
import esJson from "../../i18n/locales/es.json" with { type: "json" };
import enJson from "../../i18n/locales/en.json" with { type: "json" };
import ptJson from "../../i18n/locales/pt.json" with { type: "json" };
import i18n from "../../i18n/index.js";
import { deviceDefaultLanguage } from "../../models/settings.js";

type Req = { title: string; message: string };

const H = (capture?: Req[], confirm = true) =>
  buildToolHandlers({
    requestConfirm: async (req) => {
      capture?.push(req as Req);
      return confirm;
    },
  });

afterEach(() => {
  setHandlerLangForTest(null);
  i18n.changeLanguage(deviceDefaultLanguage());
});

function codeFor(name: string): { code: string; fp: string } {
  const id = generateIdentity();
  const sign = generateSigningKeypair();
  return {
    code: encodePairingPayload(name, id.publicKey, sign.publicKey),
    fp: fingerprint(id.publicKey, sign.publicKey),
  };
}

async function pairOk(h: ReturnType<typeof H>, name: string): Promise<void> {
  const { code } = codeFor(name);
  await h["nido_pair"]({ code });
}

/** Lee un asiento agentConfirm.* de un locale con la interpolación aplicada. */
function seat(json: unknown, key: string, vars: Record<string, string>): string {
  let s = (json as { agentConfirm: Record<string, string> }).agentConfirm[key];
  for (const [k, v] of Object.entries(vars)) s = s.split(`{{${k}}}`).join(v);
  return s;
}

function toolDef(name: string) {
  const t = LOCAL_TOOLS.find((x) => x.name === name);
  if (!t) throw new Error(`herramienta ausente en el manifiesto: ${name}`);
  return t;
}

const FP = "0123 4567 89ab cdef 0123 4567 89ab cdef";

describe("F-PC68 · el texto del envío y sus asientos", () => {
  it("enviar a un contacto emparejado sin el otro NIDO al alcance (es): cifrado en la cola, nunca «enviado»", async () => {
    await withTempNidoDb(async () => {
      const h = H();
      await pairOk(h, "Beto");
      setHandlerLangForTest("es");
      const out = await h["nido_send_message"]({ to: "Beto", text: "hola Beto" });
      expect(out).toBe(
        "Mensaje para «Beto» guardado cifrado en la cola de salida: se entregará cuando su NIDO esté al alcance.",
      );
    });
  });

  it("enviar a un nombre sin contacto emparejado (es): el rechazo verdadero, en español", async () => {
    await withTempNidoDb(async () => {
      const h = H();
      setHandlerLangForTest("es");
      await i18n.changeLanguage("es");
      const out = await h["nido_send_message"]({ to: "Nadie F68", text: "hola" });
      expect(out).toBe(
        'No pude enviar el mensaje NIDO: No tienes ningún contacto NIDO llamado "Nadie F68". Empareja primero escaneando su QR.',
      );
    });
  });

  it("el mismo envío emparejado, en inglés", async () => {
    await withTempNidoDb(async () => {
      const h = H();
      await pairOk(h, "Emma F68");
      setHandlerLangForTest("en");
      const out = await h["nido_send_message"]({ to: "Emma F68", text: "hello" });
      expect(out).toBe(
        "Message for “Emma F68” saved encrypted in the outbox: it will be delivered when their NIDO is in range.",
      );
    });
  });

  it("el mismo envío emparejado, en portugués", async () => {
    await withTempNidoDb(async () => {
      const h = H();
      await pairOk(h, "Rui F68");
      setHandlerLangForTest("pt");
      const out = await h["nido_send_message"]({ to: "Rui F68", text: "olá" });
      expect(out).toBe(
        "Mensagem para “Rui F68” guardada criptografada na fila de saída: será entregue quando o NIDO dessa pessoa estiver ao alcance.",
      );
    });
  });

  it("el diálogo de confirmación de nido_send_message en los tres idiomas: enviar cifrado", () => {
    expect(seat(esJson, "sendMessageMessage", { to: "Beto", text: "hola Beto" })).toBe(
      "¿Enviar a «Beto» por NIDO (cifrado)?\n\n«hola Beto»",
    );
    expect(seat(enJson, "sendMessageMessage", { to: "Beto", text: "hola Beto" })).toBe(
      "Send to “Beto” via NIDO (encrypted)?\n\n“hola Beto”",
    );
    expect(seat(ptJson, "sendMessageMessage", { to: "Beto", text: "hola Beto" })).toBe(
      "Enviar para “Beto” via NIDO (criptografado)?\n\n“hola Beto”",
    );
  });

  it("el diálogo, servido por el handler en inglés", async () => {
    await withTempNidoDb(async () => {
      await i18n.changeLanguage("en");
      const capture: Req[] = [];
      const h = H(capture);
      await h["nido_send_message"]({ to: "Beto", text: "hola Beto" });
      expect(capture).toHaveLength(1);
      expect(capture[0].message).toBe("Send to “Beto” via NIDO (encrypted)?\n\n“hola Beto”");
    });
  });

  it("la descripción de nido_send_message en el manifiesto: cifrado, Wi-Fi local y la cola nombrada", () => {
    expect(toolDef("nido_send_message").description).toBe(
      "Envía un mensaje cifrado de NIDO a NIDO a un contacto emparejado (sin internet, por la Wi-Fi local). Si el contacto no está al alcance, el mensaje queda cifrado en la cola de salida.",
    );
  });

  it("la descripción de nido_read_inbox en el manifiesto", () => {
    expect(toolDef("nido_read_inbox").description).toBe(
      "Lee los mensajes NIDO recibidos que aún no se han leído (de equipo a equipo, cifrados).",
    );
  });
});

describe("F-PC72 · los textos del emparejamiento", () => {
  it("el resultado de nido_pair sin reemplazo (es): sin verificar, con el botón Verificar nombrado", async () => {
    await withTempNidoDb(async () => {
      const h = H();
      setHandlerLangForTest("es");
      const { code } = codeFor("Lía F72");
      const out = await h["nido_pair"]({ code });
      expect(out).toBe(
        "Contacto «Lía F72» emparejado, sin verificar todavía. Ya pueden enviarse mensajes cifrados de NIDO a NIDO, sin internet. Para verificarlo, comparen la huella en persona y haz clic en «Verificar» en NIDO › Contactos.",
      );
    });
  });

  it("el resultado de nido_pair con replace (es): la identidad anterior queda retirada en todas partes", async () => {
    await withTempNidoDb(async () => {
      const h = H();
      setHandlerLangForTest("es");
      await pairOk(h, "Relevo F72");
      const { code } = codeFor("Relevo F72");
      const out = await h["nido_pair"]({ code, disambiguation: "replace" });
      expect(out).toBe(
        "Contacto «Relevo F72» emparejado, sin verificar todavía. Ya pueden enviarse mensajes cifrados de NIDO a NIDO, sin internet. Para verificarlo, comparen la huella en persona y haz clic en «Verificar» en NIDO › Contactos. La identidad anterior quedó retirada en todas partes: murieron sus rutas, sesiones y mensajes pendientes; los mensajes antiguos siguen legibles.",
      );
    });
  });

  it("el diálogo pairReplaceConfirmMessage en los tres idiomas: retira EN TODAS PARTES", () => {
    expect(seat(esJson, "pairReplaceConfirmMessage", { name: "Beto", fingerprint: FP })).toBe(
      "¿REEMPLAZAR la identidad de «Beto»?\nHuella: " +
        FP +
        "\n\nEsto retira la identidad anterior EN TODAS PARTES: sus rutas, sesiones y mensajes pendientes se pierden, y su bandeja de salida pendiente se marca como fallida. Los mensajes antiguos siguen siendo legibles. No se puede deshacer. Confirma solo si verificaste este código en persona.",
    );
    expect(seat(enJson, "pairReplaceConfirmMessage", { name: "Beto", fingerprint: FP })).toContain(
      "This retires the old identity EVERYWHERE",
    );
    expect(seat(ptJson, "pairReplaceConfirmMessage", { name: "Beto", fingerprint: FP })).toContain(
      "Isso retira a identidade antiga EM TODOS OS LUGARES",
    );
  });

  it("el diálogo de reemplazo, servido por el handler en inglés con la huella del código", async () => {
    await withTempNidoDb(async () => {
      await i18n.changeLanguage("en");
      const h = H();
      await pairOk(h, "Cambio F72");
      const capture: Req[] = [];
      const h2 = H(capture);
      const { code, fp } = codeFor("Cambio F72");
      await h2["nido_pair"]({ code, disambiguation: "replace" });
      expect(capture).toHaveLength(1);
      expect(capture[0].message).toContain(
        "REPLACE the identity of “Cambio F72”?\nFingerprint: " + fp + "\n\nThis retires the old identity EVERYWHERE",
      );
    });
  });

  it("la viñeta de replace en pairAmbiguousAsk dice que el reemplazo es en todas partes y destructivo", () => {
    const vars = { name: "Beto", fingerprint: FP, count: "1", candidates: "«Beto»" };
    expect(seat(esJson, "pairAmbiguousAsk", vars)).toContain(
      "retira la identidad anterior en todas partes (destructivo)",
    );
    expect(seat(enJson, "pairAmbiguousAsk", vars)).toMatch(/everywhere \(destructive\)/i);
    expect(seat(ptJson, "pairAmbiguousAsk", vars)).toMatch(/destrutivo/);
  });

  it("la pregunta de desambiguación, servida por el handler, sin emparejar nada", async () => {
    await withTempNidoDb(async () => {
      await i18n.changeLanguage("en");
      const h = H();
      await pairOk(h, "Duda F72");
      const capture: Req[] = [];
      const h2 = H(capture);
      const { code } = codeFor("Duda F72");
      const out = await h2["nido_pair"]({ code });
      expect(out).toMatch(/everywhere \(destructive\)/i);
      const m = getSharedNidoMessenger();
      expect((await m.contacts()).filter((c) => c.name === "Duda F72")).toHaveLength(1);
    });
  });

  it("la cláusula de replace en el manifiesto de nido_pair", () => {
    const d = toolDef("nido_pair").parameters["disambiguation"].description ?? "";
    expect(d).toContain("retira la identidad vieja en TODAS partes (destructivo, pide confirmación explícita al usuario)");
  });
});

describe("F-PC69 · la superficie del agente", () => {
  it("nido_pair con el propio código servido por nido_my_code: rechaza el propio QR y no escribe ningún contacto", async () => {
    await withTempNidoDb(async () => {
      const h = H();
      setHandlerLangForTest("es");
      const mine = await h["nido_my_code"]({});
      const code = /NIDO1:.+/.exec(mine)?.[0];
      expect(code).toBeTruthy();
      const out = await h["nido_pair"]({ code: code! });
      expect(out).toBe("No pude emparejar: Ese es tu propio QR.");
      expect(await getSharedNidoMessenger().contacts()).toEqual([]);
    });
  });
});

describe("controles", () => {
  it("nido_read_inbox sin mensajes", async () => {
    await withTempNidoDb(async () => {
      setHandlerLangForTest("es");
      const out = await H()["nido_read_inbox"]({});
      expect(out).toBe("No tienes mensajes NIDO sin leer.");
    });
  });

  it("nido_pair cancelado por el usuario: el texto de cancelación, sin efectos", async () => {
    await withTempNidoDb(async () => {
      await i18n.changeLanguage("en");
      const h = H(undefined, false);
      const { code } = codeFor("Cancelada F72");
      const out = await h["nido_pair"]({ code });
      expect(out).toBe("Understood, I did nothing.");
      expect(await getSharedNidoMessenger().contacts()).toEqual([]);
    });
  });

  it("nido_my_code: la cabecera verdadera y la huella", async () => {
    await withTempNidoDb(async () => {
      setHandlerLangForTest("es");
      const out = await H()["nido_my_code"]({});
      expect(out).toContain(
        "Tu código de emparejamiento NIDO (compártelo como QR o como texto para que el otro NIDO lo empareje):",
      );
      expect(out).toContain("Huella para verificar en persona:");
    });
  });
});
