/**
 * Paso 6 de E5 (PAQUETES-ETAPA.md §5.5 y §4.1 de
 * E5-PREPARACION-EJECUCION.md): la consulta de control contra el
 * Esencial e5 instalado por la puerta de E5, por las dos vías del
 * lector heredado de J-3, y la medición O-05.2 sobre el Vital real.
 *
 * Qué corre aquí, sin ningún módulo sustituido y sin LLM:
 *  - El banco de control de la casa para el Esencial
 *    (knowledge-packs/nido-esencial/retrieval-checks.json, 202 casos,
 *    y first-aid-checks.json, 38 casos, del árbol del móvil): cada
 *    pregunta se incrusta con el e5 real y corre por searchPacks, y
 *    se registra en tres formas que no se compensan: la vía
 *    semántica sola (la guía esperada entre las 3 primeras fuentes
 *    del paquete), la vía léxica sola (la guía esperada entre sus
 *    resultados) y la unión de las dos vías (el lector sirviendo la
 *    guía por cualquiera de sus rutas, que es como la app compone).
 *    Como contraste independiente se mide además la forma del check
 *    del móvil (scripts/check-pack-retrieval.mjs): el ranking crudo
 *    por coseno sobre todos los trozos, sin pisos, con la guía
 *    esperada en el top 3.
 *  - Tres preguntas sin respuesta en el Esencial: ninguna de las dos
 *    vías puede arrastrar fuentes falsas de ese paquete (los suelos
 *    y la distintividad del lector son la puerta).
 *  - La guía entera por readPackGuide y la tabla de hechos por
 *    loadAllPackFacts, por el mismo lector.
 *  - Las sondas de forma H-1 (de AUDITORIA-J2-SUPERFICIE.md, cobro
 *    firmado en E5-PREPARACION-EJECUCION.md §3.3.2) contra la vía
 *    completa de paquetes: ninguna firma que anuncia promesa la
 *    incumple en la llamada, y un fallo de la pieza llega como
 *    rechazo alcanzable, nunca como excepción síncrona.
 *  - La regresión viva de J3S-1 y J3S-2 (§6 de
 *    E5-PASOS67-APERTURA-PREP.md) sobre una copia desechable del
 *    sitio, sin mutar el pack instalado vivo: la sustitución del
 *    mismo tamaño gana solo el residuo acreditado de la forma (b)
 *    de J3S-1, y la clave con escape de rutas no sirve ningún
 *    fichero de fuera del directorio de datos (J3S-2).
 *  - O-05.2: el Vital e5 (wiki-vital5-e5, ~163 MB) se descarga
 *    verificado por la vía del paso 5 si falta en el sitio, se
 *    contrasta su huella contra el pin del catálogo, y se mide la
 *    vía vectorial completa sobre él (tiempo por pregunta y memoria
 *    de esta máquina), que es lo que la partida O-05.2 pide.
 *
 * No es un caso de la suite: es la corrida nombrada del paso 6.
 * Sale con exit 0 solo si su vara entera se cumple; las tasas del
 * banco se registran siempre, caiga quien caiga.
 *
 * Con el DIRIMEN-PASO6-CONSULTA (2026-11-17, §4.3.6), la vara de
 * la consulta quedó re-expresada en la forma del lector: la
 * puerta es la unión de las dos vías con el suelo del 90 % por
 * banco, y el ranking crudo con la vara de la fuente por banco
 * (0,9 en retrieval-checks y 1,0 en first-aid-checks, las de su
 * CI); las tasas por vía se registran siempre como medición
 * diagnóstica de las puertas selladas, sin vara. La forma por
 * vías como puerta queda como registro histórico en el asiento
 * de parada del paso, superada por el dirimen.
 */
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { setPacksDataDir } from "../src/models/dataDir.js";
import { PACK_CATALOG } from "../src/models/packCatalog.js";
import { packFileState } from "../src/models/packTrust.js";
import { embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import {
  MULTILINGUAL_E5_SMALL_PROFILE,
  packSemanticFloor,
} from "../src/rag/embeddingProfile.js";
import {
  answerFromPackFacts,
  closeAllPacks,
  closePack,
  knowledgePacks,
  listPackGuides,
  loadAllPackFacts,
  packCountryNames,
  prepareVectorIndexes,
  readPackGuide,
  readPackSource,
  searchPacks,
} from "../src/rag/packs.js";
import { guideTitleOf } from "../src/rag/packSource.js";
import { downloadPack } from "../src/services/packDownloader.js";

const SITE = join(homedir(), "workspace", "nido-desktop-e5-prueba");
const MOBILE_PACK_SRC = join(
  homedir(),
  "workspace",
  "nido-01108-cadena",
  "tree",
  "knowledge-packs",
  "nido-esencial"
);
const E5_FILE = "multilingual-e5-small-q8_0.gguf";
const E5_SHA =
  "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const ESENCIAL = "nido-esencial-e5";
const VITAL = "wiki-vital5-e5";

const fallos: string[] = [];
function check(nombre: string, ok: boolean, detalle = ""): void {
  console.log(`${ok ? "OK  " : "FALLO"} ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  if (!ok) fallos.push(nombre);
}

interface CasoControl {
  lang: string;
  q: string;
  expect: string;
}

const cosenoCrudo = (a: Float32Array, b: Float32Array): number => {
  let d = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    d += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return d / Math.sqrt(na * nb);
};

async function main(): Promise<void> {
  setPacksDataDir(SITE);
  setEmbeddingModelsDir(join(SITE, "models"));
  await embeddingEngine.load(E5_FILE);
  const servedSha = embeddingEngine.loadedModelSha256;
  check("huella servida del e5", servedSha === E5_SHA, servedSha ?? "null");

  const packs = await knowledgePacks();
  const ids = packs.map((p) => p.id);
  check(
    "el Esencial instalado se lee por knowledgePacks",
    ids.includes(ESENCIAL),
    ids.join(", ")
  );

  // Ranking crudo (la forma del check del móvil), sobre el fichero
  // instalado: se lee una vez y se reutiliza para los dos bancos.
  const dbCruda = new DatabaseSync(join(SITE, "corpus", "nido-esencial-e5.sqlite"), {
    readOnly: true,
  });
  const filasCrudas = (
    dbCruda.prepare("SELECT title, scale, vec FROM chunks").all() as Array<{
      title: string;
      scale: number;
      vec: Uint8Array;
    }>
  ).map((r) => ({
    title: r.title,
    v: Float32Array.from(
      new Int8Array(r.vec.buffer, r.vec.byteOffset, r.vec.byteLength),
      (x) => x * r.scale
    ),
  }));
  dbCruda.close();
  console.log(`ranking crudo: ${filasCrudas.length} trozos del Esencial instalado`);

  // ---------- Banco de control del Esencial, por las dos vías ----------
  const bancos: Array<{ nombre: string; varaCrudo: number; casos: CasoControl[] }> = [
    {
      nombre: "retrieval-checks",
      varaCrudo: 0.9,
      casos: JSON.parse(
        readFileSync(join(MOBILE_PACK_SRC, "retrieval-checks.json"), "utf8")
      ) as CasoControl[],
    },
    {
      nombre: "first-aid-checks",
      varaCrudo: 1.0,
      casos: JSON.parse(
        readFileSync(join(MOBILE_PACK_SRC, "first-aid-checks.json"), "utf8")
      ) as CasoControl[],
    },
  ];
  for (const banco of bancos) {
    const casos = banco.casos;
    let semOk = 0;
    let lexOk = 0;
    let unionOk = 0;
    let crudoOk = 0;
    const missesUnion: string[] = [];
    for (const c of casos) {
      const { vector } = await embeddingEngine.embedQueryTagged(c.q);
      const r = await searchPacks(c.q, vector, 6);
      const es = (cid: string) => cid.startsWith(`pack:${ESENCIAL}:`);
      const sem = r.semantic.filter((ch) => es(ch.chunkId));
      const lex = r.lexical.filter((ch) => es(ch.chunkId));
      const semHit = sem
        .slice(0, 3)
        .some((ch) => guideTitleOf(ch.title).startsWith(c.expect));
      const lexHit = lex.some((ch) =>
        guideTitleOf(ch.title).startsWith(c.expect)
      );
      if (semHit) semOk++;
      if (lexHit) lexOk++;
      if (semHit || lexHit) unionOk++;
      else
        missesUnion.push(
          `[${c.lang}] «${c.q}» espera «${c.expect}»: semántica (${sem
            .slice(0, 3)
            .map((ch) => guideTitleOf(ch.title))
            .join(" | ") || "sin resultados"}), léxica (${lex
            .slice(0, 3)
            .map((ch) => guideTitleOf(ch.title))
            .join(" | ") || "sin resultados"})`
        );
      const topCrudo = filasCrudas
        .map((f) => ({ title: f.title, s: cosenoCrudo(vector, f.v) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, 3);
      if (topCrudo.some((t) => guideTitleOf(t.title).startsWith(c.expect)))
        crudoOk++;
    }
    const pct = (n: number) => `${((n / casos.length) * 100).toFixed(1)} %`;
    console.log(
      `${banco.nombre}: ${casos.length} casos · semántica ${semOk}/${casos.length} (${pct(semOk)}) · léxica ${lexOk}/${casos.length} (${pct(lexOk)}) · unión ${unionOk}/${casos.length} (${pct(unionOk)}) · ranking crudo ${crudoOk}/${casos.length} (${pct(crudoOk)})`
    );
    for (const m of missesUnion) console.log(`  sin servir por ninguna vía: ${m}`);
    // Registro diagnóstico sin vara (DIRIMEN-PASO6-CONSULTA
    // §4.3.6): las tasas por vía son la evidencia de que las
    // puertas selladas de cada vía trabajan; su sitio es el
    // registro, no la puerta.
    console.log(
      `${banco.nombre}: registro diagnóstico por vía, sin vara — semántica ${semOk}/${casos.length} (${pct(semOk)}), léxica ${lexOk}/${casos.length} (${pct(lexOk)})`
    );
    check(
      `${banco.nombre}: el lector sirve la guía esperada (unión de vías) al 90 %`,
      unionOk / casos.length >= 0.9,
      pct(unionOk)
    );
    check(
      `${banco.nombre}: el ranking crudo (forma del check del móvil) cobra la vara de la fuente por banco (${banco.varaCrudo})`,
      crudoOk / casos.length >= banco.varaCrudo,
      pct(crudoOk)
    );
  }

  // ---------- Preguntas sin respuesta: sin fuentes falsas ----------
  const sinRespuesta = [
    "Como cambio la llanta de un carro",
    "¿Quién ganó el mundial de fútbol de 2022?",
    "receta de pastel de chocolate paso a paso",
  ];
  for (const q of sinRespuesta) {
    const { vector } = await embeddingEngine.embedQueryTagged(q);
    const r = await searchPacks(q, vector, 6);
    const es = (cid: string) => cid.startsWith(`pack:${ESENCIAL}:`);
    const falsas = [...r.semantic, ...r.lexical].filter((ch) => es(ch.chunkId));
    check(
      `sin respuesta en el Esencial: «${q}»`,
      falsas.length === 0,
      falsas.length
        ? falsas.map((ch) => `${ch.chunkId} (${ch.score.toFixed(2)})`).join(", ")
        : "ninguna fuente del Esencial"
    );
  }

  // ---------- Guía entera y tabla de hechos por el mismo lector ----------
  const guias = await listPackGuides(ESENCIAL);
  check(
    "listPackGuides del Esencial",
    guias.length === 174,
    `${guias.length} guías (58 por idioma × 3)`
  );
  const entrada63 = guias.find(
    (g) => g.title === "Atragantamiento en adultos, niños y bebés" && g.lang === "es"
  );
  const guia63 = entrada63 ? await readPackGuide(ESENCIAL, entrada63.id) : null;
  check(
    "readPackGuide sirve la guía 63 entera",
    guia63 !== null &&
      guia63.title === "Atragantamiento en adultos, niños y bebés" &&
      guia63.body.length > 1000,
    guia63 ? `${guia63.body.length} caracteres, id de guía ${entrada63?.id}` : "null"
  );
  const hechos = await loadAllPackFacts();
  console.log(
    `loadAllPackFacts: ${hechos.regions.length} regiones, ${hechos.facts.length} hechos`
  );
  check(
    "loadAllPackFacts devuelve la tabla del Local instalado",
    hechos.facts.length > 0,
    `${hechos.facts.length} hechos`
  );
  const paises = await packCountryNames("es");
  check(
    "packCountryNames responde en español",
    paises.length > 0,
    `${paises.length} nombres`
  );
  const hecho = await answerFromPackFacts(
    "¿qué número marco en una emergencia en España?",
    "es"
  );
  check(
    "answerFromPackFacts compone la respuesta de España desde la tabla",
    hecho !== null,
    hecho ? `${hecho.title}: ${hecho.text.slice(0, 80)}` : "null"
  );

  // ---------- Sondas de forma H-1 contra la vía completa ----------
  let syncThrow = "";
  let promesa: Promise<void> | null = null;
  try {
    promesa = closeAllPacks();
  } catch (e) {
    syncThrow = e instanceof Error ? e.message : String(e);
  }
  check(
    "H-1: closeAllPacks() en contexto plano devuelve una promesa, sin excepción síncrona",
    promesa !== null && typeof promesa.then === "function" && syncThrow === "",
    syncThrow || "promesa"
  );
  if (promesa) await promesa;
  let allOk = true;
  try {
    await Promise.all([closeAllPacks()]);
  } catch {
    allOk = false;
  }
  check("H-1: Promise.all([closeAllPacks()]) se construye y resuelve", allOk);

  // Un fallo de la pieza, inducido dos veces (el directorio de datos
  // apuntando a un fichero, y un diario de instalación malformado en
  // un directorio desechable): la superficie real lo absorbe por sus
  // contratos de nunca lanzar y la promesa se asienta resuelta con el
  // valor neutro, sin excepción síncrona en la llamada ni rechazo
  // escapado. Es la forma cobrable de la sonda de rechazo de §3.3.2
  // contra esta pieza: su canal de fallo no es el rechazo, es la
  // absorción documentada función a función, y lo que la sonda
  // prueba es que ningún fallo sale de la llamada como excepción.
  const variantesHostiles: Array<[string, () => Promise<void>]> = [
    [
      "directorio de datos = un fichero",
      async () => {
        setPacksDataDir(join(SITE, "corpus", "nido-esencial-e5.sqlite"));
        await knowledgePacks();
        setPacksDataDir(SITE);
      },
    ],
    [
      "diario de instalación malformado",
      async () => {
        const dir = join(homedir(), "workspace", "e5-paso6-tmp", "sitio-hostil");
        rmSync(dir, { recursive: true, force: true });
        mkdirSync(join(dir, "corpus"), { recursive: true });
        writeFileSync(
          join(dir, "corpus", "pack-install-records.json"),
          "esto no es json {{{"
        );
        setPacksDataDir(dir);
        await knowledgePacks();
        setPacksDataDir(SITE);
        rmSync(dir, { recursive: true, force: true });
      },
    ],
  ];
  for (const [nombre, correr] of variantesHostiles) {
    let lanzo = "";
    try {
      await correr();
    } catch (e) {
      lanzo = e instanceof Error ? e.message : String(e);
    }
    check(
      `H-1: el fallo inducido (${nombre}) no escapa como excepción síncrona ni como rechazo`,
      lanzo === "",
      lanzo || "absorbido por contrato; la promesa se asentó"
    );
  }
  setPacksDataDir(SITE);

  // La composición exacta del llamador (embeddingSwitch.ts:125-128).
  let escape = "";
  const noManejados: string[] = [];
  const onUnhandled = (r: unknown) =>
    noManejados.push(r instanceof Error ? r.message : String(r));
  process.on("unhandledRejection", onUnhandled);
  try {
    await closeAllPacks();
    void prepareVectorIndexes(E5_SHA, MULTILINGUAL_E5_SMALL_PROFILE);
  } catch (e) {
    escape = e instanceof Error ? e.message : String(e);
  }
  await new Promise((r) => setTimeout(r, 250));
  process.off("unhandledRejection", onUnhandled);
  check(
    "H-1: la composición del llamador no deja escapar excepción síncrona ni rechazo sin manejar",
    escape === "" && noManejados.length === 0,
    escape || (noManejados.length ? noManejados.join("; ") : "limpia")
  );

  // La misma vara sobre el resto de firmas que anuncian promesa.
  const sondas: Array<[string, () => unknown]> = [
    ["knowledgePacks", () => knowledgePacks()],
    ["readPackSource", () => readPackSource(`pack:${ESENCIAL}:203`)],
    ["listPackGuides", () => listPackGuides(ESENCIAL)],
    [
      "readPackGuide",
      () => (entrada63 ? readPackGuide(ESENCIAL, entrada63.id) : null),
    ],
    ["closePack", () => closePack(ESENCIAL)],
    ["searchPacks", () => searchPacks("rcp", null, 3)],
    ["loadAllPackFacts", () => loadAllPackFacts()],
    ["packCountryNames", () => packCountryNames("es")],
    [
      "answerFromPackFacts",
      () => answerFromPackFacts("¿qué número marco en una emergencia en España?", "es"),
    ],
    [
      "prepareVectorIndexes",
      () => prepareVectorIndexes(E5_SHA, MULTILINGUAL_E5_SMALL_PROFILE),
    ],
  ];
  for (const [nombre, fn] of sondas) {
    let lanzo = "";
    let valor: unknown = null;
    try {
      valor = fn();
    } catch (e) {
      lanzo = e instanceof Error ? e.message : String(e);
    }
    const esPromesa =
      valor !== null &&
      typeof valor === "object" &&
      typeof (valor as { then?: unknown }).then === "function";
    check(
      `H-1: ${nombre} anuncia promesa y la cumple en la llamada`,
      lanzo === "" && esPromesa,
      lanzo || (esPromesa ? "promesa" : "no devolvió promesa")
    );
    if (esPromesa) await (valor as Promise<unknown>).catch(() => undefined);
  }

  // ---------- Regresión viva J3S-1 / J3S-2 sobre copia desechable ----------
  const copia = join(homedir(), "workspace", "e5-paso6-tmp", "sitio-sondas");
  rmSync(copia, { recursive: true, force: true });
  mkdirSync(join(copia, "corpus"), { recursive: true });
  const esencialEntry = PACK_CATALOG.find((e) => e.id === ESENCIAL);
  if (!esencialEntry) throw new Error("el catálogo no trae nido-esencial-e5");
  const nombreFichero = esencialEntry.filename.split("/").pop() as string;
  copyFileSync(
    join(SITE, esencialEntry.filename),
    join(copia, "corpus", nombreFichero)
  );
  writeFileSync(
    join(copia, "corpus", "pack-install-records.json"),
    JSON.stringify({
      [ESENCIAL]: {
        sizeBytes: esencialEntry.sizeBytes,
        sha256: esencialEntry.sha256,
        mtimeMs: statSync(join(copia, "corpus", nombreFichero)).mtimeMs,
        filename: esencialEntry.filename,
      },
    })
  );
  setPacksDataDir(copia);
  const estadoReal = await packFileState(esencialEntry);
  check(
    "J3S regresión: la copia fiel del Esencial se lee en su estado",
    estadoReal === "current",
    estadoReal
  );
  // J3S-1: sustitución del mismo tamaño bajo el asiento del diario.
  const falso = Buffer.alloc(esencialEntry.sizeBytes, 7);
  writeFileSync(join(copia, "corpus", nombreFichero), falso);
  const estadoFalso = await packFileState(esencialEntry);
  console.log(
    `J3S-1 regresión viva: la sustitución del mismo tamaño se lee «${estadoFalso}» (el residuo acreditado de la forma (b): la vía «current» cobra tamaño; la huella se cobra al escribir y en la vía «outdated»)`
  );
  check(
    "J3S-1 regresión viva: la sustitución no gana más que el residuo acreditado",
    estadoFalso === "current",
    `estado «${estadoFalso}», el de la forma (b) acreditada en el paso 4`
  );
  // J3S-2: una clave con escape de rutas no sirve fichero de fuera.
  const fuera = join(homedir(), "workspace", "e5-paso6-tmp", "fuera.sqlite");
  writeFileSync(fuera, Buffer.alloc(64, 1));
  const entradaEscape = {
    ...esencialEntry,
    id: "escape",
    filename: "../../e5-paso6-tmp/fuera.sqlite",
  };
  const estadoEscape = await packFileState(entradaEscape);
  check(
    "J3S-2 regresión viva: la clave con «../../» no sirve el fichero de fuera",
    estadoEscape === "unusable",
    `estado «${estadoEscape}»: la contención declara el nombre inutilizable (el estado cerrado de la pieza) y ningún byte de fuera se sirve`
  );
  setPacksDataDir(SITE);
  rmSync(copia, { recursive: true, force: true });
  rmSync(fuera, { force: true });

  // ---------- O-05.2: el Vital real, descargado verificado y medido ----------
  const vitalEntry = PACK_CATALOG.find((e) => e.id === VITAL);
  if (!vitalEntry) throw new Error("el catálogo no trae wiki-vital5-e5");
  const vitalPath = join(SITE, vitalEntry.filename);
  if (!existsSync(vitalPath) || statSync(vitalPath).size !== vitalEntry.sizeBytes) {
    console.log(
      `el Vital no está en el sitio con su tamaño de pin: descarga verificada por la vía del paso 5 (${vitalEntry.sizeBytes} B)…`
    );
    const t0 = Date.now();
    const res = await downloadPack(vitalEntry);
    console.log(
      `descarga: ${res.file}, ${res.bytes} B, reanudada desde ${res.resumedFrom} B, en ${((Date.now() - t0) / 1000).toFixed(1)} s`
    );
  }
  const vitalSha = createHash("sha256").update(readFileSync(vitalPath)).digest("hex");
  check(
    "la huella del Vital en el sitio casa con el pin del catálogo",
    vitalSha === vitalEntry.sha256,
    vitalSha
  );
  const packs2 = await knowledgePacks();
  check(
    "el Vital instalado se lee por knowledgePacks",
    packs2.some((p) => p.id === VITAL),
    packs2.map((p) => p.id).join(", ")
  );

  const preguntasVital = [
    "¿Qué es la fotosíntesis?",
    "¿Quién escribió Don Quijote de la Mancha?",
    "¿Cómo funciona la gravedad?",
    "¿Qué fue la Segunda Guerra Mundial?",
    "What is the theory of evolution?",
    "Who painted the Mona Lisa?",
    "How does the water cycle work?",
    "What is DNA?",
    "O que é a fotossíntese?",
    "Quem foi Albert Einstein?",
  ];
  const rss = () => Math.round(process.memoryUsage().rss / 1048576);
  const rssBase = rss();
  // El estado que la app alcanza: la preparación en segundo plano
  // (la composición de embeddingSwitch) corre tras la carga del
  // modelo. Aquí se espera a que termine porque la medición es del
  // estado preparado; su coste se registra como parte de O-05.2.
  const tPrep = performance.now();
  await prepareVectorIndexes(E5_SHA, MULTILINGUAL_E5_SMALL_PROFILE);
  console.log(
    `O-05.2: preparación en segundo plano cobrada en ${((performance.now() - tPrep) / 1000).toFixed(1)} s · RSS ${rss()} MiB (base ${rssBase} MiB)`
  );
  // El ranking crudo del Vital, para explicar cada abstención: una
  // pregunta sin fuentes es conforme si su mejor coseno crudo queda
  // bajo su piso sellado (el de término único o el base, con la
  // distintividad encima); si su top crudo lo supera y aun así no
  // sirve, la vía está rota y esta corrida lo caza.
  const dbVital = new DatabaseSync(vitalPath, { readOnly: true });
  const filasVital = (
    dbVital.prepare("SELECT title, scale, vec FROM chunks").all() as Array<{
      title: string;
      scale: number;
      vec: Uint8Array;
    }>
  ).map((r) => ({
    title: r.title,
    v: Float32Array.from(
      new Int8Array(r.vec.buffer, r.vec.byteOffset, r.vec.byteLength),
      (x) => x * r.scale
    ),
  }));
  dbVital.close();
  const tiempos: number[] = [];
  let conFuente = 0;
  let abstencionesExplicadas = 0;
  for (const [i, q] of preguntasVital.entries()) {
    const { vector } = await embeddingEngine.embedQueryTagged(q);
    const t0 = performance.now();
    const r = await searchPacks(q, vector, 6);
    const ms = performance.now() - t0;
    const vitales = r.semantic.filter((ch) => ch.chunkId.startsWith(`pack:${VITAL}:`));
    tiempos.push(ms);
    if (vitales.length > 0) {
      conFuente++;
      console.log(
        `O-05.2 pregunta ${i + 1}: ${ms.toFixed(0)} ms · ${vitales.length} fuentes del Vital · RSS ${rss()} MiB · «${q}»`
      );
    } else {
      const topCrudo = filasVital
        .map((f) => ({ title: f.title, s: cosenoCrudo(vector, f.v) }))
        .sort((a, b) => b.s - a.s)[0];
      const piso = packSemanticFloor(MULTILINGUAL_E5_SMALL_PROFILE, q);
      const explicada = topCrudo !== undefined && topCrudo.s < piso;
      if (explicada) abstencionesExplicadas++;
      console.log(
        `O-05.2 pregunta ${i + 1}: ${ms.toFixed(0)} ms · sin fuentes del Vital · top crudo ${topCrudo ? `${topCrudo.s.toFixed(3)} («${topCrudo.title}»)` : "—"} contra piso sellado ${piso.toFixed(2)}: ${explicada ? "abstención del piso, conforme" : "SIN EXPLICAR"} · «${q}»`
      );
    }
  }
  const ordenados = [...tiempos].sort((a, b) => a - b);
  const mediana = ordenados[Math.floor(ordenados.length / 2)];
  console.log(
    `O-05.2: RSS base ${rssBase} MiB → tras la medición ${rss()} MiB · mediana por pregunta ${mediana.toFixed(0)} ms · máximo ${Math.max(...tiempos).toFixed(0)} ms`
  );
  check(
    "O-05.2: la vía vectorial completa sirve el Vital preparado y cada abstención la explica su piso sellado",
    conFuente > 0 && conFuente + abstencionesExplicadas === preguntasVital.length,
    `${conFuente}/${preguntasVital.length} con fuente, ${abstencionesExplicadas} abstenciones explicadas por el piso`
  );

  await closeAllPacks();
  if (fallos.length > 0) {
    console.log(`\nPASO 6: NO CONFORME — ${fallos.length} fallos: ${fallos.join("; ")}`);
    process.exit(1);
  }
  console.log(
    "\nPASO 6: la consulta de control, las sondas de forma, la regresión viva y la medición O-05.2, cobradas"
  );
}

main().catch((e) => {
  console.error("error fatal:", e);
  process.exit(2);
});
