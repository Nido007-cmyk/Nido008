/**
 * La vista de emergencia. Salió de App.tsx; desde la UI común
 * (2026-12-12) pinta con el kit: cabecera roja, temas en fichas
 * con su icono y números en fichas.
 */
import { useEffect, useState } from "react";
import { Icon } from "../icons.tsx";
import { Button } from "../kit/index.ts";
import { CPR_GUIDE } from "../../../src/cpr/cprCoach.js";
import { type Boot, type ConfirmPayload } from "./appTypes.ts";
import { type Strings, ConfirmFrame, EmergencyNumberList, fill, lookup } from "./appShared.tsx";
import { useReading, useSpeechAvailable } from "./ChatTurn.tsx";

// ---------------------------------------------------------------------
// S-8 · Sin modelo y error de carga
//
// La pantalla sustituta que esta sección pintaba se retiró
// con la puerta (PV-puerta): la mitad sin modelo vive ahora
// dentro del chat, en la tarjeta de ChatView que se pinta
// con el estado sin modelo o tras un turno sin generación,
// con la letra de las dos mitades y sus dos gestos. La
// mitad de error de carga vive también en ChatView, en su
// tarjeta de error de carga, y no se toca.
// ---------------------------------------------------------------------

// ---------------------------------------------------------------------
// La vista de emergencia: temas que se preguntan por el turno real
// ---------------------------------------------------------------------

export function EmergencyView({
  boot,
  goChat,
  refresh,
}: {
  boot: Boot;
  goChat: (id: string) => void;
  refresh: () => Promise<void>;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const E = (k: string) => lookup(s, "emergency", k);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [freeText, setFreeText] = useState("");
  const [confirm, setConfirm] = useState<ConfirmPayload | null>(null);
  // AJ-1: la foto de la sección (la región vigente, los
  // países que los packs cubren y la tarjeta de la región),
  // servida por el bootstrap; sin sesión la foto es null y
  // la vista queda como estaba.
  const em = boot.emergency ?? null;
  const currentCountry = em?.countries.find((c) => c.code === em.region) ?? null;
  const pick = (code: string) => {
    if (!code) return;
    void window.nido.settingsSet({ emergencyRegion: code }).then(() => refresh());
  };
  // C-3 del cableado de chat: la tarjeta de confirmación
  // también vive en esta vista, en la forma del paso 8 de
  // E5. Un turno lanzado desde Emergencia puede pedir
  // confirmación a mitad de camino (una herramienta, una
  // política) y la persona ya navegó aquí tras enviar:
  // sin esta escucha, la petición esperaba en una vista
  // desmontada y solo el drenaje del bloqueo, de la
  // parada o del cierre la resolvía. La escucha filtra
  // los kinds del turno (tool y policy); el de los
  // paquetes sigue siendo de la pestaña de Paquetes, y
  // la respuesta va por el mismo canal de siempre.
  useEffect(() => {
    const off = window.nido.onConfirmRequest((p) => {
      if (p.kind === "tool" || p.kind === "policy") setConfirm(p);
    });
    // Pasada como usuario (2026-12-16): la tarjeta drenada se cierra.
    const offCancelled = window.nido.onConfirmCancelled((p) => {
      setConfirm((cur) => (cur && p.ids.includes(cur.id) ? null : cur));
    });
    return () => {
      off();
      offCancelled();
    };
  }, []);
  // La guía de RCP se puede escuchar entera (paso 2 de E9):
  // el texto es el de la guía del porte (CPR_GUIDE, palabra
  // por palabra la de NIDO Esencial), leído con la voz del
  // idioma por el mismo camino de lectura que todo lo demás.
  const speechAvailable = useSpeechAvailable(boot);
  const { readingId, toggleRead } = useReading(boot.prefs.lang);
  // El orden de la superficie sigue el de la tabla fija sellada:
  // autolesión primero, monóxido después, el número al final.
  // §1 pieza A del bloque del loop: cada tema que depende de
  // la elección dice su guía por su clave, y el turno la sirve
  // literal sin pasar por ella. Los temas con vía fija sellada
  // (autolesión, monóxido, número) no traen clave: su orden en
  // el pipeline ya manda antes que el bloque de la clave.
  // UI común: cada tema lleva su icono; los de primeros auxilios
  // y el monóxido, en rojo sobre fondo de peligro suave, como las
  // guías urgentes del móvil.
  const topics: { label: string; query: string; guideKey?: string; icon: string; urgent: boolean }[] = [
    { label: P("emergencyTopicSelfHarm"), query: P("emergencyQuerySelfHarm"), icon: "user", urgent: false },
    { label: P("emergencyTopicCo"), query: P("emergencyQueryCo"), icon: "warning", urgent: true },
    { label: P("emergencyTopicRcp"), query: P("emergencyQueryRcp"), guideKey: "esencial-rcp-adultos", icon: "heart-pulse", urgent: true },
    { label: P("emergencyTopicChoking"), query: P("emergencyQueryChoking"), guideKey: "esencial-atragantamiento", icon: "warning", urgent: true },
    { label: P("emergencyTopicBleeding"), query: P("emergencyQueryBleeding"), guideKey: "esencial-hemorragias-graves", icon: "warning", urgent: true },
    { label: P("emergencyTopicBurns"), query: P("emergencyQueryBurns"), guideKey: "esencial-quemaduras", icon: "warning", urgent: true },
    { label: P("emergencyTopicNumber"), query: P("emergencyQueryNumber"), icon: "phone", urgent: false },
  ];
  const ask = async (query: string, guideKey?: string) => {
    // E-2: un toque, un turno; y el resultado se mira: un fallo
    // del puente se enseña aquí, no se confunde con un éxito.
    if (busy || query.trim() === "") return;
    setBusy(true);
    setFailed(false);
    const id = `conv-${Date.now()}`;
    const r = (await window.nido.turnSend({ conversationId: id, text: query, guideKey })) as { ok: boolean };
    setBusy(false);
    if (!r.ok) {
      setFailed(true);
      return;
    }
    await refresh();
    goChat(id);
  };
  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="card emergency-view">
          <div className="emergency-hero">
            <Icon name="emergency" size={28} />
            <div>
              <h2>{P("emergencyTitle")}</h2>
              <p>{P("emergencyBody")}</p>
            </div>
          </div>
          {em && em.countries.length > 0 && (
            <div className="field">
              <label htmlFor="emergency-country">
                {currentCountry
                  ? fill(E("changeCountry"), { name: currentCountry.name })
                  : E("pickCountry")}
              </label>
              <select
                id="emergency-country"
                value={currentCountry ? em.region ?? "" : ""}
                onChange={(e) => pick(e.target.value)}
              >
                {!currentCountry && <option value="">{E("chooseCountry")}</option>}
                {em.countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="emergency-topics">
            {topics.map((t) => (
              <button key={t.label} className="emergency-topic" disabled={busy} onClick={() => void ask(t.query, t.guideKey)}>
                <span className={t.urgent ? "emergency-topic-icon urgent" : "emergency-topic-icon"}>
                  <Icon name={t.icon} size={20} />
                </span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
          {speechAvailable && (
            <button
              className="btn emergency-read"
              onClick={() => {
                const guide = CPR_GUIDE[boot.prefs.lang];
                void toggleRead(
                  "cpr-guide",
                  [
                    guide.title,
                    guide.headings.before,
                    ...guide.before,
                    guide.headings.compressions,
                    ...guide.compressions,
                    guide.headings.breaths,
                    ...guide.breaths,
                    guide.headings.stop,
                    ...guide.stop,
                  ]
                    .map((piece) => {
                      const t = piece.trim();
                      return /[.!?…:]$/.test(t) ? t : `${t}.`;
                    })
                    .join(" "),
                );
              }}
              aria-pressed={readingId === "cpr-guide"}
            >
              <Icon name="speaker" size={20} />{" "}
              {readingId === "cpr-guide" ? P("stopReading") : P("readCprGuide")}
            </button>
          )}
          {em === null && (
            <div className="emergency-card">
              <h3>{E("unavailableTitle")}</h3>
              <p>{E("unavailableBody")}</p>
            </div>
          )}
          {em && em.countries.length === 0 && (em.fallback?.length ?? 0) > 0 && (
            // Auditoría 0.1.146 del móvil (B-1), traída a PC: sin pack con
            // números, la tabla fija comprobada (la misma del chat), con
            // aviso si los packs no se pudieron leer.
            <div className="emergency-card" data-testid="emergency-fallback">
              {em.packsUnreadable && <p role="alert">{E("fallbackUnreadable")}</p>}
              <h3>{fill(E("fallbackTitle"), { n: String(em.fallback!.length) })}</h3>
              <p>{E("fallbackBody")}</p>
              <div className="field">
                <label htmlFor="emergency-fallback-country">{E("pickCountry")}</label>
                <select
                  id="emergency-fallback-country"
                  value={em.fallback!.some((f) => f.code === em.region) ? em.region ?? "" : ""}
                  onChange={(e) => pick(e.target.value)}
                >
                  {!em.fallback!.some((f) => f.code === em.region) && <option value="">{E("chooseCountry")}</option>}
                  {em.fallback!.map((f) => (
                    <option key={f.code} value={f.code}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              {em.fallback!.find((f) => f.code === em.region) && (
                <p className="emergency-fallback-text">{em.fallback!.find((f) => f.code === em.region)!.text}</p>
              )}
            </div>
          )}
          {em && em.countries.length === 0 && (
            <div className="emergency-card">
              <h3>{E("noPackTitle")}</h3>
              <p>{E("noPackBody")}</p>
            </div>
          )}
          {em && em.countries.length > 0 && !em.card && (
            <div className="emergency-card">
              <h3>
                {fill(E("noCountryTitle"), {
                  name: em.crisis?.name ?? em.region ?? "",
                })}
              </h3>
              <p>{E("noCountryBody")}</p>
            </div>
          )}
          {em?.card && (
            <div className="emergency-card">
              <h3>{em.card.name}</h3>
              {em.card.numbers[0] && (
                <p className="emergency-first">
                  {em.card.numbers[0].value}
                  <span className="emergency-first-label">{em.card.numbers[0].label}</span>
                </p>
              )}
              <EmergencyNumberList numbers={em.card.numbers.slice(1)} />
              {em.crisis && em.crisis.lines.length > 0 && (
                <>
                  <p className="section-label">{E("crisisTitle")}</p>
                  <EmergencyNumberList numbers={em.crisis.lines} />
                </>
              )}
              {em.card.sources[0] && (
                <p className="emergency-source">
                  {fill(E("checked"), {
                    date: em.card.sources[0].checked,
                    source: em.card.sources[0].title,
                  })}
                </p>
              )}
              <p className="emergency-source">{P("emergencyDialFromPhone")}</p>
            </div>
          )}
          <div className="field">
            <label htmlFor="emergency-free">{P("emergencyFreeLabel")}</label>
            <input
              id="emergency-free"
              type="text"
              value={freeText}
              onChange={(e) => setFreeText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) void ask(freeText);
              }}
            />
          </div>
          <Button label={P("send")} icon="send" disabled={busy || freeText.trim() === ""} onClick={() => void ask(freeText)} />
          {/* E-EST-10: el envío nombra su vuelo mientras
              corre, y su fallo pinta su frase propia (la
              de la fase del chat hablaba de otro paso). */}
          {busy && <p className="emergency-sending">{P("emergencySending")}</p>}
          {failed && <p className="view-notice">{P("emergencySendFailed")}</p>}
          {confirm && (
            <ConfirmFrame focusKey={confirm.id} title={confirm.title ?? P("confirmTitle")} scope={confirm.scope} message={confirm.message}>
              <div className="confirm-actions">
                <Button
                  label={P("confirmApprove")}
                  icon="check"
                  onClick={() => {
                    window.nido.confirmResponse(confirm.id, true);
                    setConfirm(null);
                  }}
                />
                <Button
                  label={P("confirmReject")}
                  icon="close"
                  variant="secondary"
                  onClick={() => {
                    window.nido.confirmResponse(confirm.id, false);
                    setConfirm(null);
                  }}
                />
              </div>
            </ConfirmFrame>
          )}
        </div>
      </div>
    </div>
  );
}
