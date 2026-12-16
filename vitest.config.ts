/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Configuración principal de vitest. Añade a los valores por defecto
 * el arnés de Windows (src/test/windowsFsSetup.ts) y el arnés de
 * permisos del agente (src/test/toolPermissionsSetup.ts), que en cualquier
 * otra plataforma no hace nada, y, solo en Windows, más margen de
 * tiempo por prueba y por gancho: el sistema de archivos de Windows y
 * sus ejecutores de CI son varias veces más lentos al abrir bases y
 * crear temporales, y una prueba que en Linux tarda 2 s llegó a pasar
 * de los 5 s por defecto en un ejecutor cargado. En Linux los
 * límites siguen siendo los de vitest.
 */
import { defineConfig } from "vitest/config";

const isWindows = process.platform === "win32";

export default defineConfig({
  test: {
    setupFiles: ["./src/test/windowsFsSetup.ts", "./src/test/toolPermissionsSetup.ts", "./src/test/p2pTermsSetup.ts"],
    ...(isWindows ? { testTimeout: 30_000, hookTimeout: 60_000 } : {}),
  },
});
