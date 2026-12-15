/**
 * Ayudas de texto, el toast y la navegación que comparten las vistas.
 * Salieron de App.tsx sin cambios.
 */
import { Icon } from "../icons.tsx";
import { createContext, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { type EmergencyNumberDto } from "./appTypes.ts";
import { fixedDecimal } from "../../../src/i18n/numberFormat.js";

// ---------------------------------------------------------------------
// Ayudas de texto
// ---------------------------------------------------------------------

export type Strings = Record<string, Record<string, unknown>>;

/** UI B · UI-5: el toast de §8.3 de DISENO-PC («hecho,
 * deshecho»). Un solo toast vivo: un hecho nuevo
 * sustituye al anterior, que es la conducta de los
 * avisos breves. El de hecho vive TOAST_FACT_MS; el de
 * borrado vive lo que el canal del pendiente sirvió en
 * undoWindowMs (una sola verdad para la ventana: la
 * del principal), que viaja en la acción. */
export const TOAST_FACT_MS = 5_000;
/** PF10: al soltar un toast retenido, nunca vuelve con menos de esto
 * (menor que DELETE_RESUME_MIN_MS del principal: el aviso de deshacer
 * se va antes de que el principal borre). */
export const TOAST_RESUME_MIN_MS = 1_500;

export interface ToastAction {
  label: string;
  run: () => void;
  /** La vida del toast cuando la manda el principal
   * (la ventana de deshacer del borrado). Sin ella, el
   * toast es de hecho y vive TOAST_FACT_MS. */
  lifetimeMs?: number;
  /** Auditoría 2026-12-15 (PF10): avisa de que la persona retiene el
   * toast (ratón o foco encima) o lo suelta, para que el principal
   * pause también su ventana. */
  onHold?: (held: boolean) => void;
}

export type NotifyFn = (text: string, action?: ToastAction) => void;

export const ToastContext = createContext<NotifyFn>(() => undefined);

/** El anfitrión del toast: pinta el aviso vivo con su
 * acción (un botón de verdad, enfocable, sin robar el
 * foco) y su descarte. Vive una sola vez, en la raíz. */
export function ToastHost({
  toast,
  P,
  onDismiss,
  onAction,
  onPause,
  onResume,
}: {
  toast: { text: string; action?: ToastAction } | null;
  P: (k: string) => string;
  onDismiss: () => void;
  onAction: () => void;
  onPause?: () => void;
  onResume?: () => void;
}) {
  if (!toast) return null;
  // PF10 (WCAG 2.2.1): con el ratón o el foco encima, el toast no se
  // va; al salir vuelve a contar con lo que le quedaba.
  return (
    <div
      className="toast"
      role="status"
      onMouseEnter={onPause}
      onMouseLeave={(e) => {
        if (!e.currentTarget.contains(document.activeElement)) onResume?.();
      }}
      onFocus={onPause}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null) && !e.currentTarget.matches(":hover")) {
          onResume?.();
        }
      }}
    >
      <div className="k-toast">
        <Icon name="info" size={18} />
        <span className="k-toast-text">{toast.text}</span>
        {toast.action && (
          <button type="button" className="k-toast-action" onClick={onAction}>
            {toast.action.label}
          </button>
        )}
        <button type="button" className="k-toast-dismiss" onClick={onDismiss} aria-label={P("toastDismiss")} title={P("toastDismiss")}>
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  );
}

export function lookup(strings: Strings, section: string, key: string): string {
  let value: unknown = strings?.[section];
  for (const part of key.split(".")) {
    value = (value as Record<string, unknown> | undefined)?.[part];
  }
  return typeof value === "string" ? value : key;
}

/** Auditoría de UI 2026-12-15: nombre legible de una herramienta del
 *  agente. Antes la pantalla de permisos y el historial enseñaban el
 *  nombre interno («save_note»). Si la herramienta ya no tiene etiqueta,
 *  queda el nombre interno en vez de la clave cruda. */
export function toolLabel(strings: Strings, name: string): string {
  const key = `tools.${name}.label`;
  const value = lookup(strings, "agentPermissions", key);
  return value === key ? name : value;
}

/** Qué hace la herramienta, dicho para la persona y en su idioma (la
 *  descripción de LOCAL_TOOLS es la del modelo y solo está en español). */
export function toolDescription(strings: Strings, name: string): string {
  const key = `tools.${name}.description`;
  const value = lookup(strings, "agentPermissions", key);
  return value === key ? "" : value;
}

/** F-26: resuelve una clave i18n entera («licenses.notes.lfm»)
 * en el árbol de cadenas: su primer tramo es la sección. La
 * ficha de modelos la usa con la clave de la nota que el DTO
 * sirve desde el registro de licencias. */
export function lookupPath(strings: Strings, keyPath: string): string {
  const at = keyPath.indexOf(".");
  return at === -1 ? keyPath : lookup(strings, keyPath.slice(0, at), keyPath.slice(at + 1));
}

export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => String(vars[k] ?? ""));
}

// B-2 del clúster de Biblioteca: la letra de los avisos de la
// importación, compartida por la tarjeta que importa y por el
// detalle de la Biblioteca. El mapa cubre el vocabulario
// entero de razones del importador (ImportWarningReason del
// núcleo); una razón fuera del mapa se pinta tal cual, nunca
// se esconde.
export const WARNING_REASON_KEYS: Record<string, string> = {
  noText: "libDocsWarnNoText",
  ocrFailed: "libDocsWarnOcrFailed",
  ocrEmpty: "libDocsWarnOcrEmpty",
  imageNoOcr: "libDocsWarnImageNoOcr",
  unsupported: "libDocsWarnUnsupported",
  pdfPassword: "libDocsWarnPdfPassword",
  pdfUnreadable: "libDocsWarnPdfUnreadable",
  alreadyImported: "libDocsWarnAlreadyImported",
  similarImported: "libDocsWarnSimilarImported",
  ocrTruncated: "libDocsWarnOcrTruncated",
  imageTooManyPixels: "libDocsWarnImageTooManyPixels",
  // Segunda auditoría (F-21): las tres razones que nacen en la
  // respuesta del canal de importación por ficheros.
  tooLarge: "libDocsWarnTooLarge",
  tooManyChunks: "libDocsWarnTooManyChunks",
  scannedNoOcr: "libDocsWarnScannedNoOcr",
};

export function warningLine(
  P: (k: string) => string,
  w: { name: string; reason: string; pagesRead?: number; pagesTotal?: number },
): string {
  // Ronda 15 (H-3): la línea del tope de OCR lleva sus dos
  // números — sin ellos el aviso sería otra forma del
  // silencio que la cura viene a cerrar.
  if (w.reason === "ocrTruncated" && w.pagesRead != null && w.pagesTotal != null) {
    return `${w.name}: ${fill(P("libDocsWarnOcrTruncated"), { read: String(w.pagesRead), total: String(w.pagesTotal) })}`;
  }
  const key = WARNING_REASON_KEYS[w.reason];
  return `${w.name}: ${key ? P(key) : w.reason}`;
}

/** GiB con un decimal y el separador decimal del idioma de la interfaz (PF14). */
export function gb(bytes: number): string {
  return fixedDecimal(bytes / 1024 ** 3, 1);
}

/** G-1: la velocidad medida, con el formato de gb() (un decimal, separador del idioma). */
export function rate(tokPerSec: number): string {
  return fixedDecimal(tokPerSec, 1);
}

export type Section = "chat" | "emergency" | "agenda" | "library" | "memory" | "nido" | "modelos" | "settings";

// Las secciones de la barra: la Agenda de PC nace en E7
// (paso 6) y entra tercera, como su asiento de apertura dejó
// escrito contra E7-DECISIONES §4.2; su glifo `agenda` ya
// vivía en el registro desde la tanda 14.
export const NAV: { id: Section; icon: string; key: string }[] = [
  { id: "chat", icon: "chat", key: "navChat" },
  { id: "emergency", icon: "emergency", key: "navEmergency" },
  { id: "agenda", icon: "agenda", key: "navAgenda" },
  { id: "library", icon: "library", key: "navLibrary" },
  { id: "memory", icon: "memory", key: "navMemory" },
  { id: "nido", icon: "nest", key: "navNido" },
  { id: "modelos", icon: "models", key: "navModels" },
  { id: "settings", icon: "settings", key: "navSettings" },
];

// UI común, emergencia (2026-12-12): los números que no son el
// primero se pintan como fichas (etiqueta, número y nota), igual
// que en el móvil, en la vista de Emergencia y en la bloqueada.
// Ningún número es botón ni enlace.
export function EmergencyNumberList({ numbers }: { numbers: EmergencyNumberDto[] }) {
  if (numbers.length === 0) return null;
  return (
    <div className="emergency-numbers">
      {numbers.map((n) => (
        <div key={n.key} className="emergency-number">
          <span className="emergency-number-label">{n.label}</span>
          <strong className="emergency-number-value">{n.value}</strong>
          {n.note ? <span className="emergency-number-note">{n.note}</span> : null}
        </div>
      ))}
    </div>
  );
}

/**
 * Auditoría 2026-12-15 (PF6): el marco de las tarjetas de
 * confirmación (chat, emergencias, paquetes). Se anuncia como
 * diálogo de alerta con su título y su mensaje, y toma el foco al
 * aparecer (y cada vez que cambia lo que pide), para que el teclado
 * y el lector de pantalla lleguen sin buscarla.
 */
export function ConfirmFrame({
  focusKey,
  title,
  scope,
  message,
  children,
}: {
  focusKey: string;
  title: string;
  scope?: string | null;
  message: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const id = useId();
  useEffect(() => {
    ref.current?.focus();
  }, [focusKey]);
  return (
    <div
      className="confirm-card"
      ref={ref}
      tabIndex={-1}
      role="alertdialog"
      aria-labelledby={`${id}-t`}
      aria-describedby={`${id}-m`}
    >
      <div id={`${id}-t`}>{title}</div>
      {scope && <div className="scope">{scope}</div>}
      <div id={`${id}-m`}>{message}</div>
      {children}
    </div>
  );
}

const DIALOG_FOCUSABLE =
  'input:not([disabled]), button:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/**
 * Auditoría 2026-12-15 (PF8): un diálogo con aria-modal debe contener
 * el foco y devolverlo al cerrarse. El que lo tenía se guarda en el
 * primer render (antes de que el autoFocus del diálogo lo mueva), al
 * montar el foco entra en el diálogo si no está ya dentro, el tabulador
 * circula dentro y al desmontar vuelve a quien lo tenía.
 */
export function useDialogFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [opener] = useState<HTMLElement | null>(() =>
    typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null),
  );
  useEffect(() => {
    const box = ref.current;
    if (box && !box.contains(document.activeElement)) {
      const first = box.querySelector<HTMLElement>(DIALOG_FOCUSABLE);
      (first ?? box).focus();
    }
    return () => {
      if (opener && opener.isConnected) opener.focus();
    };
  }, [opener]);
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key !== "Tab") return;
    const focusables = ref.current?.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE);
    if (!focusables || focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  return { ref, onKeyDown };
}
