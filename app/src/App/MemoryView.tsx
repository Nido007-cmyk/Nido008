/**
 * La vista de memoria. Salió de App.tsx sin cambios.
 */
import { useCallback, useEffect, useState } from "react";
import { Icon } from "../icons.tsx";
import { Button, IconButton } from "../kit/index.ts";
import { filterMemoryRows } from "./memorySearch.ts";
import { type Boot, type MemoryFactRow, type MemoryNoteRow, type MemoryPersonRow, type MemoryReminderRow } from "./appTypes.ts";
import { type Strings, lookup } from "./appShared.tsx";
import { MEMORY_TABS, type MemoryTab } from "./AgendaView.tsx";

export function MemoryView({ boot }: { boot: Boot }) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const M = (k: string) => lookup(s, "memorySettings", k);
  const MM = (k: string) => lookup(s, "memoryManager", k);
  const D = (k: string) => lookup(s, "drawer", k);
  const initial = (boot as Boot & {
    memorySettings?: {
      autoSummarize: boolean;
      historyTurnThreshold: number;
      maxSavedSessions: number;
      autoGenerateTitles: boolean;
    } | null;
  }).memorySettings;
  const [autoSummarize, setAutoSummarize] = useState(initial?.autoSummarize ?? true);
  // Cableado, pieza 2: los tres campos restantes del ajuste de
  // memoria, con el mismo patrón que la casilla viva de arriba:
  // el estado nace de la foto del bootstrap y una escritura solo
  // se aplica si el canal la cobra (si falla, el control se
  // queda en su valor guardado). Las etiquetas son las de la
  // sección memorySettings, que ya vive en los tres locales.
  const [threshold, setThreshold] = useState(initial?.historyTurnThreshold ?? 6);
  const [maxSessions, setMaxSessions] = useState(initial?.maxSavedSessions ?? 10);
  const [autoTitles, setAutoTitles] = useState(initial?.autoGenerateTitles ?? true);
  // §2 del bloque del loop (H-LOOP-5): la lista de lo guardado,
  // espejo de la pantalla «Mi memoria» del móvil: cuatro
  // pestañas en su orden, los campos de cada fila y solo esos,
  // el estado vacío por clase y el borrado por fila con la
  // confirmación en línea de PC (la forma de borrar chats) y
  // relectura entera tras cada borrado. Sin marcar hecho (el
  // almacén de PC aún no lo tiene) y sin «borrar todo» (el
  // móvil no lo tiene): la superficie no promete lo que no hay.
  const [tab, setTab] = useState<MemoryTab>("facts");
  const [data, setData] = useState<{
    facts: MemoryFactRow[];
    notes: MemoryNoteRow[];
    people: MemoryPersonRow[];
    reminders: MemoryReminderRow[];
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  // UI B · UI-7: la consulta del buscador de la tarjeta.
  // Con consulta, el cuerpo enseña los aciertos de las
  // cuatro clases en una sola lista; al limpiarla,
  // vuelven las pestañas tal cual.
  const [memoryQuery, setMemoryQuery] = useState("");
  // E-EST-4: la bandera de fallo de la lista. Sin ella la
  // tarjeta enseñaba título y pestañas y nada debajo, en
  // carga y en fallo por igual: muda, no falsa. La forma
  // es la del móvil (su MemoryManagerScreen nace con su
  // estado de carga y lo pinta hasta que las listas
  // vuelven), con la palabra del trío en vez del solo
  // indicador. La bandera solo manda antes de la primera
  // carga buena.
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await window.nido.memoryList();
      if (r.ok) {
        setData({
          facts: r.facts ?? [],
          notes: r.notes ?? [],
          people: r.people ?? [],
          reminders: r.reminders ?? [],
        });
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    }
  }, []);
  // A-U5: al montar, la tarjeta lee la verdad del almacén
  // por el canal espejo del de escritura y la adopta: la
  // siembra de la foto pinta al instante, pero lo que la
  // sesión escribió (en esta tarjeta o en cualquier
  // escritor de estos campos) manda al remontar. Si la
  // lectura degrada, la vista conserva su siembra: un
  // fallo de transporte no retrocede la pintura.
  useEffect(() => {
    let live = true;
    window.nido
      .memorySettings()
      .then((r) => {
        if (live && r.ok && r.memorySettings) {
          setAutoSummarize(r.memorySettings.autoSummarize);
          setThreshold(r.memorySettings.historyTurnThreshold);
          setMaxSessions(r.memorySettings.maxSavedSessions);
          setAutoTitles(r.memorySettings.autoGenerateTitles);
        }
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (kind: MemoryTab, id: string) => {
    const singular = kind === "facts" ? "fact" : kind === "notes" ? "note" : kind === "people" ? "person" : "reminder";
    const r = await window.nido.memoryDelete(singular, id);
    if (r.ok) {
      setConfirmDelete(null);
      await load();
    }
  };

  const deleteButton = (kind: MemoryTab, id: string) => {
    const key = `${kind}:${id}`;
    return confirmDelete === key ? (
      <Button label={D("deleteConfirm")} icon="delete" variant="danger" onClick={() => void remove(kind, id)} />
    ) : (
      <IconButton icon="delete" label={MM("deleteTitle")} onClick={() => setConfirmDelete(key)} />
    );
  };

  const emptyState = (t: MemoryTab) => (
    <>
      <p>{MM(`${t}.emptyTitle`)}</p>
      <p className="muted">{MM(`${t}.emptyDescription`)}</p>
    </>
  );

  // UI B · UI-7: los aciertos del buscador, por el
  // módulo puro; null sin consulta (las pestañas
  // mandan) y la lista, vacía o no, con consulta.
  const searchHits = data !== null ? filterMemoryRows(data, memoryQuery) : null;

  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="card" data-search-anchor="memorySettings pc:memory">
          <h2>{P("navMemory")}</h2>
          <p>{P("memoryBody")}</p>
          {initial != null && (
            <>
              <label className="row-line">
                <span>{M("autoSummarizeLabel")}</span>
                <input
                  type="checkbox"
                  checked={autoSummarize}
                  onChange={(e) => {
                    const next = e.target.checked;
                    // A-3: el resultado se cobra; si la escritura
                    // falla, la casilla vuelve a su valor guardado.
                    void window.nido
                      .settingsSet({ memoryAutoSummarize: next })
                      .then((r) => {
                        if (r.ok) setAutoSummarize(next);
                      });
                  }}
                />
              </label>
              <p className="muted">{M("autoSummarizeValue")}</p>
              <div className="row-line">
                <span>{M("turnsBeforeSummarizing")}</span>
                <span className="row-tight">
                  {[4, 6, 8, 10].map((opt) => (
                    <button
                      key={opt}
                      className={`chip-toggle${threshold === opt ? " on" : ""}`}
                      aria-pressed={threshold === opt}
                      onClick={() => {
                        void window.nido
                          .settingsSet({ memoryHistoryTurnThreshold: opt })
                          .then((r) => {
                            if (r.ok) setThreshold(opt);
                          });
                      }}
                    >
                      {opt}
                    </button>
                  ))}
                </span>
              </div>
              <div className="row-line">
                <span>{M("maxSavedSessions")}</span>
                <span className="row-tight">
                  {[10, 25, 50, 0].map((opt) => (
                    <button
                      key={opt}
                      className={`chip-toggle${maxSessions === opt ? " on" : ""}`}
                      aria-pressed={maxSessions === opt}
                      onClick={() => {
                        void window.nido
                          .settingsSet({ memoryMaxSavedSessions: opt })
                          .then((r) => {
                            if (r.ok) setMaxSessions(opt);
                          });
                      }}
                    >
                      {opt === 0 ? M("unlimited") : opt}
                    </button>
                  ))}
                </span>
              </div>
              <label className="row-line">
                <span>{M("autoTitlesLabel")}</span>
                <input
                  type="checkbox"
                  checked={autoTitles}
                  onChange={(e) => {
                    const next = e.target.checked;
                    void window.nido
                      .settingsSet({ memoryAutoGenerateTitles: next })
                      .then((r) => {
                        if (r.ok) setAutoTitles(next);
                      });
                  }}
                />
              </label>
              <p className="muted">{M("autoTitlesValue")}</p>
            </>
          )}
          {/* E-EST-16: sin la foto de ajustes del arranque,
              el hueco donde van los controles se nombra. */}
          {initial == null && (
            <p className="muted">{P("memorySettingsUnavailable")}</p>
          )}
        </div>
        <div className="card" data-search-anchor="memoryManager">
          <h2>{MM("title")}</h2>
          {data === null && (
            <p className="muted">{loadFailed ? MM("loadFailed") : MM("loading")}</p>
          )}
          <div className="field">
            <input
              type="search"
              value={memoryQuery}
              placeholder={MM("searchPlaceholder")}
              aria-label={MM("searchPlaceholder")}
              onChange={(e) => setMemoryQuery(e.target.value)}
            />
          </div>
          {searchHits === null ? (
          <>
          <div className="row-wrap">
            {MEMORY_TABS.map((t) => (
              <button
                key={t}
                className={`chip-toggle${tab === t ? " on" : ""}`}
                aria-pressed={tab === t}
                onClick={() => {
                  setTab(t);
                  setConfirmDelete(null);
                }}
              >
                {MM(`tabs.${t}`)}
              </button>
            ))}
          </div>
          {data !== null && tab === "facts" && (
            <>
              {data.facts.length === 0
                ? emptyState("facts")
                : data.facts.map((f) => (
                    <div key={f.id} className="row-line">
                      <span className="grow">
                        {f.content}
                        {f.source !== "user" ? (
                          <>
                            <br />
                            <span className="muted">
                              {MM(f.source === "inferred" ? "facts.sourceInferred" : "facts.sourcePeer")}
                            </span>
                          </>
                        ) : null}
                      </span>
                      {deleteButton("facts", f.id)}
                    </div>
                  ))}
            </>
          )}
          {data !== null && tab === "notes" && (
            <>
              {data.notes.length === 0
                ? emptyState("notes")
                : data.notes.map((n) => (
                    <div key={n.id} className="row-line">
                      <span className="grow">
                        {n.title}
                        {n.body ? (
                          <>
                            <br />
                            <span className="muted">{n.body}</span>
                          </>
                        ) : null}
                      </span>
                      {deleteButton("notes", n.id)}
                    </div>
                  ))}
            </>
          )}
          {data !== null && tab === "people" && (
            <>
              {data.people.length === 0
                ? emptyState("people")
                : data.people.map((p) => (
                    <div key={p.id} className="row-line">
                      <span className="grow">
                        {p.name}
                        {p.notes ? (
                          <>
                            <br />
                            <span className="muted">{p.notes}</span>
                          </>
                        ) : null}
                      </span>
                      {deleteButton("people", p.id)}
                    </div>
                  ))}
            </>
          )}
          {data !== null && tab === "reminders" && (
            <>
              {data.reminders.length === 0
                ? emptyState("reminders")
                : data.reminders.map((r) => (
                    <div key={r.id} className="row-line">
                      <span className={r.done === 1 ? "grow reminder-done" : "grow"}>
                        {r.text}
                        {r.dueLabel ? (
                          <>
                            <br />
                            <span className="muted">{r.dueLabel}</span>
                          </>
                        ) : null}
                        {r.repeat ? (
                          <>
                            <br />
                            <span className="muted">
                              {MM(
                                r.repeat === "day"
                                  ? "repeatDay"
                                  : r.repeat === "week"
                                    ? "repeatWeek"
                                    : r.repeat === "month"
                                      ? "repeatMonth"
                                      : "repeatYear",
                              )}
                            </span>
                          </>
                        ) : null}
                      </span>
                      {deleteButton("reminders", r.id)}
                    </div>
                  ))}
            </>
          )}
          </>
          ) : (
            <>
              {searchHits.length === 0 ? (
                <p className="muted">{MM("searchEmpty")}</p>
              ) : (
                searchHits.map((hit) => (
                  <div key={`${hit.kind}:${hit.row.id}`} className="row-line">
                    <span className="grow">
                      <span className="muted">{MM(`tabs.${hit.kind}`)}</span>
                      <br />
                      {hit.primary}
                      {hit.secondary ? (
                        <>
                          <br />
                          <span className="muted">{hit.secondary}</span>
                        </>
                      ) : null}
                    </span>
                    {deleteButton(hit.kind, hit.row.id)}
                  </div>
                ))
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
