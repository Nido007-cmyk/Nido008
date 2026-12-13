/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * lanFraming.ts — EL MARCO DE BYTES DE MENSAJES NIDO POR WI-FI LOCAL EN PC.
 *
 * Copia fiel de `modules/nido-p2p/.../NidoP2PFraming.kt` del móvil, para que
 * un PC y un móvil hablen el mismo cable: cada frame es
 * `[longitud u32 big-endian][cuerpo]`, con un tope de 256 KB por frame y de
 * 4 KB para los dos primeros (el saludo y su confirmación), de modo que nadie
 * sin autenticar puede obligar a reservar memoria grande.
 *
 * `FrameReader` es la versión de Node del bucle de lectura del móvil: recibe
 * los trozos que entrega el socket y devuelve los frames completos, o el
 * veredicto que obliga a cerrar la conexión.
 */

export const MAX_FRAME_BYTES = 256 * 1024;
export const HANDSHAKE_FRAMES = 2;
export const MAX_HANDSHAKE_FRAME_BYTES = 4 * 1024;
export const LAN_PREFIX = "LAN:";

export type Verdict = "OK" | "INVALID" | "HANDSHAKE_TOO_BIG";

export function header(size: number): Buffer {
  const h = Buffer.alloc(4);
  h.writeUInt32BE(size >>> 0, 0);
  return h;
}

export function length(h: Uint8Array): number {
  return ((h[0]! << 24) | (h[1]! << 16) | (h[2]! << 8) | h[3]!) >>> 0;
}

/** Igual que el móvil: tamaño fuera de rango o saludo demasiado grande cierran. */
export function judge(bodyLen: number, framesRead: number): Verdict {
  if (bodyLen <= 0 || bodyLen > MAX_FRAME_BYTES) return "INVALID";
  if (framesRead < HANDSHAKE_FRAMES && bodyLen > MAX_HANDSHAKE_FRAME_BYTES) return "HANDSHAKE_TOO_BIG";
  return "OK";
}

export function sendable(size: number): boolean {
  return size >= 1 && size <= MAX_FRAME_BYTES;
}

const ADDRESS_RE = /^LAN:(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/;

/** "LAN:ip:puerto" → [ip, puerto]; lanza con el mismo criterio que el móvil. */
export function parseLanAddress(address: string): [string, number] {
  const m = ADDRESS_RE.exec(address);
  if (!m) throw new Error(`Dirección Wi-Fi local inválida: ${address}`);
  const host = m[1]!;
  const port = Number(m[2]);
  if (port < 1 || port > 65535) throw new Error(`Puerto inválido: ${port}`);
  if (host.split(".").some((o) => Number(o) > 255)) throw new Error(`IP inválida: ${host}`);
  return [host, port];
}

export function formatAddress(ip: string, port: number): string {
  return `${LAN_PREFIX}${ip}:${port}`;
}

export function isLanAddress(address: string): boolean {
  return address.startsWith(LAN_PREFIX);
}

export function ipv4ToInt(ip: string): number {
  const p = ip.split(".").map(Number);
  return ((p[0]! << 24) | (p[1]! << 16) | (p[2]! << 8) | p[3]!) >>> 0;
}

export function sameSubnet(local: string, remote: string, prefix: number): boolean {
  if (!isIpv4(local) || !isIpv4(remote)) return false;
  if (prefix < 1 || prefix > 32) return false;
  const mask = prefix === 32 ? 0xffffffff : (0xffffffff << (32 - prefix)) >>> 0;
  return ((ipv4ToInt(local) & mask) >>> 0) === ((ipv4ToInt(remote) & mask) >>> 0);
}

export function isIpv4(ip: string): boolean {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false;
  return ip.split(".").every((o) => Number(o) <= 255);
}

/**
 * IPv4 privada o de enlace local (lo que Java llama site-local y
 * link-local): 10/8, 172.16/12, 192.168/16 y 169.254/16. El móvil solo
 * acepta estas; la red local nunca sale a internet.
 */
export function isLocalIpv4(ip: string): boolean {
  if (!isIpv4(ip)) return false;
  const [a, b] = ip.split(".").map(Number) as [number, number];
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return true;
  return false;
}

/** Quita el prefijo IPv4-mapped de Node ("::ffff:192.168.1.5" → "192.168.1.5"). */
export function plainIpv4(ip: string | undefined): string {
  if (!ip) return "";
  return ip.startsWith("::ffff:") ? ip.slice(7) : ip;
}

export type ReadResult =
  | { kind: "frame"; body: Buffer; framesRead: number }
  | { kind: "close"; verdict: Exclude<Verdict, "OK">; bodyLen: number };

/** Acumulador de lectura: el bucle `readLoop` del móvil, por trozos. */
export class FrameReader {
  private buf: Buffer = Buffer.alloc(0);
  private framesRead = 0;
  private closed = false;

  get frames(): number {
    return this.framesRead;
  }

  push(chunk: Buffer): ReadResult[] {
    if (this.closed) return [];
    this.buf = this.buf.length === 0 ? chunk : Buffer.concat([this.buf, chunk]);
    const out: ReadResult[] = [];
    for (;;) {
      if (this.buf.length < 4) break;
      const bodyLen = length(this.buf);
      const verdict = judge(bodyLen, this.framesRead);
      if (verdict !== "OK") {
        this.closed = true;
        this.buf = Buffer.alloc(0);
        out.push({ kind: "close", verdict, bodyLen });
        break;
      }
      if (this.buf.length < 4 + bodyLen) break;
      const body = Buffer.from(this.buf.subarray(4, 4 + bodyLen));
      this.buf = this.buf.subarray(4 + bodyLen);
      this.framesRead += 1;
      out.push({ kind: "frame", body, framesRead: this.framesRead });
    }
    return out;
  }
}
