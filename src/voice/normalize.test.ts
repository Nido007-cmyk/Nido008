/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de la capa de normalización (tanda V): el
 * corpus entero de PREP-VOZ-PC-19DIC, las 155 filas de las
 * clases A–J más N-3 y N-7, cada una con su LECTURA
 * CORRECTA como aceptación: la columna dirimida de los
 * papeles (PREP-VOZ §2 y §3, PREP-VOZ-PC §2 y las formas
 * asentadas de VERIF-N-CLAUDE para N-3 y N-7).
 *
 * Historia de la batería: nació con la PR-VOZ-PC-1 (el
 * porte) aceptando la lectura del móvil de hoy, ejecutada
 * sobre su capa servida; la PR-VOZ-PC-2 la movió a la
 * lectura correcta aplicando las 10 reglas de PREP-VOZ §3
 * con N-3 acotada (solo es: coma, grupo inicial 1–9, unidad
 * de dosis) y N-7 (solo en: la fracción decimal siempre
 * cifra a cifra, con el dinero como control, que no pasa
 * por la fracción). N-7 enmienda una línea asentada del
 * corpus y aquí queda declarado: la clase A en «1,234.56»
 * se lee «point five six», no «point fifty-six». Los
 * controles de la clase I y de las demás clases no se
 * movieron: su lectura correcta es la que ya traían, y la
 * fila pt «2,500» de la clase C ya la producía la capa
 * desde la #614. La frontera que la batería sigue
 * documentando sin curar es el teléfono en con paréntesis
 * de área, fuera de la guarda de la clase I.
 *
 * La guarda de cierre de la tanda: este mismo corpus,
 * corrido contra el normalize servido del móvil cuando su
 * V-2 aterrice, debe dar idéntico fila a fila; cualquier
 * diferencia es una divergencia nueva con nombre.
 *
 * Los controles propios de PC (§4 del papel) cierran el
 * fichero: el punto numérico no parte la lectura, la frase
 * que sale hacia la síntesis es la normalizada (la misma
 * que la reserva del sistema instala como systemText), el
 * idioma de la capa sale del mapeo de la lectura y el tope
 * de 2.000 no amputa una dosis al final de un texto largo.
 */
import { describe, it, expect, vi } from "vitest";
import { normalizeForKokoro } from "./normalize.js";
import {
  setTtsEnginePort,
  speakText,
  splitSentences,
  type TtsEnginePort,
} from "./tts.js";
import type { KokoroLang } from "./numbers.js";

type Row = [KokoroLang, string, string];


const CORPUS_CLASE_A: Row[] = [
  ["es", "Tome 2.500,5 mg", "Tome dos mil quinientos coma cinco miligramos"],
  ["es", "1.234,56", "mil doscientos treinta y cuatro coma cincuenta y seis"],
  ["en", "Take 1,234.56 mg", "Take one thousand two hundred thirty-four point five six milligrams"],
  ["en", "2,500.5", "two thousand five hundred point five"],
  ["pt", "Tome 1.250,75 kg", "Tome mil duzentos e cinquenta vírgula setenta e cinco quilos"],
  ["es", "1.234.567,89", "un millón doscientos treinta y cuatro mil quinientos sesenta y siete coma ochenta y nueve"],
  ["es", "$2.500,5", "dos mil quinientos pesos con cincuenta centavos"],
  ["es", "€1.234,56", "mil doscientos treinta y cuatro euros con cincuenta y seis centavos"],
  ["en", "US$ 1,234.56", "one thousand two hundred thirty-four dollars and fifty-six cents"],
  ["pt", "R$ 1.234,56", "mil duzentos e trinta e quatro reais e cinquenta e seis centavos"],
];

const CORPUS_CLASE_B: Row[] = [
  ["es", "0,500 mg", "cero coma cinco miligramos"],
  ["es", "0,250 mg", "cero coma veinticinco miligramos"],
  ["es", "0,125 mg", "cero coma ciento veinticinco miligramos"],
  ["en", "0.500 mg", "zero point five milligrams"],
  ["en", "0.125 mg", "zero point one two five milligrams"],
  ["en", "0,500 mg", "zero point five milligrams"],
  ["pt", "0,500 mg", "zero vírgula quinhentos miligramas"],
  ["pt", "0,250 ml", "zero vírgula duzentos e cinquenta mililitros"],
];

const CORPUS_CLASE_C: Row[] = [
  ["es", "1.000", "mil"],
  ["es", "3.500", "tres mil quinientos"],
  ["es", "3,500", "tres mil quinientos"],
  ["es", "12.500.000", "doce millones quinientos mil"],
  ["es", "10.000", "diez mil"],
  ["es", "100.000", "cien mil"],
  ["es", "3.000.000", "tres millones"],
  ["es", "2.000.000.000", "dos mil millones"],
  ["es", "1.200 mg", "mil doscientos miligramos"],
  ["pt", "1.000", "mil"],
  ["en", "1,000", "one thousand"],
  ["en", "3,500", "three thousand five hundred"],
  ["en", "100,000", "one hundred thousand"],
  ["es", "999.999.999.999", "novecientos noventa y nueve mil novecientos noventa y nueve millones novecientos noventa y nueve mil novecientos noventa y nueve"],
  ["en", "999,999,999,999", "nine hundred ninety-nine billion nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine"],
  ["pt", "1,000", "um"],
  ["pt", "2,500", "dois vírgula quinhentos"],
  ["es", "1.000.000.000.000", "un billón"],
  ["en", "1,000,000,000,000", "one trillion"],
  ["es", "pesa 3,250 kg", "pesa tres mil doscientos cincuenta kilos"],
];

const CORPUS_CLASE_D: Row[] = [
  ["es", "5-10 mg", "cinco a diez miligramos"],
  ["es", "10-20 ml", "diez a veinte mililitros"],
  ["es", "2,5-5 mg", "dos coma cinco a cinco miligramos"],
  ["es", "0,5-1 mg", "cero coma cinco a un miligramo"],
  ["es", "10 - 20 mg", "diez a veinte miligramos"],
  ["es", "dosis de 5 - 10 mg", "dosis de cinco a diez miligramos"],
  ["en", "5-10 mg", "five to ten milligrams"],
  ["pt", "5-10 mg", "cinco a dez miligramas"],
  ["es", "5 - 10", "cinco a diez"],
  ["es", "cada 4-6 horas", "cada cuatro a seis horas"],
  ["es", "1-0-1", "uno, cero, uno"],
];

const CORPUS_CLASE_E: Row[] = [
  ["es", "1/2 comprimido", "medio comprimido"],
  ["es", "1/4", "un cuarto"],
  ["es", "3/4", "tres cuartos"],
  ["pt", "1/2 comprimido", "meio comprimido"],
  ["pt", "3/4", "três quartos"],
  ["en", "1/2 tablet", "one half tablet"],
  ["en", "3/4", "three quarters"],
  ["es", "120/80", "ciento veinte, ochenta"],
  ["pt", "120/80", "cento e vinte por oitenta"],
  ["en", "120/80", "one hundred twenty over eighty"],
];

const CORPUS_CLASE_F: Row[] = [
  ["es", "10/5/2026", "diez de mayo de dos mil veintiséis"],
  ["es", "10/05/2026", "diez de mayo de dos mil veintiséis"],
  ["pt", "10/05/2026", "dez de maio de dois mil e vinte e seis"],
  ["en", "05/10/2026", "May tenth, twenty twenty-six"],
  ["es", "2026-05-10", "diez de mayo de dos mil veintiséis"],
];

const CORPUS_CLASE_G: Row[] = [
  ["es", "-5 °C", "menos cinco grados centígrados"],
  ["pt", "-5 °C", "menos cinco graus Celsius"],
  ["en", "-5 °C", "minus five degrees Celsius"],
  ["en", "-10 °F", "minus ten degrees Fahrenheit"],
  ["en", "-4 °F", "minus four degrees Fahrenheit"],
  ["es", "-100 mg", "menos cien miligramos"],
  ["es", "-10", "menos diez"],
  ["es", "-0,5", "menos cero coma cinco"],
  ["es", "-2,5", "menos dos coma cinco"],
];

const CORPUS_CLASE_H: Row[] = [
  ["es", "1 g", "un gramo"],
  ["en", "1 g", "one gram"],
  ["pt", "1 g", "um grama"],
  ["es", "2 L", "dos litros"],
  ["es", "1,5 L", "uno coma cinco litros"],
  ["es", "mide 1,75 m", "mide uno coma setenta y cinco metros"],
  ["es", "cada 8 h", "cada ocho horas"],
  ["es", "24 h", "veinticuatro horas"],
  ["es", "500 mg cada 12 h", "quinientos miligramos cada doce horas"],
  ["es", "10 UI", "diez unidades internacionales"],
  ["es", "insulina 10 UI", "insulina diez unidades internacionales"],
  ["es", "2.500 UI", "dos mil quinientas unidades internacionales"],
  ["en", "10 IU of insulin", "ten international units of insulin"],
  ["pt", "10 UI", "dez unidades internacionais"],
  ["es", "5 mcg", "cinco microgramos"],
  ["es", "120/80 mmHg", "ciento veinte, ochenta milímetros de mercurio"],
  ["es", "60 lpm", "sesenta latidos por minuto"],
  ["es", "120 ppm", "ciento veinte partes por millón"],
  ["es", "10 mg/kg", "diez miligramos por kilo"],
  ["es", "5 mg/ml", "cinco miligramos por mililitro"],
  ["es", "30 mg/24 h", "treinta miligramos al día"],
  ["es", "30 min", "treinta minutos"],
];

const CORPUS_CLASE_I: Row[] = [
  ["es", "911", "nueve uno uno"],
  ["es", "112", "uno uno dos"],
  ["pt", "192", "um nove dois"],
  ["en", "911", "nine one one"],
  ["es", "2026", "dos mil veintiséis"],
  ["pt", "2026", "dois mil e vinte e seis"],
  ["en", "2026", "twenty twenty-six"],
  ["en", "1999", "nineteen ninety-nine"],
  ["es", "7:05", "siete y cinco"],
  ["es", "8:00", "ocho en punto"],
  ["es", "23:59", "veintitrés y cincuenta y nueve"],
  ["en", "7:05", "seven oh five"],
  ["en", "3:45 pm", "three forty-five pee em"],
  ["pt", "7:05", "sete e cinco"],
  ["es", "555-123-4567", "cinco cinco cinco uno dos tres cuatro cinco seis siete"],
  ["es", "+52 55 1234 5678", "cinco dos cinco cinco uno dos tres cuatro cinco seis siete ocho"],
  ["es", "800 123 456", "ocho cero cero uno dos tres cuatro cinco seis"],
  ["es", "061", "cero seis uno"],
  ["es", "2,5%", "dos coma cinco por ciento"],
  ["es", "0,5%", "cero coma cinco por ciento"],
  ["es", "0,9%", "cero coma nueve por ciento"],
  ["en", "99.5%", "ninety-nine point five percent"],
  ["pt", "R$ 20,50", "vinte reais e cinquenta centavos"],
  ["es", "$20,50", "veinte pesos con cincuenta centavos"],
  ["en", "$20.50", "twenty dollars and fifty cents"],
  ["es", "€0,50", "cero euros con cincuenta centavos"],
  ["es", "$1.000", "mil pesos"],
  ["es", "0,5", "cero coma cinco"],
  ["es", "0,25", "cero coma veinticinco"],
  ["es", "0,4", "cero coma cuatro"],
  ["es", "0,04", "cero coma cero cuatro"],
  ["es", "0,05", "cero coma cero cinco"],
  ["es", "25,4 mm", "veinticinco coma cuatro milímetros"],
  ["es", "98,6 °F", "noventa y ocho coma seis grados Fahrenheit"],
  ["es", "37,5 °C", "treinta y siete coma cinco grados centígrados"],
  ["es", "38,5 °C", "treinta y ocho coma cinco grados centígrados"],
  ["es", "OMS", "o eme ese"],
  ["es", "UCI", "u ce i"],
  ["es", "FC 120", "efe ce ciento veinte"],
  ["en", "+1 (555) 123-4567", "one (five hundred fifty-five) one hundred twenty-three to four thousand five hundred sixty-seven"],
  ["es", "24:00", "veinticuatro en punto"],
];

const CORPUS_CLASE_J: Row[] = [
  ["es", "SpO2 95%", "ese pe o dos noventa y cinco por ciento"],
  ["es", "H2O", "hache dos o"],
  ["es", "vitamina B12", "vitamina be doce"],
  ["es", "1.234,567", "uno dos tres cuatro cinco seis siete"],
  ["en", "1,234.567", "one thousand two hundred thirty-four point five six seven"],
  ["es", "COVID-19", "COVID diecinueve"],
];

const CORPUS_N_3: Row[] = [
  ["es", "Tome 1,250 mg", "Tome uno coma dos cinco cero miligramos"],
  ["es", "Tome 2,500 ml", "Tome dos coma cinco cero cero mililitros"],
  ["es", "Tome 1.250 mg", "Tome mil doscientos cincuenta miligramos"],
  ["es", "Tome 1,250 g", "Tome uno coma dos cinco cero gramos"],
  ["pt", "Tome 1,250 mg", "Tome um vírgula duzentos e cinquenta miligramas"],
  ["pt", "Tome 2,500 ml", "Tome dois vírgula quinhentos mililitros"],
  ["es", "hay 1,250 personas", "hay mil doscientos cincuenta personas"],
];

const CORPUS_N_7: Row[] = [
  ["en", "Take 0.250 mg", "Take zero point two five milligrams"],
  ["en", "Take 0.25 mg", "Take zero point two five milligrams"],
  ["en", "Take 0.125 mg", "Take zero point one two five milligrams"],
  ["en", "Take 0.5 mg", "Take zero point five milligrams"],
  ["en", "Take 0.500 mg", "Take zero point five milligrams"],
  ["en", "$0.50", "zero dollars and fifty cents"],
];

const ALL: Array<[string, Row[]]> = [
  ["Clase A", CORPUS_CLASE_A],
  ["Clase B", CORPUS_CLASE_B],
  ["Clase C", CORPUS_CLASE_C],
  ["Clase D", CORPUS_CLASE_D],
  ["Clase E", CORPUS_CLASE_E],
  ["Clase F", CORPUS_CLASE_F],
  ["Clase G", CORPUS_CLASE_G],
  ["Clase H", CORPUS_CLASE_H],
  ["Clase I", CORPUS_CLASE_I],
  ["Clase J", CORPUS_CLASE_J],
  ["N-3", CORPUS_N_3],
  ["N-7", CORPUS_N_7],
];

describe("normalizeForKokoro · el corpus de PREP-VOZ-PC (aceptación: la lectura correcta)", () => {
  for (const [name, corpus] of ALL) {
    describe(name, () => {
      for (const [lang, input, expected] of corpus) {
        it(`${lang} «${input}»`, () => {
          expect(normalizeForKokoro(input, lang)).toBe(expected);
        });
      }
    });
  }

  it("el censo cierra: 155 filas", () => {
    expect(ALL.reduce((n, [, c]) => n + c.length, 0)).toBe(155);
  });

  // §4.1 · El punto numérico no parte la lectura: con la
  // normalización antes de partir, cada fila del corpus (una
  // sola frase de entrada) llega como una sola frase; la
  // única fila sin frase es la de la cadena vacía documentada.
  it("§4.1 · ninguna fila del corpus se parte en dos frases", () => {
    for (const [, corpus] of ALL) {
      for (const [lang, input, expected] of corpus) {
        const parts = splitSentences(normalizeForKokoro(input, lang));
        expect(parts.length, `${lang} «${input}»`).toBe(expected === "" ? 0 : 1);
      }
    }
  });
});

describe("el cableado de speakText (controles propios de PC, §4)", () => {
  function capturingPort() {
    const synthesized: string[] = [];
    const port: TtsEnginePort = {
      synthesize: vi.fn(async (sentence: string) => {
        synthesized.push(sentence);
        return { samples: new Float32Array(4), sampleRate: 24000 };
      }),
      play: vi.fn(async () => {}),
      stopPlayback: vi.fn(() => {}),
    };
    return { port, synthesized };
  }

  // §4.2 · La costura: la frase que sale hacia synthesize es
  // la normalizada, y esa misma frase es la que el puerto de
  // voz instala como systemText para la reserva del sistema
  // (voicePort la toma de la frase que recibe, sin otra
  // pasada): la reserva hereda la lectura de la casa, no el
  // crudo.
  it("§4.2 · la frase que sale hacia la síntesis es la normalizada", async () => {
    const fake = capturingPort();
    setTtsEnginePort(fake.port);
    await speakText("Tome 0,500 mg.", "es");
    setTtsEnginePort(null);
    expect(fake.synthesized).toEqual(["Tome cero coma cinco miligramos."]);
  });

  // §4.3 · El idioma de la capa sale del mapeo: la base del
  // locale de lectura, y un idioma desconocido cae a inglés,
  // como el locale y la voz.
  it("§4.3 · el idioma sale del mapeo y el desconocido cae a inglés", async () => {
    const fake = capturingPort();
    setTtsEnginePort(fake.port);
    await speakText("0,500 mg", "es-MX");
    await speakText("0,500 mg", "pt-BR");
    await speakText("0.500 mg", "fr");
    setTtsEnginePort(null);
    expect(fake.synthesized).toEqual([
      "cero coma cinco miligramos",
      "zero vírgula quinhentos miligramas",
      "zero point five milligrams",
    ]);
  });

  // §4.4 · El tope de 2.000 es por frase: un texto largo se
  // lee entero y la dosis de su última frase llega expandida
  // y completa.
  it("§4.4 · el tope no amputa la dosis de la última frase", async () => {
    const fake = capturingPort();
    setTtsEnginePort(fake.port);
    const filler = "El parte de hoy no trae novedades. ".repeat(90);
    await speakText(`${filler}La dosis es 0,500 mg.`, "es");
    setTtsEnginePort(null);
    expect(fake.synthesized.length).toBe(91);
    expect(fake.synthesized[fake.synthesized.length - 1]).toBe(
      "La dosis es cero coma cinco miligramos.",
    );
  });
});
