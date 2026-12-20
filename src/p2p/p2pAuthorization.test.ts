/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * p2pAuthorization.test.ts — Batería H-P4 (PREP-HUECOS-19DIC §4):
 * la puerta de scopes de un peer, ejecutada contra la cadena real
 * (tabla → authorize → lista de irreversibles), sin mockear ningún
 * eslabón. Fija el censo de decisiones de evaluateProposalScopes
 * y las ramas R1–R8 de la función, incluida R5 (la bandera de
 * aprobación dependiente del orden), que ninguna prueba servida
 * ejercitaba.
 *
 * P-3 · place:call en PC: esta plataforma no tiene telefonía y
 * place_call no está en su lista de irreversibles; mientras la
 * tabla mapeó el scope, una propuesta de llamada de un peer se
 * auto-aprobaba (AUTO) sin pasar por ninguna puerta. La cura
 * quita la entrada de SCOPE_TO_TOOL: el scope pasa a desconocido
 * y la evaluación responde DENY (fail-closed), que es lo que
 * una plataforma sin telefonía debe responder a un peer que
 * propone llamar. El caso afirma decision !== "AUTO" y, con la
 * cura, exactamente DENY.
 */

import { describe, it, expect, beforeEach } from "vitest";
import { evaluateProposalScopes } from "./p2pAuthorization.js";
import { globalRevocationRegistry } from "./replayProtection.js";

const PK =
  "aabbccddeeff00112233445566778899aabbccddeeff00112233445566778899";
const PK_OTRO =
  "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff";

describe("p2pAuthorization · evaluateProposalScopes (H-P4)", () => {
  beforeEach(() => {
    globalRevocationRegistry.clear();
  });

  it("1 · cada scope conocido, solo: su decisión del censo", () => {
    const censo: Array<[string, string, boolean]> = [
      ["read:notes", "AUTO", false],
      ["write:notes", "AUTO", false],
      ["read:reminders", "AUTO", false],
      ["write:reminders", "AUTO", false],
      ["read:contacts", "AUTO", false],
      ["send:message", "ASK", true],
    ];
    for (const [scope, decision, bandera] of censo) {
      const r = evaluateProposalScopes([scope], PK);
      expect(r.decision, scope).toBe(decision);
      expect(r.scopeDecisions, scope).toHaveLength(1);
      expect(r.scopeDecisions[0].scope, scope).toBe(scope);
      expect(r.scopeDecisions[0].decision, scope).toBe(decision);
      expect(r.requiresHumanApproval, scope).toBe(bandera);
    }
  });

  it("P-3 · place:call en PC nunca es AUTO: sin telefonía, DENY fail-closed", () => {
    const r = evaluateProposalScopes(["place:call"], PK);
    expect(r.decision).not.toBe("AUTO");
    expect(r.decision).toBe("DENY");
    expect(r.scopeDecisions[0].decision).toBe("DENY");
    expect(r.scopeDecisions[0].reason).toBe("Unknown scope: place:call");
    expect(r.requiresHumanApproval).toBe(false);
  });

  it("2 · peer revocado con mezcla: R1 entero", () => {
    globalRevocationRegistry.revokePeer(PK, "sonda");
    const r = evaluateProposalScopes(["read:notes", "send:message"], PK);
    expect(r.decision).toBe("DENY");
    expect(r.scopeDecisions).toHaveLength(2);
    for (const sd of r.scopeDecisions) {
      expect(sd.decision).toBe("DENY");
      expect(sd.reason).toBe("Peer revoked");
    }
    expect(r.requiresHumanApproval).toBe(false);
    expect(r.reason).toBe("Peer is revoked");
  });

  it("3 · peer revocado con lista vacía: DENY sin entradas", () => {
    globalRevocationRegistry.revokePeer(PK, "sonda");
    const r = evaluateProposalScopes([], PK);
    expect(r.decision).toBe("DENY");
    expect(r.scopeDecisions).toEqual([]);
    expect(r.reason).toBe("Peer is revoked");
  });

  it("4 · la revocación compara la pk en minúsculas", () => {
    globalRevocationRegistry.revokePeer(PK.toUpperCase(), "sonda");
    const r = evaluateProposalScopes(["read:notes"], PK);
    expect(r.decision).toBe("DENY");
    expect(r.reason).toBe("Peer is revoked");
  });

  it("5 · scope desconocido solo: DENY con su razón literal", () => {
    const r = evaluateProposalScopes(["hack:everything"], PK);
    expect(r.decision).toBe("DENY");
    expect(r.scopeDecisions).toEqual([
      {
        scope: "hack:everything",
        decision: "DENY",
        reason: "Unknown scope: hack:everything",
      },
    ]);
    expect(r.requiresHumanApproval).toBe(false);
    expect(r.reason).toBe(
      "One or more requested scopes are denied by local policy",
    );
  });

  it("6 · desconocido mezclado: la evaluación continúa tras el DENY (R2)", () => {
    const r = evaluateProposalScopes(["read:notes", "hack:everything"], PK);
    expect(r.decision).toBe("DENY");
    expect(r.scopeDecisions[0].decision).toBe("AUTO");
    expect(r.scopeDecisions[1].decision).toBe("DENY");
  });

  it("7 · mezcla ASK+AUTO: ASK con bandera y su razón (R8)", () => {
    const r = evaluateProposalScopes(["read:notes", "send:message"], PK);
    expect(r.decision).toBe("ASK");
    expect(r.requiresHumanApproval).toBe(true);
    expect(r.reason).toBe(
      "One or more requested scopes require human approval",
    );
  });

  it("8 · DENY+ASK en orden 1: DENY con bandera true (R5)", () => {
    const r = evaluateProposalScopes(["send:message", "hack:everything"], PK);
    expect(r.decision).toBe("DENY");
    expect(r.requiresHumanApproval).toBe(true);
  });

  it("9 · DENY+ASK en orden 2: DENY con bandera false (R5)", () => {
    const r = evaluateProposalScopes(["hack:everything", "send:message"], PK);
    expect(r.decision).toBe("DENY");
    expect(r.requiresHumanApproval).toBe(false);
  });

  it("10 · lista vacía sin revocar: R6 entero", () => {
    const r = evaluateProposalScopes([], PK_OTRO);
    expect(r.decision).toBe("AUTO");
    expect(r.scopeDecisions).toEqual([]);
    expect(r.requiresHumanApproval).toBe(false);
    expect(r.reason).toBe(
      "All requested scopes are auto-approved by local policy",
    );
  });

  it("11 · scopes duplicados: una entrada por ocurrencia (R7)", () => {
    const r = evaluateProposalScopes(["read:notes", "read:notes"], PK);
    expect(r.decision).toBe("AUTO");
    expect(r.scopeDecisions).toHaveLength(2);
    expect(r.scopeDecisions[0]).toEqual(r.scopeDecisions[1]);
  });

  it("12 · la comparación de scopes es sensible a mayúsculas (R2)", () => {
    const r = evaluateProposalScopes(["Read:Notes"], PK);
    expect(r.decision).toBe("DENY");
    expect(r.scopeDecisions[0].reason).toBe("Unknown scope: Read:Notes");
  });
});
