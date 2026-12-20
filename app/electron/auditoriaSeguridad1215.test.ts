/**
 * Auditoría 2026-12-15 · seguridad y privacidad de NIDO PC.
 *
 * Cada caso fija una de las curas de la tanda (PS1 a PS12 y PA14).
 * Las piezas que necesitan la carcasa entera se fijan por su texto,
 * como el resto de las baterías de cableado de esta carpeta.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { clearSavePaths, grantSavePath, takeSavePath } from "./savePathGrant.ts";
import { WIPE_CENSUS } from "../../src/security/vaultWipe.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..", "..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
const locale = (lang: string) => JSON.parse(read(`src/i18n/locales/${lang}.json`));

describe("PS1, PS2, PS4 · lo público cuenta la red tal como es", () => {
  it("PRIVACY (en y es) cuenta Mensajes NIDO en la red local, el anuncio mDNS y la descarga de voz", () => {
    for (const f of ["PRIVACY.md", "PRIVACY.es.md"]) {
      const t = read(f);
      expect(t).toContain("5353");
      expect(t).toContain("sherpa-onnx");
      expect(t).toMatch(/Bluetooth/);
      expect(t).not.toMatch(/opens no listening ports|no abre puertos a la escucha/);
    }
    expect(read("PRIVACY.md")).toContain("## Reporting answers");
    expect(read("PRIVACY.es.md")).toContain("## Reportar respuestas");
  });

  it("README, SECURITY y ARCHITECTURE ya no dicen que no haya puertos a la escucha", () => {
    for (const f of ["README.md", "README.es.md", "SECURITY.md", "SECURITY.es.md", "docs/ARCHITECTURE.md", "docs/es/ARCHITECTURE.md"]) {
      const t = read(f);
      expect(t, f).not.toMatch(/opens no listening ports|no abre puertos a la escucha|no listening\s+ports \(measured|sin puertos a la escucha/);
      expect(t, f).toMatch(/NIDO messages|Mensajes NIDO/);
    }
  });
});

describe("PA14 · los textos del PC no hablan de un Bluetooth que el PC no usa", () => {
  for (const lang of ["es", "en", "pt"]) {
    it(`${lang}: sin Bluetooth en los errores de enlace ni en el registro de red`, () => {
      const loc = locale(lang);
      expect(loc.nido.errors.noAddress).not.toMatch(/Bluetooth/);
      expect(loc.nido.errors.bluetoothOff).not.toMatch(/Bluetooth/);
      expect(loc.networkLog.body).not.toMatch(/Bluetooth/);
      expect(loc.nido.errors.noAddress).toContain("{{alias}}");
    });
  }
});

describe("PS3 · solo se escribe donde la persona eligió en el diálogo", () => {
  it("una ruta concedida vale una vez y el bloqueo olvida las demás", () => {
    clearSavePaths();
    expect(takeSavePath("/tmp/x.md")).toBe(false);
    grantSavePath("/tmp/x.md");
    expect(takeSavePath("/tmp/./x.md")).toBe(true);
    expect(takeSavePath("/tmp/x.md")).toBe(false);
    grantSavePath("/tmp/y.md");
    clearSavePaths();
    expect(takeSavePath("/tmp/y.md")).toBe(false);
    expect(takeSavePath(42)).toBe(false);
  });

  it("los tres canales que escriben fuera la consumen, y el diálogo la concede", () => {
    const exp = read("app/electron/ipcExport.ts");
    expect(exp).toContain("if (chosen) grantSavePath(chosen);");
    expect(exp).toContain('if (!takeSavePath(args.path)) return { ok: false, reason: "no-path" };');
    const bak = read("app/electron/ipcBackup.ts");
    expect(bak.match(/takeSavePath\(args\.destPath\)/g)?.length).toBe(2);
    expect(read("app/electron/services.ts")).toContain("clearSavePaths();");
  });
});

describe("PS5 · el instalador no trae fuente de actualización", () => {
  it("electron-builder declara publish: null", () => {
    expect(read("app/electron-builder.ts")).toMatch(/\n\s+publish: null,/);
  });
});

describe("PS6 · exportar pide otra vez la contraseña de la bóveda, como el móvil", () => {
  it("los canales comprueban la contraseña y la tarjeta la pide", () => {
    const bak = read("app/electron/ipcBackup.ts");
    expect(bak.match(/vaultPasswordMatches\(args\?\.vaultPassword\)/g)?.length).toBe(2);
    const cards = read("app/src/App/SettingsCards.tsx");
    expect(cards).toContain("vaultPassword: memoryVaultPassword");
    expect(cards).toContain("vaultPassword: backupVaultPassword");
    for (const lang of ["es", "en", "pt"]) expect(locale(lang).pcSurface.vaultExportReauthFailed).toBeTruthy();
  });
});

describe("PS7, PS11 · topes", () => {
  it("los intentos IPC rechazados se guardan con tope", () => {
    expect(read("app/electron/services.ts")).toContain("pushCapped(ipcRejectedAttempts,");
  });

  it("el audio del dictado tiene tope por trozo y por dictado", async () => {
    const voice = read("app/electron/ipcVoice.ts");
    expect(voice).toContain("chunk.byteLength <= MAX_DICTATION_CHUNK_BYTES");
    expect(voice).toContain("dictationBytes + chunk.byteLength <= MAX_DICTATION_SESSION_BYTES");
    expect(voice).toContain("dictationBytes = 0;");
  });

  it("el desbloqueo es de vuelo único y la puerta no lo toma por contraseña mala", () => {
    const vault = read("app/electron/ipcVault.ts");
    expect(vault).toContain('if (unlockInFlight) return { ok: false, reason: "busy" };');
    expect(vault).toContain("unlockInFlight = false;");
    expect(read("app/src/App/VaultGate.tsx")).toContain('else if (r.reason === "busy") return;');
  });
});

describe("PS9 · el micrófono solo para la página de la casa", () => {
  it("los dos manejadores miran el origen", () => {
    const shell = read("app/electron/shell.ts");
    expect(shell).toContain('isAppUrl(details?.requestingUrl || webContents?.getURL() || "")');
    expect(shell).toContain("webContents !== null && isAppUrl(webContents.getURL())");
  });
});

describe("PS10 · borrar todo borra también la agenda de avisos y el registro M-02", () => {
  it("el censo los nombra", () => {
    expect(WIPE_CENSUS).toContain("notice-agenda.bin");
    expect(WIPE_CENSUS).toContain("m02-registro.jsonl");
  });
});

describe("PS12 · los temporales solo para esta cuenta", () => {
  it("mkdir 0700 y ficheros 0600", () => {
    for (const f of ["app/electron/ipcExport.ts", "app/electron/turnMaterial.ts", "app/electron/services.ts"]) {
      const t = read(f);
      expect(t, f).toContain("mode: 0o700");
      expect(t, f).toContain("mode: 0o600");
    }
  });
});

describe("Reportar como el móvil · la marca solo si el correo se abrió", () => {
  it("abre el borrador antes de guardar la marca, y sin correo no marca", () => {
    const conv = read("app/electron/ipcConversations.ts");
    const block = conv.slice(conv.indexOf('handle("nido:conversation-report-answer"'));
    const open = block.indexOf("await shell.openExternal(mailto)");
    // ESC-P1: el guardado de la marca es el dirigido, con
    // la conversación del reporte; el orden que este
    // contrato guarda no cambia (guardar tras abrir).
    const save = block.indexOf("await saveConversations(conv.id)");
    expect(open).toBeGreaterThan(0);
    expect(save).toBeGreaterThan(open);
    expect(block).toContain('return { ok: false, reason: "no-mail", reported: false };');
  });
});
