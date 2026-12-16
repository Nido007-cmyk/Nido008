/**
 * support.test.ts · Guarda de la fuente única de apoyo (tanda 14).
 *
 * Las direcciones y la nota se transcriben aquí por segunda vez, de
 * forma independiente (la segunda transcripción que la hoja de S-9
 * exige dentro de la batería), y el censo cobra que cada dirección
 * aparezca una sola vez en el código fuera de las baterías.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DESKTOP_CATALOG } from "../core/catalog.js";
import {
  BASE_ADDRESS,
  MODEL_DESCRIPTIONS,
  SALVORA_NOTE,
  SOLANA_ADDRESS,
  modelDescription,
} from "./support.js";

// Segunda transcripción independiente (del Acerca de del móvil,
// verificada en la apertura de la tanda contra sus dos baterías).
const SOLANA_TRANSCRITA = "G74aAtEB41eFAcXtRbBVcRVpZDgELBCoFeUo9AyTnjRK";
const BASE_TRANSCRITA = "0x5c030688FAcF0c74a5fF5eB00686A0021d95c1fC";

// Segunda transcripción de la dirección de la tarjeta cruzada:
// la release de Android vigente re-cobrada por la API el día de
// fijar el dato (v0.1.133-alpha, publicada el 2026-12-03). Si la
// constante se re-fija, esta transcripción se re-firma el mismo
// día con la etiqueta nueva y su fecha, en el mismo commit.
const TARJETA_TRANSCRITA =
  "https://github.com/Nido007-cmyk/Nido/releases/tag/v0.1.133-alpha";

const NOTA_TRANSCRITA = {
  es: "NIDO es gratuito, sin cuentas y sin funciones de pago. Quien quiera apoyar su desarrollo puede comprar paquetes de guías de SALVORA en salvorapacks.com: cada compra ayuda a seguir desarrollando NIDO. Comprar no desbloquea nada, porque en NIDO no hay contenido bloqueado. Los paquetes son conocimiento que entra en tu biblioteca por la puerta firmada de siempre, igual que los demás paquetes de esta lista.",
  en: "NIDO is free, with no accounts and no paid features. If you would like to support its development, you can buy SALVORA guide packs at salvorapacks.com: every purchase helps NIDO keep growing. Buying unlocks nothing, because NIDO has no locked content. The packs are knowledge that joins your library through the same signed door as always, just like the other packs on this list.",
  pt: "O NIDO é gratuito, sem contas e sem recursos pagos. Quem quiser apoiar o seu desenvolvimento pode comprar pacotes de guias da SALVORA em salvorapacks.com: cada compra ajuda o NIDO a continuar crescendo. Comprar não desbloqueia nada, porque no NIDO não há conteúdo bloqueado. Os pacotes são conhecimento que entra na sua biblioteca pela porta assinada de sempre, igual aos outros pacotes desta lista.",
} as const;

describe("fuente única de apoyo", () => {
  it("las direcciones casan con la transcripción independiente", () => {
    expect(SOLANA_ADDRESS).toBe(SOLANA_TRANSCRITA);
    expect(BASE_ADDRESS).toBe(BASE_TRANSCRITA);
    expect(SOLANA_ADDRESS).toHaveLength(44);
    expect(BASE_ADDRESS).toHaveLength(42);
    expect(BASE_ADDRESS.startsWith("0x")).toBe(true);
  });

  it("la nota casa carácter a carácter en los tres idiomas", () => {
    expect(SALVORA_NOTE.es).toBe(NOTA_TRANSCRITA.es);
    expect(SALVORA_NOTE.en).toBe(NOTA_TRANSCRITA.en);
    expect(SALVORA_NOTE.pt).toBe(NOTA_TRANSCRITA.pt);
  });

  it("la nota no trae direcciones ni promesas de desbloqueo", () => {
    for (const lang of ["es", "en", "pt"] as const) {
      expect(SALVORA_NOTE[lang]).not.toContain(SOLANA_ADDRESS);
      expect(SALVORA_NOTE[lang]).not.toContain(BASE_ADDRESS);
      expect(SALVORA_NOTE[lang]).toContain("salvorapacks.com");
    }
  });

  it("censo: cada dirección aparece una sola vez fuera de baterías", () => {
    const root = join(__dirname, "..");
    const hits: Record<string, string[]> = {
      [SOLANA_ADDRESS]: [],
      [BASE_ADDRESS]: [],
    };
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) {
          if (name === "node_modules") continue;
          walk(p);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(name)) continue;
        if (/\.test\.(ts|tsx)$/.test(name)) continue;
        const text = readFileSync(p, "utf8");
        for (const addr of Object.keys(hits)) {
          if (text.includes(addr)) hits[addr].push(p);
        }
      }
    };
    walk(root);
    for (const addr of Object.keys(hits)) {
      expect(hits[addr]).toHaveLength(1);
      expect(hits[addr][0].split(sep).join("/").endsWith("content/support.ts")).toBe(true);
    }
  });

  it("la dirección de la tarjeta cruzada casa con su transcripción independiente", async () => {
    // La constante se lee por importación dinámica: su
    // ausencia es un rojo de este caso, no un fallo de carga
    // de la batería entera.
    const mod = (await import("./support.js")) as unknown as Record<
      string,
      unknown
    >;
    expect(mod.MOBILE_CARD_URL).toBe(TARJETA_TRANSCRITA);
  });

  it("censo: la dirección de la tarjeta cruzada no tiene segunda copia fuera de baterías", () => {
    // Guarda de aparición: ninguna copia escrita a mano en
    // src/ ni en app/ fuera de las baterías; la única sede
    // admitida es la constante de esta fuente única. Con el
    // dato fijado, el censo mide exactamente esa una.
    const here = dirname(fileURLToPath(import.meta.url));
    const roots = [join(here, ".."), join(here, "..", "..", "app")];
    const hits: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) {
          if (name === "node_modules") continue;
          walk(p);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(name)) continue;
        if (/\.test\.(ts|tsx)$/.test(name)) continue;
        if (readFileSync(p, "utf8").includes(TARJETA_TRANSCRITA)) {
          hits.push(p);
        }
      }
    };
    for (const root of roots) walk(root);
    expect(hits.length).toBeLessThanOrEqual(1);
    for (const hit of hits) {
      expect(hit.split(sep).join("/").endsWith("content/support.ts")).toBe(true);
    }
  });
});

describe("descripciones de la ficha de modelos (F-22)", () => {
  // G-2 · Ningún marcador de voz interna llega a una
  // descripción: la lista es la huella de H-1 (los asientos
  // que viajaban a la ficha). Si un asiento futuro se
  // disfraza de descripción, esta guarda lo caza por su voz
  // antes de que llegue a una ficha.
  const MARCADORES_VOZ_INTERNA = [
    "dueño",
    "owner",
    "dono",
    "esta casa",
    "this house",
    "foto del dueño",
    "estudio de catálogo",
    "Too heavy",
    "tok/s",
    "—",
    "–",
  ];

  it("G-2: ninguna descripción registrada contiene voz interna, en ningún idioma", () => {
    const ids = Object.keys(MODEL_DESCRIPTIONS);
    // 20 + las tres entradas de fotos (pieza 5: el modelo de fotos y sus dos proyectores).
    expect(ids.length).toBe(23);
    for (const id of ids) {
      for (const lang of ["es", "en", "pt"] as const) {
        const text = MODEL_DESCRIPTIONS[id][lang];
        for (const marker of MARCADORES_VOZ_INTERNA) {
          expect(text.includes(marker), `${id}/${lang}: sin «${marker}»`).toBe(false);
        }
      }
    }
  });

  it("G-3: paridad de ids: el registro es el catálogo menos el bge, que no se registra", () => {
    const catalogIds = DESKTOP_CATALOG.map((e) => e.id)
      .filter((id) => id !== "bge-small-en-v1.5-q8")
      .sort();
    expect(Object.keys(MODEL_DESCRIPTIONS).sort()).toEqual(catalogIds);
    expect(modelDescription("bge-small-en-v1.5-q8", "es")).toBeNull();
    expect(modelDescription("id-que-no-existe", "es")).toBeNull();
  });

  it("G-3: cobertura: descripción no vacía en los tres idiomas y tope de 280 caracteres", () => {
    for (const entry of DESKTOP_CATALOG) {
      if (entry.id === "bge-small-en-v1.5-q8") continue;
      for (const lang of ["es", "en", "pt"] as const) {
        const text = modelDescription(entry.id, lang);
        expect(typeof text, `${entry.id}/${lang}: registrada`).toBe("string");
        expect(text!.trim().length, `${entry.id}/${lang}: no vacía`).toBeGreaterThan(0);
        expect(text!.length, `${entry.id}/${lang}: bajo el tope`).toBeLessThanOrEqual(280);
      }
    }
  });
});
