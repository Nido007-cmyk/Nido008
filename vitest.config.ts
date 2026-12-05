/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Configuración principal de vitest. Lo único que añade a los valores
 * por defecto es el arnés de Windows (src/test/windowsFsSetup.ts), que
 * en cualquier otra plataforma no hace nada.
 */
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    setupFiles: ["./src/test/windowsFsSetup.ts"],
  },
});
