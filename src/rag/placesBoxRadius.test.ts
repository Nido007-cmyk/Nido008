/**
 * placesBoxRadius.test.ts — PC-01: la caja de la búsqueda se
 * dimensiona por el radio pedido.
 *
 * El hueco (AUDITORIA-PC-19DIC): searchNearby prefiltraba con
 * una caja fija de ±0,3° y después aplicaba el radio
 * haversiano. 0,3° de longitud a la latitud de Arizona son
 * unos 27,7 km: un hospital a 29 km al este con radio 30
 * quedaba fuera de la caja antes del filtro de distancia y
 * la respuesta afirmaba que no había ninguno dentro de
 * 30 km. Al norte y al sur la caja sí alcanzaba (0,3° de
 * latitud son unos 33 km), y a latitudes de 41,6° o más ni
 * el radio por defecto de 25 km cabía en la caja hacia el
 * este o el oeste.
 *
 * La cura: la caja es un prefiltro dimensionado por el
 * radio (con la caja sellada de 0,3° como suelo, para que el
 * camino de siempre no cambie) y el haversiano sigue
 * mandando. Esta batería siembra sus lugares con distancias
 * calculadas por su propia haversiana, no por la del lector.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  searchNearby,
  type PlacesPackHandle,
  type PlacesSettlement,
} from "./places.js";
import { summarizePlacesPackFile } from "../models/placesPack.js";
import { buildPlacesFixtureFile, fixtureCatalogEntry } from "./placesTestFixture.js";

/** La haversiana independiente de esta batería. */
function haversineDelCaso(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0088;
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

const TUCSON: PlacesSettlement = { name: "Tucson", lat: 32.2217, lon: -110.9265, population: 547673 };
/** 0,31° al este de Tucson: fuera de la caja vieja, a unos 29 km. */
const ESTE_29 = { name: "Hospital del Este", lat: TUCSON.lat, lon: TUCSON.lon + 0.31 };
/** 0,26° al norte: dentro de la caja vieja, a unos 29 km. */
const NORTE_29 = { name: "Hospital del Norte", lat: TUCSON.lat + 0.26, lon: TUCSON.lon };
const NORTE: PlacesSettlement = { name: "Norte", lat: 45, lon: -110, population: null };
/** 0,305° al este a latitud 45: fuera de la caja vieja, a unos 24 km. */
const ESTE_24_NORTE = { name: "Hospital del Este Norte", lat: 45, lon: -110 + 0.305 };

let dir: string;
let handle: PlacesPackHandle;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nido-pc01-caja-"));
  const path = buildPlacesFixtureFile(dir);
  const db = new DatabaseSync(path);
  try {
    const place = db.prepare("INSERT INTO places (cat, name, lat, lon) VALUES (?, ?, ?, ?)");
    place.run("hospital", ESTE_29.name, ESTE_29.lat, ESTE_29.lon);
    place.run("hospital", NORTE_29.name, NORTE_29.lat, NORTE_29.lon);
    place.run("hospital", ESTE_24_NORTE.name, ESTE_24_NORTE.lat, ESTE_24_NORTE.lon);
  } finally {
    db.close();
  }
  handle = {
    entry: fixtureCatalogEntry(path),
    summary: summarizePlacesPackFile(path)!,
    db: new DatabaseSync(path, { readOnly: true }),
  };
}, 60_000);

afterEach(() => {
  handle.db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("PC-01 · la caja sigue al radio, no al revés", () => {
  it("las siembras miden lo que el caso afirma con la haversiana propia", () => {
    const dEste = haversineDelCaso(TUCSON.lat, TUCSON.lon, ESTE_29.lat, ESTE_29.lon);
    expect(dEste).toBeGreaterThan(28);
    expect(dEste).toBeLessThan(30);
    const dNorte = haversineDelCaso(TUCSON.lat, TUCSON.lon, NORTE_29.lat, NORTE_29.lon);
    expect(dNorte).toBeGreaterThan(28);
    expect(dNorte).toBeLessThan(30);
    const dAlto = haversineDelCaso(NORTE.lat, NORTE.lon, ESTE_24_NORTE.lat, ESTE_24_NORTE.lon);
    expect(dAlto).toBeGreaterThan(23);
    expect(dAlto).toBeLessThan(25);
  });

  it("el hospital a 29 km al este sale con radio 30 y no sale con radio 25", () => {
    const a30 = searchNearby(handle, TUCSON, "hospital", 30).map((p) => p.name);
    expect(a30).toContain(ESTE_29.name);
    const a25 = searchNearby(handle, TUCSON, "hospital", 25).map((p) => p.name);
    expect(a25).not.toContain(ESTE_29.name);
  });

  it("el del norte, que la caja vieja sí alcanzaba, sigue saliendo con radio 30", () => {
    const a30 = searchNearby(handle, TUCSON, "hospital", 30).map((p) => p.name);
    expect(a30).toContain(NORTE_29.name);
  });

  it("a latitud 45 el radio por defecto (25) también alcanza al este", () => {
    const a25 = searchNearby(handle, NORTE, "hospital", 25).map((p) => p.name);
    expect(a25).toContain(ESTE_24_NORTE.name);
    const a20 = searchNearby(handle, NORTE, "hospital", 20).map((p) => p.name);
    expect(a20).not.toContain(ESTE_24_NORTE.name);
  });
});
