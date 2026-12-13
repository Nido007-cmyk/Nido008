/**
 * La fuente de la superficie como un solo texto, para las pruebas que
 * leen App.tsx como texto. App.tsx se partió en archivos hermanos
 * (B-3 de la auditoría); este kit los une en el orden original, así
 * que una prueba que busca una pieza, o que una pieza no aparezca,
 * sigue cubriendo todo el código que antes vivía en App.tsx.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Los archivos que formaban App.tsx, en el orden del original. */
export const APP_SOURCE_PARTS = [
  "appTypes.ts",
  "appShared.tsx",
  "VaultGate.tsx",
  "App.tsx",
  "Shell.tsx",
  "EmergencyView.tsx",
  "ChatTurn.tsx",
  "ChatView.tsx",
  "ResearchPanels.tsx",
  "LibraryView.tsx",
  "AgendaView.tsx",
  "MemoryView.tsx",
  "SettingsCards.tsx",
  "SettingsView.tsx",
  "PacksTab.tsx",
  "ModelsView.tsx",
  "EvaluationView.tsx",
  "AboutTab.tsx",
  "Palette.tsx",
] as const;

/** Las rutas absolutas de esos archivos. */
export function appSourcePaths(): string[] {
  return APP_SOURCE_PARTS.map((part) => join(HERE, part));
}

/** La fuente unida de la superficie. */
export function readAppSource(): string {
  return appSourcePaths()
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
}

/**
 * Como `src.indexOf(marker, from)`, pero un marcador que empieza en
 * "\nfunction " también encuentra la misma función con `export`
 * delante: al partir App.tsx, las funciones que salieron a otro
 * archivo pasaron a exportarse, y una prueba que corta una pieza
 * hasta la siguiente función debe cortar en el mismo sitio que antes.
 */
export function indexOfTopLevel(src: string, marker: string, from = 0): number {
  const plain = src.indexOf(marker, from);
  if (!marker.startsWith("\nfunction ")) return plain;
  const exported = src.indexOf("\nexport " + marker.slice(1), from);
  if (plain === -1) return exported;
  if (exported === -1) return plain;
  return Math.min(plain, exported);
}
