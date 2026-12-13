/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * featureFlagsStartupWiring.test.ts (PC) — F1 B-9 del móvil, en la carcasa.
 *
 * INVARIANTE: la hidratación de los interruptores se ESPERA antes del
 * primer enlace P2P. Un saludo lee p2p.ratchetV5 y p2p.privateHelloOnly
 * de forma síncrona; sin esperar, un enlace temprano saldría con los
 * valores de fábrica aunque la persona hubiera cambiado alguno.
 *
 * En el móvil la espera vive en App.tsx (finishStartup). En el PC el
 * enlace lo arranca la carcasa al desbloquear (app/electron/services.ts
 * y nidoMessaging.ts), así que la prueba fija ese cableado sobre el
 * código fuente; la batería de nidoMessaging comprueba el orden en
 * ejecución.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { readServicesSource } from "../../app/electron/servicesSource.testkit.js";

const repoRoot = path.resolve(__dirname, "..", "..");
const servicesSrc = readServicesSource();
const messagingSrc = fs.readFileSync(path.join(repoRoot, "app", "electron", "nidoMessaging.ts"), "utf-8");

describe("F1 B-9 (PC): la carga de interruptores se espera antes del enlace", () => {
  it("la carcasa carga los interruptores una vez y no los descarta con void", () => {
    expect(servicesSrc).toContain("beforeStart: () => (featureFlagsReady ??= loadFeatureFlags()),");
    expect(servicesSrc).not.toContain("void loadFeatureFlags()");
  });

  it("el arranque del enlace espera beforeStart antes de pedir el mensajero", () => {
    const start = messagingSrc.indexOf("async function startLink(");
    expect(start).toBeGreaterThanOrEqual(0);
    const awaited = messagingSrc.indexOf("await deps.beforeStart();", start);
    const link = messagingSrc.indexOf("await m.startLink(", start);
    expect(awaited, "startLink debe esperar beforeStart").toBeGreaterThan(start);
    expect(link).toBeGreaterThan(awaited);
  });
});
