/**
 * La carcasa de Mensajes NIDO (nidoMessaging.ts) con todo inyectado: sin
 * Electron, sin red y sin base. Comprueba lo que es de la carcasa: los
 * canales, el ciclo con la bóveda, el aviso en segundo plano y las guardas
 * de lo que llega del renderizador.
 */
import { describe, it, expect, vi } from "vitest";
import { P2PIdentityKeyLossError } from "../../src/p2p/store.ts";
import {
  createNidoMessaging,
  NIDO_P2P_CHANNELS,
  NIDO_P2P_EVENT,
  NIDO_P2P_QUIET_CHANNELS,
  type NidoMessagingDeps,
  type NidoP2PEvent,
} from "./nidoMessaging.ts";

const PK_A = "a".repeat(64);
const PK_B = "b".repeat(64);

function fakeMessenger() {
  const contacts = [
    {
      pkHex: PK_A,
      name: "Ana",
      verified: false,
      sigPkHex: null,
      supersededBy: null,
      supersededAt: null,
      blockedAt: null,
    },
  ];
  return {
    startLink: vi.fn(async () => undefined),
    stopLink: vi.fn(async () => undefined),
    connectedPeers: vi.fn(() => [] as string[]),
    shouldDialPeer: vi.fn(async () => true),
    connectPeer: vi.fn(async (_alias: string) => ({ pkHex: PK_A.toUpperCase() })),
    disconnectPeer: vi.fn(async () => undefined),
    contacts: vi.fn(async () => contacts),
    contactFingerprint: vi.fn(() => "AAAA-BBBB"),
    sessionV5Warning: vi.fn(async () => false),
    chainAlert: vi.fn(async () => false),
    pqStatus: vi.fn((_pk: string): "verified" | "failed" | "waiting" | "pinned" | "none" => "none"),
    ensureIdentity: vi.fn(async () => ({ fingerprint: "MIA-HUELLA" })),
    myPairingCode: vi.fn(async () => "NIDO1:codigo"),
    pairWith: vi.fn(async (): Promise<unknown> => ({ pkHex: PK_B, name: "Beto" })),
    recoverP2PIdentityAfterKeyLoss: vi.fn(async () => ({ oldPkHex: PK_A, newPkHex: PK_B, failedOutbox: 0 })),
    setContactVerified: vi.fn(async () => true),
    markConversationSeen: vi.fn(async () => 1),
    sendChat: vi.fn(async () => ({ id: "m1", queued: true })),
    removeContact: vi.fn(async () => undefined),
  };
}

function harness(opts: { unlocked?: boolean; terms?: boolean } = {}) {
  const handlers = new Map<string, (e: unknown, args: unknown) => Promise<unknown> | unknown>();
  const events: NidoP2PEvent[] = [];
  const order: string[] = [];
  const m = fakeMessenger();
  m.startLink.mockImplementation(async () => {
    order.push("link");
  });
  let unlocked = opts.unlocked ?? true;
  let terms = opts.terms ?? true;
  let notifier: (() => void) | null = null;
  const deps = {
    handle: (ch: string, fn: (e: unknown, a: never) => unknown) => {
      handlers.set(ch, fn as never);
    },
    unlocked: () => unlocked,
    messenger: () => m as never,
    shutdownMessenger: vi.fn(async () => undefined),
    termsAccepted: vi.fn(async () => terms),
    acceptTerms: vi.fn(async () => {
      terms = true;
    }),
    conversation: vi.fn(async () => [
      { id: "1", dir: "in" as const, peerPk: PK_A, type: "chat", text: "hola", status: "delivered", ts: 1 },
      { id: "2", dir: "out" as const, peerPk: PK_A, type: "negotiation", text: "{}", status: "sent", ts: 2 },
    ]),
    knownAddresses: vi.fn(async () => new Map<string, string>()),
    reconnectKnownOnce: vi.fn(async () => [] as string[]),
    emit: (ev: NidoP2PEvent) => {
      events.push(ev);
    },
    notifyIfBackground: vi.fn(),
    setBackgroundNotifier: (fn: (() => void) | null) => {
      notifier = fn;
    },
    setBlocked: vi.fn(async () => true),
    openReportMail: vi.fn(async (_url: string) => undefined),
    markPeerReported: vi.fn(async (_pk: string) => undefined),
    peerReported: vi.fn(async (_pk: string) => false),
    reportLang: () => "es",
    appVersion: () => "0.1.7",
    t: (key: string, vars?: Record<string, string>) => `[${key}${vars ? " " + JSON.stringify(vars) : ""}]`,
    beforeStart: vi.fn(async () => {
      order.push("flags");
    }),
  } satisfies NidoMessagingDeps;
  const nm = createNidoMessaging(deps);
  nm.install();
  const call = (ch: string, args?: unknown) => Promise.resolve(handlers.get(ch)!({}, args));
  return {
    nm,
    m,
    deps,
    events,
    handlers,
    call,
    lock: () => {
      unlocked = false;
    },
    notifier: () => notifier,
    order,
  };
}

describe("nidoMessaging · S3: la foto y la recuperación tras perder la clave", () => {
  function keyLossError(): Error {
    return new P2PIdentityKeyLossError("nido_p2p_sk", PK_A, "P2P identity key lost: durable identity exists but the secret is missing.");
  }

  it("state() no rechaza: sirve identityKeyLost y el panel puede ofrecer la salida", async () => {
    const h = harness();
    h.m.ensureIdentity.mockRejectedValue(keyLossError());
    const st = (await h.call("nido:p2p-state")) as { identityKeyLost: boolean; identity: unknown; contacts: unknown[] };
    expect(st.identityKeyLost).toBe(true);
    expect(st.identity).toBeNull();
    expect(st.contacts).toEqual([]);
    expect(h.m.contacts).not.toHaveBeenCalled();
  });

  it("sin pérdida, la foto sigue trayendo identidad y contactos (identityKeyLost en falso)", async () => {
    const h = harness();
    const st = (await h.call("nido:p2p-state")) as { identityKeyLost: boolean; identity: unknown };
    expect(st.identityKeyLost).toBe(false);
    expect(st.identity).not.toBeNull();
  });

  it("un error que no es pérdida de clave sigue propagándose desde state()", async () => {
    const h = harness();
    h.m.ensureIdentity.mockRejectedValue(new Error("otra cosa"));
    await expect(h.call("nido:p2p-state")).rejects.toThrow("otra cosa");
  });

  it("el canal de recuperación sin confirmación no llama al núcleo", async () => {
    const h = harness();
    expect(await h.call("nido:p2p-recover-identity", {})).toMatchObject({ ok: false, reason: "confirmation-required" });
    expect(await h.call("nido:p2p-recover-identity", { confirmed: false })).toMatchObject({ ok: false, reason: "confirmation-required" });
    expect(h.m.recoverP2PIdentityAfterKeyLoss).not.toHaveBeenCalled();
  });

  it("confirmada, la recuperación llama al núcleo con true y devuelve la foto nueva", async () => {
    const h = harness();
    const st = (await h.call("nido:p2p-recover-identity", { confirmed: true })) as { identityKeyLost: boolean; identity: unknown };
    expect(h.m.recoverP2PIdentityAfterKeyLoss).toHaveBeenCalledWith(true);
    expect(st.identityKeyLost).toBe(false);
    expect(st.identity).not.toBeNull();
    expect(h.events).toContainEqual({ kind: "changed" });
  });

  it("si el núcleo falla, el canal devuelve el error con la letra de la casa", async () => {
    const h = harness();
    h.m.recoverP2PIdentityAfterKeyLoss.mockRejectedValue(keyLossError());
    const r = (await h.call("nido:p2p-recover-identity", { confirmed: true })) as { ok: boolean; reason: string; error: string };
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("error");
    expect(r.error).toContain("nido.errors.identityKeyLost");
  });
});

describe("nidoMessaging · canales", () => {
  it("registra los trece canales y solo dos son de silencio", () => {
    const h = harness();
    expect([...h.handlers.keys()].sort()).toEqual([...NIDO_P2P_CHANNELS].sort());
    expect(NIDO_P2P_CHANNELS).toHaveLength(13);
    expect([...NIDO_P2P_QUIET_CHANNELS].sort()).toEqual(["nido:p2p-conversation", "nido:p2p-state"]);
    // services.ts envía el evento con este literal (lo lee el censo de canales).
    expect(NIDO_P2P_EVENT).toBe("nido:p2p-event");
  });

  it("con la bóveda bloqueada la foto no lee claves ni base", async () => {
    const h = harness({ unlocked: false });
    const st = (await h.call("nido:p2p-state")) as { unlocked: boolean; identity: unknown };
    expect(st.unlocked).toBe(false);
    expect(st.identity).toBeNull();
    expect(h.m.ensureIdentity).not.toHaveBeenCalled();
    for (const ch of ["nido:p2p-pair", "nido:p2p-send", "nido:p2p-connect", "nido:p2p-block", "nido:p2p-delete", "nido:p2p-report", "nido:p2p-recover-identity"]) {
      expect(await h.call(ch, { code: "x", pkHex: PK_A, alias: "LAN:10.0.0.2:4242" })).toMatchObject({
        ok: false,
        reason: "locked",
      });
    }
  });

  it("sin condiciones aceptadas no hay identidad ni enlace", async () => {
    const h = harness({ terms: false });
    const st = (await h.call("nido:p2p-state")) as { termsAccepted: boolean; identity: unknown };
    expect(st.termsAccepted).toBe(false);
    expect(st.identity).toBeNull();
    expect(await h.call("nido:p2p-link-start")).toMatchObject({ ok: false, reason: "terms" });
    expect(h.m.startLink).not.toHaveBeenCalled();
  });

  it("aceptar las condiciones guarda, arranca el enlace y devuelve la foto con mi código", async () => {
    const h = harness({ terms: false });
    const st = (await h.call("nido:p2p-accept-terms")) as {
      linking: boolean;
      identity: { code: string; fingerprint: string };
      contacts: { pkHex: string; online: boolean }[];
    };
    expect(h.deps.acceptTerms).toHaveBeenCalledOnce();
    expect(h.m.startLink).toHaveBeenCalledOnce();
    expect(st.linking).toBe(true);
    expect(st.identity).toEqual({ code: "NIDO1:codigo", fingerprint: "MIA-HUELLA" });
    expect(st.contacts).toEqual([
      { pkHex: PK_A, name: "Ana", verified: false, blocked: false, fingerprint: "AAAA-BBBB", online: false, reported: false, warning: null, pqChecked: false },
    ]);
  });
});

describe("nidoMessaging · avisos de un contacto", () => {
  it("el más grave primero: la clave del QR, la conexión sin v5, la clave de la anterior", async () => {
    const h = harness();
    const seen = async () => {
      const st = (await h.call("nido:p2p-state")) as { contacts: { warning: string | null; pqChecked: boolean }[] };
      return [st.contacts[0].warning, st.contacts[0].pqChecked];
    };
    expect(await seen()).toEqual([null, false]);
    h.m.chainAlert.mockResolvedValue(true);
    expect(await seen()).toEqual(["chain", false]);
    h.m.sessionV5Warning.mockResolvedValue(true);
    expect(await seen()).toEqual(["v5", false]);
    h.m.pqStatus.mockReturnValue("waiting");
    expect(await seen()).toEqual(["pqWaiting", false]);
    h.m.pqStatus.mockReturnValue("failed");
    expect(await seen()).toEqual(["pqFailed", false]);
    h.m.pqStatus.mockReturnValue("verified");
    h.m.sessionV5Warning.mockResolvedValue(false);
    h.m.chainAlert.mockResolvedValue(false);
    expect(await seen()).toEqual([null, true]);
  });
});

describe("nidoMessaging · emparejar", () => {
  it("la pregunta de identidad distinta vuelve con los candidatos y su huella", async () => {
    const h = harness();
    h.m.pairWith.mockImplementationOnce(async () => {
      const e = new Error("ambiguo") as Error & { candidates: unknown[] };
      e.name = "PairingDisambiguationRequiredError";
      e.candidates = [{ pkHex: PK_A.toUpperCase(), name: "Ana" }];
      throw e;
    });
    expect(await h.call("nido:p2p-pair", { code: "NIDO1:x" })).toEqual({
      ok: false,
      reason: "disambiguation",
      candidates: [{ pkHex: PK_A, name: "Ana", fingerprint: "AAAA-BBBB" }],
    });
  });

  it("reemplazar sin las identidades enseñadas se rechaza sin tocar nada (F-PC71)", async () => {
    const h = harness();
    expect(await h.call("nido:p2p-pair", { code: "NIDO1:x", disambiguation: "replace" })).toMatchObject({
      ok: false,
      error: "replace-without-targets",
    });
    expect(
      await h.call("nido:p2p-pair", { code: "NIDO1:x", disambiguation: "replace", replaceTargets: ["zz"] }),
    ).toMatchObject({
      ok: false,
      error: "replace-without-targets",
    });
    expect(h.m.pairWith).not.toHaveBeenCalled();
  });

  it("reemplazar pasa exactamente las claves enseñadas", async () => {
    const h = harness();
    await h.call("nido:p2p-pair", { code: "NIDO1:x", disambiguation: "replace", replaceTargets: [PK_A, 7] });
    expect(h.m.pairWith).toHaveBeenCalledWith("NIDO1:x", {
      disambiguation: "replace",
      newName: undefined,
      replaceTargets: [PK_A],
    });
  });

  it("una elección inventada se rechaza", async () => {
    const h = harness();
    expect(await h.call("nido:p2p-pair", { code: "NIDO1:x", disambiguation: "merge" })).toMatchObject({
      reason: "invalid-choice",
    });
    expect(h.m.pairWith).not.toHaveBeenCalled();
  });

  it("cancelar devuelve cancelado y un éxito avisa al panel", async () => {
    const h = harness();
    h.m.pairWith.mockResolvedValueOnce(null);
    expect(await h.call("nido:p2p-pair", { code: "NIDO1:x", disambiguation: "cancel" })).toEqual({
      ok: true,
      cancelled: true,
    });
    expect(await h.call("nido:p2p-pair", { code: "NIDO1:y" })).toEqual({
      ok: true,
      contact: { pkHex: PK_B, name: "Beto" },
    });
    expect(h.events).toContainEqual({ kind: "changed" });
  });

  it("un error conocido vuelve con la letra de nido.errors en el idioma de la persona", async () => {
    const h = harness();
    h.m.pairWith.mockRejectedValueOnce(new Error("Ese es tu propio QR."));
    expect(await h.call("nido:p2p-pair", { code: "NIDO1:x" })).toEqual({
      ok: false,
      reason: "error",
      error: "[nido.errors.ownQr]",
    });
  });

  it("una validación del emparejamiento sin regla vuelve con su propio texto", async () => {
    const h = harness();
    h.m.pairWith.mockRejectedValueOnce(new Error("El nombre es demasiado largo."));
    expect(await h.call("nido:p2p-pair", { code: "NIDO1:x" })).toMatchObject({
      error: "El nombre es demasiado largo.",
    });
  });

  it("un fallo de conexión se traduce, no sale el texto del transporte", async () => {
    const h = harness();
    h.m.connectPeer.mockRejectedValueOnce(new Error("Handshake agotado"));
    expect(await h.call("nido:p2p-connect", { alias: "LAN:10.0.0.2:4242" })).toMatchObject({
      error: "[nido.errors.connection]",
    });
  });
});

describe("nidoMessaging · chat, conectar y contactos", () => {
  it("la conversación solo trae mensajes de chat y los marca como vistos", async () => {
    const h = harness();
    const r = (await h.call("nido:p2p-conversation", { pkHex: PK_A })) as { messages: { id: string }[] };
    expect(r.messages.map((x) => x.id)).toEqual(["1"]);
    expect(h.m.markConversationSeen).toHaveBeenCalledWith(PK_A);
    expect(await h.call("nido:p2p-conversation", { pkHex: "../../etc" })).toMatchObject({ reason: "invalid" });
  });

  it("enviar resuelve el contacto por su clave y usa su nombre", async () => {
    const h = harness();
    expect(await h.call("nido:p2p-send", { pkHex: PK_A.toUpperCase(), text: "hola" })).toEqual({
      ok: true,
      id: "m1",
      queued: true,
    });
    expect(h.m.sendChat).toHaveBeenCalledWith("Ana", "hola");
    expect(await h.call("nido:p2p-send", { pkHex: PK_B, text: "hola" })).toMatchObject({ reason: "no-contact" });
  });

  it("conectar solo acepta direcciones de la red local", async () => {
    const h = harness();
    for (const alias of ["evil.example.com:443", "LAN:999", "", "http://10.0.0.2"]) {
      expect(await h.call("nido:p2p-connect", { alias })).toMatchObject({ reason: "invalid" });
    }
    expect(h.m.connectPeer).not.toHaveBeenCalled();
    expect(await h.call("nido:p2p-connect", { alias: "Portátil (LAN:192.168.1.20:47823)" })).toEqual({
      ok: true,
      pkHex: PK_A,
    });
  });

  it("bloquear y eliminar validan la clave y avisan al panel", async () => {
    const h = harness();
    expect(await h.call("nido:p2p-block", { pkHex: "x" })).toMatchObject({ reason: "invalid" });
    expect(await h.call("nido:p2p-block", { pkHex: PK_A, blocked: true })).toEqual({ ok: true });
    expect(h.deps.setBlocked).toHaveBeenCalledWith(PK_A, true);
    expect(await h.call("nido:p2p-delete", { pkHex: PK_A })).toEqual({ ok: true });
    expect(h.m.removeContact).toHaveBeenCalledWith(PK_A);
  });

  it("PA20 · denunciar abre el correo sin mensajes y solo marca si se abrió", async () => {
    const h = harness();
    expect(await h.call("nido:p2p-report", { pkHex: "x" })).toMatchObject({ reason: "invalid" });
    expect(await h.call("nido:p2p-report", { pkHex: PK_B })).toMatchObject({ reason: "not-found" });
    expect(await h.call("nido:p2p-report", { pkHex: PK_A })).toEqual({ ok: true });
    const url = h.deps.openReportMail.mock.calls[0][0] as string;
    expect(url.startsWith("mailto:")).toBe(true);
    const body = decodeURIComponent(url.split("body=")[1]);
    expect(body).toContain("Ana");
    expect(body).toContain("a".repeat(16) + "…");
    expect(body).not.toContain("hola");
    expect(h.deps.markPeerReported).toHaveBeenCalledWith(PK_A);
    expect(h.events).toContainEqual({ kind: "changed" });
  });

  it("PA20 · sin app de correo no se marca, y lo ya denunciado no vuelve a abrir el correo", async () => {
    const h = harness();
    h.deps.openReportMail.mockRejectedValueOnce(new Error("sin correo"));
    expect(await h.call("nido:p2p-report", { pkHex: PK_A })).toEqual({ ok: false, reason: "no-mail" });
    expect(h.deps.markPeerReported).not.toHaveBeenCalled();
    h.deps.peerReported.mockResolvedValue(true);
    expect(await h.call("nido:p2p-report", { pkHex: PK_A })).toEqual({ ok: true, already: true });
    expect(h.deps.openReportMail).toHaveBeenCalledTimes(1);
    const st = (await h.call("nido:p2p-state")) as { contacts: { reported: boolean }[] };
    expect(st.contacts[0].reported).toBe(true);
  });

  it("verificar pasa la clave al mensajero", async () => {
    const h = harness();
    expect(await h.call("nido:p2p-verify", { pkHex: PK_A, verified: true })).toEqual({ ok: true });
    expect(h.m.setContactVerified).toHaveBeenCalledWith(PK_A, true);
  });
});

describe("nidoMessaging · ciclo con la bóveda", () => {
  it("al desbloquear con condiciones aceptadas, el enlace arranca y se re-llama a los conocidos", async () => {
    const h = harness();
    await h.nm.onUnlocked();
    expect(h.m.startLink).toHaveBeenCalledOnce();
    expect(h.deps.reconnectKnownOnce).toHaveBeenCalledOnce();
  });

  it("el enlace espera la carga de los interruptores (F1 B-9)", async () => {
    const h = harness();
    await h.nm.onUnlocked();
    expect(h.order).toEqual(["flags", "link"]);
  });

  it("al desbloquear sin condiciones no arranca nada", async () => {
    const h = harness({ terms: false });
    await h.nm.onUnlocked();
    expect(h.m.startLink).not.toHaveBeenCalled();
  });

  it("al bloquear se descarta el mensajero en el mismo tick y la foto queda limpia", async () => {
    const h = harness();
    await h.nm.onUnlocked();
    h.lock();
    void h.nm.onLocked();
    // Síncrono: el principal suelta la sesión justo después.
    expect(h.deps.shutdownMessenger).toHaveBeenCalledOnce();
    const st = (await h.call("nido:p2p-state")) as { linking: boolean };
    expect(st.linking).toBe(false);
  });

  it("un arranque en vuelo que termina tras el bloqueo no se asienta", async () => {
    const h = harness();
    let release!: () => void;
    h.deps.beforeStart.mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          release = r;
        }),
    );
    const up = h.nm.onUnlocked();
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    h.lock();
    void h.nm.onLocked();
    release();
    await up;
    expect(h.m.startLink).not.toHaveBeenCalled();
    const st = (await h.call("nido:p2p-state")) as { linking: boolean };
    expect(st.linking).toBe(false);
  });

  it("un fallo al arrancar el enlace queda en la foto, sin romper el desbloqueo", async () => {
    const h = harness();
    h.m.startLink.mockRejectedValueOnce(new Error("puerto ocupado"));
    await expect(h.nm.onUnlocked()).resolves.toBeUndefined();
    const st = (await h.call("nido:p2p-state")) as { linking: boolean; linkError: string };
    expect(st.linking).toBe(false);
    expect(st.linkError).toBe('[nido.errors.generic {"detail":"puerto ocupado"}]');
  });

  it("un mensaje nuevo avisa al panel y pide el aviso en segundo plano", () => {
    const h = harness();
    const fn = h.notifier();
    expect(fn).toBeTypeOf("function");
    fn!();
    expect(h.events).toContainEqual({ kind: "changed" });
    expect(h.deps.notifyIfBackground).toHaveBeenCalledOnce();
  });
});
