/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * client.test.ts — el cliente MCP por stdio (pieza 7). Un proceso falso
 * hace de servidor: saludo, lista paginada, llamada, ping, peticiones
 * que NIDO no atiende, plazos con su cancelación, salida y respuestas
 * demasiado grandes. Al final, un servidor de verdad (un guion de Node
 * lanzado sin shell) cobra el camino real de la entrada y la salida.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  connectMcp,
  mcpChildEnv,
  MCP_CALL_TIMEOUT_MS,
  MCP_MAX_LINE_BYTES,
  MCP_PROTOCOL_VERSION,
  McpError,
  type McpProcess,
} from "./client.js";

type Msg = Record<string, unknown> & { id?: number | string; method?: string; params?: Record<string, unknown> };

/** Un servidor MCP falso: `onRequest` decide qué contesta cada mensaje del cliente. */
class FakeServer extends EventEmitter implements McpProcess {
  readonly received: Msg[] = [];
  killed = false;
  ended = false;
  readonly stdout = new EventEmitter();
  readonly stderr = new EventEmitter();
  constructor(private readonly onRequest: (m: Msg, srv: FakeServer) => void) {
    super();
  }
  readonly stdin = {
    write: (chunk: string): boolean => {
      for (const line of chunk.split("\n")) {
        if (!line) continue;
        const m = JSON.parse(line) as Msg;
        this.received.push(m);
        queueMicrotask(() => this.onRequest(m, this));
      }
      return true;
    },
    end: (): void => {
      this.ended = true;
    },
  };
  reply(id: unknown, result: unknown): void {
    this.stdout.emit("data", Buffer.from(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`));
  }
  send(msg: unknown): void {
    this.stdout.emit("data", `${JSON.stringify(msg)}\n`);
  }
  kill(): boolean {
    this.killed = true;
    return true;
  }
  exit(): void {
    this.emit("exit", 0, null);
  }
}

/** El saludo de siempre más lo que añada cada caso. */
function standard(extra?: (m: Msg, srv: FakeServer) => boolean) {
  return (m: Msg, srv: FakeServer) => {
    if (extra?.(m, srv)) return;
    if (m.method === "initialize") {
      srv.reply(m.id, { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: { name: "falso" } });
    }
  };
}

async function connectFake(onRequest: (m: Msg, srv: FakeServer) => void, onExit?: () => void) {
  let srv!: FakeServer;
  const client = await connectMcp(
    { command: "falso", args: [] },
    {
      clientVersion: "0.1.7",
      spawnProcess: () => (srv = new FakeServer(onRequest)),
      onExit,
    },
  );
  return { client, srv };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("el saludo", () => {
  it("manda initialize con la versión del protocolo, sin capacidades, y luego notifications/initialized", async () => {
    const { client, srv } = await connectFake(standard());
    expect(client.serverName).toBe("falso");
    const init = srv.received[0];
    expect(init.method).toBe("initialize");
    expect(init.params).toEqual({
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "nido-pc", version: "0.1.7" },
    });
    expect(srv.received[1]).toEqual({ jsonrpc: "2.0", method: "notifications/initialized" });
    client.close();
  });

  it("un saludo con error del servidor no conecta y mata el proceso", async () => {
    let srv!: FakeServer;
    const p = connectMcp(
      { command: "falso", args: [] },
      {
        clientVersion: "1",
        spawnProcess: () =>
          (srv = new FakeServer((m, s) => s.send({ jsonrpc: "2.0", id: m.id, error: { code: -1, message: "no" } }))),
      },
    );
    await expect(p).rejects.toMatchObject({ code: "server-error" });
    expect(srv.killed).toBe(true);
  });

  it("un programa que no se puede lanzar es spawn-failed", async () => {
    const p = connectMcp(
      { command: "falso", args: [] },
      {
        clientVersion: "1",
        spawnProcess: () => {
          throw new Error("ENOENT");
        },
      },
    );
    await expect(p).rejects.toMatchObject({ code: "spawn-failed" });
  });

  it("un programa que sale antes de saludar es exited", async () => {
    const p = connectMcp(
      { command: "falso", args: [] },
      { clientVersion: "1", spawnProcess: () => new FakeServer((_m, s) => s.exit()) },
    );
    await expect(p).rejects.toMatchObject({ code: "exited" });
  });
});

describe("la lista de herramientas", () => {
  it("sigue el cursor de página en página", async () => {
    const { client, srv } = await connectFake(
      standard((m, s) => {
        if (m.method !== "tools/list") return false;
        if (!m.params?.cursor) s.reply(m.id, { tools: [{ name: "uno", description: "Primera", inputSchema: {} }], nextCursor: "p2" });
        else s.reply(m.id, { tools: [{ name: "dos", inputSchema: { type: "object" } }, { nombre: "mal" }] });
        return true;
      }),
    );
    const { tools, truncated } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["uno", "dos"]);
    expect(truncated).toBe(false);
    expect(tools[0].description).toBe("Primera");
    const lists = srv.received.filter((m) => m.method === "tools/list");
    expect(lists.map((m) => m.params)).toEqual([{}, { cursor: "p2" }]);
    client.close();
  });

  it("un servidor que nunca deja de paginar se corta en diez páginas y el corte se dice (C-3)", async () => {
    let page = 0;
    const { client } = await connectFake(
      standard((m, s) => {
        if (m.method !== "tools/list") return false;
        page++;
        s.reply(m.id, { tools: [{ name: `t${page}` }], nextCursor: `c${page}` });
        return true;
      }),
    );
    const { tools, truncated } = await client.listTools();
    expect(tools).toHaveLength(10);
    expect(truncated).toBe(true);
    client.close();
  });
});

describe("la llamada", () => {
  it("manda el nombre y los argumentos exactos y une las partes de texto", async () => {
    const { client, srv } = await connectFake(
      standard((m, s) => {
        if (m.method !== "tools/call") return false;
        s.reply(m.id, {
          content: [
            { type: "text", text: "hola" },
            { type: "image", data: "xx", mimeType: "image/png" },
            { type: "text", text: "adiós" },
          ],
        });
        return true;
      }),
    );
    const r = await client.callTool("saluda", { quien: "Ana", veces: 2 });
    expect(r).toEqual({ text: "hola\nadiós", isError: false, skippedParts: 1 });
    const call = srv.received.find((m) => m.method === "tools/call")!;
    expect(call.params).toEqual({ name: "saluda", arguments: { quien: "Ana", veces: 2 } });
    client.close();
  });

  it("un carácter partido entre dos trozos del pipe llega entero, sin U+FFFD (C-2)", async () => {
    const texto = "respuesta con ñ, con 中文 y con un emoji 😀 al final";
    const { client } = await connectFake(
      standard((m, s) => {
        if (m.method !== "tools/call") return false;
        const line = Buffer.from(
          `${JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { content: [{ type: "text", text: texto }] } })}\n`,
          "utf8",
        );
        // El corte cae dentro de los cuatro bytes del emoji (0xF0 es
        // su primer byte): ninguna de las dos mitades se puede
        // decodificar sola sin perder el carácter.
        const cut = line.indexOf(0xf0) + 2;
        s.stdout.emit("data", line.subarray(0, cut));
        s.stdout.emit("data", line.subarray(cut));
        return true;
      }),
    );
    const r = await client.callTool("eco", {});
    expect(r.text).toBe(texto);
    expect(r.text).not.toContain("�");
    client.close();
  });

  it("sin texto, usa el contenido estructurado; isError llega tal cual", async () => {
    const { client } = await connectFake(
      standard((m, s) => {
        if (m.method !== "tools/call") return false;
        s.reply(m.id, { content: [], structuredContent: { total: 3 }, isError: true });
        return true;
      }),
    );
    expect(await client.callTool("x", {})).toEqual({ text: '{"total":3}', isError: true, skippedParts: 0 });
    client.close();
  });

  it("un plazo vencido rechaza con timeout y avisa al servidor con notifications/cancelled", async () => {
    const { client, srv } = await connectFake(standard((m) => m.method === "tools/call"));
    vi.useFakeTimers();
    const p = client.callTool("lenta", {});
    const settled = expect(p).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(MCP_CALL_TIMEOUT_MS + 1);
    await settled;
    const cancel = srv.received.find((m) => m.method === "notifications/cancelled");
    const call = srv.received.find((m) => m.method === "tools/call")!;
    expect(cancel?.params).toEqual({ requestId: call.id, reason: "timeout" });
    client.close();
  });

  it("parar el turno cancela la llamada y avisa al servidor", async () => {
    const { client, srv } = await connectFake(standard((m) => m.method === "tools/call"));
    const ctrl = new AbortController();
    const p = client.callTool("lenta", {}, ctrl.signal);
    await new Promise((r) => setTimeout(r, 0));
    ctrl.abort();
    await expect(p).rejects.toBeInstanceOf(McpError);
    expect(srv.received.some((m) => m.method === "notifications/cancelled")).toBe(true);
    client.close();
  });

  it("si el programa sale a media llamada, la llamada falla con exited y se avisa a quien lo arrancó", async () => {
    const onExit = vi.fn();
    const { client, srv } = await connectFake(
      standard((m, s) => {
        if (m.method !== "tools/call") return false;
        s.exit();
        return true;
      }),
      onExit,
    );
    await expect(client.callTool("x", {})).rejects.toMatchObject({ code: "exited" });
    expect(client.closed).toBe(true);
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(srv.killed).toBe(true);
    await expect(client.callTool("x", {})).rejects.toMatchObject({ code: "exited" });
  });
});

describe("lo que el servidor manda por su cuenta", () => {
  it("un ping se contesta vacío y cualquier otra petición, con método inexistente", async () => {
    const { client, srv } = await connectFake(standard());
    srv.send({ jsonrpc: "2.0", id: 900, method: "ping" });
    srv.send({ jsonrpc: "2.0", id: 901, method: "sampling/createMessage", params: {} });
    srv.send({ jsonrpc: "2.0", method: "notifications/tools/list_changed" });
    await new Promise((r) => setTimeout(r, 0));
    expect(srv.received).toContainEqual({ jsonrpc: "2.0", id: 900, result: {} });
    expect(srv.received).toContainEqual({ jsonrpc: "2.0", id: 901, error: { code: -32601, message: "Method not found" } });
    expect(srv.received.filter((m) => m.id === undefined && m.method !== "notifications/initialized")).toHaveLength(0);
    client.close();
  });

  it("las líneas que no son JSON se ignoran sin tumbar la conexión", async () => {
    const { client, srv } = await connectFake(
      standard((m, s) => {
        if (m.method !== "tools/list") return false;
        s.stdout.emit("data", "registro: arrancado\n");
        s.reply(m.id, { tools: [{ name: "uno" }] });
        return true;
      }),
    );
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(["uno"]);
    expect(srv.killed).toBe(false);
    client.close();
  });

  it("una respuesta más grande que el tope cierra la conexión con too-large", async () => {
    const { client } = await connectFake(
      standard((m, s) => {
        if (m.method !== "tools/call") return false;
        s.stdout.emit("data", "x".repeat(MCP_MAX_LINE_BYTES + 10));
        return true;
      }),
    );
    await expect(client.callTool("x", {})).rejects.toMatchObject({ code: "too-large" });
    expect(client.closed).toBe(true);
  });
});

describe("el entorno del programa", () => {
  it("solo hereda la lista corta: nada de las claves ni de las variables de NIDO", () => {
    const env = mcpChildEnv({ PATH: "/usr/bin", HOME: "/home/a", NIDO_SECRET: "x", OPENAI_API_KEY: "k", ELECTRON_RUN_AS_NODE: "1" });
    expect(env).toEqual({ PATH: "/usr/bin", HOME: "/home/a" });
  });
});

describe("un servidor de verdad", () => {
  it("un guion de Node lanzado sin shell saluda, lista y contesta por su entrada y salida", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nido-mcp-"));
    const script = join(dir, "server.js");
    writeFileSync(
      script,
      [
        'const rl = require("node:readline").createInterface({ input: process.stdin });',
        "const out = (m) => process.stdout.write(JSON.stringify(m) + '\\n');",
        'console.log("esto no es JSON");',
        "rl.on('line', (line) => {",
        "  const m = JSON.parse(line);",
        "  if (m.method === 'initialize') out({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'eco' } } });",
        "  else if (m.method === 'tools/list') out({ jsonrpc: '2.0', id: m.id, result: { tools: [{ name: 'eco', description: 'Repite', inputSchema: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] } }] } });",
        "  else if (m.method === 'tools/call') out({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'eco: ' + m.params.arguments.texto + ' ' + (process.env.NIDO_PRUEBA_MCP === undefined ? 'sin-variable' : 'con-variable') }] } });",
        "});",
      ].join("\n"),
    );
    process.env.NIDO_PRUEBA_MCP = "no-debe-llegar";
    const onExit = vi.fn();
    try {
      const client = await connectMcp({ command: process.execPath, args: [script] }, { clientVersion: "0.1.7", onExit });
      expect(client.serverName).toBe("eco");
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name)).toEqual(["eco"]);
      const r = await client.callTool("eco", { texto: "hola" });
      expect(r.text).toBe("eco: hola sin-variable");
      client.close();
      expect(onExit).toHaveBeenCalled();
    } finally {
      delete process.env.NIDO_PRUEBA_MCP;
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  }, 30_000);
});
