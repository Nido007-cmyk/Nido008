/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Segunda auditoría de PC · F-7, la raíz: guardar un contacto
 * por chat no persistía. Medido en superficie fresca (af21,
 * home-j, 0.6B) y en la primera pasada (afL, 1.5B): «Guarda
 * el contacto de Laura Vega con teléfono 555 123 456» salía
 * con el modelo repitiendo la petición y ninguna ficha
 * nacía, porque el marco explícito de guardado no tenía
 * ruta determinista (el contactRouter solo cubría buscar,
 * llamar y SMS) y dependía de que el modelo emitiera
 * save_person. Esta batería fija la ruta: extracción
 * es/en/pt del marco de guardado y su ejecución contra el
 * mismo destino que el handler de save_person, con el
 * interruptor de la herramienta respetado.
 */

import { describe, expect, it, vi } from "vitest";
import {
  extractContactAction,
  runContactAction,
  type ContactActionDeps,
} from "./contactRouter.js";

describe("extractContactAction — guardar contacto (es / en / pt)", () => {
  it("la frase medida en superficie: nombre y teléfono", () => {
    expect(extractContactAction("Guarda el contacto de Laura Vega con teléfono 555 123 456")).toEqual({
      kind: "save",
      name: "Laura Vega",
      phone: "555 123 456",
      lang: "es",
    });
  });

  it("sin teléfono: se guarda la ficha con el nombre", () => {
    expect(extractContactAction("Guarda el contacto de Laura Vega")).toEqual({
      kind: "save",
      name: "Laura Vega",
      phone: null,
      lang: "es",
    });
  });

  it("inglés y portugués, con y sin «contact»", () => {
    expect(extractContactAction("Save the contact Ana Ruiz with phone 555 987 654")).toEqual({
      kind: "save",
      name: "Ana Ruiz",
      phone: "555 987 654",
      lang: "en",
    });
    expect(extractContactAction("Add Bruno Lima as a contact with number 555 111 222")).toEqual({
      kind: "save",
      name: "Bruno Lima",
      phone: "555 111 222",
      lang: "en",
    });
    expect(extractContactAction("Guarda o contato de Maria Silva com telefone 555 222 333")).toEqual({
      kind: "save",
      name: "Maria Silva",
      phone: "555 222 333",
      lang: "pt",
    });
  });

  it("lo que no es el marco no se extrae", () => {
    // La nota con «contacto» dentro no es guardar un contacto.
    expect(extractContactAction("Guarda una nota sobre el contacto con el proveedor")).toBeNull();
    // Sin nombre no hay ficha que guardar.
    expect(extractContactAction("Guarda el contacto")).toBeNull();
    // La cola tras «con teléfono» que no es un número no se guarda a ciegas.
    expect(extractContactAction("Guarda el contacto de Laura Vega con teléfono mañana")).toBeNull();
    // Buscar sigue siendo buscar, no guardar.
    expect(extractContactAction("Busca el contacto de Laura Vega")).toEqual({
      kind: "find",
      query: "Laura Vega",
      lang: "es",
    });
  });
});

describe("runContactAction — guardar", () => {
  const deps = (over: Partial<ContactActionDeps> = {}): ContactActionDeps => ({
    search: async () => ({ ok: true, matches: [] }),
    isDisabled: () => false,
    save: async ({ name }) => `Persona guardada: «${name}».`,
    ...over,
  });

  it("ejecuta el guardado y sirve el texto del destino", async () => {
    const save = vi.fn(async ({ name }: { name: string; phone?: string }) => `Persona guardada: «${name}».`);
    const out = await runContactAction(
      { kind: "save", name: "Laura Vega", phone: "555 123 456", lang: "es" },
      deps({ save }),
    );
    expect(save).toHaveBeenCalledWith({ name: "Laura Vega", phone: "555 123 456" });
    expect(out.response).toBe("Persona guardada: «Laura Vega».");
    expect(out.toolUses).toEqual([{ name: "save_person", result: "Persona guardada: «Laura Vega»." }]);
  });

  it("con save_person desactivada no guarda y lo dice", async () => {
    const save = vi.fn(async () => "no debería llamarse");
    const out = await runContactAction(
      { kind: "save", name: "Laura Vega", phone: null, lang: "es" },
      deps({ save, isDisabled: (t) => t === "save_person" }),
    );
    expect(save).not.toHaveBeenCalled();
    expect(out.response).toContain("desactivada");
  });
});
