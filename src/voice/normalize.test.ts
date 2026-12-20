/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La batería de la capa de normalización portada (tanda V,
 * PR-VOZ-PC-1): el corpus entero de PREP-VOZ-PC-19DIC, las
 * 155 filas de las clases A–J más N-3 y N-7. La columna de
 * aceptación de cada fila es la lectura del MÓVIL de hoy,
 * obtenida ejecutando la capa servida del móvil
 * (src/voice/kokoro/normalize.ts en la punta 3a190c08a6)
 * sobre la entrada, no transcrita de los papeles: donde la
 * columna impresa del papel y la capa servida difieren (las
 * dos filas pt de la clase C con fracción de tres dígitos,
 * cuya lectura movió la #614 del móvil), manda la capa.
 *
 * Las filas se asientan en dos grupos, como el papel los
 * clasifica: las que el móvil ya lee bien (la clase B
 * entera, los controles de C e I, N-3 en pt y los controles
 * de dinero) quedan en verde con el porte, y las de las
 * clases compartidas (el núcleo de A, C, D, E, F, G, H, J,
 * N-3 en es y N-7 en en) quedan asentadas con la lectura
 * compartida de hoy, documentada fila a fila: la
 * PR-VOZ-PC-2 las mueve a la lectura correcta en los dos
 * repos a la vez, y esta batería es la que lo cobra. La
 * fila es «1.234,567» de la clase J documenta incluso la
 * cadena vacía del móvil: el porte la reproduce tal cual y
 * la regla de «ninguna cifra produce vacío» entra con la
 * cura gemela, no con el porte.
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
  ["es", "Tome 2.500,5 mg", "Tome veinticinco mil cinco miligramos"],
  ["es", "1.234,56", "ciento veintitrés mil cuatrocientos cincuenta y seis"],
  ["en", "Take 1,234.56 mg", "Take one hundred twenty-three thousand four hundred fifty-six milligrams"],
  ["en", "2,500.5", "twenty-five thousand five"],
  ["pt", "Tome 1.250,75 kg", "Tome cento e vinte e cinco mil e setenta e cinco quilos"],
  ["es", "1.234.567,89", "uno dos tres cuatro cinco seis siete ocho nueve"],
  ["es", "$2.500,5", "veinticinco mil cinco pesos"],
  ["es", "€1.234,56", "mil doscientos treinta y cuatro euros con cincuenta y seis centavos"],
  ["en", "US$ 1,234.56", "one thousand two hundred thirty-four dollars and fifty-six cents"],
  ["pt", "R$ 1.234,56", "mil duzentos e trinta e quatro reais e cinquenta e seis centavos"],
];

const CORPUS_CLASE_B: Row[] = [
  ["es", "0,500 mg", "cero coma cinco miligramos"],
  ["es", "0,250 mg", "cero coma veinticinco miligramos"],
  ["es", "0,125 mg", "cero coma ciento veinticinco miligramos"],
  ["en", "0.500 mg", "zero point five milligrams"],
  ["en", "0.125 mg", "zero point one hundred twenty-five milligrams"],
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
  ["pt", "1,000", "um vírgula zero"],
  ["pt", "2,500", "dois vírgula quinhentos"],
  ["es", "1.000.000.000.000", "uno cero cero cero cero cero cero cero cero cero cero cero cero"],
  ["en", "1,000,000,000,000", "one zero zero zero zero zero zero zero zero zero zero zero zero"],
  ["es", "pesa 3,250 kg", "pesa tres mil doscientos cincuenta kilos"],
];

const CORPUS_CLASE_D: Row[] = [
  ["es", "5-10 mg", "cinco- diez miligramos"],
  ["es", "10-20 ml", "diez- veinte mililitros"],
  ["es", "2,5-5 mg", "dos coma cinco- cinco miligramos"],
  ["es", "0,5-1 mg", "cero coma cinco- uno miligramo"],
  ["es", "10 - 20 mg", "diez - veinte miligramos"],
  ["es", "dosis de 5 - 10 mg", "dosis de cinco - diez miligramos"],
  ["en", "5-10 mg", "five- ten milligrams"],
  ["pt", "5-10 mg", "cinco- dez miligramas"],
  ["es", "5 - 10", "cinco a diez"],
  ["es", "cada 4-6 horas", "cada cuatro a seis horas"],
  ["es", "1-0-1", "uno a cero-uno"],
];

const CORPUS_CLASE_E: Row[] = [
  ["es", "1/2 comprimido", "uno entre dos comprimido"],
  ["es", "1/4", "uno entre cuatro"],
  ["es", "3/4", "tres entre cuatro"],
  ["pt", "1/2 comprimido", "um sobre dois comprimido"],
  ["pt", "3/4", "três sobre quatro"],
  ["en", "1/2 tablet", "one over two tablet"],
  ["en", "3/4", "three over four"],
  ["es", "120/80", "ciento veinte entre ochenta"],
  ["pt", "120/80", "cento e vinte sobre oitenta"],
  ["en", "120/80", "one hundred twenty over eighty"],
];

const CORPUS_CLASE_F: Row[] = [
  ["es", "10/5/2026", "diez entre cinco dos mil veintiséis"],
  ["es", "10/05/2026", "diez entre cero cinco entre dos mil veintiséis"],
  ["pt", "10/05/2026", "dez sobre zero cinco sobre dois mil e vinte e seis"],
  ["en", "05/10/2026", "zero five over ten over twenty twenty-six"],
  ["es", "2026-05-10", "dos cero dos seis cero cinco uno cero"],
];

const CORPUS_CLASE_G: Row[] = [
  ["es", "-5 °C", "- cinco grados centígrados"],
  ["pt", "-5 °C", "- cinco graus Celsius"],
  ["en", "-5 °C", "- five degrees Celsius"],
  ["en", "-10 °F", "- ten degrees Fahrenheit"],
  ["en", "-4 °F", "- four degrees Fahrenheit"],
  ["es", "-100 mg", "- cien miligramos"],
  ["es", "-10", "menos diez"],
  ["es", "-0,5", "menos cero coma cinco"],
  ["es", "-2,5", "menos dos coma cinco"],
];

const CORPUS_CLASE_H: Row[] = [
  ["es", "1 g", "uno g"],
  ["en", "1 g", "one g"],
  ["pt", "1 g", "um g"],
  ["es", "2 L", "dos L"],
  ["es", "1,5 L", "uno coma cinco L"],
  ["es", "mide 1,75 m", "mide uno coma setenta y cinco m"],
  ["es", "cada 8 h", "cada ocho h"],
  ["es", "24 h", "veinticuatro h"],
  ["es", "500 mg cada 12 h", "quinientos miligramos cada doce h"],
  ["es", "10 UI", "diez UI"],
  ["es", "insulina 10 UI", "insulina diez UI"],
  ["es", "2.500 UI", "dos mil quinientos UI"],
  ["en", "10 IU of insulin", "ten IU of insulin"],
  ["pt", "10 UI", "dez UI"],
  ["es", "5 mcg", "cinco mcg"],
  ["es", "120/80 mmHg", "ciento veinte entre ochenta mmHg"],
  ["es", "60 lpm", "sesenta lpm"],
  ["es", "120 ppm", "ciento veinte ppm"],
  ["es", "10 mg/kg", "diez miligramos kg"],
  ["es", "5 mg/ml", "cinco miligramos ml"],
  ["es", "30 mg/24 h", "treinta miligramos veinticuatro h"],
  ["es", "30 min", "treinta min"],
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
  ["es", "24:00", "veinticuatro:cero cero"],
];

const CORPUS_CLASE_J: Row[] = [
  ["es", "SpO2 95%", "SpOdos noventa y cinco por ciento"],
  ["es", "H2O", "HdosO"],
  ["es", "vitamina B12", "vitamina Bdoce"],
  ["es", "1.234,567", ""],
  ["en", "1,234.567", "one two three four five six seven"],
  ["es", "COVID-19", "COVID-diecinueve"],
];

const CORPUS_N_3: Row[] = [
  ["es", "Tome 1,250 mg", "Tome mil doscientos cincuenta miligramos"],
  ["es", "Tome 2,500 ml", "Tome dos mil quinientos mililitros"],
  ["es", "Tome 1.250 mg", "Tome mil doscientos cincuenta miligramos"],
  ["es", "Tome 1,250 g", "Tome mil doscientos cincuenta g"],
  ["pt", "Tome 1,250 mg", "Tome um vírgula duzentos e cinquenta miligramas"],
  ["pt", "Tome 2,500 ml", "Tome dois vírgula quinhentos mililitros"],
  ["es", "hay 1,250 personas", "hay mil doscientos cincuenta personas"],
];

const CORPUS_N_7: Row[] = [
  ["en", "Take 0.250 mg", "Take zero point twenty-five milligrams"],
  ["en", "Take 0.25 mg", "Take zero point twenty-five milligrams"],
  ["en", "Take 0.125 mg", "Take zero point one hundred twenty-five milligrams"],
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

describe("normalizeForKokoro · el corpus de PREP-VOZ-PC (aceptación: la lectura del móvil de hoy)", () => {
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
