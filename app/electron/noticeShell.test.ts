/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * E8 (paso 6): la batería de la carcasa de avisos, con dobles
 * de Electron (la pierna de entorno real — Xvfb, bus propio y
 * dunst — es la prueba de humo del paso, registrada aparte):
 *
 * 1. El estado del menú de la bandeja se compone solo con
 *    horas y números (decisión 1): próximo aviso, fin del
 *    temporizador, contador de sin atender, y su línea de
 *    vacío.
 * 2. El menú lleva el orden firmado: estado no accionable,
 *    las tres acciones, Salir al final separado.
 * 3. La bandeja existe solo con el residente encendido, y la
 *    caché que la carcasa consulta lo refleja.
 * 4. El sumidero del SO enseña la notificación y su clic
 *    emite nido:notices-show hacia la vista de Avisos.
 * 5. T-18 (pierna Linux): el arranque con el sistema escribe
 *    su fichero de autostart y el estado enseñado se lee del
 *    fichero, no del interruptor.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const harness = vi.hoisted(() => ({
  userData: "",
  trays: [] as Array<{
    menu: Array<{ label?: string; enabled?: boolean; type?: string }> | null;
    tooltip: string;
    destroyed: boolean;
    clickHandlers: Array<() => void>;
  }>,
  notifications: [] as Array<{
    title: string;
    body: string;
    actions: Array<{ type: string; text: string }>;
    shown: boolean;
    handlers: Map<string, (...args: never[]) => void>;
  }>,
  sent: [] as Array<{ channel: string; payload: unknown }>,
  quitCalls: 0,
}));

vi.mock("electron", () => ({
  app: {
    isPackaged: false,
    getAppPath: () => "/nido/app",
    getPath: () => harness.userData,
    getLocale: () => "es",
    getLoginItemSettings: () => ({ openAtLogin: false }),
    setLoginItemSettings: () => undefined,
    quit: () => {
      harness.quitCalls++;
    },
  },
  Menu: { buildFromTemplate: (items: unknown) => items },
  Tray: class {
    menu: Array<{ label?: string; enabled?: boolean; type?: string }> | null = null;
    tooltip = "";
    destroyed = false;
    clickHandlers: Array<() => void> = [];
    constructor() {
      harness.trays.push(this as never);
    }
    setContextMenu(menu: never) {
      this.menu = menu as never;
    }
    setToolTip(t: string) {
      this.tooltip = t;
    }
    on(_e: string, cb: () => void) {
      this.clickHandlers.push(cb);
    }
    destroy() {
      this.destroyed = true;
    }
  },
  Notification: class {
    static isSupported = () => true;
    title: string;
    body: string;
    actions: Array<{ type: string; text: string }>;
    shown = false;
    handlers = new Map<string, (...args: never[]) => void>();
    constructor(opts: { title: string; body: string; actions?: Array<{ type: string; text: string }> }) {
      this.title = opts.title;
      this.body = opts.body;
      this.actions = opts.actions ?? [];
      harness.notifications.push(this as never);
    }
    on(e: string, cb: (...args: never[]) => void) {
      this.handlers.set(e, cb);
    }
    show() {
      this.shown = true;
    }
  },
  nativeImage: {
    createFromPath: () => ({ isEmpty: () => false }),
    createEmpty: () => ({ isEmpty: () => true }),
  },
  powerMonitor: { on: () => undefined },
  safeStorage: {
    isEncryptionAvailable: () => false,
    getSelectedStorageBackend: () => "basic_text",
    encryptString: () => {
      throw new Error("basic");
    },
    decryptString: () => {
      throw new Error("basic");
    },
  },
}));

const fakeWin = {
  webContents: {
    send: (channel: string, payload: unknown) => harness.sent.push({ channel, payload }),
  },
  isMinimized: () => false,
  restore: () => undefined,
  show: () => undefined,
  focus: () => undefined,
};
vi.mock("./shell.ts", () => ({
  getMainWindow: () => fakeWin,
  showMainWindow: () => undefined,
}));

import {
  applyAutostart,
  applyResidentSetting,
  autostartEnabledNow,
  autostartFilePath,
  composeTrayStatus,
  desktopEntryContents,
  installNoticeShell,
  residentEnabledSync,
  trayTextsFromStrings,
  type TrayTexts,
} from "./noticeShell.js";
import { notifyNow } from "../../src/notify/notifications.js";

const TEXTS: TrayTexts = trayTextsFromStrings({
  noticesTray: {
    statusNext: "Próximo aviso: {when}",
    statusTimer: "Un temporizador termina a las {time}",
    statusUnattended: "{count} avisos sin atender",
    statusNone: "Sin avisos próximos",
    whenToday: "hoy a las {time}",
    whenTomorrow: "mañana a las {time}",
    whenDate: "el {date} a las {time}",
    newChat: "Chat nuevo",
    emergency: "Emergencia",
    open: "Abrir NIDO",
    quit: "Salir",
  },
  noticesView: { done: "Hecho", snooze: "Posponer", discard: "Descartar", pause: "Pausar", resume: "Reanudar" },
});

const NOW = new Date(2026, 2, 2, 10, 0, 0).getTime();
const deps = {
  texts: () => TEXTS,
  status: async () => ({
    nextFireAt: new Date(2026, 2, 2, 18, 30, 0).getTime(),
    nearestTimerEnd: new Date(2026, 2, 2, 10, 15, 0).getTime(),
    unattended: 2,
    now: NOW,
  }),
  onNotificationAction: async () => undefined,
};

beforeEach(() => {
  harness.trays.length = 0;
  harness.notifications.length = 0;
  harness.sent.length = 0;
  harness.quitCalls = 0;
});

describe("E8 paso 6: la carcasa de avisos", () => {
  it("el estado del menú solo lleva horas y números, en su orden", () => {
    const lines = composeTrayStatus(
      {
        nextFireAt: new Date(2026, 2, 3, 9, 0, 0).getTime(),
        nearestTimerEnd: new Date(2026, 2, 2, 10, 15, 0).getTime(),
        unattended: 2,
        now: NOW,
      },
      TEXTS,
    );
    expect(lines).toEqual([
      "Próximo aviso: mañana a las 09:00",
      "Un temporizador termina a las 10:15",
      "2 avisos sin atender",
    ]);
    expect(composeTrayStatus({ nextFireAt: null, nearestTimerEnd: null, unattended: 0, now: NOW }, TEXTS)).toEqual([
      "Sin avisos próximos",
    ]);
  });

  it("la bandeja existe solo con el residente, con su menú firmado, y la caché lo refleja", async () => {
    installNoticeShell(deps, false);
    expect(residentEnabledSync()).toBe(false);
    expect(harness.trays).toHaveLength(0);
    applyResidentSetting(true);
    expect(residentEnabledSync()).toBe(true);
    expect(harness.trays).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 10));
    const menu = harness.trays[0].menu ?? [];
    const labels = menu.map((i) => i.label ?? i.type ?? "");
    expect(labels[0]).toBe("Próximo aviso: hoy a las 18:30");
    expect(menu[0].enabled).toBe(false);
    expect(labels).toContain("Chat nuevo");
    expect(labels).toContain("Emergencia");
    expect(labels).toContain("Abrir NIDO");
    expect(labels[labels.length - 1]).toBe("Salir");
    applyResidentSetting(false);
    expect(residentEnabledSync()).toBe(false);
    expect(harness.trays[0].destroyed).toBe(true);
  });

  it("el sumidero del SO enseña la notificación y su clic lleva a la vista de Avisos", async () => {
    installNoticeShell(deps, false);
    await notifyNow({ title: "Recordatorio", body: "Regar las plantas", noticeId: "n1", kind: "reminder", actions: ["done", "snooze", "view"] });
    expect(harness.notifications).toHaveLength(1);
    const n = harness.notifications[0];
    expect(n.shown).toBe(true);
    expect(n.title).toBe("Recordatorio");
    // El botón «Ver» no va como botón: es el propio clic.
    expect(n.actions.map((a) => a.text)).toEqual(["Hecho", "Posponer"]);
    n.handlers.get("click")?.();
    expect(harness.sent).toEqual([{ channel: "nido:notices-show", payload: { target: "notices" } }]);
  });

  it("T-18 (Linux): el arranque escribe su fichero y el estado se lee del fichero", () => {
    if (process.platform !== "linux") return;
    const home = mkdtempSync(join(tmpdir(), "nido-e8autostart-"));
    const prev = process.env.HOME;
    process.env.HOME = home;
    try {
      expect(autostartEnabledNow()).toBe(false);
      applyAutostart(true);
      expect(autostartEnabledNow()).toBe(true);
      const content = readFileSync(autostartFilePath(home), "utf8");
      expect(content).toBe(desktopEntryContents(content.match(/^Exec=(.*)$/m)?.[1] ?? ""));
      expect(content).toContain("Name=NIDO PC");
      applyAutostart(false);
      expect(autostartEnabledNow()).toBe(false);
      expect(existsSync(autostartFilePath(home))).toBe(false);
    } finally {
      process.env.HOME = prev;
      rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });
});

afterEach(() => {
  applyResidentSetting(false);
});

describe("Cura 16 de la ronda 2 · las acciones de la notificación (H-18)", () => {
  it("la acción cuyo camino de vuelta falla no escapa como rechazo sin dueño", async () => {
    const rejections: unknown[] = [];
    const collect = (reason: unknown) => {
      rejections.push(reason);
    };
    process.on("unhandledRejection", collect);
    try {
      const attempted: Array<[string, string]> = [];
      installNoticeShell(
        {
          ...deps,
          onNotificationAction: async (noticeId: string, action: string) => {
            attempted.push([noticeId, action]);
            // El camino de vuelta con la bóveda bloqueada:
            // el almacén cerrado lanza, como hoy le pasa a
            // la acción que nadie recoge.
            throw new Error("la bóveda está bloqueada");
          },
        },
        false,
      );
      await notifyNow({ title: "Recordatorio", body: "Regar las plantas", noticeId: "n1", kind: "reminder", actions: ["done", "snooze", "view"] });
      const n = harness.notifications[0];
      n.handlers.get("action")?.({} as never, 1 as never);
      await new Promise((r) => setTimeout(r, 50));
      expect(attempted).toEqual([["n1", "snooze"]]);
      expect(rejections).toEqual([]);
    } finally {
      process.off("unhandledRejection", collect);
    }
  });

  it("guarda · la acción con el camino sano llega a su destino, como hoy", async () => {
    const received: Array<[string, string]> = [];
    installNoticeShell(
      {
        ...deps,
        onNotificationAction: async (noticeId: string, action: string) => {
          received.push([noticeId, action]);
        },
      },
      false,
    );
    await notifyNow({ title: "Recordatorio", body: "Regar las plantas", noticeId: "n1", kind: "reminder", actions: ["done", "snooze", "view"] });
    const n = harness.notifications[0];
    n.handlers.get("action")?.({} as never, 1 as never);
    await new Promise((r) => setTimeout(r, 10));
    expect(received).toEqual([["n1", "snooze"]]);
  });
});

describe("Cura 17 de la ronda 2 · el refuerzo del temporizador reevalúa la bóveda (H-19)", () => {
  const payloads: import("../../src/notify/notifications.js").OsNotificationPayload[] = [];
  let vaultFlag = true;
  const T0 = Date.parse("2026-03-02T10:00:00.000Z");

  beforeAll(async () => {
    const { mkdtempSync: mk } = await import("node:fs");
    const { tmpdir: td } = await import("node:os");
    const { join: jn } = await import("node:path");
    const { randomBytes } = await import("node:crypto");
    harness.userData = mk(jn(td(), "nido-r2-refuerzo-"));
    const { setAppStoreDir, setAppStoreDekProvider } = await import("../../src/security/appStore.js");
    setAppStoreDir(harness.userData);
    setAppStoreDekProvider(() => Buffer.from(randomBytes(32)));
    const { setOsNotificationSink } = await import("../../src/notify/notifications.js");
    setOsNotificationSink(async (p) => {
      payloads.push(p);
    });
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    const { startNoticeRuntime, dispatchTextsFromStrings } = await import("./noticeRuntime.js");
    startNoticeRuntime({
      isVaultOpen: () => vaultFlag,
      texts: () =>
        dispatchTextsFromStrings({
          noticesDispatch: {
            timerTitle: "Temporizador",
            genericTimer: "GENÉRICO",
            summaryTitle: "Avisos",
            summaryBody: "{count} avisos",
          },
        }),
      showText: async () => true,
    });
    // El retorno a la vida del arranque, ya asentado.
    await vi.advanceTimersByTimeAsync(0);
  });

  afterAll(async () => {
    vi.useRealTimers();
    const { closeDatabase } = await import("../../src/security/databaseManager.js");
    await closeDatabase();
    const { setAppStoreDekProvider, setAppStoreDir } = await import("../../src/security/appStore.js");
    setAppStoreDekProvider(null);
    setAppStoreDir(null);
    rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  async function fireAndReinforce(id: string, text: string, closeVaultBeforeReinforce: boolean): Promise<string[]> {
    const { scheduleTimerNotification } = await import("../../src/notify/notifications.js");
    const { noticeVaultUnlocked } = await import("./noticeRuntime.js");
    const before = payloads.length;
    await scheduleTimerNotification(id, text, new Date(Date.now() + 60_000));
    vi.setSystemTime(Date.now() + 61_000);
    await noticeVaultUnlocked();
    if (closeVaultBeforeReinforce) vaultFlag = false;
    await vi.advanceTimersByTimeAsync(121_000);
    vaultFlag = true;
    return payloads.slice(before).filter((p) => p.kind === "timer").map((p) => p.body);
  }

  it("la bóveda se bloquea antes del refuerzo: el reenvío sale con la carga genérica, sin el texto", async () => {
    const bodies = await fireAndReinforce("timer-refuerzo-1", "Temporizador: pasta secreta", true);
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toContain("pasta secreta");
    expect(bodies[1]).toBe("GENÉRICO");
  });

  it("guarda · la bóveda sigue abierta: el refuerzo repite con su texto, como hoy", async () => {
    const bodies = await fireAndReinforce("timer-refuerzo-2", "Temporizador: horno secreto", false);
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toContain("horno secreto");
    expect(bodies[1]).toContain("horno secreto");
  });
});

// ---------------------------------------------------------------------
// Escalera A-4 · los repliegues de la bandeja caen a la reserva
// inglesa (H-Δ13, PREP-BATERIA-BANDEJA-PC). La función gana un
// segundo argumento con las cadenas de reserva (las de «en») y
// cada campo cae vigente → reserva inglesa → la propia clave, la
// escalera gobernada G-0b de src/i18n/index.ts. La siembra sigue
// la forma del fichero (objetos literales a mano): el vigente va
// en pt porque la locale pt comparte cadenas con la es y así la
// reserva inglesa se distingue del vigente en las 16 claves; la
// reserva trae la letra viva de la locale en. Nacimientos: los
// casos de reserva, de última caída y de conducta compuesta nacen
// en rojo sobre la función de hoy (ignora el segundo argumento y
// cae al literal español); la guarda final nace verde por diseño.
// ---------------------------------------------------------------------

type CadenasCrudas = {
  noticesTray: Record<string, string>;
  noticesView: Record<string, string>;
};

const VIGENTE_PT: CadenasCrudas = {
  noticesTray: {
    statusNext: "Próximo aviso: {when}",
    statusTimer: "Um temporizador termina às {time}",
    statusUnattended: "{count} avisos esperando você",
    statusNone: "Sem avisos próximos",
    whenToday: "hoje às {time}",
    whenTomorrow: "amanhã às {time}",
    whenDate: "em {date} às {time}",
    newChat: "Novo chat",
    emergency: "Emergência",
    open: "Abrir o NIDO",
    quit: "Sair",
  },
  noticesView: { done: "Feito", snooze: "Adiar", discard: "Descartar", pause: "Pausar", resume: "Retomar" },
};

const RESERVA_EN: CadenasCrudas = {
  noticesTray: {
    statusNext: "Next notice: {when}",
    statusTimer: "A timer ends at {time}",
    statusUnattended: "{count} notices waiting for you",
    statusNone: "No notices coming up",
    whenToday: "today at {time}",
    whenTomorrow: "tomorrow at {time}",
    whenDate: "on {date} at {time}",
    newChat: "New chat",
    emergency: "Emergency",
    open: "Open NIDO",
    quit: "Quit",
  },
  noticesView: { done: "Done", snooze: "Snooze", discard: "Dismiss", pause: "Pause", resume: "Resume" },
};

function sinClave(base: CadenasCrudas, seccion: "noticesTray" | "noticesView", clave: string): CadenasCrudas {
  const copia: CadenasCrudas = {
    noticesTray: { ...base.noticesTray },
    noticesView: { ...base.noticesView },
  };
  delete copia[seccion][clave];
  return copia;
}

describe("Escalera A-4 · los repliegues de la bandeja caen a la reserva inglesa", () => {
  it("statusNext ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesTray", "statusNext"), RESERVA_EN);
    expect(texts.statusNext).toBe("Next notice: {when}");
  });

  it("statusTimer ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesTray", "statusTimer"), RESERVA_EN);
    expect(texts.statusTimer).toBe("A timer ends at {time}");
  });

  it("statusUnattended ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesTray", "statusUnattended"), RESERVA_EN);
    expect(texts.statusUnattended).toBe("{count} notices waiting for you");
  });

  it("statusNone ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesTray", "statusNone"), RESERVA_EN);
    expect(texts.statusNone).toBe("No notices coming up");
  });

  it("whenToday ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesTray", "whenToday"), RESERVA_EN);
    expect(texts.whenToday).toBe("today at {time}");
  });

  it("whenTomorrow ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesTray", "whenTomorrow"), RESERVA_EN);
    expect(texts.whenTomorrow).toBe("tomorrow at {time}");
  });

  it("whenDate ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesTray", "whenDate"), RESERVA_EN);
    expect(texts.whenDate).toBe("on {date} at {time}");
  });

  it("newChat ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesTray", "newChat"), RESERVA_EN);
    expect(texts.newChat).toBe("New chat");
  });

  it("emergency ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesTray", "emergency"), RESERVA_EN);
    expect(texts.emergency).toBe("Emergency");
  });

  it("open ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesTray", "open"), RESERVA_EN);
    expect(texts.open).toBe("Open NIDO");
  });

  it("quit ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesTray", "quit"), RESERVA_EN);
    expect(texts.quit).toBe("Quit");
  });

  it("done ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesView", "done"), RESERVA_EN);
    expect(texts.actionLabels.done).toBe("Done");
  });

  it("snooze ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesView", "snooze"), RESERVA_EN);
    expect(texts.actionLabels.snooze).toBe("Snooze");
  });

  it("discard ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesView", "discard"), RESERVA_EN);
    expect(texts.actionLabels.discard).toBe("Dismiss");
  });

  it("pause ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesView", "pause"), RESERVA_EN);
    expect(texts.actionLabels.pause).toBe("Pause");
  });

  it("resume ausente en el vigente → la reserva inglesa", () => {
    const texts = trayTextsFromStrings(sinClave(VIGENTE_PT, "noticesView", "resume"), RESERVA_EN);
    expect(texts.actionLabels.resume).toBe("Resume");
  });

  it("última caída · statusNone ausente en el vigente y en la reserva → la propia clave", () => {
    const texts = trayTextsFromStrings(
      sinClave(VIGENTE_PT, "noticesTray", "statusNone"),
      sinClave(RESERVA_EN, "noticesTray", "statusNone"),
    );
    expect(texts.statusNone).toBe("statusNone");
  });

  it("última caída · done ausente en el vigente y en la reserva → la propia clave", () => {
    const texts = trayTextsFromStrings(
      sinClave(VIGENTE_PT, "noticesView", "done"),
      sinClave(RESERVA_EN, "noticesView", "done"),
    );
    expect(texts.actionLabels.done).toBe("done");
  });

  it("las secciones enteras ausentes en el vigente → los 16 campos salen de la reserva", () => {
    const texts = trayTextsFromStrings({}, RESERVA_EN);
    expect(texts.statusNext).toBe("Next notice: {when}");
    expect(texts.statusTimer).toBe("A timer ends at {time}");
    expect(texts.statusUnattended).toBe("{count} notices waiting for you");
    expect(texts.statusNone).toBe("No notices coming up");
    expect(texts.whenToday).toBe("today at {time}");
    expect(texts.whenTomorrow).toBe("tomorrow at {time}");
    expect(texts.whenDate).toBe("on {date} at {time}");
    expect(texts.newChat).toBe("New chat");
    expect(texts.emergency).toBe("Emergency");
    expect(texts.open).toBe("Open NIDO");
    expect(texts.quit).toBe("Quit");
    expect(texts.actionLabels.done).toBe("Done");
    expect(texts.actionLabels.snooze).toBe("Snooze");
    expect(texts.actionLabels.discard).toBe("Dismiss");
    expect(texts.actionLabels.pause).toBe("Pause");
    expect(texts.actionLabels.resume).toBe("Resume");
  });

  it("la reserva llega al menú compuesto: sin nada programado, la línea de estado es la reservada", () => {
    const texts = trayTextsFromStrings({}, RESERVA_EN);
    expect(composeTrayStatus({ nextFireAt: null, nearestTimerEnd: null, unattended: 0, now: NOW }, texts)).toEqual([
      "No notices coming up",
    ]);
  });

  it("guarda · la clave presente manda y la reserva no pisa nada", () => {
    const texts = trayTextsFromStrings(VIGENTE_PT, RESERVA_EN);
    expect(texts.statusNext).toBe("Próximo aviso: {when}");
    expect(texts.statusTimer).toBe("Um temporizador termina às {time}");
    expect(texts.statusUnattended).toBe("{count} avisos esperando você");
    expect(texts.statusNone).toBe("Sem avisos próximos");
    expect(texts.whenToday).toBe("hoje às {time}");
    expect(texts.whenTomorrow).toBe("amanhã às {time}");
    expect(texts.whenDate).toBe("em {date} às {time}");
    expect(texts.newChat).toBe("Novo chat");
    expect(texts.emergency).toBe("Emergência");
    expect(texts.open).toBe("Abrir o NIDO");
    expect(texts.quit).toBe("Sair");
    expect(texts.actionLabels.done).toBe("Feito");
    expect(texts.actionLabels.snooze).toBe("Adiar");
    expect(texts.actionLabels.discard).toBe("Descartar");
    expect(texts.actionLabels.pause).toBe("Pausar");
    expect(texts.actionLabels.resume).toBe("Retomar");
  });
});
