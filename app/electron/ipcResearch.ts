/**
 * Los canales de investigación y la parada de la prueba de velocidad.
 * Salieron de installServices() en services.ts sin cambios.
 */
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { app } from "electron";
import { llamaEngine } from "../../src/inference/LlamaEngine.js";
import { buildToolHandlers } from "../../src/agent/tools/handlers.js";
import { planTurn, productionTurnDeps } from "../../src/turn/turnPipeline.js";
import { currentRateForEstimate, estimatePlanCost, planCoverage } from "../../src/services/researchPlan.js";
import { researchBudget, type ResearchBudget } from "../../src/services/researchBudgets.js";
import { getResearchReport } from "../../src/services/researchReports.js";
import { loadAllPackFacts } from "../../src/rag/packs.js";
import { benchAbort, conversations, handle, inFlightTurn, mcp, mcpString, prefs, session } from "./services.ts";

/** Registra estos canales; installServices() la llama en su sitio de siempre. */
export function registerResearchIpc(): void {
  // E-2 (curas de la auditoría de #118-B): la puerta de
  // parada del banco, en la forma exacta de
  // nido:turn-stop: sin guarda de sesión, porque parar es
  // siempre seguro. La corrida asienta por la invocación
  // original, que devuelve el resultado «sin medida».
  handle("nido:speed-bench-stop", async () => {
    benchAbort?.abort();
    return { ok: true };
  });

  // E10 (paso 4): el plan de investigación de un turno, antes
  // de enviarlo. La superficie lo pide con el modo activo: si
  // el turno se serviría por otra ruta o la segunda red
  // intercepta, el resultado lo dice y el envío corre normal;
  // si hay plan, la persona lo ve, lo edita y el envío lo trae
  // de vuelta en el payload de turn-send. Planear no crea
  // conversación ni toca el historial.
  handle("nido:research-plan", async (_event, args: { text: string; conversationId?: string | null }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (inFlightTurn) return { ok: false, reason: "turn-in-flight" };
    const deps = await productionTurnDeps({
      handlers: buildToolHandlers({
        requestConfirm: async () => false,
      }),
      packFacts: async () => {
        const all = await loadAllPackFacts();
        return { regions: all.regions, facts: all.facts };
      },
      // Pieza 7: el plan mira los mismos servidores MCP que el turno,
      // para no ofrecer plan a una pregunta que irá a sus herramientas.
      // Planear no llama a ninguna (sus confirmaciones dicen que no).
      mcpTools: mcp.turnTools(async () => false, mcpString),
    });
    const outcome = await planTurn(
      {
        query: args.text,
        lang: prefs.lang,
        systemPrompt: "",
        researchMode: true,
        // Lo que la persona dijo antes: «ya lo decidí» detrás de una crisis
        // recibe la ayuda, no un plan de investigación (crisisSeguimiento.ts).
        history: conversations.find((c) => c.id === args.conversationId)?.turns.map((t) => ({ role: t.role, content: t.text })),
      },
      deps,
    );
    return { ok: true, outcome };
  });

  // Cura 1 de la ronda 8: la re-estimación del plan editado.
  // El panel llama tras cada gesto discreto de edición
  // (añadir o quitar una subpregunta) y pinta lo que el
  // núcleo devuelve: la cobertura y el coste los calcula
  // aquí, con las funciones puras de researchPlan y la tasa
  // vigente, porque la aritmética y la tasa son del núcleo
  // y el renderizador no las replica. Es aritmética pura:
  // no toca el motor ni el turno, así que no lleva la
  // comprobación de turno en vuelo del canal hermano; la
  // guarda de sesión es la misma. Nace fuera de
  // QUIET_CHANNELS: es un canal de gesto, como
  // nido:research-plan, y rearma la inactividad como él.
  // El presupuesto viaja en la foto que el propio plan
  // trajo; si la foto no trae sus campos numéricos, se usa
  // el de la clase vigente.
  handle("nido:research-plan-reestimate", async (_event, args: { query: string; subQuestions: string[]; budget?: Partial<ResearchBudget> }) => {
    if (!session) return { ok: false, reason: "locked" };
    const photo = args.budget;
    const numeric = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
    const budget: ResearchBudget =
      photo &&
      numeric(photo.planMax) &&
      numeric(photo.subAnswerTokens) &&
      numeric(photo.contrastTokens) &&
      numeric(photo.synthesisTokens) &&
      numeric(photo.gapRounds) &&
      numeric(photo.gapSubQuestions)
        ? (photo as ResearchBudget)
        : researchBudget();
    const coverage = planCoverage(args.query, args.subQuestions);
    const est = estimatePlanCost(
      budget,
      args.subQuestions.length,
      currentRateForEstimate(budget, llamaEngine.getModelInfo()?.filename ?? null),
    );
    return { ok: true, coverage, estimatedTokens: est.tokens, estimatedSeconds: est.seconds };
  });

  // E10 (paso 5): la exportación del informe guardado, solo
  // por acción explícita de la persona sobre su turno: lee el
  // documento de la memoria cifrada y lo escribe como .md en
  // sus Descargas, con nombre desduplicado como el entregador
  // de colecciones. Nada se exporta solo.
  handle("nido:research-report-export", async (_event, args: { id: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    // H-P7: «no existe» y «no se pudo leer» no son la misma
    // respuesta: el catch viejo convertía el fallo en null
    // y un informe que existe se leía como si no existiera.
    let readFailed = false;
    const report = await getResearchReport(args.id).catch(() => {
      readFailed = true;
      return null;
    });
    if (readFailed) return { ok: false, reason: "read-failed" };
    if (!report) return { ok: false, reason: "not-found" };
    const downloads = app.getPath("downloads");
    const stamp = report.createdAt.slice(0, 10);
    let filename = `nido-investigacion-${stamp}.md`;
    let n = 2;
    while (existsSync(path.join(downloads, filename))) {
      filename = `nido-investigacion-${stamp}-${n}.md`;
      n += 1;
    }
    await writeFile(path.join(downloads, filename), report.document, "utf8");
    return { ok: true, delivered: filename };
  });
}
