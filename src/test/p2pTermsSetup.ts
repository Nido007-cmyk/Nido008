/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * p2pTermsSetup.ts — espejo del bloque de la puerta de términos del relevo
 * de `vitest.setup.mts` del móvil: las baterías del mensajero no recorren
 * la tarjeta de términos del panel NIDO, así que se dan por aceptados
 * aquí. `p2pTermsGate.test.ts` vuelve a la puerta real y la mide.
 * `setP2pTermsGateForTests` solo actúa con NODE_ENV === "test".
 */
import { setP2pTermsGateForTests } from "../p2p/termsGate.js";

setP2pTermsGateForTests(async () => true);
