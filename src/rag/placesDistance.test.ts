/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * placesDistance.test.ts — E14: la búsqueda por distancia (4
 * casos) contra el paquete de mentira. El cálculo independiente
 * de esta batería es suyo (su propia haversiana, escrita aquí),
 * no el del lector: el orden y las distancias servidas casan
 * con él fila a fila, o el caso cae.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bearingDeg,
  cardinalIndex,
  resolveOrigin,
  searchNearby,
  type PlacesPackHandle,
} from "./places.js";
import { summarizePlacesPackFile } from "../models/placesPack.js";
import { buildPlacesFixtureFile, fixtureCatalogEntry } from "./placesTestFixture.js";
import { runPlacesAction } from "../agent/loop/placesRouter.js";

/** La haversiana independiente de esta batería. */
function haversineDelCaso(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0088;
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

let dir: string;
let handle: PlacesPackHandle;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nido-e14-distancia-"));
  const path = buildPlacesFixtureFile(dir);
  handle = {
    entry: fixtureCatalogEntry(path),
    summary: summarizePlacesPackFile(path)!,
    db: new DatabaseSync(path, { readOnly: true }),
  };
  // Construir el fixture de lugares tarda más en la máquina Windows
  // de la CI que el plazo por defecto de un gancho (auditoría n.º 3 de
  // Claude a PC); los casos de placesPack.test.ts ya llevaban 60 s.
}, 60_000);

afterEach(() => {
  handle.db.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const TUCSON = { name: "Tucson", lat: 32.2217, lon: -110.9265, population: 547673 };

describe("la búsqueda por distancia (E14)", () => {
  it("el orden servido es el de la distancia ascendente del cálculo independiente, fila a fila", () => {
    const found = searchNearby(handle, TUCSON, "pharmacy", 25);
    const esperado = [
      { name: "Farmacia Luna", lat: 32.23, lon: -110.92 },
      { name: null, lat: 32.21, lon: -110.94 },
      { name: "Farmacia del Sol", lat: 32.26, lon: -110.88 },
    ]
      .map((p) => ({ ...p, d: haversineDelCaso(TUCSON.lat, TUCSON.lon, p.lat, p.lon) }))
      .sort((a, b) => a.d - b.d);
    expect(found.map((f) => f.name)).toEqual(esperado.map((p) => p.name));
    for (let i = 1; i < found.length; i++) {
      expect(found[i].distanceKm).toBeGreaterThanOrEqual(found[i - 1].distanceKm);
    }
  });

  it("las distancias casan con la haversiana del caso y se declaran en línea recta", async () => {
    const found = searchNearby(handle, TUCSON, "pharmacy", 25);
    for (const f of found) {
      const propia = haversineDelCaso(TUCSON.lat, TUCSON.lon, f.lat, f.lon);
      expect(Math.abs(f.distanceKm - propia)).toBeLessThan(0.001);
    }
    // La declaración viaja en lo servido: el encabezado de la
    // lista dice «en línea recta», sin prometer ruta.
    const outcome = await runPlacesAction(
      { kind: "nearby", category: "pharmacy", origin: { type: "named", name: "Tucson" }, radiusKm: 25, lang: "es" },
      { packs: () => [handle], homePlace: async () => null },
    );
    expect(outcome.response).toContain("en línea recta");
  });

  it("una población pequeña del índice resuelve como origen igual que la ciudad grande", () => {
    const arivaca = resolveOrigin(handle, "Arivaca");
    expect(arivaca.kind).toBe("resolved");
    if (arivaca.kind === "resolved") {
      expect(arivaca.settlement.population).toBe(609);
      const found = searchNearby(handle, arivaca.settlement, "water", 25);
      expect(found.length).toBe(1);
      expect(found[0].name).toBe("Punto de agua de Arivaca");
    }
    const tucson = resolveOrigin(handle, "Tucson");
    expect(tucson.kind).toBe("resolved");
  });

  it("el rumbo sale como punto cardinal y grados, aproximado y declarado, sin promesa de ruta", async () => {
    const found = searchNearby(handle, TUCSON, "pharmacy", 25);
    const luna = found.find((f) => f.name === "Farmacia Luna")!;
    // Farmacia Luna está al noreste de Tucson: el rumbo cae en
    // el viento NE y casa con el cálculo directo del caso.
    expect(cardinalIndex(luna.bearingDeg)).toBe(1);
    const directo = bearingDeg(TUCSON.lat, TUCSON.lon, luna.lat, luna.lon);
    expect(Math.abs(luna.bearingDeg - directo)).toBeLessThan(0.001);
    const outcome = await runPlacesAction(
      { kind: "nearby", category: "pharmacy", origin: { type: "named", name: "Tucson" }, radiusKm: 25, lang: "es" },
      { packs: () => [handle], homePlace: async () => null },
    );
    expect(outcome.response).toMatch(/al noreste \(\d+°\)/);
    // Sin promesa de ruta: ninguna palabra de navegación.
    expect(outcome.response).not.toMatch(/ruta|gire|direcciones|navegaci/i);
  });
});
