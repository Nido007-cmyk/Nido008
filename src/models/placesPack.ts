/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * placesPack.ts — la pareja resumen/validación de la familia de
 * paquetes de lugares (E14), junto a packImport.ts y sin tocarlo:
 * el validador de conocimiento exige `chunks` y `guides` y no
 * sabe nada de esta familia; esta pareja exige lo suyo —
 * `places`, `settlements` y `meta` en el formato casado en la
 * apertura (la entrada del catálogo dice "places-pack" y el
 * `meta` del paquete dice "nido-places-pack") — con sus propios
 * topes, declarados contra el formato: un paquete de una región
 * trae miles de lugares, no millones, y su fichero pesa en torno
 * a un megabyte, no cientos.
 *
 * La definición honesta viaja en el artefacto: `cat` trae
 * asistencia e intemperie como valores distintos
 * (`shelter_assistance` / `shelter_weather`) y ningún otro valor
 * de refugio existe; un `cat` fuera del conjunto sellado es un
 * paquete que no es de esta familia o que miente, y se rechaza.
 * La atribución ODbL es parte del formato: un `meta` sin ella no
 * es un paquete servible, porque el precio del dato no es un
 * adorno.
 */
import { DatabaseSync } from "node:sqlite";
import { statSync } from "node:fs";

/** El formato que la entrada del catálogo declara. */
export const PLACES_PACK_FORMAT = "places-pack";
/** El formato que el `meta` del paquete declara (casados en la apertura). */
export const PLACES_META_FORMAT = "nido-places-pack";
/** La única versión del formato que esta pareja acepta. */
export const PLACES_FORMAT_VERSION = 1;

/** Los topes de la familia, declarados contra su formato. */
export const PLACES_MAX_PLACES = 500_000;
export const PLACES_MAX_SETTLEMENTS = 200_000;
export const PLACES_MAX_FILE_BYTES = 64 * 1024 * 1024;

/** Las categorías servidas, en su orden de presentación. */
export const PLACES_CATEGORIES = [
  "water",
  "hospital",
  "clinic",
  "pharmacy",
  "fire_station",
  "police",
  "shelter_assistance",
  "shelter_weather",
] as const;
export type PlacesCategory = (typeof PLACES_CATEGORIES)[number];

export interface PlacesPackSummary {
  format: string;
  formatVersion: number;
  region: string;
  /** La fecha de los datos (la del extracto), en su forma ISO. */
  dataDate: string;
  attribution: string;
  placeCount: number;
  settlementCount: number;
  countsByCategory: Record<PlacesCategory, number>;
}

function emptyCounts(): Record<PlacesCategory, number> {
  return {
    water: 0,
    hospital: 0,
    clinic: 0,
    pharmacy: 0,
    fire_station: 0,
    police: 0,
    shelter_assistance: 0,
    shelter_weather: 0,
  };
}

/**
 * Resume y valida un paquete de lugares abierto: devuelve su
 * resumen o null si el paquete no es servible en la forma de la
 * familia (le falta una tabla, su formato no es el casado, su
 * `meta` no trae atribución o fecha, una categoría sale del
 * conjunto sellado, o pasa sus topes). Rechazar es rechazar:
 * ningún paquete rechazado deja un paquete servible detrás,
 * porque quien llama solo sirve lo que esta función resumió.
 */
export function summarizePlacesPack(db: DatabaseSync): PlacesPackSummary | null {
  try {
    const tables = new Set(
      (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>).map(
        (r) => r.name,
      ),
    );
    if (!tables.has("places") || !tables.has("settlements") || !tables.has("meta")) return null;
    const metaRows = db.prepare("SELECT key, value FROM meta").all() as Array<{ key: string; value: string }>;
    const meta = new Map(metaRows.map((r) => [r.key, r.value]));
    if (meta.get("format") !== PLACES_META_FORMAT) return null;
    if (meta.get("formatVersion") !== String(PLACES_FORMAT_VERSION)) return null;
    const attribution = meta.get("attribution");
    if (!attribution || !attribution.includes("OpenStreetMap")) return null;
    const dataDate = meta.get("dataDate");
    if (!dataDate || !/^\d{4}-\d{2}-\d{2}$/.test(dataDate)) return null;
    const region = meta.get("region");
    if (!region) return null;
    const placeCount = (db.prepare("SELECT COUNT(*) AS n FROM places").get() as { n: number }).n;
    const settlementCount = (db.prepare("SELECT COUNT(*) AS n FROM settlements").get() as { n: number }).n;
    if (placeCount > PLACES_MAX_PLACES || settlementCount > PLACES_MAX_SETTLEMENTS) return null;
    const countsByCategory = emptyCounts();
    const catRows = db.prepare("SELECT cat, COUNT(*) AS n FROM places GROUP BY cat").all() as Array<{
      cat: string;
      n: number;
    }>;
    for (const row of catRows) {
      if (!(PLACES_CATEGORIES as readonly string[]).includes(row.cat)) return null;
      countsByCategory[row.cat as PlacesCategory] = row.n;
    }
    return {
      format: PLACES_META_FORMAT,
      formatVersion: PLACES_FORMAT_VERSION,
      region,
      dataDate,
      attribution,
      placeCount,
      settlementCount,
      countsByCategory,
    };
  } catch {
    return null;
  }
}

/**
 * La misma pareja sobre un fichero: cobra además el tope de
 * tamaño de la familia antes de abrirlo. Es la forma en que el
 * lector y la superficie leen un paquete sin abrirlo dos veces
 * por caminos distintos.
 */
export function summarizePlacesPackFile(path: string): PlacesPackSummary | null {
  try {
    if (statSync(path).size > PLACES_MAX_FILE_BYTES) return null;
  } catch {
    return null;
  }
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(path, { readOnly: true });
    return summarizePlacesPack(db);
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      // Ya cerrado o nunca abierto: el resumen ya está cobrado.
    }
  }
}
