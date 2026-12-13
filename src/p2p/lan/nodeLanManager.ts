/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * nodeLanManager.ts — MENSAJES NIDO POR WI-FI LOCAL EN PC (el NidoLanManager
 * del móvil, en Node).
 *
 * Copia fiel de `modules/nido-p2p/.../NidoLanManager.kt`, con las mismas
 * defensas, porque el servidor escucha a cualquiera de la red local antes de
 * saber quién es:
 *
 * - solo IPv4 privadas o de enlace local, y de la misma subred que la
 *   interfaz por la que llegan (si no se puede comprobar, se rechaza);
 * - como mucho 8 conexiones, y 2 por dirección;
 * - tarifa de conexiones aceptadas: 12 por dirección y 48 en total cada 10 s;
 * - 20 s para completar el saludo; tras el segundo frame, 30 s de gracia
 *   hasta que el transporte confirma la identidad (`markAuthenticated`);
 * - los dos primeros frames, 4 KB como mucho; ninguno pasa de 256 KB.
 *
 * Lo que entra son bytes sin autenticar: el transporte de TypeScript
 * (`nativeTransport.ts`, el mismo del móvil) hace el saludo firmado y el
 * cifrado. Aquí solo se mueven frames. El registro del sistema nunca guarda
 * la dirección del otro: con quién se habla no sale de la app.
 */

import net from "node:net";
import os from "node:os";
import {
  FrameReader,
  formatAddress,
  HANDSHAKE_FRAMES,
  isLocalIpv4,
  LAN_PREFIX,
  parseLanAddress,
  plainIpv4,
  sameSubnet,
  sendable,
} from "./lanFraming.js";
import { NidoMdns } from "./mdns.js";

export const CONNECT_TIMEOUT_MS = 5_000;
export const MAX_CONNECTIONS = 8;
export const MAX_CONNECTIONS_PER_IP = 2;
export const HANDSHAKE_READ_TIMEOUT_MS = 20_000;
export const AUTH_GRACE_TIMEOUT_MS = 30_000;
export const ACCEPT_WINDOW_MS = 10_000;
export const MAX_ACCEPTS_PER_IP_WINDOW = 12;
export const MAX_ACCEPTS_GLOBAL_WINDOW = 48;
/** El nombre que el móvil da a un NIDO encontrado por Wi-Fi local. */
export const LAN_DEVICE_NAME = "NIDO Wi-Fi";

export interface LanListener {
  onDeviceFound(address: string, name: string | null): void;
  onConnected(address: string, name: string | null, incoming: boolean): void;
  onFrame(address: string, base64: string): void;
  onDisconnected(address: string): void;
  onError(message: string): void;
}

export interface LanInterface {
  address: string;
  /** Longitud del prefijo de red (24 para 255.255.255.0). */
  prefix: number;
  name: string;
}

export interface LanManagerDeps {
  /** Interfaces IPv4 del equipo (por defecto, las de `os.networkInterfaces()`). */
  interfaces?: () => LanInterface[];
  /** Arranque del anuncio mDNS (por defecto, el real). Las pruebas lo sustituyen. */
  startMdns?: (o: {
    localIp: string;
    port: number;
    onFound: (ip: string, port: number) => void;
    isMyself: (ip: string) => boolean;
  }) => Promise<{ stop(): void }>;
  /**
   * Solo pruebas (NODE_ENV === "test"): acepta 127.0.0.1 como red local para
   * poder probar dos NIDO en el mismo equipo. Fuera de pruebas no hace nada.
   */
  allowLoopbackForTests?: boolean;
  /** Solo pruebas (NODE_ENV === "test"): plazos de lectura acortados. */
  timeoutsForTests?: { handshakeMs: number; authGraceMs: number };
  now?: () => number;
  log?: (msg: string) => void;
}

/** Adaptadores virtuales que no son la red de casa ni de la oficina. */
const VIRTUAL_IFACE_RE = /(vethernet|virtualbox|vmware|vmnet|docker|br-|veth|utun|tun|tap|wsl|hyper-v|zerotier|tailscale|loopback)/i;

function prefixOf(netmask: string): number {
  return netmask
    .split(".")
    .map((o) => Number(o).toString(2).replace(/0/g, "").length)
    .reduce((a, b) => a + b, 0);
}

export function systemInterfaces(): LanInterface[] {
  const out: LanInterface[] = [];
  const all = os.networkInterfaces();
  for (const [name, list] of Object.entries(all)) {
    for (const a of list ?? []) {
      if (a.family !== "IPv4" || a.internal) continue;
      const prefix = a.cidr ? Number(a.cidr.split("/")[1]) : prefixOf(a.netmask);
      out.push({ address: a.address, prefix, name });
    }
  }
  return out;
}

class LanConnection {
  readonly address: string;
  private readonly socket: net.Socket;
  private readonly reader = new FrameReader();
  private closed = false;
  private authenticated = false;

  constructor(
    address: string,
    socket: net.Socket,
    private readonly mgr: NodeLanManager,
  ) {
    this.address = address;
    this.socket = socket;
  }

  start(): void {
    this.socket.setTimeout(this.mgr.handshakeTimeoutMs());
    this.socket.on("timeout", () => this.close());
    this.socket.on("data", (chunk: Buffer) => this.onData(chunk));
    this.socket.on("error", () => this.close());
    this.socket.on("close", () => {
      this.close();
      this.mgr.onConnectionClosed(this);
    });
  }

  markAuthenticated(): void {
    this.authenticated = true;
    this.socket.setTimeout(0);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.socket.destroy();
  }

  get isClosed(): boolean {
    return this.closed;
  }

  writeFrame(payload: Buffer): Promise<void> {
    if (this.closed) return Promise.reject(new Error(`Conexión cerrada (${this.address}).`));
    const head = Buffer.alloc(4);
    head.writeUInt32BE(payload.length, 0);
    return new Promise((resolve, reject) => {
      this.socket.write(Buffer.concat([head, payload]), (err) => (err ? reject(err) : resolve()));
    });
  }

  private onData(chunk: Buffer): void {
    for (const r of this.reader.push(chunk)) {
      if (r.kind === "close") {
        if (r.verdict === "INVALID") {
          this.mgr.emitError(`Frame inválido por Wi-Fi local (${r.bodyLen} bytes): conexión cerrada.`);
        } else {
          this.mgr.log("frame de handshake demasiado grande: conexión cerrada");
        }
        this.close();
        return;
      }
      if (r.framesRead === HANDSHAKE_FRAMES) {
        this.socket.setTimeout(this.authenticated ? 0 : this.mgr.authGraceTimeoutMs());
      }
      this.mgr.emitFrame(this.address, r.body.toString("base64"));
    }
  }
}

export class NodeLanManager {
  private readonly connections = new Map<string, LanConnection>();
  private server: net.Server | null = null;
  private serverIp: string | null = null;
  private mdns: { stop(): void } | null = null;
  private acceptWindowStart = 0;
  private acceptWindowTotal = 0;
  private readonly acceptWindowPerIp = new Map<string, number>();
  private readonly deps: LanManagerDeps;

  constructor(
    private readonly listener: () => LanListener | null,
    deps: LanManagerDeps = {},
  ) {
    this.deps = deps;
  }

  private loopbackAllowed(): boolean {
    return this.deps.allowLoopbackForTests === true && process.env.NODE_ENV === "test";
  }

  handshakeTimeoutMs(): number {
    const t = process.env.NODE_ENV === "test" ? this.deps.timeoutsForTests : undefined;
    return t?.handshakeMs ?? HANDSHAKE_READ_TIMEOUT_MS;
  }

  authGraceTimeoutMs(): number {
    const t = process.env.NODE_ENV === "test" ? this.deps.timeoutsForTests : undefined;
    return t?.authGraceMs ?? AUTH_GRACE_TIMEOUT_MS;
  }

  private isLocal(ip: string): boolean {
    if (this.loopbackAllowed() && ip === "127.0.0.1") return true;
    return isLocalIpv4(ip);
  }

  private interfaces(): LanInterface[] {
    return (this.deps.interfaces ?? systemInterfaces)();
  }

  /** La IPv4 local por la que escuchar: una privada, mejor si no es virtual. */
  preferredBindAddress(): string | null {
    if (this.loopbackAllowed() && this.deps.interfaces === undefined) return "127.0.0.1";
    const local = this.interfaces().filter((i) => this.isLocal(i.address));
    const real = local.filter((i) => !VIRTUAL_IFACE_RE.test(i.name));
    return (real[0] ?? local[0])?.address ?? null;
  }

  private sameLocalSubnet(localIp: string, remoteIp: string): boolean {
    if (this.loopbackAllowed() && localIp === "127.0.0.1" && remoteIp === "127.0.0.1") return true;
    const iface = this.interfaces().find((i) => i.address === localIp);
    if (!iface) return false;
    return sameSubnet(localIp, remoteIp, iface.prefix);
  }

  log(msg: string): void {
    this.deps.log?.(`[NidoLan] ${msg}`);
  }

  emitError(message: string): void {
    try {
      this.listener()?.onError(message);
    } catch {
      /* quien escucha no tumba la conexión */
    }
  }

  emitFrame(address: string, base64: string): void {
    try {
      this.listener()?.onFrame(address, base64);
    } catch {
      /* idem */
    }
  }

  async start(): Promise<void> {
    const want = this.preferredBindAddress();
    if (this.server && this.serverIp !== want) {
      this.log("la red cambió: se reabre el servidor LAN");
      this.stopMdns();
      await this.stopServer();
    }
    if (!this.server) await this.startServer();
    if (!this.mdns) await this.startMdns();
  }

  async stop(): Promise<void> {
    this.stopMdns();
    await this.stopServer();
  }

  async shutdown(): Promise<void> {
    await this.stop();
    for (const address of [...this.connections.keys()]) {
      const conn = this.connections.get(address);
      this.connections.delete(address);
      conn?.close();
      try {
        this.listener()?.onDisconnected(address);
      } catch {
        /* idem */
      }
    }
  }

  status(): { active: boolean; port: number; connections: number } {
    const addr = this.server?.address();
    return {
      active: this.server !== null,
      port: addr && typeof addr === "object" ? addr.port : 0,
      connections: this.connections.size,
    };
  }

  /** Puerto en el que escucha (0 si no escucha). */
  get port(): number {
    return this.status().port;
  }

  private async startServer(): Promise<void> {
    const bindTo = this.preferredBindAddress();
    if (!bindTo) {
      throw new Error("No hay ninguna red local conectada: conecta el equipo al Wi-Fi o al cable de casa.");
    }
    const server = net.createServer((socket) => this.onAccept(socket));
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen({ host: bindTo, port: 0, exclusive: true }, () => {
        server.off("error", reject);
        resolve();
      });
    });
    server.on("error", () => {
      /* el servidor caído se reabre en el próximo start() */
    });
    this.server = server;
    this.serverIp = bindTo;
    this.log("servidor LAN escuchando");
  }

  private async stopServer(): Promise<void> {
    const s = this.server;
    this.server = null;
    this.serverIp = null;
    if (!s) return;
    // close() deja de aceptar al instante, pero su callback espera a que
    // terminen las conexiones ya aceptadas: esas las gestiona el mapa de
    // conexiones (shutdown las cierra), así que aquí no se espera por ellas.
    s.close();
  }

  private async startMdns(): Promise<void> {
    const ip = this.serverIp;
    const port = this.port;
    if (!ip || !port) return;
    const onFound = (foundIp: string, foundPort: number) => {
      try {
        this.listener()?.onDeviceFound(formatAddress(foundIp, foundPort), LAN_DEVICE_NAME);
      } catch {
        /* idem */
      }
    };
    const isMyself = (foundIp: string) => this.interfaces().some((i) => i.address === foundIp);
    try {
      if (this.deps.startMdns) {
        this.mdns = await this.deps.startMdns({ localIp: ip, port, onFound, isMyself });
      } else {
        const m = new NidoMdns({ localIp: ip, port, onFound, isMyself });
        await m.start();
        this.mdns = m;
      }
    } catch (e) {
      this.mdns = null;
      this.log(`no se pudo anunciar por mDNS: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private stopMdns(): void {
    const m = this.mdns;
    this.mdns = null;
    try {
      m?.stop();
    } catch {
      /* ya parado */
    }
  }

  private acceptRateAllows(ip: string): boolean {
    const now = (this.deps.now ?? Date.now)();
    if (now - this.acceptWindowStart >= ACCEPT_WINDOW_MS) {
      this.acceptWindowStart = now;
      this.acceptWindowTotal = 0;
      this.acceptWindowPerIp.clear();
    }
    const perIp = this.acceptWindowPerIp.get(ip) ?? 0;
    if (perIp >= MAX_ACCEPTS_PER_IP_WINDOW || this.acceptWindowTotal >= MAX_ACCEPTS_GLOBAL_WINDOW) return false;
    this.acceptWindowPerIp.set(ip, perIp + 1);
    this.acceptWindowTotal += 1;
    return true;
  }

  private onAccept(socket: net.Socket): void {
    const remote = plainIpv4(socket.remoteAddress);
    const local = plainIpv4(socket.localAddress);
    if (!remote || !this.isLocal(remote)) {
      this.log("conexión rechazada: dirección no local");
      socket.destroy();
      return;
    }
    if (!this.sameLocalSubnet(local, remote)) {
      this.log("conexión rechazada: no está en la misma red local");
      socket.destroy();
      return;
    }
    if (!this.acceptRateAllows(remote)) {
      this.log("conexión cerrada al instante: tarifa de accepts excedida");
      socket.destroy();
      return;
    }
    if (this.connections.size >= MAX_CONNECTIONS) {
      this.log(`conexión rechazada: tope de ${MAX_CONNECTIONS} conexiones`);
      socket.destroy();
      return;
    }
    const ipPrefix = `${LAN_PREFIX}${remote}:`;
    if ([...this.connections.keys()].filter((k) => k.startsWith(ipPrefix)).length >= MAX_CONNECTIONS_PER_IP) {
      this.log(`conexión rechazada: tope de ${MAX_CONNECTIONS_PER_IP} por dirección`);
      socket.destroy();
      return;
    }
    this.onSocket(socket, formatAddress(remote, socket.remotePort ?? 0), true);
  }

  markAuthenticated(address: string): void {
    this.connections.get(address)?.markAuthenticated();
  }

  async connect(address: string): Promise<{ address: string; name: string | null }> {
    const [host, port] = parseLanAddress(address);
    if (!this.isLocal(host)) throw new Error("Solo se permiten direcciones de la red local.");
    if (this.connections.size >= MAX_CONNECTIONS) throw new Error("Demasiadas conexiones Wi-Fi activas.");
    const socket = await new Promise<net.Socket>((resolve, reject) => {
      const s = net.connect({ host, port });
      const timer = setTimeout(() => {
        s.destroy();
        reject(new Error(`No se pudo conectar por Wi-Fi local (${host}:${port}): tiempo agotado`));
      }, CONNECT_TIMEOUT_MS);
      s.once("connect", () => {
        clearTimeout(timer);
        resolve(s);
      });
      s.once("error", (e) => {
        clearTimeout(timer);
        s.destroy();
        reject(new Error(`No se pudo conectar por Wi-Fi local (${host}:${port}): ${e.message}`));
      });
    });
    this.onSocket(socket, address, false);
    return { address, name: null };
  }

  private onSocket(socket: net.Socket, address: string, incoming: boolean): void {
    socket.setNoDelay(true);
    socket.setKeepAlive(true);
    this.connections.get(address)?.close();
    const conn = new LanConnection(address, socket, this);
    this.connections.set(address, conn);
    conn.start();
    this.log(`conexión LAN ${incoming ? "entrante" : "saliente"}`);
    try {
      this.listener()?.onConnected(address, null, incoming);
    } catch {
      /* idem */
    }
  }

  async sendFrame(address: string, payload: Buffer): Promise<void> {
    const conn = this.connections.get(address);
    if (!conn) throw new Error(`Sin conexión con ${address}.`);
    if (!sendable(payload.length)) throw new Error(`Frame de tamaño inválido: ${payload.length} bytes.`);
    await conn.writeFrame(payload);
  }

  disconnect(address: string): void {
    const conn = this.connections.get(address);
    if (!conn) return;
    this.connections.delete(address);
    conn.close();
    try {
      this.listener()?.onDisconnected(address);
    } catch {
      /* idem */
    }
  }

  onConnectionClosed(conn: LanConnection): void {
    if (this.connections.get(conn.address) === conn) {
      this.connections.delete(conn.address);
      try {
        this.listener()?.onDisconnected(conn.address);
      } catch {
        /* idem */
      }
    }
  }
}
