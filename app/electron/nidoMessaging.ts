/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * nidoMessaging.ts: los canales de Mensajes NIDO de la carcasa de PC.
 *
 * El mensajero es el mismo del móvil (src/p2p/messenger.ts, a través del
 * singleton de src/services/nidoMessenger.ts) y viaja por la Wi-Fi local
 * (src/p2p/lan/). Aquí solo vive lo que es de la carcasa:
 *
 * - Los canales nido:p2p-* que usa el panel NIDO del renderizador.
 * - El arranque del enlace al desbloquear la bóveda, si la persona ya aceptó
 *   las condiciones (como el móvil al abrir la app), y la reconexión una vez
 *   por proceso con los contactos ya conocidos.
 * - La parada al bloquear: las claves P2P están selladas con la DEK de la
 *   bóveda, así que sin bóveda no hay mensajero. La instancia se descarta
 *   entera y la siguiente nace al desbloquear.
 * - El aviso genérico de mensaje nuevo cuando la ventana no tiene el foco
 *   (sin remitente ni texto, como el móvil).
 *
 * Todo depende de lo inyectado (deps), para que las baterías lo prueben sin
 * Electron ni red.
 */

import type { P2PContact, P2PStoredMessage } from "../../src/p2p/store.js";
import { P2PIdentityKeyLossError } from "../../src/p2p/store.js";
import type { NidoMessenger } from "../../src/p2p/messenger.js";
import { describeP2PError } from "../../src/p2p/p2pErrorText.js";
import { buildPeerReportMailto } from "../../src/p2p/reportPeer.js";

export const NIDO_P2P_CHANNELS = [
  "nido:p2p-state",
  "nido:p2p-accept-terms",
  "nido:p2p-link-start",
  "nido:p2p-link-stop",
  "nido:p2p-pair",
  "nido:p2p-verify",
  "nido:p2p-conversation",
  "nido:p2p-send",
  "nido:p2p-connect",
  "nido:p2p-block",
  "nido:p2p-delete",
  "nido:p2p-report",
  "nido:p2p-recover-identity",
] as const;

/** Lecturas sin gesto detrás: no rearman el bloqueo por inactividad. */
export const NIDO_P2P_QUIET_CHANNELS: readonly string[] = ["nido:p2p-state", "nido:p2p-conversation"];

/** El evento que la carcasa empuja al renderizador. */
export const NIDO_P2P_EVENT = "nido:p2p-event";

export type NidoP2PEvent =
  | { kind: "peer-found"; pkHex: string; alias: string }
  | { kind: "peer-lost"; pkHex: string }
  | { kind: "message"; pkHex: string }
  | { kind: "error"; message: string }
  | { kind: "info"; message: string }
  | { kind: "changed" };

export interface NidoMessagingDeps {
  handle(channel: string, fn: (event: unknown, args: never) => Promise<unknown> | unknown): void;
  /** ¿Hay sesión de bóveda abierta? Sin ella no hay claves ni base. */
  unlocked(): boolean;
  messenger(): NidoMessenger;
  /** Descarta la instancia viva (al bloquear); la siguiente nace al pedirla. */
  shutdownMessenger(): Promise<void>;
  termsAccepted(): Promise<boolean>;
  acceptTerms(): Promise<void>;
  conversation(pkHex: string): Promise<P2PStoredMessage[]>;
  knownAddresses(): Promise<Map<string, string>>;
  reconnectKnownOnce(deps: {
    getKnownMacs(): Promise<Map<string, string>>;
    connectedPeers(): string[];
    shouldDialPeer(pkHex: string): Promise<boolean>;
    connectPeer(alias: string, opts?: { targetPkHex?: string }): Promise<{ pkHex: string }>;
    disconnectPeer(pkHex: string): Promise<void>;
    onReconnected?(pkHex: string): void;
  }): Promise<string[]>;
  /** Empuja un evento a la ventana. */
  emit(event: NidoP2PEvent): void;
  /** Avisa de un mensaje nuevo si la ventana no tiene el foco. */
  notifyIfBackground(): void;
  setBackgroundNotifier(fn: (() => void) | null): void;
  /**
   * Se espera antes de arrancar el enlace: la carga de los interruptores
   * (src/config/featureFlags.ts). Un saludo lee p2p.ratchetV5 y
   * p2p.privateHelloOnly de forma síncrona, así que el primer enlace no
   * puede salir con los valores de fábrica si la persona cambió alguno
   * (F1 B-9 del móvil).
   */
  beforeStart(): Promise<void>;
  /** La letra del idioma de la persona por clave («nido.errors.connection»). */
  t(key: string, vars?: Record<string, string>): string;
  /** Bloquear o desbloquear (src/p2p/store.ts setContactBlocked, como el móvil). */
  setBlocked(pkHex: string, blocked: boolean): Promise<boolean>;
  /**
   * Auditoría 2026-12-15 (PA20, paridad con el móvil): denunciar a un
   * contacto. Abrir el correo con el borrador (lanza si no hay app de
   * correo), guardar la marca local (src/p2p/store.ts savePeerReport) y
   * leerla, más el idioma de la persona y la versión de la app.
   */
  openReportMail(url: string): Promise<void>;
  markPeerReported(pkHex: string): Promise<void>;
  peerReported(pkHex: string): Promise<boolean>;
  reportLang(): string;
  appVersion(): string;
}

export interface NidoContactDto {
  pkHex: string;
  name: string;
  verified: boolean;
  blocked: boolean;
  fingerprint: string;
  online: boolean;
  /** Ya denunciado en este equipo (PA20). */
  reported: boolean;
  /**
   * v5: el contacto tiene clave por mensaje y ML-KEM, pero esta conexión no la
   * usa; los mensajes esperan. chain: no reconoció la clave de la anterior.
   * pqFailed: no probó la clave poscuántica de su QR y se cortó. pqWaiting: su
   * QR la trae, pero él la tiene apagada; los mensajes esperan.
   */
  warning: "v5" | "chain" | "pqFailed" | "pqWaiting" | null;
  /** Esta conexión comprobó la firma poscuántica de la clave de su QR. */
  pqChecked: boolean;
}

export interface NidoStateDto {
  ok: true;
  unlocked: boolean;
  termsAccepted: boolean;
  linking: boolean;
  linkError: string | null;
  notice: string | null;
  /**
   * S3 en la capa de la app: la identidad durable existe pero su clave
   * se perdió (o la pareja no casa tras restaurar un respaldo de otro
   * aparato). El panel enseña la tarjeta de recuperación en vez de la
   * sección muerta; sin esto, state() rechazaba y el panel tragaba el
   * rechazo para siempre.
   */
  identityKeyLost: boolean;
  identity: { fingerprint: string; code: string } | null;
  contacts: NidoContactDto[];
  nearby: string[];
}

interface PairArgs {
  code?: unknown;
  disambiguation?: unknown;
  newName?: unknown;
  replaceTargets?: unknown;
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Solo alias que el transporte sabe marcar: «LAN:ip:puerto», con o sin nombre delante. */
const LAN_ALIAS_RE = /LAN:\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}/i;

export function createNidoMessaging(deps: NidoMessagingDeps) {
  /**
   * Como la pantalla del móvil: los errores del transporte y del mensajero
   * se enseñan con la letra de nido.errors.* en el idioma de la persona.
   * Con `keepUnknown`, un mensaje que no casa con ninguna regla se enseña
   * tal cual (las validaciones del emparejamiento ya hablan claro) en vez
   * de la frase genérica de conexión.
   */
  function userError(e: unknown, keepUnknown = false): string {
    const d = describeP2PError(e);
    if (d.key === "nido.errors.generic" && keepUnknown) return errText(e);
    return deps.t(d.key, d.vars);
  }

  let linking = false;
  let linkError: string | null = null;
  let notice: string | null = null;
  const online = new Set<string>();
  const nearby: string[] = [];
  let starting: Promise<void> | null = null;
  /** Sube en cada bloqueo: un arranque en vuelo de antes no se asienta. */
  let epoch = 0;

  function resetRuntime(): void {
    linking = false;
    linkError = null;
    notice = null;
    online.clear();
    nearby.length = 0;
  }

  async function startLink(): Promise<void> {
    if (!deps.unlocked() || linking) return;
    if (starting) return starting;
    const mine = epoch;
    starting = (async () => {
      try {
        await deps.beforeStart();
        if (mine !== epoch || !deps.unlocked()) return;
        const m = deps.messenger();
        await m.startLink({
          onPeerFound: (p) => {
            if (p.pkHex) {
              online.add(p.pkHex.toLowerCase());
              deps.emit({ kind: "peer-found", pkHex: p.pkHex.toLowerCase(), alias: p.alias });
            } else if (!nearby.includes(p.alias)) {
              nearby.push(p.alias);
              deps.emit({ kind: "peer-found", pkHex: "", alias: p.alias });
            }
          },
          onPeerLost: (pkHex) => {
            online.delete(pkHex.toLowerCase());
            const i = nearby.indexOf(pkHex);
            if (i >= 0) nearby.splice(i, 1);
            deps.emit({ kind: "peer-lost", pkHex: pkHex.toLowerCase() });
          },
          onError: (msg) => {
            linkError = userError(msg);
            deps.emit({ kind: "error", message: linkError });
          },
          onInfo: (msg) => {
            notice = msg;
            deps.emit({ kind: "info", message: msg });
          },
        });
        if (mine !== epoch) return;
        linking = true;
        linkError = null;
        for (const pk of m.connectedPeers()) online.add(pk.toLowerCase());
        // Como el móvil tras un reinicio: una vez por proceso, re-llamar a
        // los contactos con los que ya hubo saludo, en segundo plano.
        void deps
          .reconnectKnownOnce({
            getKnownMacs: () => deps.knownAddresses(),
            connectedPeers: () => m.connectedPeers(),
            shouldDialPeer: (pk) => m.shouldDialPeer(pk),
            connectPeer: (alias, opts) => m.connectPeer(alias, opts),
            disconnectPeer: (pk) => m.disconnectPeer(pk),
            onReconnected: (pk) => {
              online.add(pk.toLowerCase());
              deps.emit({ kind: "changed" });
            },
          })
          .catch(() => undefined);
      } catch (e) {
        if (mine !== epoch) return;
        linking = false;
        linkError = userError(e);
      } finally {
        if (mine === epoch) starting = null;
      }
    })();
    return starting;
  }

  async function stopLink(): Promise<void> {
    if (!linking) return;
    linking = false;
    online.clear();
    nearby.length = 0;
    await deps
      .messenger()
      .stopLink()
      .catch(() => undefined);
  }

  /** Lo más grave primero: una clave del QR que no se pudo probar cortó la conexión. */
  async function warningFor(m: NidoMessenger, pkHex: string): Promise<NidoContactDto["warning"]> {
    const pq = m.pqStatus(pkHex);
    if (pq === "failed") return "pqFailed";
    if (pq === "waiting") return "pqWaiting";
    if (await m.sessionV5Warning(pkHex)) return "v5";
    return (await m.chainAlert(pkHex)) ? "chain" : null;
  }

  async function contactsDto(m: NidoMessenger): Promise<NidoContactDto[]> {
    const rows: P2PContact[] = await m.contacts();
    return Promise.all(
      rows.map(async (c) => ({
        pkHex: c.pkHex.toLowerCase(),
        name: c.name,
        verified: c.verified,
        blocked: c.blockedAt != null,
        fingerprint: m.contactFingerprint(c),
        online: online.has(c.pkHex.toLowerCase()),
        reported: await deps.peerReported(c.pkHex).catch(() => false),
        warning: await warningFor(m, c.pkHex),
        pqChecked: m.pqStatus(c.pkHex) === "verified",
      })),
    );
  }

  async function state(): Promise<NidoStateDto> {
    const base: NidoStateDto = {
      ok: true,
      unlocked: deps.unlocked(),
      termsAccepted: false,
      linking,
      linkError,
      notice,
      identityKeyLost: false,
      identity: null,
      contacts: [],
      nearby: [...nearby],
    };
    if (!base.unlocked) return base;
    base.termsAccepted = await deps.termsAccepted();
    if (!base.termsAccepted) return base;
    const m = deps.messenger();
    try {
      const { fingerprint } = await m.ensureIdentity();
      base.identity = { fingerprint, code: await m.myPairingCode() };
    } catch (e) {
      if (e instanceof P2PIdentityKeyLossError) {
        // La ruta de recuperación que el error promete: el panel la
        // ofrece por nido:p2p-recover-identity. Los contactos se quedan
        // fuera de la foto: sin identidad no hay nada que hacer con
        // ellos hasta recuperar.
        base.identityKeyLost = true;
        return base;
      }
      throw e;
    }
    base.contacts = await contactsDto(m);
    return base;
  }

  function install(): void {
    deps.setBackgroundNotifier(() => {
      deps.emit({ kind: "changed" });
      deps.notifyIfBackground();
    });

    deps.handle("nido:p2p-state", () => state());
    installContactActions();

    deps.handle("nido:p2p-accept-terms", async () => {
      if (!deps.unlocked()) return { ok: false, reason: "locked" };
      await deps.acceptTerms();
      await startLink();
      return state();
    });

    // Canal y manejador en la misma línea: así lo lee el censo de canales.
    deps.handle("nido:p2p-recover-identity", async (_e, args: { confirmed?: unknown }) => {
      if (!deps.unlocked()) return { ok: false, reason: "locked" };
      // La doble confirmación vive en la tarjeta del panel; el núcleo la
      // exige otra vez (recoverP2PIdentityAfterKeyLoss lanza sin ella).
      // Sin confirmed === true aquí no se llama a nada.
      if (args?.confirmed !== true) return { ok: false, reason: "confirmation-required" };
      try {
        await deps.messenger().recoverP2PIdentityAfterKeyLoss(true);
      } catch (e) {
        return { ok: false, reason: "error", error: userError(e) };
      }
      deps.emit({ kind: "changed" });
      return state();
    });

    deps.handle("nido:p2p-link-start", async () => {
      if (!deps.unlocked()) return { ok: false, reason: "locked" };
      if (!(await deps.termsAccepted())) return { ok: false, reason: "terms" };
      await startLink();
      return state();
    });

    deps.handle("nido:p2p-link-stop", async () => {
      await stopLink();
      return state();
    });

    // Canal y manejador en la misma línea: así lo lee el censo de canales.
    deps.handle("nido:p2p-pair", async (_e, args: PairArgs) => {
      if (!deps.unlocked()) return { ok: false, reason: "locked" };
      const code = typeof args?.code === "string" ? args.code.trim() : "";
      if (!code) return { ok: false, reason: "empty" };
      const choice = args?.disambiguation;
      const disambiguation =
        choice === "replace" || choice === "different_person" || choice === "cancel" ? choice : undefined;
      if (choice !== undefined && disambiguation === undefined) return { ok: false, reason: "invalid-choice" };
      // F-PC71: el reemplazo retira exactamente las identidades que la
      // persona vio en la pregunta; el renderizador devuelve esas claves.
      const replaceTargets = Array.isArray(args?.replaceTargets)
        ? args.replaceTargets.filter((x): x is string => typeof x === "string" && /^[0-9a-f]{64}$/i.test(x))
        : [];
      if (disambiguation === "replace" && replaceTargets.length === 0) {
        return { ok: false, reason: "error", error: "replace-without-targets" };
      }
      const m = deps.messenger();
      try {
        const contact = await m.pairWith(
          code,
          disambiguation
            ? {
                disambiguation,
                newName: typeof args?.newName === "string" ? args.newName : undefined,
                replaceTargets: disambiguation === "replace" ? replaceTargets : undefined,
              }
            : undefined,
        );
        if (!contact) return { ok: true, cancelled: true };
        deps.emit({ kind: "changed" });
        return { ok: true, contact: { pkHex: contact.pkHex.toLowerCase(), name: contact.name } };
      } catch (e) {
        const name = e instanceof Error ? e.name : "";
        if (name === "PairingDisambiguationRequiredError") {
          const cands = (e as Error & { candidates?: P2PContact[] }).candidates ?? [];
          return {
            ok: false,
            reason: "disambiguation",
            candidates: cands.map((c) => ({
              pkHex: c.pkHex.toLowerCase(),
              name: c.name,
              fingerprint: m.contactFingerprint(c),
            })),
          };
        }
        return { ok: false, reason: "error", error: userError(e, true) };
      }
    });

    deps.handle("nido:p2p-verify", async (_e, args: { pkHex?: unknown; verified?: unknown }) => {
      if (!deps.unlocked()) return { ok: false, reason: "locked" };
      const pkHex = typeof args?.pkHex === "string" ? args.pkHex : "";
      if (!/^[0-9a-f]{64}$/i.test(pkHex)) return { ok: false, reason: "invalid" };
      const ok = await deps.messenger().setContactVerified(pkHex, args?.verified !== false);
      deps.emit({ kind: "changed" });
      return { ok };
    });

    deps.handle("nido:p2p-conversation", async (_e, args: { pkHex?: unknown }) => {
      if (!deps.unlocked()) return { ok: false, reason: "locked" };
      const pkHex = typeof args?.pkHex === "string" ? args.pkHex : "";
      if (!/^[0-9a-f]{64}$/i.test(pkHex)) return { ok: false, reason: "invalid" };
      const messages = await deps.conversation(pkHex);
      await deps
        .messenger()
        .markConversationSeen(pkHex)
        .catch(() => 0);
      return {
        ok: true,
        messages: messages
          .filter((x) => x.type === "chat")
          .map((x) => ({ id: x.id, dir: x.dir, text: x.text, status: x.status, ts: x.ts })),
      };
    });

    deps.handle("nido:p2p-send", async (_e, args: { pkHex?: unknown; text?: unknown }) => {
      if (!deps.unlocked()) return { ok: false, reason: "locked" };
      const pkHex = typeof args?.pkHex === "string" ? args.pkHex.toLowerCase() : "";
      const text = typeof args?.text === "string" ? args.text : "";
      const m = deps.messenger();
      const contact = (await m.contacts()).find((c) => c.pkHex.toLowerCase() === pkHex);
      if (!contact) return { ok: false, reason: "no-contact" };
      try {
        const r = await m.sendChat(contact.name, text);
        deps.emit({ kind: "changed" });
        return { ok: true, id: r.id, queued: r.queued };
      } catch (e) {
        return { ok: false, reason: "error", error: userError(e) };
      }
    });

    deps.handle("nido:p2p-connect", async (_e, args: { alias?: unknown; targetPkHex?: unknown }) => {
      if (!deps.unlocked()) return { ok: false, reason: "locked" };
      const alias = typeof args?.alias === "string" ? args.alias : "";
      // Solo direcciones de la red local: el renderizador no puede pedir
      // que la carcasa llame a cualquier sitio.
      if (!LAN_ALIAS_RE.test(alias)) return { ok: false, reason: "invalid" };
      const target =
        typeof args?.targetPkHex === "string" && /^[0-9a-f]{64}$/i.test(args.targetPkHex)
          ? args.targetPkHex.toLowerCase()
          : undefined;
      try {
        const info = await deps.messenger().connectPeer(alias, target ? { targetPkHex: target } : undefined);
        online.add(info.pkHex.toLowerCase());
        deps.emit({ kind: "changed" });
        return { ok: true, pkHex: info.pkHex.toLowerCase() };
      } catch (e) {
        return { ok: false, reason: "error", error: userError(e) };
      }
    });
  }

  function installContactActions(): void {
    // Bloquear no borra la conversación: corta la llegada y el envío.
    deps.handle("nido:p2p-block", async (_e, args: { pkHex?: unknown; blocked?: unknown }) => {
      if (!deps.unlocked()) return { ok: false, reason: "locked" };
      const pkHex = typeof args?.pkHex === "string" ? args.pkHex : "";
      if (!/^[0-9a-f]{64}$/i.test(pkHex)) return { ok: false, reason: "invalid" };
      try {
        const ok = await deps.setBlocked(pkHex, args?.blocked !== false);
        deps.emit({ kind: "changed" });
        return { ok };
      } catch (e) {
        return { ok: false, reason: "error", error: userError(e) };
      }
    });

    // Auditoría 2026-12-15 (PA20, como el móvil): denunciar abre primero
    // el correo con un borrador sin mensajes (solo el nombre que la
    // persona le puso y el principio de la huella pública) y solo marca
    // la denuncia si el correo se abrió. NIDO no envía nada.
    deps.handle("nido:p2p-report", async (_e, args: { pkHex?: unknown }) => {
      if (!deps.unlocked()) return { ok: false, reason: "locked" };
      const pkHex = typeof args?.pkHex === "string" ? args.pkHex.toLowerCase() : "";
      if (!/^[0-9a-f]{64}$/.test(pkHex)) return { ok: false, reason: "invalid" };
      try {
        const contact = (await deps.messenger().contacts()).find((c) => c.pkHex.toLowerCase() === pkHex);
        if (!contact) return { ok: false, reason: "not-found" };
        if (await deps.peerReported(pkHex)) return { ok: true, already: true };
        const url = buildPeerReportMailto({
          contactName: contact.name,
          peerPkHex: pkHex,
          lang: deps.reportLang(),
          version: deps.appVersion(),
        });
        try {
          await deps.openReportMail(url);
        } catch {
          return { ok: false, reason: "no-mail" };
        }
        try {
          await deps.markPeerReported(pkHex);
        } catch {
          return { ok: false, reason: "mark-failed" };
        }
        deps.emit({ kind: "changed" });
        return { ok: true };
      } catch (e) {
        return { ok: false, reason: "error", error: userError(e) };
      }
    });

    // Eliminar borra el contacto y su conversación de este equipo.
    deps.handle("nido:p2p-delete", async (_e, args: { pkHex?: unknown }) => {
      if (!deps.unlocked()) return { ok: false, reason: "locked" };
      const pkHex = typeof args?.pkHex === "string" ? args.pkHex : "";
      if (!/^[0-9a-f]{64}$/i.test(pkHex)) return { ok: false, reason: "invalid" };
      try {
        await deps.messenger().removeContact(pkHex);
        online.delete(pkHex.toLowerCase());
        deps.emit({ kind: "changed" });
        return { ok: true };
      } catch (e) {
        return { ok: false, reason: "error", error: userError(e) };
      }
    });
  }

  /** Al desbloquear: si ya aceptó las condiciones, el enlace arranca solo. */
  async function onUnlocked(): Promise<void> {
    resetRuntime();
    try {
      if (await deps.termsAccepted()) await startLink();
    } catch {
      /* el panel enseña el estado; el desbloqueo no depende de esto */
    }
  }

  /**
   * Al bloquear: sin claves no hay mensajero; se descarta entero. La parte
   * de estado es síncrona (el principal suelta la sesión en el mismo tick
   * del bloqueo y no espera a la red); destroy() del mensajero detiene la
   * búsqueda y el transporte en vuelo.
   */
  function onLocked(): Promise<void> {
    epoch += 1;
    starting = null;
    resetRuntime();
    return deps.shutdownMessenger().catch(() => undefined);
  }

  return { install, onUnlocked, onLocked, state, startLink, stopLink };
}
