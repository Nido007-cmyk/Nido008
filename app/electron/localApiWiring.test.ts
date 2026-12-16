/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * El cableado de la API local en services.ts, leído como texto (la forma
 * de las baterías de cableado de la casa): cada pregunta de otra app
 * pasa por el mismo runTurn y los mismos deps de producción que el chat
 * (juez, respuestas de seguridad y política del agente intactos), con
 * las confirmaciones en la ventana de NIDO; comparte la guarda de un
 * turno a la vez; una respuesta parada no sale; y la bóveda la enciende
 * y la apaga.
 */
import { describe, expect, it } from "vitest";
import { readServicesSource } from "./servicesSource.testkit.js";

const src = readServicesSource();

function body(name: string): string {
  const start = src.indexOf(`async function ${name}(`);
  expect(start, name).toBeGreaterThan(-1);
  const next = src.indexOf("\nasync function ", start + 10);
  const nextFn = src.indexOf("\nfunction ", start + 10);
  const end = Math.min(...[next, nextFn].filter((i) => i > 0));
  return src.slice(start, end);
}

describe("API local · cableado del turno", () => {
  const turn = body("runLocalApiTurn");

  it("corre por runTurn con los deps de producción, como el chat", () => {
    expect(turn).toContain("await productionTurnDeps(");
    expect(turn).toContain("buildToolHandlers(");
    expect(turn).toContain("await runTurn(");
    // Las dos confirmaciones (la de la herramienta y la de la política)
    // van a la ventana de NIDO; ninguna se da por buena sin preguntar.
    expect(turn).toContain("const requestConfirm = (req: ConfirmRequest) =>\n      askConfirmInWindow(");
    expect(turn).toContain("onConfirmTool: (decision, action) => askConfirmInWindow(policyConfirmPayload(decision, action, lang))");
    expect(turn).not.toMatch(/requestConfirm\s*[:=]\s*\([^)]*\)\s*=>\s*(true|Promise\.resolve\(true\))/);
  });

  it("comparte la guarda de un turno a la vez con el chat y el banco", () => {
    expect(turn).toContain("if (!session)");
    expect(turn).toContain("if (benchInFlight || inFlightTurn || currentAbort)");
    expect(turn).toContain("currentAbort = abort;");
    expect(turn).toContain("inFlightTurn = p;");
    expect(turn).toContain("if (inFlightTurn === p) inFlightTurn = null;");
    expect(turn).toContain("if (currentAbort === abort) currentAbort = null;");
  });

  it("si la otra app cierra la conexión, el turno se para y la tarjeta pendiente se suelta", () => {
    expect(turn).toContain('signal.addEventListener("abort", onClientGone)');
    expect(turn).toMatch(/onClientGone = \(\) => \{\s*abort\.abort\(\);[\s\S]*?drainPendingConfirms\(\);/);
    expect(turn).toContain("signal: abort.signal");
  });

  it("una respuesta parada a medias no sale por la API", () => {
    expect(turn).toMatch(/if \(result\.stopped\) \{\s*(\/\/[^\n]*\n\s*)*return \{ ok: false/);
  });

  it("no guarda la pregunta como conversación ni toca el seguimiento del enrutador", () => {
    expect(turn).not.toContain("saveConversations");
    expect(turn).not.toContain("conversations.");
    expect(turn).not.toContain("beginUserTurn");
  });

  it("las herramientas del turno pasan por la guarda de escrituras de la API", () => {
    expect(turn).toContain("const handlers = guardLocalApiHandlers(buildToolHandlers({ requestConfirm }), requestConfirm, localApiString);");
    expect(turn).toMatch(/productionTurnDeps\(\{\s*handlers,/);
  });

  it("la vía determinista de guardar contactos usa el save_person que pregunta", () => {
    expect(turn).toContain("contactSave: ({ name, phone }) => handlers.save_person!({ name, ...(phone ? { phone } : {}) }),");
  });

  it("los mensajes de sistema de la otra app van detrás del prompt de NIDO, no en su lugar", () => {
    expect(turn).toMatch(/\$\{systemPrompt\}\\n\\n\$\{localApiString\("systemNoteLead"\)\}\\n\$\{request\.systemNote\}/);
  });
});

describe("API local · confirmación en la ventana", () => {
  const ask = src.slice(src.indexOf("function askConfirmInWindow("), src.indexOf("function askConfirmInWindow(") + 1500);

  it("sin ventana falla cerrado, y dice que la pide otra app", () => {
    expect(ask).toContain("if (!win) return Promise.resolve(false);");
    expect(ask).toContain('localApiString("confirmNote")');
    expect(ask).toContain('"local-api-policy" : "local-api-tool"');
  });
});

describe("API local · ciclo con la bóveda", () => {
  it("se enciende al desbloquear y se apaga al bloquear", () => {
    expect(src).toContain('runInBackground("API local al desbloquear", localApi.onUnlocked());');
    expect(src).toContain('runInBackground("API local al bloquear", localApi.onLocked());');
    expect(src).toContain("localApi.install();");
  });
});
