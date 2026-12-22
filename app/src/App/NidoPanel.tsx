/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * NidoPanel: la sección «NIDO» de la carcasa de PC, Mensajes NIDO de
 * verdad. Porte de la pantalla del móvil (src/ui/NidoScreen.tsx) con lo
 * que el PC tiene: el mismo mensajero, por la Wi-Fi local en vez de
 * Bluetooth.
 *
 * Condiciones, mi código con su huella, emparejar (con la pregunta de
 * identidad distinta: reemplazar retira justo las identidades que se
 * enseñaron, otra persona pide un nombre único), contactos con verificar,
 * bloquear y eliminar, NIDO cercanos con Conectar, y el chat.
 *
 * Todo pasa por los canales nido:p2p-* del principal; el panel no guarda
 * claves ni mensajes, solo los pinta. Las cadenas son las del móvil
 * (sección «nido») más las propias del PC (sección «pcNido»).
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../icons.tsx";
import { StatusPill } from "../kit/Chip.tsx";
import { Button } from "../kit/index.ts";

type Strings = Record<string, unknown>;

function lookup(s: Strings, section: string, key: string): string {
  const sec = s[section] as Record<string, unknown> | undefined;
  const v = sec?.[key];
  return typeof v === "string" ? v : key;
}

function fill(tpl: string, vars: Record<string, string | number>): string {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => String(vars[k] ?? ""));
}

export interface NidoContactRow {
  pkHex: string;
  name: string;
  verified: boolean;
  blocked: boolean;
  fingerprint: string;
  online: boolean;
  /** Ya denunciado en este equipo (PA20). */
  reported?: boolean;
  /** Ver NidoContactDto.warning (app/electron/nidoMessaging.ts). */
  warning?: "v5" | "chain" | "pqFailed" | "pqWaiting" | null;
  pqChecked?: boolean;
}

const WARNING_TEXT = { v5: "v5Missing", chain: "chainMissing", pqFailed: "pqFailed", pqWaiting: "pqWaiting" } as const;

export interface NidoPanelState {
  ok: boolean;
  reason?: string;
  unlocked?: boolean;
  termsAccepted?: boolean;
  linking?: boolean;
  linkError?: string | null;
  notice?: string | null;
  /** S3: la identidad durable perdió su clave; el panel enseña la recuperación. */
  identityKeyLost?: boolean;
  identity?: { fingerprint: string; code: string } | null;
  contacts?: NidoContactRow[];
  nearby?: string[];
}

export interface NidoChatRow {
  id: string;
  dir: string;
  text: string;
  status: string;
  ts: number;
}

interface PairCandidate {
  pkHex: string;
  name: string;
  fingerprint: string;
}

type Reply = { ok: boolean; reason?: string; error?: string } & Record<string, unknown>;

/** Lo que el panel usa del puente de la ventana (preload.ts). */
export interface NidoPanelBridge {
  p2pState(): Promise<NidoPanelState>;
  p2pAcceptTerms(): Promise<NidoPanelState | Reply>;
  p2pLinkStart(): Promise<NidoPanelState | Reply>;
  p2pLinkStop(): Promise<NidoPanelState | Reply>;
  p2pPair(args: {
    code: string;
    disambiguation?: "replace" | "different_person" | "cancel";
    newName?: string;
    replaceTargets?: string[];
  }): Promise<Reply>;
  p2pVerify(pkHex: string, verified: boolean): Promise<Reply>;
  p2pConversation(pkHex: string): Promise<{ ok: boolean; reason?: string; messages?: NidoChatRow[] }>;
  p2pSend(pkHex: string, text: string): Promise<Reply>;
  p2pConnect(alias: string): Promise<Reply>;
  p2pBlock(pkHex: string, blocked: boolean): Promise<Reply>;
  p2pDelete(pkHex: string): Promise<Reply>;
  p2pReport(pkHex: string): Promise<Reply & { already?: boolean }>;
  p2pRecoverIdentity(confirmed: boolean): Promise<NidoPanelState | Reply>;
  onP2PEvent(cb: (payload: unknown) => void): () => void;
  copyText(text: string): Promise<unknown>;
}

/**
 * N6 §10: icono de cada estado saliente, junto a su palabra. 'sent' usa
 * el reloj NEUTRO y nunca el check: el único check de éxito es el de
 * 'delivered' (y 'read', que es entregado y leído).
 */
export function statusIconName(status: string): "clock" | "check" | "warning" | null {
  switch (status) {
    case "queued":
    case "sent":
      return "clock";
    case "delivered":
    case "read":
      return "check";
    case "failed":
      return "warning";
    default:
      return null;
  }
}

/** El sufijo de estado de un mensaje enviado, con las cadenas del móvil. */
export function statusSuffixKey(status: string): string | null {
  switch (status) {
    case "queued":
      return "queuedSuffix";
    case "sent":
      return "sentSuffix";
    case "delivered":
    case "read":
      return "deliveredSuffix";
    case "failed":
      return "failedSuffix";
    default:
      return null;
  }
}

type Pending =
  | { kind: "verify"; contact: NidoContactRow }
  | { kind: "block"; contact: NidoContactRow }
  | { kind: "delete"; contact: NidoContactRow }
  | { kind: "report"; contact: NidoContactRow }
  | null;

export function NidoPanel({ strings, bridge }: { strings: Strings; bridge: NidoPanelBridge | undefined }) {
  const N = (k: string) => lookup(strings, "nido", k);
  const P = (k: string) => lookup(strings, "pcNido", k);
  const C = (k: string) => lookup(strings, "common", k);

  const [st, setSt] = useState<NidoPanelState | null>(null);
  // Aviso con icono opcional al lado (nunca un emoji dentro de la cadena).
  const [notice, setNoticeState] = useState<{ text: string; icon?: string } | null>(null);
  const setNotice = useCallback(
    (text: string | null, icon?: string) => setNoticeState(text === null ? null : { text, icon }),
    [],
  );
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [disamb, setDisamb] = useState<{ code: string; candidates: PairCandidate[] } | null>(null);
  const [askingName, setAskingName] = useState(false);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [newName, setNewName] = useState("");
  const [pending, setPending] = useState<Pending>(null);
  /** S3: la tarjeta de recuperación pide su confirmación en dos pasos. */
  const [confirmingKeyLost, setConfirmingKeyLost] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<NidoChatRow[]>([]);
  const [draft, setDraft] = useState("");
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selected;

  const refresh = useCallback(async () => {
    if (!bridge) return;
    try {
      setSt(await bridge.p2pState());
    } catch {
      /* el siguiente evento o gesto vuelve a pedir la foto */
    }
  }, [bridge]);

  const loadChat = useCallback(
    async (pkHex: string) => {
      if (!bridge) return;
      const r = await bridge.p2pConversation(pkHex).catch(() => null);
      if (r?.ok && selectedRef.current === pkHex) setMessages(r.messages ?? []);
    },
    [bridge],
  );

  useEffect(() => {
    void refresh();
    if (!bridge) return;
    const off = bridge.onP2PEvent((payload) => {
      const ev = payload as { kind?: string; message?: string };
      if (ev?.kind === "info" && typeof ev.message === "string") setNotice(ev.message);
      void refresh();
      const pk = selectedRef.current;
      if (pk) void loadChat(pk);
    });
    return off;
  }, [bridge, refresh, loadChat]);

  useEffect(() => {
    if (selected) void loadChat(selected);
    else setMessages([]);
  }, [selected, loadChat]);

  /** Una respuesta del principal que trae la foto nueva la asienta. */
  function adopt(r: NidoPanelState | Reply | null | undefined): void {
    if (r && (r as NidoPanelState).ok && "unlocked" in r) setSt(r as NidoPanelState);
    else void refresh();
  }

  function errorFor(r: Reply | null, key: string): string {
    if (r?.reason === "locked") return P("lockedBody");
    return fill(P(key), { error: (r?.error as string | undefined) ?? r?.reason ?? "?" });
  }

  async function run(fn: () => Promise<void>): Promise<void> {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  }

  function resetPairFlow(): void {
    setDisamb(null);
    setAskingName(false);
    setConfirmReplace(false);
    setNewName("");
  }

  async function pair(choice?: "replace" | "different_person" | "cancel"): Promise<void> {
    if (!bridge) return;
    const raw = disamb?.code ?? code.trim();
    if (!raw) return;
    const r = await bridge
      .p2pPair({
        code: raw,
        disambiguation: choice,
        newName: choice === "different_person" ? newName : undefined,
        // F-PC71: se retiran exactamente las identidades enseñadas.
        replaceTargets: choice === "replace" ? disamb?.candidates.map((c) => c.pkHex) : undefined,
      })
      .catch((e: unknown) => ({ ok: false, reason: "error", error: String(e) }) as Reply);
    if (r.ok && r.cancelled) {
      resetPairFlow();
      setNotice(N("pairCancelledNotice"));
      return;
    }
    if (r.ok) {
      const contact = r.contact as { name?: string } | undefined;
      resetPairFlow();
      setCode("");
      setNotice(fill(N("pairedNotice"), { name: contact?.name ?? "" }), "check");
      await refresh();
      return;
    }
    if (r.reason === "disambiguation") {
      const candidates = (r.candidates as PairCandidate[] | undefined) ?? [];
      setDisamb({ code: raw, candidates });
      setAskingName(false);
      setConfirmReplace(false);
      return;
    }
    // Un nombre repetido o inválido deja la pregunta abierta para corregirlo.
    setNotice(errorFor(r, "pairFailed"));
  }

  if (!bridge) return null;

  if (st && st.unlocked === false) {
    return (
      <Shell title={P("title")}>
        <div className="card">
          <p>{P("lockedBody")}</p>
        </div>
      </Shell>
    );
  }

  if (st && st.termsAccepted === false) {
    return (
      <Shell title={P("title")}>
        <div className="card">
          <h3>{N("termsTitle")}</h3>
          <p className="pre-line">{P("termsBody")}</p>
          <p className="muted">{P("firewallNote")}</p>
          <Button
            label={N("termsAccept")}
            icon="check"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const r = await bridge.p2pAcceptTerms().catch(() => null);
                if (!r || !r.ok) setNotice(N("termsSaveFailed"));
                adopt(r);
              })
            }
          />
          {notice ? (
            <p role="status" className="notice-row">
              {notice.icon ? <Icon name={notice.icon} size={16} /> : null}
              <span>{notice.text}</span>
            </p>
          ) : null}
        </div>
      </Shell>
    );
  }

  if (st && st.identityKeyLost) {
    return (
      <Shell title={P("title")}>
        <div className="card">
          <h3>{P("keyLostTitle")}</h3>
          <p>{P("keyLostBody")}</p>
          {confirmingKeyLost ? (
            <>
              <h4>{P("keyLostConfirmTitle")}</h4>
              <p>{P("keyLostConfirmBody")}</p>
              <Button
                label={P("keyLostConfirm")}
                icon="warning"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const r = await bridge.p2pRecoverIdentity(true).catch(() => null); // silencio-justificado: null cae en el aviso keyLostFailed de abajo
                    if (r && (r as NidoPanelState).ok && !(r as NidoPanelState).identityKeyLost) {
                      setConfirmingKeyLost(false);
                      adopt(r);
                      setNotice(P("keyLostDone"), "check");
                    } else {
                      setNotice(fill(P("keyLostFailed"), { error: (r as Reply | null)?.error ?? "?" }));
                    }
                  })
                }
              />
              <Button label={C("cancel")} variant="secondary" disabled={busy} onClick={() => setConfirmingKeyLost(false)} />
            </>
          ) : (
            <Button label={P("keyLostStart")} icon="warning" disabled={busy} onClick={() => setConfirmingKeyLost(true)} />
          )}
          {notice ? (
            <p role="status" className="notice-row">
              {notice.icon ? <Icon name={notice.icon} size={16} /> : null}
              <span>{notice.text}</span>
            </p>
          ) : null}
        </div>
      </Shell>
    );
  }

  const contacts = st?.contacts ?? [];
  const nearby = st?.nearby ?? [];
  const current = contacts.find((c) => c.pkHex === selected) ?? null;
  const first = disamb?.candidates[0];

  return (
    <Shell title={P("title")}>
      {notice ? (
        <div className="card" role="status">
          <p className="notice-row notice-flush">
            {notice.icon ? <Icon name={notice.icon} size={16} /> : null}
            <span>{notice.text}</span>
          </p>
        </div>
      ) : null}

      {current ? (
        <div className="card">
          <Button label={N("back")} icon="back" variant="tertiary" className="nido-back" onClick={() => setSelected(null)} />
          <h3>{fill(P("chatWith"), { name: current.name })}</h3>
          <p className="muted">
            {current.online ? N("online") : N("offlineQueued")}
            {current.verified ? N("verifiedSuffix") : N("unverifiedSuffix")}
            {current.blocked ? N("blockedSuffix") : ""}
            {current.online && current.pqChecked ? ` · ${N("pqActive")}` : ""}
          </p>
          {current.warning && (current.warning !== "v5" || current.online) ? (
            <p role="status">{fill(N(WARNING_TEXT[current.warning]), { name: current.name })}</p>
          ) : null}
          <div aria-live="polite">
            {messages.length === 0 ? (
              <p className="muted">{fill(P("chatEmpty"), { name: current.name })}</p>
            ) : (
              messages.map((m) => {
                const suffix = m.dir === "out" ? statusSuffixKey(m.status) : null;
                return (
                  <p key={m.id} className={m.dir === "out" ? "nido-bubble nido-bubble-out" : "nido-bubble nido-bubble-in"}>
                    {m.text}
                    {suffix ? (
                      <span className="muted msg-status">
                        {" · "}
                        {statusIconName(m.status) ? <Icon name={statusIconName(m.status)!} size={14} /> : null}
                        {N(suffix)}
                      </span>
                    ) : null}
                  </p>
                );
              })
            )}
          </div>
          <textarea
            className="field"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={N("messagePlaceholder")}
            aria-label={N("messagePlaceholder")}
            disabled={current.blocked}
          />
          <Button
            label={N("sendMessage")}
            icon="send"
            className="nido-send"
            disabled={busy || current.blocked || !draft.trim()}
            onClick={() =>
              void run(async () => {
                const r = await bridge.p2pSend(current.pkHex, draft).catch(
                  (e: unknown) => ({ ok: false, reason: "error", error: String(e) }) as Reply,
                );
                if (r.ok) {
                  setDraft("");
                  setNotice(r.queued ? N("queuedNotice") : N("sentNotice"), "clock");
                  await loadChat(current.pkHex);
                } else {
                  setNotice(errorFor(r, "sendFailed"));
                }
              })
            }
          />
        </div>
      ) : null}

      {!current ? (
        <>
          <div className="card">
            <h3>{fill(N("pairedCount"), { count: contacts.length })}</h3>
            {contacts.length === 0 ? (
              <>
                <p>
                  <strong>{N("noContactsTitle")}</strong>
                </p>
                <p className="muted">{P("selectContact")}</p>
              </>
            ) : (
              contacts.map((c) => (
                <div className="row-line" key={c.pkHex}>
                  <span className="nido-contact">
                    <Button label={c.name} icon="chat" variant="tertiary" onClick={() => setSelected(c.pkHex)} />
                    <span className="muted">
                      {c.online ? N("online") : N("offline")}
                      {c.verified ? N("verifiedSuffix") : N("unverifiedSuffix")}
                      {c.blocked ? N("blockedSuffix") : ""}
                    </span>
                  </span>
                  <span className="nido-actions">
                    {!c.verified ? (
                      <Button
                        label={N("verify")}
                        icon="security"
                        variant="secondary"
                        ariaLabel={fill(N("verifyContact"), { name: c.name })}
                        onClick={() => setPending({ kind: "verify", contact: c })}
                      />
                    ) : null}
                    <Button
                      label={N(c.blocked ? "unblock" : "block")}
                      icon="lock"
                      variant="secondary"
                      ariaLabel={fill(N(c.blocked ? "unblockContact" : "blockContact"), { name: c.name })}
                      onClick={() => setPending({ kind: "block", contact: c })}
                    />
                    {/* PA20 (paridad con el móvil): denunciar al contacto. */}
                    <Button
                      label={N(c.reported ? "reportDone" : "report")}
                      icon="warning"
                      variant="secondary"
                      ariaLabel={fill(N("reportContact"), { name: c.name })}
                      onClick={() => {
                        if (c.reported) {
                          setNotice(fill(N("reportedAlready"), { name: c.name }));
                          return;
                        }
                        setPending({ kind: "report", contact: c });
                      }}
                    />
                    <Button
                      label={P("delete")}
                      icon="delete"
                      variant="tertiary"
                      className="nido-delete"
                      ariaLabel={fill(N("deleteContactLabel"), { name: c.name })}
                      onClick={() => setPending({ kind: "delete", contact: c })}
                    />
                  </span>
                </div>
              ))
            )}
            {pending ? (
              <PendingDialog
                pending={pending}
                mine={st?.identity?.fingerprint ?? ""}
                busy={busy}
                N={N}
                P={P}
                C={C}
                onCancel={() => setPending(null)}
                onConfirm={() =>
                  void run(async () => {
                    const p = pending;
                    setPending(null);
                    if (p.kind === "verify") {
                      const r = await bridge.p2pVerify(p.contact.pkHex, true).catch(() => null);
                      setNotice(
                        r?.ok ? fill(N("verifiedNotice"), { name: p.contact.name }) : N("verifyFailed"),
                        r?.ok ? "check" : "warning",
                      );
                    } else if (p.kind === "block") {
                      const blocking = !p.contact.blocked;
                      const r = await bridge.p2pBlock(p.contact.pkHex, blocking).catch(() => null);
                      setNotice(
                        r?.ok
                          ? fill(N(blocking ? "blocked" : "unblocked"), { name: p.contact.name })
                          : N("blockFailed"),
                      );
                    } else if (p.kind === "report") {
                      const r = await bridge.p2pReport(p.contact.pkHex).catch(() => null); // silencio-justificado: null cae en el aviso reportFailed de abajo
                      if (r?.ok && r.already) setNotice(fill(N("reportedAlready"), { name: p.contact.name }));
                      else if (r?.ok) setNotice(N("reported"), "check");
                      else if (r?.reason === "no-mail") setNotice(N("reportNoMail"), "warning");
                      else setNotice(N("reportFailed"), "warning");
                    } else {
                      const r = await bridge.p2pDelete(p.contact.pkHex).catch(() => null);
                      setNotice(
                        r?.ok
                          ? fill(N("contactDeleted"), { name: p.contact.name })
                          : N("deleteContactFailed"),
                      );
                    }
                    await refresh();
                  })
                }
              />
            ) : null}
          </div>

          <div className="card">
            <h3>{N("myCodeTitle")}</h3>
            <p className="muted">{P("myCodeBody")}</p>
            {st?.identity ? (
              <>
                <p className="nido-code">{st.identity.code}</p>
                <p>
                  {P("fingerprintLabel")}{" "}
                  <strong className="nido-fingerprint">{st.identity.fingerprint}</strong>
                </p>
                <Button
                  label={N("copyCode")}
                  icon="copy"
                  variant="secondary"
                  onClick={() =>
                    void bridge.copyText(st.identity!.code).then(() =>
                      setNotice(fill(N("copiedNotice"), { label: N("codeLabel") }), "check"),
                    )
                  }
                />
              </>
            ) : null}
          </div>

          <div className="card">
            <h3>{N("pairTitle")}</h3>
            <p className="muted">{P("pairBody")}</p>
            {!disamb ? (
              <>
                <input
                  className="field"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder={N("pairPlaceholder")}
                  aria-label={N("pairTitle")}
                />
                <Button label={N("pairButton")} icon="pairing" disabled={busy || !code.trim()} onClick={() => void run(() => pair())} />
              </>
            ) : (
              <div role="dialog" aria-label={N("pairDisambiguationTitle")}>
                <h3>{N("pairDisambiguationTitle")}</h3>
                <p>
                  {fill(P("pairDisambiguationBody"), {
                    name: first?.name ?? "",
                    fingerprint: first?.fingerprint ?? "",
                  })}
                </p>
                {confirmReplace ? (
                  <>
                    <p>
                      <strong>{N("pairReplaceConfirmTitle")}</strong>
                    </p>
                    <p>{N("pairReplaceConfirmMessage")}</p>
                    <div className="nido-actions">
                      <Button label={N("pairReplaceAction")} icon="swap" variant="danger" disabled={busy} onClick={() => void run(() => pair("replace"))} />
                      <Button label={C("cancel")} variant="secondary" onClick={() => setConfirmReplace(false)} />
                    </div>
                  </>
                ) : askingName ? (
                  <>
                    <input
                      className="field"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder={N("pairNewNamePlaceholder")}
                      aria-label={N("pairNewNameLabel")}
                      maxLength={40}
                    />
                    <div className="nido-actions">
                      <Button
                        label={N("pairButton")}
                        icon="pairing"
                        disabled={busy || !newName.trim()}
                        onClick={() => void run(() => pair("different_person"))}
                      />
                      <Button label={C("cancel")} variant="secondary" onClick={() => setAskingName(false)} />
                    </div>
                  </>
                ) : (
                  <div className="nido-actions">
                    <Button label={N("pairReplaceAction")} icon="swap" variant="secondary" onClick={() => setConfirmReplace(true)} />
                    <Button label={N("pairDifferentPersonAction")} icon="user" variant="secondary" onClick={() => setAskingName(true)} />
                    <Button label={C("cancel")} variant="tertiary" disabled={busy} onClick={() => void run(() => pair("cancel"))} />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="card">
            <h3>{N("nearbyTitle")}</h3>
            <p>
              <StatusPill
                label={st?.linking ? N("linkActive") : N("linkStopped")}
                tone={st?.linking ? "ok" : "neutral"}
                icon="link"
              />
            </p>
            {st?.linkError ? <p role="alert">{fill(P("linkFailed"), { error: st.linkError })}</p> : null}
            {st?.notice ? <p className="muted">{st.notice}</p> : null}
            <p className="muted">{P("nearbyBody")}</p>
            {st?.linking ? (
              nearby.length === 0 ? (
                <p className="muted">{P("searching")}</p>
              ) : (
                nearby.map((alias) => (
                  <div className="row-line" key={alias}>
                    <span>{alias}</span>
                    <Button
                      label={N("connect")}
                      icon="link"
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          setNotice(N("connecting"));
                          const r = await bridge.p2pConnect(alias).catch(
                            (e: unknown) => ({ ok: false, reason: "error", error: String(e) }) as Reply,
                          );
                          setNotice(
                            r.ok ? fill(N("connectedNotice"), { alias }) : errorFor(r, "connectFailed"),
                            r.ok ? "check" : "warning",
                          );
                          await refresh();
                        })
                      }
                    />
                  </div>
                ))
              )
            ) : null}
            <Button
              label={st?.linking ? P("linkStop") : P("linkStart")}
              icon={st?.linking ? "stop" : "link"}
              variant="secondary"
              className="nido-link-toggle"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const r = st?.linking ? await bridge.p2pLinkStop() : await bridge.p2pLinkStart();
                  adopt(r);
                })
              }
            />
            <p className="muted">{P("firewallNote")}</p>
          </div>

          <div className="card">
            <h3>{N("howItWorksTitle")}</h3>
            <p>{P("howItWorksBody")}</p>
            <h3>{N("privacyTitle")}</h3>
            <p>{P("privacyBody")}</p>
          </div>
        </>
      ) : null}
    </Shell>
  );
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="card">
          <h2>
            <Icon name="pairing" size={24} /> {title}
          </h2>
        </div>
        {children}
      </div>
    </div>
  );
}

function PendingDialog({
  pending,
  mine,
  busy,
  N,
  P,
  C,
  onCancel,
  onConfirm,
}: {
  pending: NonNullable<Pending>;
  mine: string;
  busy: boolean;
  N: (k: string) => string;
  P: (k: string) => string;
  C: (k: string) => string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const name = pending.contact.name;
  let title: string;
  let body: string;
  let confirm: string;
  let danger = false;
  if (pending.kind === "verify") {
    title = fill(N("verifyTitle"), { name });
    body = fill(N("verifyBody"), { name, theirs: pending.contact.fingerprint, mine });
    confirm = N("verifyConfirm");
  } else if (pending.kind === "block") {
    const blocking = !pending.contact.blocked;
    title = fill(N(blocking ? "blockTitle" : "unblockTitle"), { name });
    body = N(blocking ? "blockConfirm" : "unblockConfirm");
    confirm = N(blocking ? "block" : "unblock");
    danger = blocking;
  } else if (pending.kind === "report") {
    title = fill(N("reportTitle"), { name });
    body = N("reportConfirm");
    confirm = N("report");
  } else {
    title = fill(N("deleteContactTitle"), { name });
    body = N("deleteContactConfirm");
    confirm = P("delete");
    danger = true;
  }
  return (
    <div role="dialog" aria-label={title} className="card">
      <h3>{title}</h3>
      <p className="pre-line">{body}</p>
      <div className="nido-actions">
        <Button label={confirm} variant={danger ? "danger" : "primary"} disabled={busy} onClick={onConfirm} />
        <Button label={C("cancel")} variant="secondary" onClick={onCancel} />
      </div>
    </div>
  );
}
