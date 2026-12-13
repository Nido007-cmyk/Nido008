/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * mdns.ts — ANUNCIAR Y BUSCAR OTROS NIDO EN LA RED LOCAL (DNS-SD sobre mDNS).
 *
 * Es la parte de NsdManager que usa `NidoLanManager.kt` del móvil, escrita
 * para Node sin dependencias: el mismo tipo de servicio (`_nidop2p._tcp`),
 * un nombre aleatorio `nido-xxxxxxxx` que no dice nada del dueño, ningún
 * registro TXT con datos (solo el TXT vacío que exige DNS-SD) y la misma
 * cota de 16 resoluciones pendientes. Un PC encuentra a un móvil y al revés.
 *
 * El anuncio solo dice «aquí hay un NIDO en este puerto». Quién es se
 * decide después, en el saludo cifrado y firmado del transporte: un
 * anuncio falso solo consigue un intento de conexión que no autentica.
 */

import { randomBytes } from "node:crypto";
import dgram from "node:dgram";
import {
  decodePacket,
  encodePacket,
  sameName,
  TYPE_A,
  TYPE_ANY,
  TYPE_PTR,
  TYPE_SRV,
  TYPE_TXT,
  type DnsPacket,
  type DnsRecord,
} from "./dnsPacket.js";
import { isLocalIpv4 } from "./lanFraming.js";

export const MDNS_GROUP = "224.0.0.251";
export const MDNS_PORT = 5353;
/** El tipo del móvil (`SERVICE_TYPE = "_nidop2p._tcp."`) en forma mDNS. */
export const SERVICE = "_nidop2p._tcp.local";
const TTL_SERVICE = 4500;
const TTL_HOST = 120;
/** Cota del móvil: la cola de resolución no crece sin límite. */
export const MAX_PENDING_RESOLVES = 16;
const QUERY_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 32_000, 60_000];

export interface MdnsSocket {
  send(msg: Buffer, port: number, address: string): void;
  onMessage(fn: (msg: Buffer, rinfo: { address: string; port: number }) => void): void;
  close(): void;
}

export interface MdnsOptions {
  /** La IPv4 local por la que se anuncia y se escucha. */
  localIp: string;
  /** El puerto TCP del servidor de mensajes. */
  port: number;
  /** Cuando aparece otro NIDO resuelto: su IP y su puerto. */
  onFound(ip: string, port: number, instance: string): void;
  /** ¿Esta IP es de este mismo equipo? (el `isMyself` del móvil). */
  isMyself(ip: string): boolean;
  /** Solo pruebas: socket en memoria y nombre fijo. */
  socket?: MdnsSocket;
  instanceName?: string;
  timers?: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout };
}

export function randomInstanceName(): string {
  return `nido-${randomBytes(4).toString("hex")}`;
}

/** Socket UDP real unido al grupo mDNS en la interfaz elegida. */
export async function openMdnsSocket(localIp: string): Promise<MdnsSocket> {
  const sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
  await new Promise<void>((resolve, reject) => {
    const onErr = (e: Error) => reject(e);
    sock.once("error", onErr);
    sock.bind(MDNS_PORT, () => {
      sock.off("error", onErr);
      resolve();
    });
  });
  try {
    sock.addMembership(MDNS_GROUP, localIp);
    sock.setMulticastInterface(localIp);
    sock.setMulticastTTL(255);
    sock.setMulticastLoopback(true);
  } catch (e) {
    sock.close();
    throw e;
  }
  sock.on("error", () => {
    /* un error de red no tumba la app: el anuncio se pierde y ya */
  });
  return {
    send: (msg, port, address) => sock.send(msg, port, address),
    onMessage: (fn) => sock.on("message", (msg, rinfo) => fn(msg, rinfo)),
    close: () => {
      try {
        sock.close();
      } catch {
        /* ya cerrado */
      }
    },
  };
}

interface Pending {
  instance: string;
  target?: string;
  port?: number;
}

export class NidoMdns {
  readonly instance: string;
  private readonly opts: MdnsOptions;
  private socket: MdnsSocket | null = null;
  private readonly hostName: string;
  private readonly pending = new Map<string, Pending>();
  private readonly addresses = new Map<string, string>();
  private readonly reported = new Set<string>();
  private queryTimer: ReturnType<typeof setTimeout> | null = null;
  private queryStep = 0;
  private stopped = false;
  private readonly timers: { setTimeout: typeof setTimeout; clearTimeout: typeof clearTimeout };

  constructor(opts: MdnsOptions) {
    this.opts = opts;
    this.instance = opts.instanceName ?? randomInstanceName();
    this.hostName = `${this.instance}.local`;
    this.timers = opts.timers ?? { setTimeout, clearTimeout };
  }

  get instanceFqdn(): string {
    return `${this.instance}.${SERVICE}`;
  }

  async start(): Promise<void> {
    this.socket = this.opts.socket ?? (await openMdnsSocket(this.opts.localIp));
    this.socket.onMessage((msg, rinfo) => this.onPacket(msg, rinfo.address));
    this.announce(TTL_SERVICE);
    this.query();
  }

  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    if (this.queryTimer) this.timers.clearTimeout(this.queryTimer);
    this.queryTimer = null;
    // Despedida (TTL 0): los demás borran el anuncio al instante.
    try {
      this.announce(0);
    } catch {
      /* socket ya cerrado */
    }
    this.socket?.close();
    this.socket = null;
    this.pending.clear();
  }

  private records(ttl: number): { answers: DnsRecord[]; additionals: DnsRecord[] } {
    return {
      answers: [{ name: SERVICE, type: TYPE_PTR, ttl, target: this.instanceFqdn }],
      additionals: [
        { name: this.instanceFqdn, type: TYPE_SRV, ttl: ttl === 0 ? 0 : TTL_HOST, flush: true, target: this.hostName, port: this.opts.port },
        { name: this.instanceFqdn, type: TYPE_TXT, ttl, flush: true },
        { name: this.hostName, type: TYPE_A, ttl: ttl === 0 ? 0 : TTL_HOST, flush: true, ip: this.opts.localIp },
      ],
    };
  }

  private send(p: DnsPacket): void {
    if (!this.socket) return;
    this.socket.send(encodePacket(p), MDNS_PORT, MDNS_GROUP);
  }

  private announce(ttl: number): void {
    const { answers, additionals } = this.records(ttl);
    this.send({ id: 0, response: true, questions: [], answers, additionals });
  }

  private query(): void {
    if (this.stopped) return;
    this.send({ id: 0, response: false, questions: [{ name: SERVICE, type: TYPE_PTR }], answers: [], additionals: [] });
    const wait = QUERY_BACKOFF_MS[Math.min(this.queryStep, QUERY_BACKOFF_MS.length - 1)]!;
    this.queryStep += 1;
    this.queryTimer = this.timers.setTimeout(() => this.query(), wait);
    (this.queryTimer as { unref?: () => void }).unref?.();
  }

  private onPacket(msg: Buffer, fromIp: string): void {
    if (this.stopped) return;
    const p = decodePacket(msg);
    if (!p) return;
    if (!p.response) {
      this.answerQuestions(p);
      return;
    }
    // Solo se aprende de equipos de la red local.
    if (!isLocalIpv4(fromIp)) return;
    this.learn([...p.answers, ...p.additionals]);
  }

  private answerQuestions(p: DnsPacket): void {
    const asksForUs = p.questions.some(
      (q) =>
        (sameName(q.name, SERVICE) && (q.type === TYPE_PTR || q.type === TYPE_ANY)) ||
        (sameName(q.name, this.instanceFqdn) && (q.type === TYPE_SRV || q.type === TYPE_TXT || q.type === TYPE_ANY)) ||
        (sameName(q.name, this.hostName) && (q.type === TYPE_A || q.type === TYPE_ANY)),
    );
    if (asksForUs) this.announce(TTL_SERVICE);
  }

  private learn(records: DnsRecord[]): void {
    for (const r of records) {
      if (r.type === TYPE_PTR && "target" in r && sameName(r.name, SERVICE)) {
        const inst = r.target;
        if (sameName(inst, this.instanceFqdn)) continue; // soy yo
        if (r.ttl === 0) {
          const k = inst.toLowerCase();
          this.pending.delete(k);
          for (const id of [...this.reported]) if (id.startsWith(`${k}|`)) this.reported.delete(id);
          continue;
        }
        if (!this.pending.has(inst.toLowerCase())) {
          if (this.pending.size >= MAX_PENDING_RESOLVES) continue;
          this.pending.set(inst.toLowerCase(), { instance: inst });
        }
      }
    }
    for (const r of records) {
      if (r.type === TYPE_SRV && "port" in r) {
        const p = this.pending.get(r.name.toLowerCase());
        if (p) {
          p.target = r.target;
          p.port = r.port;
        }
      } else if (r.type === TYPE_A && "ip" in r) {
        this.addresses.set(r.name.toLowerCase(), r.ip);
        if (this.addresses.size > 64) {
          const first = this.addresses.keys().next().value;
          if (first !== undefined) this.addresses.delete(first);
        }
      }
    }
    for (const [key, p] of this.pending) {
      if (!p.target || !p.port) {
        this.ask(p.instance, TYPE_SRV);
        continue;
      }
      const ip = this.addresses.get(p.target.toLowerCase());
      if (!ip) {
        this.ask(p.target, TYPE_A);
        continue;
      }
      if (!isLocalIpv4(ip) || p.port < 1 || p.port > 65535 || this.opts.isMyself(ip)) {
        this.pending.delete(key);
        continue;
      }
      const id = `${key}|${ip}|${p.port}`;
      this.pending.delete(key);
      if (this.reported.has(id)) continue;
      this.reported.add(id);
      if (this.reported.size > 256) this.reported.clear();
      try {
        this.opts.onFound(ip, p.port, p.instance);
      } catch {
        /* quien escucha no tumba el anuncio */
      }
    }
  }

  private ask(name: string, type: number): void {
    this.send({ id: 0, response: false, questions: [{ name, type }], answers: [], additionals: [] });
  }
}
