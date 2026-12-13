/**
 * Tanda 10 (J-9) · Verificación vector a vector de la fixture de la
 * caza 0197 contra el e5 que PC sirve, en sus dos capas firmadas
 * (E3-J9-ASIENTO-APERTURA-PREP §4.2): la directa, orden-independiente,
 * sobre los 1.896 vectores, y la de las `sims` sobre los 885 casos.
 *
 * No toca un byte de la fixture: la lee de la copia sellada del repo
 * (src/rag/__fixtures__/caza0197-contexto.json) y re-incrusta los
 * textos de la caza con el GGUF de disco por la vía de embeddings de
 * J-2 (embeddingEngine, con la identidad del motor afirmada por su
 * huella en cada llamada Tagged). Los textos salen de las tablas de
 * las cuatro baterías tal como la corrida de la puerta las vuelca en
 * resultados-*.json (la raíz del repo), segmentados con las funciones
 * del propio juez (splitSentences tras stripInvalidCitations y
 * splitClausesWithSep, con la limpieza de frase del lado del chunk).
 *
 * Salida: los tres datos firmados (huella del fichero, huella del
 * GGUF, conteo de vectores comparados) y las dos capas con su peor
 * caso medido. Si un solo vector no empareja con coseno ≥ 1 − 1e-4,
 * el proceso sale con código 1: es la regla de parada de la Firma 4.
 *
 * LA LETRA DEL INSTRUMENTO (tanda 10D · J-9: el destino del H-2
 * BAJO de AUDITORIA-J9-SUPERFICIE, cobrado en la forma de la letra
 * de VERIFICACION-J9C-PREP §5). El veredicto de este guion cuelga
 * de dos piezas nombradas, y las dos son parte de su letra
 * firmada, no constantes libres:
 * (1) el margen de la capa 1, UMBRAL_COSENO = 1 − 1e-4, que nace
 * de la medición oficial de T-20 (las sims guardadas se
 * reproducen a ~1e-5: el margen queda un orden por encima del
 * ruido del propio formato de almacenamiento) y es la regla de
 * parada de la Firma 4. Relajarlo convierte la parada en pase
 * sobre la geometría idéntica que detuvo la cadena (medido por
 * la planta P-F1 de la auditoría: a 0,93, salida 0, con las
 * 1.490 sims de la capa 2 sobre tolerancia en la misma corrida).
 * (2) la normalización de la capa 1: la lectura es un coseno —
 * los candidatos van normalizados y el vector de la fixture se
 * divide por su norma — porque los vectores servidos NO son
 * unitarios (normas 4,384–4,962 medidas por la auditoría) y los
 * de la fixture sí (0,999995–1,000005). Omitirla convierte la
 * lectura en productos crudos y también fabrica el pase (planta
 * P-F4: el «peor coseno» plantado sale 4,19755614, un producto,
 * no un coseno).
 * Ninguna de las dos piezas se edita sin un dirimen firmado que
 * re-corra esta parada en sus dos direcciones: un verde de este
 * guion obtenido tocándolas no es el verde de la parada.
 * Y la salida, por la misma letra: el código lo cierra la capa 1
 * (la regla de la Firma 4) y la capa 2 se imprime como reporte
 * con su conteo sobre tolerancia; en la dirección de pase (la
 * fixture autoconsistente construida desde la geometría servida)
 * la capa 2 da desvío exactamente 0, que es la lectura con la
 * que la frase de pase se cobra.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { embeddingEngine, setEmbeddingModelsDir } from "../src/rag/embed.js";
import { splitClausesWithSep, splitSentences, stripInvalidCitations } from "../src/rag/grounding.js";
import { cosineSimilarity } from "../src/rag/pure.js";

const REPO = join(homedir(), "workspace", "nido-desktop");
const SITE = join(homedir(), "workspace", "nido-desktop-e5-prueba");
const GGUF_ESPERADO = "802c868f57ccddd2e0c80645c3db1cb96a1aa50986a057cbaee2526f6e474cde";
const FIXTURE_ESPERADA = "6af3d865d926cf4438d3d1af973cb8ca27fea7f542da2a1f8dd78302b0fd0e4e";
const UMBRAL_COSENO = 1 - 1e-4; // Pieza (1) de la letra del instrumento: ver la cabecera.

interface CasoDump {
  id: string;
  pregunta: string;
  fuentes: { title: string; body: string }[];
  respuesta: string;
}

interface FixtureCaso {
  sims: number[];
  chunks: number[][];
  respuestas: number[][];
}

interface Fixture {
  dim: number;
  escalas: number[];
  vectoresB64: string;
  casos: Record<string, FixtureCaso>;
}

/** Las cláusulas de un cuerpo de chunk, como las reconstruye el juez. */
function chunkClauseTexts(body: string): string[] {
  return splitSentences(body.trim())
    .map((x) => x.replace(/^[-•*\d.)\s]+/, "").trim())
    .filter(Boolean)
    .flatMap((s) => splitClausesWithSep(s).map((c) => c.text));
}

async function main(): Promise<void> {
  // ---- El instrumento: la copia sellada, medida sin tocarla.
  const fixtureRuta = join(REPO, "src/rag/__fixtures__/caza0197-contexto.json");
  const fixtureBytes = readFileSync(fixtureRuta);
  const huellaFixture = createHash("sha256").update(fixtureBytes).digest("hex");
  const fixture = JSON.parse(fixtureBytes.toString("utf8")) as Fixture;
  console.log(`fixture: ${fixtureBytes.length} B, sha256 ${huellaFixture}`);
  if (huellaFixture !== FIXTURE_ESPERADA) {
    console.error("PARADA: la fixture del repo no es la sellada.");
    process.exit(1);
  }
  const dim = fixture.dim;
  const bytes = new Uint8Array(Buffer.from(fixture.vectoresB64, "base64"));
  const enteros = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  const vectoresFixture: Float32Array[] = fixture.escalas.map((escala, v) => {
    const out = new Float32Array(dim);
    for (let d = 0; d < dim; d++) out[d] = enteros[v * dim + d]! * escala;
    return out;
  });
  console.log(`fixture: dim ${dim}, ${vectoresFixture.length} vectores, ${Object.keys(fixture.casos).length} casos con entrada`);

  // El reparto de referencias, medido: 1.621 por referencia de caso.
  const referenciados = new Set<number>();
  for (const caso of Object.values(fixture.casos)) {
    for (const chunk of caso.chunks) for (const v of chunk) referenciados.add(v);
    for (const frase of caso.respuestas) for (const v of frase) referenciados.add(v);
  }
  console.log(`referenciados por casos: ${referenciados.size}; sin referencia: ${vectoresFixture.length - referenciados.size}`);

  // ---- Los textos de la caza, desde los volcados de las baterías.
  const dumps: CasoDump[] = [];
  for (const nombre of ["resultados-matriz-a.json", "resultados-matriz-b.json", "resultados-polisemia.json", "resultados-falsos-dictado.json"]) {
    const filas = JSON.parse(readFileSync(join(REPO, nombre), "utf8")) as CasoDump[];
    dumps.push(...filas);
    console.log(`${nombre}: ${filas.length} casos`);
  }
  const porId = new Map(dumps.map((c) => [c.id, c]));
  for (const id of Object.keys(fixture.casos)) {
    if (!porId.has(id)) {
      console.error(`PARADA: el caso ${id} de la fixture no está en los volcados de las baterías.`);
      process.exit(1);
    }
  }

  // El conjunto completo de textos, por lado, sin duplicados.
  const textosQuery = new Set<string>();
  const textosPassage = new Set<string>();
  for (const c of dumps) {
    textosQuery.add(c.pregunta);
    for (const f of c.fuentes) {
      textosPassage.add(`${f.title}. ${f.body}`);
      for (const t of chunkClauseTexts(f.body)) textosPassage.add(t);
    }
    const limpia = stripInvalidCitations(c.respuesta.trim(), c.fuentes.length);
    for (const s of splitSentences(limpia)) for (const cl of splitClausesWithSep(s)) textosPassage.add(cl.text);
    for (const s of splitSentences(c.respuesta)) for (const cl of splitClausesWithSep(s)) textosPassage.add(cl.text);
  }
  console.log(`textos distintos: ${textosQuery.size} query, ${textosPassage.size} passage`);

  // ---- La re-incrustación con el e5 de PC, identidad afirmada.
  setEmbeddingModelsDir(join(SITE, "models"));
  await embeddingEngine.load("multilingual-e5-small-q8_0.gguf");
  if (embeddingEngine.loadedModelSha256 !== GGUF_ESPERADO) {
    console.error(`PARADA: el GGUF cargado no es el sellado (huella ${embeddingEngine.loadedModelSha256}).`);
    process.exit(1);
  }
  console.log(`motor cargado: ${embeddingEngine.profile.id}, GGUF ${embeddingEngine.loadedModelSha256}`);
  const vecQuery = new Map<string, Float32Array>();
  const vecPassage = new Map<string, Float32Array>();
  let llamadas = 0;
  const afirmarIdentidad = (sha: string | null): void => {
    if (sha !== GGUF_ESPERADO) {
      console.error(`PARADA: el motor que incrusta no es el e5 sellado (huella ${sha}).`);
      process.exit(1);
    }
  };
  for (const t of textosQuery) {
    const r = await embeddingEngine.embedQueryTagged(t);
    afirmarIdentidad(r.modelSha256);
    vecQuery.set(t, r.vector);
    if (++llamadas % 500 === 0) console.log(`incrustados ${llamadas}…`);
  }
  for (const t of textosPassage) {
    const r = await embeddingEngine.embedPassageTagged(t);
    afirmarIdentidad(r.modelSha256);
    vecPassage.set(t, r.vector);
    if (++llamadas % 500 === 0) console.log(`incrustados ${llamadas}…`);
  }
  console.log(`re-incrustación completa: ${llamadas} textos, GGUF ${GGUF_ESPERADO}`);

  // ---- Capa 1: cada vector de la fixture empareja con un re-incrustado.
  // Pieza (2) de la letra del instrumento: la lectura es un coseno
  // (candidatos normalizados aquí; el vector de la fixture se
  // divide por su norma dentro del bucle). Ver la cabecera.
  const candidatos: Float32Array[] = [...vecQuery.values(), ...vecPassage.values()];
  const normas: Float32Array[] = candidatos.map((v) => {
    const n = Math.hypot(...v) || 1;
    const out = new Float32Array(dim);
    for (let d = 0; d < dim; d++) out[d] = v[d]! / n;
    return out;
  });
  let peor = { vector: -1, coseno: Number.POSITIVE_INFINITY };
  let bajoUmbral = 0;
  for (let v = 0; v < vectoresFixture.length; v++) {
    const fv = vectoresFixture[v]!;
    const fn = Math.hypot(...fv) || 1;
    let mejor = -1;
    for (const cv of normas) {
      let dot = 0;
      for (let d = 0; d < dim; d++) dot += (fv[d]! / fn) * cv[d]!;
      if (dot > mejor) mejor = dot;
    }
    if (mejor < peor.coseno) peor = { vector: v, coseno: mejor };
    if (mejor < UMBRAL_COSENO) bajoUmbral++;
    if ((v + 1) % 400 === 0) console.log(`capa 1: ${v + 1}/${vectoresFixture.length}…`);
  }
  console.log(`CAPA 1: ${vectoresFixture.length} vectores comparados, dim ${dim}; peor emparejamiento: vector ${peor.vector} con coseno ${peor.coseno.toFixed(8)}; bajo el umbral (≥ ${UMBRAL_COSENO}): ${bajoUmbral}`);

  // ---- Capa 2: las sims pregunta→chunk de los 885 casos.
  let maxDesvio = 0;
  let sobreTolerancia = 0;
  let simsComparadas = 0;
  for (const [id, fcaso] of Object.entries(fixture.casos)) {
    const c = porId.get(id)!;
    const q = vecQuery.get(c.pregunta)!;
    c.fuentes.forEach((f, i) => {
      const sim = cosineSimilarity(q, vecPassage.get(`${f.title}. ${f.body}`)!);
      const guardada = fcaso.sims[i]!;
      const desvio = Math.abs(sim - guardada);
      if (desvio > maxDesvio) maxDesvio = desvio;
      if (desvio > 1e-5) sobreTolerancia++;
      simsComparadas++;
    });
  }
  console.log(`CAPA 2: ${simsComparadas} sims recomputadas sobre ${Object.keys(fixture.casos).length} casos; desvío máximo ${maxDesvio.toExponential(3)}; sobre 1e-5: ${sobreTolerancia}`);

  if (bajoUmbral > 0) {
    console.error("PARADA (Firma 4): el e5 de PC difiere de la fixture en al menos un vector.");
    process.exit(1);
  }
  console.log("VERIFICACIÓN DE LA FIXTURE: las dos capas cobran; el instrumento es el sellado y el e5 servido lo reproduce.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
