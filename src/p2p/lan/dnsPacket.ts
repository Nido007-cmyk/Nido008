/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * dnsPacket.ts — CODIFICAR Y LEER PAQUETES DNS PARA EL ANUNCIO mDNS DE PC.
 *
 * Solo lo que necesita DNS-SD para anunciar y encontrar `_nidop2p._tcp`
 * (el mismo servicio que anuncia el móvil con NsdManager): preguntas y
 * registros A, PTR, TXT y SRV. La lectura entiende la compresión de nombres
 * y rechaza paquetes mal formados sin lanzar hacia fuera (devuelve null):
 * cualquiera en la red puede mandar bytes a este puerto.
 */

export const TYPE_A = 1;
export const TYPE_PTR = 12;
export const TYPE_TXT = 16;
export const TYPE_SRV = 33;
export const TYPE_ANY = 255;
export const CLASS_IN = 1;
/** Bit alto de la clase: en una respuesta, «borra lo que tenías»; en una pregunta, respuesta unicast. */
export const CLASS_FLUSH = 0x8000;

export interface DnsQuestion {
  name: string;
  type: number;
}

export type DnsRecord =
  | { name: string; type: typeof TYPE_A; ttl: number; flush?: boolean; ip: string }
  | { name: string; type: typeof TYPE_PTR; ttl: number; flush?: boolean; target: string }
  | { name: string; type: typeof TYPE_TXT; ttl: number; flush?: boolean }
  | { name: string; type: typeof TYPE_SRV; ttl: number; flush?: boolean; target: string; port: number }
  | { name: string; type: number; ttl: number; flush?: boolean; other: true };

export interface DnsPacket {
  id: number;
  response: boolean;
  questions: DnsQuestion[];
  answers: DnsRecord[];
  additionals: DnsRecord[];
}

/** Tope de registros por sección al leer: un paquete mDNS legítimo trae pocos. */
const MAX_RECORDS = 64;

function encodeName(name: string): Buffer {
  const parts = name.replace(/\.$/, "").split(".").filter((p) => p.length > 0);
  const chunks: Buffer[] = [];
  for (const p of parts) {
    const b = Buffer.from(p, "utf8");
    if (b.length > 63) throw new Error("etiqueta DNS demasiado larga");
    chunks.push(Buffer.from([b.length]), b);
  }
  chunks.push(Buffer.from([0]));
  return Buffer.concat(chunks);
}

function u16(n: number): Buffer {
  const b = Buffer.alloc(2);
  b.writeUInt16BE(n & 0xffff, 0);
  return b;
}

function u32(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0, 0);
  return b;
}

function encodeRecord(r: DnsRecord): Buffer {
  let rdata: Buffer;
  if (r.type === TYPE_A && "ip" in r) {
    rdata = Buffer.from(r.ip.split(".").map(Number));
  } else if (r.type === TYPE_PTR && "target" in r && !("port" in r)) {
    rdata = encodeName(r.target);
  } else if (r.type === TYPE_SRV && "port" in r) {
    rdata = Buffer.concat([u16(0), u16(0), u16(r.port), encodeName(r.target)]);
  } else if (r.type === TYPE_TXT) {
    // TXT vacío según RFC 6763 §6.1: una sola cadena de longitud cero.
    rdata = Buffer.from([0]);
  } else {
    throw new Error("tipo de registro no codificable");
  }
  const klass = CLASS_IN | (r.flush ? CLASS_FLUSH : 0);
  return Buffer.concat([encodeName(r.name), u16(r.type), u16(klass), u32(r.ttl), u16(rdata.length), rdata]);
}

export function encodePacket(p: DnsPacket): Buffer {
  const flags = p.response ? 0x8400 : 0x0000; // respuesta autoritativa | consulta estándar
  const head = Buffer.concat([
    u16(p.id),
    u16(flags),
    u16(p.questions.length),
    u16(p.answers.length),
    u16(0),
    u16(p.additionals.length),
  ]);
  const qs = p.questions.map((q) => Buffer.concat([encodeName(q.name), u16(q.type), u16(CLASS_IN)]));
  return Buffer.concat([head, ...qs, ...p.answers.map(encodeRecord), ...p.additionals.map(encodeRecord)]);
}

class Reader {
  constructor(
    private readonly b: Buffer,
    public off = 0,
  ) {}
  need(n: number): void {
    if (this.off + n > this.b.length) throw new Error("paquete corto");
  }
  u8(): number {
    this.need(1);
    return this.b[this.off++]!;
  }
  u16(): number {
    this.need(2);
    const v = this.b.readUInt16BE(this.off);
    this.off += 2;
    return v;
  }
  u32(): number {
    this.need(4);
    const v = this.b.readUInt32BE(this.off);
    this.off += 4;
    return v;
  }
  name(): string {
    const labels: string[] = [];
    let off = this.off;
    let jumped = false;
    let jumps = 0;
    for (;;) {
      if (off >= this.b.length) throw new Error("nombre fuera del paquete");
      const len = this.b[off]!;
      if (len === 0) {
        off += 1;
        break;
      }
      if ((len & 0xc0) === 0xc0) {
        if (off + 1 >= this.b.length) throw new Error("puntero corto");
        const ptr = ((len & 0x3f) << 8) | this.b[off + 1]!;
        if (!jumped) this.off = off + 2;
        jumped = true;
        if (++jumps > 16) throw new Error("demasiados saltos");
        off = ptr;
        continue;
      }
      if ((len & 0xc0) !== 0) throw new Error("etiqueta no válida");
      if (off + 1 + len > this.b.length) throw new Error("etiqueta fuera del paquete");
      labels.push(this.b.toString("utf8", off + 1, off + 1 + len));
      off += 1 + len;
      if (labels.length > 32) throw new Error("nombre demasiado largo");
    }
    if (!jumped) this.off = off;
    return labels.join(".");
  }
}

function readRecord(r: Reader): DnsRecord {
  const name = r.name();
  const type = r.u16();
  const klass = r.u16();
  const ttl = r.u32();
  const rdlen = r.u16();
  r.need(rdlen);
  const start = r.off;
  const end = start + rdlen;
  const flush = (klass & CLASS_FLUSH) !== 0;
  let rec: DnsRecord;
  if (type === TYPE_A && rdlen === 4) {
    const ip = [r.u8(), r.u8(), r.u8(), r.u8()].join(".");
    rec = { name, type: TYPE_A, ttl, flush, ip };
  } else if (type === TYPE_PTR) {
    rec = { name, type: TYPE_PTR, ttl, flush, target: r.name() };
  } else if (type === TYPE_SRV && rdlen >= 7) {
    r.u16();
    r.u16();
    const port = r.u16();
    rec = { name, type: TYPE_SRV, ttl, flush, target: r.name(), port };
  } else if (type === TYPE_TXT) {
    rec = { name, type: TYPE_TXT, ttl, flush };
  } else {
    rec = { name, type, ttl, flush, other: true };
  }
  r.off = end;
  return rec;
}

/** Lee un paquete; null si está mal formado (nunca lanza). */
export function decodePacket(buf: Buffer): DnsPacket | null {
  try {
    const r = new Reader(buf);
    const id = r.u16();
    const flags = r.u16();
    const qd = r.u16();
    const an = r.u16();
    const ns = r.u16();
    const ar = r.u16();
    if (qd > MAX_RECORDS || an > MAX_RECORDS || ns > MAX_RECORDS || ar > MAX_RECORDS) return null;
    const questions: DnsQuestion[] = [];
    for (let i = 0; i < qd; i++) {
      const name = r.name();
      const type = r.u16();
      r.u16();
      questions.push({ name, type });
    }
    const answers: DnsRecord[] = [];
    for (let i = 0; i < an; i++) answers.push(readRecord(r));
    for (let i = 0; i < ns; i++) readRecord(r);
    const additionals: DnsRecord[] = [];
    for (let i = 0; i < ar; i++) additionals.push(readRecord(r));
    return { id, response: (flags & 0x8000) !== 0, questions, answers, additionals };
  } catch {
    return null;
  }
}

/** Compara nombres DNS sin mayúsculas ni punto final. */
export function sameName(a: string, b: string): boolean {
  return a.replace(/\.$/, "").toLowerCase() === b.replace(/\.$/, "").toLowerCase();
}
