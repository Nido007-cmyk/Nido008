/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La tarjeta de la API local en Ajustes (pestaña de seguridad): el
 * interruptor (apagado por defecto), el puerto, la dirección que se pega
 * en la otra app y la clave (oculta hasta que se pide, con copiar y
 * cambiar). Lo que enseña sale de la foto real de la carcasa
 * (nido:local-api-state): «escuchando» solo si el servidor escucha, y
 * un puerto ocupado se dice como tal (R7).
 */
import { useCallback, useEffect, useState } from "react";
import { type Strings, fill, lookup } from "./appShared.tsx";
import { type LocalApiState } from "./appTypes.ts";
import { Button } from "../kit/index.ts";

export function LocalApiCard({ s }: { s: Strings }) {
  const L = (k: string) => lookup(s, "pcLocalApi", k);
  const [st, setSt] = useState<LocalApiState | null>(null);
  const [portText, setPortText] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const take = useCallback((r: LocalApiState | { ok: false; reason: string }) => {
    if (r.ok) {
      setSt(r);
      setPortText(String(r.port));
      setNote(null);
    } else {
      setNote(r.reason === "invalid-port" ? L("portInvalid") : r.reason === "locked" ? L("lockedNote") : r.reason === "read-failed" ? L("readFailed") : L("saveFailed"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s]);

  useEffect(() => {
    void window.nido.localApiState().then(take).catch(() => setNote(L("readFailed")));
  }, [take]);

  const run = async (p: Promise<LocalApiState | { ok: false; reason: string }>) => {
    setBusy(true);
    try {
      take(await p);
    } catch {
      setNote(L("saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  if (!st) return null;
  const port = Number(portText);
  const portValid = Number.isInteger(port) && port >= 1024 && port <= 65535;
  const status = st.running
    ? fill(L("statusOn"), { url: st.baseUrl })
    : st.error === "port-in-use"
      ? fill(L("statusPortInUse"), { port: st.port })
      : st.error === "start-failed"
        ? L("statusFailed")
        : L("statusOff");

  return (
    <>
      <h3>{L("title")}</h3>
      <p>{L("body")}</p>
      <p className="muted">{L("warning")}</p>
      <label className="row-line">
        <span>{L("toggle")}</span>
        <input
          type="checkbox"
          checked={st.enabled}
          disabled={busy || !st.unlocked}
          onChange={(e) => void run(window.nido.localApiSet({ enabled: e.target.checked }))}
        />
      </label>
      <p role="status">{status}</p>
      <label className="row-line">
        <span>{L("portLabel")}</span>
        <input
          type="number"
          min={1024}
          max={65535}
          value={portText}
          aria-invalid={!portValid}
          onChange={(e) => setPortText(e.target.value)}
        />
      </label>
      <div className="card-actions">
        <Button
          label={L("portSave")}
          variant="secondary"
          disabled={busy || !portValid || port === st.port || !st.unlocked}
          onClick={() => void run(window.nido.localApiSet({ port }))}
        />
      </div>
      {!portValid && <p className="muted">{L("portInvalid")}</p>}
      {st.key && (
        <>
          <span className="section-label">{L("addressLabel")}</span>
          <div className="row-line">
            <code>{st.baseUrl}</code>
            <Button label={L("copy")} icon="copy" variant="secondary" onClick={() => void window.nido.copyText(st.baseUrl)} />
          </div>
          <span className="section-label">{L("keyLabel")}</span>
          <div className="row-line">
            <code>{showKey ? st.key : "•".repeat(16)}</code>
            <Button
              label={showKey ? L("keyHide") : L("keyShow")}
              icon={showKey ? "eye-off" : "eye"}
              variant="secondary"
              onClick={() => setShowKey((v) => !v)}
            />
            <Button
              label={L("copy")}
              icon="copy"
              variant="secondary"
              onClick={() => void window.nido.copyText(st.key ?? "").then(() => setNote(L("keyCopied")))}
            />
          </div>
          <div className="card-actions">
            <Button
              label={L("keyRotate")}
              icon="refresh"
              variant="secondary"
              disabled={busy || !st.unlocked}
              onClick={() => void run(window.nido.localApiRotateKey())}
            />
          </div>
          <p className="muted">{L("keyRotateBody")}</p>
          <p className="muted">{L("modelNote")}</p>
        </>
      )}
      {note && <p role="status">{note}</p>}
    </>
  );
}
