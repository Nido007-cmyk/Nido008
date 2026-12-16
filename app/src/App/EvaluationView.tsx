/**
 * La vista de evaluación. Salió de App.tsx sin cambios.
 */
import { useState } from "react";
import { type Boot, type ModelInfo } from "./appTypes.ts";
import { type Section, type Strings, fill, lookup } from "./appShared.tsx";
import { Button } from "../kit/index.ts";

/**
 * #118-B · La casa Evaluation (cola de adopciones de la casa): el
 * banco de velocidad sobre el modelo residente y las
 * perillas de constructor en sus cuatro grupos. La vista
 * no guarda ajustes en su estado: cada perilla se pinta
 * desde la foto del bootstrap y escribe por el canal de
 * ajustes de siempre, con su refresco. Las perillas que
 * ya tienen casa (el tope y el prompt en Tono, las de
 * memoria en su sección, la telemetría en el gestor y el
 * registro en su tarjeta) son puertas a esa casa, nunca
 * una segunda casa. Con un turno en vuelo, las perillas
 * se bloquean con la razón visible y el banco no
 * arranca: la forma de PC de la exclusión mutua.
 */
export function EvaluationView({
  boot,
  refresh,
  sending,
  residentModel,
  installedModels,
  onBack,
  openSettings,
  setSection,
  onBenchRunningChange,
}: {
  boot: Boot;
  refresh: () => Promise<void>;
  sending: boolean;
  residentModel: ModelInfo | null;
  installedModels: ModelInfo[];
  onBack: () => void;
  openSettings: (tab: string) => void;
  setSection: (section: Section) => void;
  onBenchRunningChange: (v: boolean) => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [benchBusy, setBenchBusy] = useState(false);
  const [benchResult, setBenchResult] = useState<{
    runs: { tokPerSec: number; completionTokens: number }[];
    failures: number;
    mean: number | null;
    min: number | null;
    max: number | null;
    modelId: string;
    loadMs: number;
    alreadyLoaded: boolean;
  } | null>(null);
  const [benchFailed, setBenchFailed] = useState(false);
  const locked = sending;
  const rate = (n: number) =>
    n.toLocaleString(boot.prefs.lang === "en" ? "en-US" : boot.prefs.lang === "pt" ? "pt-BR" : "es-ES", {
      maximumFractionDigits: 1,
    });
  const runBench = async () => {
    // E-3 (curas de la auditoría de #118-B): la reentrada
    // no hace nada — ni invoca, ni pinta fallo, ni toca
    // las banderas: la primera corrida sigue siendo la
    // dueña del estado hasta que asienta.
    if (benchBusy) return;
    setBenchBusy(true);
    setBenchFailed(false);
    onBenchRunningChange(true);
    try {
      const r = await window.nido.speedBench();
      if (r.ok && r.result) setBenchResult(r.result);
      else setBenchFailed(true);
    } catch {
      setBenchFailed(true);
    } finally {
      setBenchBusy(false);
      onBenchRunningChange(false);
    }
  };
  const roles: { id: string; label: string }[] = [
    { id: "fast", label: "evalRoleFast" },
    { id: "general", label: "evalRoleGeneral" },
    { id: "reasoning", label: "evalRoleReasoning" },
    { id: "verifier", label: "evalRoleVerifier" },
    { id: "embedding", label: "evalRoleEmbedding" },
  ];
  const assignments = boot.modelRoleAssignments ?? {};
  return (
    <>
      <div className="card">
        <h3>{P("evalTitle")}</h3>
        <Button label={P("evalBack")} icon="back" variant="secondary" disabled={benchBusy} onClick={onBack} />
        {locked && <p className="muted">{P("evalLockedReason")}</p>}
      </div>

      <div className="card">
        <h3>{P("evalBenchTitle")}</h3>
        <p>{P("evalBenchBody")}</p>
        {residentModel ? (
          <>
            <div className="row-line">
              <span>{residentModel.label}</span>
              <span className="row-tight">
                <Button
                  label={benchBusy ? P("evalBenchRunning") : P("evalBenchRun")}
                  icon="play"
                  variant="primary"
                  loading={benchBusy}
                  disabled={locked || benchBusy}
                  onClick={() => void runBench()}
                />
                {benchBusy && (
                  <Button label={P("evalBenchStop")} icon="stop" variant="secondary" onClick={() => void window.nido.speedBenchStop()} />
                )}
              </span>
            </div>
            {benchResult && (
              <div>
                <div className="row-line">
                  <span>{P("evalBenchMean")}</span>
                  <span>{benchResult.mean !== null ? `${rate(benchResult.mean)} tok/s` : P("evalBenchNoMeasure")}</span>
                </div>
                {benchResult.mean !== null && (
                  <>
                    <div className="row-line">
                      <span>{P("evalBenchMin")}</span>
                      <span>{`${rate(benchResult.min ?? 0)} tok/s`}</span>
                    </div>
                    <div className="row-line">
                      <span>{P("evalBenchMax")}</span>
                      <span>{`${rate(benchResult.max ?? 0)} tok/s`}</span>
                    </div>
                    <div className="row-line">
                      <span>{P("evalBenchLoad")}</span>
                      <span>
                        {benchResult.alreadyLoaded
                          ? P("evalBenchLoadAlready")
                          : `${Math.round(benchResult.loadMs / 100) / 10} s`}
                      </span>
                    </div>
                  </>
                )}
                {benchResult.failures > 0 && (
                  <p className="muted">
                    {fill(P("evalBenchFailures"), { count: benchResult.failures })}
                  </p>
                )}
              </div>
            )}
            {benchFailed && <p className="muted">{P("evalBenchFailed")}</p>}
          </>
        ) : (
          <p>{P("evalBenchNoModel")}</p>
        )}
      </div>

      <div className="card">
        <h3>{P("evalGroupMotor")}</h3>
        <div className="row-line">
          <span>{P("evalPresetLabel")}</span>
          <span className="row-tight">
            {(["simple", "balanced", "research", "custom"] as const).map((preset) => (
              <button
                key={preset}
                className={`chip-toggle${(boot.routingPreset ?? "balanced") === preset ? " on" : ""}`}
                aria-pressed={(boot.routingPreset ?? "balanced") === preset}
                disabled={locked}
                onClick={() =>
                  void window.nido.settingsSet({ routingPreset: preset }).then(() => refresh())
                }
              >
                {P(`evalPreset_${preset}`)}
              </button>
            ))}
          </span>
        </div>
        <div className="row-line">
          <span>{P("evalRolesLabel")}</span>
        </div>
        {roles.map((role) => (
          <label key={role.id} className="row-line">
            <span>{P(role.label)}</span>
            <select
              value={assignments[role.id] ?? ""}
              disabled={locked}
              onChange={(e) => {
                const next = { ...assignments };
                if (e.target.value) next[role.id] = e.target.value;
                else delete next[role.id];
                void window.nido
                  .settingsSet({ modelRoleAssignments: next })
                  .then(() => refresh());
              }}
            >
              <option value="">{P("evalRoleAuto")}</option>
              {installedModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label className="row-line">
          <span>{P("evalAdaptiveLabel")}</span>
          <input
            type="checkbox"
            checked={boot.adaptiveRoutingEnabled ?? false}
            disabled={locked}
            onChange={(e) =>
              void window.nido
                .settingsSet({ adaptiveRoutingEnabled: e.target.checked })
                .then(() => refresh())
            }
          />
        </label>
        <p className="muted small">{P("evalAdaptiveEffect")}</p>
        {boot.speculativeOffered && (
          <>
            <label className="row-line">
              <span>{P("evalSpeculativeLabel")}</span>
              <input
                type="checkbox"
                checked={boot.speculativeEnabled ?? false}
                disabled={locked}
                onChange={(e) =>
                  void window.nido
                    .settingsSet({ speculativeEnabled: e.target.checked })
                    .then(() => refresh())
                }
              />
            </label>
            <p className="muted small">{P("evalSpeculativeEffect")}</p>
            {(boot.speculativePairs ?? []).length > 0 && (
              <p className="muted small">
                {fill(P("evalSpeculativePairs"), {
                  pairs: (boot.speculativePairs ?? [])
                    .map((pair) => fill(P("evalSpeculativePair"), pair))
                    .join("; "),
                })}
              </p>
            )}
            {boot.speculativeEnabled && boot.speculativeDraftId && (
              <p className="muted small">{P("evalSpeculativeActive")}</p>
            )}
            {boot.speculativeStats && (
              <p className="muted small">
                {fill(P("evalSpeculativeStats"), {
                  accepted: boot.speculativeStats.accepted,
                  proposed: boot.speculativeStats.proposed,
                })}
              </p>
            )}
          </>
        )}
      </div>

      <div className="card">
        <h3>{P("evalGroupAnswer")}</h3>
        <label className="row-line">
          <span>{P("evalResearchLabel")}</span>
          <input
            type="checkbox"
            checked={boot.deepResearchMode ?? false}
            disabled={locked}
            onChange={(e) =>
              void window.nido
                .settingsSet({ deepResearchMode: e.target.checked })
                .then(() => refresh())
            }
          />
        </label>
        <div className="row-line">
          <span>{P("evalDoorToneNote")}</span>
          <Button label={P("evalDoorOpen")} icon="chev-right" variant="secondary" onClick={() => openSettings("tone")} />
        </div>
      </div>

      <div className="card">
        <h3>{P("evalGroupMemory")}</h3>
        <div className="row-line">
          <span>{P("evalDoorMemoryNote")}</span>
          <Button label={P("evalDoorOpen")} icon="chev-right" variant="secondary" onClick={() => setSection("memory")} />
        </div>
      </div>

      <div className="card">
        <h3>{P("evalGroupDiag")}</h3>
        <div className="row-line">
          <span>{P("evalDoorTelemetryNote")}</span>
          <Button label={P("evalDoorOpen")} icon="chev-right" variant="secondary" onClick={onBack} />
        </div>
        <div className="row-line">
          <span>{P("evalDoorActionLogNote")}</span>
          <Button label={P("evalDoorOpen")} icon="chev-right" variant="secondary" onClick={() => openSettings("tone")} />
        </div>
      </div>
    </>
  );
}
