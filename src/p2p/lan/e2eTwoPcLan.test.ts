/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * e2eTwoPcLan.test.ts — DOS NIDO PC DE PUNTA A PUNTA POR TCP DE VERDAD.
 *
 * La misma prueba que `e2eTwoPhones.test.ts` del móvil (emparejar,
 * conectar, chatear en los dos sentidos con todo activado), pero sin cable
 * simulado: cada NIDO tiene su gestor de Wi-Fi local de Node con su
 * servidor TCP real, y los frames viajan por sockets de verdad en este
 * equipo (127.0.0.1, que solo se admite como red local en pruebas). El
 * mensajero, el transporte, el saludo sellado y el cifrado son el código
 * del móvil sin tocar. El anuncio mDNS se sustituye por un registro:
 * su prueba propia está en `mdns.test.ts`.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../agent/memory/memoryStore.js", async () => {
  const { p2pMemoryStoreModuleRouted } = await import("../p2pMemoryMock.js");
  return p2pMemoryStoreModuleRouted();
});

import { makeP2PMem, setP2PMemResolver, type P2PMem } from "../p2pMemoryMock.js";
import { createMemorySecureBackend, setTestSecureBackend, type SecureBackend } from "../../privacy/keyManager.js";
import { resetFeatureFlagsForTests } from "../../config/featureFlags.js";
import { NidoMessenger } from "../messenger.js";
import { NidoBluetoothTransport, type NidoP2PBindings } from "../nativeTransport.js";
import { makeMemoryHelloNonceCache } from "../nonceCache.js";
import type { P2PTransport } from "../transport.js";
import { createNodeP2PBindings, type NodeP2PBindings } from "./nodeP2PBindings.js";

interface PcCtx {
  name: string;
  mem: P2PMem;
  backend: SecureBackend;
}

const als = new AsyncLocalStorage<PcCtx>();

interface Pc {
  ctx: PcCtx;
  real: NodeP2PBindings;
  m: NidoMessenger;
  pk: string;
  /** Frames que este NIDO puso en el socket (base64). */
  wire: string[];
  run<T>(fn: () => Promise<T>): Promise<T>;
}

const live: Pc[] = [];

function makePc(name: string): Pc {
  const ctx: PcCtx = { name, mem: makeP2PMem(), backend: createMemorySecureBackend() };
  const real = createNodeP2PBindings({
    allowLoopbackForTests: true,
    startMdns: async () => ({ stop: () => {} }),
  });
  const wire: string[] = [];
  // Mismo módulo, con cada evento de red devuelto al contexto de su NIDO
  // (cada uno tiene su propia base y su propia caja fuerte).
  const bindings: NidoP2PBindings = {
    ...real,
    sendFrame: async (address: string, base64: string) => {
      wire.push(base64);
      await real.sendFrame(address, base64);
    },
    addListener: ((event: string, fn: (e: never) => void) =>
      (real.addListener as (e: string, f: (p: never) => void) => () => void)(event, (payload: never) =>
        als.run(ctx, () => fn(payload)),
      )) as NidoP2PBindings["addListener"],
  };
  const transport = new NidoBluetoothTransport(bindings, { nonceCache: makeMemoryHelloNonceCache() });
  const pc: Pc = {
    ctx,
    real,
    m: new NidoMessenger(transport as unknown as P2PTransport),
    pk: "",
    wire,
    run: <T,>(fn: () => Promise<T>) => als.run(ctx, fn),
  };
  live.push(pc);
  return pc;
}

async function until(cond: () => Promise<boolean> | boolean, what: string, ms = 10000): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Se agotó la espera: ${what}`);
}

async function inboxTexts(p: Pc): Promise<string[]> {
  const msgs = await p.run(() => p.m.readInbox());
  return msgs.filter((m) => m.dir === "in").map((m) => m.text);
}

async function pairAndConnect(): Promise<{ ana: Pc; beto: Pc }> {
  const ana = makePc("Ana");
  const beto = makePc("Beto");
  ana.pk = (await ana.run(() => ana.m.ensureIdentity("Ana"))).pkHex;
  beto.pk = (await beto.run(() => beto.m.ensureIdentity("Beto"))).pkHex;
  const codeAna = await ana.run(() => ana.m.myPairingCode());
  const codeBeto = await beto.run(() => beto.m.myPairingCode());
  expect(await ana.run(() => ana.m.pairWith(codeBeto))).not.toBeNull();
  expect(await beto.run(() => beto.m.pairWith(codeAna))).not.toBeNull();
  await ana.run(() => ana.m.startLink());
  await beto.run(() => beto.m.startLink());
  expect(beto.real.lan.port).toBeGreaterThan(0);
  await ana.run(() => ana.m.connectPeer(`LAN:127.0.0.1:${beto.real.lan.port}`, { targetPkHex: beto.pk }));
  await until(
    async () =>
      (await ana.run(async () => ana.m.connectedPeers().includes(beto.pk))) &&
      (await beto.run(async () => beto.m.connectedPeers().includes(ana.pk))),
    "los dos NIDO conectados",
  );
  return { ana, beto };
}

beforeEach(() => {
  resetFeatureFlagsForTests();
  setP2PMemResolver(() => als.getStore()?.mem ?? null);
  const routed: SecureBackend = {
    getItemAsync: (k) => als.getStore()!.backend.getItemAsync(k),
    setItemAsync: (k, v) => als.getStore()!.backend.setItemAsync(k, v),
    deleteItemAsync: (k) => als.getStore()!.backend.deleteItemAsync(k),
  };
  setTestSecureBackend(routed);
});

afterEach(async () => {
  for (const p of live.splice(0)) await p.real.shutdown().catch(() => {});
  setP2PMemResolver(null);
  setTestSecureBackend(null);
});

describe("dos NIDO PC por Wi-Fi local, sockets de verdad", () => {
  it("emparejar, conectar y chatear en los dos sentidos con todo activado", async () => {
    const { ana, beto } = await pairAndConnect();
    await ana.run(() => ana.m.sendChat("Beto", "hola Beto"));
    await until(async () => (await inboxTexts(beto)).includes("hola Beto"), "Beto recibe");
    await beto.run(() => beto.m.sendChat("Ana", "hola Ana"));
    await until(async () => (await inboxTexts(ana)).includes("hola Ana"), "Ana recibe");
    for (let i = 0; i < 5; i++) {
      await ana.run(() => ana.m.sendChat("Beto", `a${i}`));
      await beto.run(() => beto.m.sendChat("Ana", `b${i}`));
    }
    await until(async () => (await inboxTexts(beto)).includes("a4"), "ráfaga a Beto");
    await until(async () => (await inboxTexts(ana)).includes("b4"), "ráfaga a Ana");
    expect(await ana.run(async () => ana.m.sessionUsesV5(beto.pk))).toBe(true);

    // Lo que viajó por el socket no lleva la identidad de nadie.
    for (const b64 of [...ana.wire, ...beto.wire]) {
      const raw = Buffer.from(b64, "base64");
      for (const pk of [ana.pk, beto.pk]) {
        expect(raw.toString("utf8").includes(pk)).toBe(false);
        expect(raw.toString("hex").includes(pk)).toBe(false);
      }
    }
  }, 30000);

  it("si el otro NIDO desaparece de la red, el mensaje queda en la cola y no se finge entregado", async () => {
    const { ana, beto } = await pairAndConnect();
    // Beto apaga su Wi-Fi local (sockets y servidor cerrados). No se usa
    // destroy(): invalida a todas las instancias del proceso a propósito
    // (Clear All Data), y aquí conviven dos NIDO en el mismo proceso.
    await beto.real.shutdown();
    await until(
      async () => !(await ana.run(async () => ana.m.connectedPeers().includes(beto.pk))),
      "Ana ve a Beto desconectado",
    );
    const r = await ana.run(() => ana.m.sendChat("Beto", "¿sigues ahí?"));
    expect(r.queued).toBe(true);
    expect(await inboxTexts(beto)).not.toContain("¿sigues ahí?");

    // Beto vuelve a la red (otro puerto): al reconectar, la cola sale sola.
    await beto.run(() => beto.m.startLink());
    expect(beto.real.lan.port).toBeGreaterThan(0);
    await ana.run(() => ana.m.connectPeer(`LAN:127.0.0.1:${beto.real.lan.port}`, { targetPkHex: beto.pk }));
    await until(async () => (await inboxTexts(beto)).includes("¿sigues ahí?"), "la cola llega a Beto al volver");
  }, 30000);
});
