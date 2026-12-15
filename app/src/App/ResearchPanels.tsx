/**
 * Los paneles de investigación de un turno y su plan.
 * Salieron de App.tsx sin cambios.
 */
import { useContext, useState } from "react";
import { type ResearchPlanData, type ResearchStyleId, type ResearchTurnData, type StoredTurn } from "./appTypes.ts";
import { ToastContext } from "./appShared.tsx";

// ---------------------------------------------------------------------
// E10 (paso 5) · Los extras del informe bajo su turno: el
// selector de estilo reenseña la forma elegida del MISMO
// material ya producido (sin correr nada de nuevo; el cambio
// es solo de lectura y no toca el documento guardado), el
// recibo por afirmación navega de cada afirmación a su
// fragmento en el panel de fuentes, el recibo de corrida
// enseña lo que la corrida hizo, y la exportación escribe el
// documento guardado en las Descargas solo al pulsarla.
// ---------------------------------------------------------------------

export function ResearchTurnExtras({
  P,
  research,
  reportId,
  sources,
  onOpenSource,
  onShowText,
}: {
  P: (k: string) => string;
  research: ResearchTurnData;
  reportId?: string;
  sources: NonNullable<StoredTurn["sources"]>;
  onOpenSource: (src: NonNullable<StoredTurn["sources"]>[number]) => void;
  onShowText: (text: string) => void;
}) {
  const [shown, setShown] = useState<ResearchStyleId>(research.style);
  const [showReceipt, setShowReceipt] = useState(false);
  // UI B · UI-5: el hecho cumplido (el informe
  // exportado) avisa por el toast de la raíz.
  const notify = useContext(ToastContext);
  const run = research.receipt.run;
  const styleChips: { id: ResearchStyleId; label: string }[] = [
    { id: "completo", label: P("researchStyleCompleto") },
    { id: "ejecutivo", label: P("researchStyleEjecutivo") },
    { id: "comparativo", label: P("researchStyleComparativo") },
    { id: "cronologico", label: P("researchStyleCronologico") },
  ];
  const pick = (id: ResearchStyleId) => {
    setShown(id);
    onShowText(research.styles[id]);
  };
  return (
    <div className="research-extras">
      <div className="research-plan-meta">
        <span>{P("researchStyleLabel")}:</span>
        {styleChips.map((st) => (
          <button
            key={st.id}
            className={`chip-toggle${shown === st.id ? " on" : ""}`}
            onClick={() => pick(st.id)}
          >
            {st.label}
          </button>
        ))}
      </div>
      <div className="research-receipt">
        <div className="research-receipt-title">{P("researchReceiptClaims")}</div>
        <ul className="research-claims">
          {research.receipt.claims.map((c, i) => (
            <li key={i}>
              <button
                className="research-claim"
                onClick={() => {
                  const first = c.citations[0];
                  const src = first ? sources[first.n - 1] : undefined;
                  if (src) onOpenSource(src);
                }}
              >
                {c.claim}
                <span className="research-claim-refs">
                  {c.citations.map((r) => `[${r.n}]`).join(" ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <button className="research-receipt-toggle" onClick={() => setShowReceipt((v) => !v)}>
          {P("researchReceiptRun")}
        </button>
        {showReceipt && (
          <div className="research-run-receipt">
            <div>
              {P("researchReceiptModel")}: {run.model ?? "—"}
            </div>
            {run.priorModels.length > 0 && (
              <div>
                {P("researchReceiptPriorModel")}: {run.priorModels.join(" · ")}
              </div>
            )}
            <div>
              {P("researchReceiptTime")}: {Math.round(run.totalMs / 1000)}s · {run.totalTokens}{" "}
              tokens
            </div>
            <div>
              {P("researchReceiptFragments")}: {run.fragmentsConsulted}
            </div>
            {run.finalJudge && (
              <div>
                {P("researchReceiptJudge")}: {run.finalJudge.kept} / {run.finalJudge.removed}
              </div>
            )}
            {run.contrast &&
              (run.contrast.failed ? (
                <div>{P("researchReceiptContrastFailed")}</div>
              ) : (
                <div>
                  {P("researchReceiptContrast")
                    .replace("{{conflicts}}", String(run.contrast.conflicts))
                    .replace("{{duplicates}}", String(run.contrast.duplicates))
                    .replace("{{gaps}}", String(run.contrast.gaps))}
                </div>
              ))}
            {run.gapsDeclared.length > 0 && (
              <div>
                {P("researchReceiptGaps")}: {run.gapsDeclared.join(" · ")}
              </div>
            )}
          </div>
        )}
        {reportId && (
          <div className="research-export">
            <button
              onClick={() => {
                void window.nido
                  .researchReportExport({ id: reportId })
                  .then((r) => {
                    if (r.ok && r.delivered) {
                      notify(`${P("researchExported")}: ${r.delivered}`);
                    }
                  });
              }}
            >
              {P("researchExport")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// E10 (paso 4) · El panel del plan de investigación: la persona
// ve el plan antes de que la corrida gaste (la cobertura sin
// modelo con sus huecos, el conteo de fuentes del ámbito y el
// coste estimado) y lo edita: quita subpreguntas, añade las
// suyas y elige el ámbito. La corrida sigue el plan editado.
// ---------------------------------------------------------------------

export function ResearchPlanPanel({
  P,
  plan,
  onRun,
  onCancel,
}: {
  P: (k: string) => string;
  plan: ResearchPlanData;
  onRun: (edited: ResearchPlanData) => void;
  onCancel: () => void;
}) {
  const [items, setItems] = useState<string[]>(plan.subQuestions);
  const [scope, setScope] = useState<ResearchPlanData["scope"]>(plan.scope);
  const [style, setStyle] = useState<ResearchStyleId>(plan.style);
  const [extra, setExtra] = useState("");
  // Cura 1 de la ronda 8: la cobertura y la estimación son
  // estado propio, sembrados del plan. Cada edición llama
  // al canal de re-estimación y, solo con su respuesta,
  // aplica la lista, la cobertura y la estimación en un
  // solo gesto: si el canal falla, el gesto no se aplica y
  // las cifras quedan en las últimas que el núcleo
  // calculó. El panel nunca enseña una cifra que el
  // núcleo no haya calculado.
  const [coverage, setCoverage] = useState(plan.coverage);
  const [estimatedTokens, setEstimatedTokens] = useState(plan.estimatedTokens);
  const [estimatedSeconds, setEstimatedSeconds] = useState(plan.estimatedSeconds);
  const applyEdit = async (next: string[]): Promise<boolean> => {
    const r = await window.nido.researchPlanReestimate({
      query: plan.query,
      subQuestions: next,
      budget: plan.budget,
    });
    if (!r.ok || !r.coverage || r.estimatedTokens === undefined || r.estimatedSeconds === undefined) {
      return false;
    }
    setItems(next);
    setCoverage(r.coverage);
    setEstimatedTokens(r.estimatedTokens);
    setEstimatedSeconds(r.estimatedSeconds);
    return true;
  };
  const scopeEmpty = plan.scopeCounts[scope] === 0;
  const minutes = Math.max(1, Math.round(estimatedSeconds / 60));
  const estimate = P("researchPlanEstimate")
    .replace("{{tokens}}", String(estimatedTokens))
    .replace("{{minutes}}", String(minutes));
  const atMax = items.length >= plan.budget.planMax;
  const addExtra = () => {
    const clean = extra.trim();
    if (!clean || atMax) return;
    void applyEdit([...items, clean]).then((ok) => {
      if (ok) setExtra("");
    });
  };
  const scopes: { id: ResearchPlanData["scope"]; label: string }[] = [
    { id: "packs", label: P("researchPlanScopePacks") },
    { id: "documents", label: P("researchPlanScopeDocuments") },
    { id: "both", label: P("researchPlanScopeBoth") },
  ];
  const styles: { id: ResearchStyleId; label: string }[] = [
    { id: "completo", label: P("researchStyleCompleto") },
    { id: "ejecutivo", label: P("researchStyleEjecutivo") },
    { id: "comparativo", label: P("researchStyleComparativo") },
    { id: "cronologico", label: P("researchStyleCronologico") },
  ];
  return (
    <div className="research-plan">
      <div className="research-plan-title">{P("researchPlanTitle")}</div>
      <div className="research-plan-question">{plan.query}</div>
      <ul className="research-plan-items">
        {items.map((q, i) => (
          <li key={`${i}-${q}`}>
            <span>{q}</span>
            <button
              className="research-plan-remove"
              onClick={() => void applyEdit(items.filter((_, j) => j !== i))}
              title={P("researchPlanRemove")}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="research-plan-add">
        <input
          value={extra}
          aria-label={P("researchPlanAddPlaceholder")}
          placeholder={P("researchPlanAddPlaceholder")}
          onChange={(e) => setExtra(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              addExtra();
            }
          }}
        />
        <button onClick={addExtra} disabled={atMax}>
          {P("researchPlanAdd")}
        </button>
      </div>
      {atMax && (
        <div className="research-plan-meta">
          {P("researchPlanMax").replace("{{max}}", String(plan.budget.planMax))}
        </div>
      )}
      <div className="research-plan-meta">
        <span>
          {P("researchPlanCovered")}: {coverage.covered.join(", ") || P("researchPlanNone")}
        </span>
        <span>
          {P("researchPlanGaps")}: {coverage.gaps.join(", ") || P("researchPlanNone")}
        </span>
      </div>
      <div className="research-plan-meta">
        <span>{P("researchPlanSources")}:</span>
        {scopes.map((sc) => (
          <button
            key={sc.id}
            className={`chip-toggle${scope === sc.id ? " on" : ""}`}
            onClick={() => setScope(sc.id)}
          >
            {sc.label} · {plan.scopeCounts[sc.id]}
          </button>
        ))}
      </div>
      <div className="research-plan-meta">
        <span>{P("researchStyleLabel")}:</span>
        {styles.map((st) => (
          <button
            key={st.id}
            className={`chip-toggle${style === st.id ? " on" : ""}`}
            onClick={() => setStyle(st.id)}
          >
            {st.label}
          </button>
        ))}
      </div>
      {scopeEmpty ? (
        <div className="research-plan-empty">{P("researchPlanScopeEmpty")}</div>
      ) : (
        <div className="research-plan-meta">{estimate}</div>
      )}
      <div className="research-plan-actions">
        <button
          className="research-plan-run"
          disabled={items.length === 0 || scopeEmpty}
          onClick={() => onRun({ ...plan, subQuestions: items, scope, style, coverage, estimatedTokens, estimatedSeconds })}
        >
          {P("researchPlanRun")}
        </button>
        <button onClick={onCancel}>{P("researchPlanCancel")}</button>
      </div>
    </div>
  );
}
