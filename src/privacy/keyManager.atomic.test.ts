/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * keyManager.atomic.test.ts — la escritura atómica de los
 * ficheros sellados del almacén seguro (cura de la cola de
 * PC, espejo del #473 del móvil).
 *
 * El backend real de PC guarda cada clave privada como un
 * fichero sellado con la DEK (`<dir>/secure-store/<clave>
 * .sealed`). Escrito directo, un corte a mitad dejaba el
 * sellado a medias y el desellado de la siguiente lectura
 * fallaba: la clave se leía como ausente y el ajuste
 * privado guardado se perdía en silencio. Ahora escribe
 * con writeFileDurable, como el resto de la capa.
 *
 * La muerte se simula como en la casa: el temporal de
 * writeFileDurable (`<destino>.tmp-<pid>`) plantado como
 * DIRECTORIO. La escritura muere antes del renombrado:
 * writePrivateSetting devuelve false (su contrato) y el
 * valor anterior sigue leyéndose entero.
 */
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setAppStoreDekProvider, setAppStoreDir } from "../security/appStore.js";
import {
  readPrivateSetting,
  setTestSecureBackend,
  writePrivateSetting,
} from "./keyManager.js";

const KEY = "nido_private_prueba_atomica";
let dir = "";
const storeDir = () => join(dir, "secure-store");
const sealedFile = () => join(storeDir(), `${KEY}.sealed`);
const tmpOfSealed = () => `${sealedFile()}.tmp-${process.pid}`;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "nido-keymanager-atomic-"));
  setTestSecureBackend(null);
  setAppStoreDir(dir);
  // Una sola DEK para toda la batería, capturada en el
  // cierre como en keyManager.test.ts: el proveedor se
  // consulta en cada operación, y una DEK distinta por
  // llamada sellaría con una y desellaría con otra.
  const dek = randomBytes(32);
  setAppStoreDekProvider(() => dek);
});

afterAll(() => {
  setAppStoreDekProvider(null);
  setAppStoreDir(null);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("el almacén sellado se escribe atómico", () => {
  it("ida y vuelta exacta, sin temporal colgando", async () => {
    expect(await writePrivateSetting(KEY, "primero")).toBe(true);
    expect(await readPrivateSetting(KEY)).toBe("primero");
    expect(existsSync(sealedFile())).toBe(true);
    expect(readdirSync(storeDir())).toEqual([`${KEY}.sealed`]);
  });

  it("muerte antes del renombrado: devuelve false y el valor anterior sigue leyéndose", async () => {
    expect(await writePrivateSetting(KEY, "primero")).toBe(true);
    mkdirSync(tmpOfSealed());
    expect(await writePrivateSetting(KEY, "segundo")).toBe(false);
    expect(await readPrivateSetting(KEY)).toBe("primero");
    rmSync(tmpOfSealed(), { recursive: true, force: true });
    // Despejado el temporal, la escritura vuelve a pasar.
    expect(await writePrivateSetting(KEY, "segundo")).toBe(true);
    expect(await readPrivateSetting(KEY)).toBe("segundo");
    expect(readdirSync(storeDir()).filter((n) => n.includes(".tmp-"))).toEqual([]);
  });
});
