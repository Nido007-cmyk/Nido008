/**
 * La vista de chat. Salió de App.tsx sin cambios.
 */
import { LOCAL_API_CONFIRM_KINDS } from "./LocalApiConfirm.tsx";
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "../icons.tsx";
import { Button, EmptyState } from "../kit/index.ts";
import { exampleTap } from "../../../src/guide/exampleTap.js";
import { createStreamBuffer, type StreamBuffer } from "./streamBuffer.ts";
import { startListening, stopListening } from "../../../src/voice/voiceInput.js";
import { stopSpeaking } from "../../../src/voice/tts.js";
import { isEmergencyText } from "../../../src/routing/emergencyGate.js";
import { resolveShortcut } from "../../../src/desktop/atajos.js";
import { acceptDrop, discardAttachment, type AttachmentChip } from "../../../src/desktop/caida.js";
import { acceptPaste } from "../../../src/desktop/pegado.js";
import { closeSplit, closedSplit, openSplit, splitPresentation, type SplitState } from "../../../src/desktop/dividida.js";
import { installVoicePort, stopVoiceCapture } from "./voicePort.ts";
import { type Boot, type ConfirmPayload, type ResearchPlanData, type ResearchSessionSummaryData, type StoredTurn } from "./appTypes.ts";
import { type Strings, ConfirmFrame, ToastContext, lookup } from "./appShared.tsx";
import { ExportControl, SplitControl } from "./Shell.tsx";
import { TurnRow, useReading, useSpeechAvailable } from "./ChatTurn.tsx";
import { ResearchPlanPanel } from "./ResearchPanels.tsx";

import { earlierTurnWindow, firstShownTurn, initialTurnWindow } from "./turnWindow.ts";
import { followAnswerTop } from "./answerFollow.ts";

export function ChatView({
  boot,
  currentId,
  setCurrentId,
  sending,
  onSendingChange,
  benchRunning,
  refresh,
  guideDraft,
  onGuideDraftConsumed,
  seededText,
  onSeededText,
  goModels,
  goLearn,
  goTone,
  goVoice,
  keysRef,
  jumpRequest,
  pendingChatAction,
  clearPendingChatAction,
}: {
  boot: Boot;
  currentId: string | null;
  setCurrentId: (id: string | null) => void;
  sending: boolean;
  onSendingChange: (v: boolean) => void;
  /** #118-B: con el banco de velocidad en curso, la puerta de envío no abre turno. */
  benchRunning: boolean;
  refresh: () => Promise<void>;
  guideDraft: { text: string } | null;
  onGuideDraftConsumed: () => void;
  seededText: string | null;
  onSeededText: (text: string | null) => void;
  goModels: () => void;
  goLearn: () => void;
  goTone: () => void;
  goVoice: () => void;
  keysRef: React.MutableRefObject<{ goEnd?: () => void; openFind?: () => void }>;
  jumpRequest?: { index: number; seq: number } | null;
  pendingChatAction: "search-in-chat" | "go-end" | null;
  clearPendingChatAction: () => void;
}) {
  const s = boot.strings as Strings;
  // OPT-3: P se estabiliza solo en esta vista (useCallback sobre
  // las cadenas): tal cual nacía en cada render y derrotaba la
  // memoización de las filas asentadas (TurnRow).
  const P = useCallback((k: string) => lookup(s, "pcSurface", k), [s]);
  const C = (k: string) => lookup(s, "chatScreen", k);
  // UI B · UI-8: la tabla de meses de la clave
  // recentMonths baja a las filas del turno por prop.
  const months = useMemo(() => P("recentMonths").split(","), [P]);
  const conv = boot.conversations.find((c) => c.id === currentId) ?? null;
  const notify = useContext(ToastContext);
  const provLang: "es" | "en" | "pt" = boot.prefs.lang === "es" ? "es" : boot.prefs.lang === "pt" ? "pt" : "en";
  const reportAnswer = async (turnIndex: number) => {
    if (!currentId) return;
    const r = await window.nido.conversationReportAnswer({
      conversationId: currentId,
      turnIndex,
    });
    if (r.ok) {
      void refresh();
    } else if (r.reason === "no-mail") {
      notify(P("reportAnswerNoMail"));
      void refresh();
    }
  };
  // Editar respuestas: la fila en edición y su línea
  // de fallo. El editor abierto muere con la vista y
  // con el envío, como el resto del chat al bloquear.
  const [editingTurn, setEditingTurn] = useState<number | null>(null);
  const [editNote, setEditNote] = useState<string | null>(null);
  useEffect(() => {
    setEditingTurn(null);
    setEditNote(null);
  }, [currentId]);
  useEffect(() => {
    if (sending) {
      setEditingTurn(null);
      setEditNote(null);
    }
  }, [sending]);
  const saveAnswerEdit = async (turnIndex: number, text: string) => {
    if (!currentId) return;
    const r = await window.nido.conversationEditAnswer({
      conversationId: currentId,
      turnIndex,
      text,
    });
    if (r.ok) {
      setEditingTurn(null);
      setEditNote(null);
      void refresh();
    } else {
      setEditNote(r.reason === "empty" ? P("editAnswerEmpty") : P("editAnswerFailed"));
    }
  };
  const [draft, setDraft] = useState("");
  const [streamed, setStreamed] = useState("");
  // OPT-3: la cadencia del streaming. El buffer nace dentro del
  // efecto de la suscripción (que lo posee y lo dispone al
  // desmontar) y aquí solo vive su referencia, para que el
  // asentamiento de send() lo vacíe antes del refresco.
  const streamBufferRef = useRef<StreamBuffer | null>(null);
  const [phase, setPhase] = useState<string | null>(null);
  // E10 (paso 1): el chip de investigación nace del ajuste
  // persistido (apagado por defecto) y cada toque lo persiste
  // por el canal de ajustes: la superficie y el turno leen la
  // misma verdad, como en el móvil.
  const [research, setResearch] = useState(boot.deepResearchMode ?? false);
  // E10 (paso 4): el plan pendiente de aprobación. Mientras
  // existe, el envío está en pausa: la persona ve el plan, lo
  // edita y decide si la corrida gasta en él.
  const [pendingPlan, setPendingPlan] = useState<{ plan: ResearchPlanData; text: string } | null>(null);
  const [planning, setPlanning] = useState(false);
  // E10 (paso 5): la forma de lectura elegida para un informe
  // ya servido, por conversación y turno. Es solo de lectura:
  // el turno guardado conserva la forma servida y sus cuatro
  // formas; esto cambia cuál se enseña, nunca el documento.
  const [styleOverrides, setStyleOverrides] = useState<Record<string, string>>({});
  // E10 (paso 6): las sesiones de investigación guardadas y
  // la confirmación de borrado en curso (la misma puerta de
  // doble toque del chat: primer toque arma, segundo borra).
  const [researchSessionsList, setResearchSessionsList] = useState<ResearchSessionSummaryData[]>([]);
  const [confirmDeleteSession, setConfirmDeleteSession] = useState<string | null>(null);
  const loadResearchSessions = useCallback(async () => {
    try {
      const r = await window.nido.researchSessions();
      if (r?.ok && r.sessions) setResearchSessionsList(r.sessions);
    } catch {
      // Sin lista (el puente falló), la superficie sigue.
    }
  }, []);
  useEffect(() => {
    if (research) void loadResearchSessions();
  }, [research, loadResearchSessions]);
  // PF19 (auditoría 2026-12-15): el ajuste se guarda fuera del
  // actualizador de estado (que React puede llamar dos veces) y,
  // si el guardado falla, el interruptor vuelve a como estaba y la
  // persona lo sabe: nunca enseña un modo que no quedó guardado.
  const toggleResearch = () => {
    const next = !research;
    setResearch(next);
    void Promise.resolve(window.nido.settingsSet({ deepResearchMode: next }))
      .then((r: unknown) => {
        if (r && typeof r === "object" && (r as { ok?: unknown }).ok === false) throw new Error("not-saved");
      })
      .catch(() => {
        setResearch(!next);
        notify(P("settingNotSaved"));
      });
  };
  const [confirm, setConfirm] = useState<ConfirmPayload | null>(null);
  const [panelSource, setPanelSource] = useState<{
    title: string;
    label?: string;
    body: string;
    truncated?: boolean;
    rawScore?: number;
    pageHeader?: string;
    pageText?: string;
  } | null>(null);
  // E11 (paso 8): la vista dividida sobre este panel. El
  // estado de la pieza (dividida.ts) guarda el ancla y la
  // conversación principal; el panel pinta la división
  // abierta (una fuente, un documento de la biblioteca o
  // otra conversación) y al cerrar vuelve al sitio.
  const [split, setSplit] = useState<SplitState>(() => closedSplit("msg-0"));
  // C-1 (§7.3): el estado de salida del panel. Al cerrar, el
  // aside compone su clase con «leaving» y el vaciado llega
  // al cumplirse los 200 ms; la secuencia invalida un cierre
  // en vuelo si el panel se reabre antes de cumplirse.
  const [splitLeaving, setSplitLeaving] = useState(false);
  const splitCloseSeq = useRef(0);
  const [mediumRegime, setMediumRegime] = useState(
    () => window.matchMedia("(max-width: 1199px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1199px)");
    const onChange = () => setMediumRegime(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  // Cambiar de conversación cierra la división: era de la otra.
  useEffect(() => {
    setSplit(closedSplit("msg-0"));
    setPanelSource(null);
  }, [currentId]);

  const currentAnchorId = useCallback(() => {
    const box = scrollRef.current;
    if (!box) return "msg-0";
    const top = box.getBoundingClientRect().top;
    for (const n of Array.from(box.querySelectorAll("[data-turn]"))) {
      if (n.getBoundingClientRect().bottom > top + 8) {
        return `msg-${n.getAttribute("data-turn")}`;
      }
    }
    return "msg-0";
  }, []);

  // T-UI-B (UI-6): el par de foco del panel. Quien lo
  // abre se guarda al abrir, el foco va al botón de
  // cerrar al abrir, y al cerrar vuelve al guardado.
  const splitOpenerRef = useRef<HTMLElement | null>(null);
  const panelCloseRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (split.open !== null) panelCloseRef.current?.focus();
  }, [split.open, split.ref]);

  // T-UI-B (UI-6): el arrastre del ancho del panel, el
  // mismo gesto que el de la barra: la variable se
  // fija en vivo sobre la raíz y el ancho se recuerda
  // por el canal de preferencias al soltar, con su
  // grampa sellada 320–480.
  const panelDragging = useRef(false);
  const onSourcesResizeDown = (e: React.MouseEvent) => {
    panelDragging.current = true;
    const startX = e.clientX;
    const startW = boot.prefs.sourcesPanelWidth;
    const move = (ev: MouseEvent) => {
      if (!panelDragging.current) return;
      const w = Math.min(480, Math.max(320, startW + (startX - ev.clientX)));
      document.documentElement.style.setProperty("--sources-panel-width", `${w}px`);
    };
    const up = (ev: MouseEvent) => {
      panelDragging.current = false;
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      const w = Math.min(480, Math.max(320, startW + (startX - ev.clientX)));
      void window.nido.prefsSet({ sourcesPanelWidth: w }).then(() => refresh());
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  // Auditoría 2026-12-15 (PF27): el panel también se ensancha con el
  // teclado. El tirador está a la izquierda del panel: la flecha a la
  // izquierda lo ensancha.
  const onSourcesResizeKey = (e: React.KeyboardEvent) => {
    const cur = boot.prefs.sourcesPanelWidth;
    let w: number | null = null;
    if (e.key === "ArrowLeft") w = cur + 16;
    else if (e.key === "ArrowRight") w = cur - 16;
    else if (e.key === "Home") w = 320;
    else if (e.key === "End") w = 480;
    if (w === null) return;
    e.preventDefault();
    w = Math.min(480, Math.max(320, w));
    document.documentElement.style.setProperty("--sources-panel-width", `${w}px`);
    void window.nido.prefsSet({ sourcesPanelWidth: w }).then(() => refresh());
  };

  // OPT-3: openSourceSplit se estabiliza con useCallback (sus
  // dependencias reales: la conversación abierta) para que las
  // filas memoizadas reciban siempre la misma referencia.
  const openSourceSplit = useCallback(
    (src: NonNullable<StoredTurn["sources"]>[number], turnIndex: number) => {
      // Reabrir invalida cualquier cierre en vuelo (C-1).
      splitCloseSeq.current++;
      setSplitLeaving(false);
      splitOpenerRef.current = document.activeElement as HTMLElement | null;
      // La forma servida dirime la división: un documento
      // personal paginado se lee como documento de la
      // biblioteca; un fragmento de paquete, como fuente.
      const kind = src.pageText ? "library-doc" : "source";
      setSplit(
        openSplit(
          closedSplit(`msg-${turnIndex}`, currentId ?? undefined),
          kind,
          `fuente:${src.label ?? src.title}`,
        ),
      );
      setPanelSource(src);
    },
    [currentId],
  );

  // OPT-3: UN solo callback de «enseñar esta forma del informe»
  // para todas las filas (recibe índice y texto), en vez de una
  // clausura nueva por fila en cada render.
  const showTurnText = useCallback(
    (turnIndex: number, text: string) => {
      setStyleOverrides((v) => ({ ...v, [`${currentId}:${turnIndex}`]: text }));
    },
    [currentId],
  );

  const openConversationSplit = (otherId: string) => {
    // Reabrir invalida cualquier cierre en vuelo (C-1).
    splitCloseSeq.current++;
    setSplitLeaving(false);
    splitOpenerRef.current = document.activeElement as HTMLElement | null;
    setSplit(
      openSplit(
        closedSplit(currentAnchorId(), currentId ?? undefined),
        "conversation",
        otherId,
      ),
    );
    setPanelSource(null);
  };

  const closeSplitSurface = () => {
    // C-1 (§7.3): el panel sale con su transición. Primero se
    // fija el estado de cierre y el vaciado de split y
    // panelSource y la devolución del foco ocurren al
    // cumplirse los 200 ms, cuando la superficie deja de
    // existir; el destino del foco no cambia.
    if (splitLeaving) return;
    setSplitLeaving(true);
    const seq = ++splitCloseSeq.current;
    const anchorIdx = Number(split.anchor.replace("msg-", ""));
    window.setTimeout(() => {
      if (splitCloseSeq.current !== seq) return;
      setSplit(closeSplit(split));
      setPanelSource(null);
      setSplitLeaving(false);
      // El par de foco se cierra: el foco vuelve al
      // control que abrió el panel.
      splitOpenerRef.current?.focus();
      if (Number.isFinite(anchorIdx)) {
        requestAnimationFrame(() => {
          scrollRef.current
            ?.querySelector(`[data-turn="${anchorIdx}"]`)
            ?.scrollIntoView({ block: "center" });
        });
      }
    }, 200);
  };
  const [noModelTurn, setNoModelTurn] = useState(false);
  // El dictado por voz (E9 paso 1): el botón vive solo si la
  // escucha local está presente (el estado del motor se cobra
  // al montar la vista), y el texto dictado aterriza en el
  // borrador para que la persona lo revise antes de enviar.
  const [voiceAvailable, setVoiceAvailable] = useState(false);
  const [dictating, setDictating] = useState(false);
  // La lectura (paso 2): su botón vive solo si Kokoro está
  // presente, y lee los turnos ya asentados del asistente.
  const speechAvailable = useSpeechAvailable(boot);
  const { readingId, toggleRead } = useReading(boot.prefs.lang);
  const activeTurnConv = useRef<string | null>(null);
  const [showGoEnd, setShowGoEnd] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const pendingEmergency = useRef<string | null>(null);

  const resident = boot.models.find((m) => m.resident);
  const anyInstalled = boot.models.some((m) => m.installed && m.kind === "llm");
  // PV-puerta: el estado «sin modelo» de esta vista, sobre
  // los dos hechos ya derivados: ni un LLM instalado ni
  // uno residente. La tarjeta de la Edición 2 se pinta con
  // él además de con las señales del turno.
  const noModelState = !anyInstalled && !resident;
  const turns = conv?.turns ?? [];
  // OPT-3: los mensajes del exportar se componen una vez por
  // cambio de turnos, no en cada repintado: durante el streaming
  // este arreglo, con un objeto nuevo por turno, nacía de nuevo
  // en cada trozo. El contenido exportado no cambia en un solo
  // carácter; cambia cuándo se compone.
  // Press: las fuentes de la respuesta viajan en el DTO
  // como sus títulos, desde los mismos datos que
  // alimentan el panel de fuentes; la forma memoizada
  // por turno es la que el contrato de cadencia fija.
  const exportMessages = useMemo(() => turns.map((t) => ({ role: t.role, text: t.text, sources: (t.sources ?? []).map((s) => s.title) })), [turns]);
  // L-1: la señal propia del pipeline tiene estado en la
  // superficie también cuando el turno llegó por otra vista (la
  // de emergencia): se deriva del último turno guardado, no solo
  // del envío hecho desde esta vista.
  const lastAssistant = [...turns].reverse().find((t) => t.role === "assistant");
  const storedNoModel =
    lastAssistant != null &&
    lastAssistant.text.trim() === "" &&
    (lastAssistant.warnings ?? []).includes("no-generate-step:no-model-available");
  const ideas = useMemo(() => {
    const items = (s as Record<string, { items?: { category: string; prompt: string }[] }>).promptIdeasCarousel?.items;
    return Array.isArray(items) ? items.slice(0, 6) : [];
  }, [s]);

  // La presencia de la escucha local, al montar la vista: sin
  // motor presente no hay botón (oferta y UI, siempre juntas).
  useEffect(() => {
    let live = true;
    void window.nido
      .voiceEngineState()
      .then((r) => {
        if (live) setVoiceAvailable(r?.ok === true && r.state === "onDevice");
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // La lectura automática (readAloudEnabled, la forma del
  // móvil): al asentarse una respuesta NUEVA se lee; abrir
  // una conversación vieja no lee su última respuesta (la
  // primera observación solo registra la marca).
  const autoReadKey = useRef<string | null>(null);
  useEffect(() => {
    const lastIdx = turns.length - 1;
    const last = turns[lastIdx];
    const key = `${currentId}:${lastIdx}`;
    if (autoReadKey.current === null) {
      autoReadKey.current = key;
      return;
    }
    if (!(boot.readAloudEnabled ?? false) || sending) return;
    if (!last || last.role !== "assistant" || last.text.trim() === "") return;
    if (autoReadKey.current === key) return;
    autoReadKey.current = key;
    void toggleRead(`turn:${currentId}:${lastIdx}`, last.text, { auto: true });
  }, [sending, turns, currentId, boot.readAloudEnabled, toggleRead]);

  // Auditoría 2026-12-15 (PF7, espejo de useAnswerAnnouncement del
  // móvil): la respuesta llega por trozos y el chat no anuncia nada
  // con el lector de pantalla. Al pasar de «generando» a «listo» con
  // una respuesta nueva de NIDO se avisa una vez por la región viva.
  const [answerAnnounce, setAnswerAnnounce] = useState("");
  const wasSendingRef = useRef(false);
  useEffect(() => {
    const was = wasSendingRef.current;
    wasSendingRef.current = sending;
    if (sending) {
      setAnswerAnnounce("");
      return;
    }
    if (!was) return;
    const last = turns[turns.length - 1];
    if (last && last.role === "assistant" && last.text.trim() !== "") {
      setAnswerAnnounce(P("answerReady"));
    }
    // El texto cambia con el idioma; solo manda el paso de «generando».
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sending, turns]);

  // El gesto del dictado: al pulsar se abre la sesión (la
  // escucha se carga en su proceso y el micrófono se abre
  // tras la carga); el VAD corta la frase; el texto llega al
  // borrador y NO se envía: lo revisa la persona y lo manda
  // con el mismo envío de siempre, por el mismo cauce. Al
  // pulsar otra vez, la sesión se para y vale lo oído.
  const toggleDictation = useCallback(async () => {
    if (dictating) {
      await stopListening();
      return;
    }
    // Hablar interrumpe la lectura: quien dicta, manda.
    stopSpeaking();
    installVoicePort();
    setDictating(true);
    try {
      const text = await startListening();
      if (text) {
        setDraft((d) => (d.trim() ? `${d.replace(/(?<!\s)\s+$/, "")} ${text}` : text));
        composerRef.current?.focus();
      }
    } finally {
      stopVoiceCapture();
      setDictating(false);
    }
  }, [dictating]);

  // Cura V8 (ronda 7): el dictado tampoco sobrevive a su
  // vista: un dictado abandonado al cambiar de sección dejaba
  // micrófono, sesión y reconocedor vivos sin indicador. Al
  // desmontar, la misma pareja del finally del gesto: la
  // sesión del principal se cierra por su canal y el
  // micrófono por su captura, en el orden del gesto.
  useEffect(() => {
    return () => {
      void stopListening();
      stopVoiceCapture();
    };
  }, []);

  // Ronda 12, cura 1: la base sembrada de este montaje y el
  // espejo del borrador. La base recuerda qué se sembró (el
  // prístino de la semilla o el texto devuelto de la
  // persona) y el espejo, con el patrón de sendingRef, deja
  // que la limpieza de desmontaje lea el borrador final sin
  // suscribirse a él.
  const seedBaseRef = useRef<{ text: string; origin: "seed" | "person" } | null>(null);
  const draftRef = useRef("");
  draftRef.current = draft;

  // El texto que la persona hizo suyo sobre un ejemplo se
  // escribe al montar, antes que ninguna semilla nueva, y
  // pasa a ser la base de esta vuelta: es suyo y vuelve con
  // ella hasta que lo envía o lo deja vacío.
  const seededAppliedRef = useRef(false);
  useEffect(() => {
    if (seededAppliedRef.current) return;
    seededAppliedRef.current = true;
    if (seededText) {
      seedBaseRef.current = { text: seededText, origin: "person" };
      setDraft(seededText);
      composerRef.current?.focus();
    }
  }, [seededText]);

  // La semilla de la guía: un ejemplo tocado en «Aprende» se
  // escribe en el compositor al llegar a esta vista, sin enviar.
  // Ronda 12, cura 1: la semilla se consume en el mismo pase
  // que se escribe (la raíz la anula por la prop de consumo),
  // así que es de un solo uso: el bloqueo y el desbloqueo
  // dejan de importar y ninguna vuelta a la sección la
  // resucita. El prístino queda como base de esta vuelta.
  useEffect(() => {
    if (!guideDraft) return;
    seedBaseRef.current = { text: guideDraft.text, origin: "seed" };
    setDraft(guideDraft.text);
    composerRef.current?.focus();
    onGuideDraftConsumed();
  }, [guideDraft, onGuideDraftConsumed]);

  const sendingRef = useRef(false);
  sendingRef.current = sending;
  useEffect(() => {
    // Al desmontar la vista con un turno en vuelo (la persona
    // navegó a otra sección), el turno se para: su tarjeta de
    // confirmación ya no está en pantalla y el principal drena
    // lo pendiente en falso (H-1 del loop de confirmación).
    return () => {
      if (sendingRef.current) void window.nido.turnStop();
    };
  }, []);

  useEffect(() => {
    // Ronda 12, cura 1: al desmontar, el texto sobre la base
    // sembrada se dirime. Sin base en este montaje, nada se
    // guarda: la muerte general del borrador al cambiar de
    // sección es conducta del chat, no de esta costura. Con
    // base: borrador vacío (es el caso del envío, que lo
    // limpia al servirse, y el del borrado a mano) o
    // prístino intacto de una semilla, el gesto se agotó y
    // nada vuelve; borrador distinto del prístino, o texto
    // de la persona que sigue vivo, la raíz lo guarda y la
    // vista lo escribe al montar. Ni esta limpieza ni el
    // efecto de la semilla envían: la garantía del toque
    // queda entera.
    return () => {
      const base = seedBaseRef.current;
      if (!base) return;
      const text = draftRef.current;
      if (text === "" || (base.origin === "seed" && text === base.text)) onSeededText(null);
      else onSeededText(text);
    };
  }, [onSeededText]);

  useEffect(() => {
    // OPT-3: el buffer de la cadencia nace con la suscripción y
    // muere con ella: los trozos entran por push y solo el
    // vaciado (como mucho uno por ventana de 100 ms) alimenta
    // `streamed`; al desmontar, dispose vacía lo pendiente.
    const buffer = createStreamBuffer({
      onFlush: (text) => setStreamed((prev) => prev + text),
    });
    streamBufferRef.current = buffer;
    const offToken = window.nido.onTurnToken((p) => {
      // L-5: los trozos son de la conversación que los pidió; si
      // la persona cambió de conversación a mitad de turno, no se
      // pintan en la equivocada.
      if (p.conversationId !== activeTurnConv.current) return;
      buffer.push(p.chunk);
    });
    const offPhase = window.nido.onTurnPhase((p) => {
      if (p.phase === "searching") setPhase("phaseSearching");
      else if (p.phase === "model-loading") setPhase("phaseModelLoading");
      else setPhase("phaseWriting");
    });
    const offConfirm = window.nido.onConfirmRequest((p) => {
      // Las que pide otra app por la API local tienen su propia
      // tarjeta en la raíz (LocalApiConfirm.tsx), no la del turno.
      if (LOCAL_API_CONFIRM_KINDS.includes(p.kind)) return;
      setConfirm(p);
      setPhase("phaseApproval");
    });
    // Pasada como usuario (2026-12-16): una tarjeta que la carcasa dio
    // por respondida en «no» (parar, bloquear) se cierra aquí también.
    const offCancelled = window.nido.onConfirmCancelled((p) => {
      setConfirm((cur) => (cur && p.ids.includes(cur.id) ? null : cur));
    });
    return () => {
      buffer.dispose();
      offToken();
      offPhase();
      offConfirm();
      offCancelled();
      if (streamBufferRef.current === buffer) streamBufferRef.current = null;
    };
  }, []);

  // F-UI-02: el área de texto crece con el borrador hasta el
  // tope de 160 px que ya declara la hoja; al vaciarse (envío
  // o restauración) vuelve a una línea, porque todo pasa por
  // setDraft.
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [draft]);

  const scrollToEnd = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    setShowGoEnd(false);
  }, []);

  // E11 (paso 1): buscar dentro de la conversación (Ctrl+F).
  // El índice es la propia conversación abierta: cada salto
  // cae en el mensaje exacto que contiene el texto, y la
  // barra se cierra sin dejar rastro en el turno.
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findIdx, setFindIdx] = useState(0);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const findMatches = useMemo(() => {
    if (!findOpen || !findQuery.trim()) return [] as number[];
    const q = findQuery.toLocaleLowerCase();
    const out: number[] = [];
    turns.forEach((t, i) => {
      if (t.text.toLocaleLowerCase().includes(q)) out.push(i);
    });
    return out;
  }, [findOpen, findQuery, turns]);
  const findHit =
    findMatches.length > 0
      ? findMatches[Math.min(findIdx, findMatches.length - 1)]
      : null;
  // Auditoría 0.1.146 del móvil (C-01), traída a PC: una conversación
  // de meses pintaba todos sus turnos de una vez. Se pintan los últimos
  // TURN_PAGE y «Ver mensajes anteriores» trae la tanda anterior. El
  // buscador y el salto del buscador global amplían la ventana hasta el
  // turno que buscan, para que siempre aterricen en él.
  const [shownFrom, setShownFrom] = useState(() => initialTurnWindow(turns.length));
  useEffect(() => {
    setShownFrom(initialTurnWindow(conv?.turns.length ?? 0));
    // Solo al cambiar de conversación: un turno nuevo no mueve la ventana.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);
  const firstShown = firstShownTurn(shownFrom, turns.length, findHit, jumpRequest?.index);
  // E11 (paso 9): el salto del buscador global aterriza en
  // el mensaje exacto y lo marca un momento, sin dejar
  // estado en el turno.
  const [jumpHit, setJumpHit] = useState<number | null>(null);
  useEffect(() => {
    if (!jumpRequest) return;
    const i = jumpRequest.index;
    const raf = requestAnimationFrame(() => {
      scrollRef.current
        ?.querySelector(`[data-turn="${i}"]`)
        ?.scrollIntoView({ block: "center" });
      setJumpHit(i);
    });
    const t = setTimeout(() => setJumpHit(null), 2400);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [jumpRequest]);
  useEffect(() => {
    if (findHit == null) return;
    scrollRef.current
      ?.querySelector(`[data-turn="${findHit}"]`)
      ?.scrollIntoView({ block: "center" });
  }, [findHit]);
  const stepFind = useCallback(
    (dir: 1 | -1) => {
      if (findMatches.length === 0) return;
      setFindIdx((v) => (v + dir + findMatches.length) % findMatches.length);
    },
    [findMatches.length],
  );

  // Las costuras que el mapa de la raíz invoca sobre esta
  // vista: ir al final (Fin) y abrir la búsqueda (Ctrl+F).
  useEffect(() => {
    keysRef.current.goEnd = scrollToEnd;
    keysRef.current.openFind = () => {
      setFindOpen(true);
      requestAnimationFrame(() => findInputRef.current?.focus());
    };
    return () => {
      keysRef.current.goEnd = undefined;
      keysRef.current.openFind = undefined;
    };
  }, [keysRef, scrollToEnd]);

  // El pendiente de S-3 (T-UI-B): la acción pedida
  // fuera del chat (buscar en el chat, ir al final) se
  // ejecuta al montar esta vista, por la misma costura
  // que el gesto dentro del chat, y se consume.
  useEffect(() => {
    if (!pendingChatAction) return;
    const raf = requestAnimationFrame(() => {
      if (pendingChatAction === "search-in-chat") keysRef.current.openFind?.();
      else keysRef.current.goEnd?.();
      clearPendingChatAction();
    });
    return () => cancelAnimationFrame(raf);
  }, [pendingChatAction, keysRef, clearPendingChatAction]);

  // E11 (pasos 2 y 3): la materia adjunta del composer. Lo
  // caído y lo pegado entra por las piezas (caida/pegado),
  // clasificado por sus bytes contra el contrato vivo; la
  // superficie guarda con cada ficha su ruta (la extracción
  // del turno es por ruta, como la importación de E6) o sus
  // bytes si no la tiene (la imagen pegada). Nada de lo
  // adjunto se indexa: unirse a la Biblioteca pasa por la
  // confirmación de E6, no por esta cola.
  type ChipEntry = { chip: AttachmentChip; path?: string; dataBase64?: string };
  const [chipEntries, setChipEntries] = useState<ChipEntry[]>([]);
  const [dropNote, setDropNote] = useState<string | null>(null);
  const chipEntriesRef = useRef<ChipEntry[]>([]);
  useEffect(() => {
    chipEntriesRef.current = chipEntries;
  }, [chipEntries]);
  const attachNextRef = useRef(false);

  const noteRejections = (rejected: { name: string; reason: string }[]) => {
    if (rejected.length === 0) return;
    const reasonKeys: Record<string, string> = {
      archive: "dropReasonArchive",
      spreadsheet: "dropReasonSpreadsheet",
      "old-office": "dropReasonOldOffice",
      unknown: "dropReasonUnknown",
    };
    setDropNote(
      rejected
        .map((x) => `${x.name}: ${P(reasonKeys[x.reason] ?? "dropReasonUnknown")}`)
        .join(" · "),
    );
  };

  const addDroppedFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const dropped: { name: string; bytes: Uint8Array; path?: string }[] = [];
    for (const f of files) {
      const sample = new Uint8Array(await f.slice(0, 8192).arrayBuffer());
      dropped.push({
        name: f.name,
        bytes: sample,
        path: window.nido.docFilePath(f) || undefined,
      });
    }
    const r = acceptDrop(
      dropped.map(({ name, bytes }) => ({ name, bytes })),
      { vaultUnlocked: boot.vault.unlocked },
    );
    // Con la bóveda bloqueada la caída no entra y se dice
    // con su nota propia (unidad 17 · A-3): sin componer
    // fichas y sin pasar por el mapa de razones.
    if (r.locked) {
      setDropNote(P("dropLocked"));
      return;
    }
    const byName = new Map(dropped.map((d) => [d.name, d]));
    setChipEntries((prev) => [
      ...prev,
      ...r.accepted.map((chip) => ({ chip, path: byName.get(chip.name)?.path })),
    ]);
    noteRejections(r.rejected);
  };

  const removeChip = (id: string) => {
    setChipEntries((prev) => {
      const kept = discardAttachment(
        prev.map((e) => e.chip),
        id,
      );
      return prev.filter((e) => kept.some((c) => c.id === e.chip.id));
    });
  };

  const base64Of = (bytes: Uint8Array): string => {
    let bin = "";
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) {
      bin += String.fromCharCode(...bytes.subarray(i, i + CH));
    }
    return btoa(bin);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const cd = e.clipboardData;
    if (!cd) return;
    // El pegado mixto (unidad 17 · A-4, forma B1 dirimida
    // por la medición del Paso 0, §B-395): si el gesto
    // trae texto, el gesto es del campo y no se
    // intercepta: el campo sirve el texto por su vía
    // nativa y la materia que lo acompañe no se lee.
    // Sin texto, el gesto sigue por la vía de adjuntos.
    const text = cd.getData("text/plain");
    if (text) return;
    const files = Array.from(cd.files ?? []);
    const imageItem = Array.from(cd.items ?? []).find((it) =>
      it.type.startsWith("image/"),
    );
    // El texto pegado es el gesto nativo del campo: la casa
    // solo intercepta la materia que el campo no sabe poner.
    if (files.length === 0 && !imageItem) return;
    e.preventDefault();
    void (async () => {
      const dropped: { name: string; bytes: Uint8Array; path?: string }[] = [];
      for (const f of files) {
        const sample = new Uint8Array(await f.slice(0, 8192).arrayBuffer());
        dropped.push({
          name: f.name,
          bytes: sample,
          path: window.nido.docFilePath(f) || undefined,
        });
      }
      let image: Uint8Array | undefined;
      const imgFile = files.length === 0 ? imageItem?.getAsFile() : null;
      if (imgFile) image = new Uint8Array(await imgFile.arrayBuffer());
      const r = acceptPaste({
        files: dropped.map(({ name, bytes }) => ({ name, bytes })),
        image,
      });
      // Los rechazos del pegado se nombran con la misma
      // función de la caída (unidad 17 · A-2); con la
      // lista vacía la llamada no hace nada.
      noteRejections(r.rejected);
      if (r.kind !== "attachments") return;
      const byName = new Map(dropped.map((d) => [d.name, d]));
      setChipEntries((prev) => [
        ...prev,
        ...r.chips.map((chip) => {
          const src = byName.get(chip.name);
          if (src) return { chip, path: src.path };
          return { chip, dataBase64: image ? base64Of(image) : undefined };
        }),
      ]);
    })();
  };

  // Mientras contesta, la lista sigue al final solo mientras la
  // respuesta cabe; una guía larga se queda con su principio arriba
  // (answerFollow.ts). Antes se abría por su última línea.
  useEffect(() => {
    if (!sending) return;
    const el = scrollRef.current;
    if (!el) return;
    // La burbuja que se va escribiendo (sin ref: su marcado está fijado por las pruebas de accesibilidad).
    const a = el.querySelector<HTMLElement>('.turn-assistant[aria-busy="true"]');
    const top = a ? a.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop : null;
    el.scrollTop = followAnswerTop(el.scrollHeight, el.clientHeight, top);
    setShowGoEnd(el.scrollHeight - el.scrollTop - el.clientHeight > 240);
  }, [streamed, sending]);
  // Una respuesta que llega entera (una guía literal no pasa por la
  // burbuja que se va escribiendo): al asentarse, la misma regla con
  // su propio principio.
  const settledTurns = conv?.turns.length ?? 0;
  useEffect(() => {
    if (!sending) return;
    const el = scrollRef.current;
    const last = el?.querySelector<HTMLElement>(`.turn-assistant[data-turn="${settledTurns - 1}"]`);
    if (!el || !last) return;
    const top = last.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    el.scrollTop = followAnswerTop(el.scrollHeight, el.clientHeight, top);
    setShowGoEnd(el.scrollHeight - el.scrollTop - el.clientHeight > 240);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settledTurns]);

  const send = useCallback(
    async (text: string, planOverride?: ResearchPlanData, sessionId?: string) => {
      const clean = text.trim();
      if (!clean || sending || planning) {
        // Ronda 10, paso 4 (la regla de la marca): la salida
        // temprana limpia la marca sin consumirla: el gesto
        // no se completó, las fichas se quedan en el
        // compositor y el siguiente gesto la vuelve a poner.
        attachNextRef.current = false;
        return;
      }
      // #118-B: con el banco de velocidad en curso, el
      // envío no abre turno; la salida sigue la misma
      // regla de la marca (el gesto no se completó).
      if (benchRunning) {
        attachNextRef.current = false;
        return;
      }
      // E10 (paso 4): con el modo de investigación activo y sin
      // plan aprobado, el envío pide primero el plan. Si el
      // turno se sirve por otra ruta o la segunda red
      // intercepta, el envío sigue normal; si hay plan, la
      // persona lo ve y lo edita antes de gastar en la corrida.
      // E10 (paso 6): reanudar una sesión no pide plan: la
      // sesión ya lo trae cerrado.
      if (research && !planOverride && !sessionId) {
        setPlanning(true);
        setPhase("researchPlanPlanning");
        try {
          const rp = await window.nido.researchPlan({ text: clean, conversationId: currentId });
          if (rp?.ok && rp.outcome?.kind === "plan" && rp.outcome.plan) {
            setPendingPlan({ plan: rp.outcome.plan, text: clean });
            setDraft("");
            setPhase(null);
            setPlanning(false);
            return;
          }
        } catch {
          // Sin plan (el puente falló), el envío corre normal.
        }
        setPlanning(false);
        setPhase(null);
      }
      const id = currentId ?? `conv-${Date.now()}`;
      if (!currentId) setCurrentId(id);
      activeTurnConv.current = id;
      setNoModelTurn(false);
      onSendingChange(true);
      setStreamed("");
      setPhase("phaseThinking");
      setLoadError(false);
      try {
      // E11 (pasos 2 y 3) con la regla entera de la ronda 10
      // (paso 4): la materia del compositor viaja con su
      // turno y solo con el suyo. La marca la pone solo
      // sendFromComposer (el gesto de la persona sobre su
      // compositor); la consume solo el envío que llega aquí
      // llevando el texto del propio compositor: el directo
      // y el diferido de aprobar el plan (onRun), que ES el
      // envío del compositor, solo que tardío, y por eso la
      // rama de planificación no la limpia: el plan aprobado
      // la hereda por derecho. La limpian sin consumirla la
      // salida temprana de send (el gesto no se completó),
      // el cancelar del plan y todo envío que no nace del
      // compositor, en su propio llamante y antes de enviar:
      // la emergencia (inmediata o encolada) y las
      // reanudaciones jamás la heredan.
      const attach = attachNextRef.current;
      attachNextRef.current = false;
      const r = (await window.nido.turnSend({
        conversationId: id,
        text: clean,
        researchMode: research,
        researchPlan: planOverride,
        researchSessionId: sessionId,
        attachments: attach
          ? chipEntriesRef.current.map((e) => ({
              name: e.chip.name,
              kind: e.chip.kind,
              path: e.path,
              dataBase64: e.dataBase64,
            }))
          : undefined,
      })) as {
        ok: boolean;
        result?: {
          warnings: string[];
          stopped: boolean;
          timedOut: boolean;
          contextNote: { droppedTurns: number; fractionUsed: number } | null;
        };
      };
      onSendingChange(false);
      setPhase(null);
      if (!r.ok) {
        setPhase("phaseFailed");
        return;
      }
      if (r.result?.stopped || r.result?.timedOut) setPhase("phaseStopped");
      const warnings = r.result?.warnings ?? [];
      const loadFailed = warnings.some((w) => w.startsWith("model-unavailable"));
      const noGenerate = warnings.some((w) => w === "no-generate-step:no-model-available");
      // Ronda 10, cura 4: el desborde de la ventana es la misma
      // clase de turno no generado: el pegado largo vuelve al
      // campo y los adjuntos se quedan, para acortarlo y
      // reenviarlo sin perder nada.
      const overflow = warnings.some((w) => w === "context-overflow");
      if (loadFailed) setLoadError(true);
      if (noGenerate) setNoModelTurn(true);
      // S-8 (y la auditoría del loop, L-2): si el turno no generó,
      // el texto de la persona queda intacto en el campo, carácter
      // a carácter; solo un turno servido lo limpia.
      if (loadFailed || noGenerate || overflow) setDraft(clean);
      else {
        setDraft("");
        // La materia servida se va con su turno; la de un
        // turno no generado se queda, como el borrador.
        if (attach) setChipEntries([]);
      }
      // OPT-3: el asentamiento vacía el buffer ANTES del refresco
      // que trae el turno asentado, para que el último fotograma
      // de la burbuja lleve el texto entero, sin cola cortada.
      streamBufferRef.current?.flushNow();
      await refresh();
      if (research) void loadResearchSessions();
      } catch {
        // F-UI-10: si el puente lanza, el envío se asienta
        // como fallido en la línea de fase en vez de morir en
        // silencio con el vuelo puesto; la liberación del
        // vuelo vive en el finally, que corre en toda salida.
        setPhase("phaseFailed");
      } finally {
        onSendingChange(false);
      }
      // La cola de emergencia corre tras el finally: el
      // reenvío pone su propio vuelo y el finally de este
      // envío no puede pisarlo.
      const encolado = pendingEmergency.current;
      if (encolado !== null) {
        pendingEmergency.current = null;
        void send(encolado);
      }
    },
    [currentId, sending, planning, benchRunning, onSendingChange, research, refresh, P],
  );

  // El envío del composer: marca que la materia adjunta
  // viaja con este turno (la emergencia no pasa por aquí).
  const sendFromComposer = () => {
    attachNextRef.current = true;
    void send(draft);
  };

  const emergencyNow = async () => {
    // Ronda 10, paso 4: la emergencia jamás hereda la marca
    // del compositor; se limpia aquí, en su primera línea,
    // y eso cubre también la encolada tras una parada
    // (emergencyNow ya corrió cuando el finally la suelta).
    attachNextRef.current = false;
    if (!sending) {
      void send(P("emergencyQuery"));
      return;
    }
    // Ronda 11 (H-2): lo encolado es el borrador de la
    // persona si la puerta lo reconoce como emergencia
    // (su texto manda); si no, la consulta guardada de
    // la píldora, como hasta hoy.
    const draftText = draft.trim();
    pendingEmergency.current =
      draftText !== "" && isEmergencyText(draftText, boot.prefs.lang)
        ? draftText
        : P("emergencyQuery");
    await window.nido.turnStop();
  };

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setShowGoEnd(el.scrollHeight - el.scrollTop - el.clientHeight > 240);
  };

  return (
    <>
      <div className="chat-header">
        {conv && (
          <div className="chat-title" title={conv.title || P("untitledChat")}>
            {conv.title || P("untitledChat")}
          </div>
        )}
        <div className="local-line">{P("statusLocal")}</div>
        {conv && turns.length > 0 && (
          <ExportControl
            P={P}
            title={conv.title || P("untitledChat")}
            messages={exportMessages}
            pressFace={boot.prefs.pressFace}
            lang={boot.prefs.lang}
          />
        )}
        {conv && boot.conversations.length > 1 && (
          <SplitControl
            P={P}
            others={boot.conversations.filter((c) => c.id !== currentId)}
            onPick={openConversationSplit}
          />
        )}
        <div className="model-line">
          {resident ? (
            <>
              {resident.plainLabel} · {P("modelReady")}
            </>
          ) : anyInstalled ? (
            P("modelNotLoaded")
          ) : (
            P("modelNone")
          )}
        </div>
      </div>
      <div className="chat-body">
        <div className="chat-scroll" ref={scrollRef} onScroll={onScroll}>
          <div className="chat-column">
            {turns.length === 0 && (
              <EmptyState
                title={P("chatEmptyTitle")}
                message={P("chatEmptyBody")}
                art={<img className="chat-empty-mascot" src="/mascot-nido.png" alt="" width={120} height={120} />}
              />
            )}
            {firstShown > 0 && (
              <Button
                label={P("loadEarlier")}
                variant="tertiary"
                className="chat-earlier"
                onClick={() => setShownFrom(earlierTurnWindow(firstShown))}
              />
            )}
            {turns.slice(firstShown).map((t, k) => {
              const i = firstShown + k;
              return (
              <TurnRow
                key={i}
                t={t}
                i={i}
                P={P}
                months={months}
                currentId={currentId}
                marked={findHit === i || jumpHit === i}
                styleText={styleOverrides[`${currentId}:${i}`]}
                speechAvailable={speechAvailable}
                reading={readingId === `turn:${currentId}:${i}`}
                onToggleRead={toggleRead}
                onOpenSource={openSourceSplit}
                onShowText={showTurnText}
                canEdit={i >= (conv?.summarizedTurns ?? 0) && !sending}
                editing={editingTurn === i}
                editNote={editingTurn === i ? editNote : null}
                onStartEdit={(idx) => {
                  setEditNote(null);
                  setEditingTurn(idx);
                }}
                onSaveEdit={(idx, text) => void saveAnswerEdit(idx, text)}
                onCancelEdit={() => {
                  setEditingTurn(null);
                  setEditNote(null);
                }}
                provLang={provLang}
                onReportAnswer={(idx) => void reportAnswer(idx)}
              />
              );
            })}
            {sending && streamed && activeTurnConv.current === currentId && (
              <div className="turn-assistant" aria-busy="true">
                <div className="bubble">{streamed}</div>
              </div>
            )}
            {(noModelState || noModelTurn || storedNoModel) && (
              <div className="card">
                <strong>{P("noModelTitle")}</strong>
                <p>{P("noModelBody")}</p>
                <p>
                  <strong>{boot.recommendation.plainLabel}</strong>
                </p>
                <div className="card-actions">
                  <Button label={P("noModelOpen")} onClick={goModels} icon="models" />
                  <Button label={P("noModelLearn")} onClick={goLearn} variant="secondary" icon="library" />
                </div>
              </div>
            )}
            {confirm && (
              <ConfirmFrame focusKey={confirm.id} title={confirm.title ?? P("confirmTitle")} scope={confirm.scope} message={confirm.message}>
                <div className="confirm-actions">
                  <Button
                    label={P("confirmApprove")}
                    icon="check"
                    onClick={() => {
                      window.nido.confirmResponse(confirm.id, true);
                      setConfirm(null);
                      setPhase("phaseThinking");
                    }}
                  />
                  <Button
                    label={P("confirmReject")}
                    variant="secondary"
                    icon="close"
                    onClick={() => {
                      window.nido.confirmResponse(confirm.id, false);
                      setConfirm(null);
                      setPhase("phaseThinking");
                    }}
                  />
                </div>
              </ConfirmFrame>
            )}
            {loadError && (
              <div className="card">
                <strong>{P("loadErrorTitle")}</strong>
                <p>{P("loadErrorBody")}</p>
                <div className="confirm-actions">
                  <Button
                    label={P("loadErrorRetry")}
                    icon="refresh"
                    onClick={() => {
                      const installed = boot.models.find((m) => m.installed && m.kind === "llm");
                      if (installed) void window.nido.modelLoad(installed.id).then(() => refresh());
                    }}
                  />
                  <Button
                    label={P("loadErrorRetryLess")}
                    variant="secondary"
                    icon="memory"
                    onClick={() => {
                      const installed = boot.models.find((m) => m.installed && m.kind === "llm");
                      if (installed)
                        void window.nido.modelLoadRetryLess(installed.id).then(() => refresh());
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
        {splitPresentation(split, mediumRegime ? "medium" : "wide") !== "none" && (
          <aside
            className={`sources-panel${splitLeaving ? " leaving" : ""}`}
            data-presentation={splitPresentation(split, mediumRegime ? "medium" : "wide")}
          >
            {split.open === "conversation" ? (
              <>
                <div className="sources-panel-head">
                  <h3>
                    {boot.conversations.find((c) => c.id === split.ref)?.title ||
                      P("untitledChat")}
                  </h3>
                  <button
                    className="panel-close"
                    ref={panelCloseRef}
                    onClick={closeSplitSurface}
                    aria-label={P("sourcesClose")}
                  >
                    <Icon name="close" size={20} />
                  </button>
                </div>
                <span className="section-label">{P("splitReadBeside")}</span>
                <div className="split-turns">
                  {(boot.conversations.find((c) => c.id === split.ref)?.turns ?? []).map(
                    (t, j) => (
                      <div key={j} className={t.role === "user" ? "turn-user" : "turn-assistant"}>
                        <div className="bubble">{t.text}</div>
                      </div>
                    ),
                  )}
                </div>
              </>
            ) : panelSource ? (
              <>
                <div className="sources-panel-head">
                  <h3>{panelSource.label ?? panelSource.title}</h3>
                  <button
                    className="panel-close"
                    ref={panelCloseRef}
                    onClick={closeSplitSurface}
                    aria-label={P("sourcesClose")}
                  >
                    <Icon name="close" size={20} />
                  </button>
                </div>
                <span className="section-label">{P("sourcesLabel")}</span>
                {panelSource.pageHeader && <div className="section-label">{panelSource.pageHeader}</div>}
                <div className="passage">{panelSource.pageText ?? panelSource.body}</div>
                {panelSource.truncated && <span className="truncated-note">{P("truncatedNote")}</span>}
              </>
            ) : null}
            <div
              className="sources-resizer"
              role="separator"
              aria-orientation="vertical"
              aria-label={P("resizeSources")}
              aria-valuemin={320}
              aria-valuemax={480}
              aria-valuenow={boot.prefs.sourcesPanelWidth}
              tabIndex={0}
              onMouseDown={onSourcesResizeDown}
              onKeyDown={onSourcesResizeKey}
            />
          </aside>
        )}
      </div>
      {/* C-1 (§7.3): el botón queda montado y su clase se
          compone con el estado; oculto no recibe puntero ni
          foco, y el clic y el atajo no cambian. */}
      <button
        className={`go-end${showGoEnd ? "" : " is-hidden"}`}
        onClick={scrollToEnd}
        title={P("goToEnd")}
        tabIndex={showGoEnd ? 0 : -1}
        aria-hidden={!showGoEnd}
      >
        <Icon name="chev-down" size={20} />
      </button>
      <div
        className="composer-zone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void addDroppedFiles(Array.from(e.dataTransfer.files ?? []));
        }}
      >
        <div className="composer-column">
          {turns.length === 0 && !boot.hidePromptIdeas && ideas.length > 0 && (
            <div className="ideas-row">
              {ideas.map((idea, i) => (
                <button
                  key={i}
                  className="idea-chip"
                  onClick={() => {
                    // Ronda 12, cura 2: con texto de la persona
                    // la ficha no escribe (su texto manda sobre
                    // cualquier ejemplo) y solo enfoca; vacío,
                    // escribe por la costura como hoy.
                    if (draft.trim() === "") {
                      const outcome = exampleTap(idea.prompt);
                      setDraft(outcome.composerText);
                    }
                    composerRef.current?.focus();
                  }}
                >
                  {idea.category}
                </button>
              ))}
            </div>
          )}
          <div className="phase-line" role="status" aria-live="polite">
            {/* PF26: la fase es del turno en vuelo; en otra conversación
                no se pinta (como los trozos, L-5). */}
            {phase && activeTurnConv.current === currentId && (
              <>
                <span>{P(phase)}</span>
                <span className="phase-dots" aria-hidden="true">
                  <span>·</span>
                  <span>·</span>
                  <span>·</span>
                </span>
              </>
            )}
          </div>
          <div className="sr-only" role="status" aria-live="polite">
            {answerAnnounce}
          </div>
          {sending && (
            <button className="emergency-pill" onClick={() => void emergencyNow()}>
              <Icon name="warning" size={20} /> {P("emergencyPill")}
            </button>
          )}
          {research && researchSessionsList.length > 0 && (
            <div className="research-sessions">
              <div className="research-plan-title">{P("researchSessionsTitle")}</div>
              {researchSessionsList.map((s) => (
                <div key={s.id} className="research-session-row">
                  <span className="research-session-query">{s.query}</span>
                  <span className="research-session-progress">
                    {s.stage === "done"
                      ? P("researchSessionDone")
                      : P("researchSessionProgress")
                          .replace("{{done}}", String(s.closedPasses))
                          .replace("{{total}}", String(s.planSize))}
                  </span>
                  {s.stage !== "done" && (
                    <Button
                      label={P("researchSessionResume")}
                      variant="tertiary"
                      icon="play"
                      onClick={() => {
                        // Ronda 10, paso 4: la reanudación
                        // jamás hereda la marca del
                        // compositor; se limpia antes de
                        // enviar, en el propio llamante.
                        attachNextRef.current = false;
                        void send(s.query, undefined, s.id);
                      }}
                    />
                  )}
                  {confirmDeleteSession === s.id ? (
                    <Button
                      label={P("researchSessionDeleteConfirm")}
                      variant="danger"
                      icon="delete"
                      onClick={() =>
                        void window.nido.researchSessionDelete({ id: s.id }).then(() => {
                          setConfirmDeleteSession(null);
                          void loadResearchSessions();
                        })
                      }
                    />
                  ) : (
                    <Button
                      label={P("researchSessionDelete")}
                      variant="tertiary"
                      icon="delete"
                      onClick={() => setConfirmDeleteSession(s.id)}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
          {pendingPlan && (
            <ResearchPlanPanel
              P={P}
              plan={pendingPlan.plan}
              onRun={(edited) => {
                const text = pendingPlan.text;
                setPendingPlan(null);
                void send(text, edited);
              }}
              onCancel={() => {
                // Ronda 10, paso 4: cancelar el plan limpia
                // la marca sin consumirla: las fichas se
                // quedan en el compositor con su borrador.
                attachNextRef.current = false;
                setDraft(pendingPlan.text);
                setPendingPlan(null);
              }}
            />
          )}
          {chipEntries.length > 0 && (
            <div className="chip-row">
              {chipEntries.map(({ chip }) => (
                <span key={chip.id} className="attachment-chip">
                  <Icon name="knowledge" size={14} /> {chip.name}
                  {chip.kind === "image" && (
                    <span className="attachment-chip-note">{P("attachmentImageNote")}</span>
                  )}
                  <button
                    onClick={() => removeChip(chip.id)}
                    aria-label={P("attachmentRemove")}
                    title={P("attachmentRemove")}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </span>
              ))}
            </div>
          )}
          {dropNote && <div className="drop-note">{dropNote}</div>}
          {findOpen && (
            <div className="find-bar">
              <input
                ref={findInputRef}
                value={findQuery}
                aria-label={P("findPlaceholder")}
                placeholder={P("findPlaceholder")}
                onChange={(e) => {
                  setFindQuery(e.target.value);
                  setFindIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    stepFind(e.shiftKey ? -1 : 1);
                  }
                  // PF3: Esc cierra la búsqueda y no para la respuesta.
                  if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    setFindOpen(false);
                  }
                }}
              />
              <span className="find-count">
                {findQuery.trim()
                  ? `${findMatches.length > 0 ? Math.min(findIdx, findMatches.length - 1) + 1 : 0}/${findMatches.length}`
                  : ""}
              </span>
              <button onClick={() => stepFind(-1)} aria-label={P("findPrevious")} title={P("findPrevious")}>
                <Icon name="chev-up" size={16} />
              </button>
              <button onClick={() => stepFind(1)} aria-label={P("findNext")} title={P("findNext")}>
                <Icon name="chev-down" size={16} />
              </button>
              <button onClick={() => setFindOpen(false)} aria-label={P("findClose")} title={P("findClose")}>
                <Icon name="close" size={16} />
              </button>
            </div>
          )}
          <div className="composer-toggles">
            <button
              className={`chip-toggle${research ? " on" : ""}`}
              onClick={toggleResearch}
              title={P("research")}
              aria-pressed={research}
            >
              <Icon name="deep-research" size={16} /> {P("research")}
            </button>
            {boot.personality ? (
              <button className="chip-toggle" onClick={goTone} title={lookup(s, "personalitySettings", "title")}>
                {lookup(s, "personalities", `${boot.personality}.label`)}
              </button>
            ) : null}
          </div>
          <div className="composer composer-box">
            <textarea
              ref={composerRef}
              rows={1}
              value={draft}
              data-composer="true"
              aria-label={C("inputPlaceholder")}
              placeholder={C("inputPlaceholder")}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if (e.key === "End" && e.ctrlKey) {
                  scrollToEnd();
                  return;
                }
                // E11 (paso 1): Intro lo decide el mapa, en
                // la posición vigente del ajuste de envío y
                // con la precedencia de la emergencia: enviar,
                // saltar de línea o enviar la emergencia son
                // las tres salidas del resolvedor; el salto
                // y el cursor son el gesto propio del texto.
                const action = resolveShortcut(
                  {
                    key: e.key,
                    ctrlKey: e.ctrlKey,
                    shiftKey: e.shiftKey,
                    altKey: e.altKey,
                    metaKey: e.metaKey,
                    isComposing: e.nativeEvent.isComposing,
                  },
                  {
                    generating: sending,
                    emergencyPill: sending,
                    sheetOpen: false,
                    inComposer: true,
                    sendOnEnter: boot.sendOnEnter ?? true,
                  },
                );
                if (action?.kind === "send") {
                  e.preventDefault();
                  sendFromComposer();
                } else if (action?.kind === "emergency-send") {
                  e.preventDefault();
                  void emergencyNow();
                }
              }}
            />
            {(boot.voiceInputEnabled ?? true) && voiceAvailable ? (
              <button
                className={`send-box voice${dictating ? " on" : ""}`}
                onClick={() => void toggleDictation()}
                title={dictating ? P("listening") : P("dictate")}
                aria-label={dictating ? P("listening") : P("dictate")}
                aria-pressed={dictating}
              >
                <Icon name="mic" size={20} /> {dictating ? P("listening") : P("dictate")}
              </button>
            ) : (boot.voiceInputEnabled ?? true) ? (
              // H-1: sin el modelo de escucha descargado, el
              // botón no promete un dictado que no hay: lleva
              // al estado honesto de la sección Voz (H-5).
              <button
                className="send-box voice"
                onClick={() => goVoice()}
                title={P("dictate")}
                aria-label={P("dictate")}
              >
                <Icon name="mic" size={20} />
              </button>
            ) : null}
            {sending ? (
              <button
                className="send-box stop"
                onClick={() => void window.nido.turnStop()}
                title={P("stop")}
                aria-label={P("stop")}
              >
                <Icon name="stop" size={20} />
              </button>
            ) : (
              <button className="send-box" onClick={() => sendFromComposer()} title={P("send")} aria-label={P("send")}>
                <Icon name="send" size={20} />
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
