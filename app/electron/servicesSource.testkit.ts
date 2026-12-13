/**
 * La fuente de services.ts como era antes de partirlo, para las pruebas
 * que la leen como texto (B-3 de la auditoría). services.ts se partió
 * así, sin reescribir código:
 *
 * - Los canales de installServices() salieron a ipc*.ts, cada tramo
 *   dentro de una función register*() que installServices() llama en
 *   el mismo sitio. Aquí cada llamada se sustituye por el cuerpo de su
 *   función, así que el texto queda en su orden original.
 * - Cuatro tramos de funciones de nivel superior salieron a archivos
 *   propios. Aquí cada uno vuelve delante de la sentencia que lo seguía
 *   en el original (su ancla).
 *
 * Todo el texto sale de los archivos reales: una prueba que busca una
 * pieza, o que una pieza no aparezca, sigue cubriendo el mismo código.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Los archivos de canales y la función que los registra. */
export const SERVICES_IPC_PARTS = [
  ["ipcVault.ts", "registerVaultIpc"],
  ["ipcResearch.ts", "registerResearchIpc"],
  ["ipcBackup.ts", "registerBackupIpc"],
  ["ipcExport.ts", "registerExportIpc"],
  ["ipcConversations.ts", "registerConversationIpc"],
  ["ipcModels.ts", "registerModelIpc"],
  ["ipcLibrary.ts", "registerLibraryIpc"],
  ["ipcDocuments.ts", "registerDocumentIpc"],
  ["ipcMemory.ts", "registerMemoryIpc"],
  ["ipcAgenda.ts", "registerAgendaIpc"],
  ["ipcVoice.ts", "registerVoiceIpc"],
] as const;

/** Los tramos de nivel superior y el texto que los seguía en el original. */
export const SERVICES_MODULE_PARTS = [
  ["turnMaterial.ts", "async function askConfirm(\n"],
  ["modelListData.ts", "/**\n * El gestor de modelos de E4 (paso 6)"],
  ["surfaceData.ts", "/**\n * AJ-1: la foto de la sección Emergencia"],
  ["emergencyAgendaData.ts", "export async function installServices(): Promise<void> {"],
] as const;

const read = (file: string): string => readFileSync(join(HERE, file), "utf8");

/** El cuerpo de un archivo sin su cabecera ni sus importaciones. */
function bodyAfterImports(text: string): string {
  const lines = text.split("\n");
  let last = -1;
  let inImport = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith("import ")) inImport = !line.trimEnd().endsWith(";");
    else if (inImport) inImport = !line.trimEnd().endsWith(";");
    else continue;
    last = i;
  }
  return lines.slice(last + 1).join("\n").replace(/^\n+/, "");
}

/** Las rutas de todos los archivos que formaban services.ts. */
export function servicesSourcePaths(): string[] {
  return [
    "services.ts",
    ...SERVICES_IPC_PARTS.map(([file]) => file),
    ...SERVICES_MODULE_PARTS.map(([file]) => file),
  ].map((file) => join(HERE, file));
}

/** services.ts con sus piezas de vuelta en su sitio. */
export function readServicesSource(): string {
  // Las líneas que solo cablean las piezas (las importaciones de los
  // register*() y de los tramos, y sus reexportaciones) no existían
  // antes de partir el archivo: fuera, para que un recuento de un
  // nombre dé lo mismo que daba.
  const parts = [...SERVICES_IPC_PARTS, ...SERVICES_MODULE_PARTS].map(([file]) => file.replace(".ts", ""));
  const wiring = new RegExp(`^(import|export) (type )?\\{[^}]*\\} from "\\./(${parts.join("|")})\\.ts";\\n`, "gm");
  let src = read("services.ts").replace(wiring, "");
  for (const [file, fn] of SERVICES_IPC_PARTS) {
    const text = read(file);
    const head = `export function ${fn}(): void {\n`;
    const start = text.indexOf(head);
    const end = text.lastIndexOf("\n}\n");
    if (start === -1 || end < start) throw new Error(`servicesSource: no encuentro ${fn} en ${file}`);
    const call = `\n  ${fn}();`;
    if (src.split(call).length !== 2) throw new Error(`servicesSource: la llamada a ${fn} no es única`);
    src = src.replace(call, "\n" + text.slice(start + head.length, end));
  }
  for (const [file, anchor] of SERVICES_MODULE_PARTS) {
    const at = src.indexOf(anchor);
    if (at === -1 || src.indexOf(anchor, at + 1) !== -1) {
      throw new Error(`servicesSource: el ancla de ${file} no está o no es única`);
    }
    src = src.slice(0, at) + bodyAfterImports(read(file)) + "\n" + src.slice(at);
  }
  return src;
}
