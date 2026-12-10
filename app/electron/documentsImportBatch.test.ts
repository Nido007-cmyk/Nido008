/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Batería de F-14 (auditoría final de PC): la tanda de
 * documentos nombraba mal. Importar dos ficheros sin
 * nombre explícito creaba una sola colección llamada
 * como el primer fichero, con el segundo dentro y sin
 * nombre propio (en superficie: dos colecciones «receta-
 * prueba» y el segundo fichero «ya está en tu
 * biblioteca» al ofrecerlo solo). La cura del manejador:
 * sin nombre explícito y con varios ficheros, cada
 * fichero es su propia colección con su nombre; con
 * nombre explícito manda la forma de siempre. Nace en
 * rojo contra la punta 7742b6f.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const harness = vi.hoisted(() => ({
  userData: "",
  handlers: new Map<string, (event: unknown, args: unknown) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, args: unknown) => void>(),
}));

vi.mock("electron", () => ({
  app: {
    getPath: (_name: string) => harness.userData,
    getAppPath: () => harness.userData,
    getVersion: () => "0.1.0",
    getLocale: () => "es",
    on: () => undefined,
  },
  BrowserWindow: {
    fromWebContents: () => ({
      isDestroyed: () => false,
      webContents: { send: () => undefined },
    }),
    getAllWindows: () => [],
  },
  ipcMain: {
    handle: (channel: string, fn: unknown) => {
      harness.handlers.set(channel, fn as never);
    },
    on: (channel: string, fn: unknown) => {
      harness.listeners.set(channel, fn as never);
    },
  },
  clipboard: { writeText: () => undefined },
  shell: { openExternal: async () => undefined },
}));

vi.mock("./shell.ts", async () => {
  const real = await import("./appUrl.ts");
  return { isAppUrl: real.isAppUrl };
});

import { installServices } from "./services.ts";

const PASSWORD = "sonda-f14-tanda";
const event = {
  sender: { send: () => undefined },
  senderFrame: { url: "nido://app/index.html" },
};

function call(channel: string, args?: unknown): Promise<any> {
  const fn = harness.handlers.get(channel);
  if (!fn) throw new Error(`sin manejador registrado: ${channel}`);
  return fn(event, args) as Promise<any>;
}

let dir = "";
let fileA = "";
let fileB = "";

beforeAll(async () => {
  const fixtureBase = path.join(process.cwd(), "..", "nido-fixture-tmp");
  mkdirSync(fixtureBase, { recursive: true });
  harness.userData = mkdtempSync(path.join(fixtureBase, "nido-f14-"));
  dir = mkdtempSync(path.join(fixtureBase, "nido-f14-docs-"));
  fileA = path.join(dir, "primero-prueba.txt");
  fileB = path.join(dir, "segundo-prueba.txt");
  writeFileSync(fileA, "La sopa de la casa lleva tres litros de agua. ".repeat(6));
  writeFileSync(fileB, "El horario del taller es de nueve a seis. ".repeat(6));
  await installServices();
  const created = await call("nido:vault-create", { password: PASSWORD });
  expect(created.ok).toBe(true);
}, 120_000);

afterAll(() => {
  rmSync(harness.userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

describe("auditoría final · F-14: la tanda sin nombre crea una colección por fichero", () => {
  it("dos ficheros sin nombre explícito → dos colecciones, cada una con su nombre", async () => {
    const r = await call("nido:documents-import", { paths: [fileA, fileB] });
    expect(r.ok).toBe(true);
    const list = await call("nido:documents-list");
    expect(list.ok).toBe(true);
    const names = (list.rows ?? []).map((c: any) => c.name).sort();
    expect(names).toEqual(["primero-prueba", "segundo-prueba"]);
  }, 120_000);

  it("con nombre explícito manda la forma de siempre: una colección con ese nombre", async () => {
    // Ficheros frescos: los de la primera prueba ya están en
    // la biblioteca y la deduplicación devolvería su
    // colección en vez de crear la nombrada.
    const fileC = path.join(dir, "tercero-prueba.txt");
    const fileD = path.join(dir, "cuarto-prueba.txt");
    writeFileSync(fileC, "La receta del pan lleva harina, agua y sal. ".repeat(6));
    writeFileSync(fileD, "El tren sale a las siete de la mañana. ".repeat(6));
    const r = await call("nido:documents-import", { paths: [fileC, fileD], name: "Tanda Nombrada" });
    expect(r.ok).toBe(true);
    expect(r.name).toBe("Tanda Nombrada");
    const list = await call("nido:documents-list");
    const named = (list.rows ?? []).filter((c: any) => c.name === "Tanda Nombrada");
    expect(named).toHaveLength(1);
    expect(named[0].docCount).toBe(2);
  }, 120_000);
});

describe("auditoría final · F-21: la tanda con un fichero malo no miente «no entró ningún documento»", () => {
  // Un .docx solo es «no soportado» si empieza con la magia ZIP; sin ella un
  // contenido de texto clasificaría como texto (attachmentPolicy).
  const zipBytes = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(64, 7)]);
  function writeText(name: string, text: string): string {
    const p = path.join(dir, name);
    writeFileSync(p, text.repeat(6));
    return p;
  }
  function writeBytes(name: string, bytes: Buffer): string {
    const p = path.join(dir, name);
    writeFileSync(p, bytes);
    return p;
  }
  async function collectionNames(): Promise<string[]> {
    const list = await call("nido:documents-list");
    return (list.rows ?? []).map((c: any) => c.name).sort();
  }

  it("caso 1 · [sano, no soportado, sano]: entran los dos sanos y el malo va nombrado en los avisos", async () => {
    const uno = writeText("f21-bueno-uno.txt", "El faro de la bahía se enciende al anochecer. ");
    const malo = writeBytes("f21-malo.docx", zipBytes);
    const dos = writeText("f21-bueno-dos.txt", "La cosecha de aceitunas empieza en octubre. ");
    const r = await call("nido:documents-import", { paths: [uno, malo, dos] });
    expect(r.ok).toBe(true);
    const warn = (r.warnings ?? []).find((w: any) => w.name === "f21-malo.docx");
    expect(warn?.reason).toBe("unsupported");
    const ns = await collectionNames();
    expect(ns).toContain("f21-bueno-uno");
    expect(ns).toContain("f21-bueno-dos");
  }, 120_000);

  it("caso 2 · [no soportado, sano]: el sano tras el malo entra y el malo va nombrado", async () => {
    const malo = writeBytes("f21-malo-dos.docx", zipBytes);
    const sano = writeText("f21-bueno-tres.txt", "El mercado del puerto abre los domingos por la mañana. ");
    const r = await call("nido:documents-import", { paths: [malo, sano] });
    expect(r.ok).toBe(true);
    const warn = (r.warnings ?? []).find((w: any) => w.name === "f21-malo-dos.docx");
    expect(warn?.reason).toBe("unsupported");
    expect(await collectionNames()).toContain("f21-bueno-tres");
  }, 120_000);

  it("caso 3 · [sano, imagen de más de 25 MB]: el sano entra y el grande va nombrado con la razón nueva", async () => {
    const sano = writeText("f21-bueno-cuatro.txt", "La biblioteca del barrio presta libros los viernes. ");
    const grande = path.join(dir, "f21-grande.png");
    const buf = Buffer.alloc(26 * 1024 * 1024, 0);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
    writeFileSync(grande, buf);
    const r = await call("nido:documents-import", { paths: [sano, grande] });
    expect(r.ok).toBe(true);
    const warn = (r.warnings ?? []).find((w: any) => w.name === "f21-grande.png");
    expect(warn?.reason).toBe("tooLarge");
    expect(await collectionNames()).toContain("f21-bueno-cuatro");
  }, 120_000);

  it("caso 4 · [no soportado, PDF con contraseña]: nada entró y el fracaso lleva el código de la escalera", async () => {
    const antes = await collectionNames();
    const malo = writeBytes("f21-malo-tres.docx", zipBytes);
    const secreto = fileURLToPath(new URL("../../src/services/__fixtures__/pdf-cifrado.pdf", import.meta.url));
    const r = await call("nido:documents-import", { paths: [malo, secreto] });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("unsupported");
    expect(await collectionNames()).toEqual(antes);
  }, 120_000);
});


describe("cobertura AC · F-21: los caminos de la tanda sin caso", () => {
  const zipBytes = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(64, 7)]);
  function writeText(name: string, text: string): string {
    const p = path.join(dir, name);
    writeFileSync(p, text.repeat(6));
    return p;
  }
  function writeBytes(name: string, bytes: Buffer): string {
    const p = path.join(dir, name);
    writeFileSync(p, bytes);
    return p;
  }
  async function collectionNames(): Promise<string[]> {
    const list = await call("nido:documents-list");
    return (list.rows ?? []).map((c: any) => c.name).sort();
  }

  it("caso 4 invertido · [PDF con contraseña, no soportado]: el fracaso lleva la causa del primero, pdfPassword", async () => {
    const antes = await collectionNames();
    const secreto = fileURLToPath(new URL("../../src/services/__fixtures__/pdf-cifrado.pdf", import.meta.url));
    const malo = writeBytes("f21-inv-malo.docx", zipBytes);
    const r = await call("nido:documents-import", { paths: [secreto, malo] });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("pdfPassword");
    expect(await collectionNames()).toEqual(antes);
  }, 120_000);

  it("la respuesta de un fichero sano trae su nombre, sus trozos, la búsqueda pendiente y ningún desalojado", async () => {
    const uno = writeText("f21-forma-uno.txt", "Las redes del puerto se remiendan al amanecer. ");
    const r = await call("nido:documents-import", { paths: [uno] });
    expect(r.ok).toBe(true);
    expect(r.name).toBe("f21-forma-uno");
    expect(r.chunkCount).toBe(1);
    expect(r.searchPending).toBe(true);
    expect(r.evictedNames).toEqual([]);
    expect(r.warnings).toEqual([]);
  }, 120_000);

  it("el duplicado en tanda entra como aviso y no tapa al malo: [ya importado, no soportado] da ok con los dos avisos", async () => {
    const uno = writeText("f21-dup-uno.txt", "La pescadería de la esquina abre los sábados temprano. ");
    const primero = await call("nido:documents-import", { paths: [uno] });
    expect(primero.ok).toBe(true);
    const malo = writeBytes("f21-dup-malo.docx", zipBytes);
    const r = await call("nido:documents-import", { paths: [uno, malo] });
    expect(r.ok).toBe(true);
    const razones = (r.warnings ?? []).map((w: any) => `${w.name}:${w.reason}`);
    expect(razones).toContain("f21-dup-uno.txt:alreadyImported");
    expect(razones).toContain("f21-dup-malo.docx:unsupported");
  }, 120_000);

  it("la mentira por diseño, fixturada: un error sin código a mitad de tanda responde fracaso total aunque el anterior entró", async () => {
    // Conducta querida y nombrada (censo AC, F-21 fila 7): si
    // un fichero de la tanda revienta con un error que no es
    // del importador (aquí, una carpeta donde se espera un
    // fichero), la respuesta del canal es el fracaso de la
    // tanda entera, sin avisos por fichero, aunque el fichero
    // anterior ya entró y su colección queda en la biblioteca.
    // La respuesta miente sobre ese anterior; se afirma como
    // diseño conocido, no como virtud.
    const bueno = writeText("f21-mentira-bueno.txt", "El tren de la sierra sale los jueves al mediodía. ");
    const carpeta = path.join(dir, "f21-carpeta");
    mkdirSync(carpeta, { recursive: true });
    const despues = writeText("f21-mentira-despues.txt", "Las abejas de la colina producen miel en primavera. ");
    const r = await call("nido:documents-import", { paths: [bueno, carpeta, despues] });
    expect(r.ok).toBe(false);
    const ns = await collectionNames();
    expect(ns).toContain("f21-mentira-bueno");
    expect(ns).not.toContain("f21-mentira-despues");
  }, 120_000);

  it("el texto que pasa de los 4.000 trozos va nombrado tooManyChunks y el sano entra", async () => {
    const sano = writeText("f21-tmc-sano.txt", "El carpintero del barrio afila sus sierras los lunes. ");
    const grande = path.join(dir, "f21-tmc-grande.txt");
    writeFileSync(grande, "palabra ".repeat(1_100_000));
    const r = await call("nido:documents-import", { paths: [sano, grande] });
    expect(r.ok).toBe(true);
    const warn = (r.warnings ?? []).find((w: any) => w.name === "f21-tmc-grande.txt");
    expect(warn?.reason).toBe("tooManyChunks");
    expect(await collectionNames()).toContain("f21-tmc-sano");
  }, 300_000);

  it("el PDF escaneado entra por OCR en este entorno; su aviso scannedNoOcr vive donde el motor falta", async () => {
    // Medido en esta batería: el entorno de servicios trae
    // motor OCR vivo y el escaneado ENTRA (1 trozo, sin
    // avisos). El aviso scannedNoOcr solo nace con el motor
    // ausente, y esa ausencia no se puede forzar desde el
    // canal; su sede de cobro es la unidad del importador
    // con el motor apagado (documentImporter.ocr.test.ts y
    // documentImporter.limits.test.ts). Aquí se afirma el
    // camino de la tanda que sí existe en este entorno.
    const { makeScannedPdf } = await import("../../src/services/pdfTestFixtures.js");
    const sano = writeText("f21-ocr-sano.txt", "El farero anota la marea en su cuaderno cada noche. ");
    const escaneado = writeBytes("f21-escaneado.pdf", makeScannedPdf(["El jarabe se toma dos veces al dia"]));
    const r = await call("nido:documents-import", { paths: [sano, escaneado] });
    expect(r.ok).toBe(true);
    expect((r.warnings ?? []).find((w: any) => w.name === "f21-escaneado.pdf")).toBeUndefined();
    expect(await collectionNames()).toContain("f21-escaneado");
    expect(await collectionNames()).toContain("f21-ocr-sano");
  }, 300_000);
});
