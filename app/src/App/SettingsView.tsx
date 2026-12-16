/**
 * La vista de ajustes y la tarjeta de documentos. Salieron de App.tsx sin cambios.
 */
import { McpCard } from "./McpCard.tsx";
import { LocalApiCard } from "./LocalApiCard.tsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../icons.tsx";
import { Button } from "../kit/index.ts";
import { MAX_TOKENS_OPTIONS } from "../../../src/constants/personalities.js";
import { ScheduledTasksCard } from "./ScheduledTasksCard.tsx";
import { buildSettingsSearchIndex, foldSettingsSearchText, settingsSearchLanding, settingsSearchMatches, settingsSearchWholeWordMatches } from "./settingsSearch.ts";
import { LOCAL_TOOLS } from "../../../src/agent/tools/manifest.js";
import { FONT_SCALE_STEPS } from "../../../src/desktop/zoom.js";
import { type Boot } from "./appTypes.ts";
import { type Strings, fill, lookup, toolDescription, toolLabel, warningLine } from "./appShared.tsx";
import { MemoryView } from "./MemoryView.tsx";
import { AgentHistory, FONT_STEP_LABELS, NetworkLogCard, PERSONALITY_IDS, SETTINGS_TABS, VaultBackupCard, VaultMemoryCard, VaultWipeCard, VoiceSection } from "./SettingsCards.tsx";
import { PacksTab } from "./PacksTab.tsx";
import { AboutTab } from "./AboutTab.tsx";

export function SettingsView({
  boot,
  tab,
  setTab,
  refresh,
  goLibrary,
  goModels,
}: {
  boot: Boot;
  tab: string;
  setTab: (t: string) => void;
  refresh: () => Promise<void>;
  goLibrary: () => void;
  goModels: () => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [query, setQuery] = useState("");
  const [customText, setCustomText] = useState<string | null>(null);
  // E7 (paso 6): la zona «Avisos»: el permiso de notificaciones
  // se pide una vez desde su fila y su estado queda declarado;
  // que ya se pidió vive en los ajustes (sin canal nuevo).
  // Cargo 4 · P-A1: el estado del canal del sistema ya no
  // se lee de la Web API del renderizador (Notification.
  // permission no gobierna el despacho, que va por la
  // Notification de Electron en el principal): la fila
  // pinta el dato de la foto, boot.noticesOsChannel.
  // E8: las filas de la zona «Avisos» que la etapa añade: el
  // texto en las notificaciones (§5.3), el residente y el
  // arranque con el sistema (paso 6, en el orden de la
  // decisión 3). El arranque enseña el estado leído de su
  // fuente real del SO, que el bootstrap sirve.
  const [noticeShowText, setNoticeShowText] = useState<boolean>(boot.noticesShowText ?? true);
  const [noticeResident, setNoticeResident] = useState<boolean>(boot.noticesResident ?? false);
  const [noticeResidentUndecided] = useState<boolean>(boot.noticesResident === null || boot.noticesResident === undefined);
  const [noticeAutostart, setNoticeAutostart] = useState<boolean>(boot.noticesAutostart ?? false);
  const names: Record<string, string> = {
    security: P("security"),
    tone: lookup(s, "personalitySettings", "title"),
    models: P("models"),
    knowledge: P("packsTab"),
    appearance: P("appearance"),
    language: P("language"),
    voice: lookup(s, "voiceSettings", "title"),
    memory: P("navMemory"),
    notices: lookup(s, "noticesSettings", "title"),
    about: P("about"),
  };
  // T-UI-C (UI-13): el buscador busca ajustes, en la
  // forma del móvil. El índice se construye desde los
  // propios locales (settingsSearch.ts) y casa el
  // contenido de cada pestaña, no solo su título. Con
  // consulta, el cuerpo pinta la pestaña abierta si
  // casa y, si no casa, la primera que casa: la lista
  // y el cuerpo nunca enseñan dos verdades, y la
  // letra de vacío solo sale cuando el índice entero
  // no casa.
  const searchIndex = useMemo(
    () => buildSettingsSearchIndex(s as unknown as Record<string, unknown>),
    [s],
  );
  const visible = SETTINGS_TABS.filter(
    (t) =>
      query.trim() === "" ||
      foldSettingsSearchText(names[t]).includes(foldSettingsSearchText(query.trim())) ||
      settingsSearchMatches(searchIndex, t, query),
  );
  // Bucle B-2: si la abierta no casa, el cuerpo va a
  // la primera visible que contiene la consulta como
  // palabra completa, y solo si ninguna la contiene
  // entera cae a la primera que casa por subcadena:
  // la primitiva de subcadena ya no roba el cuerpo
  // hacia una pestaña que solo trae la palabra
  // dentro de otra. La lista lateral no cambia:
  // sigue enseñando toda pestaña que casa.
  // Espejo de H-10: el estado de los permisos del agente que la
  // foto sirve; sin estado en la foto, nada cuenta como leído.
  const permState = boot.disabledToolsState ?? "pending";
  const shownTab =
    query.trim() !== "" && !visible.includes(tab as (typeof SETTINGS_TABS)[number]) && visible.length > 0
      ? (visible.find((t) => settingsSearchWholeWordMatches(searchIndex, t, query)) ?? visible[0])
      : tab;
  // UI B · UI-10: el aterrizaje del buscador. Con la
  // consulta viva y la pestaña ya derivada, el
  // resolvedor por dueño nombra la tarjeta que
  // contiene lo buscado; el efecto, tras pintar, la
  // trae a la vista y la marca un instante (1,6 s).
  // El desplazamiento es suave salvo que la persona
  // pida movimiento reducido. Sin dueño (null), no
  // hay desplazamiento: la pestaña derivada es todo
  // lo que la búsqueda promete.
  useEffect(() => {
    if (query.trim() === "") return;
    const anchor = settingsSearchLanding(
      boot.strings as Record<string, unknown>,
      shownTab,
      query,
    );
    if (!anchor) return;
    const el = document.querySelector(`[data-search-anchor~="${anchor}"]`);
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    el.classList.add("search-hit");
    const t = window.setTimeout(() => el.classList.remove("search-hit"), 1600);
    return () => {
      window.clearTimeout(t);
      el.classList.remove("search-hit");
    };
  }, [query, shownTab, boot]);
  return (
    <div className="settings-shell">
      <nav className="settings-nav">
        <div className="field">
          <input
            type="search"
            placeholder={P("settingsSearch")}
            aria-label={P("settingsSearch")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {visible.map((t) => (
          <button key={t} className={`nav-item${shownTab === t ? " active" : ""}`} onClick={() => setTab(t)}>
            {names[t]}
          </button>
        ))}
        {visible.length === 0 && <p className="muted">{P("settingsEmpty")}</p>}
        <button className="nav-item" onClick={goLibrary}>
          <Icon name="knowledge" size={20} /> {lookup(s, "aboutScreen", "guideLink")}
        </button>
      </nav>
      <div className="settings-body">
        <div className="view-column">
          {shownTab === "security" && (
            <div className="card" data-search-anchor="securityStatus pc:security pc:password pc:vault">
              <h3>{P("security")}</h3>
              <p>{P("securityBody")}</p>
              <p>{P("passwordFixedNote")}</p>
              {boot.vault.unlocked ? (
                <Button label={P("vaultLock")} icon="lock" variant="secondary" onClick={() => void window.nido.vaultLock()} />
              ) : null}
            </div>
          )}
          {shownTab === "security" && boot.vault.unlocked && (
            <>
              <VaultBackupCard
                P={P}
                rotationOutcome={boot.rotationOutcome ?? null}
                surgeryOutcome={
                  boot.surgeryOutcome?.gesture === "restore" ? boot.surgeryOutcome : null
                }
              />
              <VaultMemoryCard P={P} />
              <VaultWipeCard
                P={P}
                surgeryOutcome={boot.surgeryOutcome?.gesture === "wipe" ? boot.surgeryOutcome : null}
              />
            </>
          )}
          {shownTab === "security" && boot.vault.unlocked && (
            <div className="card" data-search-anchor="pcLocalApi">
              <LocalApiCard s={s} />
            </div>
          )}
          {shownTab === "security" && boot.vault.unlocked && (
            <div className="card" data-search-anchor="networkLog settingsMore">
              <h3>{lookup(s, "settingsMore", "checkSection")}</h3>
              <NetworkLogCard s={s} />
            </div>
          )}
          {shownTab === "tone" && (
            <div className="card" data-search-anchor="personalitySettings personalities pc:toneCustomLabel pc:toneCustomPlaceholder pc:toneCustomSave">
              <h3>{lookup(s, "personalitySettings", "title")}</h3>
              {PERSONALITY_IDS.map((id) => (
                <label key={id} className="row-line">
                  <span>
                    {lookup(s, "personalities", `${id}.label`)}
                    <span className="hint-line">
                      {lookup(s, "personalities", `${id}.description`)}
                    </span>
                  </span>
                  <input
                    type="radio"
                    name="personality"
                    checked={boot.personality === id}
                    onChange={() =>
                      void window.nido.settingsSet({ personality: id }).then(() => refresh())
                    }
                  />
                </label>
              ))}
              {boot.personality === "custom" && (
                <div className="field mt-3">
                  <label htmlFor="settings-tone-custom">{P("toneCustomLabel")}</label>
                  <textarea
                    id="settings-tone-custom"
                    rows={5}
                    value={customText ?? boot.customSystemPrompt ?? ""}
                    placeholder={P("toneCustomPlaceholder")}
                    onChange={(e) => setCustomText(e.target.value)}
                  />
                  <Button
                    label={P("toneCustomSave")}
                    icon="check"
                    onClick={() =>
                      void window.nido
                        .settingsSet({ customSystemPrompt: customText ?? boot.customSystemPrompt ?? "" })
                        .then((r) => {
                          if (r.ok) setCustomText(null);
                          return refresh();
                        })
                    }
                  />
                </div>
              )}
              {/* AJ-3: la fila de píldoras del tope de tokens,
                  la del móvil, en la misma tarjeta: el
                  encabezado y la nota de personalitySettings,
                  las opciones de MAX_TOKENS_OPTIONS, la
                  elegida marcada desde la foto y la escritura
                  por el canal con su refresco, como las
                  radios de arriba. */}
              <div className="row-line mt-3">
                <span>{lookup(s, "personalitySettings", "maxOutputTokens")}</span>
                <span className="row-tight">
                  {MAX_TOKENS_OPTIONS.map((n) => (
                    <button
                      key={n}
                      className={`chip-toggle${boot.maxTokens === n ? " on" : ""}`}
                      aria-pressed={boot.maxTokens === n}
                      onClick={() =>
                        void window.nido.settingsSet({ maxTokens: n }).then(() => refresh())
                      }
                    >
                      {n.toLocaleString(boot.prefs.lang === "en" ? "en-US" : boot.prefs.lang === "pt" ? "pt-BR" : "es-ES")}
                    </button>
                  ))}
                </span>
              </div>
              <p className="muted small">
                {lookup(s, "personalitySettings", "maxOutputTokensNote")}
              </p>
            </div>
          )}
          {shownTab === "tone" && (
            <div className="card" data-search-anchor="agentPermissions">
              {/* La tarjeta del agente entera, como la del móvil:
                  la mitad de historial (O-12: el almacén guardado
                  y su deshacer, por los canales nido:action-log-*)
                  sobre la mitad de permisos (bloque de cableado,
                  pieza 1). La lista de permisos es la viva del
                  manifiesto (LOCAL_TOOLS) y el estado es la foto
                  del bootstrap, la misma que la marca de la guía
                  lee. El interruptor es controlado por esa foto:
                  al moverlo se escribe por el canal y se relee el
                  bootstrap; si la escritura vuelve ok: false, la
                  foto no cambia y el interruptor vuelve a su
                  estado anterior, sin fingir el cambio. */}
              <AgentHistory s={s} />
              <h3>{lookup(s, "agentPermissions", "toolsTitle")}</h3>
              <p>{lookup(s, "agentPermissions", "toolsBody")}</p>
              {/* Espejo de H-10 del móvil (PR #470 y #474): si la
                  lista no se leyó (pending) o no se pudo leer
                  (unreadable), los interruptores quedan bloqueados
                  — guardar una lista parcial pisaría la guardada —
                  y todas las herramientas cuentan como apagadas.
                  Con la lista ilegible, la salida: empezar con
                  todas apagadas guarda primero la lista completa
                  por el canal de ajustes (que la confirma y quita
                  la marca de «sin confirmar») y solo entonces la
                  foto nueva desbloquea los interruptores; si el
                  guardado falla, la foto sigue ilegible y todo
                  sigue apagado. */}
              {permState !== "loaded" && (
                <div>
                  <p>
                    {lookup(
                      s,
                      "agentPermissions",
                      permState === "unreadable" ? "permsUnreadable" : "permsPending",
                    )}
                  </p>
                  {permState === "unreadable" && (
                    <>
                      {/* Espejo de H-3 del móvil: con el bloqueo
                          por daño, el texto dice que bloquear y
                          desbloquear no lo arregla (se vuelve a
                          leer el mismo fichero) y apunta a la
                          salida; con el pasajero se conserva la
                          pista de siempre. */}
                      <p>
                        {lookup(
                          s,
                          "agentPermissions",
                          boot.disabledToolsUnreadableKind === "damaged"
                            ? "permsDamaged"
                            : "permsStartAllOffHint",
                        )}
                      </p>
                      <Button
                        label={lookup(s, "agentPermissions", "permsStartAllOff")}
                        icon="lock"
                        variant="secondary"
                        onClick={() => {
                          void window.nido
                            .settingsSet({ disabledTools: LOCAL_TOOLS.map((t) => t.name) })
                            .then(() => refresh());
                        }}
                      />
                    </>
                  )}
                </div>
              )}
              {LOCAL_TOOLS.map((tool) => {
                const current = boot.disabledTools ?? [];
                const enabled = permState === "loaded" && !current.includes(tool.name);
                return (
                  <div key={tool.name} className="row-line">
                    <span>
                      {toolLabel(s, tool.name)}
                      <span className="hint-line">
                        {toolDescription(s, tool.name)}
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      checked={enabled}
                      disabled={permState !== "loaded"}
                      aria-label={fill(lookup(s, "agentPermissions", "toggleLabel"), { tool: toolLabel(s, tool.name) })}
                      onChange={() => {
                        const next = enabled
                          ? [...current, tool.name]
                          : current.filter((n) => n !== tool.name);
                        void window.nido.settingsSet({ disabledTools: next }).then(() => refresh());
                      }}
                    />
                  </div>
                );
              })}
            </div>
          )}
          {shownTab === "tone" && boot.vault.unlocked && (
            <div className="card" data-search-anchor="pcMcp">
              <McpCard s={s} />
            </div>
          )}
          {shownTab === "models" && (
            <div className="card" data-search-anchor="modelLoadErrorCard catalogItemCard ramBudget pc:model pc:measured pc:load pc:recommendation pc:machine">
              <h3>{P("models")}</h3>
              <Button label={P("navModels")} icon="models" onClick={goModels} />
            </div>
          )}
          {shownTab === "knowledge" && (
            <>
              <PacksTab boot={boot} refresh={refresh} />
              <DocumentsCard boot={boot} />
            </>
          )}
          {shownTab === "appearance" && (
            <div className="card" data-search-anchor="interfaceSettings themeSelector pc:font pc:appearance pc:sendWithEnter pc:sendWithEnterHint pc:themeSystem pc:themeDaylight pc:themeNight">
              <h3 id="settings-appearance-title">{P("appearance")}</h3>
              {/* Auditoría 2026-12-15 (PF18): cada juego de radios es un
                  grupo con nombre, para que el lector diga a qué
                  pregunta responde cada opción. */}
              <div role="radiogroup" aria-labelledby="settings-appearance-title">
              <label className="row-line">
                <span>{P("themeSystem")}</span>
                <input
                  type="radio"
                  name="theme"
                  checked={boot.prefs.theme === "system"}
                  onChange={() => void window.nido.prefsSet({ theme: "system" }).then(() => refresh())}
                />
              </label>
              <label className="row-line">
                <span>{P("themeDaylight")}</span>
                <input
                  type="radio"
                  name="theme"
                  checked={boot.prefs.theme === "daylight"}
                  onChange={() => void window.nido.prefsSet({ theme: "daylight" }).then(() => refresh())}
                />
              </label>
              <label className="row-line">
                <span>{P("themeNight")}</span>
                <input
                  type="radio"
                  name="theme"
                  checked={boot.prefs.theme === "night"}
                  onChange={() => void window.nido.prefsSet({ theme: "night" }).then(() => refresh())}
                />
              </label>
              </div>
              <div className="row-line">
                <span id="settings-font-size-title">{P("fontSize")}</span>
                <span />
              </div>
              <div role="radiogroup" aria-labelledby="settings-font-size-title">
              {FONT_SCALE_STEPS.map((step) => (
                <label key={step.id} className="row-line">
                  <span>{P(FONT_STEP_LABELS[step.id])}</span>
                  <input
                    type="radio"
                    name="font-scale"
                    checked={(boot.fontScaleStep ?? "standard") === step.id}
                    onChange={() =>
                      void window.nido
                        .settingsSet({ fontScaleStep: step.id })
                        .then(() => refresh())
                    }
                  />
                </label>
              ))}
              </div>
              <label className="row-line">
                <span>{P("sendWithEnter")}</span>
                <input
                  type="checkbox"
                  checked={boot.sendOnEnter ?? true}
                  onChange={(e) =>
                    void window.nido.settingsSet({ sendOnEnter: e.target.checked }).then(() => refresh())
                  }
                />
              </label>
              <div className="muted">{P("sendWithEnterHint")}</div>
            </div>
          )}
          {shownTab === "language" && (
            <div className="card" data-search-anchor="multilingual pc:language">
              <h3 id="settings-language-title">{P("language")}</h3>
              <div role="radiogroup" aria-labelledby="settings-language-title">
              {(["es", "en", "pt"] as const).map((lang) => (
                <label key={lang} className="row-line">
                  <span lang={lang}>{lang === "es" ? "Español" : lang === "en" ? "English" : "Português"}</span>
                  <input
                    type="radio"
                    name="lang"
                    checked={boot.prefs.lang === lang}
                    onChange={() => void window.nido.prefsSet({ lang }).then(() => refresh())}
                  />
                </label>
              ))}
              </div>
            </div>
          )}
          {shownTab === "voice" && <VoiceSection boot={boot} refresh={refresh} />}
          {shownTab === "memory" && <MemoryView boot={boot} />}
          {shownTab === "notices" && (
            <>
            <div className="card" data-search-anchor="noticesSettings noticesView noticesDispatch noticesResidentCard">
              <h3>{lookup(s, "noticesSettings", "title")}</h3>
              <div className="row-line">
                <span>{lookup(s, "noticesSettings", "permissionTitle")}</span>
                <span>
                  {boot.noticesOsChannel ? lookup(s, "noticesSettings", "stateChannelOn") : lookup(s, "noticesSettings", "stateChannelOff")}
                </span>
              </div>
              <p className="muted">{lookup(s, "noticesSettings", "permissionBody")}</p>
              <p className="muted">{lookup(s, "noticesSettings", "intervalNote")}</p>
              <label className="row-line">
                <span>{lookup(s, "noticesSettings", "showTextTitle")}</span>
                <input
                  type="checkbox"
                  checked={noticeShowText}
                  onChange={(e) => {
                    const next = e.target.checked;
                    void window.nido.settingsSet({ noticesShowText: next }).then((r) => {
                      if (r.ok) setNoticeShowText(next);
                    });
                  }}
                />
              </label>
              <label className="row-line">
                <span>{lookup(s, "noticesSettings", "residentTitle")}</span>
                <input
                  type="checkbox"
                  checked={noticeResident}
                  onChange={(e) => {
                    const next = e.target.checked;
                    void window.nido.settingsSet({ noticesResident: next }).then((r) => {
                      if (r.ok) setNoticeResident(next);
                    });
                  }}
                />
              </label>
              <p className="muted">{lookup(s, "noticesSettings", "residentBody")}</p>
              {noticeResidentUndecided && (
                <p className="muted">{lookup(s, "noticesSettings", "residentUndecided")}</p>
              )}
              <label className="row-line">
                <span>{lookup(s, "noticesSettings", "autostartTitle")}</span>
                <input
                  type="checkbox"
                  checked={noticeAutostart}
                  onChange={(e) => {
                    const next = e.target.checked;
                    void window.nido.settingsSet({ noticesAutostart: next }).then((r) => {
                      if (r.ok) setNoticeAutostart(next);
                    });
                  }}
                />
              </label>
              <p className="muted">{lookup(s, "noticesSettings", "autostartBody")}</p>
              <p className="muted">{lookup(s, "noticesSettings", "residentCost")}</p>
              <div className="row-line">
                <span>{lookup(s, "noticesSettings", "custodyTitle")}</span>
                <span>
                  {boot.noticesCustody && boot.noticesCustody !== "unavailable"
                    ? lookup(s, "noticesSettings", "custodyBody").replace("{backend}", boot.noticesCustody)
                    : lookup(s, "noticesSettings", "custodyUnavailable")}
                </span>
              </div>
            </div>
            {/* E8 (paso 8, forma A): la tarjeta de tareas
                programadas, en esta misma zona del ejecutor,
                titulada por scheduledTasks.title. */}
            <ScheduledTasksCard strings={s} lang={boot.prefs.lang} />
            </>
          )}
          {shownTab === "about" && <AboutTab boot={boot} goLibrary={goLibrary} />}
        </div>
      </div>
    </div>
  );
}

// La tarjeta de documentos personales de «base de
// conocimiento y documentos» (E6, paso 7): el gesto de
// añadir — el selector es el input del renderizador y las
// rutas viajan por webUtils, como en los paquetes — y el
// resultado con su nombre. La gestión de lo importado (la
// Biblioteca con su presupuesto) es la superficie del paso 8;
// esta tarjeta promete solo lo que ya funciona: importar,
// preguntar y abrir la cita en su página.
export function DocumentsCard({ boot }: { boot: Boot }) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [warnLines, setWarnLines] = useState<string[]>([]);
  const [evictedLine, setEvictedLine] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const importFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const paths = Array.from(files).map((f) => window.nido.docFilePath(f)).filter((p) => p.length > 0);
    if (paths.length === 0) return;
    setBusy(true);
    setNotice(null);
    setWarnLines([]);
    setEvictedLine(null);
    const r = await window.nido.documentsImport(paths);
    setBusy(false);
    if (r.ok) {
      // A-U4 (pieza 3): si la importación entró degradada
      // por el modelo ausente, la letra nombra el hecho y
      // su remedio; manda sobre el aviso de lectura parcial
      // porque es la causa que la persona puede remediar,
      // y las líneas por fichero de B-2 siguen debajo con
      // su detalle.
      setNotice(
        r.searchPending
          ? fill(P("docsImportedNoSearch"), { name: r.name ?? "" })
          : r.warnings && r.warnings.length > 0
            ? fill(P("docsImportedWarn"), { name: r.name ?? "" })
            : fill(P("docsImported"), { name: r.name ?? "" }),
      );
      // B-2: bajo el titular, las líneas por fichero que la
      // misma respuesta ya trae (nombre y razón en letra).
      setWarnLines((r.warnings ?? []).map((w) => warningLine(P, w)));
      // Ronda 15 (H-2): si la pasada de presupuesto retiró
      // colecciones para hacer sitio a esta importación, la
      // tarjeta lo nombra en el momento del hecho — la
      // expulsión solo puede ocurrir dentro de este gesto.
      if (r.evictedNames && r.evictedNames.length > 0) {
        setEvictedLine(fill(P("docsEvicted"), { names: r.evictedNames.join(", ") }));
      }
    } else {
      setNotice(P("docsFailed"));
    }
  };

  return (
    <div className="card" data-search-anchor="personalDocumentsManager guideLibrary">
      <h3>{P("docsTitle")}</h3>
      <p>{P("docsRule")}</p>
      {notice && <p>{notice}</p>}
      {evictedLine && <p>{evictedLine}</p>}
      {warnLines.length > 0 && (
        <ul className="lib-docs-files">
          {warnLines.map((l, i) => (
            <li key={`${i}-${l}`}>{l}</li>
          ))}
        </ul>
      )}
      <div className="mt-3">
        <Button label={busy ? P("docsImporting") : P("docsAdd")} icon="upload" loading={busy} disabled={busy} onClick={() => fileInputRef.current?.click()} />
        <input
          hidden
          ref={fileInputRef}
          type="file"
          multiple
          accept=".txt,.md,.markdown,.csv,.json,.html,.htm,.xml,.log,.pdf,.png,.jpg,.jpeg,.webp,.gif,.bmp"
          onChange={(e) => {
            void importFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
