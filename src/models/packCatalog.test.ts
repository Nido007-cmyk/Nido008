/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * packCatalog.test.ts — integridad del catálogo de paquetes de PC
 * (bloque puerta de E5, paso 3): el gemelo del test de integridad
 * del catálogo de modelos. Los pins viven en el código; esta
 * batería es la que vigila que cada entrada sea una entrada
 * oficial entera: huella en formato válido, tamaño declarado,
 * URL fijada a su release, sin ids ni ficheros repetidos, y solo
 * las diez familias oficiales del censo, cada una en sus dos
 * variantes (bge y e5). El contraste pin a pin contra el catálogo
 * firmado del móvil es entregable registrado del paso, no un
 * caso de esta batería: vive en el asiento del paso.
 */
import { describe, expect, it } from "vitest";
import { CORPUS_CATALOG, PACK_CATALOG } from "./packCatalog.js";

const SHA256_HEX = /^[0-9a-f]{64}$/;
// E14: la familia de lugares publica en su propia release
// (places-packs-vN), fuera del patrón knowledge-packs-vN de
// las diez familias de conocimiento; el pin de release se
// cobra para las dos formas.
const RELEASE_PINNED = /^https:\/\/github\.com\/Nido007-cmyk\/Nido\/releases\/download\/(?:knowledge-packs|places-packs)-v\d+\/[^/]+\.sqlite$/;

/**
 * Las diez familias oficiales: id base de cada una (su variante e5
 * lleva el sufijo). La décima, wiki-vital5, salió del censo con la
 * purga de la cadena legada (respaldo de VITAL-REEDICION-PREP §5.3:
 * la reedición estaba producida pero su release aún no se había
 * publicado, y ningún pack ofrecido puede quedar sin poder abrirse
 * sin la aceptación retirada). Historia cumplida: la reedición se
 * publicó en la release knowledge-packs-v17 el 2026-11-20 y la
 * tanda Vital la restituye aquí con su pin nuevo (asiento §B-87
 * del libro); esta lista vuelve a diez familias y el conteo a 20.
 */
const OFFICIAL_FAMILIES = [
  "wiki-vital5",
  "nido-esencial",
  "nido-local",
  "nido-ninos",
  "nido-crisis",
  "nido-sin-servicios",
  "nido-hogar",
  "nido-desastres",
  "nido-campo",
  "nido-viaje",
];

/**
 * E14 (sucesión del censo, asentada en el cierre de la etapa):
 * la familia de lugares entra como la undécima familia, con
 * UNA sola entrada — un paquete de lugares no lleva vectores,
 * así que no tiene variante e5 — y con su propio formato
 * («places-pack») y su propia release (places-packs-v1). Es
 * la excepción sellada a «solo paquetes del móvil»: nace en
 * PC y el móvil no la tiene.
 */
const PLACES_FAMILIES = ["places-arizona"];

describe("packCatalog · integridad", () => {
  it("trae las 21 entradas oficiales: 10 familias × 2 variantes y la de lugares", () => {
    expect(PACK_CATALOG.length).toBe(21);
    expect(CORPUS_CATALOG).toBe(PACK_CATALOG);
    for (const family of OFFICIAL_FAMILIES) {
      const base = PACK_CATALOG.find((e) => e.id === family);
      const e5 = PACK_CATALOG.find((e) => e.id === `${family}-e5`);
      expect(base, `familia ${family}`).toBeDefined();
      expect(e5, `variante e5 de ${family}`).toBeDefined();
      expect(base!.filename).toBe(`corpus/${family}.sqlite`);
      expect(e5!.filename).toBe(`corpus/${family}-e5.sqlite`);
    }
    for (const family of PLACES_FAMILIES) {
      const entry = PACK_CATALOG.find((e) => e.id === family);
      expect(entry, `familia de lugares ${family}`).toBeDefined();
      expect(entry!.format).toBe("places-pack");
      expect(entry!.filename).toBe(`corpus/${family}.sqlite`);
      expect(PACK_CATALOG.find((e) => e.id === `${family}-e5`)).toBeUndefined();
    }
  });

  it("toda entrada trae huella de 64 hex, tamaño mayor que cero y URL fijada a su release", () => {
    for (const entry of PACK_CATALOG) {
      expect(entry.format, entry.id).toBe(
        PLACES_FAMILIES.includes(entry.id) ? "places-pack" : "sqlite-pack",
      );
      expect(entry.kind, entry.id).toBe("corpus");
      expect(SHA256_HEX.test(entry.sha256), entry.id).toBe(true);
      expect(entry.sizeBytes, entry.id).toBeGreaterThan(0);
      expect(RELEASE_PINNED.test(entry.sourceUrl), `${entry.id}: ${entry.sourceUrl}`).toBe(true);
      expect(entry.sourceUrl.endsWith(`/${entry.filename.replace("corpus/", "")}`), entry.id).toBe(true);
    }
  });

  it("ningún id ni ningún nombre de fichero se repite", () => {
    const ids = PACK_CATALOG.map((e) => e.id);
    const files = PACK_CATALOG.map((e) => e.filename);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(files).size).toBe(files.length);
  });

  it("ninguna entrada es de una familia fuera del censo oficial", () => {
    for (const entry of PACK_CATALOG) {
      const family = entry.id.replace(/-e5$/, "");
      expect([...OFFICIAL_FAMILIES, ...PLACES_FAMILIES], entry.id).toContain(family);
    }
  });

  it("los dos paquetes que el bloque instala traen sus pins sellados", () => {
    const esencialE5 = PACK_CATALOG.find((e) => e.id === "nido-esencial-e5")!;
    expect(esencialE5.sha256).toBe("b92856391635dfa6b5aba87e3087447549bfb066f1b591eee8d3b2f792491d98");
    expect(esencialE5.sizeBytes).toBe(1_257_472);
    const localE5 = PACK_CATALOG.find((e) => e.id === "nido-local-e5")!;
    expect(localE5.sha256).toBe("1647431996507545093904985af807b318d6127935b311c51dbab01cde22aa3c");
    expect(localE5.sizeBytes).toBe(376_832);
  });
});
