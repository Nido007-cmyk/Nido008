/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */
import { describe, expect, it } from "vitest";
import { MAX_MESSAGES, parseChatRequest } from "./chatRequest.js";

describe("parseChatRequest", () => {
  it("toma el último mensaje de la persona como pregunta y el resto como historia", () => {
    const r = parseChatRequest({
      model: "nido",
      messages: [
        { role: "system", content: "Answer briefly." },
        { role: "user", content: "Hola" },
        { role: "assistant", content: "Hola, ¿en qué te ayudo?" },
        { role: "user", content: "¿Qué hago si me corto?" },
      ],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.request.query).toBe("¿Qué hago si me corto?");
    expect(r.request.history).toEqual([
      { role: "user", content: "Hola" },
      { role: "assistant", content: "Hola, ¿en qué te ayudo?" },
    ]);
    expect(r.request.systemNote).toBe("Answer briefly.");
    expect(r.request.stream).toBe(false);
  });

  it("lee la lista de partes de texto y junta los mensajes de sistema y de desarrollador", () => {
    const r = parseChatRequest({
      stream: true,
      messages: [
        { role: "developer", content: "A" },
        { role: "system", content: [{ type: "text", text: "B" }] },
        { role: "user", content: [{ type: "text", text: "uno" }, { type: "text", text: "dos" }] },
      ],
    });
    expect(r.ok && r.request).toEqual({ query: "uno\ndos", history: [], systemNote: "A\n\nB", stream: true });
  });

  it("acepta y no aplica los ajustes de generación", () => {
    const r = parseChatRequest({
      messages: [{ role: "user", content: "hola" }],
      temperature: 0.2,
      max_tokens: 50,
      top_p: 0.9,
      tools: [],
      tool_choice: "none",
      n: 1,
      response_format: { type: "text" },
    });
    expect(r.ok).toBe(true);
  });

  it.each([
    ["tools", { tools: [{ type: "function", function: { name: "x" } }] }],
    ["functions", { functions: [{ name: "x" }] }],
    ["tool_choice", { tool_choice: "auto" }],
    ["n", { n: 2 }],
    ["response_format", { response_format: { type: "json_object" } }],
  ])("rechaza en llano lo que NIDO no hace: %s", (param, extra) => {
    const r = parseChatRequest({ messages: [{ role: "user", content: "hola" }], ...extra });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.status).toBe(400);
    expect(r.error.code).toBe("unsupported_parameter");
    expect(r.error.param).toBe(param);
  });

  it("rechaza imágenes y resultados de herramientas de la app que llama", () => {
    const img = parseChatRequest({
      messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: "data:," } }] }],
    });
    expect(!img.ok && img.error.code).toBe("unsupported_content");
    const tool = parseChatRequest({
      messages: [
        { role: "user", content: "hola" },
        { role: "tool", content: "x", tool_call_id: "1" },
        { role: "user", content: "y" },
      ],
    });
    expect(!tool.ok && tool.error.code).toBe("unsupported_parameter");
    const calls = parseChatRequest({
      messages: [
        { role: "assistant", content: null, tool_calls: [{ id: "1" }] },
        { role: "user", content: "y" },
      ],
    });
    expect(!calls.ok && calls.error.param).toBe("messages[0].tool_calls");
  });

  it.each([
    ["cuerpo que no es objeto", []],
    ["sin mensajes", {}],
    ["mensajes vacíos", { messages: [] }],
    ["último mensaje del asistente", { messages: [{ role: "user", content: "a" }, { role: "assistant", content: "b" }] }],
    ["último mensaje de sistema", { messages: [{ role: "user", content: "a" }, { role: "system", content: "b" }] }],
    ["pregunta vacía", { messages: [{ role: "user", content: "   " }] }],
    ["papel desconocido", { messages: [{ role: "robot", content: "a" }] }],
    ["stream que no es booleano", { stream: "yes", messages: [{ role: "user", content: "a" }] }],
  ])("rechaza peticiones mal formadas: %s", (_name, body) => {
    const r = parseChatRequest(body);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.status).toBe(400);
  });

  it("pone tope al número de mensajes y al tamaño total", () => {
    const many = Array.from({ length: MAX_MESSAGES + 1 }, () => ({ role: "user", content: "a" }));
    expect(parseChatRequest({ messages: many }).ok).toBe(false);
    const huge = parseChatRequest({ messages: [{ role: "user", content: "a".repeat(200_001) }] });
    expect(huge.ok).toBe(false);
  });
});
