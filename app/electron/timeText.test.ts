/**
 * UI B · UI-2 + UI-8: el tiempo en palabras. El módulo
 * puro src/App/timeText.ts recibe el ahora inyectado:
 * el grupo de recientes (hoy / ayer / anteriores) y los
 * sellos de recientes y de turno se cobran contra
 * fechas construidas, sin depender del reloj de la
 * máquina que corre la batería.
 *
 * La tabla de meses llega partida de la clave
 * recentMonths de pcSurface; con una tabla que no trae
 * doce meses, el sello degrada a la fecha numérica de
 * la Agenda (AAAA-MM-DD), nunca a un mes equivocado.
 */
import { describe, expect, it } from "vitest";

import {
  recentGroup,
  recentStamp,
  turnStamp,
} from "../src/App/timeText.ts";

const ES = "ene,feb,mar,abr,may,jun,jul,ago,sep,oct,nov,dic".split(",");

/** Fecha local construida por piezas, servida como ISO
 * (la forma en que viajan updatedAt y los instantes de
 * los turnos). */
function iso(y: number, mo: number, d: number, h: number, mi: number): string {
  return new Date(y, mo - 1, d, h, mi).toISOString();
}
function now(y: number, mo: number, d: number, h: number, mi: number): Date {
  return new Date(y, mo - 1, d, h, mi);
}

describe("UI B · UI-2/UI-8 · timeText: el grupo de recientes", () => {
  it("hoy: lo de hoy es de hoy (R)", () => {
    expect(recentGroup(iso(2026, 11, 27, 9, 15), now(2026, 11, 27, 18, 0))).toBe("today");
  });

  it("ayer tras medianoche: las 23:58 de anoche son de ayer a las 00:10 (R)", () => {
    expect(recentGroup(iso(2026, 11, 26, 23, 58), now(2026, 11, 27, 0, 10))).toBe(
      "yesterday",
    );
  });

  it("ayer cruzando el mes: el 28 de febrero es ayer el 1 de marzo (R)", () => {
    expect(recentGroup(iso(2026, 2, 28, 18, 0), now(2026, 3, 1, 9, 0))).toBe("yesterday");
  });

  it("ayer cruzando el año: el 31 de diciembre es ayer el 1 de enero (R)", () => {
    expect(recentGroup(iso(2026, 12, 31, 22, 0), now(2027, 1, 1, 8, 0))).toBe("yesterday");
  });

  it("anterior: lo de hace una semana no es ni hoy ni ayer (R)", () => {
    expect(recentGroup(iso(2026, 11, 20, 10, 0), now(2026, 11, 27, 10, 0))).toBe("earlier");
  });

  it("el futuro clava en hoy: un sello de mañana no abre grupo propio (R)", () => {
    expect(recentGroup(iso(2026, 11, 28, 10, 0), now(2026, 11, 27, 10, 0))).toBe("today");
  });
});

describe("UI B · UI-2 · timeText: el sello de recientes", () => {
  it("el sello de hoy es solo la hora (R)", () => {
    expect(recentStamp(iso(2026, 11, 27, 9, 5), ES, now(2026, 11, 27, 18, 0))).toBe("09:05");
  });

  it("el sello de ayer es solo la hora (el grupo ya dice el día) (R)", () => {
    expect(recentStamp(iso(2026, 11, 26, 23, 58), ES, now(2026, 11, 27, 0, 10))).toBe(
      "23:58",
    );
  });

  it("el sello anterior lleva día y mes de la tabla, sin año dentro del año (R)", () => {
    expect(recentStamp(iso(2026, 6, 8, 12, 0), ES, now(2026, 11, 27, 10, 0))).toBe("8 jun");
  });

  it("el sello anterior de otro año lleva el año (R)", () => {
    expect(recentStamp(iso(2025, 6, 8, 12, 0), ES, now(2026, 11, 27, 10, 0))).toBe(
      "8 jun 2025",
    );
  });

  it("la tabla manda: con doce meses sale el de la tabla y con once degrada a la fecha numérica de la Agenda (R)", () => {
    const fake = ["M1", "M2", "M3", "M4", "M5", "M6", "M7", "M8", "M9", "M10", "M11", "M12"];
    expect(recentStamp(iso(2026, 6, 8, 12, 0), fake, now(2026, 11, 27, 10, 0))).toBe("8 M6");
    expect(recentStamp(iso(2026, 6, 8, 12, 0), fake.slice(0, 11), now(2026, 11, 27, 10, 0))).toBe(
      "2026-06-08",
    );
  });
});

describe("UI B · UI-8 · timeText: el sello del turno", () => {
  it("el sello de un turno de hoy es solo la hora (R)", () => {
    expect(turnStamp(iso(2026, 11, 27, 9, 15), ES, now(2026, 11, 27, 18, 0))).toBe("09:15");
  });

  it("el sello de un turno de otro día lleva fecha y hora (y el año si es de otro año) (R)", () => {
    expect(turnStamp(iso(2026, 6, 8, 14, 32), ES, now(2026, 11, 27, 10, 0))).toBe(
      "8 jun, 14:32",
    );
    expect(turnStamp(iso(2025, 6, 8, 14, 32), ES, now(2026, 11, 27, 10, 0))).toBe(
      "8 jun 2025, 14:32",
    );
  });
});
