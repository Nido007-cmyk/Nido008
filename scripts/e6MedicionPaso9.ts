/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Paso 9 de E6 (DOCUMENTOS-ETAPA.md §8, §10.9 y §11; plan
 * previo en e6-prep/registros/acto9-plan-medicion.md, firma
 * 5): la pasada de medición que sella los límites honestos.
 *
 * Qué corre aquí, sin ningún módulo sustituido salvo el doble
 * declarado de la celda 4:
 *  1. Fragmentos por minuto del e5 real (el fichero sellado,
 *     huella 802c868f…474cde) sobre los tres documentos
 *     sellados del bloque C troceados con el troceador de la
 *     etapa (2.000/200) y un documento largo sintético de
 *     prosa (~120.000 caracteres). Calentamiento de 5
 *     fragmentos que no cuenta; cronometraje por documento.
 *  2. Segundos por página OCR con el motor real
 *     (tesseract.js, datos de la app): el PDF escaneado del
 *     generador de la etapa (3 páginas y 1 página) y una
 *     imagen PNG con texto.
 *  3. Tiempo de extracción PDF por página: extractPdfPages
 *     sobre el PDF de texto de 12 páginas del generador, tres
 *     corridas, mediana.
 *  4. Coste por fragmento en almacén, por clase (texto
 *     largo, PDF de texto, PDF escaneado con OCR), con una
 *     importación real por clase sobre base real. El coste
 *     de almacén no depende del motor, solo de lo guardado:
 *     los embeddings de esta celda son un doble de vectores
 *     constantes de 384 dimensiones con la huella del e5,
 *     declarado aquí y en el asiento. La medida es la de la
 *     casa: measureCollectionStoredBytes / fragmentos.
 *
 * Lo que esta sonda NO hace: la clase de 32 GB no se ejecuta
 * (la VM no puede); se sella por la cuenta en la tabla de §8
 * a partir de estas celdas medidas, y el asiento lo declara.
 *
 * No es un caso de la suite: es la corrida nombrada del
 * paso 9. Su salida cruda es registros/acto9-medicion.log.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { freemem, loadavg, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { createCanvas } from "@napi-rs/canvas";

import { embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import { MULTILINGUAL_E5_SMALL_SHA256 } from "../src/rag/embeddingProfile.js";
import {
  measureCollectionStoredBytes,
  resetDatabase,
  setKnowledgeDbDekProvider,
  setKnowledgeDbDir,
} from "../src/rag/db.js";
import { fixtureDekProvider } from "../src/rag/dbTestHarness.js";
import { chunkText } from "../src/services/pageChunker.js";
import { extractPdfPages } from "../src/services/pdfText.js";
import { recognizeImageText, recognizeScannedPdfPages } from "../src/services/ocr.js";
import { terminateOcrEngine } from "../src/services/ocrEngine.js";
import { makePdf, makeScannedPdf } from "../src/services/pdfTestFixtures.js";
import { importDocuments, type PickedDocumentFile } from "../src/services/documentImporter.js";

const E5_MODELS_DIR = "/home/hatch/workspace/nido-fixture-tmp/nido-emb-dereg-BXqQIU/models";
const E5_FILE = "multilingual-e5-small-q8.gguf";

function line(s = ""): void {
  console.log(s);
}

/** Prosa sintética determinista (~120.000 caracteres): frases
 * variadas con vocabulario rotado y contadores, para que los
 * fragmentos sean texto realista y no el mismo trozo repetido. */
function prosaLarga(objetivo: number): string {
  const sujetos = [
    "La cooperativa del barrio", "El taller de bicicletas", "La biblioteca municipal",
    "El mercado de los jueves", "La escuela de la colina", "El puerto pesquero",
    "La huerta comunitaria", "El archivo del ayuntamiento", "La estación de tren",
    "El observatorio amateur",
  ];
  const verbos = [
    "registró durante la temporada", "conserva en sus actas", "anunció para el mes próximo",
    "reparó sin hacer ruido", "prestó a las familias", "midió con cuidado",
    "guardó en el almacén", "compartió con los vecinos", "revisó dos veces",
    "celebró al final del verano",
  ];
  const objetos = [
    "un censo de herramientas compartidas", "la lista de precios del grano",
    "el registro de lluvias del valle", "las actas de las asambleas",
    "un mapa de las fuentes públicas", "la colección de semillas locales",
    "el inventario de libros prestados", "las notas del consejo escolar",
    "un calendario de mareas y faenas", "la memoria de los oficios antiguos",
  ];
  const cierres = [
    "y lo dejó firmado por duplicado",
    "sin que nadie tuviera que pedirlo dos veces",
    "con la fecha y el nombre de quien lo hizo",
    "para que cualquiera pudiera consultarlo después",
    "y lo contó en la reunión del viernes",
    "guardando una copia en papel y otra en el cajón",
    "como se había hecho siempre en el pueblo",
    "anotando al margen lo que faltaba por hacer",
  ];
  const partes: string[] = [];
  let n = 0;
  let total = 0;
  while (total < objetivo) {
    const s = sujetos[n % sujetos.length];
    const v = verbos[(n * 3 + 1) % verbos.length];
    const o = objetos[(n * 7 + 2) % objetos.length];
    const c = cierres[(n * 5 + 3) % cierres.length];
    const frase = `${s} ${v} ${o}, partida número ${n + 1}, ${c}. `;
    partes.push(frase);
    total += frase.length;
    n++;
    if (n % 6 === 0) partes.push("\n\n");
  }
  return partes.join("");
}

interface TasaEmb {
  nombre: string;
  caracteres: number;
  fragmentos: number;
  segundos: number;
  porMinuto: number;
}

async function medirEmbeddings(): Promise<TasaEmb[]> {
  setEmbeddingModelsDir(E5_MODELS_DIR);
  await embeddingEngine.load(E5_FILE);
  const sha = embeddingEngine.loadedModelSha256;
  if (sha !== MULTILINGUAL_E5_SMALL_SHA256) {
    throw new Error(`el motor no cargó el e5 sellado (huella: ${sha})`);
  }
  line(`motor de embeddings: e5 real cargado, huella ${sha.slice(0, 12)}…`);

  const docs: { nombre: string; texto: string }[] = [];
  for (const n of ["pc01", "pc04", "pc05"] as const) {
    const set = JSON.parse(readFileSync(join("src", "eval", `${n}Set.json`), "utf8")) as {
      C: { document: string };
    };
    docs.push({ nombre: `sellado ${n.toUpperCase()}`, texto: set.C.document });
  }
  docs.push({ nombre: "largo sintético", texto: prosaLarga(120_000) });

  const troceados = docs.map((d) => ({ ...d, fragmentos: chunkText(d.texto) }));

  // Calentamiento: 5 fragmentos del documento largo, no cuentan.
  const calentamiento = troceados[3].fragmentos.slice(0, 5);
  for (const f of calentamiento) await embeddingEngine.embedPassageTagged(f);
  line(`calentamiento: ${calentamiento.length} fragmentos (no cuentan)`);

  const tasas: TasaEmb[] = [];
  for (const d of troceados) {
    const t0 = performance.now();
    for (const f of d.fragmentos) await embeddingEngine.embedPassageTagged(f);
    const segundos = (performance.now() - t0) / 1000;
    const tasa: TasaEmb = {
      nombre: d.nombre,
      caracteres: d.texto.length,
      fragmentos: d.fragmentos.length,
      segundos,
      porMinuto: (d.fragmentos.length / segundos) * 60,
    };
    tasas.push(tasa);
    line(
      `e5 · ${tasa.nombre}: ${tasa.caracteres} caracteres, ${tasa.fragmentos} fragmentos, ` +
        `${segundos.toFixed(2)} s, ${tasa.porMinuto.toFixed(1)} fragmentos/min`,
    );
  }
  const totF = tasas.reduce((a, t) => a + t.fragmentos, 0);
  const totS = tasas.reduce((a, t) => a + t.segundos, 0);
  line(`e5 · TOTAL: ${totF} fragmentos en ${totS.toFixed(2)} s = ${((totF / totS) * 60).toFixed(1)} fragmentos/min`);
  return tasas;
}

async function medirOcr(dir: string): Promise<void> {
  const tres = join(dir, "escaneado-3.pdf");
  writeFileSync(tres, makeScannedPdf(["EL ZORRO MARRON", "SALTA SOBRE EL PERRO", "PEREZOSO DEL RIO"]));
  let t0 = performance.now();
  const paginas3 = (await recognizeScannedPdfPages(tres, "es"))?.pages ?? null;
  const s3 = (performance.now() - t0) / 1000;
  if (!paginas3 || paginas3.length !== 3) throw new Error("el fixture escaneado no dio 3 páginas OCR");
  line(`OCR · PDF escaneado de 3 páginas: ${s3.toFixed(2)} s en total, ${(s3 / 3).toFixed(2)} s/página (primera corrida, motor frío incluido)`);

  const una = join(dir, "escaneado-1.pdf");
  writeFileSync(una, makeScannedPdf(["EL ZORRO MARRON SALTA"]));
  t0 = performance.now();
  const paginas1 = (await recognizeScannedPdfPages(una, "es"))?.pages ?? null;
  const s1 = (performance.now() - t0) / 1000;
  if (!paginas1 || paginas1.length !== 1) throw new Error("el fixture escaneado no dio 1 página OCR");
  line(`OCR · PDF escaneado de 1 página (motor caliente): ${s1.toFixed(2)} s/página`);

  const canvas = createCanvas(700, 120);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 700, 120);
  ctx.fillStyle = "black";
  ctx.font = "40px sans-serif";
  ctx.fillText("EL ZORRO MARRON SALTA", 20, 70);
  const png = join(dir, "texto.png");
  writeFileSync(png, canvas.toBuffer("image/png"));
  t0 = performance.now();
  const texto = await recognizeImageText(png, "es");
  const sImg = (performance.now() - t0) / 1000;
  line(`OCR · imagen PNG con texto: ${sImg.toFixed(2)} s (leído: «${texto.trim().slice(0, 40)}»)`);
}

async function medirExtraccionPdf(dir: string): Promise<void> {
  const paginas: string[] = [];
  for (let i = 1; i <= 12; i++) {
    paginas.push(`Pagina ${i} del documento de prueba: la extraccion reparte el texto por paginas.`);
  }
  const ruta = join(dir, "texto-12.pdf");
  writeFileSync(ruta, makePdf(paginas));
  const corridas: number[] = [];
  for (let k = 0; k < 3; k++) {
    const t0 = performance.now();
    const extraidas = await extractPdfPages(ruta, 3000, 4_000_000);
    const ms = performance.now() - t0;
    if (extraidas.length !== 12) throw new Error(`extractPdfPages dio ${extraidas.length} páginas, no 12`);
    corridas.push(ms);
  }
  corridas.sort((a, b) => a - b);
  const mediana = corridas[1];
  line(
    `extracción PDF · 12 páginas de texto: corridas ${corridas.map((m) => m.toFixed(1)).join(" / ")} ms; ` +
      `mediana ${mediana.toFixed(1)} ms = ${(mediana / 12).toFixed(2)} ms/página`,
  );
}

async function medirAlmacen(dir: string): Promise<void> {
  // Doble declarado de la celda 4: vectores constantes de 384
  // dimensiones con la huella del e5. El coste de almacén es
  // de lo guardado (texto + vector int8 + metadato), no del
  // motor que lo calculó.
  const motor = embeddingEngine as unknown as {
    embedPassageTagged: (t: string) => Promise<{ vector: Float32Array; modelSha256: string | null }>;
  };
  motor.embedPassageTagged = async () => ({
    vector: new Float32Array(384).fill(0.25),
    modelSha256: MULTILINGUAL_E5_SMALL_SHA256,
  });

  const dbDir = mkdtempSync(join(tmpdir(), "nido-e6-paso9-db-"));
  setKnowledgeDbDir(dbDir);
  setKnowledgeDbDekProvider(fixtureDekProvider);
  try {
    const casos: { clase: string; file: PickedDocumentFile }[] = [];
    const txtRuta = join(dir, "largo.txt");
    writeFileSync(txtRuta, prosaLarga(120_000));
    casos.push({ clase: "texto largo", file: { uri: txtRuta, name: "largo.txt", size: null } });

    const lineaPdf =
      "El registro de la jornada anota la faena, el tiempo y el material empleado en cada tarea del taller. ";
    const paginasPdf: string[] = [];
    for (let i = 0; i < 40; i++) paginasPdf.push(lineaPdf.repeat(13));
    const pdfRuta = join(dir, "texto-40.pdf");
    writeFileSync(pdfRuta, makePdf(paginasPdf));
    casos.push({ clase: "PDF de texto", file: { uri: pdfRuta, name: "texto-40.pdf", size: null } });

    const escRuta = join(dir, "escaneado-3b.pdf");
    writeFileSync(escRuta, makeScannedPdf(["EL ZORRO MARRON", "SALTA SOBRE EL PERRO", "PEREZOSO DEL RIO"]));
    casos.push({ clase: "PDF escaneado (OCR)", file: { uri: escRuta, name: "escaneado-3b.pdf", size: null } });

    for (const c of casos) {
      const creada = await importDocuments([c.file], `Medida ${c.clase}`);
      const bytes = await measureCollectionStoredBytes(creada.id);
      line(
        `almacén · ${c.clase}: ${bytes} bytes en ${creada.chunkCount} fragmentos = ` +
          `${(bytes / creada.chunkCount).toFixed(1)} bytes/fragmento`,
      );
    }
  } finally {
    await resetDatabase();
    setKnowledgeDbDekProvider(null);
    setKnowledgeDbDir(null);
    rmSync(dbDir, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  line("=== E6 paso 9 · pasada de medición (firma 5) ===");
  line(
    `máquina: VM de la casa; RAM total ${(totalmem() / 2 ** 30).toFixed(2)} GiB, ` +
      `libre ${(freemem() / 2 ** 30).toFixed(2)} GiB, carga ${loadavg().map((x) => x.toFixed(2)).join(" / ")}`,
  );
  const dir = mkdtempSync(join(tmpdir(), "nido-e6-paso9-"));
  try {
    await medirEmbeddings();
    await medirOcr(dir);
    await medirExtraccionPdf(dir);
    await medirAlmacen(dir);
  } finally {
    await terminateOcrEngine();
    await embeddingEngine.unload();
    rmSync(dir, { recursive: true, force: true });
  }
  line("=== fin de la pasada ===");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error("FALLO de la pasada:", e);
    process.exit(1);
  },
);
