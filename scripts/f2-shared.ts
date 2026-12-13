/**
 * Constantes compartidas del procedimiento F-2 (E2, paso 2).
 * La DEK es material sintético de prueba, fijo a propósito para que la
 * pierna de creación y la de reapertura hablen de la misma base: no
 * protege nada real.
 */
export const F2_TEST_DEK_HEX = "e2f2".padEnd(64, "0");
export const F2_DB_NAME = "f2.db";
export const F2_ROWS = ["fila f2 uno", "fila f2 dos · ñ", "fila f2 tres"];
