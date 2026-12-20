/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * places.ts — el lector de la capa de lugares (E14), junto a
 * packs.ts y sin tocarlo. Abre el paquete de lugares INSTALADO
 * en solo lectura por `node:sqlite` y sirve las dos consultas de
 * la capa: resolver el origen nombrado contra el índice de
 * poblaciones (`settlements_fts`) y la caja con distancias
 * alrededor del origen.
 *
 * La negativa del traslado vive aquí, en su forma cobrada: un
 * paquete está instalado cuando el diario de instalación trae
 * su asiento con la huella de su pin y el fichero en disco
 * pesa lo que la entrada dice. Un fichero copiado a mano, sin
 * asiento, no se abre: sin asiento en el registro no hay
 * paquete que leer. La pareja de la familia
 * (models/placesPack.ts) resume y valida antes de servir: lo
 * que ella rechaza, este lector no lo sirve.
 *
 * PC-02: pesar no basta. La apertura re-hashea el fichero
 * contra el pin (con la mtime acreditada del asiento como
 * vía rápida, la forma de packTrust), porque el resumen
 * estructural no caza el daño que cae en las páginas de
 * datos y esta es la capa de emergencia: no se sirven filas
 * que nadie acreditó.
 *
 * Sin GPS y sin detección de ubicación en ninguna forma: el
 * origen es siempre un lugar nombrado por la persona, resuelto
 * contra el índice del paquete instalado. La distancia es la
 * haversiana en línea recta, calculada en el dispositivo, y el
 * rumbo es aproximado: esta capa no trae grafo de calles y no
 * finge navegación ni promete ruta.
 */
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { closeSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import { join } from "node:path";
import { PACK_CATALOG, type PackCatalogEntry } from "../models/packCatalog.js";
import { getPacksDataDir, packsDataPath } from "../models/dataDir.js";
import {
  PLACES_PACK_FORMAT,
  summarizePlacesPackFile,
  type PlacesCategory,
  type PlacesPackSummary,
} from "../models/placesPack.js";

export interface PlacesPackHandle {
  entry: PackCatalogEntry;
  summary: PlacesPackSummary;
  db: DatabaseSync;
}

export interface PlacesSettlement {
  name: string;
  lat: number;
  lon: number;
  population: number | null;
}

export type OriginResolution =
  | { kind: "resolved"; settlement: PlacesSettlement }
  | { kind: "unresolved" }
  | { kind: "ambiguous"; candidates: PlacesSettlement[] };

export interface NearbyPlace {
  name: string | null;
  cat: PlacesCategory;
  lat: number;
  lon: number;
  distanceKm: number;
  bearingDeg: number;
}

/** La caja sellada de la búsqueda: ±0,3° alrededor del origen. */
export const PLACES_BOX_DEGREES = 0.3;
/** El radio cerrado por defecto de la herramienta, en km. */
export const PLACES_DEFAULT_RADIUS_KM = 25;
export const PLACES_MIN_RADIUS_KM = 1;
export const PLACES_MAX_RADIUS_KM = 30;

const INSTALL_RECORDS_NAME = "pack-install-records.json";

interface InstallRecord {
  sizeBytes: number;
  sha256: string;
  mtimeMs: number | null;
}

function readInstallRecord(id: string): InstallRecord | null {
  try {
    const text = readFileSync(join(getPacksDataDir(), "corpus", INSTALL_RECORDS_NAME), "utf8");
    const parsed = JSON.parse(text) as Record<string, Partial<InstallRecord>>;
    const rec = parsed?.[id];
    if (rec && typeof rec.sizeBytes === "number" && typeof rec.sha256 === "string") {
      return { sizeBytes: rec.sizeBytes, sha256: rec.sha256, mtimeMs: rec.mtimeMs ?? null };
    }
  } catch {
    // Sin diario todavía: ningún paquete está instalado.
  }
  return null;
}

/**
 * PC-02: la huella síncrona del fichero, por tramos para no
 * cargar el paquete entero en memoria. La apertura de
 * lugares es síncrona y su puerta no puede esperar a la
 * versión en streaming de packTrust; el resultado es el
 * mismo SHA-256. Null si el fichero no se puede leer.
 */
function sha256OfFileSync(path: string): string | null {
  let fd: number;
  try {
    fd = openSync(path, "r");
  } catch {
    return null;
  }
  try {
    const hash = createHash("sha256");
    const buf = Buffer.alloc(1 << 20);
    let n = 0;
    while ((n = readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, n));
    }
    return hash.digest("hex");
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

/**
 * Los paquetes de lugares instalados y servibles, abiertos en
 * solo lectura. La puerta de cada uno es la misma cadena: la
 * entrada es de la familia, el diario trae su asiento con la
 * huella del pin, el fichero pesa lo que la entrada dice y
 * prueba sus bytes contra el pin (PC-02: la mtime acreditada
 * del asiento como vía rápida; si no, el re-hash entero), y
 * la pareja lo resume sin rechazarlo. Lo que falla un eslabón
 * no se abre.
 */
export function openInstalledPlacesPacks(
  catalog: readonly PackCatalogEntry[] = PACK_CATALOG,
): PlacesPackHandle[] {
  const handles: PlacesPackHandle[] = [];
  for (const entry of catalog) {
    if (entry.format !== PLACES_PACK_FORMAT) continue;
    const record = readInstallRecord(entry.id);
    if (!record || record.sha256.toLowerCase() !== entry.sha256.toLowerCase()) continue;
    let path: string;
    let mtimeMs: number | null = null;
    try {
      path = packsDataPath(entry.filename);
      const info = statSync(path);
      if (info.size !== entry.sizeBytes) continue;
      mtimeMs = info.mtimeMs ?? null;
    } catch {
      continue;
    }
    // PC-02: la prueba de los bytes. La mtime del asiento es
    // la que la instalación acreditó al renombrar el fichero
    // verificado (recordInstall): si es la del fichero, los
    // bytes son los probados entonces. Si no, el re-hash
    // decide, y lo que no casa con el pin no se abre.
    const mtimeAcreditada = record.mtimeMs != null && mtimeMs != null && record.mtimeMs === mtimeMs;
    if (!mtimeAcreditada) {
      const digest = sha256OfFileSync(path);
      if (!digest || digest.toLowerCase() !== entry.sha256.toLowerCase()) continue;
    }
    const summary = summarizePlacesPackFile(path);
    if (!summary) continue;
    try {
      handles.push({ entry, summary, db: new DatabaseSync(path, { readOnly: true }) });
    } catch {
      // Resumido pero no abrible: no se sirve.
    }
  }
  return handles;
}

export function closePlacesPacks(handles: PlacesPackHandle[]): void {
  for (const h of handles) {
    try {
      h.db.close();
    } catch {
      // Ya cerrado: el cierre es idempotente en intención.
    }
  }
}

/** El resumen de cada paquete instalado, para la superficie. */
export function installedPlacesSummaries(
  catalog: readonly PackCatalogEntry[] = PACK_CATALOG,
): Array<{
  entry: PackCatalogEntry;
  summary: PlacesPackSummary;
}> {
  const handles = openInstalledPlacesPacks(catalog);
  try {
    return handles.map((h) => ({ entry: h.entry, summary: h.summary }));
  } finally {
    closePlacesPacks(handles);
  }
}

// ---------------------------------------------------------------------
// La geometría, en su forma declarada: línea recta y rumbo
// aproximado, sin ruta.
// ---------------------------------------------------------------------

const EARTH_RADIUS_KM = 6371.0088;

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** El rumbo inicial en grados (0 = norte, 90 = este). */
export function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/** El punto cardinal (8 vientos) como índice 0..7 desde el norte. */
export function cardinalIndex(deg: number): number {
  return Math.floor(((deg + 22.5) % 360) / 45);
}

// ---------------------------------------------------------------------
// Las dos consultas de la capa.
// ---------------------------------------------------------------------

function foldName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Resuelve el origen nombrado contra el índice de poblaciones
 * del paquete: un solo asentamiento que casa es el origen;
 * ninguno, no resuelto y declarado; varios con el mismo nombre,
 * la ambigüedad declarada con sus candidatos. Ningún origen se
 * sustituye por el más parecido en silencio: las coincidencias
 * exactas de nombre mandan, y solo sin ninguna exacta se acepta
 * la coincidencia única por palabras del índice.
 */
export function resolveOrigin(handle: PlacesPackHandle, originName: string): OriginResolution {
  const query = foldName(originName);
  if (!query) return { kind: "unresolved" };
  let rows: PlacesSettlement[];
  try {
    rows = handle.db
      .prepare(
        "SELECT s.name AS name, s.lat AS lat, s.lon AS lon, s.population AS population " +
          "FROM settlements_fts f JOIN settlements s ON s.id = f.rowid " +
          "WHERE settlements_fts MATCH ?",
      )
      .all(`"${query.replace(/"/g, "")}"`) as unknown as PlacesSettlement[];
  } catch {
    rows = [];
  }
  if (rows.length === 0) {
    // El índice casa por palabras: la frase entrecomillada pide
    // la secuencia entera; sin ella, las palabras del nombre
    // contra las del índice, en cualquier orden.
    try {
      const terms = query.split(" ").map((t) => `"${t}"`).join(" ");
      rows = handle.db
        .prepare(
          "SELECT s.name AS name, s.lat AS lat, s.lon AS lon, s.population AS population " +
            "FROM settlements_fts f JOIN settlements s ON s.id = f.rowid " +
            "WHERE settlements_fts MATCH ?",
        )
        .all(terms) as unknown as PlacesSettlement[];
    } catch {
      rows = [];
    }
  }
  if (rows.length === 0) return { kind: "unresolved" };
  const exact = rows.filter((r) => foldName(r.name) === query);
  const pool = exact.length > 0 ? exact : rows;
  if (pool.length === 1) return { kind: "resolved", settlement: pool[0] };
  return { kind: "ambiguous", candidates: pool };
}

/**
 * La caja con distancias: los lugares de la categoría en la
 * caja alrededor del origen, acotados por el radio, con su
 * distancia haversiana y su rumbo, ordenados por distancia
 * ascendente. El orden servido es el de este cálculo.
 *
 * PC-01: la caja es un prefiltro dimensionado por el radio
 * pedido, no una medida fija. Con la caja fija de ±0,3°, un
 * lugar a 29 km al este con radio 30 quedaba fuera antes del
 * filtro haversiano (0,3° de longitud en Arizona son unos
 * 27,7 km) y la respuesta afirmaba que no había ninguno en
 * 30 km; a latitudes altas ni el radio por defecto cabía
 * hacia el este o el oeste. El semiancho de latitud es el
 * radio en grados y el de longitud el mismo dividido por el
 * coseno de la latitud, con un margen del 2 %; la caja
 * sellada de 0,3° queda como suelo, así que el camino de
 * siempre no cambia, y el haversiano sigue mandando.
 */
export function searchNearby(
  handle: PlacesPackHandle,
  origin: PlacesSettlement,
  cat: PlacesCategory,
  radiusKm: number,
): NearbyPlace[] {
  const latHalf = Math.max(PLACES_BOX_DEGREES, (radiusKm / 111.32) * 1.02);
  const cosLat = Math.max(Math.cos((origin.lat * Math.PI) / 180), 0.01);
  const lonHalf = Math.max(PLACES_BOX_DEGREES, (radiusKm / (111.32 * cosLat)) * 1.02);
  const rows = handle.db
    .prepare(
      "SELECT name, cat, lat, lon FROM places " +
        "WHERE cat = ? AND lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?",
    )
    .all(cat, origin.lat - latHalf, origin.lat + latHalf, origin.lon - lonHalf, origin.lon + lonHalf) as unknown as Array<{
    name: string | null;
    cat: PlacesCategory;
    lat: number;
    lon: number;
  }>;
  const found: NearbyPlace[] = [];
  for (const row of rows) {
    const distanceKm = haversineKm(origin.lat, origin.lon, row.lat, row.lon);
    if (distanceKm > radiusKm) continue;
    found.push({
      name: row.name,
      cat: row.cat,
      lat: row.lat,
      lon: row.lon,
      distanceKm,
      bearingDeg: bearingDeg(origin.lat, origin.lon, row.lat, row.lon),
    });
  }
  found.sort((a, b) => a.distanceKm - b.distanceKm);
  return found;
}
