/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La familia de textos internos H (cargo 3 de la cadena
 * reabierta pre-E12): las seis pinturas que enseñaban
 * texto interno crudo (H-1..H-6) cobran su mapa cerrado
 * de razones a letra localizada en es/en/pt, en la forma
 * de los contratos de cableado hermanos (PC no tiene
 * arnés de componentes: los cargos se cobran como
 * contratos sobre la fuente, y cobran la cadena, no el
 * gesto en vivo). Por partida: el mapa contra el
 * vocabulario que su manejador emite (leído de la fuente
 * de `services.ts`), la ausencia de la pintura cruda en
 * su sitio de `App.tsx`, y la letra verbatim ×3 de cada
 * clave nueva contra las tablas de la prep (las claves
 * que ya existían se cobran por existencia ×3).
 *
 * Nacimiento gobernado sobre la base sin la cura:
 * 32 rojos / 8 verdes de guarda (H-1 12/0, H-2 4/0,
 * H-3 4/0, H-4 5/0, H-5 3/1, H-6 4/7). Los verdes son
 * los mapas y brazos que hoy ya casan (la tarjeta de
 * exportar ya pre-empta la contraseña corta; siete
 * brazos de `restoreFailNote` ya mapean): su oficio es
 * que la cura no los rompa.
 *
 * Sucesión (cargo 3 de la cadena pre-E12, dirimen
 * H-1 × UI-15, 2026-11-25): el último caso de H-1
 * cobraba que la caja mono desaparece de la tarjeta
 * de error de carga; el dirimen del coordinador
 * restaura para esa tarjeta la forma de la base,
 * porque UI-15 (§B-99, gobierno sellado anterior para
 * esta tarjeta) manda el dato crudo tras el gesto de
 * detalle, nunca en la cara. La cara nombra por el
 * mapa en el campo `note`, nacido de `loadErrorText`
 * en los dos nacimientos, y el crudo
 * (`loadError.message`) vive solo dentro del bloque
 * `<details>`, bajo su `<summary>` de `detailTitle`:
 * el cargo de la guarda — la cara nombra por razón y
 * ningún crudo se pinta en ella — se cobra ahora
 * sobre esa forma reconciliada, sin caso nuevo.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const appSrc = readAppSource();
const servicesSrc = readServicesSource();

function locale(lang: string): Record<string, Record<string, unknown>> {
  return JSON.parse(
    readFileSync(fileURLToPath(new URL(`../../src/i18n/locales/${lang}.json`, import.meta.url)), "utf8"),
  ) as Record<string, Record<string, unknown>>;
}

/** La región de una componente: de su declaración a la siguiente función de primer nivel. */
function region(src: string, startMarker: string): string {
  const start = src.indexOf(startMarker);
  expect(start, `la componente ${startMarker} existe`).toBeGreaterThan(-1);
  const next = indexOfTopLevel(src, "\nfunction ", start + startMarker.length);
  return src.slice(start, next === -1 ? src.length : next);
}

/** La ventana de una función interna desde su marcador; cadena vacía si no existe. */
function fnWindow(src: string, marker: string, size = 1800): string {
  const start = src.indexOf(marker);
  return start === -1 ? "" : src.slice(start, start + size);
}

/** Un brazo del mapa: `case "<reason>":` seguido de cerca por la llamada a su clave. */
function arm(fn: string, reason: string, helper: string, key: string): void {
  const i = fn.indexOf(`case "${reason}":`);
  expect(i, `el brazo case "${reason}" existe`).toBeGreaterThan(-1);
  const j = fn.indexOf(`${helper}("${key}")`, i);
  expect(j, `el brazo "${reason}" devuelve ${helper}("${key}")`).toBeGreaterThan(-1);
  expect(j - i, `la clave de "${reason}" cae junto a su brazo`).toBeLessThan(260);
}

/** La letra verbatim de una clave nueva, contra la tabla de la prep, en los tres idiomas. */
function letra(section: string, key: string, values: readonly [string, string, string]): void {
  (["es", "en", "pt"] as const).forEach((lang, i) => {
    expect(locale(lang)[section]?.[key], `${section}.${key} en ${lang}`).toBe(values[i]);
  });
}

/** Una clave que ya existía: presente y no vacía en los tres idiomas. */
function keyExists(section: string, key: string): void {
  for (const lang of ["es", "en", "pt"] as const) {
    const v = locale(lang)[section]?.[key];
    expect(typeof v, `${section}.${key} en ${lang} existe`).toBe("string");
    expect((v as string).length, `${section}.${key} en ${lang} no está vacía`).toBeGreaterThan(0);
  }
}

/** Una clave retirada: ausente en los tres idiomas a la vez. */
function keyAbsent(section: string, key: string): void {
  for (const lang of ["es", "en", "pt"] as const) {
    expect(locale(lang)[section]?.[key], `${section}.${key} en ${lang} está retirada`).toBeUndefined();
  }
}

const modelsTab = region(appSrc, "function ModelsTab(");
const packsTab = region(appSrc, "function PacksTab(");
const voiceSection = region(appSrc, "function VoiceSection(");
const vaultCard = region(appSrc, "function VaultBackupCard(");
const loadErrorTextFn = fnWindow(modelsTab, "const loadErrorText");
const errorTextFn = fnWindow(modelsTab, "const errorText = (kind: string)");
const installFailPacksFn = fnWindow(packsTab, "const installFailText");
const removeFailFn = fnWindow(packsTab, "const removeFailText");
const installFailVoiceFn = fnWindow(voiceSection, "const installFailText");
const backupFailFn = fnWindow(vaultCard, "const backupFailNote");

/** El cuerpo exacto de una función flecha interna: de su marcador a su cierre. */
function fnExact(src: string, marker: string): string {
  const start = src.indexOf(marker);
  if (start === -1) return "";
  const end = src.indexOf("\n  };", start);
  return end === -1 ? src.slice(start, start + 1800) : src.slice(start, end + 5);
}

const restoreFn = fnExact(vaultCard, "const restoreFailNote");
const doExportFn = fnWindow(vaultCard, "const doExport", 1500);
const loadHandlers = fnWindow(servicesSrc, "handle(\"nido:model-load\"", 6500);
// Nota de sucesión (2026-11-28, ronda 14 · H-2): la
// guarda de vuelo creció la cabeza del manejador (la
// comprobación de la bandera y el finally que envuelve
// también la derivación de filas) y la razón nombrada
// quedó en el offset 1214, fuera de la ventana de 1200;
// la ventana pasa al tamaño por defecto del ayudante
// (1800). Lo afirmado no cambia: el manejador sigue
// atrapando lo que removePackRow lance y respondiendo
// remove-failed, medido sobre el texto real.
const packRemoveHandler = fnWindow(servicesSrc, "handle(\"nido:pack-remove\"", 1800);

describe("H-1 · el error de carga de modelo ya no pinta el código ni la excepción cruda", () => {
  it("locked → loadErrorLocked, con su letra ×3", () => {
    arm(loadErrorTextFn, "locked", "P", "loadErrorLocked");
    letra("pcSurface", "loadErrorLocked", [
      "La bóveda está bloqueada: desbloquéala y vuelve a intentarlo.",
      "The vault is locked: unlock it and try again.",
      "O cofre está bloqueado: desbloqueie-o e tente outra vez.",
    ]);
  });
  it("unknown-model → loadErrorUnknown, con su letra ×3", () => {
    arm(loadErrorTextFn, "unknown-model", "P", "loadErrorUnknown");
    letra("pcSurface", "loadErrorUnknown", [
      "Ese modelo ya no está en el catálogo de esta versión.",
      "That model is no longer in this version's catalogue.",
      "Esse modelo já não está no catálogo desta versão.",
    ]);
  });
  it("load-in-flight → loadErrorBusy, con su letra ×3", () => {
    arm(loadErrorTextFn, "load-in-flight", "P", "loadErrorBusy");
    letra("pcSurface", "loadErrorBusy", [
      "Hay una carga o una respuesta en curso: espera a que termine y vuelve a intentarlo.",
      "A load or a reply is already in progress: wait for it to finish and try again.",
      "Há um carregamento ou uma resposta em curso: espere terminar e tente outra vez.",
    ]);
  });
  it("turn-in-flight → loadErrorBusy (la misma letra: el consejo es el mismo)", () => {
    arm(loadErrorTextFn, "turn-in-flight", "P", "loadErrorBusy");
    keyExists("pcSurface", "loadErrorBusy");
  });
  it("locked-during-load → loadErrorLockedDuring, con su letra ×3", () => {
    arm(loadErrorTextFn, "locked-during-load", "P", "loadErrorLockedDuring");
    letra("pcSurface", "loadErrorLockedDuring", [
      "La bóveda se bloqueó mientras el modelo cargaba, así que la carga se detuvo.",
      "The vault locked while the model was loading, so the load stopped.",
      "O cofre bloqueou enquanto o modelo carregava, por isso o carregamento parou.",
    ]);
  });
  it("load-failed con errorKind network → la letra de errorText(errorNetwork)", () => {
    expect(loadErrorTextFn).toContain("errorText(errorKind");
    arm(errorTextFn, "network", "P", "errorNetwork");
    keyExists("pcSurface", "errorNetwork");
  });
  it("load-failed con errorKind integrity → la letra de errorText(errorIntegrity)", () => {
    expect(loadErrorTextFn).toContain("errorText(errorKind");
    arm(errorTextFn, "integrity", "P", "errorIntegrity");
    keyExists("pcSurface", "errorIntegrity");
  });
  it("load-failed con errorKind footprint → la letra de errorText(errorFootprint)", () => {
    expect(loadErrorTextFn).toContain("errorText(errorKind");
    arm(errorTextFn, "footprint", "P", "errorFootprint");
    keyExists("pcSurface", "errorFootprint");
  });
  it("load-failed con errorKind engine → la letra de errorText(errorEngine)", () => {
    expect(loadErrorTextFn).toContain("errorText(errorKind");
    arm(errorTextFn, "engine", "P", "errorEngine");
    keyExists("pcSurface", "errorEngine");
  });
  it("load-failed con errorKind disk → la letra de errorText(errorDisk)", () => {
    expect(loadErrorTextFn).toContain("errorText(errorKind");
    arm(errorTextFn, "disk", "P", "errorDisk");
    keyExists("pcSurface", "errorDisk");
  });
  it("load-failed con errorKind not-downloaded → la letra de errorText(errorNotDownloaded)", () => {
    expect(loadErrorTextFn).toContain("errorText(errorKind");
    arm(errorTextFn, "not-downloaded", "P", "errorNotDownloaded");
    keyExists("pcSurface", "errorNotDownloaded");
  });
  it("la caída genérica y las guardas: la cara nace del mapa, errorKind viaja, y el crudo vive solo tras el gesto de detalle", () => {
    expect(loadErrorTextFn).toMatch(/default:\s*return P\("loadErrorGeneric"\)/);
    letra("pcSurface", "loadErrorGeneric", [
      "La carga falló por un motivo que la app no sabe nombrar. Reiniciar la app suele resolverlo.",
      "Loading failed for a reason the app cannot name. Restarting the app usually fixes it.",
      "O carregamento falhou por um motivo que o app não sabe nomear. Reiniciar o app costuma resolver.",
    ]);
    expect(modelsTab).not.toContain("loadReply.error ?? loadReply.reason");
    expect(modelsTab).not.toContain("r.error ?? r.reason");
    expect(modelsTab).toContain("note: loadErrorText(loadReply.reason, loadReply.errorKind)");
    expect(modelsTab).toContain("note: loadErrorText(r.reason, r.errorKind)");
    expect(loadHandlers.match(/errorKind/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    const card = fnWindow(modelsTab, "{loadError && (", 900);
    expect(card).toContain("<p>{loadError.note}</p>");
    expect(card).toContain('<summary>{P("detailTitle")}</summary>');
    expect(card).toContain('<p className="mono-box">{loadError.message}</p>');
    expect(card).not.toContain("<p>{loadError.message}</p>");
    expect(card).toContain("{loadError.message}");
  });
});

describe("H-2 · el fallo de instalación de paquetes se nombra, no se incrusta", () => {
  it("locked → packsInstallLocked, con su letra ×3", () => {
    arm(installFailPacksFn, "locked", "P", "packsInstallLocked");
    letra("pcSurface", "packsInstallLocked", [
      "La instalación no empezó: la bóveda está bloqueada. Desbloquéala y vuelve a intentarlo.",
      "The install did not start: the vault is locked. Unlock it and try again.",
      "A instalação não começou: o cofre está bloqueado. Desbloqueie-o e tente outra vez.",
    ]);
  });
  it("unknown-pack → packsInstallUnknown, con su letra ×3", () => {
    arm(installFailPacksFn, "unknown-pack", "P", "packsInstallUnknown");
    letra("pcSurface", "packsInstallUnknown", [
      "Ese paquete ya no está en el catálogo de esta versión, así que no se puede instalar.",
      "That pack is no longer in this version's catalogue, so it cannot be installed.",
      "Esse pacote já não está no catálogo desta versão, por isso não pode ser instalado.",
    ]);
  });
  it("install-failed → packsInstallFailedGeneric, y el gesto pasa por el mapa", () => {
    arm(installFailPacksFn, "install-failed", "P", "packsInstallFailedGeneric");
    expect(packsTab).toContain("installFailText(r.reason)");
    letra("pcSurface", "packsInstallFailedGeneric", [
      "La instalación falló y el paquete no quedó instalado. Revisa la conexión y el espacio libre, y vuelve a intentarlo.",
      "The install failed and the pack was not installed. Check the connection and the free space, and try again.",
      "A instalação falhou e o pacote não ficou instalado. Verifique a conexão e o espaço livre, e tente outra vez.",
    ]);
  });
  it("cualquier otra razón cae en la genérica y la clave del hueco está retirada ×3", () => {
    expect(installFailPacksFn).toMatch(/default:\s*return P\("packsInstallFailedGeneric"\)/);
    keyAbsent("pcSurface", "packsInstallFailed");
    expect(appSrc).not.toContain("P(\"packsInstallFailed\")");
  });
});

describe("H-3 · el fallo al retirar un paquete se nombra, no se pinta la cadena de Electron", () => {
  it("locked → packsRemoveLocked, con su letra ×3", () => {
    arm(removeFailFn, "locked", "P", "packsRemoveLocked");
    letra("pcSurface", "packsRemoveLocked", [
      "No se quitó el paquete: la bóveda está bloqueada. Desbloquéala y vuelve a intentarlo.",
      "The pack was not removed: the vault is locked. Unlock it and try again.",
      "O pacote não foi removido: o cofre está bloqueado. Desbloqueie-o e tente outra vez.",
    ]);
  });
  it("not-imported → packsRemoveNotImported, con su letra ×3", () => {
    arm(removeFailFn, "not-imported", "P", "packsRemoveNotImported");
    letra("pcSurface", "packsRemoveNotImported", [
      "Ese paquete ya no estaba importado, así que no había nada que quitar.",
      "That pack was no longer imported, so there was nothing to remove.",
      "Esse pacote já não estava importado, por isso não havia nada para remover.",
    ]);
  });
  it("remove-failed y la rama catch → packsRemoveFailedGeneric, con su letra ×3", () => {
    arm(removeFailFn, "remove-failed", "P", "packsRemoveFailedGeneric");
    expect(removeFailFn).toMatch(/default:\s*return P\("packsRemoveFailedGeneric"\)/);
    // Las dos llamadas del gesto: la rama de respuesta y
    // la rama catch (la definición no es una llamada:
    // `const removeFailText = (reason…` no lleva el
    // paréntesis tras el nombre; el conteo gobernado es 2).
    expect(packsTab.match(/removeFailText\(/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    letra("pcSurface", "packsRemoveFailedGeneric", [
      "El paquete no se pudo quitar. Reiniciar la app suele resolverlo.",
      "The pack could not be removed. Restarting the app usually fixes it.",
      "Não foi possível remover o pacote. Reiniciar o app costuma resolver.",
    ]);
  });
  it("el manejador atrapa lo que removePackRow lance y responde remove-failed; la clave del hueco está retirada ×3", () => {
    expect(packRemoveHandler).toContain("try");
    expect(packRemoveHandler).toContain("catch");
    expect(packRemoveHandler).toContain("\"remove-failed\"");
    keyAbsent("pcSurface", "packsRemoveFailed");
    expect(appSrc).not.toContain("P(\"packsRemoveFailed\")");
  });
});

describe("H-4 · el error de instalación del activo de voz se nombra en su sección", () => {
  it("locked → installLocked, con su letra ×3", () => {
    arm(installFailVoiceFn, "locked", "V", "installLocked");
    letra("voiceSettings", "installLocked", [
      "La descarga no empezó: la bóveda está bloqueada. Desbloquéala y vuelve a intentarlo.",
      "The download did not start: the vault is locked. Unlock it and try again.",
      "A transferência não começou: o cofre está bloqueado. Desbloqueie-o e tente outra vez.",
    ]);
  });
  it("unknown-asset → installUnknown, con su letra ×3", () => {
    arm(installFailVoiceFn, "unknown-asset", "V", "installUnknown");
    letra("voiceSettings", "installUnknown", [
      "Ese modelo de voz ya no está en el catálogo de esta versión.",
      "That voice model is no longer in this version's catalogue.",
      "Esse modelo de voz já não está no catálogo desta versão.",
    ]);
  });
  it("already-installing → installBusy, con su letra ×3", () => {
    arm(installFailVoiceFn, "already-installing", "V", "installBusy");
    letra("voiceSettings", "installBusy", [
      "Ese modelo de voz ya se está descargando.",
      "That voice model is already downloading.",
      "Esse modelo de voz já está a ser transferido.",
    ]);
  });
  it("install-failed y cualquier otra → installFailed, con su letra ×3", () => {
    arm(installFailVoiceFn, "install-failed", "V", "installFailed");
    expect(installFailVoiceFn).toMatch(/default:\s*return V\("installFailed"\)/);
    letra("voiceSettings", "installFailed", [
      "El modelo de voz no se pudo descargar. Revisa la conexión y el espacio libre, y vuelve a intentarlo.",
      "The voice model could not be downloaded. Check the connection and the free space, and try again.",
      "Não foi possível transferir o modelo de voz. Verifique a conexão e o espaço livre, e tente outra vez.",
    ]);
  });
  it("la guarda: la reserva literal «error» y la lectura del crudo desaparecen del gesto", () => {
    expect(voiceSection).not.toContain("?? \"error\"");
    expect(voiceSection).not.toContain("r?.error ??");
    expect(voiceSection).toContain("installFailText(r?.reason)");
  });
});

describe("H-5 · exportar el respaldo nombra su fallo por razón, nunca pinta el mensaje", () => {
  it("locked → vaultBackupLocked, con su letra ×3", () => {
    arm(backupFailFn, "locked", "P", "vaultBackupLocked");
    letra("pcSurface", "vaultBackupLocked", [
      "El respaldo no empezó: la bóveda está bloqueada. Desbloquéala y vuelve a intentarlo.",
      "The backup did not start: the vault is locked. Unlock it and try again.",
      "A cópia não começou: o cofre está bloqueado. Desbloqueie-o e tente outra vez.",
    ]);
  });
  it("no-dest → vaultBackupNoDest, con su letra ×3", () => {
    arm(backupFailFn, "no-dest", "P", "vaultBackupNoDest");
    letra("pcSurface", "vaultBackupNoDest", [
      "El respaldo no empezó: falta elegir dónde guardarlo.",
      "The backup did not start: no destination was chosen.",
      "A cópia não começou: falta escolher onde guardá-la.",
    ]);
  });
  it("backup-failed y cualquier otra → vaultBackupFailed, y el gesto ya no consume el mensaje", () => {
    arm(backupFailFn, "backup-failed", "P", "vaultBackupFailed");
    expect(backupFailFn).toMatch(/default:\s*return P\("vaultBackupFailed"\)/);
    expect(doExportFn).not.toContain("r.message");
    keyExists("pcSurface", "vaultBackupFailed");
  });
  it("guarda · backup-password-short ya se nombra con su clave propia antes de llamar", () => {
    expect(doExportFn).toContain("setBackupNote(P(\"vaultBackupPasswordShort\"))");
    keyExists("pcSurface", "vaultBackupPasswordShort");
  });
});

describe("H-6 · restaurar: el mapa se completa y la rama por defecto deja de devolver el mensaje", () => {
  it("backup-password-wrong → vaultRestoreWrongBackupPassword (guarda)", () => {
    arm(restoreFn, "backup-password-wrong", "P", "vaultRestoreWrongBackupPassword");
    keyExists("pcSurface", "vaultRestoreWrongBackupPassword");
  });
  it("backup-password-required → vaultRestorePasswordRequired (guarda)", () => {
    arm(restoreFn, "backup-password-required", "P", "vaultRestorePasswordRequired");
    keyExists("pcSurface", "vaultRestorePasswordRequired");
  });
  it("reauth-failed → vaultRestoreReauthFailed (guarda)", () => {
    arm(restoreFn, "reauth-failed", "P", "vaultRestoreReauthFailed");
    keyExists("pcSurface", "vaultRestoreReauthFailed");
  });
  it("too-new → vaultRestoreTooNew (guarda)", () => {
    arm(restoreFn, "too-new", "P", "vaultRestoreTooNew");
    keyExists("pcSurface", "vaultRestoreTooNew");
  });
  it("orphans → vaultRestoreOrphans con los nombres (guarda)", () => {
    arm(restoreFn, "orphans", "P", "vaultRestoreOrphans");
    expect(restoreFn).toContain("fill(P(\"vaultRestoreOrphans\")");
    keyExists("pcSurface", "vaultRestoreOrphans");
  });
  it("corrupt → vaultRestoreCorrupt (guarda)", () => {
    arm(restoreFn, "corrupt", "P", "vaultRestoreCorrupt");
    keyExists("pcSurface", "vaultRestoreCorrupt");
  });
  it("unreadable → vaultRestoreCorrupt (guarda: su letra dice exactamente eso)", () => {
    arm(restoreFn, "unreadable", "P", "vaultRestoreCorrupt");
    keyExists("pcSurface", "vaultRestoreCorrupt");
  });
  it("locked → vaultRestoreLocked, con su letra ×3", () => {
    arm(restoreFn, "locked", "P", "vaultRestoreLocked");
    letra("pcSurface", "vaultRestoreLocked", [
      "La restauración no empezó: la bóveda está bloqueada. Desbloquéala y vuelve a intentarlo.",
      "The restore did not start: the vault is locked. Unlock it and try again.",
      "O restauro não começou: o cofre está bloqueado. Desbloqueie-o e tente outra vez.",
    ]);
  });
  it("notice-required → vaultRestoreNoticeRequired, con su letra ×3", () => {
    arm(restoreFn, "notice-required", "P", "vaultRestoreNoticeRequired");
    letra("pcSurface", "vaultRestoreNoticeRequired", [
      "Para restaurar hay que aceptar primero el aviso de que lo actual se sustituye.",
      "To restore, first accept the notice that what is here now will be replaced.",
      "Para restaurar, é preciso aceitar primeiro o aviso de que o conteúdo atual será substituído.",
    ]);
  });
  it("restore-failed ya no devuelve el mensaje: el parámetro sale de la firma y de su llamada", () => {
    expect(restoreFn).not.toContain("message");
    expect(appSrc).not.toContain("restoreFailNote(r.reason, r.names, r.message)");
    keyExists("pcSurface", "vaultRestoreFailed");
  });
  it("una razón desconocida cae en vaultRestoreFailed", () => {
    expect(restoreFn).toMatch(/default:\s*return P\("vaultRestoreFailed"\)/);
    keyExists("pcSurface", "vaultRestoreFailed");
  });
});
