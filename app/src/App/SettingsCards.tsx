/**
 * Las tarjetas de ajustes: voz, bóveda, copia, borrado, historial del agente
 * y registro de red. Salieron de App.tsx sin cambios.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { networkLogView } from "./networkLogRows.ts";
import { setReserveOffered, systemVoicePresent } from "./voicePort.ts";
import { voiceSurfaceState } from "../../../src/voice/voiceSurface.js";
import { type ActionLogRow, type Boot, type NetworkLogRow, type VoiceAssetRow } from "./appTypes.ts";
import { type Strings, fill, lookup, toolLabel } from "./appShared.tsx";
import { Button } from "../kit/index.ts";
import { localeTag, numberLang } from "../../../src/i18n/numberFormat.js";

// ---------------------------------------------------------------------
// S-9 · Ajustes de dos paneles y el Acerca de
// ---------------------------------------------------------------------

export const SETTINGS_TABS = ["security", "tone", "models", "knowledge", "appearance", "language", "voice", "memory", "notices", "about"] as const;

// E11 (paso 6): los nombres de los cinco escalones de
// tamaño, en el grupo pcSurface de los locales.
export const FONT_STEP_LABELS: Record<string, string> = {
  small: "fontStepSmall",
  compact: "fontStepCompact",
  standard: "fontStepStandard",
  large: "fontStepLarge",
  "extra-large": "fontStepExtraLarge",
};

export const PERSONALITY_IDS = ["succinct", "detailed", "summary", "custom"] as const;

/**
 * La sección Voz de Ajustes (E9 paso 5): los tres gobiernos
 * (dictado, lectura en voz alta, oferta de la reserva del
 * sistema), el estado honesto de la voz con su nombre
 * (H-5) y la tarjeta de activos de voz (firma 3) con la
 * cuenta antes de descargar (H-7). La reserva es solo de
 * lectura: el dictado de PC es local por construcción y no
 * tiene reserva del sistema en ninguna forma (D-1 forma C).
 */
export function VoiceSection({ boot, refresh }: { boot: Boot; refresh: () => Promise<void> }) {
  const s = boot.strings as Strings;
  const V = (k: string) => lookup(s, "voiceSettings", k);
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [dictate, setDictate] = useState(boot.voiceInputEnabled ?? true);
  const [readAloud, setReadAloud] = useState(boot.readAloudEnabled ?? false);
  const [reserve, setReserve] = useState(boot.voiceSystemReserveEnabled ?? true);
  const [speechLocal, setSpeechLocal] = useState(false);
  // Cura V10 (ronda 7): la escucha tiene su propia línea de
  // estado, cobrada del canal del motor de escucha: la
  // cabecera de la sección habla de la lectura (su función
  // de estado no se toca) y esta línea dice si el dictado
  // está listo, sin que una prometa lo que la otra no tiene.
  const [listenLocal, setListenLocal] = useState(false);
  // E-EST-12 (pierna de veredicto): la sonda del motor
  // asienta esta bandera al resolverse O al rechazarse.
  // Sin ella, el veredicto nacía dictado desde el primer
  // instante («sin voz local» con speechLocal en falso),
  // antes de que la comprobación respondiera.
  const [checked, setChecked] = useState(false);
  const [systemPresent, setSystemPresent] = useState(false);
  // E-EST-12 (pierna de lista): las filas nacen en null
  // (no cargadas) con su bandera de fallo. El catálogo de
  // activos es fijo, así que la ausencia de filas siempre
  // es carga o fallo, nunca un vacío verdadero; nacer en
  // [] pintaba ese silencio sin palabra. La bandera solo
  // manda sin dato: la recarga tras instalar conserva las
  // filas que ya hay.
  const [rows, setRows] = useState<VoiceAssetRow[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [installing, setInstalling] = useState<string | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void window.nido
      .voiceSpeakState()
      .then((r) => {
        if (live) {
          setSpeechLocal(r?.ok === true && r.state === "onDevice");
          setChecked(true);
        }
      })
      .catch(() => {
        if (live) setChecked(true);
      });
    // Cura V10: el motor de escucha se cobra en el mismo
    // efecto de montaje que el de lectura.
    void window.nido
      .voiceEngineState()
      .then((r) => {
        if (live) setListenLocal(r?.ok === true && r.state === "onDevice");
      })
      .catch(() => {});
    const checkVoices = () => {
      if (live) setSystemPresent(systemVoicePresent());
    };
    checkVoices();
    window.speechSynthesis?.addEventListener?.("voiceschanged", checkVoices);
    return () => {
      live = false;
      window.speechSynthesis?.removeEventListener?.("voiceschanged", checkVoices);
    };
  }, []);

  const loadRows = useCallback(async () => {
    const r = await window.nido.voiceAssets().catch(() => null);
    if (r?.ok && r.rows) {
      setRows(r.rows);
      setLoadFailed(false);
    } else {
      setLoadFailed(true);
    }
  }, []);
  useEffect(() => {
    void loadRows();
  }, [loadRows]);
  useEffect(() => {
    const off = window.nido.onVoiceAssetProgress((p) => {
      setProgress((cur) => ({
        ...cur,
        [p.id]: p.total > 0 ? Math.floor((p.done / p.total) * 100) : 0,
      }));
    });
    return off;
  }, []);

  const state = voiceSurfaceState({
    speechLocal,
    reserveOffered: reserve,
    systemVoicePresent: systemPresent,
  });

  const toggle = (
    key: "voiceInputEnabled" | "readAloudEnabled" | "voiceSystemReserveEnabled",
    next: boolean,
    apply: (v: boolean) => void,
  ) => {
    // Cargo 4 · P-V3: el estado solo se aplica cuando la
    // escritura confirma (la forma de MemoryView): aplicar
    // antes y descartar el resultado pintaba un interruptor
    // encendido que el almacén no había guardado.
    void window.nido.settingsSet({ [key]: next }).then((r) => {
      if (r.ok) {
        apply(next);
        if (key === "voiceSystemReserveEnabled") setReserveOffered(next);
      }
      void refresh();
    });
  };

  // H-4: el fallo de instalación del activo se nombra por
  // su razón, con claves de esta sección: la palabra
  // «error» a secas y el crudo dejan de pintarse.
  const installFailText = (reason?: string): string => {
    switch (reason) {
      case "locked":
        return V("installLocked");
      case "unknown-asset":
        return V("installUnknown");
      case "already-installing":
        return V("installBusy");
      case "install-failed":
      default:
        return V("installFailed");
    }
  };

  const install = async (id: string) => {
    setInstalling(id);
    setInstallError(null);
    const r = await window.nido.voiceAssetInstall(id).catch(() => null);
    setInstalling(null);
    setProgress((cur) => {
      const next = { ...cur };
      delete next[id];
      return next;
    });
    if (!r?.ok) setInstallError(installFailText(r?.reason));
    await loadRows();
    // El estado de los motores puede haber nacido con la descarga.
    const st = await window.nido.voiceSpeakState().catch(() => null);
    if (st?.ok) setSpeechLocal(st.state === "onDevice");
    // Cura V10: la escucha se recobra tras instalar, como la lectura.
    const eng = await window.nido.voiceEngineState().catch(() => null);
    if (eng?.ok) setListenLocal(eng.state === "onDevice");
  };

  const mb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1_000_000))} MB`;

  return (
    <div className="card" data-search-anchor="voiceSettings voiceInputAlert">
      <h3>{V("title")}</h3>
      <p>
        {!checked ? V("stateChecking") : state === "local" ? V("stateLocal") : state === "reserve" ? V("stateReserve") : V("stateNone")}
      </p>
      <p className="muted">
        {listenLocal ? V("listenReady") : V("listenMissing")}
      </p>
      <label className="row-line">
        <span>
          {V("dictateLabel")}
          <span className="hint-line">
            {V("dictateBody")}
          </span>
        </span>
        <input
          type="checkbox"
          checked={dictate}
          onChange={(e) => toggle("voiceInputEnabled", e.target.checked, setDictate)}
        />
      </label>
      <label className="row-line">
        <span>
          {V("readAloudLabel")}
          <span className="hint-line">
            {V("readAloudBody")}
          </span>
        </span>
        <input
          type="checkbox"
          checked={readAloud}
          onChange={(e) => toggle("readAloudEnabled", e.target.checked, setReadAloud)}
        />
      </label>
      <label className="row-line">
        <span>
          {V("reserveLabel")}
          <span className="hint-line">
            {V("reserveBody")}
          </span>
        </span>
        <input
          type="checkbox"
          checked={reserve}
          onChange={(e) =>
            toggle("voiceSystemReserveEnabled", e.target.checked, setReserve)
          }
        />
      </label>
      <span className="section-label">{V("assetsTitle")}</span>
      <p className="muted">{V("assetsNote")}</p>
      {rows === null && (
        <p className="muted">{loadFailed ? V("assetsLoadFailed") : V("assetsLoading")}</p>
      )}
      {rows?.map((row) => (
        <div key={row.id} className="row-line">
          <span>
            {row.label}
            <span className="hint-line">
              {mb(row.archiveBytes)} · {row.license}
            </span>
          </span>
          {row.state === "installed" && row.verified ? (
            <span>{V("installed")}</span>
          ) : installing === row.id ? (
            <span>{V("downloading")} {progress[row.id] ?? 0}%</span>
          ) : (
            <Button label={P("actionDownload")} icon="download" variant="secondary" onClick={() => void install(row.id)} />
          )}
        </div>
      ))}
      {installError && <p className="view-notice">{installError}</p>}
      <p className="muted">{V("memoryNote")}</p>
      <p className="muted">{V("provisionalNote")}</p>
      <p className="muted">{V("ptChainNote")}</p>
    </div>
  );
}

// ---------------------------------------------------------------------
// E11 (O-1·E11) · El respaldo y la rotación en Seguridad,
// dentro de la sesión de la bóveda: los gestos expresos
// de la persona y ninguno más. El respaldo pide su
// contraseña propia (distinta de la de la bóveda) y el
// destino en el diálogo de guardar; la rotación pide la
// credencial otra vez y su confirmación, y termina en
// reinicio: se ejecuta al desbloquear, antes de abrir
// ninguna base. Restaurar (S-1) elige el fichero, lo
// enseña antes de tocar nada (la vista previa del
// principal) y solo sustituye con la aceptación del
// aviso y las dos contraseñas, terminando también en
// reinicio. Borrar todo (PAQ-2) vive en su propia
// tarjeta, debajo de esta. Con la bóveda bloqueada las
// tarjetas ni se ofrecen (las monta solo la sesión
// abierta).
// ---------------------------------------------------------------------

/** La forma de los conteos de la memoria portable, la del
 * núcleo (memoryExport.pure: memoryExportCounts) y, con
 * `skipped`, la de la fusión al importar. */
export interface PortableMemoryCounts {
  facts: number;
  people: number;
  notes: number;
  reminders: number;
  preferences: number;
  dailyLog: number;
}

/** Memoria portable (CPC-3): la tarjeta hermana de la del
 * respaldo, en la misma pestaña y bajo la misma condición
 * (la sesión abierta). Exporta la memoria del agente (hechos,
 * personas, notas, recordatorios pendientes, preferencias y
 * diario) como un fichero age con una clave nueva por
 * exportación, e importa ficheros del mismo formato, también
 * los del móvil. No es el respaldo entero: no incluye
 * contactos ni calendario, y hay que decirlo en la tarjeta
 * (I-3 del diseño). La clave de una exportación se enseña
 * una vez en el panel del gesto y no se guarda en ningún
 * sitio: al cerrar el panel, la clave y los conteos salen
 * del estado del render. Importar es elegir el fichero,
 * pegar la clave, ver la previa con sus conteos y confirmar;
 * la fusión nunca borra ni sustituye. */
export function VaultMemoryCard({ P }: { P: (k: string) => string }) {
  const [busy, setBusy] = useState<"export" | "preview" | "import" | null>(null);
  // PS6: la contraseña de la bóveda, otra vez, antes de exportar.
  const [memoryVaultPassword, setMemoryVaultPassword] = useState("");
  const [exported, setExported] = useState<{
    fileName: string;
    identity: string;
    counts: PortableMemoryCounts;
  } | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [keyCopied, setKeyCopied] = useState(false);
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const [importPath, setImportPath] = useState<string | null>(null);
  const [keyText, setKeyText] = useState("");
  const [preview, setPreview] = useState<{
    counts: PortableMemoryCounts;
    exportedAt: string;
    appVersion: string;
  } | null>(null);
  const [imported, setImported] = useState<(PortableMemoryCounts & { skipped: number }) | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);

  // El mapa de razones de los tres canales: cada código
  // tipado de la pieza tiene su letra, como en la tarjeta
  // del respaldo.
  const failNote = (reason?: string): string => {
    switch (reason) {
      case "locked":
        return P("vaultMemoryLocked");
      case "no-dest":
        return P("vaultMemoryNoDest");
      case "reauth-failed":
        return P("vaultExportReauthFailed");
      case "export-failed":
        return P("vaultMemoryExportFailed");
      case "read-failed":
        return P("vaultMemoryReadFailed");
      case "bad-key":
        return P("vaultMemoryBadKey");
      case "wrong-key":
        return P("vaultMemoryWrongKey");
      case "damaged":
        return P("vaultMemoryDamaged");
      case "not-json":
        return P("vaultMemoryNotJson");
      case "wrong-format":
        return P("vaultMemoryWrongFormat");
      case "unsupported-version":
        return P("vaultMemoryUnsupportedVersion");
      case "invalid":
        return P("vaultMemoryInvalid");
      case "too-large":
        return P("vaultMemoryTooLarge");
      case "import-failed":
      default:
        return P("vaultMemoryImportFailed");
    }
  };

  const countsLine = (c: PortableMemoryCounts): string => fill(P("vaultMemoryCounts"), { ...c });

  const doExport = async () => {
    setBusy("export");
    setExportNote(null);
    setExported(null);
    setKeyCopied(false);
    try {
      // El nombre por defecto del formato (núcleo:
      // memoryExportFileName, la fecha local de quien exporta).
      const now = new Date();
      const name = `nido-memory-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}.json.age`;
      const d = await window.nido.exportSaveDialog({ defaultName: name });
      if (!d.ok || !d.path) return; // cancelado: no se escribe nada
      const r = await window.nido.memoryExport({ destPath: d.path, vaultPassword: memoryVaultPassword });
      setMemoryVaultPassword("");
      if (r.ok && r.identity && r.counts) {
        setExported({ fileName: r.fileName ?? name, identity: r.identity, counts: r.counts });
      } else {
        setExportNote(failNote(r.reason));
      }
    } catch {
      setExportNote(failNote("export-failed"));
    } finally {
      setBusy(null);
    }
  };

  const closeExportPanel = () => {
    // Al cerrar, la clave sale del estado del render: la
    // tarjeta no la guarda, como la capa del móvil sale de
    // la pantalla.
    setExported(null);
    setKeyCopied(false);
  };

  const onImportFile = (f: File | null) => {
    if (!f) return;
    setImportNote(null);
    setPreview(null);
    setImported(null);
    const p = window.nido.docFilePath(f);
    if (!p) {
      setImportPath(null);
      setImportNote(failNote("read-failed"));
      return;
    }
    setImportPath(p);
  };

  const doPreview = async () => {
    if (!importPath) return;
    setBusy("preview");
    setImportNote(null);
    setImported(null);
    try {
      const r = await window.nido.memoryImportPreview({ srcPath: importPath, keyText });
      if (r.ok && r.counts) {
        setPreview({
          counts: r.counts,
          exportedAt: r.exportedAt ?? "",
          appVersion: r.appVersion ?? "",
        });
      } else {
        setPreview(null);
        setImportNote(failNote(r.reason));
      }
    } catch {
      setPreview(null);
      setImportNote(failNote("import-failed"));
    } finally {
      setBusy(null);
    }
  };

  const doImport = async () => {
    if (!importPath || !preview) return;
    setBusy("import");
    setImportNote(null);
    try {
      // El gesto vuelve a descifrar y validar el fichero
      // entero en el principal: lo que se fusiona es lo
      // revalidado en este gesto, no la previa.
      const r = await window.nido.memoryImport({ srcPath: importPath, keyText });
      if (r.ok && r.counts) {
        setImported(r.counts);
        setPreview(null);
        setKeyText("");
      } else {
        setImportNote(failNote(r.reason));
      }
    } catch {
      setImportNote(failNote("import-failed"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card vault-memory-card" data-search-anchor="pc:vault">
      <h3>{P("vaultMemoryTitle")}</h3>
      <p>{P("vaultMemoryBody")}</p>
      <p>{P("vaultMemoryScope")}</p>
      <h3>{P("vaultMemoryExportTitle")}</h3>
      <p>{P("vaultMemoryExportBody")}</p>
      <div className="field">
        <label htmlFor="vault-memory-export-password">{P("vaultRotatePassword")}</label>
        <input
          id="vault-memory-export-password"
          type="password"
          value={memoryVaultPassword}
          onChange={(e) => setMemoryVaultPassword(e.target.value)}
          autoComplete="current-password"
        />
      </div>
      <Button label={busy === "export" ? P("vaultMemoryExporting") : P("vaultMemoryExport")} icon="download" variant="secondary" disabled={busy != null || memoryVaultPassword.length === 0} onClick={() => void doExport()} />
      {exportNote && <p>{exportNote}</p>}
      {exported && (
        <>
          <p>{fill(P("vaultMemoryExported"), { name: exported.fileName })}</p>
          <p>{countsLine(exported.counts)}</p>
          <p>{P("vaultMemoryKeyOnce")}</p>
          <div className="field">
            <label htmlFor="vault-memory-key">{P("vaultMemoryKeyLabel")}</label>
            <input id="vault-memory-key" type="text" readOnly value={exported.identity} autoComplete="off" />
          </div>
          <Button label={P("vaultMemoryCopyKey")} icon="copy" variant="secondary" onClick={() => { void window.nido.copyText(exported.identity).then(() => setKeyCopied(true)); }} />
          {keyCopied && <p>{P("vaultMemoryKeyCopied")}</p>}
          <Button label={P("vaultMemoryCloseKey")} icon="close" variant="tertiary" onClick={closeExportPanel} />
        </>
      )}
      <h3>{P("vaultMemoryImportTitle")}</h3>
      <p>{P("vaultMemoryImportBody")}</p>
      <input
        hidden
        ref={importFileRef}
        type="file"
        accept=".age"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          e.target.value = "";
          onImportFile(f);
        }}
      />
      <Button label={P("vaultMemoryPick")} icon="upload" variant="secondary" disabled={busy != null} onClick={() => importFileRef.current?.click()} />
      {importPath && (
        <>
          <p>
            {fill(P("vaultMemoryFile"), {
              name: importPath.split(/[\\/]/).pop() ?? importPath,
            })}
          </p>
          <div className="field">
            <label htmlFor="vault-memory-import-key">{P("vaultMemoryKeyLabel")}</label>
            <input
              id="vault-memory-import-key"
              type="text"
              value={keyText}
              onChange={(e) => setKeyText(e.target.value)}
              autoComplete="off"
            />
          </div>
          <Button label={busy === "preview" ? P("vaultMemoryChecking") : P("vaultMemoryPreview")} icon="eye" variant="secondary" disabled={busy != null || keyText.trim().length === 0} onClick={() => void doPreview()} />
        </>
      )}
      {preview && (
        <>
          <p>
            {fill(P("vaultMemoryPreviewFile"), {
              date: preview.exportedAt,
              version: preview.appVersion,
            })}
          </p>
          <p>{countsLine(preview.counts)}</p>
          <Button label={busy === "import" ? P("vaultMemoryImporting") : P("vaultMemoryImport")} icon="upload" disabled={busy != null} onClick={() => void doImport()} />
        </>
      )}
      {imported && (
        <p>
          {countsLine(imported)} {fill(P("vaultMemoryImported"), { skipped: imported.skipped })}
        </p>
      )}
      {importNote && <p>{importNote}</p>}
    </div>
  );
}

export function VaultBackupCard({
  P,
  rotationOutcome,
  surgeryOutcome,
}: {
  P: (k: string) => string;
  rotationOutcome: "done" | "recovered" | "failed" | "blocked" | null;
  surgeryOutcome?: {
    reason: string;
    names?: string[];
    custodyLevel?: string;
    custodyDropped?: boolean;
  } | null;
}) {
  const [backupPassword, setBackupPassword] = useState("");
  // PS6: la contraseña de la bóveda, otra vez, antes de exportar.
  const [backupVaultPassword, setBackupVaultPassword] = useState("");
  const [backupNote, setBackupNote] = useState<string | null>(null);
  const [rotatePassword, setRotatePassword] = useState("");
  const [rotateConfirm, setRotateConfirm] = useState(false);
  const [rotateNote, setRotateNote] = useState<string | null>(null);
  // E-EST-14: el gesto en vuelo de esta tarjeta. Sin él,
  // exportar, rotar, la previa y restaurar corrían mudos:
  // el botón quedaba en su palabra de reposo (y activo)
  // durante esperas largas de cifrado y copia.
  const [busy, setBusy] = useState<"export" | "rotate" | "preview" | "restore" | null>(null);

  // H-5: exportar nombra su fallo por la razón, en la
  // forma de restoreFailNote: el campo de mensaje del
  // manejador deja de consumirse en esta tarjeta (sigue
  // existiendo para el registro del principal).
  const backupFailNote = (reason?: string): string => {
    switch (reason) {
      case "locked":
        return P("vaultBackupLocked");
      case "no-dest":
        return P("vaultBackupNoDest");
      case "no-space":
        return P("vaultNoSpace");
      case "backup-password-short":
        return P("vaultBackupPasswordShort");
      case "reauth-failed":
        return P("vaultExportReauthFailed");
      case "backup-failed":
      default:
        return P("vaultBackupFailed");
    }
  };

  const doExport = async () => {
    // Ronda 13 (H-6): el gesto cuenta como el núcleo
    // (MIN_PASSWORD_CHARS en puntos de código): con
    // .length a secas, una contraseña de 4 caracteres
    // astrales pasaba este portero (8 unidades UTF-16)
    // y el núcleo la rechazaba después con la misma
    // nota que el gesto acababa de declarar buena.
    if ([...backupPassword].length < 8) {
      setBackupNote(P("vaultBackupPasswordShort"));
      return;
    }
    setBusy("export");
    try {
      const d = await window.nido.exportSaveDialog({ defaultName: "nido-respaldo.nidbackup" });
      if (!d.ok || !d.path) return; // cancelado: no se escribe nada
      const r = await window.nido.backupExport({
        destPath: d.path,
        backupPassword,
        vaultPassword: backupVaultPassword,
      });
      setBackupVaultPassword("");
      if (r.ok) {
        setBackupPassword("");
        setBackupNote(fill(P("vaultBackupDone"), { path: d.path }));
      } else {
        setBackupNote(backupFailNote(r.reason));
      }
    } catch {
      // §10.1: la caída del canal también pinta su nota,
      // con la razón genérica de la tarjeta.
      setBackupNote(backupFailNote("backup-failed"));
    } finally {
      setBusy(null);
    }
  };

  const doRotate = async () => {
    setBusy("rotate");
    try {
      const r = await window.nido
        .vaultRotateRequest({ password: rotatePassword })
        .catch(() => null);
      // Si la app no salió, la petición fue rechazada.
      // §10.2: el canal caído (r nulo) pinta su clave
      // propia; ya no cae en silencio. Ronda 13 (H-1):
      // la razón request-not-saved (la escritura de la
      // intención no se confirmó) pinta la misma nota
      // de la petición, no la de la re-autenticación:
      // la contraseña era buena y la nota no puede
      // decir lo contrario.
      if (r === null) setRotateNote(P("vaultRotateRequestFailed"));
      else if (!r.ok && r.reason === "request-not-saved")
        setRotateNote(P("vaultRotateRequestFailed"));
      else if (!r.ok) setRotateNote(P("vaultRotateReauthFailed"));
    } finally {
      setBusy(null);
    }
  };

  // Restaurar (S-1): elegir el fichero trae primero la
  // vista previa del principal (qué trae, cuándo se
  // hizo, si es del formato antiguo); solo con la vista
  // previa buena se enseñan el aviso y los campos, y el
  // botón exige además la aceptación y las contraseñas.
  const restoreFileRef = useRef<HTMLInputElement | null>(null);
  const [restorePath, setRestorePath] = useState<string | null>(null);
  const [restorePreview, setRestorePreview] = useState<{
    version: number;
    createdAt: string;
    entries: string[];
    legacy: boolean;
  } | null>(null);
  const [restoreBackupPassword, setRestoreBackupPassword] = useState("");
  const [restoreVaultPassword, setRestoreVaultPassword] = useState("");
  const [restoreConfirm, setRestoreConfirm] = useState(false);
  const [restoreNote, setRestoreNote] = useState<string | null>(null);

  // H-6: el mapa se completa con las razones que caían a
  // la rama por defecto (locked, notice-required) y la
  // rama por defecto deja de devolver el mensaje crudo
  // del manejador: el parámetro sale de la firma.
  const restoreFailNote = (reason?: string, names?: string[]): string => {
    switch (reason) {
      case "backup-password-wrong":
        return P("vaultRestoreWrongBackupPassword");
      case "backup-password-required":
        return P("vaultRestorePasswordRequired");
      case "reauth-failed":
        return P("vaultRestoreReauthFailed");
      case "too-new":
        return P("vaultRestoreTooNew");
      case "from-phone":
        return P("vaultRestoreFromPhone");
      case "no-space":
        return P("vaultNoSpace");
      case "orphans":
        return fill(P("vaultRestoreOrphans"), { names: (names ?? []).join(", ") });
      case "corrupt":
      case "unreadable":
        return P("vaultRestoreCorrupt");
      case "locked":
        return P("vaultRestoreLocked");
      case "notice-required":
        return P("vaultRestoreNoticeRequired");
      default:
        return P("vaultRestoreFailed");
    }
  };

  // Cargo 4 · P-B1: si la foto trajo el desenlace de un
  // restaurar que falló tras el desmontaje, la nota nace
  // sembrada con él al montar tras el desbloqueo: la
  // persona lee por qué su restaurar no salió, con la
  // misma letra del mapa de razones.
  useEffect(() => {
    if (surgeryOutcome) {
      // Canal D-1(a): la vuelta por la puerta bloqueada no
      // es un fallo de esta tarjeta: su desenlace trae la
      // razón de la recuperación y se enseña con su letra
      // propia, con la nota de la custodia si el nivel
      // bajó en la vuelta (de hardware a contraseña).
      if (surgeryOutcome.reason === "recovered-password-reset") {
        setRestoreNote(
          P("vaultRecoveredNotice") +
            (surgeryOutcome.custodyDropped ? ` ${P("vaultRecoveredCustodyNote")}` : ""),
        );
      } else {
        setRestoreNote(restoreFailNote(surgeryOutcome.reason, surgeryOutcome.names));
      }
    }
    // Solo al montar: la foto lo sirve una vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onRestoreFile = async (f: File | null) => {
    if (!f) return;
    setRestoreNote(null);
    setRestorePreview(null);
    setRestorePath(null);
    setRestoreConfirm(false);
    const p = window.nido.docFilePath(f);
    if (!p) {
      setRestoreNote(P("vaultRestoreCorrupt"));
      return;
    }
    setBusy("preview");
    try {
      const r = await window.nido.backupRestorePreview({ srcPath: p }).catch(() => null);
      if (!r || !r.ok) {
        setRestoreNote(restoreFailNote(r?.reason));
        return;
      }
      setRestorePath(p);
      setRestorePreview({
        version: r.version ?? 0,
        createdAt: r.createdAt ?? "",
        entries: r.entries ?? [],
        legacy: r.legacy ?? false,
      });
    } finally {
      setBusy(null);
    }
  };

  const doRestore = async () => {
    if (!restorePath || !restorePreview) return;
    setBusy("restore");
    try {
      const r = await window.nido
        .backupRestore({
          srcPath: restorePath,
          backupPassword:
            restorePreview.version >= 2 && restoreBackupPassword.length > 0
              ? restoreBackupPassword
              : undefined,
          vaultPassword: restoreVaultPassword,
          noticeAccepted: restoreConfirm,
        })
        .catch(() => null);
      // Si la app no salió, el gesto fue rechazado.
      if (r && !r.ok) setRestoreNote(restoreFailNote(r.reason, r.names));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card vault-backup-card" data-search-anchor="keyRecovery pc:vault">
      <h3>{P("vaultBackupTitle")}</h3>
      <p>{P("vaultBackupBody")}</p>
      <div className="field">
        <label htmlFor="vault-backup-password">{P("vaultBackupPassword")}</label>
        <input
          id="vault-backup-password"
          type="password"
          value={backupPassword}
          onChange={(e) => setBackupPassword(e.target.value)}
          autoComplete="new-password"
        />
      </div>
      <div className="field">
        <label htmlFor="vault-backup-vault-password">{P("vaultRotatePassword")}</label>
        <input
          id="vault-backup-vault-password"
          type="password"
          value={backupVaultPassword}
          onChange={(e) => setBackupVaultPassword(e.target.value)}
          autoComplete="current-password"
        />
      </div>
      <Button label={busy === "export" ? P("vaultBackupExporting") : P("vaultBackupExport")} icon="backup" variant="secondary" disabled={busy != null || backupVaultPassword.length === 0} onClick={() => void doExport()} />
      {backupNote && <p>{backupNote}</p>}
      <h3>{P("vaultRotateTitle")}</h3>
      <p>{P("vaultRotateBody")}</p>
      {rotationOutcome === "done" && <p>{P("vaultRotateDone")}</p>}
      {rotationOutcome === "recovered" && <p>{P("vaultRotateRecovered")}</p>}
      {rotationOutcome === "failed" && <p>{P("vaultRotateFailed")}</p>}
      {rotationOutcome === "blocked" && <p>{P("vaultRotateBlocked")}</p>}
      <div className="field">
        <label htmlFor="vault-rotate-password">{P("vaultRotatePassword")}</label>
        <input
          id="vault-rotate-password"
          type="password"
          value={rotatePassword}
          onChange={(e) => setRotatePassword(e.target.value)}
          autoComplete="current-password"
        />
      </div>
      <label className="row-line">
        <span>{P("vaultRotateConfirm")}</span>
        <input
          type="checkbox"
          checked={rotateConfirm}
          onChange={(e) => setRotateConfirm(e.target.checked)}
        />
      </label>
      <Button label={busy === "rotate" ? P("vaultRotating") : P("vaultRotateButton")} icon="lock" disabled={!rotateConfirm || rotatePassword.length === 0 || busy != null} onClick={() => void doRotate()} />
      {rotateNote && <p>{rotateNote}</p>}
      <h3>{P("vaultRestoreTitle")}</h3>
      <p>{P("vaultRestoreBody")}</p>
      <input
        hidden
        ref={restoreFileRef}
        type="file"
        accept=".nidbackup"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          e.target.value = "";
          void onRestoreFile(f);
        }}
      />
      <Button label={busy === "preview" ? P("vaultRestoreChecking") : P("vaultRestorePick")} icon="upload" variant="secondary" disabled={busy != null} onClick={() => restoreFileRef.current?.click()} />
      {restorePreview && restorePath && (
        <>
          <p>
            {fill(P("vaultRestoreFile"), {
              name: restorePath.split(/[\\/]/).pop() ?? restorePath,
              date: restorePreview.createdAt,
              entries: restorePreview.entries.join(", "),
            })}
          </p>
          {restorePreview.legacy && <p>{P("vaultRestoreLegacy")}</p>}
          {restorePreview.version >= 2 && (
            <div className="field">
              <label htmlFor="vault-restore-backup-password">{P("vaultRestoreBackupPassword")}</label>
              <input
                id="vault-restore-backup-password"
                type="password"
                value={restoreBackupPassword}
                onChange={(e) => setRestoreBackupPassword(e.target.value)}
                autoComplete="off"
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="vault-restore-password">{P("vaultRotatePassword")}</label>
            <input
              id="vault-restore-password"
              type="password"
              value={restoreVaultPassword}
              onChange={(e) => setRestoreVaultPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          <label className="row-line">
            <span>{P("vaultRestoreConfirm")}</span>
            <input
              type="checkbox"
              checked={restoreConfirm}
              onChange={(e) => setRestoreConfirm(e.target.checked)}
            />
          </label>
          <Button label={busy === "restore" ? P("vaultRestoring") : P("vaultRestoreButton")} icon="refresh" variant="danger" disabled={ !restoreConfirm || restoreVaultPassword.length === 0 || (restorePreview.version >= 2 && restoreBackupPassword.length === 0) || busy != null } onClick={() => void doRestore()} />
        </>
      )}
      {restoreNote && <p>{restoreNote}</p>}
    </div>
  );
}

/** Borrar todo (PAQ-2): la tarjeta hermana de la del
 * respaldo, en la misma pestaña y bajo la misma
 * condición (la sesión abierta). Enseña el alcance
 * entero antes del gesto, pide la credencial otra vez
 * y la aceptación expresa, y termina en reinicio: al
 * reabrir no hay bóveda y la app enseña su primer día.
 * Si el borrado no se completa, la nota lo dice con lo
 * que quedó: el marcador durable hace que la app lo
 * termine al abrirse. */
export function VaultWipeCard({
  P,
  surgeryOutcome,
}: {
  P: (k: string) => string;
  surgeryOutcome?: { reason: string; names?: string[] } | null;
}) {
  const [wipePassword, setWipePassword] = useState("");
  const [wipeConfirm, setWipeConfirm] = useState(false);
  const [wipeNote, setWipeNote] = useState<string | null>(null);
  // E-EST-14: el vuelo del borrado, como en su tarjeta
  // hermana: el gesto más largo de la casa no corre mudo.
  const [busy, setBusy] = useState(false);

  // Cargo 4 · P-B2: si la foto trajo el desenlace de un
  // borrado incompleto, la nota nace sembrada con él al
  // montar tras el desbloqueo, con la misma letra que el
  // propio gesto usa al volver en vivo.
  useEffect(() => {
    if (surgeryOutcome) {
      setWipeNote(
        surgeryOutcome.reason === "wipe-incomplete"
          ? fill(P("vaultWipeIncomplete"), { names: (surgeryOutcome.names ?? []).join(", ") })
          : P("vaultWipeReauthFailed"),
      );
    }
    // Solo al montar: la foto lo sirve una vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const doWipe = async () => {
    setBusy(true);
    try {
      const r = await window.nido
        .vaultWipe({ password: wipePassword, scopeAccepted: wipeConfirm })
        .catch(() => null);
      // Si la app no salió, el gesto fue rechazado.
      if (r && !r.ok) {
        if (r.reason === "wipe-incomplete") {
          setWipeNote(fill(P("vaultWipeIncomplete"), { names: (r.names ?? []).join(", ") }));
        } else {
          setWipeNote(P("vaultWipeReauthFailed"));
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card vault-wipe-card" data-search-anchor="vault">
      <h3>{P("vaultWipeTitle")}</h3>
      <p>{P("vaultWipeBody")}</p>
      <div className="field">
        <label htmlFor="vault-wipe-password">{P("vaultRotatePassword")}</label>
        <input
          id="vault-wipe-password"
          type="password"
          value={wipePassword}
          onChange={(e) => setWipePassword(e.target.value)}
          autoComplete="current-password"
        />
      </div>
      <label className="row-line">
        <span>{P("vaultWipeConfirm")}</span>
        <input
          type="checkbox"
          checked={wipeConfirm}
          onChange={(e) => setWipeConfirm(e.target.checked)}
        />
      </label>
      <Button label={busy ? P("vaultWiping") : P("vaultWipeButton")} icon="delete" variant="danger" disabled={!wipeConfirm || wipePassword.length === 0 || busy} onClick={() => void doWipe()} />
      {wipeNote && <p>{wipeNote}</p>}
    </div>
  );
}

/** La mitad de historial de la tarjeta de permisos (O-12): lo
 * que el agente hizo, leído del historial guardado por su canal,
 * con el deshacer de lo que creó (nota o recordatorio) tras la
 * confirmación en línea de la casa y el borrado del historial
 * entero. Es la mitad que la tarjeta del móvil ya tenía y que
 * en PC faltaba porque no existía el almacén; la cura O-12 lo
 * porta y esta pieza lo enseña. */
export function AgentHistory({ s }: { s: Strings }) {
  const H = (k: string) => lookup(s, "agentPermissions", k);
  const [actions, setActions] = useState<ActionLogRow[] | null>(null);
  const [confirmUndo, setConfirmUndo] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [undoFailed, setUndoFailed] = useState(false);
  // E-EST-5: la misma muda que la lista de Memoria, en el
  // historial: sin bandera, en carga y en fallo no había
  // nada bajo el título. La bandera solo manda antes de
  // la primera carga buena.
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await window.nido.actionLogList();
      if (r.ok) {
        setActions(r.actions ?? []);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    } catch {
      setLoadFailed(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const undo = async (a: ActionLogRow) => {
    const r = await window.nido.actionLogUndo(a.id);
    setConfirmUndo(null);
    if (r.ok) {
      setUndoFailed(false);
      await load();
    } else {
      setUndoFailed(true);
    }
  };

  const clear = async () => {
    const r = await window.nido.actionLogClear();
    setConfirmClear(false);
    if (r.ok) await load();
  };

  const canUndo = (a: ActionLogRow) => a.outcome === "executed" && !!a.undo && !a.undone;

  return (
    <>
      <h3>{H("historyTitle")}</h3>
      <p>{H("historyBody")}</p>
      {actions === null && (
        <p className="muted">{loadFailed ? H("historyLoadFailed") : H("historyLoading")}</p>
      )}
      {actions !== null && actions.length === 0 && <p>{H("historyEmpty")}</p>}
      {actions?.map((a) => (
        <div key={a.id} className="row-line">
          <span>
            {toolLabel(s, a.tool)}
            <span className="hint-line">
              {H(`outcome.${a.outcome}`)}
              {a.confirmed ? ` · ${H("confirmed")}` : ""}
              {a.undone ? ` · ${H("undone")}` : ""}
              {` · ${new Date(a.ts).toLocaleString(localeTag(numberLang()))}`}
            </span>
          </span>
          {canUndo(a) &&
            (confirmUndo === a.id ? (
              <span>
                <span className="small-block">
                  {a.undo?.kind === "note" ? H("undoNoteBody") : H("undoReminderBody")}
                </span>
                <Button label={H("undo")} icon="loop" variant="danger" onClick={() => void undo(a)} />
              </span>
            ) : (
              <button aria-label={fill(H("undoLabel"), { tool: toolLabel(s, a.tool) })} onClick={() => setConfirmUndo(a.id)}>
                {H("undo")}
              </button>
            ))}
        </div>
      ))}
      {undoFailed && <p>{H("undoFailed")}</p>}
      {actions !== null &&
        actions.length > 0 &&
        (confirmClear ? (
          <div className="row-line">
            <span>{H("clearBody")}</span>
            <Button label={H("clearTitle")} icon="delete" variant="danger" onClick={() => void clear()} />
          </div>
        ) : (
          <button onClick={() => setConfirmClear(true)}>{H("clearTitle")}</button>
        ))}
    </>
  );
}

/** La tarjeta del registro de red (D-8): lo que el propio
 * NIDO ha hecho por red, leído por su canal, en solo
 * lectura (ningún gesto de escritura ni de borrado nace
 * en ella, como en el móvil: borrar el registro es borrar
 * todos los datos). Pide su foto al enseñarse la pestaña
 * y al recuperar el foco la ventana, sin sondeo: el
 * registro solo se mueve cuando el app descarga, y esos
 * son los dos momentos en que una entrada nueva puede
 * existir para quien mira. Su canal es tranquilo: el
 * refresco no rearma el bloqueo por inactividad. La
 * derivación de filas es la pura de networkLogRows.ts. */
export function NetworkLogCard({ s }: { s: Strings }) {
  const N = (k: string) => lookup(s, "networkLog", k);
  const [photo, setPhoto] = useState<{ total: number; entries: NetworkLogRow[] } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await window.nido.networkLog();
      if (r.ok) setPhoto({ total: r.total ?? 0, entries: r.entries ?? [] });
    } catch {
      // Sin foto no se pinta nada bajo el cuerpo: la
      // tarjeta no inventa un estado que la letra no trae.
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  const view = photo
    ? networkLogView(photo.entries, photo.total, (kind) => N(`kind.${kind}`))
    : null;
  return (
    <>
      <span className="section-label">{N("title")}</span>
      <p>{N("body")}</p>
      {view !== null && view.empty && <p>{N("empty")}</p>}
      {view !== null && !view.empty && (
        <>
          <p className="muted">
            {N("showing")
              .replace("{{shown}}", String(view.shown))
              .replace("{{total}}", String(view.total))}
          </p>
          {view.rows.map((row, i) => (
            <div key={`${row.ts}-${i}`} className="row-line">
              <span>
                {row.kindLabel}
                <span className="hint-line">
                  {new Date(row.ts).toLocaleString(localeTag(numberLang()))}
                </span>
                {row.endpoint !== null && (
                  <span className="hint-line">
                    {row.endpoint}
                  </span>
                )}
                {(row.bytesText !== "" || row.error !== null) && (
                  <span className="hint-line">
                    {row.bytesText}
                    {row.error !== null ? `${row.bytesText !== "" ? " · " : ""}${row.error}` : ""}
                  </span>
                )}
              </span>
            </div>
          ))}
        </>
      )}
    </>
  );
}
