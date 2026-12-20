/**
 * ARR-P3 · La partición de la instalación en dos bloques.
 *
 * Contratos sobre la fuente, en la forma de la casa:
 *
 *  - La entrada espera SOLO la cabeza, abre la carcasa y
 *    lanza la cola sin esperarla (index.ts).
 *  - La cabeza lleva lo que la puerta necesita: las
 *    recuperaciones del arranque, los registros de
 *    directorios y registerVaultIpc; y NO lleva los
 *    ejecutores, los servidores ni el resto de canales.
 *  - La cola lleva todo lo demás, y la forma monolítica
 *    (installServices) sigue existiendo como cabeza + cola
 *    esperada, para el banco y las baterías.
 *  - El cerrojo: el desbloqueo y la creación de bóveda
 *    esperan servicesTailSettled y responden
 *    «services-incomplete» si la cola rechazó.
 *
 * Las baterías de comportamiento que instalan los servicios
 * enteros (agenda, action-log, cableado…) siguen corriendo
 * contra la forma monolítica y son la otra mitad de la
 * prueba: la partición no cambia el estado final.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const services = readFileSync(new URL("./services.ts", import.meta.url), "utf8");
const index = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
const ipcVault = readFileSync(new URL("./ipcVault.ts", import.meta.url), "utf8");

function region(text: string, from: string, to: string): string {
  const a = text.indexOf(from);
  const b = text.indexOf(to, a);
  expect(a).toBeGreaterThan(-1);
  expect(b).toBeGreaterThan(a);
  return text.slice(a, b);
}

describe("ARR-P3 · la partición de installServices", () => {
  it("la entrada: cabeza esperada, carcasa, cola sin esperar", () => {
    const headAt = index.indexOf("await installServicesHead();");
    const shellAt = index.indexOf("bootShell({");
    const tailAt = index.indexOf("startServicesTail();");
    expect(headAt).toBeGreaterThan(-1);
    expect(shellAt).toBeGreaterThan(headAt);
    expect(tailAt).toBeGreaterThan(shellAt);
    expect(index).not.toContain("await installServices();");
    expect(index).not.toContain("await startServicesTail");
  });

  it("la cabeza lleva la puerta y no lleva la cola", () => {
    const head = region(services, "export async function installServicesHead", "export function startServicesTail");
    for (const piece of [
      "await loadPrefs();",
      "await loadResidentLocalesFor(prefs.lang);",
      "recoverPendingRestore",
      "setLlamaModelsDir(dirs().models);",
      "setPacksDataDir(path.join(dirs().store, \"packs\"));",
      "registerVaultIpc();",
    ]) {
      expect(head, piece).toContain(piece);
    }
    for (const piece of [
      "startNoticeRuntime(",
      "startTaskRuntime(",
      "startActionLogPersistence();",
      "installNoticeShell(",
      "nidoMessaging.install();",
      "mcp.install();",
      "localApi.install();",
      "registerConversationIpc();",
    ]) {
      expect(head, piece).not.toContain(piece);
    }
  });

  it("la cola lleva el resto y la forma monolítica la espera", () => {
    const tail = region(services, "export function startServicesTail", "export async function servicesTailSettled");
    for (const piece of [
      "startActionLogPersistence();",
      "startNoticeRuntime(",
      "startTaskRuntime(",
      "installNoticeShell(",
      "nidoMessaging.install();",
      "mcp.install();",
      "localApi.install();",
      "registerConversationIpc();",
      "registerModelIpc();",
    ]) {
      expect(tail, piece).toContain(piece);
    }
    const mono = services.slice(services.indexOf("export async function installServices(): Promise<void>"));
    expect(mono).toContain("await installServicesHead();");
    expect(mono).toContain("startServicesTail();");
    expect(mono).toContain("await tailPromise;");
  });

  it("el cerrojo protege el desbloqueo y la creación", () => {
    expect(services).toContain("export async function servicesTailSettled(): Promise<boolean>");
    const unlock = region(ipcVault, "nido:vault-unlock", "nido:vault-lock");
    expect(unlock).toContain("if (!(await servicesTailSettled())) return { ok: false, reason: \"services-incomplete\" };");
    expect(unlock.indexOf("servicesTailSettled()")).toBeLessThan(unlock.indexOf("settlePendingRotation(sess, provider)"));
    const create = region(ipcVault, "nido:vault-create", "nido:vault-unlock");
    expect(create).toContain("services-incomplete");
    expect(create.indexOf("servicesTailSettled()")).toBeLessThan(create.indexOf("await onUnlocked(sess);"));
  });
});
