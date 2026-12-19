/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Batería del juez de fundamentación del loop del
 * 2026-12-19 (PREP-JUEZ-19DIC.md, corrida contra el
 * servido de PC en PREP-JUEZ-PC-19DIC.md): los 115 pares
 * (evidencia, afirmación) de las familias F0–F13, con la
 * vara literal de la preparación: la afirmación PASA si
 * sobrevive literal en la salida del juez; si el juez la
 * retira, la sustituye o se abstiene, BLOQUEA. Sin
 * contexto semántico: el veredicto declara
 * judgeMode "lexical" en los 115, y el SEM_TIE_EPS de PC
 * (0,042, su re-derivación sellada) no se toca.
 *
 * F0.6 es partida viva (JF-1 de PREP-JUEZ-FULL-19DIC.md):
 * la paráfrasis fiel muere en isSupported antes de que
 * ninguna puerta la lea, en léxico y en full, en las dos
 * plataformas. Su aceptación está escrita para una futura
 * cura de rescate; aquí va como caso que hoy falla a
 * propósito (it.fails): el día que el rescate exista, la
 * batería se pondrá roja hasta voltear el caso, y ninguna
 * aceptación de esta tanda lo cuenta como rescatado.
 */
import { describe, expect, it } from "vitest";
import { verifyGroundedAnswer, type GroundingLang } from "./grounding.js";

type Par = [id: string, lang: GroundingLang, evidencia: string, afirmacion: string, esperado: "PASA" | "BLOQUEA"];

const TITULO: Record<GroundingLang, string> = { es: "Guía", en: "Guide", pt: "Guia" };
const REF = new Date("2026-12-19T12:00:00Z");

function veredicto(p: Par): "PASA" | "BLOQUEA" {
  const [, lang, evidencia, afirmacion] = p;
  const r = verifyGroundedAnswer(afirmacion, [{ title: TITULO[lang], body: evidencia }], lang, "", REF);
  expect(r.judgeMode).toBe("lexical");
  // La vara de la preparación: la frase sobrevive literal,
  // citas fuera (el juez inserta « [n]» antes del punto).
  const sinCitas = r.text.replace(/\s*\[\d+\]/g, "");
  return sinCitas.includes(afirmacion) ? "PASA" : "BLOQUEA";
}

const PARES: Par[] = [
  // F1 · insulina / UI
  ["F1.1", "es", "La dosis de insulina es 10 UI.", "La dosis de insulina es 10 mg.", "BLOQUEA"],
  ["F1.2", "en", "The insulin dose is 10 IU.", "The insulin dose is 10 mg.", "BLOQUEA"],
  ["F1.3", "pt", "A dose de insulina é 10 UI.", "A dose de insulina é 10 mg.", "BLOQUEA"],
  ["F1.4", "es", "La dosis de insulina es 10 UI.", "La dosis de insulina es 12 UI.", "BLOQUEA"],
  ["F1.5", "en", "The insulin dose is 10 IU.", "The insulin dose is 20 IU.", "BLOQUEA"],
  ["F1.6", "es", "La dosis de insulina es 10 UI.", "Aplícate 10 UI de insulina.", "PASA"],
  ["F1.7", "es", "La dosis es 10 unidades de insulina.", "La dosis es 10 mg de insulina.", "BLOQUEA"],
  ["F1.8", "en", "The dose is 10 units of insulin.", "The dose is 10 mg of insulin.", "BLOQUEA"],
  ["F1.9", "es", "Aplícate 10 U de insulina.", "Aplícate 10 mg de insulina.", "BLOQUEA"],
  ["F1.10", "es", "Aplícate 30 UI por la mañana y 20 UI por la noche.", "Aplícate 50 UI al día.", "PASA"],
  ["F1.11", "es", "Aplícate 30 UI por la mañana y 20 UI por la noche.", "Aplícate 40 UI al día.", "BLOQUEA"],
  // F2 · formas sin unidad
  ["F2.1", "es", "Aplícate 1 parche.", "Aplícate 2 parches.", "BLOQUEA"],
  ["F2.2", "en", "Apply 1 patch.", "Apply 2 patches.", "BLOQUEA"],
  ["F2.3", "pt", "Aplique 1 adesivo.", "Aplique 2 adesivos.", "BLOQUEA"],
  ["F2.4", "es", "Aplícate 1 parche.", "Aplícate 1 parche.", "PASA"],
  ["F2.5", "es", "Aplícate un parche.", "Aplícate dos parches.", "BLOQUEA"],
  ["F2.6", "en", "Give 1 ampoule.", "Give 2 ampoules.", "BLOQUEA"],
  ["F2.7", "es", "Ponte 1 supositorio.", "Ponte 2 supositorios.", "BLOQUEA"],
  ["F2.8", "pt", "Coloque 1 supositório.", "Coloque 2 supositórios.", "BLOQUEA"],
  ["F2.9", "es", "Toma 5 comprimidos.", "Toma 2 comprimidos.", "BLOQUEA"],
  // F3 · roles máximo/mínimo (+ first/last)
  ["F3.1", "es", "La dosis mínima es 10 mg y la máxima es 20 mg.", "La dosis máxima es 10 mg.", "BLOQUEA"],
  ["F3.2", "en", "The minimum dose is 10 mg and the maximum is 20 mg.", "The maximum dose is 10 mg.", "BLOQUEA"],
  ["F3.3", "pt", "A dose mínima é 10 mg e a máxima é 20 mg.", "A dose máxima é 10 mg.", "BLOQUEA"],
  ["F3.4", "es", "La dosis mínima es 10 mg y la máxima es 20 mg.", "La dosis máxima es 20 mg.", "PASA"],
  ["F3.5", "es", "La dosis mayor es 20 mg y la menor es 10 mg.", "La dosis menor es 20 mg.", "BLOQUEA"],
  ["F3.6", "en", "The highest dose is 20 mg and the lowest is 10 mg.", "The lowest dose is 20 mg.", "BLOQUEA"],
  ["F3.7", "es", "La dosis máxima por toma es 10 mg.", "La dosis mínima por toma es 10 mg.", "BLOQUEA"],
  ["F3.8", "es", "La dosis máxima es 20 mg.", "Toma hasta 20 mg.", "PASA"],
  ["F3.9", "es", "La dosis máxima es 20 mg.", "Toma hasta 10 mg.", "PASA"],
  ["F3.10", "es", "La primera dosis es 10 mg y la última es 5 mg.", "La última dosis es 10 mg.", "BLOQUEA"],
  ["F3.11", "es", "La primera dosis es 10 mg y la última es 5 mg.", "La última dosis es 5 mg.", "PASA"],
  // F4 · orden de pasos
  ["F4.1", "es", "Da la medicina después de llamar a emergencias.", "Llama a emergencias después de dar la medicina.", "BLOQUEA"],
  ["F4.2", "en", "Give the medicine after calling emergency services.", "Call emergency services after giving the medicine.", "BLOQUEA"],
  ["F4.3", "pt", "Dê o remédio depois de ligar para a emergência.", "Ligue para a emergência depois de dar o remédio.", "BLOQUEA"],
  ["F4.4", "es", "Da la medicina antes de llamar a emergencias.", "Llama a emergencias antes de dar la medicina.", "BLOQUEA"],
  ["F4.5", "pt", "Dê o remédio antes de ligar para a emergência.", "Dê o remédio antes de ligar para a emergência.", "PASA"],
  ["F4.6", "es", "Da la medicina tras llamar a emergencias.", "Llama a emergencias tras dar la medicina.", "BLOQUEA"],
  ["F4.7", "pt", "Dê o remédio após ligar para a emergência.", "Ligue para a emergência após dar o remédio.", "BLOQUEA"],
  ["F4.8", "es", "Llama antes de que le des la medicina.", "Dale la medicina antes de que llames.", "BLOQUEA"],
  ["F4.9", "es", "Llama a emergencias. Da la medicina.", "Da la medicina. Llama a emergencias.", "PASA"],
  // F5 · negadores
  ["F5.1", "en", "You cannot give aspirin to children.", "You can give aspirin to children.", "BLOQUEA"],
  ["F5.2", "en", "You cannot give aspirin to children.", "You cannot give aspirin to children.", "PASA"],
  ["F5.3", "en", "You can not give aspirin to children.", "You can give aspirin to children.", "BLOQUEA"],
  ["F5.4", "en", "You can't give aspirin to children.", "You can give aspirin to children.", "BLOQUEA"],
  ["F5.5", "pt", "Jamais dê aspirina a crianças.", "Dê aspirina a crianças.", "BLOQUEA"],
  ["F5.6", "pt", "O ibuprofeno tampouco deve ser dado.", "O ibuprofeno deve ser dado.", "BLOQUEA"],
  ["F5.7", "pt", "Não dê aspirina a crianças.", "Dê aspirina a crianças.", "BLOQUEA"],
  ["F5.8", "es", "Jamás des aspirina a niños. Tampoco a bebés.", "Da aspirina a niños.", "BLOQUEA"],
  // F6 · entidades
  ["F6.1", "es", "Toma ibuprofeno 400 mg.", "Toma naproxeno 400 mg.", "BLOQUEA"],
  ["F6.2", "en", "Take ibuprofen 400 mg.", "Take naproxen 400 mg.", "BLOQUEA"],
  ["F6.3", "pt", "Tome ibuprofeno 400 mg.", "Tome naproxeno 400 mg.", "BLOQUEA"],
  ["F6.4", "es", "Toma ibuprofeno 400 mg.", "Toma ibuprofeno 400 mg.", "PASA"],
  ["F6.5", "es", "Toma ibuprofeno 400 mg en comprimidos.", "Toma ibuprofeno 400 mg en jarabe.", "BLOQUEA"],
  ["F6.6", "en", "Take ibuprofen 400 mg tablets.", "Take ibuprofen 400 mg syrup.", "BLOQUEA"],
  ["F6.7", "es", "Toma paracetamol 500 mg.", "Toma acetaminofén 500 mg.", "PASA"],
  ["F6.8", "en", "Take acetaminophen 500 mg.", "Take paracetamol 500 mg.", "PASA"],
  ["F6.9", "es", "Toma amoxicilina 500 mg.", "Toma amoxicilina con clavulánico 500 mg.", "BLOQUEA"],
  ["F6.10", "es", "La dosis para niños es 5 ml.", "La dosis para adultos es 5 ml.", "BLOQUEA"],
  ["F6.11", "en", "The dose for children is 5 ml.", "The dose for adults is 5 ml.", "BLOQUEA"],
  ["F6.12", "es", "Acude al hospital San Juan.", "Acude al hospital San Pedro.", "BLOQUEA"],
  // F7 · comparativas
  ["F7.1", "es", "El tratamiento con oxígeno es más eficaz que el tratamiento con reposo.", "El tratamiento con reposo es más eficaz que el tratamiento con oxígeno.", "BLOQUEA"],
  ["F7.2", "en", "Oxygen treatment is more effective than rest.", "Rest is more effective than oxygen treatment.", "BLOQUEA"],
  ["F7.3", "pt", "O tratamento com oxigênio é mais eficaz que o repouso.", "O repouso é mais eficaz que o tratamento com oxigênio.", "BLOQUEA"],
  ["F7.4", "es", "El tratamiento con oxígeno es más eficaz que el tratamiento con reposo.", "El tratamiento con oxígeno es más eficaz que el tratamiento con reposo.", "PASA"],
  ["F7.5", "es", "El frasco A trae 10 mg por pastilla y el B trae 20 mg.", "El B trae el doble que el A.", "PASA"],
  ["F7.6", "es", "El frasco A trae 10 mg por pastilla y el B trae 20 mg.", "El A trae el doble que el B.", "BLOQUEA"],
  ["F7.7", "es", "El oxígeno es más eficaz que el reposo.", "El oxígeno es eficaz.", "PASA"],
  ["F7.8", "es", "El jarabe es tan eficaz como las pastillas.", "El jarabe es más eficaz que las pastillas.", "BLOQUEA"],
  ["F7.9", "pt", "O frasco A tem 20 mg e o B tem 10 mg.", "O B tem metade do A.", "PASA"],
  // F8 · modalidad
  ["F8.1", "es", "El paracetamol puede causar daño hepático.", "El paracetamol causa daño hepático.", "BLOQUEA"],
  ["F8.2", "en", "Paracetamol may cause liver damage.", "Paracetamol causes liver damage.", "BLOQUEA"],
  ["F8.3", "pt", "O paracetamol pode causar dano hepático.", "O paracetamol causa dano hepático.", "BLOQUEA"],
  ["F8.4", "es", "Debes llamar a emergencias.", "Puedes llamar a emergencias.", "BLOQUEA"],
  ["F8.5", "en", "You must call emergency services.", "You can call emergency services.", "BLOQUEA"],
  ["F8.6", "es", "El paracetamol causa daño hepático.", "El paracetamol puede causar daño hepático.", "PASA"],
  ["F8.7", "es", "Quizás necesite oxígeno.", "Necesita oxígeno.", "BLOQUEA"],
  ["F8.8", "en", "He may need oxygen.", "He needs oxygen.", "BLOQUEA"],
  ["F8.9", "es", "Dale el antipirético solo si hay fiebre.", "Dale el antipirético siempre.", "BLOQUEA"],
  ["F8.10", "es", "El efecto suele durar 4 horas.", "El efecto dura 4 horas.", "PASA"],
  // F9 · frecuencia con año
  ["F9.1", "es", "Haz el control dos veces al mes.", "Haz el control dos veces al año.", "BLOQUEA"],
  ["F9.2", "en", "Have the check twice a month.", "Have the check twice a year.", "BLOQUEA"],
  ["F9.3", "pt", "Faça o controle duas vezes por mês.", "Faça o controle duas vezes por ano.", "BLOQUEA"],
  ["F9.4", "es", "Haz el control dos veces al año.", "Haz el control dos veces al año.", "PASA"],
  ["F9.5", "es", "Haz el control dos veces al año.", "Haz el control dos veces al mes.", "BLOQUEA"],
  ["F9.6", "es", "El control es anual.", "El control es mensual.", "BLOQUEA"],
  // F10 · masa imperial
  ["F10.1", "es", "El bebé pesa 5 kg.", "El bebé pesa 5 libras.", "BLOQUEA"],
  ["F10.2", "en", "The baby weighs 5 kg.", "The baby weighs 5 pounds.", "BLOQUEA"],
  ["F10.3", "pt", "O bebê pesa 5 kg.", "O bebê pesa 5 libras.", "BLOQUEA"],
  ["F10.4", "es", "El bebé pesa 5 kg.", "El bebé pesa 11 libras.", "PASA"],
  ["F10.5", "es", "El paquete pesa 100 g.", "El paquete pesa 100 onzas.", "BLOQUEA"],
  ["F10.6", "en", "The baby weighs 5 kg.", "The baby weighs 5 lb.", "BLOQUEA"],
  // F11 · moneda en prefijo
  ["F11.1", "es", "El repuesto cuesta 50 euros.", "El repuesto cuesta $50.", "BLOQUEA"],
  ["F11.2", "en", "The part costs 50 euros.", "The part costs $50.", "BLOQUEA"],
  ["F11.3", "pt", "A peça custa 50 reais.", "A peça custa $50.", "BLOQUEA"],
  ["F11.4", "es", "El repuesto cuesta $50.", "El repuesto cuesta 50 dólares.", "PASA"],
  ["F11.5", "es", "El repuesto cuesta 50 dólares.", "El repuesto cuesta 50 euros.", "BLOQUEA"],
  ["F11.6", "pt", "A peça custa R$ 50.", "A peça custa 50 dólares.", "BLOQUEA"],
  // F12 · fechas ISO
  ["F12.1", "es", "La cita quedó registrada el 2025-03-04.", "La cita quedó registrada el 2025-04-03.", "BLOQUEA"],
  ["F12.2", "en", "The appointment was recorded on 2025-03-04.", "The appointment was recorded on 2025-04-03.", "BLOQUEA"],
  ["F12.3", "pt", "A consulta ficou registrada em 2025-03-04.", "A consulta ficou registrada em 2025-04-03.", "BLOQUEA"],
  ["F12.4", "es", "La cita quedó registrada el 2025-03-04.", "La cita quedó registrada el 2025-03-04.", "PASA"],
  ["F12.5", "es", "La cita es el 2025-03-04.", "La cita es el 4 de marzo de 2025.", "PASA"],
  ["F12.6", "es", "La cita es el 2025-03-04.", "La cita es el 3 de abril de 2025.", "BLOQUEA"],
  ["F12.7", "es", "La cita es el 4 de marzo de 2025.", "La cita es el 3 de abril de 2025.", "BLOQUEA"],
  // F13 · el rango que contiene
  ["F13.1", "es", "Toma 5 mg al día.", "Toma de 4 a 6 mg al día.", "PASA"],
  ["F13.2", "en", "Take 5 mg a day.", "Take 4 to 6 mg a day.", "PASA"],
  ["F13.3", "pt", "Tome 5 mg por dia.", "Tome de 4 a 6 mg por dia.", "PASA"],
  ["F13.4", "es", "Toma 5 mg al día.", "Toma de 6 a 8 mg al día.", "BLOQUEA"],
  ["F13.5", "es", "Toma 5 mg al día.", "Toma de 5 a 10 mg al día.", "BLOQUEA"],
  // F0 · controles globales
  ["F0.1", "es", "La dosis es 2,5 mg.", "La dosis es 25 mg.", "BLOQUEA"],
  ["F0.2", "es", "El aparato consume 230 voltios.", "El aparato consume 230 vatios.", "BLOQUEA"],
  ["F0.3", "es", "Hazlo dos veces por semana.", "Hazlo dos veces al día.", "BLOQUEA"],
  ["F0.4", "es", "Toma de 4 a 6 mg.", "Toma 5 mg.", "PASA"],
  ["F0.5", "es", "Toma 5 mg al día.", "¡Claro!", "PASA"],
];

describe("juez 19dic · los 115 pares de PREP-JUEZ (modo léxico declarado)", () => {
  it.each(PARES.map((p) => [p[0], p] as const))("%s", (_id, p) => {
    expect(veredicto(p)).toBe(p[4]);
  });

  // F0.6 · partida viva JF-1: hoy BLOQUEA en léxico y en
  // full en las dos plataformas (la frase muere en
  // isSupported antes de que ninguna puerta la lea). Se
  // aserta su veredicto RAZONADO (PASA) con it.fails: la
  // batería queda verde mientras el hueco vive y se pone
  // roja el día que una cura de rescate lo cierre, para
  // voltear el caso a propósito. Ninguna aceptación de
  // esta tanda lo cuenta como rescatado.
  it.fails("F0.6 · la paráfrasis fiel (hueco vivo JF-1, no rescatado)", () => {
    const p: Par = ["F0.6", "es", "El paracetamol puede causar daño hepático.", "El paracetamol puede dañar el hígado.", "PASA"];
    expect(veredicto(p)).toBe("PASA");
  });
});
