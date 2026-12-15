/**
 * La paleta de órdenes. Salió de App.tsx sin cambios.
 */
import React, { useId, useState } from "react";
import { Icon } from "../icons.tsx";
import { Button } from "../kit/index.ts";
import { shortcutSheetRows } from "../../../src/desktop/atajos.js";
import { composePaletteItems, searchPaletteItems, type PaletteItem } from "../../../src/desktop/paleta.js";
import { PACK_CATALOG } from "../../../src/models/packCatalog.js";
import { type Boot } from "./appTypes.ts";
import { NAV, type Section, type Strings, lookup, useDialogFocus } from "./appShared.tsx";
import { type GuideTree } from "./LibraryView.tsx";
import { SETTINGS_TABS } from "./SettingsCards.tsx";

// ---------------------------------------------------------------------
// P-7 · La paleta
// ---------------------------------------------------------------------

export function Palette({
  boot,
  close,
  go,
  openSettings,
  runAction,
  openGuide,
  openPack,
}: {
  boot: Boot;
  close: () => void;
  go: (sec: Section, convId?: string) => void;
  openSettings: (tab: string) => void;
  runAction: (id: string) => void;
  openGuide: (lessonId: string) => void;
  openPack: () => void;
}) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // T-UI-B (UI-8): la hoja contiene y devuelve el
  // foco. Al montar se guarda quien lo tenía y al
  // desmontar (Esc, clic fuera o ejecución: todo
  // cierre desmonta la hoja) se le devuelve; mientras
  // vive, el tabulador circula dentro de ella.
  // Auditoría 2026-12-15 (PF8): el que tenía el foco se guarda antes
  // del autoFocus del campo (el efecto de antes lo leía tarde y
  // devolvía el foco al propio campo ya desmontado).
  const dialog = useDialogFocus<HTMLDivElement>();
  const listId = useId();
  // E11 (paleta M-2): el índice se compone en la pieza
  // (paleta.ts) desde las mismas fuentes de las demás
  // superficies: las acciones salen de la hoja de atajos
  // (con su pista en la posición vigente), las secciones
  // de la barra real, las pestañas sin gemela de sección
  // (con la de voz, que la semilla no listaba), las
  // lecciones del árbol de la guía y los paquetes de la
  // biblioteca. La búsqueda es la léxica de la pieza.
  const tabNames: Record<string, string> = {
    security: P("security"),
    tone: lookup(s, "personalitySettings", "title"),
    models: P("models"),
    knowledge: P("packsTab"),
    appearance: P("appearance"),
    language: P("language"),
    voice: lookup(s, "voiceSettings", "title"),
    memory: P("navMemory"),
    notices: lookup(s, "noticesSettings", "title"),
    about: P("about"),
  };
  const guideTree = (s as Record<string, unknown>).guide as GuideTree | undefined;
  const bootLibrary = (
    boot as Boot & {
      library?: { packs: { id: string; name: string; outdated: boolean }[]; factCount: number };
    }
  ).library;
  const composed = composePaletteItems({
    sections: NAV.map((n) => ({ id: n.id, label: P(n.key), icon: n.icon })),
    conversations: boot.conversations.map((c) => ({
      id: c.id,
      title: c.title || P("untitledChat"),
    })),
    settingsTabs: SETTINGS_TABS.map((t) => ({ id: t, label: tabNames[t] ?? t })),
    actions: shortcutSheetRows(boot.sendOnEnter ?? true)
      .filter((r) => r.inPalette)
      .map((r) => ({ id: r.id, label: P(r.labelKey), hint: r.keys })),
    lessons: (guideTree?.modules ?? []).flatMap((m) =>
      m.lessons.map((l) => ({ id: l.id, title: l.title })),
    ),
    packs: bootLibrary
      ? bootLibrary.packs.map((p) => ({ id: p.id, name: p.name }))
      : PACK_CATALOG.map((p) => ({ id: p.id, name: p.label })),
    vaultUnlocked: boot.vault.unlocked,
  });
  const found = searchPaletteItems(composed, query);
  const iconFor = (it: PaletteItem): string => {
    switch (it.cls) {
      case "section":
        return NAV.find((n) => n.id === it.target)?.icon ?? "menu";
      case "conversation":
        return "chat";
      case "settings":
        return "settings";
      case "guide":
        return "ideas";
      case "pack":
        return "knowledge";
      default:
        return "compass";
    }
  };
  const items = found.map((it) => ({
    key: it.key,
    label: it.label,
    hint: it.hint,
    icon: iconFor(it),
    run: () => {
      switch (it.cls) {
        case "action":
          runAction(it.target);
          close();
          break;
        case "section":
          go(it.target as Section);
          break;
        case "conversation":
          go("chat", it.target);
          break;
        case "settings":
          openSettings(it.target);
          close();
          break;
        case "guide":
          openGuide(it.target);
          break;
        case "pack":
          openPack();
          break;
      }
    },
  }));
  const idx = Math.min(active, Math.max(0, items.length - 1));
  return (
    <div className="palette-veil" onClick={close}>
      <div
        className="palette"
        ref={dialog.ref}
        role="dialog"
        aria-modal="true"
        aria-label={P("palettePlaceholder")}
        onKeyDown={dialog.onKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={items.length > 0 ? `${listId}-${idx}` : undefined}
          aria-label={P("palettePlaceholder")}
          placeholder={P("palettePlaceholder")}
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={(e) => {
            // PF3 (auditoría 2026-12-15): Esc cierra la paleta y nada
            // más; sin cortar la propagación, el atajo de la ventana
            // paraba también la respuesta en curso.
            if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
            else if (e.key === "ArrowDown") { e.preventDefault(); setActive(Math.min(idx + 1, items.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive(Math.max(idx - 1, 0)); }
            else if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); items[idx]?.run(); }
          }}
        />
        {/* PF9: la lista es un listbox del combobox; las flechas mueven
            la opción activa y el lector la anuncia sin sacar el foco
            del campo. */}
        <div id={listId} role="listbox" aria-label={P("palettePlaceholder")}>
          {items.map((it, i) => (
            <button
              key={it.key}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === idx}
              tabIndex={-1}
              className={"palette-item" + (i === idx ? " active" : "")}
              onMouseEnter={() => setActive(i)}
              onClick={it.run}
            >
              <Icon name={it.icon} size={20} /> {it.label}
              {it.hint && <span className="palette-hint">{it.hint}</span>}
            </button>
          ))}
        </div>
        {items.length === 0 && <p className="muted">{P("paletteEmpty")}</p>}
        {/* T-UI-B (C-10): el botón de ir a escribir se
            pinta siempre. Su antigua puerta (la prop
            que lo escondía tras un modelo instalado, un
            residente o alguna conversación) era un
            resto de la puerta cerrada; desde PV-puerta
            el chat y su composer existen siempre y
            escribir no exige ninguno de esos hechos. */}
        <Button
          label={P("goToWrite")}
          icon="chat"
          variant="secondary"
          onClick={() => {
            go("chat");
            setTimeout(() => {
              document.querySelector<HTMLTextAreaElement>(".composer textarea")?.focus();
            }, 50);
          }}
        />
      </div>
    </div>
  );
}
