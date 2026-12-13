/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * mdns.test.ts — el anuncio mDNS de PC sobre un bus multicast en memoria.
 * Dos NIDO se encuentran solos, nadie se encuentra a sí mismo, la
 * despedida borra el anuncio, y lo que llega de fuera de la red local o
 * mal formado no se aprende.
 */
import { afterEach, describe, expect, it } from "vitest";
import { encodePacket, TYPE_A, TYPE_PTR, TYPE_SRV } from "./dnsPacket.js";
import { MAX_PENDING_RESOLVES, NidoMdns, SERVICE, type MdnsSocket } from "./mdns.js";

type Handler = (msg: Buffer, rinfo: { address: string; port: number }) => void;

/** Bus multicast: cada envío llega a todos, también al que lo mandó (loopback). */
class Bus {
  private readonly members: { ip: string; fn: Handler | null; closed: boolean }[] = [];
  sent = 0;

  socket(ip: string): MdnsSocket {
    const m = { ip, fn: null as Handler | null, closed: false };
    this.members.push(m);
    return {
      send: (msg) => {
        if (m.closed) return;
        this.sent += 1;
        for (const other of this.members) {
          if (other.closed || !other.fn) continue;
          const fn = other.fn;
          queueMicrotask(() => fn(Buffer.from(msg), { address: ip, port: 5353 }));
        }
      },
      onMessage: (fn) => {
        m.fn = fn;
      },
      close: () => {
        m.closed = true;
      },
    };
  }

  /** Inyecta un paquete como si viniera de `fromIp`. */
  inject(fromIp: string, msg: Buffer): void {
    for (const other of this.members) {
      if (other.closed || !other.fn) continue;
      const fn = other.fn;
      queueMicrotask(() => fn(Buffer.from(msg), { address: fromIp, port: 5353 }));
    }
  }
}

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

const live: NidoMdns[] = [];
afterEach(() => {
  for (const m of live.splice(0)) m.stop();
});

function node(bus: Bus, ip: string, port: number, name: string, found: [string, number][]): NidoMdns {
  const m = new NidoMdns({
    localIp: ip,
    port,
    instanceName: name,
    socket: bus.socket(ip),
    isMyself: (x) => x === ip,
    onFound: (fip, fport) => found.push([fip, fport]),
  });
  live.push(m);
  return m;
}

describe("NidoMdns", () => {
  it("dos NIDO de la misma red se encuentran, cada uno una sola vez", async () => {
    const bus = new Bus();
    const fa: [string, number][] = [];
    const fb: [string, number][] = [];
    await node(bus, "192.168.1.10", 40001, "nido-aaaa0001", fa).start();
    await node(bus, "192.168.1.20", 40002, "nido-bbbb0002", fb).start();
    await settle();
    expect(fa).toEqual([["192.168.1.20", 40002]]);
    expect(fb).toEqual([["192.168.1.10", 40001]]);
  });

  it("nadie se anuncia a sí mismo", async () => {
    const bus = new Bus();
    const found: [string, number][] = [];
    await node(bus, "192.168.1.10", 40001, "nido-solo0001", found).start();
    await settle();
    expect(found).toEqual([]);
  });

  it("tras la despedida, el mismo NIDO vuelve a anunciarse y se encuentra otra vez", async () => {
    const bus = new Bus();
    const fa: [string, number][] = [];
    await node(bus, "192.168.1.10", 40001, "nido-aaaa0001", fa).start();
    const b1 = node(bus, "192.168.1.20", 40002, "nido-bbbb0002", []);
    await b1.start();
    await settle();
    b1.stop();
    await settle();
    await node(bus, "192.168.1.20", 40002, "nido-bbbb0002", []).start();
    await settle();
    expect(fa).toEqual([
      ["192.168.1.20", 40002],
      ["192.168.1.20", 40002],
    ]);
  });

  it("no aprende de equipos fuera de la red local ni de direcciones públicas", async () => {
    const bus = new Bus();
    const found: [string, number][] = [];
    await node(bus, "192.168.1.10", 40001, "nido-aaaa0001", found).start();
    const announce = (ip: string, inst: string) =>
      encodePacket({
        id: 0,
        response: true,
        questions: [],
        answers: [{ name: SERVICE, type: TYPE_PTR, ttl: 120, target: `${inst}.${SERVICE}` }],
        additionals: [
          { name: `${inst}.${SERVICE}`, type: TYPE_SRV, ttl: 120, target: `${inst}.local`, port: 40009 },
          { name: `${inst}.local`, type: TYPE_A, ttl: 120, ip },
        ],
      });
    bus.inject("8.8.8.8", announce("192.168.1.30", "nido-fuera001"));
    bus.inject("192.168.1.30", announce("8.8.8.8", "nido-publi001"));
    await settle();
    expect(found).toEqual([]);
  });

  it("paquetes basura no rompen nada", async () => {
    const bus = new Bus();
    const found: [string, number][] = [];
    await node(bus, "192.168.1.10", 40001, "nido-aaaa0001", found).start();
    bus.inject("192.168.1.30", Buffer.from("basura"));
    bus.inject("192.168.1.30", Buffer.alloc(0));
    await settle();
    expect(found).toEqual([]);
  });

  it("la lista de anuncios a medio resolver tiene tope", async () => {
    const bus = new Bus();
    const m = node(bus, "192.168.1.10", 40001, "nido-aaaa0001", []);
    await m.start();
    const answers = Array.from({ length: 40 }, (_, i) => ({
      name: SERVICE,
      type: TYPE_PTR,
      ttl: 120,
      target: `nido-x${String(i).padStart(7, "0")}.${SERVICE}`,
    })) as Parameters<typeof encodePacket>[0]["answers"];
    bus.inject("192.168.1.30", encodePacket({ id: 0, response: true, questions: [], answers, additionals: [] }));
    await settle();
    expect((m as unknown as { pending: Map<string, unknown> }).pending.size).toBe(MAX_PENDING_RESOLVES);
  });
});
