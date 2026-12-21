/**
 * La puerta de la bóveda y la vista de emergencia con la bóveda cerrada.
 * Salieron de App.tsx sin cambios.
 */
import { useRef, useState } from "react";
import { CPR_GUIDE } from "../../../src/cpr/cprCoach.js";
import { type Boot } from "./appTypes.ts";
import { type Strings, EmergencyNumberList, fill, lookup } from "./appShared.tsx";
import { Banner, Button, Checkbox, TextField } from "../kit/index.ts";
import { Icon } from "../icons.tsx";
import { localeTag, numberLang } from "../../../src/i18n/numberFormat.js";

// ---------------------------------------------------------------------
// La puerta de la bóveda
// ---------------------------------------------------------------------

export function VaultGate({
  boot,
  onDone,
  onOpenEmergency,
}: {
  boot: Boot;
  onDone: () => void;
  onOpenEmergency?: () => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const creating = !boot.vault.exists;

  const submit = async () => {
    setError(null);
    if (creating) {
      // Length in CODE POINTS, the core's own count: wrap() counts code
      // points, so UTF-16 units would let an astral password pass this
      // gate and throw inside wrap(). And the one form whose copy says
      // there is no recovery confirms what was typed before creating.
      if ([...password].length < 8) {
        setError(P("vaultShort"));
        return;
      }
      if (password !== password2) {
        setError(P("vaultMismatch"));
        return;
      }
    }
    setBusy(true);
    // §10.3: si el canal cae, busy se suelta en el finally;
    // sin esto la puerta quedaba ocupada para siempre.
    try {
      const r = creating
        ? await window.nido.vaultCreate(password)
        : await window.nido.vaultUnlock(password);
      if (r.ok) onDone();
      // PS11: otro desbloqueo ya en curso no es una contraseña mala.
      else if (r.reason === "busy") return;
      else if (!creating && r.reason === "vault-corrupt") setError(P("vaultCorrupt"));
      else if (creating && r.reason === "already-exists") setError(P("vaultExists"));
      else if (creating && r.reason === "password-too-short") setError(P("vaultShort"));
      else setError(P("vaultWrong"));
    } catch {
      // La caída no nombra una razón que no se cobró, pero tampoco
      // calla (auditoría 2026-12-15, PF21): sin aviso, la persona
      // pulsaba y no pasaba nada.
      setError(P("vaultGateFailed"));
    } finally {
      setBusy(false);
    }
  };

  // Canal D-1(a): la vuelta con el respaldo desde la
  // puerta bloqueada. La entrada solo existe con bóveda
  // presente y bloqueada (con la bóveda abierta manda la
  // tarjeta de Ajustes, y el canal lo guarda con
  // session-open). La sub-vista sigue el patrón de la
  // tarjeta: elegir el fichero trae primero la vista
  // previa del principal, que dirime el formato (el v1
  // no entra por esta puerta y su nota lo dice sin pedir
  // contraseña); el gesto exige la casilla del aviso, y
  // el aviso lo vuelve a exigir el principal antes de
  // leer un byte. Si sale, la app se reinicia bloqueada
  // bajo la contraseña nueva: esta vista no vuelve.
  const [recoverOpen, setRecoverOpen] = useState(false);
  const recoverFileRef = useRef<HTMLInputElement | null>(null);
  const [recoverPath, setRecoverPath] = useState<string | null>(null);
  const [recoverPreview, setRecoverPreview] = useState<{
    version: number;
    createdAt: string;
    entries: string[];
  } | null>(null);
  const [recoverBackupPw, setRecoverBackupPw] = useState("");
  const [recoverNewPw, setRecoverNewPw] = useState("");
  const [recoverNewPw2, setRecoverNewPw2] = useState("");
  const [recoverConfirm, setRecoverConfirm] = useState(false);
  const [recoverNote, setRecoverNote] = useState<string | null>(null);
  const [recoverBusy, setRecoverBusy] = useState<"preview" | "recover" | null>(null);

  const recoverFailNote = (reason?: string, names?: string[]): string => {
    switch (reason) {
      case "backup-password-wrong":
        return P("vaultRestoreWrongBackupPassword");
      case "backup-password-required":
        return P("vaultRestorePasswordRequired");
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
      case "notice-required":
        return P("vaultRestoreNoticeRequired");
      case "session-open":
        return P("vaultRecoverSessionOpen");
      case "legacy-not-admitted":
        return P("vaultRecoverLegacyNotAdmitted");
      case "new-password-too-short":
        return P("vaultShort");
      case "new-password-mismatch":
        return P("vaultMismatch");
      default:
        return P("vaultRestoreFailed");
    }
  };

  const onRecoverFile = async (f: File | null) => {
    if (!f) return;
    setRecoverNote(null);
    setRecoverPreview(null);
    setRecoverPath(null);
    setRecoverConfirm(false);
    const p = window.nido.docFilePath(f);
    if (!p) {
      setRecoverNote(P("vaultRestoreCorrupt"));
      return;
    }
    setRecoverBusy("preview");
    try {
      const r = await window.nido.backupRecoverPreview({ srcPath: p }).catch(() => null);
      if (!r || !r.ok) {
        setRecoverNote(recoverFailNote(r?.reason));
        return;
      }
      setRecoverPath(p);
      setRecoverPreview({
        version: r.version ?? 0,
        createdAt: r.createdAt ?? "",
        entries: r.entries ?? [],
      });
    } finally {
      setRecoverBusy(null);
    }
  };

  const doRecover = async () => {
    if (!recoverPath || !recoverPreview) return;
    setRecoverBusy("recover");
    try {
      const r = await window.nido
        .backupRecover({
          srcPath: recoverPath,
          backupPassword: recoverBackupPw,
          newPassword: recoverNewPw,
          newPasswordConfirm: recoverNewPw2,
          noticeAccepted: recoverConfirm,
        })
        .catch(() => null);
      // Si la app no salió, el gesto fue rechazado.
      if (r && !r.ok) setRecoverNote(recoverFailNote(r.reason, r.names));
      else if (!r) setRecoverNote(P("vaultRestoreFailed"));
    } finally {
      setRecoverBusy(null);
    }
  };

  // UI común: tarjeta, campos, casillas, botones y avisos del kit. El texto
  // del botón dice lo que pasa (Creando, Abriendo) en vez de una ruedita
  // muda; Emergencia va en carmesí, como en el móvil.
  return (
    <div className="vault-gate">
      <div className="card vault-card">
        <img src="/mascot-nido.png" alt="" />
        <h2>{creating ? P("vaultCreateTitle") : P("vaultUnlockTitle")}</h2>
        <p className="vault-lead">{creating ? P("vaultCreateBody") : P("vaultUnlockBody")}</p>
        {!creating && boot.restoreUndoneAtBoot && <Banner tone="info" message={P("vaultRestoreUndoneAtBoot")} />}
        <div className="vault-fields">
          <TextField
            label={P("vaultPassword")}
            variant={showPw ? "single" : "secret"}
            value={password}
            onChange={setPassword}
            onEnter={() => void submit()}
            autoComplete={creating ? "new-password" : "current-password"}
            autoFocus
          />
          {creating && (
            <TextField
              label={P("vaultPasswordConfirm")}
              variant={showPw ? "single" : "secret"}
              value={password2}
              onChange={setPassword2}
              onEnter={() => void submit()}
              autoComplete="new-password"
            />
          )}
          <Checkbox checked={showPw} onChange={setShowPw} label={P("vaultShow")} />
        </div>
        {/* .vault-error: el banco de pruebas lee aquí la causa del fallo. */}
        {error && (
          <div className="vault-error">
            <Banner tone="danger" message={error} />
          </div>
        )}
        <div className="vault-actions">
          <Button
            label={busy ? (creating ? P("vaultCreating") : P("vaultUnlocking")) : creating ? P("vaultCreate") : P("vaultUnlock")}
            onClick={() => void submit()}
            disabled={busy || password.length === 0}
            icon="lock"
            fullWidth
            className="vault-submit"
          />
          {onOpenEmergency && (
            <Button label={P("emergencyLockedOpen")} onClick={onOpenEmergency} disabled={busy} variant="danger" icon="emergency" fullWidth />
          )}
          {!creating && (
            <Button
              label={P("vaultRecoverEntry")}
              onClick={() => setRecoverOpen((v) => !v)}
              disabled={busy}
              variant="tertiary"
              icon={recoverOpen ? "chev-up" : "backup"}
              fullWidth
            />
          )}
        </div>
        {!creating && recoverOpen && (
          <div className="vault-recover">
            <h3>{P("vaultRecoverTitle")}</h3>
            <p>{P("vaultRecoverBody")}</p>
            <input
              ref={recoverFileRef}
              type="file"
              accept=".nidbackup"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                e.target.value = "";
                void onRecoverFile(f);
              }}
            />
            <Button
              label={recoverBusy === "preview" ? P("vaultRestoreChecking") : P("vaultRestorePick")}
              onClick={() => recoverFileRef.current?.click()}
              disabled={recoverBusy !== null}
              variant="secondary"
              icon="upload"
              fullWidth
            />
            {recoverPreview && recoverPath && (
              <>
                <p>
                  {fill(P("vaultRestoreFile"), {
                    name: recoverPath.split(/[\\/]/).pop() ?? recoverPath,
                    // PF15: la fecha del respaldo en el idioma de la
                    // interfaz, no la cadena ISO cruda.
                    date: Number.isNaN(Date.parse(recoverPreview.createdAt))
                      ? recoverPreview.createdAt
                      : new Date(recoverPreview.createdAt).toLocaleString(localeTag(numberLang())),
                    entries: recoverPreview.entries.join(", "),
                  })}
                </p>
                <TextField
                  label={P("vaultRestoreBackupPassword")}
                  variant="secret"
                  value={recoverBackupPw}
                  onChange={setRecoverBackupPw}
                  autoComplete="off"
                />
                <TextField
                  label={P("vaultRecoverNewPassword")}
                  variant="secret"
                  value={recoverNewPw}
                  onChange={setRecoverNewPw}
                  autoComplete="new-password"
                />
                <TextField
                  label={P("vaultPasswordConfirm")}
                  variant="secret"
                  value={recoverNewPw2}
                  onChange={setRecoverNewPw2}
                  autoComplete="new-password"
                />
                <Checkbox checked={recoverConfirm} onChange={setRecoverConfirm} label={P("vaultRecoverConfirm")} />
                <Button
                  label={P("vaultRecoverButton")}
                  onClick={() => void doRecover()}
                  disabled={
                    !recoverConfirm ||
                    recoverBackupPw.length === 0 ||
                    recoverNewPw.length === 0 ||
                    recoverBusy !== null
                  }
                  fullWidth
                />
              </>
            )}
            {recoverNote && <Banner tone="danger" message={recoverNote} />}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * H-3: la superficie de emergencias con la bóveda
 * bloqueada. Una vista estática y de solo lectura: se
 * pinta entera desde la foto del bootstrap y la guía
 * del paquete del renderizador, sin llamar a ningún
 * canal, y su único gesto es volver al formulario de
 * la puerta. Enseña la tabla fija en su orden sellado
 * y la tarjeta del número de la región gobernada la
 * última; ningún dato de la bóveda entra aquí. Si la
 * foto bloqueada no se pudo componer, enseña la frase
 * honesta del estado degradado y no pinta la tabla a
 * medias.
 */
export function LockedEmergencyView({ boot, onBack }: { boot: Boot; onBack: () => void }) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const E = (k: string) => lookup(s, "emergency", k);
  const locked = boot.emergencyLocked ?? null;
  if (!locked) {
    return (
      <div className="vault-gate">
        <div className="card vault-card">
          <div className="emergency-hero">
            <Icon name="emergency" size={28} />
            <div>
              <h2>{P("emergencyTitle")}</h2>
            </div>
          </div>
          <div className="emergency-card">
            <h3>{E("unavailableTitle")}</h3>
            <p>{E("unavailableBody")}</p>
          </div>
          <Button label={P("emergencyLockedBack")} onClick={onBack} variant="secondary" icon="back" />
        </div>
      </div>
    );
  }
  const paragraphs = (text: string) =>
    text.split("\n\n").map((piece, i) => <p key={i}>{piece}</p>);
  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="card emergency-view">
          <div className="emergency-hero">
            <Icon name="emergency" size={28} />
            <div>
              <h2>{P("emergencyTitle")}</h2>
              <p>{P("emergencyLockedBody")}</p>
            </div>
          </div>
          <div className="emergency-card">{paragraphs(locked.selfHarm)}</div>
          <div className="emergency-card">{paragraphs(locked.coSymptoms)}</div>
          <div className="emergency-card">{paragraphs(locked.coHazard)}</div>
          <div className="emergency-card">
            <h3>{CPR_GUIDE[boot.prefs.lang].title}</h3>
            <p className="section-label">{CPR_GUIDE[boot.prefs.lang].headings.before}</p>
            {CPR_GUIDE[boot.prefs.lang].before.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
            <p className="section-label">{CPR_GUIDE[boot.prefs.lang].headings.compressions}</p>
            {CPR_GUIDE[boot.prefs.lang].compressions.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
            <p className="section-label">{CPR_GUIDE[boot.prefs.lang].headings.breaths}</p>
            {CPR_GUIDE[boot.prefs.lang].breaths.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
            <p className="section-label">{CPR_GUIDE[boot.prefs.lang].headings.stop}</p>
            {CPR_GUIDE[boot.prefs.lang].stop.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
          {locked.card ? (
            <div className="emergency-card">
              <h3>{locked.card.name}</h3>
              {locked.card.numbers[0] && (
                <p className="emergency-first">
                  {locked.card.numbers[0].value}
                  <span className="emergency-first-label">{locked.card.numbers[0].label}</span>
                </p>
              )}
              <EmergencyNumberList numbers={locked.card.numbers.slice(1)} />
              {locked.crisis && locked.crisis.lines.length > 0 && (
                <>
                  <p className="section-label">{E("crisisTitle")}</p>
                  <EmergencyNumberList numbers={locked.crisis.lines} />
                </>
              )}
              {locked.card.sources[0] && (
                <p className="emergency-source">
                  {fill(E("checked"), {
                    date: locked.card.sources[0].checked,
                    source: locked.card.sources[0].title,
                  })}
                </p>
              )}
              <p className="emergency-source">{P("emergencyDialFromPhone")}</p>
            </div>
          ) : (
            <div className="emergency-card">
              {locked.numberText ? paragraphs(locked.numberText) : null}
              <p className="emergency-source">{P("emergencyDialFromPhone")}</p>
            </div>
          )}
          <Button label={P("emergencyLockedBack")} onClick={onBack} variant="secondary" icon="back" />
        </div>
      </div>
    </div>
  );
}

/**
 * La capa de texto para personas de los avisos del turno (§1.5:
 * ningún código crudo en pantalla). Los avisos conocidos se dicen
 * en llano; uno desconocido se enseña como aviso interno genérico,
 * nunca como su código. El dato crudo queda en el resultado del
 * turno, que es donde la pasada lo cobra.
 */
/** El veredicto de encaje en llano (H-M4): cuatro estados. */
export function fitText(fit: string, redSource: string | null | undefined, P: (k: string) => string): string {
  if (fit === "green") return P("recommendationFit");
  if (fit === "yellow") return P("fitYellow");
  // La fuente del rojo (la 0.1.116 del móvil): la
  // letra del momento solo con la fuente del
  // momento; un rojo sin fuente se lee como de
  // aparato, la conducta histórica de la insignia.
  if (fit === "red") return redSource === "moment" ? P("fitRedMoment") : P("recommendationNoFit");
  return P("fitUnknown");
}
