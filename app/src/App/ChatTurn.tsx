/**
 * Un turno de la conversación: lectura en voz alta, fila del turno y editor
 * de respuesta. Salieron de App.tsx sin cambios.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../icons.tsx";
import { Button } from "../kit/index.ts";
import { warningText } from "./warningText.ts";
import { turnStamp } from "./timeText.ts";
import { speakText, stopSpeaking } from "../../../src/voice/tts.js";
import { presentAnswer } from "../../../src/services/answerFormat.js";
import { summarizeProvenance } from "../../../src/rag/provenance.js";
import { displaySourceTitle } from "../../../src/rag/sourceLabel.js";
import { installTtsPort, releaseSpeechEngine, systemVoicePresent } from "./voicePort.ts";
import { voiceSurfaceState } from "../../../src/voice/voiceSurface.js";
import { type Boot, type StoredTurn } from "./appTypes.ts";
import { fill } from "./appShared.tsx";
import { ResearchTurnExtras } from "./ResearchPanels.tsx";

/**
 * La lectura en voz alta (E9 paso 2), compartida por las
 * superficies que leen: un solo identificador de lectura en
 * curso por vista; pulsar el mismo control detiene, pulsar
 * otro cambia de texto (speakText corta lo anterior). Al
 * terminar o detenerse, el motor de lectura se suelta en su
 * proceso. Lo que se lee es siempre texto ya asentado (la
 * respuesta tras el juez, la lección entera, la guía de
 * RCP del porte): esta casa no lee borradores.
 */
export function useReading(lang: string) {
  const [readingId, setReadingId] = useState<string | null>(null);
  const readingRef = useRef<string | null>(null);
  const toggleRead = useCallback(
    async (id: string, text: string, opts?: { auto?: boolean }) => {
      if (readingRef.current === id) {
        stopSpeaking();
        return;
      }
      installTtsPort();
      readingRef.current = id;
      setReadingId(id);
      try {
        // El origen viaja (cura V1 de la ronda 6): solo el
        // efecto de lectura automática lo pasa con auto, y
        // el principal cobra el ajuste de la automática solo
        // bajo esa marca; los altavoces llaman como siempre.
        await speakText(text, lang, opts);
      } finally {
        if (readingRef.current === id) {
          readingRef.current = null;
          setReadingId(null);
          releaseSpeechEngine();
        }
      }
    },
    [lang],
  );
  // Cura V8 (ronda 7): la voz no sobrevive a su vista. Las
  // secciones se montan condicionales y el «leyendo» vive en
  // este hook, así que la lectura muere con la vista que la
  // enseña: al desmontar, la misma pareja con la que una
  // lectura termina o se detiene desde su botón. Ninguna
  // vista hereda una lectura global que otra dejó sonando
  // con su botón de parada desmontado.
  useEffect(() => {
    return () => {
      stopSpeaking();
      releaseSpeechEngine();
    };
  }, []);
  return { readingId, toggleRead };
}

/** La presencia de la voz de lectura, cobrada al montar la vista. */
export function useSpeechAvailable(boot: Boot) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let live = true;
    void window.nido
      .voiceSpeakState()
      .then((r) => {
        if (!live) return;
        // §10.11: la disponibilidad es la regla compuesta
        // de la sección de Voz (voiceSurfaceState), no solo
        // la voz local: con la reserva aceptada y una voz
        // del sistema presente, leer en voz alta SÍ está
        // disponible aunque Kokoro no esté.
        const state = voiceSurfaceState({
          speechLocal: r?.ok === true && r.state === "onDevice",
          reserveOffered: boot.voiceSystemReserveEnabled ?? true,
          systemVoicePresent: systemVoicePresent(),
        });
        setAvailable(state !== "none");
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return available;
}

// ---------------------------------------------------------------------
// S-2 a S-6 · El chat
// ---------------------------------------------------------------------

// ---------------------------------------------------------------------
// OPT-3 (censo de optimización, S-1): la fila de un turno asentado,
// extraída de ChatView y memoizada. Durante la generación ni el
// boot ni las cadenas cambian, así que las props de las filas
// asentadas son idénticas render a render y `memo` las salta
// todas: el streaming deja de repintar la conversación entera en
// cada trozo. Las props llegan ya derivadas por fila: el objeto
// turno (referencia estable del boot), la marca de búsqueda o
// salto de ESTA fila como booleano (cambiar la marca repinta solo
// las dos filas afectadas), el texto de sustitución de estilo de
// esta fila (no el registro entero) y su booleano de lectura.
// ---------------------------------------------------------------------

export type TurnSource = NonNullable<StoredTurn["sources"]>[number];

export const TurnRow = React.memo(function TurnRow({
  t,
  i,
  P,
  months,
  currentId,
  marked,
  styleText,
  speechAvailable,
  reading,
  onToggleRead,
  onOpenSource,
  onShowText,
  canEdit,
  editing,
  editNote,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  provLang,
  onReportAnswer,
}: {
  t: StoredTurn;
  i: number;
  P: (k: string) => string;
  /** UI B · UI-8: la tabla de meses de la clave
   * recentMonths, partida en la vista del chat: los
   * sellos del turno se componen con ella. */
  months: string[];
  currentId: string | null;
  marked: boolean;
  styleText?: string;
  speechAvailable: boolean;
  reading: boolean;
  onToggleRead: (id: string, text: string) => void;
  onOpenSource: (src: TurnSource, turnIndex: number) => void;
  onShowText: (turnIndex: number, text: string) => void;
  /** Editar respuestas: la puerta de la fila (la
   * frontera del resumen y el envío en curso los
   * dirime ChatView) y el estado de su editor. */
  canEdit: boolean;
  editing: boolean;
  editNote: string | null;
  onStartEdit: (turnIndex: number) => void;
  onSaveEdit: (turnIndex: number, text: string) => void;
  onCancelEdit: () => void;
  /** CM-1: el idioma de la interfaz, para el resumen de procedencia. */
  provLang: "es" | "en" | "pt";
  /** Reportar respuestas: el gesto de la fila. */
  onReportAnswer: (turnIndex: number) => void;
}) {
  if (t.role === "user") {
    return (
      <div
        className={`turn-user${marked ? " find-hit" : ""}`}
        data-turn={i}
        title={turnStamp(t.at, months, new Date())}
      >
        {t.text}
      </div>
    );
  }
  const readId = `turn:${currentId}:${i}`;
  const provSummary = t.provenance ? summarizeProvenance(t.provenance, provLang) : "";
  return (
    <div className={`turn-assistant${marked ? " find-hit" : ""}`} data-turn={i}>
      {t.evidence && (
        <div className="evidence-card">
          <div className="key-phrase">{t.evidence.highlight}</div>
          <div className="source-notes">
            {t.evidence.label ?? displaySourceTitle(t.evidence.title)}
            {t.sources && t.sources.length > 0
              ? ` · ${t.sources.length} ${P("sourcesLabel").toLowerCase()}`
              : ""}
          </div>
        </div>
      )}
      {editing ? (
        <AnswerEditor
          initial={t.text}
          P={P}
          note={editNote}
          onSave={(text) => onSaveEdit(i, text)}
          onCancel={onCancelEdit}
        />
      ) : (
        !(t.text.trim() === "" &&
          ((t.warnings ?? []).includes("no-generate-step:no-model-available") ||
            (t.warnings ?? []).includes("context-overflow") ||
            t.stopped === true)) && <div className="bubble">{presentAnswer(styleText ?? t.text, t.sources?.length)}</div>
      )}
      {!editing && provSummary !== "" && <div className="provenance-line">{provSummary}</div>}
      {/* Auditoría 2026-12-15 (espejo del móvil): la caja de
          comprobación enseña lo que la fuente dice cuando una cifra
          o una fecha de la respuesta discrepa. */}
      {!editing &&
        (t.numberConflicts ?? []).map((conflict, ci) => (
          <div key={`conflict-${ci}`} className="provenance-line">
            {P("numberConflict").replace("{{source}}", conflict.sourceSentence)}
          </div>
        ))}
      <div className="meta-row">
        {speechAvailable && t.text.trim() !== "" && (
          <button
            className="read-btn"
            onClick={() => void onToggleRead(readId, t.text)}
            title={reading ? P("stopReading") : P("readAloud")}
            aria-label={reading ? P("stopReading") : P("readAloud")}
            aria-pressed={reading}
          >
            <Icon name="speaker" size={16} /> {reading ? P("stopReading") : P("readAloud")}
          </button>
        )}
        {t.editedAt && <span>{P("answerEdited")}</span>}
        {t.reportedAt ? (
          <span>{P("reportAnswerDone")}</span>
        ) : (
          !editing &&
          !t.failed &&
          t.text.trim() !== "" && (
            <button className="read-btn" onClick={() => onReportAnswer(i)} title={P("reportAnswerHint")}>
              {P("reportAnswer")}
            </button>
          )
        )}
        {canEdit &&
          !editing &&
          !t.failed &&
          !(t.text.trim() === "" &&
            ((t.warnings ?? []).includes("no-generate-step:no-model-available") ||
              (t.warnings ?? []).includes("context-overflow") ||
              t.stopped === true)) && (
            <button className="read-btn" onClick={() => onStartEdit(i)}>
              {P("editAnswer")}
            </button>
          )}
        {t.judgeMode && (
          <span>{t.judgeMode === "full" ? P("judgeFull") : P("judgeLexical")}</span>
        )}
        {t.warnings && t.warnings.length > 0 && (
          <span>{warningText(t.warnings, P)}</span>
        )}
        {(t.timedOut || t.stopped) && <span>{P("phaseStopped")}</span>}
        {t.failed && <span>{P("phaseFailed")}</span>}
        {t.researchPreempted && <span>{P("researchPreempted")}</span>}
        <span className="turn-time">{turnStamp(t.at, months, new Date())}</span>
      </div>
      {t.sources && t.sources.length > 0 && (
        <div>
          {t.sources.map((src, j) => (
            <button key={j} className="source-chip" onClick={() => onOpenSource(src, i)}>
              <Icon name="knowledge" size={16} /> {src.label ?? displaySourceTitle(src.title)}
              {typeof src.rawScore === "number" && src.rawScore >= 0 && src.rawScore <= 1
                ? ` · ${fill(P("sourceRelevance"), { pct: Math.round(src.rawScore * 100) })}`
                : ""}
            </button>
          ))}
        </div>
      )}
      {t.contextNote && (
        <div className="context-note">
          {t.contextNote === "dropping" ? P("contextDropping") : P("contextFilling")}
        </div>
      )}
      {t.research && (
        <ResearchTurnExtras
          P={P}
          research={t.research}
          reportId={t.researchReportId}
          sources={t.sources ?? []}
          onOpenSource={(src) => onOpenSource(src, i)}
          onShowText={(text) => onShowText(i, text)}
        />
      )}
    </div>
  );
});

/**
 * Editar respuestas: el editor en línea de una
 * respuesta. Es su propio componente para que su
 * borrador nazca con él (del texto crudo guardado que
 * la fila le pasa, nunca de la sustitución de estilo)
 * y muera con él, sin tocar los ganchos de la fila
 * memoizada. Esc cancela, en la forma de la casa;
 * cancelar no invoca nada: es estado local de la vista.
 */
export function AnswerEditor({
  initial,
  P,
  note,
  onSave,
  onCancel,
}: {
  initial: string;
  P: (k: string) => string;
  note: string | null;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  return (
    <div className="edit-answer-box">
      <textarea
        autoFocus
        aria-label={P("editAnswer")}
        value={draft}
        rows={Math.min(12, Math.max(3, draft.split("\n").length + 1))}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
        }}
      />
      <div className="edit-answer-actions">
        <Button label={P("editAnswerSave")} icon="check" onClick={() => onSave(draft)} />
        <Button label={P("editAnswerCancel")} variant="secondary" onClick={onCancel} />
      </div>
      {note && <div className="export-note">{note}</div>}
    </div>
  );
}
