/**
 * Los canales de copia, exportación e importación de memoria, rotación,
 * restauración, recuperación y borrado de la bóveda.
 * Salieron de installServices() en services.ts sin cambios.
 */
import { existsSync } from "node:fs";
import { app } from "electron";
import { CUSTODY_LADDER, MIN_PASSWORD_CHARS, PasswordCustodyProvider, readVaultBlob, unlockVaultWith, type CustodyLevel } from "../../src/security/keyVault.js";
import { exportVaultBackup, inspectVaultBackup, previewRestoreOrphans, recoverVaultWithBackup, restoreVaultBackup } from "../../src/security/backupCaller.js";
import { exportPortableMemory, importPortableMemory, previewPortableMemoryImport } from "../../src/security/memoryExportCaller.js";
import { MemoryImportError } from "../../src/security/memoryExport.js";
import { assertFreeSpace, backupPayloadBytes, BackupError, BackupFromPhoneError, BackupNoSpaceError, BackupTooNewError, openBackupContainer, unwrapBackupKey, type BackupManifest } from "../../src/security/backup.js";
import { wipeAllState } from "../../src/security/vaultWipe.js";
import { llamaEngine } from "../../src/inference/LlamaEngine.js";
import { resetConversationState } from "../../src/agent/loop/toolRouter.js";
import { takeSavePath } from "./savePathGrant.ts";
import { closeSurgeryHandles, dirs, dismantleVaultForSurgery, handle, managedDbNamesFromBase, prefs, savePrefs, seatSurgeryOutcome, seatSurgeryOutcomeMemory, session, vaultExists } from "./services.ts";

/** Registra estos canales; installServices() la llama en su sitio de siempre. */
/**
 * PS6: ¿abre esta contraseña la bóveda de la sesión abierta? La
 * misma comprobación que la restauración y la rotación.
 */
async function vaultPasswordMatches(password: unknown): Promise<boolean> {
  if (!session || typeof password !== "string" || password.length === 0) return false;
  try {
    const { dek } = await unlockVaultWith(dirs().vault, [new PasswordCustodyProvider(password)]);
    return dek.equals(session.dek);
  } catch {
    return false;
  }
}

export function registerBackupIpc(): void {
  // E11 (paso 4): la exportación de la conversación, solo
  // por acción expresa de la persona (R6). Tres gestos con
  // su canal: el diálogo de guardar (la persona elige el
  // destino; cancelar no escribe nada), la escritura en el
  // destino elegido y el arrastre fuera (la carcasa
  // necesita el fichero real en disco y su icono para
  // empezar el arrastre del sistema). Nada se exporta
  // solo, ni por temporizador ni como efecto de otro gesto.
  // E11 (paso 7): la entrega del enlace retenido. La
  // ventana dice el último número que ya aplicó; si el
  // retenido es más nuevo, se resuelve contra el mundo de
  // ahora y se devuelve con su número. Con la bóveda
  // bloqueada la resolución es la retención misma: la
  // ventana no lo marca aplicado y lo vuelve a pedir tras
  // desbloquear, cuando el mundo ya puede dirimirlo.
  // E11 (paso 9): la búsqueda global en las
  // conversaciones, sobre el índice cifrado. Sin sesión
  // (o sin su base) se niega con su razón: la superficie
  // enseña el estado honesto, no una lista vacía fingida.
  // E11 (O-1·E11): el respaldo de la bóveda, por gesto
  // expreso en la sesión: el llamante de E2 cierra las
  // bases gestionadas en un .nidbackup con su contraseña
  // de respaldo (distinta de la de la bóveda; el destino
  // lo eligió la persona en el diálogo de guardar).
  handle("nido:backup-export", async (_e, args: { destPath: string; backupPassword: string; vaultPassword: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.destPath !== "string" || args.destPath.length === 0) {
      return { ok: false, reason: "no-dest" };
    }
    // El conteo es el del proveedor (cura 6 de la ronda
    // 2, hallazgo 14): puntos de código contra la
    // constante que wrap() impone, no unidades UTF-16.
    // Lo que el canal deja pasar, la envoltura lo acepta.
    if (typeof args?.backupPassword !== "string" || [...args.backupPassword].length < MIN_PASSWORD_CHARS) {
      return { ok: false, reason: "backup-password-short" };
    }
    // PS6: como el móvil, que pide desbloquear antes de exportar,
    // sacar los datos de la máquina pide otra vez la contraseña
    // de la bóveda.
    if (!(await vaultPasswordMatches(args?.vaultPassword))) return { ok: false, reason: "reauth-failed" };
    // PS3: solo una ruta elegida en el diálogo de guardar.
    if (!takeSavePath(args.destPath)) return { ok: false, reason: "no-dest" };
    try {
      const manifest = await exportVaultBackup({
        dir: dirs().base,
        dbNames: managedDbNamesFromBase(),
        session,
        destPath: args.destPath,
        backupPassword: args.backupPassword,
      });
      return { ok: true, entries: manifest.entries.map((e) => e.path) };
    } catch (err) {
      if (err instanceof BackupNoSpaceError) return { ok: false, reason: "no-space" };
      return {
        ok: false,
        reason: "backup-failed",
        message: err instanceof Error ? err.message : String(err),
      };
    }
  });

  // CPC-3: la memoria portable (nido-memory v1), por gesto
  // expreso en la sesión, al lado del respaldo entero y sin
  // tocarlo: su fichero es JSON legible dentro de age, cerrado
  // con una clave nueva por exportación, no un .nidbackup. El
  // destino lo eligió la persona en el diálogo de guardar, y
  // la identidad viaja solo en la respuesta de este gesto,
  // para enseñarla una vez: el principal no la guarda.
  handle("nido:memory-export", async (_e, args: { destPath: string; vaultPassword: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.destPath !== "string" || args.destPath.length === 0) {
      return { ok: false, reason: "no-dest" };
    }
    // PS6: la clave de la memoria exportada se enseña una vez; como
    // el móvil, pide antes la contraseña de la bóveda.
    if (!(await vaultPasswordMatches(args?.vaultPassword))) return { ok: false, reason: "reauth-failed" };
    // PS3: solo una ruta elegida en el diálogo de guardar.
    if (!takeSavePath(args.destPath)) return { ok: false, reason: "no-dest" };
    try {
      const out = await exportPortableMemory({ destPath: args.destPath });
      return { ok: true, fileName: out.fileName, counts: out.counts, identity: out.identity };
    } catch (err) {
      return {
        ok: false,
        reason: "export-failed",
        message: err instanceof Error ? err.message : String(err),
      };
    }
  });

  // CPC-3: la vista previa de importar la memoria portable:
  // lee, descifra y valida el fichero entero y enseña qué
  // trae, sin fusionar nada. Las razones son los códigos
  // tipados de la pieza (MemoryImportError), uno a uno; lo
  // que no es de la pieza es que el fichero no se pudo leer.
  handle("nido:memory-import-preview", async (_e, args: { srcPath: string; keyText: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.srcPath !== "string" || args.srcPath.length === 0 || typeof args?.keyText !== "string") {
      return { ok: false, reason: "bad-key" };
    }
    try {
      const preview = previewPortableMemoryImport({ srcPath: args.srcPath, keyText: args.keyText });
      return { ok: true, ...preview };
    } catch (err) {
      if (err instanceof MemoryImportError) return { ok: false, reason: err.code };
      return { ok: false, reason: "read-failed" };
    }
  });

  // CPC-3: importar la memoria portable, el gesto
  // confirmado: vuelve a leer, descifrar y validar el
  // fichero entero (entre la previa y el gesto pudo
  // cambiar) y lo fusiona. La fusión nunca borra ni
  // sustituye: es la de la pieza.
  handle("nido:memory-import", async (_e, args: { srcPath: string; keyText: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.srcPath !== "string" || args.srcPath.length === 0 || typeof args?.keyText !== "string") {
      return { ok: false, reason: "bad-key" };
    }
    try {
      const counts = await importPortableMemory({ srcPath: args.srcPath, keyText: args.keyText });
      return { ok: true, counts };
    } catch (err) {
      if (err instanceof MemoryImportError) return { ok: false, reason: err.code };
      return { ok: false, reason: "import-failed" };
    }
  });

  // E11 (O-1·E11): pedir la rotación de la clave. El
  // gesto re-autentica aquí mismo (la credencial debe
  // desenvolver la DEK de la sesión: si no, no se pide
  // nada), deja la intención guardada y reinicia la app:
  // la rotación se ejecuta en el próximo desbloqueo,
  // antes de que se abra ninguna base, que es la única
  // posición en la que ningún mango vivo guarda la clave
  // vieja. La respuesta no vuelve: el proceso sale.
  handle("nido:vault-rotate-request", async (_e, args: { password: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.password !== "string" || args.password.length === 0) {
      return { ok: false, reason: "no-password" };
    }
    try {
      const { dek } = await unlockVaultWith(dirs().vault, [
        new PasswordCustodyProvider(args.password),
      ]);
      if (!dek.equals(session.dek)) return { ok: false, reason: "reauth-failed" };
    } catch {
      return { ok: false, reason: "reauth-failed" };
    }
    // Cura H-1 (ronda 13): la intención se asienta antes
    // de salir, y su escritura manda: si no se confirma,
    // la petición no ha ocurrido (la bandera vuelve a
    // falsa en memoria, para que ningún guardado
    // posterior la resucite) y la razón nueva lo dice,
    // para que el gesto pinte la nota de la petición y
    // no la de la re-autenticación. Tragar el error y
    // salir igual dejaba a la persona ante un reinicio
    // sin rotación y sin explicación: un recibo por una
    // promesa que no quedó guardada.
    prefs.pendingRotation = true;
    try {
      await savePrefs();
    } catch {
      prefs.pendingRotation = false;
      return { ok: false, reason: "request-not-saved" };
    }
    // Cura H-2 (ronda 13): la salida va por el
    // desmontaje, como en sus dos cirugías hermanas: el
    // drenaje del turno en vuelo y el sellado del par
    // retenido terminan antes de que el proceso salga.
    // session.lock() a secas dejaba ese sellado
    // compitiendo con app.exit(0) en el mismo acto.
    await dismantleVaultForSurgery();
    app.relaunch();
    app.exit(0);
    return { ok: true };
  });

  // Superficies de bóveda (S-1): la vuelta del respaldo.
  // La tarjeta ya exportaba y rotaba, y su letra prometía
  // restaurar; el motor de E2 estaba completo y probado
  // pero ningún canal lo alcanzaba. La forma es la del
  // móvil y la de la puerta .ics/.vcf: primero la vista
  // previa (elegir el fichero y enseñar qué trae, sin
  // escribir nada) y después el gesto confirmado.
  handle("nido:backup-restore-preview", async (_e, args: { srcPath: string }) => {
    if (!session) return { ok: false, reason: "locked" };
    if (typeof args?.srcPath !== "string" || args.srcPath.length === 0 || !existsSync(args.srcPath)) {
      return { ok: false, reason: "unreadable" };
    }
    try {
      // No escribe nada ni retiene nada: el gesto de
      // restaurar vuelve a leer el fichero entero por la
      // vía del núcleo, que verifica las huellas antes de
      // tocar el destino; si el fichero cambia entre la
      // vista previa y el gesto, manda la verificación
      // del gesto.
      return { ok: true, ...inspectVaultBackup(args.srcPath) };
    } catch (err) {
      if (err instanceof BackupTooNewError) return { ok: false, reason: "too-new" };
      if (err instanceof BackupFromPhoneError) return { ok: false, reason: "from-phone" };
      if (err instanceof BackupError) return { ok: false, reason: "corrupt" };
      return { ok: false, reason: "unreadable" };
    }
  });

  handle("nido:backup-restore", async (_e, args: { srcPath: string; backupPassword?: string; vaultPassword: string; noticeAccepted: boolean }) => {
      if (!session) return { ok: false, reason: "locked" };
      // La aceptación la exige el principal, antes de leer
      // nada: no es un detalle de la interfaz.
      if (args?.noticeAccepted !== true) return { ok: false, reason: "notice-required" };
      if (typeof args?.srcPath !== "string" || args.srcPath.length === 0) {
        return { ok: false, reason: "unreadable" };
      }
      // Re-autenticación, en la forma de la rotación: la
      // credencial escrita debe desenvolver la DEK de la
      // sesión; si no, no se pide nada más.
      if (typeof args?.vaultPassword !== "string" || args.vaultPassword.length === 0) {
        return { ok: false, reason: "reauth-failed" };
      }
      try {
        const { dek } = await unlockVaultWith(dirs().vault, [
          new PasswordCustodyProvider(args.vaultPassword),
        ]);
        if (!dek.equals(session.dek)) return { ok: false, reason: "reauth-failed" };
      } catch {
        return { ok: false, reason: "reauth-failed" };
      }
      // Pre-vuelo sin tocar el destino: el contenedor se
      // lee y verifica entero (huellas incluidas), la
      // versión se dirime y, en un v2, la contraseña de
      // respaldo se prueba contra la envoltura AQUÍ, para
      // que una contraseña mala falle antes del
      // desmontaje y el destino quede intacto al byte; el
      // núcleo re-verifica todo en el gesto mismo, así
      // que lo que el pre-vuelo aprueba no se da por
      // hecho: se vuelve a comprobar al sustituir.
      try {
        const { manifest } = openBackupContainer(args.srcPath);
        if (manifest.version >= 2) {
          if (typeof args?.backupPassword !== "string" || args.backupPassword.length === 0) {
            return { ok: false, reason: "backup-password-required" };
          }
          try {
            const dek = await unwrapBackupKey(manifest as BackupManifest, args.backupPassword);
            dek.fill(0);
          } catch {
            // Cargo 4 · P-B1: la razón nombrada se asienta
            // también en esta salida (la escena gobernada
            // de la contraseña mala), en el piso de
            // memoria: el pre-vuelo no desmonta nada y su
            // batería cobra el destino byte-idéntico, así
            // que este asiento no toca el disco.
            seatSurgeryOutcomeMemory({ gesture: "restore", reason: "backup-password-wrong" });
            return { ok: false, reason: "backup-password-wrong" };
          }
        }
        // F6-3: que no quepa se dice aquí, con la sesión viva y sin tocar nada.
        assertFreeSpace(dirs().base, backupPayloadBytes(manifest));
      } catch (err) {
        if (err instanceof BackupNoSpaceError) return { ok: false, reason: "no-space" };
        if (err instanceof BackupTooNewError) return { ok: false, reason: "too-new" };
        if (err instanceof BackupFromPhoneError) return { ok: false, reason: "from-phone" };
        if (err instanceof BackupError) return { ok: false, reason: "corrupt" };
        return { ok: false, reason: "unreadable" };
      }
      // El censo de huérfanas corre TAMBIÉN aquí, en el
      // pre-vuelo (cura 4 de la ronda 2, H-12): es el
      // mismo censo del núcleo, y un rechazo predecible
      // no puede costar la sesión. Con huérfanas se
      // responde con los nombres y el texto entero del
      // núcleo, el desenlace se asienta en el piso de
      // memoria (la sesión sigue viva, como en la
      // contraseña mala de arriba) y la sesión queda
      // intacta. El censo del núcleo no se retira: es la
      // red bajo este pre-vuelo.
      const orphanPreview = previewRestoreOrphans(args.srcPath, dirs().base);
      if (orphanPreview.orphans.length > 0) {
        seatSurgeryOutcomeMemory({
          gesture: "restore",
          reason: "orphans",
          names: orphanPreview.orphans,
        });
        return {
          ok: false,
          reason: "orphans",
          names: orphanPreview.orphans,
          message: orphanPreview.message,
        };
      }
      // Desmontaje entero: ningún mango vivo sobre los
      // ficheros que se van a sustituir. La sesión se
      // bloquea aquí y no vuelve en este proceso.
      await dismantleVaultForSurgery();
      try {
        const result = await restoreVaultBackup({
          dir: dirs().base,
          vaultDir: dirs().vault,
          srcPath: args.srcPath,
          providers: [new PasswordCustodyProvider(args.vaultPassword)],
          backupPassword: args.backupPassword,
        });
        // La salida de la rotación: la respuesta no
        // vuelve, el proceso sale. Al reabrir, todo abre
        // con la contraseña de siempre, porque la DEK
        // restaurada quedó envuelta con la custodia local.
        app.relaunch();
        app.exit(0);
        return { ok: true, legacy: result.legacyCleartextKey };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // Cargo 4 · P-B1: el desmontaje ya se llevó la
        // sesión y las notas de la tarjeta; el desenlace
        // se asienta en las prefs para que la foto lo
        // sirva tras reabrir. Solo viajan la razón
        // nombrada y los nombres: el mensaje crudo se
        // queda en esta respuesta, nunca se persiste.
        if (message.startsWith("la contraseña de respaldo no abre este respaldo")) {
          await seatSurgeryOutcome({ gesture: "restore", reason: "backup-password-wrong" });
          return { ok: false, reason: "backup-password-wrong" };
        }
        const ORPHAN_PREFIX = "el destino guarda bases que no vienen en el respaldo: ";
        if (message.startsWith(ORPHAN_PREFIX)) {
          const names = message.slice(ORPHAN_PREFIX.length).split(". Si se restaura")[0].split(", ");
          await seatSurgeryOutcome({ gesture: "restore", reason: "orphans", names });
          return { ok: false, reason: "orphans", names };
        }
        await seatSurgeryOutcome({ gesture: "restore", reason: "restore-failed" });
        return { ok: false, reason: "restore-failed", message };
      }
  });

  // Canal D-1(a) (decisión del dueño del 2026-11-26, D-1
  // por la (a)): la vista previa de la vuelta con el
  // respaldo, desde la puerta bloqueada. La guarda es
  // contraria a la de la tarjeta: esta puerta solo existe
  // SIN sesión (con la bóveda abierta manda la tarjeta de
  // Ajustes) y sin bóveda no hay puerta que enseñar. El
  // pre-vuelo lee y verifica el contenedor entero sin
  // tocar un byte del destino y dirime el formato antes
  // de pedir contraseña alguna: por esta puerta solo
  // entra el formato 2, y el v1 muere aquí con su razón.
  handle("nido:backup-recover-preview", async (_e, args: { srcPath: string }) => {
      if (!vaultExists()) return { ok: false, reason: "no-vault" };
      if (session) return { ok: false, reason: "session-open" };
      if (typeof args?.srcPath !== "string" || args.srcPath.length === 0) {
        return { ok: false, reason: "unreadable" };
      }
      try {
        const { manifest } = openBackupContainer(args.srcPath);
        if (manifest.version === 1) {
          return {
            ok: false,
            reason: "legacy-not-admitted",
            legacy: true,
            version: 1,
            createdAt: manifest.createdAt,
            entries: manifest.entries.map((entry) => entry.path),
          };
        }
        return {
          ok: true,
          version: manifest.version,
          createdAt: manifest.createdAt,
          entries: manifest.entries.map((entry) => entry.path),
        };
      } catch (err) {
        if (err instanceof BackupTooNewError) return { ok: false, reason: "too-new" };
        if (err instanceof BackupFromPhoneError) return { ok: false, reason: "from-phone" };
        if (err instanceof BackupError) return { ok: false, reason: "corrupt" };
        return { ok: false, reason: "unreadable" };
      }
  });

  // El gesto de la vuelta (D-1(a)). El gobierno de la
  // puerta, sin rebajarlo (revisión de seguridad de la
  // tanda): la contraseña del respaldo es llave maestra
  // al portador — fichero y contraseña son la vuelta
  // total en cualquier máquina — y la puerta la gobierna
  // con el aviso exigido en el principal ANTES de leer un
  // byte, la verificación entera del pre-vuelo, y el
  // rastro persistido de vueltas e intentos; sin atarla a
  // la máquina y sin contador de intentos (el coste por
  // intento es el scrypt sellado del núcleo). La
  // contraseña NUEVA se dirime antes del pre-vuelo, en el
  // orden de la prep: primero la coincidencia con su
  // confirmación, después el mínimo B-7 contado en puntos
  // de código contra la constante sellada. Las guardas
  // (sin bóveda, con sesión, sin aviso, la nueva) no se
  // asientan: no son intentos contra la puerta. El
  // intento con la contraseña del respaldo mala SÍ se
  // asienta, y persistido — diferencia nombrada con la
  // vía de siempre, donde el pre-vuelo asienta solo en
  // memoria porque la sesión sigue viva y su tarjeta
  // enseña la nota en el acto; aquí el gesto corre ante
  // nadie, la app puede cerrarse en la puerta y el dueño
  // tiene que poder saberlo al desbloquear. En la puerta
  // bloqueada no hay mangos que desmontar: la sesión es
  // nula por la guarda, y el gesto no crea ninguna: la
  // DEK restaurada queda envuelta bajo la contraseña
  // nueva y el proceso se relanza bloqueado.
  handle("nido:backup-recover", async (_e, args: { srcPath: string; backupPassword?: string; newPassword: string; newPasswordConfirm: string; noticeAccepted: boolean }) => {
      if (!vaultExists()) return { ok: false, reason: "no-vault" };
      if (session) return { ok: false, reason: "session-open" };
      if (args?.noticeAccepted !== true) return { ok: false, reason: "notice-required" };
      if (typeof args?.srcPath !== "string" || args.srcPath.length === 0) {
        return { ok: false, reason: "unreadable" };
      }
      if (typeof args?.newPassword !== "string" || args.newPassword !== args.newPasswordConfirm) {
        return { ok: false, reason: "new-password-mismatch" };
      }
      if ([...args.newPassword].length < MIN_PASSWORD_CHARS) {
        return { ok: false, reason: "new-password-too-short" };
      }
      // Pre-vuelo sin tocar el destino, el espejo del de
      // la tarjeta: el contenedor entero se verifica, el
      // formato se dirime y la contraseña del respaldo se
      // prueba contra la envoltura en memoria; el núcleo
      // re-verifica todo en el gesto mismo.
      let manifest: BackupManifest;
      try {
        manifest = openBackupContainer(args.srcPath).manifest as BackupManifest;
      } catch (err) {
        if (err instanceof BackupTooNewError) return { ok: false, reason: "too-new" };
        if (err instanceof BackupFromPhoneError) return { ok: false, reason: "from-phone" };
        if (err instanceof BackupError) return { ok: false, reason: "corrupt" };
        return { ok: false, reason: "unreadable" };
      }
      if ((manifest as { version: number }).version === 1) {
        return { ok: false, reason: "legacy-not-admitted", legacy: true };
      }
      if (typeof args?.backupPassword !== "string" || args.backupPassword.length === 0) {
        return { ok: false, reason: "backup-password-required" };
      }
      try {
        const dek = await unwrapBackupKey(manifest, args.backupPassword);
        dek.fill(0);
      } catch {
        await seatSurgeryOutcome({ gesture: "restore", reason: "backup-password-wrong" });
        return { ok: false, reason: "backup-password-wrong" };
      }
      try {
        assertFreeSpace(dirs().base, backupPayloadBytes(manifest));
      } catch {
        return { ok: false, reason: "no-space" };
      }
      const orphanPreview = previewRestoreOrphans(args.srcPath, dirs().base);
      if (orphanPreview.orphans.length > 0) {
        await seatSurgeryOutcome({
          gesture: "restore",
          reason: "orphans",
          names: orphanPreview.orphans,
        });
        return {
          ok: false,
          reason: "orphans",
          names: orphanPreview.orphans,
          message: orphanPreview.message,
        };
      }
      // El nivel de custodia de la bóveda perdida, leído
      // antes de sustituir su blob: si la vuelta baja el
      // nivel (de hardware a contraseña), el desenlace lo
      // declara y la tarjeta lo enseña.
      let prevCustody: CustodyLevel | null = null;
      try {
        prevCustody = readVaultBlob(dirs().vault).provider;
      } catch {
        prevCustody = null;
      }
      // Ningún mango vivo sobre los ficheros que se sustituyen,
      // aunque no haya sesión (ver closeSurgeryHandles).
      await closeSurgeryHandles();
      try {
        const result = await recoverVaultWithBackup({
          dir: dirs().base,
          vaultDir: dirs().vault,
          srcPath: args.srcPath,
          backupPassword: args.backupPassword,
          newPassword: args.newPassword,
        });
        const custodyDropped =
          prevCustody !== null &&
          CUSTODY_LADDER.indexOf(result.custodyLevel) > CUSTODY_LADDER.indexOf(prevCustody);
        await seatSurgeryOutcome({
          gesture: "restore",
          reason: "recovered-password-reset",
          custodyLevel: result.custodyLevel,
          ...(custodyDropped ? { custodyDropped: true } : {}),
        });
        app.relaunch();
        app.exit(0);
        return { ok: true, custodyLevel: result.custodyLevel, custodyDropped };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.startsWith("la contraseña de respaldo no abre este respaldo")) {
          await seatSurgeryOutcome({ gesture: "restore", reason: "backup-password-wrong" });
          return { ok: false, reason: "backup-password-wrong" };
        }
        const ORPHAN_PREFIX = "el destino guarda bases que no vienen en el respaldo: ";
        if (message.startsWith(ORPHAN_PREFIX)) {
          const names = message.slice(ORPHAN_PREFIX.length).split(". Si se restaura")[0].split(", ");
          await seatSurgeryOutcome({ gesture: "restore", reason: "orphans", names });
          return { ok: false, reason: "orphans", names };
        }
        await seatSurgeryOutcome({ gesture: "restore", reason: "restore-failed" });
        return { ok: false, reason: "restore-failed", message };
      }
  });

  // Superficies de bóveda (PAQ-2): borrar todo. La
  // aceptación del alcance y la re-autenticación las
  // exige el principal; el desmontaje es el de
  // restaurar; la primitiva es la extendida
  // (vaultWipe.ts), nunca la de un solo fichero. Si
  // quedan restos, la app NO se reinicia fingiendo
  // éxito: el marcador queda puesto y el próximo
  // arranque completa el borrado antes de enseñar nada.
  handle("nido:vault-wipe", async (_e, args: { password: string; scopeAccepted: boolean }) => {
      if (!vaultExists()) return { ok: false, reason: "no-vault" };
      if (!session) return { ok: false, reason: "locked" };
      if (args?.scopeAccepted !== true) return { ok: false, reason: "scope-required" };
      if (typeof args?.password !== "string" || args.password.length === 0) {
        return { ok: false, reason: "reauth-failed" };
      }
      try {
        const { dek } = await unlockVaultWith(dirs().vault, [
          new PasswordCustodyProvider(args.password),
        ]);
        if (!dek.equals(session.dek)) return { ok: false, reason: "reauth-failed" };
      } catch {
        return { ok: false, reason: "reauth-failed" };
      }
      await dismantleVaultForSurgery();
      // #116: el borrado olvida también lo pendiente en
      // memoria (el gancho de la primitiva): una pregunta
      // del enrutador abierta antes del borrado no puede
      // consumirse en el turno siguiente al borrado,
      // dentro del mismo proceso.
      const leftovers = wipeAllState(dirs().base, undefined, {
        forgetInMemoryState: () => resetConversationState(),
      });
      // H-1 (ronda 9): el borrado se lleva los dos registros
      // (el del CrashGuard y el de sesión nativa) con models/;
      // las copias en proceso de la fachada se olvidan aquí,
      // inmediatamente tras el borrado, o resucitarían los
      // ficheros borrados en la siguiente carga (la forma del
      // móvil).
      llamaEngine.resetCrashGuardMemory();
      llamaEngine.resetNativeSessionMemory();
      if (leftovers.length > 0) {
        // Cargo 4 · P-B2: el asiento se escribe DESPUÉS
        // del borrado (el fichero de prefs está en su
        // censo: un asiento previo caería con él), para
        // que la foto lo sirva a la bóveda nueva.
        await seatSurgeryOutcome({ gesture: "wipe", reason: "wipe-incomplete", names: leftovers });
        return { ok: false, reason: "wipe-incomplete", names: leftovers };
      }
      // Al reabrir no hay bóveda: la app enseña su primer
      // día, el flujo de creación que ya existe.
      app.relaunch();
      app.exit(0);
      return { ok: true };
  });
}
