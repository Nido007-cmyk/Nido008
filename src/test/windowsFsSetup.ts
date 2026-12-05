/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * windowsFsSetup.ts — el arnés de la batería en Windows (auditoría n.º 3
 * de Claude a PC).
 *
 * En Windows no se puede borrar un fichero que otro descriptor tiene
 * abierto, y las bases SQLite que las baterías abren a través de los
 * servicios reales siguen abiertas cuando el afterAll borra la carpeta
 * temporal del fixture: el rm lanza EPERM/EBUSY y la suite entera sale
 * en rojo sin que ninguna aserción haya fallado. En Linux el mismo
 * borrado funciona, porque desvincular un fichero abierto está
 * permitido.
 *
 * Este arnés, SOLO en Windows y SOLO para rutas bajo el directorio
 * temporal del sistema o bajo `nido-fixture-tmp`, trata esos dos
 * errores del borrado como lo que son: un resto en una carpeta
 * temporal, que se deja para la limpieza del sistema. Cualquier otro
 * error, cualquier otra ruta y cualquier otra plataforma siguen como
 * siempre. No toca el código de producción.
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import os from "node:os";
import path from "node:path";

if (process.platform === "win32") {
  const tmpRoot = path.resolve(os.tmpdir()).toLowerCase();
  const isTempPath = (p: unknown): boolean => {
    if (typeof p !== "string" && !(p instanceof URL)) return false;
    const abs = path.resolve(p instanceof URL ? p.pathname.replace(/^\/([A-Za-z]:)/, "$1") : p).toLowerCase();
    return abs.startsWith(tmpRoot) || abs.split(path.sep).includes("nido-fixture-tmp");
  };
  const isLockError = (err: unknown): boolean => {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    return code === "EPERM" || code === "EBUSY" || code === "ENOTEMPTY";
  };
  const realRmSync = fs.rmSync;
  const realRm = fsp.rm;
  fs.rmSync = ((p: fs.PathLike, opts?: fs.RmOptions) => {
    try {
      return realRmSync(p, opts);
    } catch (err) {
      if (opts?.recursive && isTempPath(p) && isLockError(err)) return;
      throw err;
    }
  }) as typeof fs.rmSync;
  fsp.rm = (async (p: fs.PathLike, opts?: fs.RmOptions) => {
    try {
      return await realRm(p, opts);
    } catch (err) {
      if (opts?.recursive && isTempPath(p) && isLockError(err)) return;
      throw err;
    }
  }) as typeof fsp.rm;
  syncBuiltinESMExports();
}
