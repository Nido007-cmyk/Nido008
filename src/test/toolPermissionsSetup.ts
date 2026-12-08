/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * toolPermissionsSetup.ts — el arnés global de la batería para los
 * permisos del agente, espejo del bloque H-10 de `vitest.setup.mts`
 * del móvil.
 *
 * Espejo de H-10 del móvil (PR #470): los permisos del agente fallan
 * cerrado; hasta que la app lee la lista del usuario, todas las
 * herramientas cuentan como apagadas. Las pruebas simulan la app ya
 * arrancada con la lista leída y vacía. Las que miden el arranque o
 * el fallo de lectura vuelven al estado real con
 * resetToolPermissionsForTests() (toolPermissions.h10.test.ts).
 */
import { setDisabledTools } from "../agent/tools/toolPermissions.js";

setDisabledTools([]);
