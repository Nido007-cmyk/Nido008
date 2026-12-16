/**
 * Los datos que la superficie pide: tarjetas de modelo, Acerca de, paquetes
 * y biblioteca. Salieron de services.ts sin cambios; services.ts los sigue
 * reexportando.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { hostname, release as osRelease, totalmem, type as osType } from "node:os";
import path from "node:path";
import { app } from "electron";
import { knowledgePacks, listPackGuides, type PackGuideEntry } from "../../src/rag/packs.js";
import { packsDataPath } from "../../src/models/dataDir.js";
import { llamaEngine } from "../../src/inference/LlamaEngine.js";
import { type ModelSpeedSummary } from "../../src/inference/telemetry.js";
import { loadAllPackFacts } from "../../src/rag/packs.js";
import { ModelManager } from "./modelManager.ts";
import type { ModelCard } from "../../src/core/modelCards.js";
import { DESKTOP_CATALOG } from "../../src/core/catalog.js";
import { BASE_ADDRESS, MOBILE_CARD_URL, SALVORA_NOTE, SOLANA_ADDRESS, modelDescription, type SupportLang } from "../../src/content/support.js";
import { derivePackSectionRows, packSectionNote } from "../../src/services/packSection.js";
import { composeProblemReport } from "../../src/content/problemReport.js";
import { licenseFields, plainModelLabel, recommendation } from "./modelListData.ts";
import { type Lang, currentSpeedSummaries, lastError, manager, prefs } from "./services.ts";

/** La tarjeta del gestor, serializada para la superficie. */
export function serializeCard(
  m: ModelManager,
  card: ModelCard,
  speeds: Map<string, ModelSpeedSummary>,
  lang: Lang,
): unknown {
  const w = card.plan?.workingSet;
  // G-1: lo medido en esta computadora, cosido de sus dos
  // registros: la velocidad, que la fachada asienta con el
  // nombre de fichero, y la carga, que el gestor asienta
  // con el id del catálogo. Sin ninguno de los dos, el
  // campo es null entero: la superficie distingue «nada
  // medido» de «medido», nunca pinta un cero como medida.
  const load = m.measurementFor(card.entry.id);
  const provenContextSize = m.provenContextFor(card.entry.id);
  const speed = speeds.get(`${card.entry.id}.gguf`);
  const measured =
    load === null && !speed
      ? null
      : {
          speedTokPerSec: speed?.speedTokPerSec ?? null,
          generations: speed?.generations ?? 0,
          memoryBytes: load?.memoryBytes ?? null,
          contextSize: load?.contextSize ?? null,
          gpuLayers: load?.gpuLayers ?? null,
          flashAttention: load?.flashAttention ?? null,
          measuredAt: Math.max(speed?.lastTs ?? 0, load?.ts ?? 0),
        };
  return {
    id: card.entry.id,
    label: card.entry.label,
    plainLabel: plainModelLabel(card.entry.label),
    kind: card.entry.kind,
    role: card.entry.role,
    projectorFor: card.entry.projectorFor ?? null,
    license: card.entry.license,
    ...licenseFields(card.entry),
    // F-22: la ficha enseña la descripción gobernada por
    // idioma de sesión (src/content/support.ts), nunca el
    // asiento interno del catálogo, que no sale del
    // principal. Para el bge, null: no se registra.
    description: modelDescription(card.entry.id, lang),
    sizeBytes: card.entry.fileBytes,
    installed: card.disk.kind === "installed",
    resident: card.resident,
    fit: card.plan?.fit ?? "unknown",
    redSource: card.redSource,
    contextSize: card.plan?.contextSize ?? null,
    // VEL-3B: el tipo de KV que el plan declara, para que la
    // superficie lo enseñe como hecho del plan.
    kvCacheType: card.plan?.kvCacheType ?? null,
    breakdown: w
      ? {
          weights: w.weightsBytes,
          kv: w.kvBytes,
          compute: w.computeBytes,
          logits: w.logitsBytes,
          total: w.totalBytes,
        }
      : null,
    budgetBytes: card.plan?.budgetBytes ?? null,
    degradation: card.degradation,
    recommended: card.recommended,
    state: card.state,
    action: card.action,
    transfer: card.transfer ?? null,
    error: m.errorFor(card.entry.id)?.kind ?? null,
    measured,
    // Paridad 0.1.121 p13: el mayor contexto probado aquí.
    provenContextSize,
  };
}

export async function modelManagerData(light = false): Promise<Record<string, unknown>> {
  const m = await manager();
  if (!light) await m.refresh();
  const speeds = await currentSpeedSummaries(light);
  return {
    ok: true,
    models: m.cards().map((c) => serializeCard(m, c, speeds, prefs.lang)),
    recommendation: recommendation(),
  };
}

export function systemName(): string {
  const t = osType();
  if (t === "Windows_NT") return `Windows ${osRelease()}`;
  if (t === "Darwin") return `macOS ${osRelease()}`;
  return `${t} ${osRelease()}`;
}

export async function buildInfo(): Promise<string> {
  try {
    const raw = await readFile(path.join(app.getAppPath(), "build-info.json"), "utf8");
    const parsed = JSON.parse(raw) as { build?: string };
    return typeof parsed.build === "string" ? parsed.build : "dev";
  } catch {
    return "dev";
  }
}

export async function aboutData(): Promise<unknown> {
  const lang = prefs.lang as SupportLang;
  const resident = llamaEngine.getModelInfo()?.filename ?? null;
  const residentBase = resident ? resident.split("/").pop() : null;
  const residentEntry = residentBase
    ? DESKTOP_CATALOG.find((e) => residentBase === `${e.id}.gguf`)
    : undefined;
  const report = composeProblemReport(lang, {
    version: app.getVersion(),
    system: systemName(),
    memoryClass: `${Math.max(1, Math.round(totalmem() / 1024 ** 3))} GB`,
    modelName: residentEntry?.label ?? null,
    lastError: lastError ? `${lastError.reason} · ${lastError.at}` : null,
  });
  return {
    version: app.getVersion(),
    build: await buildInfo(),
    repoUrl: "github.com/Nido007-cmyk/Nido008",
    repoOpenUrl: "https://github.com/Nido007-cmyk/Nido008",
    reportOpenUrl: "https://github.com/Nido007-cmyk/Nido008/issues/new",
    copyrightLine: "Copyright (c) 2026 NIDO contributors",
    solanaAddress: SOLANA_ADDRESS,
    baseAddress: BASE_ADDRESS,
    salvoraNote: SALVORA_NOTE[lang],
    report,
    // La tarjeta del móvil, con su enlace fijado contra la
    // release de Android vigente el día de esta cura (etiqueta
    // y fecha en la constante MOBILE_CARD_URL de
    // src/content/support.ts; ENCARGO-E13 §5.1, momento 1).
    mobileCardUrl: MOBILE_CARD_URL,
    machine: hostname(),
  };
}

/**
 * La vista de la sección de paquetes (paso 8 de E5): las filas
 * de la derivación del núcleo en su forma serializable, con la
 * nota de SALVORA servida de la fuente única en el idioma de la
 * interfaz (su segunda sede). El aviso de otro modelo de
 * embeddings viaja como bandera: es un aviso, no un estado.
 */
export async function packsData(): Promise<{
  rows: {
    kind: string;
    key: string;
    name: string;
    origin: string;
    originLabel: string;
    edition: string | null;
    state: string;
    canInstall: boolean;
    canRemove: boolean;
    filename: string;
    importedAt: string | null;
    verified: boolean | null;
    embeddingWarning: boolean;
  }[];
  note: string;
}> {
  const lang = prefs.lang as SupportLang;
  const rows = await derivePackSectionRows();
  return {
    rows: rows.map((r) => ({
      kind: r.kind,
      key: r.key,
      name: r.name,
      origin: r.origin,
      originLabel: r.originLabel,
      edition: r.edition,
      state: r.state,
      canInstall: r.canInstall,
      canRemove: r.canRemove,
      filename: r.filename,
      importedAt: r.importedAt,
      verified: r.verified,
      embeddingWarning: r.embeddingWarning != null,
    })),
    note: packSectionNote(lang),
  };
}

/**
 * Las secciones del lector de guías (B-1): por cada paquete
 * instalado con guías, su id, su etiqueta y sus guías desde
 * el núcleo, en su orden. Un paquete sin guías no abre
 * sección y un fallo de lectura de un paquete lo deja fuera,
 * nunca tumba el índice entero: la misma composición que la
 * pantalla del móvil hace sobre el mismo núcleo.
 */
export async function packGuideSections(): Promise<
  { packId: string; name: string; guides: PackGuideEntry[] }[]
> {
  const known = await knowledgePacks();
  const sections: { packId: string; name: string; guides: PackGuideEntry[] }[] = [];
  for (const pack of known) {
    const guides = await listPackGuides(pack.id).catch(() => [] as PackGuideEntry[]);
    if (guides.length > 0) sections.push({ packId: pack.id, name: pack.label, guides });
  }
  return sections;
}

export async function libraryData(): Promise<{
  packs: { id: string; name: string; outdated: boolean }[];
  factCount: number;
  places: {
    id: string;
    name: string;
    dataDate: string;
    totalPlaces: number;
    counts: Record<string, number>;
  }[];
}> {
  // El censo honesto de la Biblioteca (auditoría de la
  // Biblioteca): los paquetes que están en el dispositivo, por
  // su nombre para personas — los de catálogo que la puerta de
  // E5 descarga y los importados por fichero, que knowledgePacks
  // ya reúne con el nombre del registro de importación — y el
  // total de datos verificados una sola vez, no un contador
  // idéntico pintado en cada fila. Un paquete desactualizado se
  // enseña con su estado, no desaparece en silencio.
  try {
    const all = await loadAllPackFacts();
    const outdated = new Set(all.outdatedPacks);
    const known = await knowledgePacks();
    const rows: { id: string; name: string; outdated: boolean }[] = [];
    for (const pack of known) {
      let present = false;
      try {
        present = existsSync(packsDataPath(pack.filename));
      } catch {
        present = false;
      }
      if (!present) continue;
      rows.push({ id: pack.id, name: pack.label, outdated: outdated.has(pack.label) });
    }
    // E14 (superficie E-1, por este mismo canal: Δ 0 canales):
    // el resumen de cada paquete de lugares instalado — su
    // fecha de datos y sus conteos por categoría, con
    // asistencia e intemperie por separado — leído por el
    // lector de la capa, que solo abre lo que la puerta
    // instaló y la pareja resumió.
    const { installedPlacesSummaries } = await import("../../src/rag/places.js");
    const places = installedPlacesSummaries().map(({ entry, summary }) => ({
      id: entry.id,
      name: entry.label,
      dataDate: summary.dataDate,
      totalPlaces: summary.placeCount,
      counts: summary.countsByCategory as Record<string, number>,
    }));
    return { packs: rows, factCount: all.facts.length, places };
  } catch {
    return { packs: [], factCount: 0, places: [] };
  }
}
