/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * packTrust.ts — la puerta de apertura de paquetes de PC: si los
 * bytes que hay en disco pueden abrirse como el paquete que la
 * entrada dice ser. ADELANTO de E5 firmado en la apertura de J-3
 * (vía A de estudios/E5-PACKS-FRONTERA.md §3.1): el módulo entró
 * entero en aquella tanda porque `openPack` (rag/packs.ts)
 * consume `packFileState` en cada apertura; su acreditación de
 * etapa llegó en el paso 4 del bloque puerta de E5, con su
 * batería (packTrust.test.ts) y con la letra de su acreditación
 * estrechada a lo que la puerta cobra en la partida J3S-1: la
 * vía «current» decidía por tamaño contra el pin, fiel al
 * móvil, y el diario de instalación acredita la vía «outdated»
 * por mtime o por re-hash contra la prueba de instalación.
 * PC-02 cierra esa forma: la vía «current» re-hashea al abrir
 * contra el pin (con la mtime acreditada del diario como vía
 * rápida), como los modelos ya hacían en cada carga. La
 * partida gemela para el móvil queda asentada: su puerta de
 * paquetes adopta la misma forma cuando su carril la cure.
 *
 * El contrato es el de `packFileState` de la fuente 0.1.108
 * (models/modelTrust.ts): "current" (completo para su pin),
 * "outdated" (una versión anterior cuyos bytes quedaron probados
 * al instalarla, 0.1.57) o "unusable". Un paquete sin pin nunca
 * llega a esta puerta: knowledgePacks() solo construye entradas
 * que traen uno (M-35/F-03).
 *
 * Adaptación de PC asentada: donde la fuente lee el diario de
 * instalación de installState.ts, aquí la prueba de instalación
 * vive en el diario propio de paquetes,
 * `corpus/pack-install-records.json` (id → { sizeBytes, sha256,
 * mtimeMs }), que la puerta de fichero de E5 escribirá al
 * instalar; sin diario o sin asiento, no hay "outdated" que
 * probar y la puerta cae a la comparación contra el pin vigente,
 * que es la dirección cerrada. El sistema de ficheros es el de
 * Node y la raíz es la costura del directorio de datos
 * (src/models/dataDir.ts). La puerta de modelos (la vía única de
 * carga de E0) NO vive aquí: en PC ya tiene su casa en
 * src/core/loadPath.ts y no se duplica.
 */
import { createHash } from "node:crypto";
import { createReadStream, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { writeFileDurable } from "../security/durableFs.js";
import { getPacksDataDir, packsDataPath } from "./dataDir.js";
import type { CatalogModel } from "./manifest.js";

export function isKnowledgePack(asset: Pick<CatalogModel, "kind"> & { format?: string }): boolean {
  return asset.kind === "corpus" && asset.format === "sqlite-pack";
}

/** La prueba que la instalación dejó de unos bytes concretos. */
export interface PackInstallProof {
  sizeBytes: number;
  sha256: string;
  mtimeMs: number | null;
}

const INSTALL_RECORDS_NAME = "pack-install-records.json";

function readInstallProof(id: string): PackInstallProof | null {
  try {
    const text = readFileSync(join(getPacksDataDir(), "corpus", INSTALL_RECORDS_NAME), "utf8");
    const parsed = JSON.parse(text) as Record<string, Partial<PackInstallProof>>;
    const rec = parsed?.[id];
    if (rec && typeof rec.sizeBytes === "number" && typeof rec.sha256 === "string") {
      return { sizeBytes: rec.sizeBytes, sha256: rec.sha256, mtimeMs: rec.mtimeMs ?? null };
    }
  } catch {
    // No journal yet (or unreadable): no proof to consult.
  }
  return null;
}

function sameSha(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/**
 * Ronda 14 (H-7): el asiento de la mtime acreditada. Cuando
 * el re-hash prueba los bytes, la mtime leída del fichero
 * se asienta en su asiento del diario — solo ese campo; el
 * resto del asiento se conserva tal cual — para que la
 * siguiente derivación tome la vía rápida de la igualdad
 * de mtime en vez de pagar el hash entero otra vez (el
 * patrón de adopción tras la prueba que la fuente trae en
 * su puerta «current» y que esta rama no tenía). Todo el
 * ayudante va en un try/catch vacío a propósito: un fallo
 * del asiento no cambia el veredicto — los bytes ya
 * quedaron probados por el hash —; lo único que se pierde
 * es la adopción, y la siguiente derivación pagará el
 * hash otra vez, que es el comportamiento anterior. La
 * dirección del fallo es la segura en los dos sentidos:
 * el asiento va tras el hash bueno, jamás antes ni en la
 * rama de fallo, y nunca des-acredita por no poder
 * escribir. Dos derivaciones concurrentes del mismo pack
 * escriben el mismo valor (la mtime del mismo fichero
 * probado contra la misma prueba): la escritura es
 * idempotente y no necesita la guarda de vuelo de H-2.
 */
function seatProvenMtime(id: string, mtimeMs: number): void {
  try {
    const path = join(getPacksDataDir(), "corpus", INSTALL_RECORDS_NAME);
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Record<string, PackInstallProof>;
    const rec = parsed?.[id];
    if (!rec) return;
    rec.mtimeMs = mtimeMs;
    // Durable, nunca directo (cura de la cola de PC, espejo
    // del #473 del móvil): este asiento reescribe el diario
    // entero, y un corte a mitad lo dejaba roto para todos
    // los paquetes a la vez. El try/catch de arriba sigue
    // mandando: un fallo del asiento no cambia el veredicto.
    writeFileDurable(path, JSON.stringify(parsed, null, 2));
  } catch {
    // Sin asiento: la adopción se pierde, el veredicto no.
  }
}

async function sha256OfFile(path: string): Promise<string> {
  const hash = createHash("sha256");
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(path);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", resolve);
    stream.on("error", reject);
  });
  return hash.digest("hex");
}

async function isProvenOutdatedPack(
  asset: CatalogModel & { format?: string },
  path: string,
  sizeOnDisk: number,
  mtime: number | null,
): Promise<boolean> {
  if (!isKnowledgePack(asset)) return false;
  const proof = readInstallProof(asset.id);
  if (!proof) return false;
  // Proof of the current catalog version: not outdated (the normal gate decides).
  if (proof.sizeBytes === asset.sizeBytes && sameSha(proof.sha256, asset.sha256)) return false;
  if (sizeOnDisk !== proof.sizeBytes) return false;
  if (proof.mtimeMs != null && mtime != null) {
    if (proof.mtimeMs === mtime) return true;
  }
  // Rewritten since (or no mtime to compare): only a re-hash can prove it.
  let provenByHash = false;
  try {
    provenByHash = sameSha(await sha256OfFile(path), proof.sha256);
  } catch {
    return false;
  }
  // Ronda 14 (H-7): probados los bytes, la mtime leída se
  // adopta en el diario; sin mtime no hay nada que adoptar
  // y la siguiente derivación volverá al re-hash, como hoy.
  if (provenByHash && mtime != null) seatProvenMtime(asset.id, mtime);
  return provenByHash;
}

export type PackFileState = "current" | "outdated" | "unusable";

/**
 * Whether a knowledge pack's file can be opened: "current" (complete for the
 * catalog, as before), "outdated" (older verified bytes, see above) or
 * "unusable". Local packs (sizeBytes 0, built by the user) have no catalog
 * entry to compare against and are "current" when present.
 */
export async function packFileState(asset: CatalogModel & { format?: string }): Promise<PackFileState> {
  // La resolución contenida (J3S-2): un nombre que resuelve fuera
  // del directorio de datos es «unusable», el estado cerrado.
  let path: string;
  try {
    path = packsDataPath(asset.filename);
  } catch {
    return "unusable";
  }
  let info: ReturnType<typeof statSync> | null = null;
  try {
    info = statSync(path);
  } catch {
    info = null;
  }
  if (!info || !info.isFile()) return "unusable";
  const size = info.size ?? 0;
  if (asset.sizeBytes <= 0) return "current";
  if (await isProvenOutdatedPack(asset, path, size, info.mtimeMs ?? null)) return "outdated";
  if (size !== asset.sizeBytes) return "unusable";
  // PC-02: con el tamaño del pin, la vía «current» prueba los
  // bytes, no solo el peso. Hasta esta cura la huella se
  // verificaba al descargar y nunca más: un fichero cambiado
  // conservando el tamaño exacto pasaba la puerta y se servía
  // (la forma (b) que J3S-1 asentó; el mandato del dueño para
  // la cola de PC la cierra con el re-hash al abrir, sin
  // salida blanda). La vía rápida es la mtime acreditada: si
  // la prueba del diario ES el pin vigente y su mtime es la
  // del fichero, los bytes ya quedaron probados al instalar
  // o al adoptarla (H-7) y no se paga el hash. En cualquier
  // otro caso se re-hashea contra el pin; si prueba, la
  // mtime leída se adopta en el diario para la siguiente
  // apertura, y si no prueba, el estado es «unusable» aunque
  // el tamaño case. Los modelos ya pagaban este coste en
  // cada carga (loadPath); los paquetes quedan a la par. La
  // medición con el paquete real más poblado es el renglón
  // W9 de la lista de aparato y no se hereda sin medir.
  const mtime = info.mtimeMs ?? null;
  const proof = readInstallProof(asset.id);
  if (
    proof &&
    proof.sizeBytes === asset.sizeBytes &&
    sameSha(proof.sha256, asset.sha256) &&
    proof.mtimeMs != null &&
    mtime != null &&
    proof.mtimeMs === mtime
  ) {
    return "current";
  }
  let provenByHash = false;
  try {
    provenByHash = sameSha(await sha256OfFile(path), asset.sha256);
  } catch {
    return "unusable";
  }
  if (provenByHash && mtime != null) seatProvenMtime(asset.id, mtime);
  return provenByHash ? "current" : "unusable";
}
