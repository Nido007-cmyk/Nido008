/**
 * La vista y la pestaña de modelos. Salieron de App.tsx sin cambios.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { formatRate, rateFromSamples, RATE_WINDOW_MS, type RateSample } from "./downloadRate.ts";
import { type Boot, type ModelInfo } from "./appTypes.ts";
import { type Section, type Strings, fill, gb, lookup, lookupPath, rate } from "./appShared.tsx";
import { Button } from "../kit/index.ts";
import { fitText } from "./VaultGate.tsx";
import { EvaluationView } from "./EvaluationView.tsx";

// La sección Modelos de la barra: el gestor en la forma de esta
// tanda (la lista con sus estados reales y la carga por la vía
// única); el gestor entero con su cola de descargas es de E4.
export function ModelsView({
  boot,
  refresh,
  onFirstModelReady,
  sending,
  benchRunning,
  openSettings,
  setSection,
  onBenchRunningChange,
}: {
  boot: Boot;
  refresh: () => Promise<void>;
  onFirstModelReady: () => void;
  /** #118-B: el turno en vuelo y las puertas de la casa Evaluation. */
  sending: boolean;
  /** E-1 (curas #118-B): el banco en curso frena el gestor. */
  benchRunning: boolean;
  openSettings: (tab: string) => void;
  setSection: (section: Section) => void;
  onBenchRunningChange: (v: boolean) => void;
}) {
  return (
    <div className="view-scroll">
      <div className="view-column models-column">
        <ModelsTab
          boot={boot}
          refresh={refresh}
          onFirstModelReady={onFirstModelReady}
          sending={sending}
          benchRunning={benchRunning}
          openSettings={openSettings}
          setSection={setSection}
          onBenchRunningChange={onBenchRunningChange}
        />
      </div>
    </div>
  );
}

/**
 * El gestor de modelos (E4 paso 6, DISENO-PC §4): cabecera de
 * la máquina, la lista con sus insignias honestas y sus
 * estados de descarga, y la ficha con la cuenta de memoria
 * desglosada. Los datos son los del gestor del proceso
 * principal (censo con huella y tarjetas derivadas); el
 * bootstrap solo cubre el primer instante.
 */
export function ModelsTab({
  boot,
  refresh,
  onFirstModelReady,
  sending,
  benchRunning,
  openSettings,
  setSection,
  onBenchRunningChange,
}: {
  boot: Boot;
  refresh: () => Promise<void>;
  onFirstModelReady: () => void;
  /** #118-B: las puertas de la casa Evaluation. */
  sending: boolean;
  /** E-1 (curas #118-B): con el banco en curso, la tarjeta
   * de entrada y las cargas del gestor se deshabilitan. */
  benchRunning: boolean;
  openSettings: (tab: string) => void;
  setSection: (section: Section) => void;
  onBenchRunningChange: (v: boolean) => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  // #118-B: la sub-vista del gestor: el gestor de siempre o
  // la casa Evaluation, que se abre desde su tarjeta de
  // entrada y vuelve aquí.
  const [modelsSubView, setModelsSubView] = useState<"manager" | "evaluation">("manager");
  const [data, setData] = useState<{
    models: ModelInfo[];
    recommendation: Boot["recommendation"];
  } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // E-EST-9: la fila cuya carga está en vuelo, aparte del
  // busy compartido (que también cubre el descarte y la
  // descarga): solo la carga pinta su letra de carga.
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<{ id: string; note: string; message: string } | null>(null);
  // El sello de emisión de la guardia de secuencia (AU-2):
  // cada lectura y cada gesto toman el siguiente número al
  // emitir, y una respuesta solo escribe si su sello sigue
  // siendo el vigente al volver. Una foto generada antes de
  // una operación (la completa del montaje, cuyo refresh se
  // encola por delante de la activación del clic) no puede
  // así enterrar el resultado de la operación aterrizando
  // después: superada, se descarta en silencio.
  const applySeq = useRef(0);
  // La foto vigente en un espejo: la guarda de
  // conversaciones del aterrizaje de M-2 se cobra al
  // completarse la descarga, no al empezarla, y la
  // clausura del gesto conserva la foto de su render
  // durante los minutos que la transferencia dura.
  const bootRef = useRef(boot);
  bootRef.current = boot;
  const models = data?.models ?? boot.models;
  const recommendation = data?.recommendation ?? boot.recommendation;

  const pull = useCallback(
    async (light: boolean) => {
      const seq = ++applySeq.current;
      const apply = (r: { ok: boolean; models: ModelInfo[]; recommendation: Boot["recommendation"] }) => {
        if (r.ok && seq === applySeq.current)
          setData({ models: r.models, recommendation: r.recommendation });
      };
      try {
        apply(light ? await window.nido.modelsListLight() : await window.nido.modelsList());
      } catch {
        // La red de §5 del bloque del loop (H-LOOP-7): si la
        // invocación entera rechaza, la vista cae a la forma
        // ligera (que no paga el censo) antes de rendirse al
        // bootstrap, en vez de quedarse con él para siempre y
        // sin aviso con la promesa sin cazar. Si la ligera
        // también rechaza, la vista se queda con el bootstrap,
        // que ya trae su cuenta.
        if (light) return;
        try {
          apply(await window.nido.modelsListLight());
        } catch {
          /* sin red posible: manda el bootstrap */
        }
      }
    },
    [],
  );
  useEffect(() => {
    // Al montar llegan las dos formas (AU-1): la ligera
    // aterriza en milisegundos con las tarjetas vivas — si
    // hay una transferencia en curso empezada antes de
    // entrar, su fila entra en «downloading» y el sondeo se
    // arma — y la completa aterriza cuando la cola se
    // libera, con el censo fresco, que es su papel. Pedir
    // solo la completa dejaba a la vista recién montada con
    // la foto del arranque hasta que la transferencia
    // terminara, porque la completa espera tras la cola
    // serie que la descarga entera ocupa.
    void pull(true);
    void pull(false);
  }, [pull]);
  // El sondeo se arma también con el gesto en vuelo
  // (busy), no solo con la fila ya en «downloading»:
  // armarlo solo con la fila descubierta es el huevo y la
  // gallina de AU-1, porque la fila solo llega a decir
  // «downloading» si alguien lee el almacén vivo mientras
  // la transferencia corre, y el gesto es lo primero que
  // sabe que corre. La pierna cubre también la carga y el
  // descarte: son lecturas ligeras de solo lectura, sin
  // censo ni cola, inofensivas ahí y útiles en el
  // descarte, que sí espera tras la cola.
  const anyDownloading =
    busy !== null || models.some((m) => m.state === "downloading");
  useEffect(() => {
    if (!anyDownloading) return;
    const t = setInterval(() => void pull(true), 600);
    return () => clearInterval(t);
  }, [anyDownloading, pull]);

  // CM-4: la insignia se refresca al recuperar el
  // foco la ventana. Una vista quieta conservaba la
  // foto de su montaje aunque la memoria de la
  // máquina cambiara entera; el refresco es la
  // lectura ligera, la misma del sondeo, y su canal
  // es de los silenciosos (cura 1 de la caza): que
  // la ventana vuelva no rearma el bloqueo por
  // inactividad ni cuenta como actividad.
  useEffect(() => {
    const onFocus = () => void pull(true);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void pull(true);
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [pull]);

  // UI-1: el registro de muestras de la tasa. Un efecto
  // lo alimenta en cada foto nueva (por cada modelo en
  // «downloading», la muestra de sus bytes contados,
  // podada a la ventana del módulo); el registro lee la
  // foto, no la altera, y la tasa se calcula al pintar
  // desde el módulo puro, nunca en el efecto.
  const rateSamples = useRef<Map<string, RateSample[]>>(new Map());
  useEffect(() => {
    const now = Date.now();
    for (const m of models) {
      if (m.state !== "downloading" || !m.transfer) continue;
      const series = rateSamples.current.get(m.id) ?? [];
      series.push({ t: now, bytes: m.transfer.downloadedBytes });
      rateSamples.current.set(
        m.id,
        series.filter((sm) => sm.t >= now - RATE_WINDOW_MS),
      );
    }
  }, [models]);

  const applyModels = (r: { models?: ModelInfo[] }, seq: number) => {
    // Con sello viejo, la vuelta es en silencio y entera
    // (AU-2): ni escribe los datos ni dispara el pull de la
    // rama sin modelos, porque una emisión más nueva ya
    // está en vuelo y traerá la verdad.
    if (seq !== applySeq.current) return;
    if (r.models) {
      setData((d) => ({
        models: r.models as ModelInfo[],
        recommendation: d?.recommendation ?? boot.recommendation,
      }));
    } else void pull(true);
  };
  const download = async (id: string) => {
    setBusy(id);
    const seq = ++applySeq.current;
    // La foto previa del gesto de M-2 (PV-puerta): si ya
    // había un LLM instalado o un modelo residente cuando
    // la descarga empieza, su terminación no es «la
    // primera» y no aterriza. Se toma sobre el mismo
    // estado que la vista pinta, y todos los gestos de
    // descarga de un LLM pasan por esta función, también
    // Continuar y Reintentar: una descarga reanudada que
    // completa también es la primera, si lo es.
    const hadLlm = models.some((m) => m.installed && m.kind === "llm");
    const hadResident = models.some((m) => m.resident);
    // La promesa se captura y la ligera se pide en el
    // acto, antes del await (AU-1): la llamada del canal
    // no responde hasta que la transferencia entera
    // termina, y esperar su asentamiento antes de leer
    // nada dejaba la fila en «sin descargar» durante
    // minutos, sin barra ni pausa. La semántica de
    // asentamiento no cambia: misma espera, mismo
    // applyModels al final. Es la forma del móvil
    // traducida a esta carcasa: allí el gesto pone la
    // fila en el almacén observable en síncrono; aquí,
    // la vista pide la foto viva del almacén del
    // principal en el mismo gesto.
    const pending = window.nido.modelDownload(id);
    void pull(true);
    // Auditoría 2026-12-15 (PF20): si el canal falla, la fila no se
    // queda ocupada para siempre; se suelta y se vuelve a leer.
    let r: Awaited<typeof pending>;
    try {
      r = await pending;
    } catch {
      setBusy(null);
      void pull(true);
      return;
    }
    setBusy(null);
    applyModels(r, seq);
    // M-2 (PV-puerta): el aterrizaje al completar la
    // primera descarga. Vive en su propio camino dentro de
    // esta continuación, fuera de applyModels y de su
    // guardia de secuencia AU-2: una foto superada no
    // puede enterrar el aterrizaje, y el aterrizaje no
    // puede dispararse desde una foto. Dispara por
    // terminación, monte lo que monte: la clausura de la
    // promesa sobrevive al desmontaje de la vista, así que
    // la continuación corre aunque la persona haya salido
    // de Modelos durante la descarga, y la conjunción de
    // guardas manda — resultado en ok y
    // no pausado, el modelo instalado en la foto devuelta,
    // ni LLM ni residente en la foto previa, y
    // conversaciones en 0 al completarse (quien conversó
    // por Emergencia mientras descargaba no es
    // interrumpido). Solo entonces se carga el modelo por
    // la misma vía de hoy, y solo con la carga en ok se
    // llama a la prop del padre: si la carga responde que
    // no, no hay aterrizaje y el error se enseña donde hoy
    // se enseña, en el loadError de la vista.
    if (
      r.ok &&
      !r.paused &&
      !hadLlm &&
      !hadResident &&
      bootRef.current.conversations.length === 0 &&
      (r.models ?? []).some((m) => m.id === id && m.installed)
    ) {
      const loadReply = await window.nido.modelLoad(id);
      if (loadReply.ok) {
        setLoadError(null);
        applyModels(loadReply, ++applySeq.current);
        void refresh();
        onFirstModelReady();
      } else {
        setLoadError({ id, note: loadErrorText(loadReply.reason, loadReply.errorKind), message: loadReply.error ?? "" });
      }
    }
  };
  const discard = async (id: string) => {
    setBusy(id);
    const seq = ++applySeq.current;
    let r: Awaited<ReturnType<typeof window.nido.modelDiscard>>;
    try {
      r = await window.nido.modelDiscard(id);
    } catch {
      setBusy(null);
      void pull(true);
      return;
    }
    setBusy(null);
    applyModels(r, seq);
  };
  // UI-4: el estado del armado del borrado y su nota de
  // rechazo, propios de la pestaña (la forma de
  // confirmación en línea de la casa: la de borrar
  // conversaciones y la de las filas de Memoria).
  const [confirmDeleteModel, setConfirmDeleteModel] = useState<string | null>(null);
  const [deleteNote, setDeleteNote] = useState<{ id: string; note: string } | null>(null);
  const deleteInstalled = async (id: string) => {
    setBusy(id);
    const seq = ++applySeq.current;
    let r: Awaited<ReturnType<typeof window.nido.modelDelete>>;
    try {
      r = await window.nido.modelDelete(id);
    } catch {
      setBusy(null);
      setConfirmDeleteModel(null);
      void pull(true);
      return;
    }
    setBusy(null);
    setConfirmDeleteModel(null);
    if (r.ok) {
      setDeleteNote(null);
      applyModels(r, seq);
      // El pie de la barra cobra el disco recuperado en
      // el bootstrap: el mismo refresco que la carga.
      void refresh();
    } else {
      // Las causas llegan clasificadas del canal; la
      // única alcanzable desde el gesto es la
      // transferencia en vuelo, y su letra la nombra
      // sin crudos.
      setDeleteNote({ id, note: P("deleteDiskFailed") });
    }
  };
  // UI-4: los tres estados con fichero completo en
  // disco. partial/paused conservan su descarte de hoy
  // y downloading su pausa: el borrado no se ofrece
  // sobre una transferencia a medias.
  const hasFileOnDisk = (m: ModelInfo) =>
    m.state === "on-disk" || m.state === "active" || m.state === "mismatch";
  // UI-1: la línea de la tasa bajo cada barra, desde un
  // solo ayudante para las dos. Sin tasa calculable, la
  // línea no existe: ni hueco ni cero inventado.
  const rateLine = (m: ModelInfo): string | null => {
    if (m.state !== "downloading" || !m.transfer) return null;
    const r = rateFromSamples(
      rateSamples.current.get(m.id) ?? [],
      m.transfer.totalBytes,
      Date.now(),
    );
    if (!r) return null;
    const base = fill(P("downloadRate"), { rate: formatRate(r.bytesPerSec) });
    if (r.etaSeconds == null) return base;
    return `${base} · ${
      r.etaSeconds >= 60
        ? fill(P("downloadEta"), { min: Math.ceil(r.etaSeconds / 60) })
        : P("downloadEtaShort")
    }`;
  };
  // El bloque del borrado, uno solo para las dos
  // superficies que lo ofrecen (la ficha y la fila del
  // modelo de búsqueda): sin armar, el botón; armado en
  // su sitio, la explicación con el GB exacto, la línea
  // del residente si lo es, y la confirmación.
  const deleteBlock = (m: ModelInfo) => (
    <>
      {confirmDeleteModel === m.id ? (
        <>
          <p>
            {fill(P("deleteDiskWarn"), { gb: gb(m.sizeBytes) })}
            {m.resident && <> {P("deleteDiskFreesResident")}</>}
          </p>
          <div className="confirm-actions">
            <Button label={P("deleteDiskConfirm")} icon="delete" variant="danger" disabled={busy === m.id} onClick={() => void deleteInstalled(m.id)} />
          </div>
        </>
      ) : (
        <Button label={P("actionDeleteDisk")} icon="delete" variant="tertiary" className="danger-text-btn" disabled={busy === m.id} onClick={() => setConfirmDeleteModel(m.id)} />
      )}
      {deleteNote?.id === m.id && <p className="model-row-error">{deleteNote.note}</p>}
    </>
  );
  const load = async (id: string, retryLess: boolean) => {
    setBusy(id);
    setLoadingId(id);
    const seq = ++applySeq.current;
    let r: Awaited<ReturnType<typeof window.nido.modelLoad>>;
    try {
      r = retryLess ? await window.nido.modelLoadRetryLess(id) : await window.nido.modelLoad(id);
    } catch {
      setBusy(null);
      setLoadingId(null);
      void pull(true);
      return;
    }
    setBusy(null);
    setLoadingId(null);
    if (r.ok) {
      setLoadError(null);
      applyModels(r, seq);
      void refresh();
    } else setLoadError({ id, note: loadErrorText(r.reason, r.errorKind), message: r.error ?? "" });
  };

  const roleText = (role?: string): string => {
    switch (role) {
      case "light":
        return P("roleLight");
      case "balanced":
        return P("roleBalanced");
      case "strong":
        return P("roleStrong");
      case "fast-moe":
        return P("roleFastMoe");
      case "alternative":
        return P("roleAlternative");
      case "search":
        return P("roleSearch");
      case "vision":
        return P("roleVision");
      default:
        return "";
    }
  };
  const stateText = (m: ModelInfo): string => {
    // E-EST-9: durante la carga, la fila lo dice; la foto
    // anterior («en disco») era de antes de pulsar y mentía
    // durante toda la espera.
    if (loadingId === m.id) return P("modelLoading");
    switch (m.state) {
      case "active":
        return P("stateActive");
      case "downloading":
        return P("stateDownloading");
      case "paused":
        return P("statePaused");
      case "partial":
        return P("statePartial");
      case "checking":
        return P("stateChecking");
      case "on-disk":
        return P("stateOnDisk");
      case "mismatch":
        return P("stateMismatch");
      case "not-downloaded":
        return P("modelNotInstalled");
      default:
        return m.resident ? P("modelReady") : m.installed ? fitText(m.fit, m.redSource, P) : P("modelNotInstalled");
    }
  };
  // H-1: el mapa de la carga fallida, junto a errorText y
  // en su forma: las razones del manejador a su letra, y
  // load-failed a la clase que el gestor ya clasificó (el
  // errorKind que viaja en la respuesta, la misma que el
  // DTO de filas sirve) por las seis claves de errorText.
  // Lo desconocido cae en la genérica: el código desnudo
  // y la excepción cruda no se pintan en la cara — la
  // cara nombra por este mapa, y el crudo vive solo tras
  // el gesto de detalle de la tarjeta (UI-15), como
  // registro para soporte.
  const LOAD_ERROR_KINDS = ["network", "integrity", "footprint", "engine", "disk", "not-downloaded"];
  const loadErrorText = (reason?: string, errorKind?: string | null): string => {
    switch (reason) {
      case "locked":
        return P("loadErrorLocked");
      case "unknown-model":
        return P("loadErrorUnknown");
      case "load-in-flight":
      case "turn-in-flight":
      case "bench-in-flight":
        return P("loadErrorBusy");
      case "locked-during-load":
        return P("loadErrorLockedDuring");
      case "load-failed":
        return errorKind && LOAD_ERROR_KINDS.includes(errorKind)
          ? errorText(errorKind)
          : P("loadErrorGeneric");
      default:
        return P("loadErrorGeneric");
    }
  };
  const errorText = (kind: string): string => {
    switch (kind) {
      case "network":
        return P("errorNetwork");
      case "integrity":
        return P("errorIntegrity");
      case "footprint":
        return P("errorFootprint");
      case "engine":
        return P("errorEngine");
      case "disk":
        return P("errorDisk");
      case "not-downloaded":
        return P("errorNotDownloaded");
      default:
        return kind;
    }
  };

  const llms = models.filter((m) => m.kind === "llm");
  const search = models.filter((m) => m.kind === "embedding");
  // Los modelos de foto (el de visión y los proyectores): su
  // propia sección, con el juego de transferencia de la fila
  // de búsqueda y sin gesto de «usar», porque el modelo de
  // visión se carga solo el tiempo de una pregunta.
  const photo = models.filter((m) => m.kind === "vision" || m.kind === "projector");
  const labelOf = (id: string): string => models.find((x) => x.id === id)?.plainLabel ?? id;
  const resident = models.find((m) => m.resident);
  const detail = models.find((m) => m.id === selected) ?? null;
  // Con los datos del gestor en la mano, el recomendado de la
  // cabecera es el suyo (el de la clase de la máquina, el mismo
  // que lleva la insignia en la lista): una sola noción en la
  // superficie. El bootstrap solo cubre el primer instante.
  const recCard = data?.models.find((m) => m.recommended);
  const recLabel = recCard?.plainLabel ?? recommendation.plainLabel;
  const recFit = recCard?.fit ?? recommendation.fit;

  // A-U4 (piezas 4 y M-1): la fila del modelo de búsqueda
  // trae su propio juego de gestos, reducido al de
  // transferencia (descargar, reintentar, volver a
  // descargar, continuar, descartar, pausar) con los
  // manejadores del gestor. Sin gesto de residencia: la
  // del motor de búsqueda la gobierna el proveedor
  // registrado, no esta fila; y sin elección de modelo de
  // búsqueda: el conmutador sigue dormido en su módulo,
  // sin llamador nuevo. El freno de M-1, con la fuente
  // de la 0.1.116: solo el rojo de aparato frena los
  // gestos que inician transferencia, que nacen
  // desactivados con el aviso en la propia letra del
  // veredicto en la insignia de la fila; en rojo de
  // momento el botón vive, porque reanudar es el
  // remedio. Descartar y pausar no se frenan (uno
  // libera espacio y el otro detiene una
  // transferencia ya en curso).
  const searchActionButton = (m: ModelInfo) => {
    if (m.kind !== "embedding" && m.kind !== "vision" && m.kind !== "projector") return null;
    const disabled = busy === m.id;
    // El freno (M-1, con la fuente de la 0.1.116):
    // solo el rojo de aparato frena el gesto que
    // inicia transferencia; en rojo de momento el
    // botón vive, porque reanudar es el remedio.
    const brake = disabled || (m.fit === "red" && m.redSource !== "moment");
    switch (m.state) {
      case "downloading":
        return (
          <Button label={P("actionPause")} icon="pause" variant="secondary" onClick={() => void window.nido.modelDownloadPause(m.id).then(() => pull(true))} />
        );
      case "paused":
      case "partial":
        return (
          <>
            <Button label={P("actionContinue")} icon="play" disabled={brake} onClick={() => void download(m.id)} />
            <Button label={P("actionDiscard")} icon="close" variant="tertiary" disabled={disabled} onClick={() => void discard(m.id)} />
          </>
        );
      case "checking":
        return null;
      case "mismatch":
        return (
          <>
            <Button label={P("actionRedownload")} icon="refresh" variant="secondary" disabled={brake} onClick={() => void download(m.id)} />
            {deleteBlock(m)}
          </>
        );
      case "on-disk":
      case "active":
        // UI-4: la fila gana el borrado del disco, el
        // mismo bloque armado de la ficha y por el mismo
        // manejador: sin él, el segundo modelo instalado
        // de la app no podría salir nunca por la app.
        return deleteBlock(m);
      case "not-downloaded":
        return m.error ? (
          <Button label={P("actionRetry")} icon="refresh" variant="secondary" disabled={brake} onClick={() => void download(m.id)} />
        ) : (
          <Button label={P("actionDownload")} icon="download" disabled={brake} onClick={() => void download(m.id)} />
        );
      default:
        return null;
    }
  };

  const actionButton = (m: ModelInfo) => {
    if (m.kind !== "llm") return null;
    // E-1 (curas #118-B): con el banco en curso, la fila no
    // ofrece cargar ni descartar: el banco mide el
    // residente y el gestor no lo mueve bajo la corrida.
    const disabled = busy === m.id || benchRunning;
    // El freno, el mismo de la fila de búsqueda: solo
    // el rojo de aparato frena el gesto que inicia
    // transferencia (Descargar, Continuar, Volver a
    // descargar, Reintentar). Pausar, Descartar y Usar
    // no se frenan: la activación ya rechaza el rojo
    // con su error de huella.
    const brake = disabled || (m.fit === "red" && m.redSource !== "moment");
    switch (m.state) {
      case "active":
        return <span className="source-chip">{P("stateActive")}</span>;
      case "downloading":
        return (
          <Button label={P("actionPause")} icon="pause" variant="secondary" onClick={() => void window.nido.modelDownloadPause(m.id).then(() => pull(true))} />
        );
      case "paused":
      case "partial":
        return (
          <>
            <Button label={P("actionContinue")} icon="play" disabled={brake} onClick={() => void download(m.id)} />
            <Button label={P("actionDiscard")} icon="close" variant="tertiary" disabled={disabled} onClick={() => void discard(m.id)} />
          </>
        );
      case "checking":
        return null;
      case "on-disk":
        return (
          <Button label={P("actionUse")} icon="check" disabled={disabled} onClick={() => void load(m.id, false)} />
        );
      case "mismatch":
        return (
          <Button label={P("actionRedownload")} icon="refresh" variant="secondary" disabled={brake} onClick={() => void download(m.id)} />
        );
      case "not-downloaded":
        return m.error ? (
          <Button label={P("actionRetry")} icon="refresh" variant="secondary" disabled={brake} onClick={() => void download(m.id)} />
        ) : (
          <Button label={P("actionDownload")} icon="download" disabled={brake} onClick={() => void download(m.id)} />
        );
      default:
        return m.installed && !m.resident ? (
          <Button label={P("actionUse")} icon="check" disabled={disabled} onClick={() => void load(m.id, false)} />
        ) : null;
    }
  };

  if (modelsSubView === "evaluation") {
    return (
      <EvaluationView
        boot={boot}
        refresh={refresh}
        sending={sending}
        residentModel={models.find((m) => m.resident) ?? null}
        installedModels={llms.filter((m) => m.installed)}
        onBack={() => setModelsSubView("manager")}
        openSettings={openSettings}
        setSection={setSection}
        onBenchRunningChange={onBenchRunningChange}
      />
    );
  }

  return (
    <>
      <div className="card">
        <h3>{P("machineTitle")}</h3>
        <div className="row-line">
          <span>{P("machineTotal")}</span>
          <span>{gb(recommendation.totalRamBytes)} GiB</span>
        </div>
        <div className="row-line">
          <span>{P("machineUsable")}</span>
          <span>{gb(recommendation.budgetBytes)} GiB</span>
        </div>
        <div className="row-line">
          <span>{P("recommendationTitle")}</span>
          <span>
            {recLabel} · {fitText(recFit, recCard?.redSource ?? null, P)}
          </span>
        </div>
      </div>

      {/* #118-B: la tarjeta de entrada a la casa Evaluation,
          en el gestor, como manda su prep: toda oferta con
          su panel alcanzable. */}
      <div className="card">
        <h3>{P("evalEntryTitle")}</h3>
        <p>{P("evalEntryBody")}</p>
        <Button label={P("evalEntryOpen")} icon="flask" disabled={benchRunning} onClick={() => setModelsSubView("evaluation")} />
      </div>

      <div className="models-grid">
        <div className="card">
          <h3>{P("models")}</h3>
          {llms.map((m) => (
            <div key={m.id} className="model-row">
              <button className="model-row-main" onClick={() => setSelected(m.id === selected ? null : m.id)}>
                <span className="model-row-title">
                  {m.label}
                  {(m.recommended ?? m.id === recommendation.modelId) && (
                    <span className="source-chip">{P("recommendationTitle")}</span>
                  )}
                </span>
                <span className="model-row-meta">
                  {gb(m.sizeBytes)} GiB · {roleText(m.role)} · {m.license} · {stateText(m)}
                  {m.measured?.speedTokPerSec != null &&
                    ` · ${fill(P("measuredRowSpeed"), { rate: rate(m.measured.speedTokPerSec) })}`}
                </span>
                <span className={`fit-badge fit-${m.fit}`}>{fitText(m.fit, m.redSource, P)}</span>
                {m.state === "on-disk" && resident && !m.resident && (
                  <span className="model-row-note">{P("freesCurrent")}</span>
                )}
                {m.error && <span className="model-row-error">{errorText(m.error)}</span>}
              </button>
              {m.state === "downloading" && m.transfer && (
                <>
                  <div
                    className="progress-track"
                    role="progressbar"
                    aria-label={m.label}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(Math.min(100, (m.transfer.downloadedBytes / m.transfer.totalBytes) * 100))}
                  >
                    <div
                      className="progress-fill"
                      style={{
                        width: `${Math.min(100, (m.transfer.downloadedBytes / m.transfer.totalBytes) * 100)}%`,
                      }}
                    />
                    <span className="progress-text">
                      {gb(m.transfer.downloadedBytes)} / {gb(m.transfer.totalBytes)} GiB
                    </span>
                  </div>
                  {rateLine(m) && <span className="progress-rate">{rateLine(m)}</span>}
                </>
              )}
              <div className="confirm-actions">{actionButton(m)}</div>
            </div>
          ))}
          {search.length > 0 && (
            <>
              <p className="model-row-note">{P("searchNote")}</p>
              {search.map((m) => (
                <div key={m.id} className="row-line">
                  <span>
                    {m.label} · {gb(m.sizeBytes)} GiB · {roleText(m.role)}
                  </span>
                  <span className={`fit-badge fit-${m.fit}`}>{fitText(m.fit, m.redSource, P)}</span>
                  <span>{stateText(m)}</span>
                  {m.error && <span className="model-row-error">{errorText(m.error)}</span>}
                  {m.state === "downloading" && m.transfer && (
                    <>
                      <div
                        className="progress-track"
                        role="progressbar"
                        aria-label={m.label}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(Math.min(100, (m.transfer.downloadedBytes / m.transfer.totalBytes) * 100))}
                      >
                        <div
                          className="progress-fill"
                          style={{
                            width: `${Math.min(100, (m.transfer.downloadedBytes / m.transfer.totalBytes) * 100)}%`,
                          }}
                        />
                        <span className="progress-text">
                          {gb(m.transfer.downloadedBytes)} / {gb(m.transfer.totalBytes)} GiB
                        </span>
                      </div>
                      {rateLine(m) && <span className="progress-rate">{rateLine(m)}</span>}
                    </>
                  )}
                  <span className="row-actions">{searchActionButton(m)}</span>
                </div>
              ))}
            </>
          )}
          {photo.length > 0 && (
            <>
              <h3>{P("photoTitle")}</h3>
              <p className="model-row-note">{P("photoNote")}</p>
              <p className="model-row-note">{P("photoLanguages")}</p>
              {photo.map((m) => (
                <div key={m.id} className="row-line">
                  <span>
                    {m.label} · {gb(m.sizeBytes)} GiB · {roleText(m.role)} · {m.license}
                    {m.projectorFor ? ` · ${fill(P("photoProjectorFor"), { model: labelOf(m.projectorFor) })}` : ""}
                  </span>
                  {m.kind === "vision" && (
                    <span className={`fit-badge fit-${m.fit}`}>{fitText(m.fit, m.redSource, P)}</span>
                  )}
                  <span>{stateText(m)}</span>
                  {m.error && <span className="model-row-error">{errorText(m.error)}</span>}
                  {m.state === "downloading" && m.transfer && (
                    <>
                      <div
                        className="progress-track"
                        role="progressbar"
                        aria-label={m.label}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(Math.min(100, (m.transfer.downloadedBytes / m.transfer.totalBytes) * 100))}
                      >
                        <div
                          className="progress-fill"
                          style={{
                            width: `${Math.min(100, (m.transfer.downloadedBytes / m.transfer.totalBytes) * 100)}%`,
                          }}
                        />
                        <span className="progress-text">
                          {gb(m.transfer.downloadedBytes)} / {gb(m.transfer.totalBytes)} GiB
                        </span>
                      </div>
                      {rateLine(m) && <span className="progress-rate">{rateLine(m)}</span>}
                    </>
                  )}
                  <span className="row-actions">{searchActionButton(m)}</span>
                </div>
              ))}
            </>
          )}
        </div>

        {detail && (
          <div className="card model-detail">
            <h3>
              {P("detailTitle")} · {detail.label}
            </h3>
            {detail.description && <p>{detail.description}</p>}
            <div className="row-line">
              <span>{P("detailLicense")}</span>
              <span>{detail.license}</span>
            </div>
            {/* F-26: bajo la fila de la licencia, la nota de
                condiciones localizada y el texto oficial como
                texto para copiar (ningún enlace se abre desde
                la ficha), solo en las tarjetas con carga; y la
                atribución, solo desde el dato de la tarjeta. */}
            {detail.licenseNoteKey && (
              <>
                <p>{lookupPath(s, detail.licenseNoteKey)}</p>
                <p className="muted">
                  {lookup(s, "licenses", "licenseLink")}: {detail.licenseUrl}
                </p>
              </>
            )}
            {detail.licenseAttribution && <p>{detail.licenseAttribution}</p>}
            {detail.breakdown && (
              <>
                <p>
                  <strong>{P("detailMemory")}</strong>
                </p>
                <p className="muted">{P("detailEstimateNote")}</p>
                <div className="row-line">
                  <span>{P("detailWeights")}</span>
                  <span>{gb(detail.breakdown.weights)} GiB</span>
                </div>
                <div className="row-line">
                  <span>
                    {P("detailKv")} · {detail.contextSize}
                  </span>
                  <span>{gb(detail.breakdown.kv)} GiB</span>
                </div>
                {detail.kvCacheType != null && (
                  <div className="row-line">
                    <span>{P("detailKvCache")}</span>
                    <span>{detail.kvCacheType}</span>
                  </div>
                )}
                <div className="row-line">
                  <span>{P("detailCompute")}</span>
                  <span>{gb(detail.breakdown.compute)} GiB</span>
                </div>
                <div className="row-line">
                  <span>{P("detailLogits")}</span>
                  <span>{gb(detail.breakdown.logits)} GiB</span>
                </div>
                <div className="row-line">
                  <span>{P("detailTotal")}</span>
                  <span>{gb(detail.breakdown.total)} GiB</span>
                </div>
                {detail.budgetBytes != null && (
                  <div className="row-line">
                    <span>{P("detailBudget")}</span>
                    <span>{gb(detail.budgetBytes)} GiB</span>
                  </div>
                )}
              </>
            )}
            {detail.degradation === "step-down" && (
              <p>{fill(P("degradeStep"), { context: detail.contextSize ?? 0 })}</p>
            )}
            {detail.degradation === "floor-q8" && <p>{P("degradeFloor")}</p>}
            {detail.fit === "yellow" && detail.contextSize != null && (
              <p className="muted">
                {fill(P("fitYellowDetail"), { ctx: detail.contextSize })}
              </p>
            )}
            {detail.installed && (
              <>
                <p>
                  <strong>{P("measuredTitle")}</strong>
                </p>
                {!detail.measured ? (
                  <p>{P("measuredNone")}</p>
                ) : (
                  <>
                    {detail.measured.memoryBytes != null && (
                      <div className="row-line">
                        <span>
                          {fill(P("measuredMemory"), { gb: gb(detail.measured.memoryBytes) })}
                          {detail.measured.contextSize != null &&
                            ` · ${detail.measured.contextSize}`}
                        </span>
                      </div>
                    )}
                    {detail.measured.speedTokPerSec != null && (
                      <>
                        <p>
                          {fill(P("measuredSpeed"), {
                            rate: rate(detail.measured.speedTokPerSec),
                          })}
                        </p>
                        <p className="muted">
                          {fill(P("measuredBasis"), { count: detail.measured.generations })}
                        </p>
                      </>
                    )}
                    {detail.measured.gpuLayers != null &&
                      (detail.measured.gpuLayers === 0 ? (
                        <p>{P("measuredAccelCpu")}</p>
                      ) : (
                        <p>
                          {fill(P("measuredAccelGpu"), { layers: detail.measured.gpuLayers })}
                        </p>
                      ))}
                    {detail.provenContextSize != null &&
                      detail.provenContextSize !== detail.measured.contextSize && (
                        <p>
                          {fill(P("measuredProvenContext"), { ctx: detail.provenContextSize })}
                        </p>
                      )}
                  </>
                )}
              </>
            )}
            {hasFileOnDisk(detail) && deleteBlock(detail)}
          </div>
        )}
      </div>

      {loadError && (
        <div className="card">
          <p>
            <strong>{P("loadErrorTitle")}</strong>
          </p>
          <p>{P("loadErrorBody")}</p>
          <p>{loadError.note}</p>
          {loadError.message && (
            <details>
              <summary>{P("detailTitle")}</summary>
              <p className="mono-box">{loadError.message}</p>
            </details>
          )}
          <div className="confirm-actions">
            <Button label={P("loadErrorRetry")} icon="refresh" onClick={() => void load(loadError.id, false)} />
            <Button label={P("loadErrorRetryLess")} icon="refresh" variant="secondary" onClick={() => void load(loadError.id, true)} />
          </div>
        </div>
      )}
    </>
  );
}
