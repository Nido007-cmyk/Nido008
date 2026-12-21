/**
 * La biblioteca: guía, documentos y lecciones. Salió de App.tsx sin cambios.
 */
import { useContext, useEffect, useState } from "react";
import { Icon } from "../icons.tsx";
import { Button } from "../kit/index.ts";
import { lessons as GUIDE_LESSONS } from "../../../src/guide/catalog.js";
import { rankLessons } from "../../../src/guide/guideHelp.js";
import { lessonTexts, nextLesson, topicsOfLesson } from "../../../src/guide/guideLessons.js";
import { type Boot, type LibraryDocRow, type PackGuideRow } from "./appTypes.ts";
import { type Strings, ToastContext, fill, lookup, warningLine } from "./appShared.tsx";
import { useReading, useSpeechAvailable } from "./ChatTurn.tsx";
import { fixedDecimal } from "../../../src/i18n/numberFormat.js";

// ---------------------------------------------------------------------
// S-10 · Biblioteca y el gancho de la guía
// ---------------------------------------------------------------------

export function LibraryView({
  boot,
  onGuideExample,
  learnSignal,
  guideLink,
}: {
  boot: Boot;
  onGuideExample: (text: string) => void;
  learnSignal: number;
  guideLink?: { id: string; seq: number } | null;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const L = (k: string) => lookup(s, "library", k);
  const G = (k: string) => lookup(s, "guideLibrary", k);
  // B-4 (bloque de cableado, rama β): la foto de la tarjeta
  // nace del bootstrap y se deriva al entrar por su canal,
  // la misma regla de frescura que la sección de documentos:
  // instalar o quitar un paquete en Ajustes se cobra al
  // volver a entrar, sin gestos nuevos en la pestaña de
  // paquetes.
  const [lib, setLib] = useState(
    (
      boot as Boot & {
        library?: {
          packs: { id: string; name: string; outdated: boolean }[];
          factCount: number;
          places?: {
            id: string;
            name: string;
            dataDate: string;
            totalPlaces: number;
            counts: Record<string, number>;
          }[];
        };
      }
    ).library,
  );
  useEffect(() => {
    let live = true;
    void window.nido.libraryData().then((r) => {
      if (live && r.ok && r.packs && typeof r.factCount === "number") {
        setLib({ packs: r.packs, factCount: r.factCount, places: r.places });
      }
    });
    return () => {
      live = false;
    };
  }, []);
  const [readerOpen, setReaderOpen] = useState(false);

  if (readerOpen) {
    return <GuideReaderView boot={boot} onClose={() => setReaderOpen(false)} />;
  }
  return (
    <div className="view-scroll">
      <div className="view-column">
        <h2>{L("title")}</h2>
        <div className="card">
          <span className="section-label">{L("tabPacks")}</span>
          {lib && lib.packs.length > 0 ? (
            <>
              {lib.packs.map((pack) => (
                <div key={pack.id} className="row-line">
                  <span>{pack.name}</span>
                  {pack.outdated && <span className="source-chip">{P("packOutdated")}</span>}
                </div>
              ))}
              <p className="muted">
                {fill(P("libraryFacts"), { count: lib.factCount })}
              </p>
            </>
          ) : (
            <p>{P("libraryEmpty")}</p>
          )}
          <div className="row-line">
            <Button label={G("open")} icon="library" variant="secondary" onClick={() => setReaderOpen(true)} />
          </div>
        </div>
        {/* E14 (superficie E-1): el contenido de cada paquete de
            lugares instalado, por el mismo canal que ya sirve la
            Biblioteca (Δ 0 canales): su región, su fecha de datos
            y sus conteos por categoría, con asistencia e
            intemperie nombrados por separado y su atribución. */}
        {lib && lib.places && lib.places.length > 0 ? (
          <div className="card">
            <span className="section-label">{L("placesTitle")}</span>
            {lib.places.map((region) => (
              <div key={region.id}>
                <div className="row-line">
                  <span>{region.name}</span>
                  <span className="muted">
                    {fill(L("placesData"), { date: region.dataDate })} ·{" "}
                    {fill(L("placesTotal"), { count: region.totalPlaces })}
                  </span>
                </div>
                <p className="muted">
                  {(
                    [
                      ["water", "placesCatWater"],
                      ["hospital", "placesCatHospital"],
                      ["clinic", "placesCatClinic"],
                      ["pharmacy", "placesCatPharmacy"],
                      ["fire_station", "placesCatFireStation"],
                      ["police", "placesCatPolice"],
                      ["shelter_assistance", "placesCatShelterAssistance"],
                      ["shelter_weather", "placesCatShelterWeather"],
                    ] as const
                  )
                    .filter(([cat]) => (region.counts[cat] ?? 0) > 0)
                    .map(([cat, key]) => `${L(key)}: ${region.counts[cat]}`)
                    .join(" · ")}
                </p>
              </div>
            ))}
            <p className="muted">{L("placesAttribution")}</p>
          </div>
        ) : null}
        <LibraryDocsSection boot={boot} />
        <LearnSection
          boot={boot}
          onGuideExample={onGuideExample}
          learnSignal={learnSignal}
          guideLink={guideLink}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// B-1 · El lector de guías de la Biblioteca: las guías de los
// paquetes instalados, abiertas como documentos para leerlas
// de principio a fin, sin cargar el modelo. Espejo de la
// pantalla GuideLibraryScreen del móvil en la forma de PC:
// una sub-vista de la columna de la Biblioteca que deriva su
// índice por el canal al entrar, como la sección de
// documentos. Leer no carga ningún motor: los dos canales
// componen desde el núcleo de paquetes.
// ---------------------------------------------------------------------

/**
 * Tope de pintado del lector (espejo del móvil): montar un
 * texto gigante de una vez puede tumbar una máquina modesta,
 * así que el cuerpo se recorta en pantalla por encima de
 * este tamaño y se avisa con su cadena. La guía guardada no
 * se toca: el recorte es solo de pantalla.
 */
export const MAX_PAINTED_BODY_CHARS = 100_000;

export function GuideReaderView({ boot, onClose }: { boot: Boot; onClose: () => void }) {
  const s = boot.strings as Strings;
  const G = (k: string) => lookup(s, "guideLibrary", k);
  const [sections, setSections] = useState<
    { packId: string; name: string; guides: PackGuideRow[] }[] | null
  >(null);
  const [selection, setSelection] = useState<{ packId: string; guideId: number } | null>(null);
  const [doc, setDoc] = useState<{ title: string; source: string; body: string } | null>(null);
  const [docState, setDocState] = useState<"idle" | "loading" | "ready" | "missing">("idle");
  // E-EST-6 (adopción del móvil, que ya lo curó en su
  // 0.1.114): el fallo de la carga del índice tiene su
  // propio estado. Sin él, el fallo asentaba la lista
  // vacía y la vista pintaba «no hay guías» sobre un
  // error del canal, y un rechazo dejaba el índice en
  // «cargando» eterno: el error se disfrazaba de vacío
  // o de carga, nunca se nombraba.
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void window.nido.packGuides().then((r) => {
      if (!live) return;
      if (r.ok && r.sections) {
        setSections(r.sections);
        setLoadFailed(false);
      } else {
        setSections([]);
        setLoadFailed(true);
      }
    }).catch(() => {
      if (!live) return;
      setSections([]);
      setLoadFailed(true);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!selection) return;
    let live = true;
    setDocState("loading");
    setDoc(null);
    void window.nido.packGuideRead(selection.packId, selection.guideId).then((r) => {
      if (!live) return;
      setDoc(r.ok ? (r.doc ?? null) : null);
      setDocState(r.ok && r.doc ? "ready" : "missing");
    });
    return () => {
      live = false;
    };
  }, [selection]);

  if (selection) {
    return (
      <div className="view-scroll">
        <div className="view-column">
          <div className="row-line">
            <h2>{doc?.title ?? G("title")}</h2>
            <Button label={G("back")} icon="back" variant="tertiary" onClick={() => setSelection(null)} />
          </div>
          {docState === "loading" ? (
            <p>{G("loading")}</p>
          ) : docState === "missing" || !doc ? (
            <p>{G("readError")}</p>
          ) : (
            <div className="card">
              <div className="guide-body">
                {doc.body.length > MAX_PAINTED_BODY_CHARS
                  ? doc.body.slice(0, MAX_PAINTED_BODY_CHARS)
                  : doc.body}
              </div>
              {doc.body.length > MAX_PAINTED_BODY_CHARS && (
                <p className="muted">{G("truncated")}</p>
              )}
              {doc.source ? (
                <p className="muted">
                  {fill(lookup(s, "sourceReader", "source"), { source: doc.source })}
                </p>
              ) : null}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="view-scroll">
      <div className="view-column">
        <div className="row-line">
          <h2>{G("title")}</h2>
          <Button label={G("back")} icon="back" variant="tertiary" onClick={onClose} />
        </div>
        <p className="muted">{G("intro")}</p>
        {sections === null ? (
          <p>{G("loading")}</p>
        ) : loadFailed ? (
          <p>{G("loadFailed")}</p>
        ) : sections.length === 0 ? (
          <p>{G("noPacks")}</p>
        ) : (
          sections.map((section) => (
            <div key={section.packId} className="card">
              <span className="section-label">{section.name}</span>
              {section.guides.map((guide) => (
                <button
                  key={`${section.packId}:${guide.id}`}
                  type="button"
                  className="row-line"
                  onClick={() => setSelection({ packId: section.packId, guideId: guide.id })}
                >
                  <span>{guide.title}</span>
                  {guide.category ? (
                    <span className="muted">{guide.category}</span>
                  ) : null}
                </button>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// E6 (paso 8) · La Biblioteca de documentos personales: dos
// columnas bajo DISENO-PC. A la izquierda, las colecciones
// con su medida real (la que la base cobra, nunca una
// estimación); a la derecha, el detalle de la elegida: sus
// documentos desde el registro, sus páginas, sus fragmentos
// pendientes de reindexado y sus tres gestos (activar o
// desactivar, exportar, borrar con confirmación). Si el
// espacio se llena, la importación expulsa sola la colección
// menos reciente, nunca la que se acaba de añadir.
// ---------------------------------------------------------------------

export function fmtBytes(n: number): string {
  // Auditoría final (la clase de PC-A y de F-2): la cuenta
  // es binaria (1024), así que la etiqueta nombra la unidad
  // que se computa: KiB/MiB, no KB/MB.
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${fixedDecimal(n / 1024, 1)} KiB`;
  return `${fixedDecimal(n / (1024 * 1024), 1)} MiB`;
}

export function LibraryDocsSection({ boot }: { boot: Boot }) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  // UI B · UI-5: el hecho cumplido (el documento
  // exportado) avisa por el toast de la raíz; la nota
  // local queda para los fallos, junto a su control.
  const notify = useContext(ToastContext);
  const [rows, setRows] = useState<LibraryDocRow[] | null>(null);
  const [totalBytes, setTotalBytes] = useState(0);
  const [budgetBytes, setBudgetBytes] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // T-UI-C (UI-15): la nota recuerda si es de fallo,
  // para pintarla con su voz y no con la neutra.
  const [noteFailed, setNoteFailed] = useState(false);

  const adopt = (r: { rows?: LibraryDocRow[]; totalBytes?: number; budgetBytes?: number }) => {
    if (!r.rows) return;
    setRows(r.rows);
    setTotalBytes(r.totalBytes ?? 0);
    setBudgetBytes(r.budgetBytes ?? 0);
    setSelectedId((prev) => (prev && r.rows!.some((x) => x.id === prev) ? prev : (r.rows![0]?.id ?? null)));
  };

  // E-EST-7: la bandera de fallo de la lista. Sin ella,
  // un fallo dejaba rows en null para siempre y la vista
  // seguía diciendo «cargando» cuando ya no se cargaba
  // nada: el error se disfrazaba de carga eterna.
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void window.nido.documentsList().then((r) => {
      if (!live) return;
      if (r.ok) {
        adopt(r);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    }).catch(() => {
      if (live) setLoadFailed(true);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selected = rows?.find((r) => r.id === selectedId) ?? null;

  const toggleActive = async () => {
    if (!selected) return;
    // B-7: el gesto no falla en silencio; en el rechazo y en
    // el { ok: false } la nota nombra el fallo.
    try {
      const r = await window.nido.documentsSetActive(selected.id, !selected.active);
      if (r.ok) {
        setNoteFailed(false);
        adopt(r);
      } else {
        setNoteFailed(true);
        setNote(P("libDocsActivateFailed"));
      }
    } catch {
      setNoteFailed(true);
      setNote(P("libDocsActivateFailed"));
    }
  };
  const doExport = async () => {
    if (!selected) return;
    // B-7: la misma regla que activar; el éxito avisa
    // por el toast con el destino nombrado (UI-5) y el
    // fallo conserva su nota local.
    try {
      const r = await window.nido.documentsExport(selected.id);
      if (r.ok) {
        setNoteFailed(false);
        setNote(null);
        if (r.delivered) notify(fill(P("libDocsExported"), { name: r.delivered }));
      } else {
        setNoteFailed(true);
        setNote(P("libDocsExportFailed"));
      }
    } catch {
      setNoteFailed(true);
      setNote(P("libDocsExportFailed"));
    }
  };
  const doDelete = async () => {
    if (!selected) return;
    // §10.5: la forma de sus hermanas de la tarjeta: el
    // fallo y la caída pintan su clave.
    try {
      const r = await window.nido.documentsDelete(selected.id);
      if (r.ok) {
        setConfirming(false);
        setNoteFailed(false);
        setNote(null);
        adopt(r);
      } else {
        setNoteFailed(true);
        setNote(P("libDocsDeleteFailed"));
      }
    } catch {
      setNoteFailed(true);
      setNote(P("libDocsDeleteFailed"));
    }
  };

  return (
    <div className="card">
      <span className="section-label">{P("docsTitle")}</span>
      {rows === null ? (
        <p>{loadFailed ? P("libDocsLoadFailed") : P("libDocsLoading")}</p>
      ) : rows.length === 0 ? (
        <p>{P("libDocsEmpty")}</p>
      ) : (
        <>
          <p className="muted">
            {fill(P("libDocsUsage"), { used: fmtBytes(totalBytes), budget: fmtBytes(budgetBytes) })}
          </p>
          <div className="lib-docs">
            <div className="lib-docs-list">
              {rows.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`lib-docs-item${r.id === selectedId ? " selected" : ""}`}
                  onClick={() => {
                    setSelectedId(r.id);
                    setConfirming(false);
                    setNoteFailed(false);
                    setNote(null);
                  }}
                >
                  <span className="lib-docs-name">{r.name}</span>
                  <span className="lib-docs-meta">
                    {fmtBytes(r.sizeBytes)} · {r.active ? P("libDocsOn") : P("libDocsOff")}
                  </span>
                </button>
              ))}
            </div>
            {selected && (
              <div className="lib-docs-detail">
                <h3>{selected.name}</h3>
                <p className="muted">
                  {fill(P("libDocsDocs"), { count: selected.docCount })}
                  {selected.pageCount != null && <> · {fill(P("libDocsPages"), { count: selected.pageCount })}</>}
                  {" · "}
                  {fmtBytes(selected.sizeBytes)}
                </p>
                {selected.pendingVectors > 0 && (
                  <p className="muted">{fill(P("libDocsPending"), { count: selected.pendingVectors })}</p>
                )}
                {selected.skippedVectors > 0 && (
                  <p className="muted">{fill(P("libDocsSkipped"), { count: selected.skippedVectors })}</p>
                )}
                <ul className="lib-docs-files">
                  {selected.docs.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
                {selected.warnings.length > 0 && (
                  <>
                    <p className="muted">{P("libDocsWarnings")}</p>
                    <ul className="lib-docs-files">
                      {selected.warnings.map((w, i) => (
                        <li key={`${i}-${w.name}`}>{warningLine(P, w)}</li>
                      ))}
                    </ul>
                  </>
                )}
                {confirming ? (
                  <>
                    <p>{fill(P("libDocsDeleteAsk"), { name: selected.name })}</p>
                    <div className="row-line">
                      <Button label={P("libDocsDelete")} icon="delete" variant="danger" onClick={doDelete} />
                      <Button label={P("libDocsCancel")} variant="secondary" onClick={() => setConfirming(false)} />
                    </div>
                  </>
                ) : (
                  <div className="row-line">
                    <Button
                      label={selected.active ? P("libDocsDeactivate") : P("libDocsActivate")}
                      icon={selected.active ? "eye-off" : "eye"}
                      variant="secondary"
                      onClick={toggleActive}
                    />
                    <Button label={P("libDocsExport")} icon="download" variant="secondary" onClick={doExport} />
                    <Button label={P("libDocsDelete")} icon="delete" variant="tertiary" onClick={() => setConfirming(true)} />
                  </div>
                )}
                {note && <p className={noteFailed ? "lib-note-failed" : "muted"}>{note}</p>}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------
// S-6 · Aprende: la guía integrada de PC. Compone catálogo y
// locales por índice y sirve sin red, sin cuentas, sin modelo
// cargado y sin paquetes: abre aunque nada más esté listo. Las
// marcas de visto viven en los ajustes cifrados (canal
// nido:guide-mark) y son cosméticas si se pierden.
// ---------------------------------------------------------------------

export interface GuideLessonNode {
  id: string;
  title: string;
  what: string;
  steps: string[];
  examples: string[];
  tip: string;
}
export interface GuideModuleNode {
  id: string;
  title: string;
  lessons: GuideLessonNode[];
}
export interface GuideTree {
  title: string;
  subtitle: string;
  try: string;
  steps: string;
  tip: string;
  progress: string;
  toolOff: string;
  back: string;
  seen: string;
  searchLabel: string;
  searchHint: string;
  searchEmpty: string;
  results: string;
  nextTitle: string;
  allDone: string;
  source: string;
  modules: GuideModuleNode[];
}

export function LearnSection({
  boot,
  onGuideExample,
  learnSignal,
  guideLink,
}: {
  boot: Boot;
  onGuideExample: (text: string) => void;
  learnSignal: number;
  guideLink?: { id: string; seq: number } | null;
}) {
  const s = boot.strings as Strings;
  const L = (k: string) => lookup(s, "library", k);
  const P = (k: string) => lookup(s, "pcSurface", k);
  const guide = (s as Record<string, unknown>).guide as GuideTree | undefined;
  const [openId, setOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [visited, setVisited] = useState<string[]>(() => boot.guideVisited ?? []);
  // A-U3: la siembra pinta la foto del arranque al instante,
  // pero la foto envejece dentro de la sesión (las marcas
  // hechas tras el arranque no están en ella y al remontar
  // se perdían de la vista). Al montar se lee la verdad por
  // el canal y se adopta por unión: la lectura es asíncrona
  // y puede volver con una foto tomada antes de que una
  // marca muy temprana se persistiera, y como las marcas
  // solo nacen y nunca mueren, unir nunca borra nada.
  useEffect(() => {
    let alive = true;
    void window.nido.guideVisited().then((r) => {
      const fresh = r.guideVisited;
      if (alive && r.ok && fresh) {
        setVisited((v) => Array.from(new Set([...v, ...fresh])));
      }
    }).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    setOpenId(null);
  }, [learnSignal]);
  // E11 (paso 7): el aterrizaje de un enlace nido://guia/:
  // la lección nombrada se abre en su sitio, como si la
  // persona la hubiera tocado en el índice.
  useEffect(() => {
    if (!guideLink || !guide) return;
    for (const m of guide.modules) {
      if (m.lessons.some((lesson) => lesson.id === guideLink.id)) {
        setOpenId(guideLink.id);
        const key = `${m.id}.${guideLink.id}`;
        setVisited((v) => (v.includes(key) ? v : [...v, key]));
        void window.nido.guideMark(key).then((r) => {
          const fresh = r.guideVisited;
          if (r.ok && fresh) {
            setVisited((v) => Array.from(new Set([...v, ...fresh])));
          }
        }).catch(() => undefined);
        break;
      }
    }
  }, [guideLink, guide]);
  // La lectura de la lección entera (paso 2 de E9).
  const speechAvailable = useSpeechAvailable(boot);
  const { readingId, toggleRead } = useReading(boot.prefs.lang);
  // E-EST-16: sin árbol de guía la sección no desaparece
  // en silencio (devolvía null y la persona encontraba un
  // hueco sin nombre): pinta su frase de ausencia.
  if (!guide) {
    return (
      <div className="card">
        <p>{P("guideUnavailable")}</p>
      </div>
    );
  }
  const flat = guide.modules.flatMap((m) => m.lessons.map((lesson) => ({ module: m, lesson })));
  const total = flat.length;
  const done = flat.filter(({ module, lesson }) => visited.includes(`${module.id}.${lesson.id}`)).length;
  const open = flat.find(({ lesson }) => lesson.id === openId) ?? null;
  const openLesson = (moduleId: string, lessonId: string) => {
    setOpenId(lessonId);
    const key = `${moduleId}.${lessonId}`;
    setVisited((v) => (v.includes(key) ? v : [...v, key]));
    void window.nido.guideMark(key).then((r) => {
      const fresh = r.guideVisited;
      if (r.ok && fresh) {
        setVisited((v) => Array.from(new Set([...v, ...fresh])));
      }
    }).catch(() => undefined);
  };
  const decl = open ? GUIDE_LESSONS.find((l) => l.id === open.lesson.id) : undefined;
  const toolOff = decl?.tools?.some((t) => (boot.disabledTools ?? []).includes(t)) ?? false;
  const searching = search.trim().length > 1;
  const found = searching
    ? rankLessons(search, lessonTexts(guide), topicsOfLesson).flatMap((id) => flat.filter(({ lesson }) => lesson.id === id))
    : [];
  const pending = nextLesson(visited);
  const upNext = pending ? flat.find(({ lesson }) => lesson.id === pending.lessonId) : undefined;
  const row = (moduleId: string, lesson: { id: string; title: string }) => (
    <button key={lesson.id} className="row-line" onClick={() => openLesson(moduleId, lesson.id)}>
      <span>{lesson.title}</span>
      {visited.includes(`${moduleId}.${lesson.id}`) && (
        <span className="lesson-seen">
          <Icon name="check" size={14} /> {guide.seen}
        </span>
      )}
    </button>
  );
  return (
    <div className="card">
      <span className="section-label">{L("tabLearn")}</span>
      {!open ? (
        <>
          <h3>{guide.title}</h3>
          <p>{guide.subtitle}</p>
          <p className="muted">{fill(guide.progress, { done, total })}</p>
          <progress className="learn-progress" max={total} value={done} aria-label={fill(guide.progress, { done, total })} />
          <div className="field">
            <label htmlFor="guide-search">{guide.searchLabel}</label>
            <input
              id="guide-search"
              type="search"
              value={search}
              placeholder={guide.searchHint}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div aria-live="polite">
            {searching && (found.length > 0 ? (
              <>
                <span className="section-label">{guide.results}</span>
                {found.map(({ module: m, lesson }) => row(m.id, lesson))}
              </>
            ) : (
              <p className="muted">{guide.searchEmpty}</p>
            ))}
          </div>
          {!searching && (
            <>
              {upNext ? (
                <div>
                  <span className="section-label">{guide.nextTitle}</span>
                  {row(upNext.module.id, upNext.lesson)}
                </div>
              ) : (
                <p className="muted">{guide.allDone}</p>
              )}
              {guide.modules.map((m) => (
                <div key={m.id}>
                  <span className="section-label">{m.title}</span>
                  {m.lessons.map((lesson) => row(m.id, lesson))}
                </div>
              ))}
            </>
          )}
        </>
      ) : (
        <>
          {/* El banco de pruebas vuelve por «button.btn» dentro de la
              tarjeta de Aprender: este botón sigue siendo .btn. */}
          <button className="btn learn-back" onClick={() => setOpenId(null)}>
            <Icon name="back" size={16} /> {guide.back}
          </button>
          {speechAvailable && (
            <button
              className="btn"
              onClick={() =>
                void toggleRead(
                  `guide:${open.lesson.id}`,
                  [open.lesson.title, open.lesson.what, ...open.lesson.steps, open.lesson.tip]
                    .map((piece) => {
                      const t = piece.trim();
                      return /[.!?…]$/.test(t) ? t : `${t}.`;
                    })
                    .join(" "),
                )
              }
              aria-pressed={readingId === `guide:${open.lesson.id}`}
            >
              <Icon name="speaker" size={16} />{" "}
              {readingId === `guide:${open.lesson.id}`
                ? lookup(s, "pcSurface", "stopReading")
                : lookup(s, "pcSurface", "readAloud")}
            </button>
          )}
          <h3>{open.lesson.title}</h3>
          <p>{open.lesson.what}</p>
          {open.lesson.steps.length > 0 && (
            <>
              <span className="section-label">{guide.steps}</span>
              <ol>
                {open.lesson.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </>
          )}
          {open.lesson.examples.length > 0 && (
            <>
              <p className="muted">{guide.try}</p>
              {open.lesson.examples.map((ex, i) => (
                <button key={i} className="row-line" onClick={() => onGuideExample(ex)}>
                  <span>{ex}</span>
                </button>
              ))}
            </>
          )}
          {toolOff && <p>{guide.toolOff}</p>}
          <span className="section-label">{guide.tip}</span>
          <p>{open.lesson.tip}</p>
        </>
      )}
    </div>
  );
}
