/**
 * La superficie de NIDO PC (tanda 14, acto 5: S-1 a S-11).
 *
 * Sustituye a la ventana del banco de E1 sobre la misma carcasa.
 * Todo lo que la superficie enseña viene del proceso principal
 * por el puente nombrado: la bóveda con su registro §8.9, el
 * turno entero, los modelos medidos contra el disco y el Acerca
 * de con su fuente única. La superficie no calcula estados que el
 * núcleo ya declara: la línea del modelo (P-1) lee la residencia
 * real y el modo del juez se lee del resultado del turno (T14R-7).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../icons.tsx";
import { exampleTap, type ExampleTapOutcome } from "../../../src/guide/exampleTap.js";
import { NidoPanel } from "./NidoPanel.tsx";
import { stopSpeaking } from "../../../src/voice/tts.js";
import { setNumberLang } from "../../../src/i18n/numberFormat.js";
import { defaultLangForLocale } from "../../../src/i18n/defaultLang.js";
import { resolveShortcut, shortcutSheetRows } from "../../../src/desktop/atajos.js";
import { fontScaleFactor, resetFontScaleStep, stepFontScale } from "../../../src/desktop/zoom.js";
import type { FontScale } from "../../../src/models/settings.js";
import { setReserveOffered } from "./voicePort.ts";
import { type Boot } from "./appTypes.ts";
import { resolvedTheme, useSystemDark } from "./systemTheme.ts";
import { NAV, type NotifyFn, type Section, type Strings, TOAST_FACT_MS, TOAST_RESUME_MIN_MS, type ToastAction, ToastContext, ToastHost, lookup } from "./appShared.tsx";
import { LockedEmergencyView, VaultGate } from "./VaultGate.tsx";
import { Button, Spinner } from "../kit/index.ts";
import { GlobalSearch, ShortcutSheet, Sidebar, WelcomeView } from "./Shell.tsx";
import { EmergencyView } from "./EmergencyView.tsx";
import { ChatView } from "./ChatView.tsx";
import { type GuideTree, LibraryView } from "./LibraryView.tsx";
import { AgendaView } from "./AgendaView.tsx";
import { MemoryView } from "./MemoryView.tsx";
import { SettingsView } from "./SettingsView.tsx";
import { ModelsView } from "./ModelsView.tsx";
import { Palette } from "./Palette.tsx";
import { LocalApiConfirm } from "./LocalApiConfirm.tsx";

export type { VoiceAssetRow, VoiceSessionPayload } from "./appTypes.ts";
export { TOAST_FACT_MS } from "./appShared.tsx";
export type { ToastAction, NotifyFn } from "./appShared.tsx";

// ---------------------------------------------------------------------
// La app entera
// ---------------------------------------------------------------------

export function App() {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [bootFailed, setBootFailed] = useState(false);
  const systemDark = useSystemDark();
  // #118-B: el banco de velocidad en curso, en la raíz: la
  // puerta de envío del chat lo consulta y no abre turno
  // mientras el banco corre (la otra mitad vive en el
  // proceso, en la bandera del canal).
  const [benchRunning, setBenchRunning] = useState(false);
  const [section, setSection] = useState<Section>("chat");
  const [settingsTab, setSettingsTab] = useState<string>("about");
  const [currentId, setCurrentId] = useState<string | null>(null);
  // F-UI-10 (a-i): el estado de vuelo del turno vive en la
  // raíz, no en la instancia del chat: la vista se desmonta
  // al navegar y la instancia nueva nacía con «sin vuelo»
  // mientras el principal seguía drenando el turno parado,
  // con lo que el reenvío salía y moría en la guarda tardía.
  // En la raíz, la remonta hereda el vuelo y el asentamiento
  // del envío lo libera sea cual sea la vista montada.
  const [sending, setSending] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // E11 (paso 1): la hoja de atajos y el buscador global
  // viven en la raíz con la paleta: el mapa de la ventana
  // se decide aquí, y la vista del chat registra sus
  // costuras (ir al final, buscar dentro) en la referencia.
  const [shortcutSheetOpen, setShortcutSheetOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // UI-16 (DISENO-PC §8.1): el régimen estrecho y su
  // cajón. El estado nace con la forma del mediumRegime
  // de la vista del chat (matchMedia con su efecto y su
  // limpieza), a 799, y vive en la raíz porque gobierna
  // la carcasa entera. Nada se persiste: ninguna
  // preferencia nace ni se toca, y al cruzar el borde a
  // 800 o más el cajón nace cerrado (el estado no
  // sobrevive al cambio de régimen).
  const [narrowRegime, setNarrowRegime] = useState(
    () => window.matchMedia("(max-width: 799px)").matches,
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 799px)");
    const onChange = () => {
      setNarrowRegime(mq.matches);
      if (!mq.matches) setDrawerOpen(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  // UI-16: el par de foco del cajón, en la forma de
  // T-UI-B para el panel: al abrir se guarda a quien
  // abrió y el foco entra en el cajón; al cerrar, el
  // foco vuelve al botón de la tira. Si el cierre viene
  // del cruce de régimen, la tira ya no existe y la
  // devolución no encuentra botón: no ocurre.
  const drawerButtonRef = useRef<HTMLButtonElement>(null);
  const drawerOpenerRef = useRef<HTMLElement | null>(null);
  /** PF24: el escalón de letra pedido por el zoom y aún no servido por la foto. */
  const pendingFontStep = useRef<FontScale | null>(null);
  const drawerWasOpenRef = useRef(false);
  useEffect(() => {
    if (drawerOpen && !drawerWasOpenRef.current) {
      drawerOpenerRef.current = document.activeElement as HTMLElement | null;
      document.querySelector<HTMLElement>(".sidebar .btn.primary")?.focus();
    } else if (!drawerOpen && drawerWasOpenRef.current) {
      drawerButtonRef.current?.focus();
    }
    drawerWasOpenRef.current = drawerOpen;
  }, [drawerOpen]);
  const chatKeysRef = useRef<{ goEnd?: () => void; openFind?: () => void }>({});
  // T-UI-B (S-3): la acción de la paleta o del mapa que
  // solo habla dentro del chat y se pide fuera de él no
  // calla: queda pendiente aquí, en la raíz, y la vista
  // del chat la ejecuta al montar por la misma costura.
  const [pendingChatAction, setPendingChatAction] = useState<
    "search-in-chat" | "go-end" | null
  >(null);
  const clearPendingChatAction = useCallback(() => setPendingChatAction(null), []);
  // E11 (paso 7): el enlace nido:// que llega de fuera. El
  // principal lo retiene y lo resuelve contra el mundo de
  // la sesión; aquí solo se aplica su resolución (navegar
  // o avisar) y se recuerda el último número aplicado.
  const [guideLink, setGuideLink] = useState<{ id: string; seq: number } | null>(null);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);
  // AJ-2: la fecha del aviso de ajustes restablecidos que
  // la persona ya cerró en esta sesión (la foto consume el
  // marcador al servirlo, así que la tarjeta no vuelve ni
  // en la sesión ni entre sesiones; este estado solo la
  // esconde tras el cierre).
  const [recoveryDismissedAt, setRecoveryDismissedAt] = useState<string | null>(null);
  const [migrationDismissedKey, setMigrationDismissedKey] = useState<string | null>(null);
  // EV-P3: la marca local de datos ilegibles (la sustitución
  // defensiva de refresh la asienta cuando el DTO llega sin
  // listas) y el descarte de su tarjeta en esta pantalla.
  const [localDataNotice, setLocalDataNotice] = useState<"unreadable" | "corrupt" | null>(null);
  const [dataNoticeDismissed, setDataNoticeDismissed] = useState(false);
  const lastLinkSeq = useRef(0);
  // E11 (paso 9): el salto pedido por el buscador global:
  // la vista del chat lo cobra al montar o al cambiar.
  const [jumpRequest, setJumpRequest] = useState<{ index: number; seq: number } | null>(null);
  // E7 (paso 6): la ruta interna de la ficha,
  // `#/agenda/contacto/<id>`, abre la Agenda con esa ficha.
  const [agendaContactId, setAgendaContactId] = useState<string | null>(null);
  useEffect(() => {
    const applyHash = () => {
      const m = /^#\/agenda\/contacto\/(.+)$/.exec(window.location.hash);
      if (m) {
        setAgendaContactId(decodeURIComponent(m[1]));
        setSection("agenda");
      }
    };
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, []);
  const [welcomeSeen, setWelcomeSeen] = useState(false);
  // Ronda 12, cura 1: la semilla del ejemplo es de un solo
  // uso: la vista la consume al escribirla (la raíz la anula
  // en el mismo pase) y por eso ya no lleva el campo seq,
  // que nació como mecanismo de consumo y nunca tuvo
  // lector. Junto a ella vive el texto que la persona hizo
  // suyo sobre el ejemplo: la raíz lo guarda y la vista lo
  // vuelve a escribir en cada montaje, hasta que la persona
  // lo envía o lo deja vacío.
  const [guideDraft, setGuideDraft] = useState<{ text: string } | null>(null);
  const [seededText, setSeededText] = useState<string | null>(null);
  const [learnSignal, setLearnSignal] = useState(0);
  // UI B · UI-5: el estado del toast vive en la raíz
  // (un solo toast vivo para toda la app) y su
  // temporizador de desaparición con él: el de hecho
  // vive TOAST_FACT_MS y el de borrado lo que el canal
  // del pendiente sirvió en su undoWindowMs.
  // Auditoría 2026-12-15 (PF10): el toast se retiene con el ratón o el
  // foco encima y al soltarlo cuenta lo que le quedaba (nunca menos de
  // TOAST_RESUME_MIN_MS). Si su acción tiene ventana en el principal,
  // la retención viaja también allí por onHold.
  const [toast, setToast] = useState<{ text: string; action?: ToastAction } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const toastDeadline = useRef(0);
  const toastRemaining = useRef<number | null>(null);
  const toastLive = useRef<{ text: string; action?: ToastAction } | null>(null);
  const releaseHeld = () => {
    if (toastRemaining.current !== null) toastLive.current?.action?.onHold?.(false);
    toastRemaining.current = null;
  };
  const armToast = (ms: number) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastDeadline.current = Date.now() + ms;
    toastTimer.current = window.setTimeout(() => {
      toastLive.current = null;
      setToast(null);
    }, ms);
  };
  const notify = useCallback<NotifyFn>((text, action) => {
    releaseHeld();
    const next = { text, action };
    toastLive.current = next;
    setToast(next);
    armToast(action?.lifetimeMs ?? TOAST_FACT_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const dismissToast = useCallback(() => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    releaseHeld();
    toastLive.current = null;
    setToast(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const pauseToast = useCallback(() => {
    if (!toastLive.current || toastRemaining.current !== null) return;
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = null;
    toastRemaining.current = Math.max(0, toastDeadline.current - Date.now());
    toastLive.current.action?.onHold?.(true);
  }, []);
  const resumeToast = useCallback(() => {
    if (!toastLive.current || toastRemaining.current === null) return;
    const left = toastRemaining.current;
    releaseHeld();
    armToast(Math.max(left, TOAST_RESUME_MIN_MS));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = useCallback(async () => {
    let b: Boot;
    try {
      b = await window.nido.bootstrap();
    } catch {
      // El arranque no se traga su propio fallo (auditoría del
      // arranque): sin bootstrap no hay ni idioma cargado, así
      // que la pantalla de fallo habla el idioma del sistema y
      // ofrece reintentar.
      setBootFailed(true);
      return;
    }
    setBootFailed(false);
    // H-M2, la mitad del renderizador: un bootstrap que vuelve
    // sin sus listas no puede tumbar la app en blanco; se lee
    // con las listas vacías y la puerta de la bóveda manda.
    // EV-P3: la sustitución se conserva, pero ya no disfraza:
    // si salta, la carcasa asienta la misma marca «unreadable»
    // (un DTO malformado ES un «no se pudo leer») y la tarjeta
    // de datos lo dice en contexto.
    let dtoMalformed = false;
    if (!Array.isArray(b.conversations)) {
      b.conversations = [];
      dtoMalformed = true;
    }
    if (!Array.isArray(b.models)) {
      b.models = [];
      dtoMalformed = true;
    }
    setLocalDataNotice(dtoMalformed ? "unreadable" : null);
    // EV-P3: el descarte es de la sesión de pantalla: un
    // refresco que traiga la marca otra vez la vuelve a
    // enseñar.
    if (b.dataNotice || dtoMalformed) setDataNoticeDismissed(false);
    setBoot(b);
    if (b.conversations.length > 0 && currentId == null) {
      setCurrentId(b.conversations[0].id);
    }
  }, [currentId]);

  // La guía (pasada de la guía): el toque de un ejemplo pasa por
  // la costura exampleTap, que escribe en el compositor y nunca
  // envía; y las vías del gancho (el pie del Acerca de y la
  // entrada de Ajustes) aterrizan en Biblioteca con la sección
  // «Aprende» en su índice. Viven con los demás hooks, antes de
  // cualquier retorno temprano: tras un retorno serían más hooks
  // que en el render de la puerta y React tumba la app (error
  // 310, cazado por la pasada de aceptación en vivo).
  // Ronda 12, cura 1: el consumo de la semilla. La vista lo
  // llama en el mismo efecto que escribe el ejemplo, y la
  // raíz anula la semilla en ese pase: entre la escritura y
  // el consumo no existe un render en el que la semilla
  // siga viva, así que ninguna vuelta posterior a la
  // sección puede re-escribirla.
  const onGuideDraftConsumed = useCallback(() => setGuideDraft(null), []);
  // El escritor único de la semilla: los tres caminos que
  // siembran (el ejemplo de Aprende, el aterrizaje de la
  // primera descarga y el onIdea de la bienvenida) pasan
  // por aquí, así el consumo y el agotamiento se gobiernan
  // en un solo sitio. El gesto nuevo manda sobre el texto
  // guardado de la persona: tocar otro ejemplo lo limpia,
  // porque el toque es su intención viva y el texto
  // guardado es un borrador que ella ya dejó al salir. Es
  // la única vía en la que ese texto muere sin envío ni
  // borrado, y queda declarada aquí.
  const plantExample = useCallback((outcome: ExampleTapOutcome) => {
    setGuideDraft({ text: outcome.composerText });
    setSeededText(null);
    setWelcomeSeen(true);
    setSection(outcome.navigateTo);
  }, []);
  const onGuideExample = useCallback((text: string) => {
    plantExample(exampleTap(text));
  }, [plantExample]);
  const goLearn = useCallback(() => {
    setLearnSignal((n) => n + 1);
    setSection("library");
  }, []);

  // M-2 (PV-puerta): el aterrizaje al completarse la primera
  // descarga. El gestor lo llama solo cuando la descarga
  // terminó, el modelo quedó cargado por la vía de hoy y no
  // había conversación viva: la persona aparece en el chat
  // con el primer ejemplo de la guía ya escrito en el
  // compositor, sin enviarlo, por la misma costura que el
  // toque de un ejemplo usa. Si el ejemplo no se resolviera
  // (árbol de guía vacío), el aterrizaje ocurre igual, sin
  // borrador: el modelo que por fin existe es el hecho; el
  // ejemplo es su adorno, no su puerta.
  const onFirstModelReady = useCallback(() => {
    const guide = boot
      ? ((boot.strings as Record<string, unknown>).guide as GuideTree | undefined)
      : undefined;
    const lesson = guide?.modules
      .find((m) => m.id === "empezar")
      ?.lessons.find((l) => l.id === "hablar-con-nido");
    const example = lesson?.examples[0];
    if (example) {
      plantExample(exampleTap(example));
      return;
    }
    setWelcomeSeen(true);
    setSection("chat");
  }, [boot, plantExample]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // E11 (paso 7): la recogida del enlace retenido: al
  // aviso en caliente, al arrancar y tras desbloquear (la
  // resolución «hold» no se marca aplicada: la ruta se
  // dirime cuando la bóveda abre, sin que un id existente
  // y uno inexistente se distingan antes).
  const pullLink = useCallback(async () => {
    if (!boot) return;
    const r = await window.nido
      .linkPending({ afterSeq: lastLinkSeq.current })
      .catch(() => null);
    if (!r?.ok || !r.resolution || typeof r.seq !== "number") return;
    const res = r.resolution;
    if (res.kind === "hold") return;
    lastLinkSeq.current = r.seq;
    if (res.kind === "navigate") {
      if (res.conversationId) setCurrentId(res.conversationId);
      if (res.guideId) setGuideLink({ id: res.guideId, seq: r.seq });
      setSection(res.section);
    } else {
      setSection(res.section);
      const keys: Record<string, string> = {
        malformed: "linkMalformed",
        "chat-missing": "linkChatMissing",
        "guide-missing": "linkGuideMissing",
        "guide-not-installed": "linkGuideNotInstalled",
      };
      setLinkNotice(
        lookup(boot.strings as Strings, "pcSurface", keys[res.notice] ?? "linkMalformed"),
      );
    }
  }, [boot]);

  useEffect(() => {
    const off = window.nido?.onLink(() => {
      void pullLink();
    });
    return off;
  }, [pullLink]);

  useEffect(() => {
    if (boot?.vault.unlocked) void pullLink();
  }, [boot?.vault.unlocked, pullLink]);

  // E9 (paso 5): la oferta de la reserva del sistema gobierna
  // el adaptador de lectura desde el bootstrap.
  useEffect(() => {
    setReserveOffered(boot?.voiceSystemReserveEnabled ?? true);
  }, [boot?.voiceSystemReserveEnabled]);

  useEffect(() => {
    const off = window.nido?.onVaultLocked(() => {
      setPaletteOpen(false);
      // La lectura en curso se detiene al bloquear, para
      // las dos voces (la de la casa y la reserva del
      // sistema): sin esta línea la reserva sigue leyendo
      // el texto entero sobre la pantalla de bloqueo
      // (hallazgo 23 de la ronda 2 de la caza post-E12).
      stopSpeaking();
      void refresh();
    });
    return off;
  }, [refresh]);

  // E8 (paso 6): la carcasa pide enseñar una superficie (el
  // clic de la notificación del sistema lleva a la vista de
  // Avisos; la bandeja, a un chat nuevo o a Emergencia).
  const [noticesSignal, setNoticesSignal] = useState(0);
  // H-3: la superficie de emergencias con la bóveda
  // bloqueada está abierta. La levantan el botón de la
  // puerta y la acción de Emergencia de la bandeja; se
  // baja al volver al formulario y al desbloquear, y no
  // sobrevive a la sesión.
  const [lockedEmergencyOpen, setLockedEmergencyOpen] = useState(false);
  useEffect(() => {
    const off = window.nido?.onNoticesShow((p) => {
      if (p.target === "chat-new") {
        setCurrentId(`conv-${Date.now()}`);
        setSection("chat");
      } else if (p.target === "emergency") {
        setSection("emergency");
        // H-3: con la bóveda cerrada, la señal abre la
        // superficie bloqueada en vez del formulario: quien
        // pulsa Emergencia en la bandeja quiere ayuda ya.
        // Con sesión manda la sección, como siempre, y la
        // rama de la puerta ni se pinta.
        setLockedEmergencyOpen(true);
      } else {
        setNoticesSignal((n) => n + 1);
        setSection("agenda");
      }
    });
    return off;
  }, []);

  useEffect(() => {
    if (!boot) return;
    const root = document.documentElement;
    // C-1 (§7.3): el cambio de tema es un solo paso. La raíz
    // lleva la clase de supresión mientras el tema se fija y
    // la retira tras el siguiente pintado, para que los
    // fondos con hover no animen su cambio de tema.
    root.classList.add("theme-switching");
    if (resolvedTheme(boot.prefs.theme, systemDark) === "night") root.dataset.theme = "night";
    else delete root.dataset.theme;
    // F-25 (patrón A): el documento declara el idioma de
    // la interfaz desde la misma foto, para que el
    // lector de pantalla pronuncie en el idioma que la
    // pantalla enseña; el tipo cerrado de la preferencia
    // ("es" | "en" | "pt") es ya el valor del atributo,
    // sin mapeo. La carcasa conserva su lang estático:
    // es la lengua previa a este bootstrap, no la que
    // gobierna.
    root.lang = boot.prefs.lang;
    // PF14 (auditoría 2026-12-15): las cifras con decimales siguen
    // el idioma de la interfaz desde la misma foto.
    setNumberLang(boot.prefs.lang);
    // E11 (paso 6): la escala sale del escalón del almacén
    // y de su única tabla (zoom.ts); la preferencia
    // numérica de la carcasa quedó retirada con D-3.
    root.style.setProperty(
      "--font-scale",
      String(fontScaleFactor((boot.fontScaleStep ?? "standard") as FontScale)),
    );
    root.style.setProperty("--sidebar-width", `${boot.prefs.sidebarWidth}px`);
    // T-UI-B (UI-6): el ancho recordado del panel de
    // fuentes viaja por la misma variable fijada en
    // vivo, desde la misma foto.
    root.style.setProperty("--sources-panel-width", `${boot.prefs.sourcesPanelWidth}px`);
    requestAnimationFrame(() => root.classList.remove("theme-switching"));
  }, [boot]);

  // UI común: con «Como el sistema», cambiar el tema del sistema
  // operativo repinta la raíz en vivo, en un solo paso como el
  // cambio de tema de Ajustes. El efecto de arriba ya pinta el
  // tema resuelto cada vez que cambia la foto.
  useEffect(() => {
    if (!boot || boot.prefs.theme !== "system") return;
    const root = document.documentElement;
    root.classList.add("theme-switching");
    if (systemDark) root.dataset.theme = "night";
    else delete root.dataset.theme;
    requestAnimationFrame(() => root.classList.remove("theme-switching"));
  }, [systemDark]);

  // PF23 (auditoría 2026-12-15): con la bóveda cerrada, Ctrl+K no
  // abre la paleta (antes quedaba abierta esperando al desbloqueo),
  // y al bloquearse se cierra.
  const vaultUnlocked = boot?.vault.unlocked === true;
  useEffect(() => {
    if (!vaultUnlocked) {
      setPaletteOpen(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [vaultUnlocked]);

  // La aplicación de una acción del mapa: la comparten el
  // enrutador de teclas y la paleta (que invoca las mismas
  // acciones por su id de la hoja), para que un gesto y su
  // entrada en la paleta hagan exactamente lo mismo.
  const applyShortcutAction = useCallback(
    (action: import("../../../src/desktop/atajos.js").ShortcutAction) => {
      if (!boot) return;
      switch (action.kind) {
        case "new-chat":
          setCurrentId(`conv-${Date.now()}`);
          setSection("chat");
          setDrawerOpen(false);
          break;
        case "global-search":
          setSearchOpen(true);
          break;
        case "search-in-chat":
          if (section === "chat") chatKeysRef.current.openFind?.();
          else {
            setPendingChatAction("search-in-chat");
            setSection("chat");
          }
          break;
        case "go-end":
          if (section === "chat") chatKeysRef.current.goEnd?.();
          else {
            setPendingChatAction("go-end");
            setSection("chat");
          }
          break;
        case "stop":
          void window.nido.turnStop();
          break;
        case "close-sheet":
          setPaletteOpen(false);
          setShortcutSheetOpen(false);
          setSearchOpen(false);
          break;
        case "section":
          setSection(NAV[action.index].id);
          setDrawerOpen(false);
          break;
        case "model-manager":
          setSection("modelos");
          setDrawerOpen(false);
          break;
        case "shortcut-sheet":
          setShortcutSheetOpen(true);
          break;
        case "zoom-in":
        case "zoom-out":
        case "zoom-reset": {
          // E11 (paso 6): el zoom mueve el escalón del
          // almacén por su única tabla y lo persiste por
          // el canal de ajustes.
          // PF24 (auditoría 2026-12-15): dos pulsaciones seguidas
          // leían el mismo escalón viejo hasta que volvía la foto
          // y el segundo paso se perdía. El escalón pedido y aún
          // no servido manda sobre el de la foto.
          const current = (pendingFontStep.current ?? boot.fontScaleStep ?? "standard") as FontScale;
          const next =
            action.kind === "zoom-reset"
              ? resetFontScaleStep()
              : stepFontScale(current, action.kind === "zoom-in" ? 1 : -1);
          if (next !== current) {
            pendingFontStep.current = next;
            document.documentElement.style.setProperty("--font-scale", String(fontScaleFactor(next)));
            void Promise.resolve(window.nido.settingsSet({ fontScaleStep: next }))
              .catch(() => undefined) // silencio-justificado: la foto que sigue enseña el escalón guardado
              .then(() => refresh())
              .finally(() => {
                if (pendingFontStep.current === next) pendingFontStep.current = null;
              });
          }
          break;
        }
        default:
          break; // el envío vive en el composer
      }
    },
    [boot, section, refresh],
  );

  // La invocación desde la paleta: el id de la hoja se
  // traduce a su acción por la misma lista (la fila de la
  // hoja trae su acción), sin una segunda lista.
  const runPaletteAction = useCallback(
    (id: string) => {
      if (!boot) return;
      const row = shortcutSheetRows(boot.sendOnEnter ?? true).find((r) => r.id === id);
      if (row) applyShortcutAction(row.action);
    },
    [boot, applyShortcutAction],
  );

  // E11 (paso 1): el mapa de atajos de la ventana, decidido
  // por el resolvedor de la pieza (src/desktop/atajos.ts)
  // contra el contexto vivo. Intro lo posee el composer
  // (su propio manejador decide enviar, saltar o la
  // emergencia) y Fin dentro de un campo de texto es del
  // texto; aquí vive el resto del mapa. Ningún atajo es
  // global: sin el foco en la ventana, este escuchador no
  // produce efecto alguno, y con la bóveda cerrada el mapa
  // entero duerme.
  useEffect(() => {
    if (!boot?.vault.unlocked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") return;
      const el = document.activeElement as HTMLElement | null;
      const inComposer = el?.dataset?.composer === "true";
      const inTextField =
        el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
      if (e.key === "End" && (inComposer || inTextField)) return;
      // UI-16: Esc cierra el cajón sumándose a la
      // escalera vigente en su sitio, sin adelantar a
      // nadie: la detención de la generación va antes
      // (con un turno en vuelo, Esc es del turno) y las
      // hojas abiertas van antes (son modales y van por
      // encima); el cajón se cierra con los demás
      // cerrables, tras ellas.
      if (e.key === "Escape" && drawerOpen && !sending && !paletteOpen && !shortcutSheetOpen && !searchOpen) {
        e.preventDefault();
        setDrawerOpen(false);
        return;
      }
      const action = resolveShortcut(
        {
          key: e.key,
          ctrlKey: e.ctrlKey,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          metaKey: e.metaKey,
          isComposing: e.isComposing,
        },
        {
          generating: sending,
          emergencyPill: false,
          sheetOpen: paletteOpen || shortcutSheetOpen || searchOpen,
          inComposer,
          sendOnEnter: boot.sendOnEnter ?? true,
        },
      );
      if (!action) return;
      e.preventDefault();
      applyShortcutAction(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [boot, sending, paletteOpen, shortcutSheetOpen, searchOpen, drawerOpen, applyShortcutAction]);

  if (!boot) {
    // Sin preferencia guardada que leer todavía (el arranque
    // no ha llegado): decide la escalera gobernada, la misma
    // que siembra las preferencias, no una escalera propia.
    const lang = defaultLangForLocale(navigator.language);
    const bootText = {
      es: { title: "NIDO no pudo arrancar", body: "Algo falló al preparar la app en este dispositivo.", retry: "Intentar otra vez", checking: "Preparando la app en este dispositivo." },
      en: { title: "NIDO could not start", body: "Something failed while preparing the app on this device.", retry: "Try again", checking: "Preparing the app on this device." },
      pt: { title: "O NIDO não conseguiu iniciar", body: "Algo falhou ao preparar o app neste dispositivo.", retry: "Tentar de novo", checking: "Preparando o app neste dispositivo." },
    }[lang];
    if (!bootFailed) {
      // UI-14 (T-UI-D): la pantalla de comprobación,
      // hermana de la de error de aquí abajo: mientras
      // el bootstrap no llega, la app se pinta desde el
      // primer fotograma (la mascota en su rol y una
      // línea llana de estado) en vez de devolver null
      // y dejar la ventana vacía sobre su fondo.
      return (
        <div className="vault-gate">
          <div className="card vault-card">
            <img src="/mascot-nido.png" alt="" width={56} height={56} />
            <Spinner label={bootText.checking} />
          </div>
        </div>
      );
    }
    return (
      <div className="vault-gate">
        <div className="card vault-card">
          <img src="/mascot-nido.png" alt="" width={56} height={56} />
          <h2>{bootText.title}</h2>
          <p>{bootText.body}</p>
          <Button label={bootText.retry} onClick={() => void refresh()} icon="refresh" />
        </div>
      </div>
    );
  }
  if (!boot.vault.unlocked) {
    if (lockedEmergencyOpen) {
      return (
        <LockedEmergencyView boot={boot} onBack={() => setLockedEmergencyOpen(false)} />
      );
    }
    return (
      <VaultGate
        boot={boot}
        onDone={() => {
          setLockedEmergencyOpen(false);
          void refresh();
        }}
        onOpenEmergency={() => setLockedEmergencyOpen(true)}
      />
    );
  }

  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);

  const openSettings = (tab: string) => {
    setSettingsTab(tab);
    setSection("settings");
  };

  // UI-16: la sección vigente, para la etiqueta del
  // botón de la tira en el régimen estrecho: el botón
  // dice dónde estás y abre la navegación.
  const currentNav = NAV.find((n) => n.id === section) ?? NAV[0];

  return (
    <ToastContext.Provider value={notify}>
    <div className="app-shell">
      <Sidebar
        boot={boot}
        section={section}
        setSection={setSection}
        currentId={currentId}
        setCurrentId={setCurrentId}
        refresh={refresh}
        goLearn={goLearn}
        narrow={narrowRegime}
        drawerOpen={drawerOpen}
        onNavigate={() => setDrawerOpen(false)}
      />
      {narrowRegime && drawerOpen && (
        <div className="drawer-veil" onClick={() => setDrawerOpen(false)} />
      )}
      <div className="main-column">
        {narrowRegime && (
          <div className="narrow-bar">
            <button
              ref={drawerButtonRef}
              className="narrow-toggle"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <Icon name="menu" size={20} /> {P(currentNav.key)}
            </button>
          </div>
        )}
        {linkNotice && (
          <div className="link-notice" role="status">
            <span>{linkNotice}</span>
            <button onClick={() => setLinkNotice(null)} aria-label={P("findClose")}>
              ×
            </button>
          </div>
        )}
        {boot.settingsRecoveredAt && boot.settingsRecoveredAt !== recoveryDismissedAt && (
          <div className="link-notice" role="alert">
            <span>
              <strong>{lookup(s, "settings", "recoveredTitle")}</strong>{" "}
              {lookup(s, "settings", "recoveredNotice")}
            </span>
            <button
              onClick={() => setRecoveryDismissedAt(boot.settingsRecoveredAt ?? null)}
              aria-label={lookup(s, "common", "close")}
            >
              ×
            </button>
          </div>
        )}
        {boot.memoryMigrated &&
          migrationDismissedKey !== `${boot.memoryMigrated.from}->${boot.memoryMigrated.to}` && (
            <div className="link-notice" role="alert">
              <span>{lookup(s, "settings", "migratedNotice")}</span>
              <button
                onClick={() =>
                  setMigrationDismissedKey(
                    boot.memoryMigrated ? `${boot.memoryMigrated.from}->${boot.memoryMigrated.to}` : null,
                  )
                }
                aria-label={lookup(s, "common", "close")}
              >
                ×
              </button>
            </div>
          )}
        {(boot.dataNotice ?? localDataNotice) != null && !dataNoticeDismissed && (
          <div className="link-notice" role="alert">
            <span>
              <strong>{P("dataNoticeTitle")}</strong>{" "}
              {P((boot.dataNotice ?? localDataNotice) === "corrupt" ? "dataNoticeCorrupt" : "dataNoticeUnreadable")}
            </span>
            <button onClick={() => void refresh()}>{P("actionRetry")}</button>
            <button onClick={() => setDataNoticeDismissed(true)} aria-label={P("toastDismiss")}>
              ×
            </button>
          </div>
        )}
        {section === "chat" &&
          (!welcomeSeen && boot.conversations.length === 0 ? (
            <WelcomeView
              boot={boot}
              refresh={refresh}
              onStart={() => setWelcomeSeen(true)}
              onIdea={(prompt) => {
                plantExample(exampleTap(prompt));
              }}
            />
          ) : (
            <ChatView
              boot={boot}
              currentId={currentId}
              setCurrentId={setCurrentId}
              sending={sending}
              onSendingChange={setSending}
              benchRunning={benchRunning}
              refresh={refresh}
              guideDraft={guideDraft}
              onGuideDraftConsumed={onGuideDraftConsumed}
              seededText={seededText}
              onSeededText={setSeededText}
              keysRef={chatKeysRef}
              pendingChatAction={pendingChatAction}
              clearPendingChatAction={clearPendingChatAction}
              jumpRequest={jumpRequest}
              goModels={() => setSection("modelos")}
              goLearn={goLearn}
              goTone={() => { setSettingsTab("tone"); setSection("settings"); }}
              goVoice={() => { setSettingsTab("voice"); setSection("settings"); }}
            />
          ))}
        {section === "emergency" && (
          <EmergencyView boot={boot} goChat={(id) => { setCurrentId(id); setSection("chat"); }} refresh={refresh} />
        )}
        {section === "agenda" && <AgendaView boot={boot} contactId={agendaContactId} noticesSignal={noticesSignal} />}
        {section === "modelos" && (
          <ModelsView
            boot={boot}
            refresh={refresh}
            onFirstModelReady={onFirstModelReady}
            sending={sending}
            benchRunning={benchRunning}
            openSettings={openSettings}
            setSection={setSection}
            onBenchRunningChange={setBenchRunning}
          />
        )}
        {section === "nido" && <NidoPanel strings={boot.strings as Record<string, unknown>} bridge={window.nido} />}
        {section === "library" && (
          <LibraryView
            boot={boot}
            onGuideExample={onGuideExample}
            learnSignal={learnSignal}
            guideLink={guideLink}
          />
        )}
        {section === "memory" && <MemoryView boot={boot} />}
        {section === "settings" && (
          <SettingsView
            boot={boot}
            tab={settingsTab}
            setTab={setSettingsTab}
            refresh={refresh}
            goLibrary={goLearn}
            goModels={() => setSection("modelos")}
          />
        )}
      </div>
      {/* API local: las acciones que otra app pide se confirman aquí, sobre cualquier sección. */}
      {boot.vault.unlocked && <LocalApiConfirm s={s} />}
      {paletteOpen && boot.vault.unlocked && (
        <Palette
          boot={boot}
          close={() => setPaletteOpen(false)}
          go={(sec, convId) => {
            if (convId) setCurrentId(convId);
            setSection(sec);
            setPaletteOpen(false);
          }}
          openSettings={openSettings}
          runAction={runPaletteAction}
          openGuide={(lessonId) => {
            setGuideLink({ id: lessonId, seq: Date.now() });
            setSection("library");
            setPaletteOpen(false);
          }}
          openPack={() => {
            setSection("library");
            setPaletteOpen(false);
          }}
        />
      )}
      {shortcutSheetOpen && boot.vault.unlocked && (
        <ShortcutSheet
          P={P}
          sendOnEnter={boot.sendOnEnter ?? true}
          close={() => setShortcutSheetOpen(false)}
        />
      )}
      {searchOpen && boot.vault.unlocked && (
        <GlobalSearch
          boot={boot}
          P={P}
          close={() => setSearchOpen(false)}
          onJump={(convId, index) => {
            setCurrentId(convId);
            setSection("chat");
            setJumpRequest({ index, seq: Date.now() });
            setSearchOpen(false);
          }}
        />
      )}
      <ToastHost
        toast={toast}
        P={P}
        onDismiss={dismissToast}
        onPause={pauseToast}
        onResume={resumeToast}
        onAction={() => {
          toast?.action?.run();
          dismissToast();
        }}
      />
    </div>
    </ToastContext.Provider>
  );
}
