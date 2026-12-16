/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La tarjeta de las herramientas MCP en Ajustes (pieza 7). Ningún
 * programa viene de serie: la persona añade el suyo (nombre corto,
 * programa y argumentos, uno por línea), lo enciende o lo apaga, lo
 * reconecta o lo quita. Lo que enseña sale de la foto real de la
 * carcasa (nido:mcp-state): «listo» solo si el programa respondió y dio
 * su lista de herramientas, y cada fallo se dice como tal. Mientras
 * algún programa arranca, la tarjeta vuelve a mirar cada poco.
 */
import { useCallback, useEffect, useState } from "react";
import { type Strings, fill, lookup } from "./appShared.tsx";
import { type McpServerView, type McpStateResult } from "./appTypes.ts";
import { Button } from "../kit/index.ts";
import { parseArgsText } from "../../../src/mcp/config.js";

const ERROR_KEY: Record<NonNullable<McpServerView["error"]>, string> = {
  "spawn-failed": "errSpawnFailed",
  exited: "errExited",
  timeout: "errTimeout",
  protocol: "errProtocol",
  "server-error": "errServerError",
  "too-large": "errTooLarge",
  closed: "errClosed",
};

const SKIP_KEY: Record<McpServerView["skipped"][number]["reason"], string> = {
  "unsupported-params": "skipUnsupported",
  "bad-name": "skipBadName",
  "too-many": "skipTooMany",
};

const FAILURE_KEY: Record<string, string> = {
  "invalid-id": "errInvalidId",
  "invalid-command": "errInvalidCommand",
  "shell-script": "errShellScript",
  "invalid-args": "errInvalidArgs",
  "too-many": "errTooMany",
  "not-found": "errNotFound",
  locked: "lockedNote",
  "read-failed": "readFailed",
  "save-failed": "saveFailed",
};

export function McpCard({ s }: { s: Strings }) {
  const M = (k: string) => lookup(s, "pcMcp", k);
  const [st, setSt] = useState<{ unlocked: boolean; servers: McpServerView[] } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [id, setId] = useState("");
  const [command, setCommand] = useState("");
  const [argsText, setArgsText] = useState("");

  const take = useCallback(
    (r: McpStateResult): boolean => {
      if (r.ok) {
        setSt({ unlocked: r.unlocked, servers: r.servers });
        return true;
      }
      setNote(M(FAILURE_KEY[r.reason] ?? "saveFailed"));
      return false;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s],
  );

  useEffect(() => {
    void window.nido.mcpState().then(take).catch(() => setNote(M("readFailed")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [take]);

  // Mientras un programa arranca, la foto se vuelve a pedir: el estado
  // «listo» o el fallo llegan cuando el programa responde, no al pulsar.
  const starting = st?.servers.some((x) => x.status === "starting") ?? false;
  useEffect(() => {
    if (!starting) return;
    const timer = setInterval(() => {
      void window.nido.mcpState().then(take).catch(() => setNote(M("readFailed")));
    }, 1500);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [starting, take]);

  const run = async (p: Promise<McpStateResult>): Promise<boolean> => {
    setBusy(true);
    setNote(null);
    try {
      return take(await p);
    } catch {
      setNote(M("saveFailed"));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!st) return note ? <p role="status">{note}</p> : null;

  const statusText = (x: McpServerView) =>
    x.status === "ready"
      ? x.tools.length === 1
        ? M("statusReadyOne")
        : fill(M("statusReady"), { count: x.tools.length })
      : x.status === "starting"
        ? M("statusStarting")
        : x.status === "error" && x.error
          ? fill(M("statusError"), { cause: M(ERROR_KEY[x.error]) })
          : M("statusOff");

  return (
    <>
      <h3>{M("title")}</h3>
      <p>{M("body")}</p>
      <p className="muted">{M("warning")}</p>
      {st.servers.length === 0 && <p className="muted">{M("empty")}</p>}
      {st.servers.map((x) => (
        <div key={x.id}>
          <div className="row-line">
            <span>
              {x.id}
              <span className="hint-line">
                <code>{[x.command, ...x.args].join(" ")}</code>
              </span>
            </span>
            <input
              type="checkbox"
              checked={x.enabled}
              disabled={busy || !st.unlocked}
              aria-label={fill(M("enableLabel"), { id: x.id })}
              onChange={(e) => void run(window.nido.mcpSetEnabled(x.id, e.target.checked))}
            />
          </div>
          <p role="status">{statusText(x)}</p>
          {/* Pasada como usuario (2026-12-16): la lista cortada a las diez
              páginas (C-3) quedaba marcada solo en el estado; ahora se dice. */}
          {x.toolsTruncated && <p className="muted">{M("toolsTruncated")}</p>}
          {x.tools.length > 0 && (
            <>
              <span className="section-label">{M("toolsLabel")}</span>
              <ul>
                {x.tools.map((tool) => (
                  <li key={tool.name}>
                    {tool.name}
                    {tool.description && <span className="hint-line">{tool.description}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {x.skipped.length > 0 && (
            <>
              <span className="section-label">{M("skippedLabel")}</span>
              <ul>
                {x.skipped.map((sk) => (
                  <li key={sk.name}>
                    {sk.name}
                    <span className="hint-line">{M(SKIP_KEY[sk.reason])}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="card-actions">
            <Button
              label={M("reconnect")}
              icon="refresh"
              variant="secondary"
              disabled={busy || !st.unlocked || !x.enabled}
              onClick={() => void run(window.nido.mcpReconnect(x.id))}
            />
            <Button
              label={M("remove")}
              icon="delete"
              variant="secondary"
              disabled={busy || !st.unlocked}
              onClick={() => void run(window.nido.mcpRemove(x.id))}
            />
          </div>
        </div>
      ))}
      <span className="section-label">{M("addTitle")}</span>
      <div className="field mt-3">
        <label htmlFor="settings-mcp-id">{M("idLabel")}</label>
        <input id="settings-mcp-id" type="text" value={id} maxLength={24} onChange={(e) => setId(e.target.value)} />
        <span className="hint-line">{M("idHint")}</span>
      </div>
      <div className="field mt-3">
        <label htmlFor="settings-mcp-command">{M("commandLabel")}</label>
        <input id="settings-mcp-command" type="text" value={command} onChange={(e) => setCommand(e.target.value)} />
        <span className="hint-line">{M("commandHint")}</span>
      </div>
      <div className="field mt-3">
        <label htmlFor="settings-mcp-args">{M("argsLabel")}</label>
        <textarea id="settings-mcp-args" rows={3} value={argsText} onChange={(e) => setArgsText(e.target.value)} />
        <span className="hint-line">{M("argsHint")}</span>
      </div>
      <div className="card-actions">
        <Button
          label={M("add")}
          icon="add"
          variant="secondary"
          disabled={busy || !st.unlocked || !id.trim() || !command.trim()}
          onClick={() => {
            // Pasada como usuario (2026-12-16): «Añadir» con un nombre que
            // ya existe sustituía en silencio al programa de ese nombre.
            if (st.servers.some((x) => x.id === id.trim())) {
              setNote(M("errDuplicateId"));
              return;
            }
            void run(
              window.nido.mcpSave({ id: id.trim(), command: command.trim(), args: parseArgsText(argsText), enabled: true }),
            ).then((ok) => {
              if (!ok) return;
              setId("");
              setCommand("");
              setArgsText("");
              setNote(M("added"));
            });
          }}
        />
      </div>
      {note && <p role="status">{note}</p>}
    </>
  );
}
