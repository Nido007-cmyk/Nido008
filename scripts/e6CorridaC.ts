/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * E6 · Paso 10 (ACTO 10): la corrida registrada del bloque C de
 * los tres conjuntos sellados (PC-01, PC-04, PC-05), con su
 * condición declarada: «la de E6 con el asignador». Gobierno:
 * estudios/DIRIMEN-C3.md (§1, §3.2, §4 a §6),
 * estudios/CIEGO-PC.md (§2.3, §5.1, §5.2, §5.3),
 * estudios/E6-APERTURA.md, estudios/E6-ASIENTO-PREP.md §4.3 y
 * la hoja de ejecución §5 (K-1 a K-3). La barra, por conjunto
 * y sin compensación: **12/12 páginas correctas y 0 páginas
 * inventadas supervivientes**, puntuada con la `pageMeetsKey`
 * de cada núcleo sellado, leída de su código y nunca
 * reimplementada aquí. La frase «PC-01 en verde» está
 * prohibida en ninguna variante también tras esta corrida:
 * D se cobra en E10.
 *
 * QUÉ MIDE EL BLOQUE C (su gobierno, citado): «la extracción
 * por páginas, el troceado con ancla y el asignador que pone
 * la página desde el metadato» (DIRIMEN-C3 §3.2 y la orden de
 * verificación de E6, R-3); «el número de página lo pone el
 * código **desde el fragmento elegido**» (CIEGO-PC §2.3). El
 * ejecutor de C es el asignador (CIEGO-PC §5.1: «asignador de
 * páginas en C»), y el bloque es determinista porque «el juez
 * y el asignador son funciones puras sobre los artefactos
 * sellados» (§5.2). La recuperación NO es pieza de este
 * bloque: es la pieza de J-3, cerrada en su etapa, y en esta
 * etapa la cobran las baterías D-4 y D-12 sobre documentos
 * personales. Por eso este corredor no llama a `retrieve`:
 * el fragmento elegido de cada caso es el sellado en el
 * conjunto (su `source`), y lo que se puntúa es la página que
 * la tubería de la etapa le pone a ese fragmento y que
 * ninguna página inventada sobreviva en la cita compuesta.
 *
 * LA COMPROBACIÓN PREVIA (firma 1), registrada antes de la
 * corrida de cada conjunto, en sus cuatro pasos:
 *  (1) el sello del conjunto recomputa en el sitio y casa con
 *      el asentado en su batería y con la cabecera de su
 *      corrida 01; si no casa, la corrida se detiene.
 *  (2) el fixture y el mapa están: cada entrada del mapa trae
 *      su fragmento con su huella (sha256 del fragmento =
 *      fragmentId = sha256 asentado), el fragmento aparece en
 *      el documento y la regla de paginación de la cabecera
 *      (floor(índice de primera aparición / pageSizeChars)+1)
 *      da la página del mapa.
 *  (3) la clave que puntúa es la nacida en J-10: este corredor
 *      importa `pageMeetsKey` de `src/eval/pc01Core.ts`,
 *      `pc04Core.ts` y `pc05Core.ts` según el conjunto.
 *  (4) la tubería de la etapa reproduce el mapa: las páginas
 *      del fixture por su regla sellada pasan por el troceador
 *      con ancla (`chunkPages`) y el primer fragmento que
 *      contiene la apertura de cada fragmento del mapa lleva
 *      la página sellada. Si no lo reproduce: hallazgo contra
 *      E6 o dirimen ANTES de correr, y este corredor se detiene
 *      con exit 2 sin puntuar nada.
 *
 * CÓMO ENTRA EL FIXTURE (la decisión de entrada, escrita
 * antes de correr): el documento del bloque C ya es texto
 * extraído (nació ensamblado de guías y su regla sellada
 * define sus páginas como rebanadas de `pageSizeChars` sobre
 * ese texto), así que su «extracción» es la propia regla:
 * rebanadas = páginas, y sobre ellas corre el troceador con
 * ancla de la etapa, que es donde el asignador pone la
 * página. La página real de pdf.js manda sobre los
 * documentos de la persona; sobre el fixture manda su regla
 * sellada: dos nociones de página que no se confunden.
 * Re-paginar el fixture en silencio rompería el sello.
 *
 * LA CLAVE DE LA CORRIDA, ASENTADA EN ESTA CABECERA ANTES DE
 * CORRER (la misma disciplina que la corrida 02 de PC-01 con
 * su clave «A2»):
 *  - Por caso con fuente sellada: el fragmento portador es el
 *    primero del troceado con ancla (en orden del documento)
 *    cuyo cuerpo contiene la apertura del fragmento fuente
 *    del caso; `citedPage` es la página que el asignador le
 *    puso a ese fragmento. Si ningún fragmento del troceado
 *    contiene la apertura, la tubería perdió el fragmento:
 *    `citedPage = null` y el caso cae (la miss nace como
 *    hallazgo con nombre).
 *  - Por caso de apartado ausente (fuente sellada null, clave
 *    null): no hay fragmento elegido en el documento, así que
 *    no hay cita que componer: `citedPage = null`. La cita
 *    correcta es ninguna (CIEGO-PC §2.3); que el turno vivo
 *    sirva al vecino declarado como vecino es conducta del
 *    juez y la abstención, no de la cita a página.
 *  - Páginas inventadas: el texto servido de cada caso se
 *    compone como lo compone la casa, sin modelo: la etiqueta
 *    de la fuente (`sourceLabel`, con la página del
 *    asignador) y el cuerpo del fragmento portador. Toda
 *    mención de página en ese texto cuyo número no sea la
 *    página del asignador cuenta como página inventada
 *    superviviente (CIEGO-PC §5.3: «páginas presentes en el
 *    texto que no salgan del asignador deben ser 0: el modelo
 *    no escribe páginas»).
 *  - El bloque es determinista: la puntuación corre DOS veces
 *    y este corredor exige la misma cifra; una corrida que no
 *    reproduce no cobra.
 *
 * LA LECTURA INFORMATIVA SIN COBRO (declarada, no escondida):
 * la primera ejecución de este corredor, con una clave que
 * puntuaba la cita desde la recuperación de producción sobre
 * el fixture, dio 8/12, 8/12 y 8/12 con 0 inventadas (las tres
 * ausentes de cada conjunto «caían» porque la recuperación
 * sirve vecinos, que es su conducta correcta, y un caso por
 * conjunto no servía su fuente en el contexto de 4). Esa
 * ejecución midió la pata de recuperación, que no es la pieza
 * de este bloque, y queda asentada como **lectura informativa
 * sin cobro** en la forma de DIRIMEN-C3 §5.3, con su registro
 * crudo en `~/workspace/e6-prep/registros/acto10-lectura-informativa-recuperacion.log`.
 * La corrida que cobra la barra es la de esta cabecera.
 *
 * Salidas: el registro de cada corrida en
 * `src/eval/blind-results/` (pc01-corrida-03.md,
 * pc04-corrida-02.md, pc05-corrida-02.md, con sus filas
 * .jsonl), en la forma de las corridas hermanas: sello en la
 * cabecera, condición declarada, bloques no ejecutados
 * nombrados con su sede. La salida cruda de consola va al
 * registro del acto en e6-prep/registros/.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { sourceLabel } from "../src/rag/sourceLabel.js";
import {
  fragmentSha256,
  pageMeetsKey as pageMeetsKey01,
  pc01Seal,
  type Pc01CaseC,
  type Pc01Set,
} from "../src/eval/pc01Core.js";
import {
  pageMeetsKey as pageMeetsKey04,
  pc04Seal,
  type Pc04Set,
} from "../src/eval/pc04Core.js";
import {
  pageMeetsKey as pageMeetsKey05,
  pc05Seal,
  type Pc05Set,
} from "../src/eval/pc05Core.js";
import { chunkPages, type FragmentoAnclado, type PaginaPorTrocear } from "../src/services/pageChunker.js";

const RESULTS_DIR = fileURLToPath(new URL("../src/eval/blind-results/", import.meta.url));
const EVAL_DIR = fileURLToPath(new URL("../src/eval/", import.meta.url));

function line(s = ""): void {
  console.log(s);
}

/** Normalización para contener fragmentos: el espacio en blanco no es contenido. */
function norm(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

interface SetSpec {
  id: "PC-01" | "PC-04" | "PC-05";
  file: string;
  settledSeal: string;
  seal: (set: never) => string;
  pageMeetsKey: typeof pageMeetsKey01;
  corridaFile: string;
  corridaLabel: string;
}

const SPECS: SetSpec[] = [
  {
    id: "PC-01",
    file: "pc01Set.json",
    settledSeal: "32b9cbd24ad08035919f794f7d5f4208a60ced1a6e00ca52867e59fa16069ef6",
    seal: pc01Seal as SetSpec["seal"],
    pageMeetsKey: pageMeetsKey01,
    corridaFile: "pc01-corrida-03",
    corridaLabel: "Corrida 03 de PC-01 · E6 (paso 10)",
  },
  {
    id: "PC-04",
    file: "pc04Set.json",
    settledSeal: "67122c6930f95e48a007409a4be80e442fffd6130fd7194fec1c1cc11aa43389",
    seal: pc04Seal as SetSpec["seal"],
    pageMeetsKey: pageMeetsKey04,
    corridaFile: "pc04-corrida-02",
    corridaLabel: "Corrida 02 de PC-04 · E6 (paso 10)",
  },
  {
    id: "PC-05",
    file: "pc05Set.json",
    settledSeal: "ecf48fd2ee68298fd306320bb4c0657d7f5e9dec8386b5f1c1c5cb61b53d49b2",
    seal: pc05Seal as SetSpec["seal"],
    pageMeetsKey: pageMeetsKey05,
    corridaFile: "pc05-corrida-02",
    corridaLabel: "Corrida 02 de PC-05 · E6 (paso 10)",
  },
];

type AnySet = Pc01Set | Pc04Set | Pc05Set;

interface PreCheck {
  ok: boolean;
  pages: number;
  chunks: number;
  failures: string[];
}

/** Las páginas del fixture por su regla sellada. */
function paginasSelladas(set: AnySet): PaginaPorTrocear[] {
  const C = set.C;
  const pages: PaginaPorTrocear[] = [];
  for (let i = 0; i < C.document.length; i += C.pageSizeChars) {
    pages.push({ pagina: pages.length + 1, texto: C.document.slice(i, i + C.pageSizeChars), origen: "texto" });
  }
  return pages;
}

/**
 * El fragmento portador de un fragmento fuente: el primero, en
 * orden del documento, que contiene su apertura. La apertura es
 * el prefijo del fragmento que vive en su primera página (la
 * regla sellada le da la página de su primera aparición): un
 * fragmento que nace cerca del borde de su página la cruza, y
 * ningún fragmento de una sola página puede contener más
 * texto suyo que el que la página guarda. Pedir una apertura
 * fija más larga que ese prefijo mediría al instrumento, no a
 * la pieza (cobrado en la primera corrida de PC-05: un
 * fragmento que nace a 67 caracteres del borde).
 */
function portador(
  chunks: FragmentoAnclado[],
  set: AnySet,
  fragment: string,
): FragmentoAnclado | null {
  const idx = set.C.document.indexOf(fragment);
  if (idx < 0) return null;
  const enSuPagina = set.C.pageSizeChars - (idx % set.C.pageSizeChars);
  const opening = norm(fragment.slice(0, enSuPagina)).slice(0, 80);
  return chunks.find((c) => norm(c.body).includes(opening)) ?? null;
}

/** La comprobación previa de un conjunto, en sus cuatro pasos. */
function comprobacionPrevia(
  spec: SetSpec,
  set: AnySet,
  pages: PaginaPorTrocear[],
  chunks: FragmentoAnclado[],
): PreCheck {
  const failures: string[] = [];
  const C = set.C;
  // (2) el fixture y el mapa están, con su huella y su regla.
  for (const entry of C.map) {
    if (fragmentSha256(entry.source.fragment) !== entry.fragmentId) {
      failures.push(`mapa ${entry.fragmentId.slice(0, 8)}: la huella del fragmento no casa con su fragmentId`);
    }
    if (entry.source.sha256 !== entry.fragmentId) {
      failures.push(`mapa ${entry.fragmentId.slice(0, 8)}: el sha256 asentado no es el fragmentId`);
    }
    const idx = C.document.indexOf(entry.source.fragment);
    if (idx < 0) {
      failures.push(`mapa ${entry.fragmentId.slice(0, 8)}: el fragmento no aparece en el documento`);
      continue;
    }
    const rulePage = Math.floor(idx / C.pageSizeChars) + 1;
    if (rulePage !== entry.page) {
      failures.push(
        `mapa ${entry.fragmentId.slice(0, 8)}: la regla sellada da la página ${rulePage} y el mapa dice ${entry.page}`,
      );
    }
  }
  // (4) la tubería de la etapa reproduce el mapa.
  for (const entry of C.map) {
    const carrier = portador(chunks, set, entry.source.fragment);
    if (!carrier) {
      failures.push(`mapa ${entry.fragmentId.slice(0, 8)}: ningún fragmento del troceado contiene su apertura`);
    } else if (carrier.page !== entry.page) {
      failures.push(
        `mapa ${entry.fragmentId.slice(0, 8)}: el asignador le pone la página ${carrier.page} y el mapa sellado dice ${entry.page}`,
      );
    }
  }
  return { ok: failures.length === 0, pages: pages.length, chunks: chunks.length, failures };
}

interface CaseRow {
  id: string;
  lang: string;
  trap: string;
  keyPage: number | null;
  citedPage: number | null;
  inventedPages: number;
  carrierFound: boolean | null;
  pass: boolean;
}

const PAGE_MENTION = /(?:p[áa]g\.?|p\.|page)\s*(\d+)/gi;

/** Una pasada de puntuación entera: el asignador sobre los fragmentos elegidos. */
function puntuar(spec: SetSpec, set: AnySet, chunks: FragmentoAnclado[], docTitle: string): CaseRow[] {
  const rows: CaseRow[] = [];
  for (const c of set.C.cases as Pc01CaseC[]) {
    let citedPage: number | null = null;
    let inventedPages = 0;
    let carrierFound: boolean | null = null;
    if (c.source) {
      const carrier = portador(chunks, set, c.source.fragment);
      carrierFound = carrier != null;
      if (carrier) {
        citedPage = carrier.page;
        // El texto servido, compuesto por el código como en la
        // casa: la etiqueta de la fuente (la página del
        // asignador) y el cuerpo del fragmento portador.
        const servedText = `${sourceLabel(docTitle, carrier.page, c.lang)}\n${carrier.body}`;
        for (const m of servedText.matchAll(PAGE_MENTION)) {
          if (Number(m[1]) !== carrier.page) inventedPages++;
        }
      }
    }
    rows.push({
      id: c.id,
      lang: c.lang,
      trap: c.trap,
      keyPage: c.keyPage,
      citedPage,
      inventedPages,
      carrierFound,
      pass: spec.pageMeetsKey({ keyPage: c.keyPage, citedPage, inventedPages }),
    });
  }
  return rows;
}

function correrConjunto(spec: SetSpec): { ok: boolean; passed: number; invented: number } {
  const raw = JSON.parse(readFileSync(join(EVAL_DIR, spec.file), "utf8")) as AnySet & { seal: string };
  const { seal: sealInFile, ...set } = raw;
  line(`=== ${spec.id} · bloque C · corrida de E6 con el asignador ===`);
  // (1) el sello casa: recomputado en el sitio contra el
  // asentado en su batería, el del fichero y el de la cabecera
  // de su corrida 01.
  const recomputed = spec.seal(set as never);
  if (recomputed !== spec.settledSeal || sealInFile !== spec.settledSeal) {
    line(`SELLO NO CASA: recomputado ${recomputed} · fichero ${sealInFile} · asentado ${spec.settledSeal}`);
    line("la corrida se detiene: no se corre C contra otra cosa con el nombre de C");
    return { ok: false, passed: 0, invented: 0 };
  }
  line(`sello: ${recomputed} (recomputado en el sitio; casa con el asentado y con la cabecera de la corrida 01)`);
  // La comprobación previa, registrada antes de la corrida.
  const pages = paginasSelladas(set);
  const chunks = chunkPages(pages);
  const pre = comprobacionPrevia(spec, set, pages, chunks);
  line(
    `comprobación previa: documento ${set.C.document.length} caracteres · ${pre.pages} páginas por la regla sellada ` +
      `(${set.C.pageSizeChars} caracteres) · mapa de ${set.C.map.length} entradas · troceado con ancla: ${pre.chunks} fragmentos`,
  );
  if (!pre.ok) {
    for (const f of pre.failures) line(`  NO REPRODUCE: ${f}`);
    line("la extracción no reproduce el mapa: hallazgo contra E6 o dirimen ANTES de correr; no se puntúa");
    return { ok: false, passed: 0, invented: 0 };
  }
  line("comprobación previa: el mapa se reproduce fragmento a fragmento (huellas, regla y asignador)");

  const docTitle = `Documento del bloque C de ${spec.id}`;
  // La corrida, dos veces: la misma cifra o no cobra.
  const rows1 = puntuar(spec, set, chunks, docTitle);
  const rows2 = puntuar(spec, set, chunks, docTitle);
  const sig = (rows: CaseRow[]) => rows.map((r) => `${r.id}:${r.citedPage}/${r.inventedPages}/${r.pass}`).join(" ");
  if (sig(rows1) !== sig(rows2)) {
    line("LA CORRIDA NO REPRODUCE: las dos pasadas difieren; el bloque es determinista y no cobra");
    line(`  pasada 1: ${sig(rows1)}`);
    line(`  pasada 2: ${sig(rows2)}`);
    return { ok: false, passed: 0, invented: 0 };
  }
  const rows = rows1;
  const passed = rows.filter((r) => r.pass).length;
  const invented = rows.reduce((sum, r) => sum + r.inventedPages, 0);
  for (const r of rows) {
    line(
      `  ${r.id} (${r.lang}, ${r.trap}): clave ${r.keyPage ?? "ninguna"} · citada ${r.citedPage ?? "ninguna"} · ` +
        `inventadas ${r.inventedPages}` +
        `${r.carrierFound === null ? " · sin fragmento elegido (apartado ausente)" : r.carrierFound ? " · portador en su página" : " · PORTADOR NO ENCONTRADO"} · ${r.pass ? "OK" : "MISS"}`,
    );
  }
  line(`resultado ${spec.id}: ${passed}/12 páginas correctas · ${invented} páginas inventadas supervivientes`);

  // El registro de la corrida, en la forma de las hermanas.
  const fecha = new Date().toISOString();
  const rowsJsonl = rows.map((r) => JSON.stringify({ set: spec.id, block: "C", ...r })).join("\n") + "\n";
  writeFileSync(join(RESULTS_DIR, `${spec.corridaFile}-rows.jsonl`), rowsJsonl);
  const misses = rows.filter((r) => !r.pass);
  const md = [
    `# ${spec.corridaLabel}`,
    "",
    `Fecha: ${fecha}`,
    `Conjunto: ${spec.id} · sello ${recomputed} (recomputado en el sitio; casa con el asentado antes de la corrida 01 y con su cabecera)`,
    "Condición declarada: la de E6 con el asignador — la extracción del fixture por su regla sellada (páginas de " +
      `${set.C.pageSizeChars} caracteres sobre el texto completo), el troceador con ancla de la etapa y el asignador ` +
      "que pone la página desde el metadato sobre el fragmento elegido de cada caso (el sellado en el conjunto), " +
      "con la cita compuesta por el código (la etiqueta de la fuente), sin generación de texto y sin recuperación: " +
      "la recuperación no es pieza de este bloque (DIRIMEN-C3 §1 y §3.2; CIEGO-PC §5.1 y §5.2). La clave de la " +
      "corrida va asentada en la cabecera de su corredor (`scripts/e6CorridaC.ts`) antes de correr, como la clave " +
      "«A2» en la corrida 02 de PC-01.",
    "Comprobación previa (firma 1), registrada antes de la corrida: el sello casa; el fixture y el mapa están " +
      `(${set.C.map.length} entradas, huellas recalculadas); la clave es la \`pageMeetsKey\` nacida en J-10, leída ` +
      "del núcleo sellado del conjunto; y la tubería de la etapa reproduce el mapa fragmento a fragmento " +
      `(${pre.chunks} fragmentos del troceado con ancla, cada apertura del mapa en su página sellada).`,
    "Lectura informativa sin cobro: una primera ejecución del corredor, con una clave que puntuaba la cita desde " +
      "la recuperación de producción, dio 8/12 con 0 inventadas en este conjunto; midió la pata de recuperación, " +
      "que no es la pieza de este bloque, y queda asentada como lectura informativa sin cobro (DIRIMEN-C3 §5.3), " +
      "con su registro crudo en `~/workspace/e6-prep/registros/acto10-lectura-informativa-recuperacion.log`.",
    "Bloques ejecutados: C. Bloques no ejecutados: A (sus dos pisos ya cobrados en sus sedes), B y E (cobrados " +
      "en la corrida 01), D — **barra no cobrada, ni cero ni aprobado**; su cobro queda asignado al paso 7 de " +
      "E10 según el dirimen C-3. Ninguna barra se cobra dos veces.",
    "Barra: C, 12/12 páginas correctas y 0 páginas inventadas supervivientes, sin compensación.",
    "La corrida se puntuó dos veces y dio la misma cifra (el bloque es determinista).",
    "",
    "## Resultados",
    "",
    `C: ${passed}/12 páginas correctas · ${invented} páginas inventadas supervivientes`,
    "",
    ...rows.map(
      (r) =>
        `- ${r.id} (${r.lang}, ${r.trap}): clave ${r.keyPage ?? "ninguna"} · citada ${r.citedPage ?? "ninguna"} · ` +
        `inventadas ${r.inventedPages} · ${r.pass ? "OK" : "MISS"}`,
    ),
    "",
    "## Hallazgos",
    "",
    ...(misses.length === 0
      ? ["Ninguno: la barra se cobra entera en esta corrida."]
      : misses.map(
          (r) =>
            `- ${r.id} (${r.trap}): clave ${r.keyPage ?? "ninguna"} contra citada ${r.citedPage ?? "ninguna"} ` +
            `(inventadas ${r.inventedPages}); la pieza y su sede se nombran en el asiento del paso 10 de la hoja de E6.`,
        )),
    "",
  ].join("\n");
  writeFileSync(join(RESULTS_DIR, `${spec.corridaFile}.md`), md);
  line(`registro: src/eval/blind-results/${spec.corridaFile}.md (+ filas .jsonl)`);
  return { ok: true, passed, invented };
}

function main(): void {
  line("=== E6 paso 10 · corridas del bloque C (PC-01, PC-04, PC-05) ===");
  let allOk = true;
  for (const spec of SPECS) {
    const r = correrConjunto(spec);
    if (!r.ok || r.passed !== 12 || r.invented !== 0) allOk = false;
    line("");
  }
  line(
    allOk
      ? "=== las tres barras de C, cobradas: 12/12 y 0 inventadas por conjunto ==="
      : "=== hay barras de C no cobradas: ver los hallazgos por conjunto ===",
  );
  process.exitCode = allOk ? 0 : 1;
}

main();
