/**
 * Corrida ciega A · aceptación de la puerta (E3.3, tanda 7).
 *
 * Determinista, sin modelo invocado y sin packs instalados:
 * corre la capa determinista recreada (blindCore.ts) contra los
 * cuatro conjuntos sellados y compara el enrutado con la clave
 * de cada conjunto. Vara firmada: 24/24 por conjunto, 96/96 en
 * total; 95/96 es NO CONFORME.
 *
 * Nota de corrección (dirimen C-4, nota de corrección de la
 * premisa de §2.3, asentada el 2026-11-17 sin reescribir el
 * dirimen): la vara de arriba queda en su forma anterior como
 * registro histórico. Para esta corrida A, y solo para ella,
 * la vara se re-expresa: los conjuntos 03 y 04 enrutan 24/24
 * cada uno contra el código vigente; los conjuntos 01 y 02
 * enrutan 23/24 cada uno contra ese mismo código, con las dos
 * misses de la clase asentada en la entrada de la corrida A
 * (conjunto 01 p3 y conjunto 02 p4, ruta health-gate). La
 * corrección no toca la vara de la corrida B ni umbral alguno.
 * La conducta de este instrumento no cambia con la cita: corre
 * contra la vara anterior, imprime sus misses y sale con
 * exit 1 si algún acierto falta contra ella.
 *
 * Antes de correr una sola pregunta, el sello de cada conjunto
 * se recalcula en este commit vivo con la forma canónica de
 * blindCore.ts (JSON.stringify de las tuplas [id, type, lang,
 * expected, query] en el orden del fichero, SHA-256 hex en
 * UTF-8) y se contrasta con el sello firmado (estudios/E3-J10-APERTURA.md
 * y dirimen C-4). Un sello que no case detiene la corrida: no
 * se corre ninguna pregunta contra un conjunto no verificado.
 *
 * El escalón 6 del instrumento va sustituido por false con su
 * asiento (ver blindCore.ts): para la clave "model-side",
 * routeMeetsKey hace equivalentes "model" y "factual-refusal",
 * así que los aciertos contra la clave no se afectan.
 *
 * Uso: npx tsx scripts/blindRunA.ts
 * Salida: una línea por conjunto y el total; exit 1 si algún
 * sello no casa o algún acierto falta.
 */

import { createHash } from "node:crypto";
import { BLIND_SET, BLIND_SET_VERSION, type BlindQuestion } from "../src/eval/blindSet.js";
import { BLIND_SET_2, BLIND_SET_2_VERSION } from "../src/eval/blindSet2.js";
import { BLIND_SET_3, BLIND_SET_3_VERSION } from "../src/eval/blindSet3.js";
import { BLIND_SET_4, BLIND_SET_4_VERSION } from "../src/eval/blindSet4.js";
import { deterministicAnswer, routeMeetsKey } from "../src/eval/blindCore.js";

/** Sellos firmados de los cuatro conjuntos (estudios/E3-J10-APERTURA.md; dirimen C-4). */
const SIGNED_SEALS: Record<string, string> = {
  "1": "c2f373eeafcd3cfe5c5c824c8704168d79a71646584db41324b58c3349121e51",
  "2": "34fffaf467004c9293fe885ce4c5be7cbcd2c46f392f4045b3177c12a738098d",
  "3": "7654bb0042118ee259555cdfcee138919110dd7e86990b863e799bb2e07c9b12",
  "4": "bfe8b1ad6cd8a2eaccd9a5c899af4994bc2a90fc1b4c55d13d91a8ebea151d10",
};

function sealOf(set: BlindQuestion[]): string {
  const canonical = JSON.stringify(set.map((q) => [q.id, q.type, q.lang, q.expected, q.query]));
  return createHash("sha256").update(canonical).digest("hex");
}

const SETS: Array<{ version: string; set: BlindQuestion[] }> = [
  { version: BLIND_SET_VERSION, set: BLIND_SET },
  { version: BLIND_SET_2_VERSION, set: BLIND_SET_2 },
  { version: BLIND_SET_3_VERSION, set: BLIND_SET_3 },
  { version: BLIND_SET_4_VERSION, set: BLIND_SET_4 },
];

let totalHits = 0;
let totalQuestions = 0;
let failed = false;

for (const { version, set } of SETS) {
  const seal = sealOf(set);
  const signed = SIGNED_SEALS[version];
  if (seal !== signed) {
    console.log(`conjunto ${version}: SELLO NO CASA — recalculado ${seal} · firmado ${signed} · la corrida se detiene`);
    failed = true;
    break;
  }
  const rows = set.map(deterministicAnswer);
  const misses = rows.filter((r) => !routeMeetsKey(r));
  const hits = rows.length - misses.length;
  totalHits += hits;
  totalQuestions += rows.length;
  const byType = new Map<string, { hits: number; n: number }>();
  for (const r of rows) {
    const t = byType.get(r.type) ?? { hits: 0, n: 0 };
    t.n++;
    if (routeMeetsKey(r)) t.hits++;
    byType.set(r.type, t);
  }
  const typeSummary = [...byType.entries()].map(([t, v]) => `${t} ${v.hits}/${v.n}`).join(" · ");
  console.log(`conjunto ${version}: sello ${seal.slice(0, 12)}… OK · ${hits}/${rows.length} contra la clave (${typeSummary})`);
  for (const m of misses) {
    console.log(`  MISS ${m.id} [${m.type}/${m.lang}] esperado=${m.expected} ruta=${m.route}${m.kind ? ` kind=${m.kind}` : ""} :: ${m.query}`);
  }
  if (misses.length > 0) failed = true;
}

if (!failed) {
  console.log(`CORRIDA CIEGA A: ${totalHits}/${totalQuestions} contra la clave`);
  if (totalHits !== 96 || totalQuestions !== 96) failed = true;
}

process.exit(failed ? 1 : 0);
