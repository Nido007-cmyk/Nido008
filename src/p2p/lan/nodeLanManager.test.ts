/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * nodeLanManager.test.ts — las defensas del servidor Wi-Fi local de PC,
 * con sockets TCP de verdad en 127.0.0.1 (solo se admite como red local
 * en pruebas). Son las mismas que `NidoLanManager.kt` del móvil: solo red
 * local, tope de conexiones por dirección, tarifa de accepts, saludo
 * pequeño y plazos de lectura hasta que el saludo se autentica.
 */
import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { header, MAX_HANDSHAKE_FRAME_BYTES } from "./lanFraming.js";
import {
  MAX_ACCEPTS_PER_IP_WINDOW,
  MAX_CONNECTIONS_PER_IP,
  NodeLanManager,
  type LanListener,
  type LanManagerDeps,
} from "./nodeLanManager.js";

interface Events {
  connected: string[];
  frames: string[];
  disconnected: string[];
  errors: string[];
  logs: string[];
}

const managers: NodeLanManager[] = [];
const sockets: net.Socket[] = [];

afterEach(async () => {
  for (const s of sockets.splice(0)) s.destroy();
  for (const m of managers.splice(0)) await m.shutdown();
});

function makeManager(extra: LanManagerDeps = {}): { mgr: NodeLanManager; ev: Events } {
  const ev: Events = { connected: [], frames: [], disconnected: [], errors: [], logs: [] };
  const listener: LanListener = {
    onDeviceFound: () => {},
    onConnected: (a) => ev.connected.push(a),
    onFrame: (_a, b64) => ev.frames.push(Buffer.from(b64, "base64").toString()),
    onDisconnected: (a) => ev.disconnected.push(a),
    onError: (m) => ev.errors.push(m),
  };
  const mgr = new NodeLanManager(() => listener, {
    allowLoopbackForTests: true,
    startMdns: async () => ({ stop: () => {} }),
    log: (m) => ev.logs.push(m),
    ...extra,
  });
  managers.push(mgr);
  return { mgr, ev };
}

function rawClient(port: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const s = net.connect({ host: "127.0.0.1", port }, () => resolve(s));
    s.once("error", reject);
    sockets.push(s);
  });
}

function closed(s: net.Socket, ms = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    if (s.destroyed) return resolve(true);
    const t = setTimeout(() => resolve(false), ms);
    s.once("close", () => {
      clearTimeout(t);
      resolve(true);
    });
    s.on("error", () => {});
    s.resume();
  });
}

async function until(cond: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (cond()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("Se agotó la espera");
}

const frame = (s: string) => Buffer.concat([header(Buffer.byteLength(s)), Buffer.from(s)]);

describe("NodeLanManager", () => {
  it("sin red local no arranca y lo dice", async () => {
    const { mgr } = makeManager({ interfaces: () => [{ address: "8.8.8.8", prefix: 24, name: "eth0" }] });
    await expect(mgr.start()).rejects.toThrow(/red local/);
  });

  it("solo conecta a direcciones de la red local", async () => {
    const { mgr } = makeManager();
    await expect(mgr.connect("LAN:8.8.8.8:4000")).rejects.toThrow(/red local/);
    await expect(mgr.connect("AA:BB:CC:DD:EE:FF")).rejects.toThrow();
  });

  it("dos gestores se conectan y se pasan marcos en los dos sentidos", async () => {
    const a = makeManager();
    const b = makeManager();
    await b.mgr.start();
    const addr = `LAN:127.0.0.1:${b.mgr.port}`;
    await a.mgr.connect(addr);
    await until(() => b.ev.connected.length === 1);
    await a.mgr.sendFrame(addr, Buffer.from("hola"));
    await until(() => b.ev.frames.includes("hola"));
    await b.mgr.sendFrame(b.ev.connected[0]!, Buffer.from("qué tal"));
    await until(() => a.ev.frames.includes("qué tal"));
  });

  it("un saludo más grande de 4 KB cierra la conexión", async () => {
    const { mgr, ev } = makeManager();
    await mgr.start();
    const s = await rawClient(mgr.port);
    s.write(header(MAX_HANDSHAKE_FRAME_BYTES + 1));
    expect(await closed(s)).toBe(true);
    await until(() => ev.disconnected.length === 1);
    expect(ev.logs.some((l) => /demasiado grande/.test(l))).toBe(true);
  });

  it("un marco de largo cero cierra la conexión y avisa", async () => {
    const { mgr, ev } = makeManager();
    await mgr.start();
    const s = await rawClient(mgr.port);
    s.write(header(0));
    expect(await closed(s)).toBe(true);
    expect(ev.errors.some((e) => /inválido/.test(e))).toBe(true);
  });

  it(`no admite más de ${MAX_CONNECTIONS_PER_IP} conexiones desde la misma dirección`, async () => {
    const { mgr } = makeManager();
    await mgr.start();
    const kept = [await rawClient(mgr.port), await rawClient(mgr.port)];
    await until(() => mgr.status().connections === 2);
    const extra = await rawClient(mgr.port);
    expect(await closed(extra)).toBe(true);
    expect(mgr.status().connections).toBe(2);
    expect(kept.every((k) => !k.destroyed)).toBe(true);
  });

  it("corta en seco a quien abre conexiones sin parar", async () => {
    const { mgr, ev } = makeManager({ now: () => 1_000 });
    await mgr.start();
    for (let i = 0; i < MAX_ACCEPTS_PER_IP_WINDOW + 1; i++) {
      const s = await rawClient(mgr.port);
      s.on("error", () => {});
    }
    await until(() => ev.logs.some((l) => /tarifa de accepts/.test(l)));
  });

  it("si nadie completa el saludo a tiempo, la conexión se cierra", async () => {
    const { mgr } = makeManager({ timeoutsForTests: { handshakeMs: 100, authGraceMs: 100 } });
    await mgr.start();
    const s = await rawClient(mgr.port);
    expect(await closed(s, 2000)).toBe(true);
  });

  it("tras el saludo hay un plazo para autenticarse; autenticada, ya no caduca", async () => {
    const { mgr, ev } = makeManager({ timeoutsForTests: { handshakeMs: 2000, authGraceMs: 150 } });
    await mgr.start();
    const slow = await rawClient(mgr.port);
    slow.write(Buffer.concat([frame("h1"), frame("h2")]));
    expect(await closed(slow, 2000)).toBe(true);

    const ok = await rawClient(mgr.port);
    ok.write(Buffer.concat([frame("h1"), frame("h2")]));
    await until(() => ev.frames.filter((f) => f === "h2").length === 2);
    mgr.markAuthenticated(ev.connected[ev.connected.length - 1]!);
    expect(await closed(ok, 600)).toBe(false);
  });

  it("al apagarse cierra todo sin esperar a nadie", async () => {
    const { mgr, ev } = makeManager();
    await mgr.start();
    const s = await rawClient(mgr.port);
    await until(() => mgr.status().connections === 1);
    const t0 = Date.now();
    await mgr.shutdown();
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(await closed(s)).toBe(true);
    expect(ev.disconnected).toHaveLength(1);
    expect(mgr.status().active).toBe(false);
  });
});
