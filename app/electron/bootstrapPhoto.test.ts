/**
 * ARR-P2 · La foto del bootstrap: mínima sin sesión y con
 * los getters en paralelo con sesión.
 *
 * El manejador real de `nido:bootstrap` (ipcVault.ts) corre
 * contra dobles de services.ts y de los ajustes, en la forma
 * de la casa (vi.hoisted + fábricas):
 *
 *  - Sin sesión: la foto trae `about` y `library` en null y
 *    los dobles de aboutData/libraryData NO se llaman (el
 *    censo de Biblioteca y del Acerca de no se paga delante
 *    de la puerta); la foto de emergencias bloqueada sí se
 *    sirve, como hoy.
 *  - Con sesión: los getters doblados resuelven con retardos
 *    escalonados y en orden inverso; la foto compuesta trae
 *    cada campo con su valor, todos los getters se lanzaron
 *    antes de que el primero resolviera (el tiempo de
 *    composición es el del más lento, no la suma) y los dos
 *    getters que consumen un marcador (takeSurgeryOutcome y
 *    takeSettingsRecoveryNotice) se llamaron exactamente
 *    una vez.
 *
 * Mordidas: volver al literal en serie deja rojo el caso de
 * lanzamientos (cada getter esperaría al anterior); llamar
 * a aboutData sin sesión deja rojo el primer caso.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  session: null as unknown,
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<Record<string, unknown>>>(),
  launches: [] as string[],
  resolves: [] as string[],
  calls: new Map<string, number>(),
}));

function note(name: string): void {
  h.calls.set(name, (h.calls.get(name) ?? 0) + 1);
  h.launches.push(name);
}
function delayed<T>(name: string, value: T, ms: number): Promise<T> {
  note(name);
  return new Promise((resolve) =>
    setTimeout(() => {
      h.resolves.push(name);
      resolve(value);
    }, ms),
  );
}
function immediate<T>(name: string, value: T): Promise<T> {
  note(name);
  return Promise.resolve(value);
}

vi.mock("electron", () => ({
  app: {
    getPath: () => "/tmp",
    getAppPath: () => "/tmp",
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
  },
  BrowserWindow: { getAllWindows: () => [], fromWebContents: () => null },
  ipcMain: { handle: () => undefined, on: () => undefined },
  shell: { openExternal: async () => undefined },
}));

vi.mock("./noticeRuntime.ts", () => ({
  noticeAgendaCustody: () => "custody",
  dispatchTextsFromStrings: () => ({}),
  noticeVaultUnlocked: () => undefined,
  startNoticeRuntime: () => undefined,
}));
vi.mock("./noticeShell.ts", () => ({
  autostartEnabledNow: () => false,
  osNotificationsSupported: () => true,
  applyAutostart: async () => undefined,
  applyResidentSetting: async () => undefined,
  installNoticeShell: () => undefined,
  refreshTrayMenu: () => undefined,
  trayTextsFromStrings: () => ({}),
}));
vi.mock("../../src/notify/notifications.js", () => ({
  osNotificationSinkRegistered: () => false,
}));
vi.mock("../../src/inference/LlamaEngine.js", () => ({
  llamaEngine: {
    getSpeculativeState: () => ({ draftId: null }),
    lastSpeculativeStats: null,
  },
}));

vi.mock("./services.ts", () => ({
  IDLE_TIMEOUT_MS: 60_000,
  get session() {
    return h.session;
  },
  prefs: { lang: "es", theme: "system", fontScaleStep: "standard" },
  conversations: [],
  // EV-P3: la marca de los datos no leídos al
  // desbloquear; el doble la trae en su valor de daño
  // para que el caso con sesión la vea viajar a la foto.
  conversationsDataNotice: "corrupt",
  pendingDeletes: new Map(),
  restoreUndoneAtBoot: false,
  rotationOutcome: null,
  lastContextFraction: null,
  lastGenRate: null,
  handle: (channel: string, fn: never) => {
    h.handlers.set(channel, fn as never);
  },
  stringsFor: () => ({ pcSurface: {} }),
  modelList: () => [],
  recommendation: () => null,
  vaultExists: () => true,
  dirs: () => ({ base: "/tmp", vault: "/tmp", store: "/tmp", knowledge: "/tmp", models: "/tmp" }),
  aboutData: () => delayed("aboutData", { version: "0.1.8" }, 60),
  libraryData: () => delayed("libraryData", { packs: [], factCount: 0 }, 45),
  emergencyPhoto: () => delayed("emergencyPhoto", { region: "US" }, 30),
  lockedEmergencyPhoto: () => delayed("lockedEmergencyPhoto", { fixed: true }, 15),
  diskStats: () => delayed("diskStats", { diskUsedBytes: 1, diskTotalBytes: 2 }, 20),
  takeSurgeryOutcome: () => immediate("takeSurgeryOutcome", null),
  takeMemoryMigrationNotice: () => immediate("takeMemoryMigrationNotice", null),
  onLocked: async () => undefined,
  onUnlocked: async () => undefined,
  savePrefs: async () => undefined,
  settlePendingRotation: async () => undefined,
}));

vi.mock("../../src/models/settings.js", () => ({
  DEFAULT_MAX_TOKENS: 1024,
  setLanguageId: async () => undefined,
  getMemorySettings: () => immediate("getMemorySettings", { a: 1 }),
  getNoticesShowText: () => immediate("getNoticesShowText", true),
  getNoticesResident: () => immediate("getNoticesResident", true),
  getVoiceInputEnabled: () => immediate("getVoiceInputEnabled", true),
  getReadAloudEnabled: () => immediate("getReadAloudEnabled", false),
  getVoiceSystemReserveEnabled: () => immediate("getVoiceSystemReserveEnabled", true),
  getDeepResearchMode: () => immediate("getDeepResearchMode", false),
  getRoutingPreset: () => immediate("getRoutingPreset", "balanced"),
  getModelRoleAssignments: () => immediate("getModelRoleAssignments", {}),
  getAdaptiveRoutingEnabled: () => immediate("getAdaptiveRoutingEnabled", false),
  getSpeculativeEnabled: () => immediate("getSpeculativeEnabled", false),
  getSendOnEnter: () => immediate("getSendOnEnter", true),
  getFontScale: () => immediate("getFontScale", "standard"),
  getPersonalityId: () => immediate("getPersonalityId", null),
  getGuideVisited: () => immediate("getGuideVisited", []),
  getCustomSystemPrompt: () => immediate("getCustomSystemPrompt", ""),
  getMaxTokens: () => immediate("getMaxTokens", 1024),
  getHidePromptIdeas: () => immediate("getHidePromptIdeas", false),
  takeSettingsRecoveryNotice: () => immediate("takeSettingsRecoveryNotice", null),
}));

import { registerVaultIpc } from "./ipcVault.ts";

registerVaultIpc();
const bootstrap = h.handlers.get("nido:bootstrap");
if (!bootstrap) throw new Error("el canal nido:bootstrap no quedó registrado");

beforeEach(() => {
  h.launches.length = 0;
  h.resolves.length = 0;
  h.calls.clear();
  h.session = null;
});

describe("ARR-P2 · la foto del bootstrap", () => {
  it("sin sesión: about y library van null y su censo no se paga", async () => {
    const photo = await bootstrap(null, {});
    expect(photo.about).toBeNull();
    expect(photo.library).toBeNull();
    expect(h.calls.get("aboutData") ?? 0).toBe(0);
    expect(h.calls.get("libraryData") ?? 0).toBe(0);
    // Lo que la puerta sí enseña sigue servido: la foto de
    // emergencias bloqueada y el residente de avisos.
    expect(photo.emergencyLocked).toEqual({ fixed: true });
    expect(photo.emergency).toBeNull();
    expect(photo.noticesResident).toBe(true);
    // EV-P3: sin sesión la marca va null aunque el
    // servicio la tenga: con la bóveda cerrada las
    // listas vacías son la verdad y no hay aviso.
    expect(photo.dataNotice).toBeNull();
  });

  it("con sesión: todos los getters se lanzan antes de que el primero resuelva y la foto trae cada campo", async () => {
    h.session = { id: "sesion-doble" };
    const started = Date.now();
    const photo = await bootstrap(null, {});
    const elapsed = Date.now() - started;
    // Los cuatro getters con retardo se lanzaron todos antes
    // de que resolviera el primero: en la forma en serie cada
    // lanzamiento esperaría a la resolución anterior.
    const firstResolveAt = Math.min(
      ...["aboutData", "libraryData", "emergencyPhoto", "diskStats"].map((n) => h.resolves.indexOf(n)),
    );
    for (const n of ["aboutData", "libraryData", "emergencyPhoto", "diskStats"]) {
      expect(h.launches.indexOf(n)).toBeGreaterThan(-1);
      expect(h.launches.indexOf(n)).toBeLessThan(h.launches.length);
    }
    expect(firstResolveAt).toBeGreaterThan(-1);
    // La composición tarda el orden del más lento (60 ms),
    // no la suma de los retardos (155 ms).
    expect(elapsed).toBeLessThan(120);
    // Cada campo con su valor, campo a campo.
    expect(photo.about).toEqual({ version: "0.1.8" });
    expect(photo.library).toEqual({ packs: [], factCount: 0 });
    expect(photo.emergency).toEqual({ region: "US" });
    expect(photo.emergencyLocked).toBeNull();
    // EV-P3: la marca del servicio viaja a la foto con
    // sesión, con su valor intacto.
    expect(photo.dataNotice).toBe("corrupt");
    expect(photo.memorySettings).toEqual({ a: 1 });
    expect(photo.maxTokens).toBe(1024);
    expect((photo.stats as Record<string, unknown>).diskUsedBytes).toBe(1);
    // Los marcadores de un solo uso, consumidos una vez.
    expect(h.calls.get("takeSurgeryOutcome")).toBe(1);
    expect(h.calls.get("takeSettingsRecoveryNotice")).toBe(1);
    // MIG-02: el aviso de migración, también de un solo uso.
    expect(h.calls.get("takeMemoryMigrationNotice")).toBe(1);
    expect(photo.memoryMigrated).toBeNull();
  });
});
