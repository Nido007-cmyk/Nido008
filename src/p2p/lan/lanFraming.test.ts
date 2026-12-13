/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * lanFraming.test.ts — el marco de la Wi-Fi local de PC, con las mismas
 * reglas que `NidoLanManager.kt` del móvil: 4 bytes big-endian de largo,
 * tope de 256 KB, y los dos primeros marcos (el saludo) de 4 KB como mucho.
 */
import { describe, expect, it } from "vitest";
import {
  FrameReader,
  MAX_FRAME_BYTES,
  MAX_HANDSHAKE_FRAME_BYTES,
  formatAddress,
  header,
  isLanAddress,
  isLocalIpv4,
  judge,
  length,
  parseLanAddress,
  plainIpv4,
  sameSubnet,
  sendable,
} from "./lanFraming.js";

function frame(body: Buffer): Buffer {
  return Buffer.concat([header(body.length), body]);
}

describe("cabecera y veredicto", () => {
  it("la cabecera ida y vuelta conserva el largo", () => {
    for (const n of [1, 255, 256, 65_535, MAX_FRAME_BYTES]) expect(length(header(n))).toBe(n);
  });

  it("un marco vacío o más grande que el tope se rechaza", () => {
    expect(judge(0, 5)).toBe("INVALID");
    expect(judge(MAX_FRAME_BYTES + 1, 5)).toBe("INVALID");
    expect(judge(MAX_FRAME_BYTES, 5)).toBe("OK");
  });

  it("durante el saludo, un marco de más de 4 KB cierra la conexión", () => {
    expect(judge(MAX_HANDSHAKE_FRAME_BYTES + 1, 0)).toBe("HANDSHAKE_TOO_BIG");
    expect(judge(MAX_HANDSHAKE_FRAME_BYTES + 1, 1)).toBe("HANDSHAKE_TOO_BIG");
    expect(judge(MAX_HANDSHAKE_FRAME_BYTES + 1, 2)).toBe("OK");
  });

  it("solo se envía lo que cabe en un marco", () => {
    expect(sendable(0)).toBe(false);
    expect(sendable(1)).toBe(true);
    expect(sendable(MAX_FRAME_BYTES + 1)).toBe(false);
  });
});

describe("FrameReader", () => {
  it("recompone marcos que llegan troceados byte a byte", () => {
    const r = new FrameReader();
    const data = Buffer.concat([frame(Buffer.from("hola")), frame(Buffer.from("mundo"))]);
    const got: string[] = [];
    for (const b of data) {
      for (const res of r.push(Buffer.from([b]))) {
        if (res.kind === "frame") got.push(res.body.toString());
      }
    }
    expect(got).toEqual(["hola", "mundo"]);
    expect(r.frames).toBe(2);
  });

  it("lee varios marcos de un solo trozo", () => {
    const r = new FrameReader();
    const res = r.push(Buffer.concat([frame(Buffer.from("a")), frame(Buffer.from("b")), frame(Buffer.from("c"))]));
    expect(res.map((x) => (x.kind === "frame" ? x.body.toString() : x.kind))).toEqual(["a", "b", "c"]);
  });

  it("un saludo gigante cierra y no se lee nada más", () => {
    const r = new FrameReader();
    const res = r.push(header(MAX_HANDSHAKE_FRAME_BYTES + 1));
    expect(res).toEqual([{ kind: "close", verdict: "HANDSHAKE_TOO_BIG", bodyLen: MAX_HANDSHAKE_FRAME_BYTES + 1 }]);
    expect(r.push(frame(Buffer.from("x")))).toEqual([]);
  });

  it("un largo cero cierra como inválido", () => {
    const r = new FrameReader();
    expect(r.push(header(0))[0]).toMatchObject({ kind: "close", verdict: "INVALID" });
  });
});

describe("direcciones", () => {
  it("LAN:ip:puerto ida y vuelta", () => {
    expect(parseLanAddress(formatAddress("192.168.1.20", 40123))).toEqual(["192.168.1.20", 40123]);
    expect(isLanAddress("LAN:10.0.0.2:5000")).toBe(true);
    expect(isLanAddress("AA:BB:CC:DD:EE:FF")).toBe(false);
  });

  it("rechaza direcciones mal formadas", () => {
    for (const bad of ["LAN:1.2.3:80", "LAN:300.1.1.1:80", "LAN:1.2.3.4:0", "LAN:1.2.3.4:70000", "LAN:host:80", "1.2.3.4:80"]) {
      expect(() => parseLanAddress(bad)).toThrow();
    }
  });

  it("solo IPv4 privadas o de enlace local cuentan como red local", () => {
    for (const ok of ["10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.0.10", "169.254.3.4"]) {
      expect(isLocalIpv4(ok)).toBe(true);
    }
    for (const no of ["8.8.8.8", "172.15.0.1", "172.32.0.1", "127.0.0.1", "192.169.0.1", "fe80::1", ""]) {
      expect(isLocalIpv4(no)).toBe(false);
    }
  });

  it("quita el prefijo IPv4 mapeado de Node", () => {
    expect(plainIpv4("::ffff:192.168.1.5")).toBe("192.168.1.5");
    expect(plainIpv4("192.168.1.5")).toBe("192.168.1.5");
    expect(plainIpv4(undefined)).toBe("");
  });

  it("misma subred según el prefijo de la interfaz", () => {
    expect(sameSubnet("192.168.1.10", "192.168.1.200", 24)).toBe(true);
    expect(sameSubnet("192.168.1.10", "192.168.2.10", 24)).toBe(false);
    expect(sameSubnet("10.0.0.1", "10.200.0.1", 8)).toBe(true);
    expect(sameSubnet("10.0.0.1", "10.0.0.1", 0)).toBe(false);
  });
});
