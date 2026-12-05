/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * researchPlan.test — el plan visible del paso 4 de E10 en su
 * parte sin modelo y en su API: la cobertura por términos (un
 * término de la pregunta que ninguna subpregunta recoge es el
 * hueco declarado del plan, por su letra exacta), la
 * estimación de coste contra la tabla sellada y planResearch
 * entero con el motor guionado (descompone, comprueba, cuenta
 * y estima; no investiga: ninguna pasada corre al planear).
 */
import { describe, it, expect, vi, afterEach } from "vitest";

// F-04 de la auditoría n.º 3 de Claude a PC: la clase de investigación
// se lee de la RAM de la máquina, y la CI pública (16 GB) caía en otra
// clase que este aparato de prueba (8 GB), con ronda de huecos: tres
// casos salían en rojo allí y en verde aquí. La batería fija la clase
// en la de 8 GB, que es la que sus aserciones describen.
vi.mock("../core/ram.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../core/ram.js")>()),
  getDeviceTotalRamBytes: () => 8 * 1024 ** 3,
}));

vi.mock("../inference/LlamaEngine.js", () => ({
  llamaEngine: {
    hasEmbeddedChatTemplate: () => true,
    countTokens: (text: string) => Math.max(1, Math.round(text.length / 4)),
    generate: async (args: { prompt?: string; messages?: unknown }) => {
      const p = args.prompt ?? JSON.stringify(args.messages ?? "");
      if (p.includes("Split this research question into")) {
        return "How did Roman aqueducts keep their slope across a valley?\nWhat structures carried water over a valley?";
      }
      throw new Error("prompt no guionado en la batería del plan");
    },
  },
}));

const retrieval = vi.hoisted(() => ({ calls: 0 }));
vi.mock("../rag/retrieve.js", () => ({
  retrieve: async () => {
    retrieval.calls += 1;
    return [];
  },
}));

// Sin base de conocimiento en el arnés: el conteo de
// documentos cobra su cero honesto por la vía del error.
// La cura 3 de la ronda 8 instala su fixture por esta
// misma puerta (una base en memoria con la forma real de
// las dos tablas que el conteo lee).
const dbFixture = vi.hoisted(() => ({
  impl: null as null | (() => Promise<{
    getFirstAsync: (sql: string) => Promise<unknown>;
  }>),
}));
vi.mock("../rag/db.js", () => ({
  getDb: async () => {
    if (dbFixture.impl) return dbFixture.impl();
    throw new Error("sin base en la batería");
  },
}));

import { DatabaseSync } from "node:sqlite";
import {
  contentTermsOf,
  estimatePlanCost,
  planCoverage,
  researchScopeCounts,
} from "./researchPlan.js";
import { planResearch } from "./orchestrator.js";
import { RESEARCH_BUDGETS } from "./researchBudgets.js";

describe("la cobertura sin modelo", () => {
  it("un término que ninguna subpregunta recoge es el hueco declarado, por su letra", () => {
    const cov = planCoverage("How did Roman aqueducts carry water across valleys?", [
      "How did Roman aqueducts keep their slope across a valley?",
      "What structures carried water over a valley?",
    ]);
    // «valleys» (plural) no es «valley» y «carry» no es
    // «carried»: la regla cobra la letra exacta, y el hueco se
    // declara en vez de presumirse cubierto.
    expect(cov.gaps).toContain("valleys");
    expect(cov.gaps).toContain("carry");
    expect(cov.covered).toContain("aqueducts");
    expect(cov.covered).toContain("water");
    expect(cov.gaps).not.toContain("aqueducts");
  });

  it("los términos de contenido pliegan acentos y descartan las vacías", () => {
    const terms = contentTermsOf("¿Cómo se formaron los Andes y qué procesos geológicos siguen?");
    expect(terms.has("formaron")).toBe(true);
    expect(terms.has("geologicos")).toBe(true);
    expect(terms.has("como")).toBe(false);
    expect(terms.has("los")).toBe(false);
  });
});

describe("la estimación de coste del plan", () => {
  // Reescrito por la cura 2 de la ronda 8: la aritmética
  // nueva incluye el techo de la ronda de huecos; en la
  // clase de 8 GB la ronda no existe y la cifra es la de
  // siempre, término a término.
  it("es la aritmética de la tabla: pasadas a su presupuesto, contraste, síntesis y el techo de la ronda", () => {
    const budget = RESEARCH_BUDGETS["8"];
    const est = estimatePlanCost(budget, 5, 2);
    expect(est.tokens).toBe(
      5 * 800 +
        600 +
        2000 +
        (budget.gapRounds > 0 ? budget.gapSubQuestions * budget.subAnswerTokens : 0),
    );
    expect(est.seconds).toBe(Math.round(est.tokens / 2));
  });

  it("la clase de 16 GB cobra el techo de su ronda de huecos (cura 2)", () => {
    const budget = RESEARCH_BUDGETS["16"];
    const est = estimatePlanCost(budget, budget.planMax, 2);
    expect(est.tokens).toBe(8 * 1000 + 800 + 3000 + 3 * 1000);
    expect(est.seconds).toBe(Math.round(est.tokens / 2));
  });

  it("la clase de 32 GB cobra el techo de su ronda de huecos (cura 2)", () => {
    const budget = RESEARCH_BUDGETS["32"];
    const est = estimatePlanCost(budget, budget.planMax, 2);
    expect(est.tokens).toBe(10 * 1200 + 1000 + 4000 + 4 * 1200);
    expect(est.seconds).toBe(Math.round(est.tokens / 2));
  });

  it("guarda: la clase de 8 GB, sin ronda, estima como hoy (cura 2)", () => {
    const budget = RESEARCH_BUDGETS["8"];
    const est = estimatePlanCost(budget, budget.planMax, 2);
    expect(est.tokens).toBe(6 * 800 + 600 + 2000);
    expect(est.seconds).toBe(Math.round(est.tokens / 2));
  });
});

/**
 * La base de fixture de la cura 3: las dos tablas que el
 * conteo lee, con su forma real (el corpus de la casa
 * lleva collection_id a NULL; las colecciones de la
 * persona tienen su fila y su marca de activa).
 */
function fixtureKnowledgeDb(seed: {
  collections: { id: string; active: number }[];
  chunks: { docId: string; collectionId: string | null }[];
}): { getFirstAsync: (sql: string) => Promise<unknown> } {
  const raw = new DatabaseSync(":memory:");
  // Ronda 15 (H-1): el fixture representa el esquema vigente
  // en su corte — la columna import_complete existe en toda
  // base abierta por el camino de producción y sus
  // colecciones son importaciones asentadas (completas por
  // el defecto), como la migración presume de lo heredado.
  raw.exec(
    "CREATE TABLE custom_collections (id TEXT PRIMARY KEY, active INTEGER NOT NULL DEFAULT 1, import_complete INTEGER NOT NULL DEFAULT 1)",
  );
  raw.exec(
    "CREATE TABLE chunks (chunk_id TEXT PRIMARY KEY, doc_id TEXT, collection_id TEXT)",
  );
  const insCollection = raw.prepare(
    "INSERT INTO custom_collections (id, active) VALUES (?, ?)",
  );
  for (const c of seed.collections) insCollection.run(c.id, c.active);
  const insChunk = raw.prepare(
    "INSERT INTO chunks (chunk_id, doc_id, collection_id) VALUES (?, ?, ?)",
  );
  seed.chunks.forEach((k, i) => insChunk.run(`chunk-${i}`, k.docId, k.collectionId));
  return {
    getFirstAsync: async (sql: string) => raw.prepare(sql).get() ?? null,
  };
}

describe("el conteo de «tus documentos» (cura 3 de la ronda 8)", () => {
  afterEach(() => {
    dbFixture.impl = null;
  });

  const seed = {
    collections: [
      { id: "col-activa", active: 1 },
      { id: "col-apagada", active: 0 },
    ],
    chunks: [
      // El corpus integrado de la casa (collection_id NULL).
      { docId: "corpus-1", collectionId: null },
      { docId: "corpus-2", collectionId: null },
      { docId: "corpus-3", collectionId: null },
      { docId: "corpus-4", collectionId: null },
      // Dos documentos de la persona en la colección activa
      // (doc-a con dos trozos: el documento cuenta una vez).
      { docId: "doc-a", collectionId: "col-activa" },
      { docId: "doc-a", collectionId: "col-activa" },
      { docId: "doc-b", collectionId: "col-activa" },
      // Uno en la colección apagada: la búsqueda no lo mira.
      { docId: "doc-c", collectionId: "col-apagada" },
    ],
  };

  it("el corpus de la casa y la colección apagada no cuentan: solo los documentos en colecciones activas", async () => {
    dbFixture.impl = async () => fixtureKnowledgeDb(seed);
    const counts = await researchScopeCounts();
    expect(counts.documents).toBe(2);
  });

  it("el cero existe: sin documentos de la persona, el ámbito «documentos» nace vacío", async () => {
    dbFixture.impl = async () =>
      fixtureKnowledgeDb({
        collections: seed.collections,
        chunks: seed.chunks.filter((k) => k.collectionId === null),
      });
    const counts = await researchScopeCounts();
    expect(counts.documents).toBe(0);
    const plan = await planResearch(
      "How did Roman aqueducts carry water across valleys?",
      "en",
      "documents",
    );
    expect(plan.scopeCounts.documents).toBe(0);
    expect(plan.scopeEmpty).toBe(true);
  });

  it("guarda: los paquetes no se mueven y «both» suma el sumando curado", async () => {
    dbFixture.impl = async () => fixtureKnowledgeDb(seed);
    const counts = await researchScopeCounts();
    // Los paquetes se miden contra el disco del arnés, como
    // en el caso del plan entero: ninguno presente. Y «both»
    // es la suma de sus dos brazos, hoy y tras la cura: lo
    // que la cura mueve es el sumando de documentos, que
    // cobra el primer caso de este describe.
    expect(counts.packs).toBe(0);
    expect(counts.both).toBe(counts.packs + counts.documents);
  });
});

describe("planResearch: el plan antes de gastar", () => {
  it("descompone, comprueba la cobertura, cuenta ámbitos y estima, sin investigar", async () => {
    retrieval.calls = 0;
    const plan = await planResearch(
      "How did Roman aqueducts carry water across valleys?",
      "en",
      "both",
    );
    expect(plan.subQuestions).toHaveLength(2);
    expect(plan.coverage.gaps).toContain("valleys");
    // Los conteos se miden contra el disco real del arnés: sin
    // directorio de datos de la app, ningún ámbito tiene
    // fuentes presentes, y el plan lo declara vacío en vez de
    // inventar una cifra.
    expect(plan.scopeCounts).toEqual({ packs: 0, documents: 0, both: 0 });
    expect(plan.scopeEmpty).toBe(true);
    expect(plan.estimatedTokens).toBe(2 * plan.budget.subAnswerTokens + plan.budget.contrastTokens + plan.budget.synthesisTokens);
    // Planear no investiga: la recuperación de pasadas no corrió.
    expect(retrieval.calls).toBe(0);
  });
});
