/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/// <reference types="node" />
import { describe, it, expect, beforeAll } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildLexicalQuery,
  countMatchedTerms,
  filterByTermCoverage,
  fuseRetrievalResults,
  requiredTermMatches,
} from "./pure.js";
import type { RetrievedChunk } from "./retrieve.types.js";

/**
 * Lexical retrieval over a REAL SQLite FTS5 index (Node's built-in
 * node:sqlite) built on the real bundled corpus: the same 5,300 docs
 * the app seeds, with the same default unicode61 tokenizer as
 * src/rag/db.ts. The SQL below is a simplified copy of the lexicalSearch
 * of retrieve.ts (no chunks / custom_collections join, which only
 * filters inactive user collections); the query building and the
 * coverage gate are the exact pure.ts functions it calls. Every assertion reflects a result measured on this corpus.
 */

const CANDIDATE_MULTIPLIER = 4;

let db: DatabaseSync;

beforeAll(() => {
  db = new DatabaseSync(":memory:");
  db.exec("CREATE VIRTUAL TABLE chunks_fts USING fts5(chunk_id UNINDEXED, title, body)");
  const insert = db.prepare("INSERT INTO chunks_fts (chunk_id, title, body) VALUES (?, ?, ?)");
  const corpusDir = join(__dirname, "../../assets/corpus");
  for (const file of ["corpus.json", "corpus-standard.json", "corpus-full.json"]) {
    const docs = JSON.parse(readFileSync(join(corpusDir, file), "utf8")) as Array<{ title: string; body: string }>;
    docs.forEach((d, i) => insert.run(`${file}:${i}`, d.title, d.body));
  }
});

type Row = { chunk_id: string; title: string; body: string; rank: number };

function ftsQuery(match: string, limit: number): Row[] {
  return db
    .prepare("SELECT chunk_id, title, body, bm25(chunks_fts) AS rank FROM chunks_fts WHERE chunks_fts MATCH ? ORDER BY rank LIMIT ?")
    .all(match, limit) as Row[];
}

function lexicalSearch(query: string, limit = 12): RetrievedChunk[] {
  const q = buildLexicalQuery(query);
  if (!q) return [];
  return filterByTermCoverage(ftsQuery(q.match, limit * CANDIDATE_MULTIPLIER), q.terms)
    .slice(0, limit)
    .map((r) => ({ chunkId: r.chunk_id, docId: r.chunk_id, title: r.title, body: r.body, score: -r.rank, matchType: "lexical" as const }));
}

function oldPhraseSearch(query: string): Row[] {
  return ftsQuery(`"${query.replace(/"/g, '""')}"`, 12);
}

const titles = (chunks: Array<{ title: string }>) => chunks.map((c) => c.title);

describe("buildLexicalQuery", () => {
  it("keeps the content words and drops the question framing", () => {
    expect(buildLexicalQuery("what is a black hole?")?.match).toBe('"black" OR "blac"* OR "hole"');
    expect(buildLexicalQuery("Compare the French Revolution and the Industrial Revolution")?.match).toBe(
      '"french" OR "fren"* OR "revolution" OR "revoluti"* OR "industrial" OR "industri"*'
    );
  });

  // 0.1.59: words of 6+ letters also match by their start ("adulto" → "adultos"):
  // the index has no stemmer, and Spanish first aid questions missed their guide.
  // C-03: five-letter words join in with a four-letter start ("quemo" → "quem"),
  // so a family's first-person verb reaches the guide's noun ("quemaduras").
  // Four literal expectations moved with that measured widening ("black",
  // "french", "virus", "quasar"/"pulsar"); every corpus behaviour below is
  // unchanged.
  it("adds the singular form of true plurals, but not of words that merely look plural", () => {
    expect(buildLexicalQuery("how do vaccines work")?.match).toBe('"vaccines" OR "vaccine" OR "vaccin"*');
    expect(buildLexicalQuery("theories about viruses")?.match).toBe(
      '"theories" OR "theory" OR "theori"* OR "viruses" OR "viruse" OR "virus" OR "virus"*'
    );
    expect(buildLexicalQuery("volcanoes")?.terms[0].forms).toContain("volcano");
    expect(buildLexicalQuery("explain photosynthesis")?.match).toBe('"photosynthesis" OR "photosynthes"*');
    expect(buildLexicalQuery("virus analysis gas")?.match).toBe('"virus" OR "viru"* OR "analysis" OR "analys"* OR "gas"');
  });

  it("matches five-letter words by a four-letter start, and leaves the gerund gap as measured", () => {
    expect(buildLexicalQuery("me quemo")?.match).toBe('"quemo" OR "quem"*');
    // The gerund and the noun diverge at the tenth letter ("atragantando" /
    // "atragantamiento"), so the prefix does not bridge them, before or after
    // C-03; the choking guide is reached through its `questions:` keys.
    expect(buildLexicalQuery("atragantando")?.match).toBe('"atragantando" OR "atragantan"*');
  });

  it("returns null when only filler remains, so the lexical search is skipped", () => {
    expect(buildLexicalQuery("tell me something")).toBeNull();
    expect(buildLexicalQuery("what is it?")).toBeNull();
    expect(buildLexicalQuery("   ?!  ")).toBeNull();
  });

  it("quotes every term, so FTS5 operator syntax in user input cannot break the query", () => {
    const q = buildLexicalQuery('NEAR(black hole) AND "quasar" OR -pulsar* ^star');
    expect(q?.match).toBe('"near" OR "black" OR "blac"* OR "hole" OR "quasar" OR "quas"* OR "pulsar" OR "puls"* OR "star"');
    expect(() => ftsQuery(q!.match, 5)).not.toThrow();
  });

  it("dedupes the terms and caps how many there are", () => {
    expect(buildLexicalQuery("volcano volcano volcanoes")?.terms).toEqual([{ forms: ["volcano"], prefix: "volca" }]);
    const long = Array.from({ length: 20 }, (_, i) => `term${i}`).join(" ");
    expect(buildLexicalQuery(long)?.terms).toHaveLength(12);
  });
});

describe("term coverage gate", () => {
  it("short queries need every term; longer ones need at least half", () => {
    expect([1, 2, 3, 4, 5].map(requiredTermMatches)).toEqual([1, 2, 2, 2, 3]);
  });

  it("a term counts as matched when any of its forms shows up", () => {
    const terms = buildLexicalQuery("vaccines and viruses")!.terms;
    expect(countMatchedTerms("A vaccine trains immunity against a virus.", terms)).toBe(2);
    expect(countMatchedTerms("Vaccines protect against viruses.", terms)).toBe(2);
    expect(countMatchedTerms("A vaccine trains immunity.", terms)).toBe(1);
  });
});

describe("lexical retrieval over the real corpus", () => {
  it.each([
    ["what is a black hole?", "Black hole"],
    ["how do vaccines work", "Vaccine"],
    ["explain photosynthesis", "Photosynthesis"],
    ["Why did the Roman Empire fall?", "Fall of the Western Roman Empire"],
  ])("finds the relevant article for %j", (query, expected) => {
    expect(titles(lexicalSearch(query)).slice(0, 3)).toContain(expected);
  });

  it("finds both sides of a comparison question in the corpus", () => {
    const top = titles(lexicalSearch("compare the French Revolution and the Industrial Revolution")).slice(0, 2);
    expect(top).toEqual(expect.arrayContaining(["French Revolution", "Industrial Revolution"]));
  });

  it("regression: none of these were found by the old exact-phrase query", () => {
    for (const q of ["what is a black hole?", "how do vaccines work", "Why did the Roman Empire fall?"]) {
      expect(oldPhraseSearch(q)).toEqual([]);
    }
  });

  it("returns nothing for gibberish, and for questions the corpus has nothing on", () => {
    expect(lexicalSearch("asdfghjkl qwerty")).toEqual([]);
    expect(lexicalSearch("what is the airspeed velocity of an unladen swallow")).toEqual([]);
    expect(lexicalSearch("what is the best pizza topping in Tokyo?")).toEqual([]);
    expect(lexicalSearch("tell me something")).toEqual([]);
  });

  it("rejects documents that share only one word of a two-word topic", () => {
    const q = buildLexicalQuery("black holes")!;
    const hits = lexicalSearch("black holes");
    expect(hits.length).toBeGreaterThan(0);
    for (const h of hits) expect(countMatchedTerms(`${h.title} ${h.body}`, q.terms)).toBe(2);
  });

  it("never returns more than the limit that was requested", () => {
    expect(lexicalSearch("Why did the Roman Empire fall?", 3).length).toBeLessThanOrEqual(3);
  });

  it("is deterministic", () => {
    expect(lexicalSearch("Why did the Roman Empire fall?")).toEqual(lexicalSearch("Why did the Roman Empire fall?"));
  });
});

describe("hybrid ranking over real lexical hits", () => {
  it("a chunk found by both lexical and semantic search ranks first, as hybrid", () => {
    const lexical = lexicalSearch("what is a black hole?", 12);
    const blackHole = lexical.find((c) => c.title === "Black hole")!;
    const semantic: RetrievedChunk[] = [
      { ...blackHole, score: 0.62, matchType: "semantic" },
      { chunkId: "sem-only", docId: "sem-only", title: "Neutron star", body: "", score: 0.55, matchType: "semantic" },
    ];
    const fused = fuseRetrievalResults(lexical.slice(0, 12), semantic, 6);
    expect(fused[0].title).toBe("Black hole");
    expect(fused[0].matchType).toBe("hybrid");
    expect(fused.length).toBeLessThanOrEqual(6);
  });

  it("a semantic-only match survives when lexical search finds nothing", () => {
    const semantic: RetrievedChunk[] = [
      { chunkId: "s1", docId: "s1", title: "DNA", body: "", score: 0.65, matchType: "semantic" },
    ];
    // La premisa «sin resultados léxicos» se mide contra el corpus real:
    // hasta C-01 la pregunta era «How does DNA replication work?», pero
    // con el corpus de 858 documentos el artículo «Protein» (que trata la
    // replicación del ADN) ya supera la puerta léxica y la premisa dejó
    // de ser cierta. En la línea de packs la sustituta fue la rueda de
    // bicicleta; al traer el arreglo a este árbol (2026-11-01) esa
    // también mide falsa aquí: el «Tallinn–Tartu GP» del nivel completo
    // supera la puerta de ESTE árbol. La forma que queda es una
    // pregunta doméstica medida vacía en los tres niveles.
    expect(lexicalSearch("How do I unclog my bathroom sink?")).toEqual([]);
    expect(titles(fuseRetrievalResults([], semantic, 6))).toEqual(["DNA"]);
  });
});
