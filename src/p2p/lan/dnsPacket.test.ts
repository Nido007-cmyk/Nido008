/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * dnsPacket.test.ts — el lector de paquetes mDNS no se fía de lo que llega
 * por la red: nombres comprimidos, punteros en bucle o paquetes cortados
 * devuelven null en vez de colgarse o lanzar.
 */
import { describe, expect, it } from "vitest";
import { TYPE_A, TYPE_PTR, TYPE_SRV, TYPE_TXT, decodePacket, encodePacket, sameName } from "./dnsPacket.js";

const SERVICE = "_nidop2p._tcp.local";

describe("paquetes DNS", () => {
  it("un anuncio completo ida y vuelta", () => {
    const pkt = encodePacket({
      id: 0,
      response: true,
      questions: [],
      answers: [{ name: SERVICE, type: TYPE_PTR, ttl: 120, target: `nido-abc.${SERVICE}` }],
      additionals: [
        { name: `nido-abc.${SERVICE}`, type: TYPE_SRV, ttl: 120, flush: true, target: "nido-abc.local", port: 40500 },
        { name: `nido-abc.${SERVICE}`, type: TYPE_TXT, ttl: 120, flush: true },
        { name: "nido-abc.local", type: TYPE_A, ttl: 120, flush: true, ip: "192.168.1.7" },
      ],
    });
    const back = decodePacket(pkt)!;
    expect(back.response).toBe(true);
    expect(back.answers[0]).toMatchObject({ type: TYPE_PTR, target: `nido-abc.${SERVICE}` });
    expect(back.additionals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: TYPE_SRV, port: 40500, target: "nido-abc.local", flush: true }),
        expect.objectContaining({ type: TYPE_A, ip: "192.168.1.7" }),
      ]),
    );
  });

  it("una pregunta ida y vuelta", () => {
    const back = decodePacket(
      encodePacket({ id: 7, response: false, questions: [{ name: SERVICE, type: TYPE_PTR }], answers: [], additionals: [] }),
    )!;
    expect(back.response).toBe(false);
    expect(back.questions).toEqual([{ name: SERVICE, type: TYPE_PTR }]);
  });

  it("los nombres se comparan sin mayúsculas ni punto final", () => {
    expect(sameName("_NidoP2P._tcp.local.", SERVICE)).toBe(true);
    expect(sameName("_otro._tcp.local", SERVICE)).toBe(false);
  });

  it("paquetes cortados o basura devuelven null", () => {
    const ok = encodePacket({
      id: 0,
      response: true,
      questions: [],
      answers: [{ name: SERVICE, type: TYPE_PTR, ttl: 120, target: `nido-abc.${SERVICE}` }],
      additionals: [],
    });
    for (let cut = 0; cut < ok.length; cut++) {
      expect(() => decodePacket(ok.subarray(0, cut))).not.toThrow();
    }
    expect(decodePacket(Buffer.alloc(3))).toBeNull();
    expect(decodePacket(Buffer.from("no es dns, solo texto cualquiera"))).toBeNull();
  });

  it("un puntero de compresión en bucle no cuelga el lector", () => {
    // Cabecera: 1 pregunta. Nombre = puntero a sí mismo (offset 12).
    const buf = Buffer.from([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0xc0, 12, 0, 12, 0, 1]);
    expect(decodePacket(buf)).toBeNull();
  });

  it("no acepta más registros de los que un mDNS legítimo trae", () => {
    const head = Buffer.from([0, 0, 0x84, 0, 0, 0, 0xff, 0xff, 0, 0, 0, 0]);
    expect(decodePacket(head)).toBeNull();
  });
});
