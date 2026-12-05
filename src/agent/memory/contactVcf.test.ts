/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Batería de la ronda 5 (paso 2) para el parser y el
 * resumen de la importación .vcf: el quoted-printable
 * de vCard 2.1 y el `tel:` de las URI (cura 2), la
 * fusión honesta de duplicados (cura 3), el teléfono
 * con y sin prefijo de país (cura 4), el cumpleaños
 * validado y con guiones (cura 5), el bloque sin
 * cerrar que cuenta (cura 9) y el resumen lineal con
 * sus recortes contados (cura 10). La vista previa es
 * pura: las fichas guardadas se fabrican como
 * `ExistingCard` sin tocar la base; el asentamiento
 * real de la fusión lo cobra contactsReal.
 */

import { describe, expect, it } from "vitest";
import {
  previewVcfImport,
  type ExistingCard,
} from "./contactVcf.js";
import type { Contact } from "./contactStore.js";

function stored(partial: Partial<Contact> & { name: string }): ExistingCard {
  return {
    contact: {
      id: partial.id ?? `id-${partial.name}`,
      name: partial.name,
      relation: partial.relation ?? "",
      birthdayMonth: partial.birthdayMonth ?? null,
      birthdayDay: partial.birthdayDay ?? null,
      birthdayYear: partial.birthdayYear ?? null,
      phones: partial.phones ?? [],
      emails: partial.emails ?? [],
      notes: partial.notes ?? "",
      alertLeadDays: 0,
      origin: "chat",
      createdAt: 0,
      updatedAt: 0,
    },
  };
}

const card = (lines: string[]) => ["BEGIN:VCARD", "VERSION:3.0", ...lines, "END:VCARD"].join("\r\n");

describe("ronda 5 · el parser y el resumen de .vcf", () => {
  it("cura 2: el nombre en quoted-printable entra decodificado, y casa con la ficha bien escrita", () => {
    const text = card([
      "FN;ENCODING=QUOTED-PRINTABLE;CHARSET=UTF-8:Mar=C3=ADa Garc=C3=ADa",
      "TEL:+34 600 123 456",
    ]);
    const fresh = previewVcfImport(text, []);
    expect(fresh.enter).toHaveLength(1);
    expect(fresh.enter[0].name).toBe("María García");
    const against = previewVcfImport(text, [
      stored({ name: "María García", phones: [{ label: "", number: "+34 600 123 456" }] }),
    ]);
    expect(against.enter).toHaveLength(0);
    expect(against.alreadyPresent).toBe(1);
    expect(against.merged).toBe(0);
  });

  it("cura 2: el charset declarado manda en la decodificación", () => {
    const text = card([
      "FN:Carmen Charset",
      "NOTE;ENCODING=QUOTED-PRINTABLE;CHARSET=ISO-8859-1:Caf=E9 cerrado",
    ]);
    const s = previewVcfImport(text, []);
    expect(s.enter).toHaveLength(1);
    expect(s.enter[0].notes).toBe("Café cerrado");
  });

  it("cura 2: el tel: de la URI no se guarda pegado al número", () => {
    const text = card(["FN:Ana Uri", "TEL;VALUE=uri:tel:+15205551234"]);
    const s = previewVcfImport(text, []);
    expect(s.enter).toHaveLength(1);
    expect(s.enter[0].phones).toEqual([{ label: "", number: "+15205551234" }]);
  });

  it("cura 2: guarda — la ficha 3.0 llana no nota la cura", () => {
    const text = card(["FN:Carmen Llana", "TEL;TYPE=cell:+34 600 123 456"]);
    const s = previewVcfImport(text, []);
    expect(s.enter).toHaveLength(1);
    expect(s.enter[0].name).toBe("Carmen Llana");
    expect(s.enter[0].phones).toEqual([{ label: "cell", number: "+34 600 123 456" }]);
  });

  it("cura 3: el número de Ana entra por fusión, no como ficha nueva ni como descarte", () => {
    const ana = stored({ name: "Ana", id: "ana-1" });
    const text = card(["FN:Ana", "TEL:+34 600 222 333"]);
    const s = previewVcfImport(text, [ana]);
    expect(s.merged).toBe(1);
    expect(s.enter).toHaveLength(0);
    expect(s.alreadyPresent).toBe(0);
    expect(s.merges).toHaveLength(1);
    const merge = s.merges[0]!;
    expect(merge.contactId).toBe("ana-1");
    expect(merge.patch.phones).toEqual([{ label: "", number: "+34 600 222 333" }]);
  });

  it("cura 3: la fusión no pisa — añade la relación, conserva las notas y no duplica el teléfono", () => {
    const ana = stored({
      name: "Ana",
      id: "ana-2",
      phones: [{ label: "", number: "+34 600 222 333" }],
      notes: "notas guardadas",
    });
    const text = card(["FN:Ana", "TEL:+34 600 222 333", "X-RELATION:prima"]);
    const s = previewVcfImport(text, [ana]);
    expect(s.merged).toBe(1);
    const merge = s.merges[0]!;
    expect(merge.patch.relation).toBe("prima");
    expect(merge.patch.notes).toBe("notas guardadas");
    expect(merge.patch.phones).toHaveLength(1);
  });

  it("cura 3: el duplicado sin aporte sigue contando como ya presente", () => {
    const one = card(["FN:Ana", "TEL:+34 600 222 333"]);
    const s = previewVcfImport(`${one}\r\n${one}`, []);
    expect(s.enter).toHaveLength(1);
    expect(s.alreadyPresent).toBe(1);
    expect(s.merged).toBe(0);
  });

  it("cura 3: la fusión dentro del mismo fichero pliega sobre el borrador que entra", () => {
    const first = card(["FN:Ana"]);
    const second = card(["FN:Ana", "TEL:+34 600 222 333"]);
    const s = previewVcfImport(`${first}\r\n${second}`, []);
    expect(s.enter).toHaveLength(1);
    expect(s.enter[0].phones).toEqual([{ label: "", number: "+34 600 222 333" }]);
    expect(s.merged).toBe(1);
  });

  it("cura 4: el mismo número con y sin +1 casa y no crea la gemela", () => {
    const guardada = stored({
      name: "Ana",
      phones: [{ label: "", number: "+1 520 555 1234" }],
    });
    const text = card(["FN:Ana", "TEL:5205551234"]);
    const s = previewVcfImport(text, [guardada]);
    expect(s.enter).toHaveLength(0);
    expect(s.alreadyPresent).toBe(1);
    expect(s.merged).toBe(0);
  });

  it("cura 4: guarda — el sufijo corto no basta para casar", () => {
    const text = `${card(["FN:Ana", "TEL:5201111234"])}\r\n${card(["FN:Ana", "TEL:4809991234"])}`;
    const s = previewVcfImport(text, []);
    expect(s.enter).toHaveLength(2);
  });

  it("cura 4: guarda — lo distinto sigue distinto y entra como gemela por diseño", () => {
    const text = `${card(["FN:Ana", "TEL:+34 600 111 111"])}\r\n${card(["FN:Ana", "TEL:+34 911 222 222"])}`;
    const s = previewVcfImport(text, []);
    expect(s.enter).toHaveLength(2);
    expect(s.alreadyPresent).toBe(0);
  });

  it("cura 5: el BDAY con guiones de vCard 4.0 entra", () => {
    const text = card(["FN:Ana Guiones", "BDAY:1980-05-17"]);
    const s = previewVcfImport(text, []);
    expect(s.enter).toHaveLength(1);
    expect(s.enter[0].birthdayYear).toBe(1980);
    expect(s.enter[0].birthdayMonth).toBe(5);
    expect(s.enter[0].birthdayDay).toBe(17);
  });

  it("cura 5: la fecha imposible se nombra y la ficha entra sin cumpleaños", () => {
    const text = card(["FN:Ana Imposible", "BDAY:20261340"]);
    const s = previewVcfImport(text, []);
    expect(s.enter).toHaveLength(1);
    expect(s.enter[0].birthdayMonth).toBeNull();
    expect(s.enter[0].birthdayDay).toBeNull();
    expect(
      s.discarded.some(
        (d) => d.what === "el cumpleaños de «Ana Imposible»" && d.reason === "fecha imposible",
      ),
    ).toBe(true);
  });

  it("cura 5: guarda — el BDAY sin año sigue entrando como hoy", () => {
    const text = card(["FN:Ana Sin Año", "BDAY:--0615"]);
    const s = previewVcfImport(text, []);
    expect(s.enter).toHaveLength(1);
    expect(s.enter[0].birthdayMonth).toBe(6);
    expect(s.enter[0].birthdayDay).toBe(15);
    expect(s.enter[0].birthdayYear).toBeNull();
  });

  it("cura 9: la VCARD cortada cuenta en el total y se nombra en lo descartado", () => {
    const good = card(["FN:Ana Buena", "TEL:+34 600 111 111"]);
    const cut = ["BEGIN:VCARD", "VERSION:3.0", "FN:Ana Cortada"].join("\r\n");
    const s = previewVcfImport(`${good}\r\n${cut}`, []);
    expect(s.totalCards).toBe(2);
    expect(s.enter).toHaveLength(1);
    expect(
      s.discarded.some(
        (d) => d.what === "una ficha sin cerrar" && d.reason === "el fichero termina a mitad de bloque",
      ),
    ).toBe(true);
  });

  it("cura 9: la apertura con espacio final abre su ficha y la ficha entra", () => {
    const text = ["BEGIN:VCARD ", "VERSION:3.0", "FN:Ana Espacio", "END:VCARD"].join("\r\n");
    const s = previewVcfImport(text, []);
    expect(s.totalCards).toBe(1);
    expect(s.enter).toHaveLength(1);
    expect(s.enter[0].name).toBe("Ana Espacio");
  });

  it("cura 10: el recorte de un campo se cuenta en el resumen", () => {
    const text = card(["FN:Ana Nota Larga", `NOTE:${"x".repeat(3_000)}`]);
    const s = previewVcfImport(text, []);
    expect(s.enter).toHaveLength(1);
    expect(s.enter[0].notes).toHaveLength(2_000);
    expect(s.truncatedFields).toBe(1);
  });

  it("cura 10: guarda — el peor caso del mismo nombre corre en su presupuesto", () => {
    const one = card(["FN:Repetida"]);
    const text = Array.from({ length: 5_000 }, () => one).join("\r\n");
    const s = previewVcfImport(text, []);
    expect(s.totalCards).toBe(5_000);
    expect(s.enter).toHaveLength(1);
    expect(s.alreadyPresent).toBe(4_999);
    expect(s.merged).toBe(0);
  });
});
