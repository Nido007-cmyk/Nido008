/**
 * La carcasa: búsqueda global, atajos, exportar, vista dividida, barra lateral
 * y bienvenida. Salieron de App.tsx sin cambios.
 */
import React, { useContext, useEffect, useRef, useState } from "react";
import { Icon } from "../icons.tsx";
import { recentGroup, recentStamp, type RecentGroupId } from "./timeText.ts";
import { snippetAround } from "./searchSnippet.ts";
import { shortcutSheetRows } from "../../../src/desktop/atajos.js";
import { conversationToMarkdown, conversationToPlainText, dragOutPayload, exportFileSlug, saveExport } from "../../../src/desktop/exportacion.js";
import { composePanelFigures } from "../../../src/desktop/panel.js";
import { type Boot } from "./appTypes.ts";
import { NAV, type Section, type Strings, ToastContext, fill, lookup, useDialogFocus } from "./appShared.tsx";
import { type GuideTree } from "./LibraryView.tsx";
import { fixedDecimal } from "../../../src/i18n/numberFormat.js";

// ---------------------------------------------------------------------
// E11 (paso 9) · El buscador global (Ctrl+Mayús+F): busca
// en el índice cifrado y cada resultado salta a su
// conversación, a su mensaje exacto. Los resultados se
// calculan en el principal sobre la base de la bóveda:
// con ella bloqueada el buscador lo dice, no finge una
// lista vacía.
// ---------------------------------------------------------------------

export function GlobalSearch({
  boot,
  P,
  close,
  onJump,
}: {
  boot: Boot;
  P: (k: string) => string;
  close: () => void;
  onJump: (conversationId: string, messageIndex: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<{ conversationId: string; messageIndex: number }[]>([]);
  const [lockedNote, setLockedNote] = useState(false);
  const [searched, setSearched] = useState(false);
  // E-EST-15: el fallo del canal de búsqueda. Sin la
  // captura, un rechazo dejaba la paleta muda para
  // siempre (ni resultados ni «sin resultados»).
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!query.trim()) {
      setHits([]);
      setLockedNote(false);
      setSearched(false);
      setFailed(false);
      return;
    }
    // PF25 (auditoría 2026-12-15): una respuesta lenta de una
    // búsqueda anterior ya no pisa los resultados de la nueva.
    let stale = false;
    const t = setTimeout(() => {
      void window.nido
        .conversationSearch({ query })
        .then((r) => {
          if (stale) return;
          setSearched(true);
          setFailed(false);
          if (!r.ok) {
            setLockedNote(true);
            setHits([]);
            return;
          }
          setLockedNote(false);
          setHits(r.hits ?? []);
        })
        .catch(() => {
          if (stale) return;
          setSearched(true);
          setFailed(true);
          setHits([]);
        });
    }, 180);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [query]);
  const convOf = (id: string) => boot.conversations.find((c) => c.id === id);
  const dialog = useDialogFocus<HTMLDivElement>();
  return (
    <div className="palette-veil" onClick={close}>
      <div
        className="palette"
        ref={dialog.ref}
        role="dialog"
        aria-modal="true"
        aria-label={P("searchPlaceholder")}
        onKeyDown={dialog.onKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          value={query}
          aria-label={P("searchPlaceholder")}
          placeholder={P("searchPlaceholder")}
          onChange={(e) => setQuery(e.target.value)}
        />
        {lockedNote && <div className="drop-note">{P("searchLocked")}</div>}
        {failed && <div className="drop-note">{P("searchFailed")}</div>}
        {searched && !lockedNote && !failed && hits.length === 0 && (
          <div className="muted">{P("searchNoResults")}</div>
        )}
        {hits.map((h, i) => {
          const conv = convOf(h.conversationId);
          const text = conv?.turns[h.messageIndex]?.text ?? "";
          // UI B · UI-9: el resultado enseña el hallazgo,
          // no la cabeza: el fragmento del módulo puro
          // alrededor de la coincidencia, con ella en
          // fuerte. Sin coincidencia localizada, la
          // cabeza de siempre, sin fuerte.
          const snip = snippetAround(text, query);
          return (
            <button
              key={`${h.conversationId}-${h.messageIndex}-${i}`}
              className="palette-item"
              onClick={() => onJump(h.conversationId, h.messageIndex)}
            >
              <Icon name="search" size={16} />
              <span>
                <strong>{conv?.title || P("untitledChat")}</strong>
                {" · "}
                {snip.matchStart >= 0 ? (
                  <>
                    {snip.text.slice(0, snip.matchStart)}
                    <strong>
                      {snip.text.slice(snip.matchStart, snip.matchStart + snip.matchLength)}
                    </strong>
                    {snip.text.slice(snip.matchStart + snip.matchLength)}
                  </>
                ) : (
                  snip.text
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// E11 (paso 1) · La hoja de atajos: enseña el mapa entero
// en la posición vigente del ajuste de envío. Sus líneas
// salen de la misma lista que el resolvedor aplica
// (shortcutSheetRows): la hoja no mantiene un mapa suyo.
// ---------------------------------------------------------------------

export function ShortcutSheet({
  P,
  sendOnEnter,
  close,
}: {
  P: (k: string) => string;
  sendOnEnter: boolean;
  close: () => void;
}) {
  const rows = shortcutSheetRows(sendOnEnter);
  const dialog = useDialogFocus<HTMLDivElement>();
  return (
    <div className="palette-veil" onClick={close}>
      <div
        className="shortcut-sheet"
        ref={dialog.ref}
        role="dialog"
        aria-modal="true"
        aria-label={P("shortcutsTitle")}
        onKeyDown={dialog.onKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shortcut-sheet-head">
          <h3>{P("shortcutsTitle")}</h3>
          <button className="shortcut-sheet-close" onClick={close} aria-label={P("findClose")}>
            ×
          </button>
        </div>
        <table className="shortcut-table">
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td className="shortcut-keys">{row.keys}</td>
                <td>{P(row.labelKey)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// E11 (paso 4) · Exportar la conversación abierta: guardar
// como Markdown o como texto llano, con el diálogo del
// sistema, o arrastrar el botón fuera para soltar el .md
// donde la persona lo suelte. Solo por su gesto expreso:
// nada se exporta solo. La pieza (exportacion.ts) compone
// el contenido entero y decide el guardado; aquí viven
// los gestos y las vías del puente.
// ---------------------------------------------------------------------

export const PRESS_FACES = [
  { id: "serif", name: "Serif" },
  { id: "sans", name: "Sans" },
  { id: "mono", name: "Mono" },
] as const;

export function ExportControl({
  P,
  title,
  messages,
  pressFace,
  lang,
}: {
  P: (k: string) => string;
  title: string;
  messages: { role: string; text: string; sources?: string[] }[];
  pressFace: string;
  lang: string;
}) {
  const [open, setOpen] = useState(false);
  // Press: la cara elegida, sembrada con la recordada en
  // las preferencias; cambiarla la guarda en el acto,
  // aunque no se exporte nada.
  const [face, setFace] = useState(pressFace);
  // Press: la guarda de doble toque de la superficie:
  // mientras una construcción está en vuelo, la opción
  // del PDF queda deshabilitada (el principal cobra la
  // misma guarda con su busy).
  const [building, setBuilding] = useState(false);
  // UI B · UI-5: el hecho cumplido (el exportado) avisa
  // por el toast de la raíz; esta tarjeta ya no pinta
  // nota propia.
  const notify = useContext(ToastContext);
  const conv = { title, messages };
  const labels = { user: P("exportYou"), assistant: "NIDO" };

  const save = async (kind: "md" | "txt") => {
    setOpen(false);
    const content =
      kind === "md"
        ? conversationToMarkdown(conv, labels)
        : conversationToPlainText(conv, labels);
    const defaultName = `${exportFileSlug(title)}.${kind}`;
    const r = await saveExport(
      {
        showSaveDialog: async (name) => {
          const d = await window.nido.exportSaveDialog({ defaultName: name });
          return d.ok ? (d.path ?? null) : null;
        },
        writeFile: async (path, text) => {
          await window.nido.exportWrite({ path, content: text });
        },
      },
      defaultName,
      content,
    );
    if (r.saved && r.path) notify(fill(P("exportedTo"), { path: r.path }));
  };

  const pickFace = (id: string) => {
    setFace(id);
    void window.nido.prefsSet({ pressFace: id });
  };

  const savePdf = async () => {
    setBuilding(true);
    try {
      const r = await window.nido.exportPdf({
        title,
        messages: messages.map((m) => ({
          role: m.role,
          text: m.text,
          ...(m.sources ? { sources: m.sources } : {}),
        })),
        face,
        lang,
      });
      if (r.ok && r.path) notify(fill(P("exportedTo"), { path: r.path }));
      else if (!r.ok) notify(P("exportPdfFailed"));
    } finally {
      setBuilding(false);
      setOpen(false);
    }
  };

  return (
    <div className="export-control">
      <button
        className="export-button"
        draggable

        onDragStart={() => {
          const payload = dragOutPayload(conv, labels);
          void window.nido.exportDragStart({
            fileName: payload.fileName,
            content: payload.content,
          });
        }}
        onClick={() => setOpen((v) => !v)}
        title={P("exportConversation")}
      >
        <Icon name="download" size={16} /> {P("exportConversation")}
      </button>
      {open && (
        <div className="export-menu">
          <div className="export-face-row">
            <span>{P("pressFaceLabel")}</span>
            {PRESS_FACES.map((f) => (
              <button
                key={f.id}
                className={face === f.id ? "face-on" : undefined}
                aria-pressed={face === f.id}
                onClick={() => pickFace(f.id)}
              >
                {f.name}
              </button>
            ))}
          </div>
          <button onClick={() => void save("md")}>{P("exportAsMarkdown")}</button>
          <button onClick={() => void save("txt")}>{P("exportAsText")}</button>
          <button disabled={building} onClick={() => void savePdf()}>
            {P("exportAsPdf")}
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// E11 (paso 8) · Dividir: leer otra conversación al lado
// de la principal, en el panel. La principal no se
// sustituye: la división es solo lectura y el composer
// sigue siendo de la conversación abierta.
// ---------------------------------------------------------------------

export function SplitControl({
  P,
  others,
  onPick,
}: {
  P: (k: string) => string;
  others: { id: string; title: string }[];
  onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="export-control">
      <button
        className="export-button"
        onClick={() => setOpen((v) => !v)}
        title={P("splitOpen")}
      >
        <Icon name="menu" size={16} /> {P("splitOpen")}
      </button>
      {open && (
        <div className="export-menu">
          {others.map((c) => (
            <button
              key={c.id}
              onClick={() => {
                setOpen(false);
                onPick(c.id);
              }}
            >
              {c.title || P("untitledChat")}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// S-1 · La barra
// ---------------------------------------------------------------------

export function Sidebar({
  boot,
  section,
  setSection,
  currentId,
  setCurrentId,
  refresh,
  goLearn,
  narrow,
  drawerOpen,
  onNavigate,
}: {
  boot: Boot;
  section: Section;
  setSection: (s: Section) => void;
  currentId: string | null;
  setCurrentId: (id: string | null) => void;
  refresh: () => Promise<void>;
  goLearn: () => void;
  narrow: boolean;
  drawerOpen: boolean;
  onNavigate: () => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const D = (k: string) => lookup(s, "drawer", k);
  // UI B · UI-5: el aviso de hecho de la raíz (el toast
  // con deshacer del borrado).
  const notify = useContext(ToastContext);
  // UI B · UI-2: los recientes se agrupan en palabras
  // (hoy / ayer / anteriores) por el módulo puro, con
  // la tabla de meses partida de la misma clave.
  const recentNow = new Date();
  const recentMonths = P("recentMonths").split(",");
  const recentGroups: { id: RecentGroupId; label: string }[] = [
    { id: "today", label: P("recentGroupToday") },
    { id: "yesterday", label: P("recentGroupYesterday") },
    { id: "earlier", label: P("recentGroupEarlier") },
  ];
  // E11 (M-5): el nombre de la entrada de la guía es el
  // título del propio árbol de la guía, en su idioma.
  const guideTitle =
    ((s as Record<string, unknown>).guide as GuideTree | undefined)?.title ?? "Aprende";
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  // C-1 (§4.3): la fila confirmada sale con la transición
  // antes del borrado real.
  const [leavingDelete, setLeavingDelete] = useState<string | null>(null);
  const collapsed = boot.prefs.sidebarCollapsed;
  const dragging = useRef(false);

  // T-UI-B (UI-11, solo el aterrizaje): al confirmarse
  // el borrado de una conversación, el foco va a la
  // vecina (la siguiente, o la anterior si era la
  // última, por la grampa de este ayudante), no al
  // cuerpo de la ventana. Se cobra tras el refresco,
  // cuando la lista ya pinta sin la borrada.
  const focusRecentNeighbor = (idx: number) => {
    requestAnimationFrame(() => {
      const titles = document.querySelectorAll<HTMLElement>(
        ".recents .recent-item > button.recent-title",
      );
      const target = titles[Math.min(idx, titles.length - 1)];
      target?.focus();
    });
  };

  const newChat = () => {
    setCurrentId(`conv-${Date.now()}`);
    setSection("chat");
    onNavigate();
  };

  const onResizeDown = (e: React.MouseEvent) => {
    dragging.current = true;
    // C-1 (§7.3): durante el arrastre la transición del
    // ancho se suprime (la clase en la raíz), para que la
    // barra siga al ratón sin goma.
    document.documentElement.classList.add("dragging-sidebar");
    const startX = e.clientX;
    const startW = boot.prefs.sidebarWidth;
    const move = (ev: MouseEvent) => {
      if (!dragging.current) return;
      const w = Math.min(360, Math.max(240, startW + (ev.clientX - startX)));
      document.documentElement.style.setProperty("--sidebar-width", `${w}px`);
    };
    const up = (ev: MouseEvent) => {
      dragging.current = false;
      document.documentElement.classList.remove("dragging-sidebar");
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      const w = Math.min(360, Math.max(240, startW + (ev.clientX - startX)));
      void window.nido.prefsSet({ sidebarWidth: w }).then(() => refresh());
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  // Auditoría 2026-12-15 (PF27): el ancho también se cambia con el
  // teclado (flechas de 16 en 16, Inicio y Fin), con la misma grampa
  // y el mismo guardado que el arrastre.
  const onResizeKey = (e: React.KeyboardEvent) => {
    const cur = boot.prefs.sidebarWidth;
    let w: number | null = null;
    if (e.key === "ArrowLeft") w = cur - 16;
    else if (e.key === "ArrowRight") w = cur + 16;
    else if (e.key === "Home") w = 240;
    else if (e.key === "End") w = 360;
    if (w === null) return;
    e.preventDefault();
    w = Math.min(360, Math.max(240, w));
    document.documentElement.style.setProperty("--sidebar-width", `${w}px`);
    void window.nido.prefsSet({ sidebarWidth: w }).then(() => refresh());
  };

  // UI-16: dentro del cajón la barra se pinta en su
  // forma completa aunque la preferencia de plegado
  // esté puesta: el riel no lleva las recientes, y en
  // estrecho las recientes no tienen otra casa. La rama
  // del riel queda supeditada a no-estrecho; el plegado
  // sigue valiendo en su régimen (medio y ancho).
  if (collapsed && !narrow) {
    return (
      <aside className="sidebar rail">
        <img src="/mascot-nido.png" alt="" width={32} height={32} />
        {/* UI común (2026-12-12): las secciones van en un nav con
            nombre, cada botón con su nombre accesible (el title
            solo no basta) y la sección abierta marcada con
            aria-current. */}
        <nav className="nav-group" aria-label={P("navLandmark")}>
          {NAV.map((n, i) => (
            <button
              key={n.id}
              className={`nav-item${section === n.id ? " active" : ""}${n.id === "emergency" ? " nav-emergency" : ""}`}
              aria-label={P(n.key)}
              aria-current={section === n.id ? "page" : undefined}
              title={`${P(n.key)} · Ctrl+${i + 1}`}
              onClick={() => setSection(n.id)}
            >
              <Icon name={n.icon} size={20} />
            </button>
          ))}
        </nav>
        {/* E11 (M-5): la entrada permanente de la guía,
            también en el riel: una sola, sin parada de
            Ctrl+número. */}
        <button className="nav-item" title={guideTitle} aria-label={guideTitle} onClick={goLearn}>
          <Icon name="ideas" size={20} />
        </button>
        <button
          className="nav-item"
          title={P("expandRail")}
          aria-label={P("expandRail")}
          onClick={() => void window.nido.prefsSet({ sidebarCollapsed: false }).then(() => refresh())}
        >
          <Icon name="chev-right" size={20} />
        </button>
      </aside>
    );
  }

  // E11 (paso 5): el panel crece sobre este pie: las cifras
  // se componen en la pieza (panel.ts) desde sus fuentes
  // vivas del bootstrap y del modelo residente, y el pie
  // las pinta sin calcular las suyas. En el régimen medio
  // la regla de la barra esconde los span del pie, como
  // hoy: el panel es del régimen ancho.
  const residentModel = boot.models.find((m) => m.resident) ?? null;
  const panelFigures = composePanelFigures({
    ramUsedBytes: boot.stats.ramUsedBytes,
    ramTotalBytes: boot.stats.ramTotalBytes,
    diskUsedBytes: boot.stats.diskUsedBytes,
    diskTotalBytes: boot.stats.diskTotalBytes,
    lastGenRate: boot.stats.lastGenRate,
    modelName: residentModel?.plainLabel ?? null,
    modelSizeBytes: residentModel?.sizeBytes ?? null,
    contextSize: residentModel?.contextSize ?? null,
    contextUsedFraction: boot.stats.contextUsedFraction ?? null,
    memoryUsedBytes: () => boot.stats.appMemoryBytes ?? 0,
  });
  const panelFig = (id: string) => panelFigures.find((f) => f.id === id);

  return (
    <aside className={narrow ? `sidebar${drawerOpen ? " drawer-open" : ""}` : "sidebar"}>
      <div className="brand">
        <img src="/mascot-nido.png" alt="" />
        <span className="brand-name">NIDO</span>
      </div>
      <div className="brand-status">
        <span className="status-dot" />
        <span>{P("statusLocal")}</span>
      </div>
      <button className="btn primary" onClick={newChat} title="Ctrl+N">
        <Icon name="new-chat" size={20} /> {D("newChat")}
      </button>
      <nav className="nav-group" aria-label={P("navLandmark")}>
        {NAV.map((n, i) => (
          <button
            key={n.id}
            className={`nav-item${section === n.id ? " active" : ""}${n.id === "emergency" ? " nav-emergency" : ""}`}
            aria-current={section === n.id ? "page" : undefined}
            title={`Ctrl+${i + 1}`}
            onClick={() => {
              setSection(n.id);
              onNavigate();
            }}
          >
            <Icon name={n.icon} size={20} /> {P(n.key)}
          </button>
        ))}
      </nav>
      {/* E11 (M-5): la entrada permanente de la barra a la
          guía: una sola, visible en todo régimen en que la
          barra vive, sin parada de Ctrl+número (el mapa
          sigue en n = 8) y sin duplicar los enlaces por
          sección, que siguen en su sitio. Aterriza en el
          índice de «Aprende» por la vía del gancho. */}
      <button
        className="nav-item"
        onClick={() => {
          goLearn();
          onNavigate();
        }}
      >
        <Icon name="ideas" size={20} /> {guideTitle}
      </button>
      <div className="recents">
        <span className="recents-title">{D("recentSessions")}</span>
        {boot.conversations.length === 0 && (
          <div className="rail-guide">
            <img src="/mascot-nido.png" alt="" width={96} height={96} />
            <p>{P("railGuideEmpty")}</p>
          </div>
        )}
        {recentGroups.map((g) => {
          const items = boot.conversations.filter(
            (c) => recentGroup(c.updatedAt, recentNow) === g.id,
          );
          if (items.length === 0) return null;
          return (
            <div key={g.id}>
              <div className="recents-group">{g.label}</div>
              {items.map((c) => (
          <div key={c.id} className={`recent-item${currentId === c.id ? " active" : ""}${leavingDelete === c.id ? " leaving" : ""}`}>
            <button
              className="recent-title"
              title={c.title || P("untitledChat")}
              style={{ textAlign: "left", flex: "1 1 auto" }}
              aria-current={currentId === c.id ? "true" : undefined}
              onClick={() => {
                setCurrentId(c.id);
                setSection("chat");
                onNavigate();
              }}
            >
              <span className="recent-title">{c.title || P("untitledChat")}</span>
            </button>
            <span className="recent-date">{recentStamp(c.updatedAt, recentMonths, recentNow)}</span>
            {confirmDelete === c.id ? (
              <button
                className="btn danger"
                onClick={() => {
                  const neighborIdx = boot.conversations.findIndex((x) => x.id === c.id);
                  // C-1 (§4.3): confirmada la explicación
                  // llana, la fila sale con la transición y
                  // el gesto llega al cumplirse los 200 ms;
                  // el foco aterriza en la vecina tras el
                  // refresco, como hoy.
                  // UI B · UI-5: el gesto ya no borra en el
                  // acto: pide el pendiente al principal y,
                  // si lo cobra, el toast ofrece deshacer
                  // durante la ventana que el canal sirvió.
                  // Si el pendiente se rechaza (bloqueo o
                  // turno en vuelo), no hay toast y el
                  // refresco devuelve la fila: el mismo
                  // silencio honesto de hoy ante un borrado
                  // rechazado.
                  setLeavingDelete(c.id);
                  window.setTimeout(() => {
                    void window.nido.conversationDeletePending(c.id).then((r) => {
                      setConfirmDelete(null);
                      setLeavingDelete(null);
                      if (currentId === c.id) setCurrentId(null);
                      void refresh().then(() => {
                        focusRecentNeighbor(neighborIdx);
                        if (r.ok) {
                          notify(P("conversationDeleted"), {
                            label: P("undoAction"),
                            lifetimeMs: r.undoWindowMs,
                            onHold: (held) => {
                              void window.nido
                                .conversationDeleteHold(c.id, held)
                                .catch(() => undefined); // silencio-justificado: retener es cortesía; sin respuesta, la ventana del principal sigue su curso
                            },
                            run: () => {
                              void window.nido
                                .conversationDeleteUndo(c.id)
                                .then(() => refresh());
                            },
                          });
                        }
                      });
                    });
                  }, 200);
                }}
              >
                {D("deleteConfirm")}
              </button>
            ) : (
              <button className="recent-delete" title={P("deleteChat")} aria-label={P("deleteChat")} onClick={() => setConfirmDelete(c.id)}>
                <Icon name="delete" size={16} />
              </button>
            )}
          </div>
              ))}
            </div>
          );
        })}
      </div>
      <div className="sidebar-footer">
        <span>RAM {panelFig("ram")?.text}</span>
        <span>
          {P("diskUsed")}: {panelFig("disk")?.text}
        </span>
        <span>
          {boot.stats.lastGenRate != null
            ? fill(lookup(s, "drawerFooterStats", "lastQuery"), { rate: fixedDecimal(boot.stats.lastGenRate, 1) })
            : P("lastRateNone")}
        </span>
        {panelFig("model") && !panelFig("model")!.hole && <span>{panelFig("model")!.text}</span>}
        {panelFig("context") && !panelFig("context")!.hole && (
          <span>
            {P("panelContext")}: {panelFig("context")!.text}
          </span>
        )}
        <span>
          {P("panelMemory")}: {panelFig("memory")?.text}
        </span>
        <button
          className="nav-item sidebar-collapse"
          onClick={() => void window.nido.prefsSet({ sidebarCollapsed: true }).then(() => refresh())}
        >
          {/* Plegar mueve la barra hacia la izquierda: la flecha
              apunta hacia allí (la de expandir, girada). */}
          <span className="icon-flip-x"><Icon name="chev-right" size={16} /></span> {P("collapse")}
        </button>
      </div>
      <div
        className="sidebar-resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label={P("resizeSidebar")}
        aria-valuemin={240}
        aria-valuemax={360}
        aria-valuenow={boot.prefs.sidebarWidth}
        tabIndex={0}
        onMouseDown={onResizeDown}
        onKeyDown={onResizeKey}
      />
    </aside>
  );
}

// ---------------------------------------------------------------------
// S-7 · La bienvenida
// ---------------------------------------------------------------------

export function WelcomeView({
  boot,
  refresh,
  onStart,
  onIdea,
}: {
  boot: Boot;
  refresh: () => Promise<void>;
  onStart: () => void;
  onIdea: (prompt: string) => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const carousel = (s as Record<string, { title?: string; items?: { category: string; prompt: string }[] }>)
    .promptIdeasCarousel;
  const ideas = Array.isArray(carousel?.items) ? carousel.items.slice(0, 6) : [];
  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="card welcome-hero">
          <img src="/mascot-nido.png" alt="" />
          <h2 className="screen-title">{P("welcomeTitle")}</h2>
          <p>{P("welcomeBody")}</p>
          <p>{P("welcomePoint1")}</p>
          <p>{P("welcomePoint2")}</p>
          <p>{P("welcomePoint3")}</p>
          <button className="btn primary" onClick={onStart}>
            {P("welcomeStart")}
          </button>
          {!boot.hidePromptIdeas && ideas.length > 0 && (
            <>
              <span className="section-label">{carousel?.title ?? ""}</span>
              <div className="ideas-row" style={{ justifyContent: "center", flexWrap: "wrap" }}>
                {ideas.map((idea, i) => (
                  <button key={i} className="idea-chip" onClick={() => onIdea(idea.prompt)}>
                    {idea.category}
                  </button>
                ))}
              </div>
              {/* AJ-4: el gesto de no mostrar de nuevo, con la
                  letra del carrusel que ya existe. Al marcarla
                  la bandera se escribe por el canal y la foto
                  releída la mantiene fuera en cada arranque;
                  la fila desaparece en el acto. */}
              <label className="row-line" style={{ justifyContent: "center", gap: "var(--sp-2)" }}>
                <input
                  type="checkbox"
                  onChange={() =>
                    void window.nido.settingsSet({ hidePromptIdeas: true }).then(() => refresh())
                  }
                />
                <span>{lookup(s, "promptIdeasCarousel", "dontShowAgain")}</span>
              </label>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
