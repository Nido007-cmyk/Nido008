/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Del texto de una respuesta al texto que se pronuncia: cifras, horas,
 * porcentajes, monedas, unidades, abreviaturas y siglas pasan a
 * palabras en el idioma de la lectura. Kokoro solo recibe fonemas, así
 * que lo que no se escribe aquí con letras no se oiría.
 */

import { cardinal, digitByDigit, englishYear, ordinal, type KokoroLang } from "./numbers.js";

/**
 * Números que se dicen cifra a cifra siempre: los de emergencia. Una
 * guía de primeros auxilios que dijera «novecientos once» no serviría.
 */
export const DIGIT_BY_DIGIT_NUMBERS: readonly string[] = ["911", "112", "999", "190", "192", "193", "199", "000"];

const WORDS: Record<KokoroLang, Record<string, string>> = {
  es: {
    percent: "por ciento", point: "punto", comma: "coma", minus: "menos", plus: "más", equals: "igual a",
    and: "y", degrees: "grados", at: "arroba", slash: "entre", oclock: "en punto", hours: "",
  },
  en: {
    percent: "percent", point: "point", comma: "point", minus: "minus", plus: "plus", equals: "equals",
    and: "and", degrees: "degrees", at: "at", slash: "over", oclock: "o'clock", hours: "",
  },
  pt: {
    percent: "por cento", point: "ponto", comma: "vírgula", minus: "menos", plus: "mais", equals: "igual a",
    and: "e", degrees: "graus", at: "arroba", slash: "sobre", oclock: "em ponto", hours: "",
  },
};

const UNITS: Record<KokoroLang, Record<string, [string, string]>> = {
  es: {
    km: ["kilómetro", "kilómetros"], kg: ["kilo", "kilos"], mg: ["miligramo", "miligramos"],
    ml: ["mililitro", "mililitros"], cm: ["centímetro", "centímetros"], mm: ["milímetro", "milímetros"],
    "°C": ["grado centígrado", "grados centígrados"], "°F": ["grado Fahrenheit", "grados Fahrenheit"],
    "°": ["grado", "grados"], "€": ["euro", "euros"], "R$": ["real", "reales"], "US$": ["dólar", "dólares"],
    $: ["peso", "pesos"],
    // Clase H de la tanda V: las unidades que la tabla no
    // tenía llegaban como letras sueltas a Kokoro.
    g: ["gramo", "gramos"], L: ["litro", "litros"], m: ["metro", "metros"], h: ["hora", "horas"],
    min: ["minuto", "minutos"], mcg: ["microgramo", "microgramos"],
    UI: ["unidad internacional", "unidades internacionales"],
    mmHg: ["milímetros de mercurio", "milímetros de mercurio"],
    lpm: ["latidos por minuto", "latidos por minuto"], ppm: ["partes por millón", "partes por millón"],
  },
  en: {
    km: ["kilometer", "kilometers"], kg: ["kilogram", "kilograms"], mg: ["milligram", "milligrams"],
    ml: ["milliliter", "milliliters"], cm: ["centimeter", "centimeters"], mm: ["millimeter", "millimeters"],
    "°C": ["degree Celsius", "degrees Celsius"], "°F": ["degree Fahrenheit", "degrees Fahrenheit"],
    "°": ["degree", "degrees"], "€": ["euro", "euros"], "R$": ["real", "reais"], "US$": ["dollar", "dollars"],
    $: ["dollar", "dollars"],
    g: ["gram", "grams"], L: ["liter", "liters"], m: ["meter", "meters"], h: ["hour", "hours"],
    min: ["minute", "minutes"], mcg: ["microgram", "micrograms"],
    IU: ["international unit", "international units"], UI: ["international unit", "international units"],
    mmHg: ["millimeters of mercury", "millimeters of mercury"],
    lpm: ["beats per minute", "beats per minute"], ppm: ["parts per million", "parts per million"],
  },
  pt: {
    km: ["quilômetro", "quilômetros"], kg: ["quilo", "quilos"], mg: ["miligrama", "miligramas"],
    ml: ["mililitro", "mililitros"], cm: ["centímetro", "centímetros"], mm: ["milímetro", "milímetros"],
    "°C": ["grau Celsius", "graus Celsius"], "°F": ["grau Fahrenheit", "graus Fahrenheit"],
    "°": ["grau", "graus"], "€": ["euro", "euros"], "R$": ["real", "reais"], "US$": ["dólar", "dólares"],
    $: ["dólar", "dólares"],
    g: ["grama", "gramas"], L: ["litro", "litros"], m: ["metro", "metros"], h: ["hora", "horas"],
    min: ["minuto", "minutos"], mcg: ["micrograma", "microgramas"],
    UI: ["unidade internacional", "unidades internacionais"],
    mmHg: ["milímetros de mercúrio", "milímetros de mercúrio"],
    lpm: ["batimentos por minuto", "batimentos por minuto"], ppm: ["partes por milhão", "partes por milhão"],
  },
};

/**
 * La alternancia de unidades de las pasadas, de la más larga a
 * la más corta entre las que comparten prefijo (mmHg antes que
 * mm, mcg y mg antes que m): la expresión toma la primera que
 * casa en cada posición.
 */
const UNIT_PATTERN = "°C|°F|mmHg|km|kg|mg|mcg|ml|cm|mm|min|lpm|ppm|UI|IU|g|L|m|h|°|€";

/** Unidades de dosis de la regla N-3 (el deletreo seguro de la coma en es). */
const DOSE_UNITS = new Set(["mg", "g", "ml", "mcg", "UI"]);

const ABBREVIATIONS: Record<KokoroLang, Array<[RegExp, string]>> = {
  es: [
    [/\bDra\./g, "doctora"], [/\bDr\./g, "doctor"], [/\bSra\./g, "señora"], [/\bSr\./g, "señor"],
    [/\bUd\./g, "usted"], [/\bUds\./g, "ustedes"], [/\betc\./g, "etcétera"], [/\bp\. ?ej\./g, "por ejemplo"],
    [/\baprox\./g, "aproximadamente"], [/\bEE\. ?UU\./g, "Estados Unidos"], [/\bmin\./g, "minutos"],
  ],
  en: [
    [/\bMrs\./g, "missus"], [/\bMr\./g, "mister"], [/\bMs\./g, "miz"], [/\bDr\./g, "doctor"],
    [/\be\.g\./g, "for example"], [/\bi\.e\./g, "that is"], [/\betc\./g, "et cetera"], [/\bvs\./g, "versus"],
    [/\bapprox\./g, "approximately"], [/\bmin\./g, "minutes"],
  ],
  pt: [
    [/\bSra\./g, "senhora"], [/\bSr\./g, "senhor"], [/\bDra\./g, "doutora"], [/\bDr\./g, "doutor"],
    [/\betc\./g, "etcétera"], [/\bp\. ?ex\./g, "por exemplo"], [/\baprox\./g, "aproximadamente"],
    [/\bmin\./g, "minutos"],
  ],
};

const NUMBER_WORD: Record<KokoroLang, string> = { es: "número", en: "number", pt: "número" };
/** «Capítulo IV»: detrás de estas palabras, las letras son un número y no una vía de inyección. */
const ROMAN_AFTER = /(?<![\p{L}])((?:cap[ií]tulo|tomo|siglo|s[ée]culo|parte|fase|etapa|grado|tipo|chapter|volume|part|phase|stage|grade|type)s?)\s+([IVX]{1,6})(?![\p{L}\d])/giu;
const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10 };
function romanValue(r: string): number | null {
  if (!/^X{0,3}(?:IX|IV|V?I{0,3})$/.test(r) || !r) return null;
  return [...r].reduce((sum, c, i) => sum + (ROMAN[c]! < (ROMAN[r[i + 1]!] ?? 0) ? -ROMAN[c]! : ROMAN[c]!), 0);
}
/** «N.º 7», «c/u», «s/n», «tel.»: lo que se escribe corto y se dice entero. */
function shortForms(text: string, lang: KokoroLang): string {
  let s = text
    .replace(/(?<![\p{L}\d])(?:N\.?\s?[º°]|[Nn]ros?\.|#)\s?(?=\d)/gu, `${NUMBER_WORD[lang]} `)
    // «No. 5» solo tras un nombre («paquete No. 5»): «No. 5 mg es mucho» es un «no» y un punto.
    .replace(/(?<=\p{L}\s)No\.\s?(?=\d+(?:\s*(?:$|[,.;:)])))/gu, `${NUMBER_WORD[lang]} `)
    .replace(ROMAN_AFTER, (m, w: string, r: string) => (r === r.toUpperCase() && romanValue(r) ? `${w} ${romanValue(r)}` : m));
  if (lang === "en") return s.replace(/\b[Tt]el\.\s?(?=[+(\d])/g, "telephone ");
  s = s.replace(/(?<![\p{L}\d])c\/u(?![\p{L}\d])/giu, lang === "es" ? "cada uno" : "cada um").replace(/(?<![\p{L}\d])s\/n(?![\p{L}\d])/giu, lang === "es" ? "sin número" : "sem número");
  return s.replace(/\b([Tt])el\.\s?(?=[+(\d])/g, (_m, c: string) => `${c === "T" ? "Teléfono" : "teléfono"} `.replace("é", lang === "pt" ? "e" : "é")).replace(/\b([Tt])emp\.(?=\s)/g, "$1emperatura");
}

const LETTER_NAMES: Record<"es" | "pt", Record<string, string>> = {
  es: {
    A: "a", B: "be", C: "ce", D: "de", E: "e", F: "efe", G: "ge", H: "hache", I: "i", J: "jota", K: "ka",
    L: "ele", M: "eme", N: "ene", Ñ: "eñe", O: "o", P: "pe", Q: "cu", R: "erre", S: "ese", T: "te", U: "u",
    V: "uve", W: "doble uve", X: "equis", Y: "ye", Z: "zeta",
  },
  pt: {
    A: "á", B: "bê", C: "cê", D: "dê", E: "é", F: "éfe", G: "gê", H: "agá", I: "i", J: "jóta", K: "cá",
    L: "éle", M: "ême", N: "ênne", O: "ó", P: "pê", Q: "quê", R: "érre", S: "ésse", T: "tê", U: "u",
    V: "vê", W: "dáblio", X: "xis", Y: "ípsilon", Z: "zê",
  },
};

/** Siglas que se leen como palabra, no letra a letra. */
const READ_AS_WORD = new Set(["NIDO", "ONU", "OTAN", "UNAM", "FIFA", "NASA", "OVNI", "SIDA", "IVA", "PIN", "UNESCO", "UNICEF", "COVID", "LED", "WIFI"]);
/** Siglas con vocales que de todos modos se deletrean. */
const SPELLED = new Set(["OMS", "DNI", "USB", "IA", "UCI", "UE", "EUA", "ADN", "ARN", "IMSS", "SUS", "OEA", "AI", "OK", "IM", "IV"]);

function spell(word: string, lang: KokoroLang): string {
  if (lang === "en") return [...word].join(" ");
  const names = LETTER_NAMES[lang];
  return [...word].map((c) => names[c] ?? c).join(" ");
}

/** ¿Es una sigla que se dice letra a letra? (mayúsculas, 2–5 letras). */
function isSpelledAcronym(word: string): boolean {
  if (!/^[A-ZÑ]{2,5}$/.test(word)) return false;
  if (READ_AS_WORD.has(word)) return false;
  if (SPELLED.has(word)) return true;
  return !/[AEIOU]/.test(word);
}

/**
 * Las palabras de la fracción decimal, por idioma.
 * En es/pt manda la regla de §3.3 de la #614: con tres dígitos,
 * cardinal de la fracción (en pt entera, por milésimas; en es
 * por su valor, sin los ceros finales), y con uno o dos, el
 * cardinal si no empieza por cero. En en manda N-7 (dirimida
 * en VERIF-N-CLAUDE): la fracción se lee SIEMPRE cifra a
 * cifra, sin los ceros finales (0.250 → «two five»; 0.500 →
 * «five»), porque «twenty-five» por un cuarto de miligramo es
 * la confusión que la regla viene a cerrar. El dinero no pasa
 * por aquí: readMoney lee sus centavos con cardinal directo.
 */
function fractionWords(frac: string, lang: KokoroLang): string {
  if (lang === "en") {
    const trimmed = frac.replace(/0+$/, "");
    return digitByDigit(trimmed === "" ? frac : trimmed, lang);
  }
  if (frac.length === 3 && lang === "pt") {
    return cardinal(Number(frac), lang);
  }
  if (frac.length === 3) {
    const trimmed = frac.replace(/0+$/, "");
    return trimmed !== "" && !trimmed.startsWith("0") ? cardinal(Number(trimmed), lang) : digitByDigit(frac, lang);
  }
  return frac.length <= 2 && !frac.startsWith("0") ? cardinal(Number(frac), lang) : digitByDigit(frac, lang);
}

/** Lee un número escrito con su separador de miles y decimales. */
function readNumber(raw: string, lang: KokoroLang): string {
  const words = WORDS[lang];
  // Miles con decimal, por idioma (clase A de la tanda V):
  // «1.234,56» en es/pt (punto de miles, coma decimal) y
  // «1,234.56» en en (coma de miles, punto decimal), ANTES de
  // la rama decimal, que si no se traga la cifra entera como
  // un solo cardinal (×1000 y más). La fracción se lee como en
  // la rama decimal de cada idioma. En es/pt la fracción de
  // esta forma admite uno o dos dígitos: con tres («1.234,567»)
  // la forma es indistinguible de otro grupo de miles con el
  // separador cambiado, y cae a la caída segura de abajo.
  const thousandsDecimal =
    lang === "en"
      ? raw.match(/^(\d{1,3}(?:,\d{3})+)\.(\d+)$/)
      : raw.match(/^(\d{1,3}(?:\.\d{3})+),(\d{1,2})$/);
  if (thousandsDecimal) {
    const intWords = cardinal(Number(thousandsDecimal[1].replace(/[.,]/g, "")), lang);
    const sepWord = lang === "en" ? words.point : words.comma;
    return `${intWords} ${sepWord} ${fractionWords(thousandsDecimal[2], lang)}`;
  }
  // Miles con punto o coma y grupos de tres exactos: 1.000 / 1,000 / 12.500.000
  // Clase B (PREP-VOZ 2026-12-19): un grupo inicial «0» nunca es
  // miles — ningún número de miles empieza por 0 — así que «0,500»
  // no entra en esta rama: es el decimal 0,5. Sin la guarda, la
  // forma estándar de escribir las dosis por debajo de la unidad
  // (0,125 / 0,250 / 0,500 mg) se leía ×1000: «quinientos
  // miligramos» por medio miligramo.
  if (/^\d{1,3}([.,]\d{3})+$/.test(raw) && !/^0[.,]/.test(raw)) {
    // Separadores mezclados que no son la forma de miles con
    // decimal de arriba («1.234,567» en es): la caída segura de
    // la clase J — cifra a cifra, nunca el cardinal de un NaN
    // (que devolvía la cadena vacía y la cifra desaparecía de
    // la lectura en silencio).
    if (raw.includes(".") && raw.includes(",")) {
      return digitByDigit(raw.replace(/[.,]/g, ""), lang);
    }
    const sep = raw.match(/[.,]/)![0];
    // «3,500» en inglés y en México son miles; «3.500» en español y portugués también.
    const n = Number(raw.split(sep).join(""));
    if (raw.split(sep).length > 2 || lang === "en" || sep === "." || lang === "es") return cardinal(n, lang);
  }
  const dec = raw.match(/^(\d+)([.,])(\d+)$/);
  if (dec) {
    const [, int, sep, frac] = dec;
    const sepWord = sep === "." ? words.point : words.comma;
    // Una fracción de solo ceros no añade nada («1,000» en pt
    // es 1: la coma portuguesa es decimal y la fracción vacía
    // de valor no se lee): la lectura es la del entero.
    if (/^0+$/.test(frac)) return readInteger(int, lang);
    return `${readInteger(int, lang)} ${sepWord} ${fractionWords(frac, lang)}`;
  }
  return readInteger(raw.replace(/[.,]/g, ""), lang);
}

function readInteger(digits: string, lang: KokoroLang): string {
  if (DIGIT_BY_DIGIT_NUMBERS.includes(digits)) return digitByDigit(digits, lang);
  // Un cero delante o 7 cifras seguidas o más: un código o un teléfono.
  if ((digits.length > 1 && digits.startsWith("0")) || digits.length >= 7) return digitByDigit(digits, lang);
  return cardinal(Number(digits), lang);
}

function readTime(h: string, m: string, lang: KokoroLang): string {
  const hour = cardinal(Number(h), lang);
  const min = Number(m);
  if (min === 0) return lang === "en" ? `${hour} ${WORDS.en.oclock}` : `${hour} ${WORDS[lang].oclock}`;
  if (lang === "en") return `${hour} ${min < 10 ? `oh ${cardinal(min, "en")}` : cardinal(min, "en")}`;
  return `${hour} ${WORDS[lang].and} ${cardinal(min, lang)}`;
}

const CENTS: Record<KokoroLang, [string, string, string]> = {
  es: ["con", "centavo", "centavos"],
  en: ["and", "cent", "cents"],
  pt: ["e", "centavo", "centavos"],
};

/** «R$ 20,50» → «vinte reais e cinquenta centavos». */
function readMoney(amount: string, cur: string, lang: KokoroLang): string {
  // Los centavos admiten uno o dos dígitos (clase A de la
  // tanda V: «$2.500,5» es dos mil quinientos pesos con
  // cincuenta centavos; la vía vieja exigía dos exactos y la
  // cifra caía a la lectura general). Un dígito son decenas.
  const m = amount.match(/^(\d[\d.,]*?)[.,](\d{1,2})$/);
  if (m && !/^\d{1,3}([.,]\d{3})+$/.test(amount)) {
    const [, int, cents] = m;
    const [joiner, one, many] = CENTS[lang];
    const intWords = `${readNumber(int, lang)} ${unitWord(cur, int, lang)}`;
    const c = cents.length === 1 ? Number(cents) * 10 : Number(cents);
    return c === 0 ? intWords : `${intWords} ${joiner} ${cardinal(c, lang)} ${c === 1 ? one : many}`;
  }
  return `${readNumber(amount, lang)} ${unitWord(cur, amount, lang)}`;
}

function unitWord(unit: string, amount: string, lang: KokoroLang): string {
  const [one, many] = UNITS[lang][unit];
  return amount.trim() === "1" ? one : many;
}

/** La palabra más larga que se lee (la más larga del inglés corriente tiene 45). */
export const MAX_WORD_LETTERS = 48;
const LONG_WORD = new RegExp(`[\\p{L}\\p{M}'’]{${MAX_WORD_LETTERS + 1},}`, "gu");

const MONTHS: Record<KokoroLang, string[]> = {
  es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  pt: ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"],
};

/**
 * Una fecha en palabras, o null si la forma no es una fecha
 * (mes fuera de 1–12 o día fuera de 1–31: la forma queda como
 * estaba y la juzgan las pasadas de siempre). En es/pt el orden
 * es día, mes, año; en en, mes, día con su ordinal, año por
 * pares.
 */
function readDate(day: string, month: string, year: string, lang: KokoroLang): string | null {
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  if (lang === "en") return `${MONTHS.en[m - 1]} ${ordinal(d, "en")}, ${englishYear(y) ?? cardinal(y, "en")}`;
  return `${cardinal(d, lang)} de ${MONTHS[lang][m - 1]} de ${cardinal(y, lang)}`;
}

/** Las fracciones comunes con nombre propio (clase E). */
const NAMED_FRACTIONS: Record<KokoroLang, Record<string, string>> = {
  es: { "1/2": "medio", "1/4": "un cuarto", "3/4": "tres cuartos", "2/3": "dos tercios" },
  en: { "1/2": "one half", "1/4": "one quarter", "3/4": "three quarters", "2/3": "two thirds" },
  pt: { "1/2": "meio", "1/4": "um quarto", "3/4": "três quartos", "2/3": "dois terços" },
};

/**
 * La pareja de tensión arterial (clase E): dos cifras de 2–3
 * dígitos con barra se leen como pareja clínica, sin la
 * palabra de división: en es con pausa, en pt con «por» y en
 * en con «over», que es el registro clínico de cada idioma.
 */
function readBloodPressure(a: string, b: string, lang: KokoroLang): string {
  const wa = cardinal(Number(a), lang);
  const wb = cardinal(Number(b), lang);
  if (lang === "es") return `${wa}, ${wb}`;
  if (lang === "pt") return `${wa} por ${wb}`;
  return `${wa} over ${wb}`;
}

/** El «por» de las unidades compuestas (clase H), por unidad e idioma. */
const PER_UNIT: Record<KokoroLang, Record<string, string>> = {
  es: { kg: "por kilo", ml: "por mililitro" },
  en: { kg: "per kilogram", ml: "per milliliter" },
  pt: { kg: "por quilo", ml: "por mililitro" },
};

/**
 * Una cifra con su unidad, en palabras. En es la cifra se
 * apocopa ante la unidad («un miligramo», «veintiún kilos»,
 * como se dice) y ante «unidades» las centenas van en
 * femenino («quinientas unidades internacionales»).
 */
function expandWithUnit(amount: string, unit: string, lang: KokoroLang): string {
  let num = readNumber(amount, lang);
  if (lang === "es") {
    num = num.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un");
    if (unit === "UI") {
      num = num
        .replace(/\b(doscientos|trescientos|cuatrocientos|quinientos|seiscientos|setecientos|ochocientos|novecientos)\b/g, (w) => w.replace(/os$/, "as"))
        .replace(/\bun$/, "una");
    }
  }
  return `${num} ${unitWord(unit, amount, lang)}`;
}

/** VO-1 (auditoría 2026-12-29): «1980s» son los años ochenta, no «1980 seconds». */
function decadesToWords(text: string, lang: KokoroLang): string {
  if (lang !== "en") {
    return text.replace(/(?<=(?:^|[^\p{L}])(?:los|años|as|os|anos|década de(?: los)?)\s)((?:1[1-9]|20)?\d0)['’]?s(?![\p{L}\d])/giu, "$1");
  }
  const plural = (w: string) => (/y$/.test(w) ? w.replace(/y$/, "ies") : `${w}s`);
  return text
    .replace(/(?<![\d.,$])((?:1[1-9]|20)\d0)['’]?s(?![\p{L}\d])/gu, (_m, y: string) => plural(englishYear(Number(y)) ?? cardinal(Number(y), "en")))
    .replace(/(?:(\bthe\s+)|(?<![\p{L}\d])['’])([2-9]0)['’]?s(?![\p{L}\d])/giu, (_m, the: string | undefined, y: string) => `${the ?? ""}${plural(cardinal(Number(y), "en"))}`);
}

const VERSION_WORD: Record<KokoroLang, string> = { es: "versión", en: "version", pt: "versão" };
/** VO-4: «v0.1.160» es una versión, no «cero, mil ciento sesenta». */
function versionsToWords(text: string, lang: KokoroLang): string {
  return text.replace(/(?<![\p{L}\d.,])v\.?\s?(\d{1,5}(?:\.\d{1,5}){1,4})(?![\d\p{L}])(?!\.\d)/giu, (_m, v: string, at: number, all: string) =>
    `${/vers(?:i[óo]n|[ãa]o)\s$/iu.test(all.slice(Math.max(0, at - 9), at)) ? "" : `${VERSION_WORD[lang]} `}${v.split(".").map((g) => cardinal(Number(g), lang)).join(` ${WORDS[lang].point} `)}`,
  );
}

const POWER_WORD: Record<KokoroLang, string> = { es: "elevado a", en: "to the power of", pt: "elevado a" };
const SUPERSCRIPT = "⁰¹²³⁴⁵⁶⁷⁸⁹";
/** VO-3: «10^6» y «10⁶» son una potencia, no «diez seis». */
function powersToWords(text: string, lang: KokoroLang): string {
  const say = (exp: string, neg: boolean) => ` ${POWER_WORD[lang]} ${neg ? `${WORDS[lang].minus} ` : ""}${cardinal(Number(exp), lang)} `;
  return text
    .replace(/(?<=[\d\p{L})])\s?\^\s?[({]?([-−+]?)(\d{1,3})[)}]?(?!\d)/gu, (_m, sign: string, exp: string) => say(exp, sign === "-" || sign === "−"))
    .replace(/(?<=\d)(⁻?)([⁰¹²³⁴⁵⁶⁷⁸⁹]{1,3})/gu, (_m, neg: string, exp: string) => say([...exp].map((c) => SUPERSCRIPT.indexOf(c)).join(""), neg !== ""));
}

/** Los códigos de moneda que se escriben junto a la cifra: [singular, plural]. */
const CURRENCY_CODES: Record<KokoroLang, Record<string, [string, string]>> = {
  es: { USD: ["dólar", "dólares"], EUR: ["euro", "euros"], MXN: ["peso mexicano", "pesos mexicanos"], COP: ["peso colombiano", "pesos colombianos"], ARS: ["peso argentino", "pesos argentinos"], CLP: ["peso chileno", "pesos chilenos"], CUP: ["peso cubano", "pesos cubanos"], BRL: ["real", "reales"], CAD: ["dólar canadiense", "dólares canadienses"] },
  en: { USD: ["US dollar", "US dollars"], EUR: ["euro", "euros"], MXN: ["Mexican peso", "Mexican pesos"], COP: ["Colombian peso", "Colombian pesos"], ARS: ["Argentine peso", "Argentine pesos"], CLP: ["Chilean peso", "Chilean pesos"], CUP: ["Cuban peso", "Cuban pesos"], BRL: ["Brazilian real", "Brazilian reais"], CAD: ["Canadian dollar", "Canadian dollars"] },
  pt: { USD: ["dólar", "dólares"], EUR: ["euro", "euros"], MXN: ["peso mexicano", "pesos mexicanos"], COP: ["peso colombiano", "pesos colombianos"], ARS: ["peso argentino", "pesos argentinos"], CLP: ["peso chileno", "pesos chilenos"], CUP: ["peso cubano", "pesos cubanos"], BRL: ["real", "reais"], CAD: ["dólar canadense", "dólares canadenses"] },
};
const CODES = "USD|EUR|MXN|COP|ARS|CLP|CUP|BRL|CAD";
const AMOUNT = "\\d[\\d.,]{0,20}\\d|\\d";
const CODE_AFTER = new RegExp(`(?<![\\p{L}\\d.,$€])(?:US\\$|R\\$|\\$|€)?\\s?(${AMOUNT})\\s?(${CODES})(?![\\p{L}\\d])`, "gu");
const CODE_BEFORE = new RegExp(`(?<![\\p{L}\\d])(${CODES})\\s?\\$?\\s?(${AMOUNT})(?![\\d%])`, "gu");
const SIGN_AND_WORD = new RegExp(`(?<![\\p{L}\\d.,])(?:US\\$|\\$|€)\\s?(?=(?:${AMOUNT})\\s(?:d[óo]lar(?:es)?|dollars?|pesos?|euros?|cents?|centavos?)(?!\\p{L}))`, "giu");
/** «uno» delante de un nombre: «veintiún dólares», «un peso». */
const masculine = (w: string, lang: KokoroLang): string =>
  lang === "es" ? w.replace(/veintiuno$/, "veintiún").replace(/uno$/, "un") : w;
/** VO-2: «$350 USD» son dólares, no «pesos USD»; y «$350 dólares» no lo dice dos veces. */
function currencyCodesToWords(text: string, lang: KokoroLang): string {
  const say = (amount: string, code: string) => {
    const [one, many] = CURRENCY_CODES[lang][code];
    const m = /^(\d[\d.,]*?)[.,](\d{2})$/.exec(amount);
    const whole = m && !/^\d{1,3}([.,]\d{3})+$/.test(amount) ? m[1] : amount;
    const cents = m && whole !== amount ? Number(m[2]) : 0;
    const [joiner, cent, centMany] = CENTS[lang];
    return ` ${masculine(readNumber(whole, lang), lang)} ${whole === "1" ? one : many}${cents ? ` ${joiner} ${masculine(cardinal(cents, lang), lang)} ${cents === 1 ? cent : centMany}` : ""} `;
  };
  return text
    .replace(SIGN_AND_WORD, "")
    .replace(CODE_AFTER, (_m, amount: string, code: string) => say(amount, code))
    .replace(CODE_BEFORE, (_m, code: string, amount: string) => say(amount, code));
}

/**
 * Pasa a palabras todo lo que no lo es. Devuelve texto con letras,
 * espacios y la puntuación que marca las pausas.
 *
 * El orden de las pasadas es parte de la cura de la tanda V:
 * cada pasada con contexto (fechas, tensión, rangos, el signo)
 * corre ANTES de la pasada que se comería su contexto (la
 * barra, los teléfonos, las unidades), y la letra de cada
 * orden está en su pasada.
 */
export function normalizeForKokoro(text: string, lang: KokoroLang): string {
  let s = text;
  for (const [re, w] of ABBREVIATIONS[lang]) s = s.replace(re, w);
  s = shortForms(s, lang);
  // Auditoría del móvil, 2026-12-29 (VO-1 a VO-4), antes que los códigos.
  s = decadesToWords(s, lang);
  s = versionsToWords(s, lang);
  s = powersToWords(s, lang);
  s = currencyCodesToWords(s, lang);
  const words = WORDS[lang];

  // Tokens alfanuméricos (clase J): la letra y la cifra no se
  // pegan. «B12» es el nombre de la letra y la cifra («be
  // doce»); un token mixto con minúscula o con letra tras la
  // cifra («H2O», «SpO2») se deletrea entero, dígito incluido;
  // y el guion entre letra y cifra se abre («COVID-19» pasa a
  // «COVID 19», que la pasada de cifras lee después).
  s = s.replace(/\b([A-ZÑ])(\d{1,3})\b/g, (_m, letter: string, digits: string) => `${spell(letter, lang)} ${cardinal(Number(digits), lang)}`);
  s = s.replace(/\b[A-Za-zÑñ0-9]{2,}\b/g, (tok) => {
    if (!/\d/.test(tok)) return tok;
    if (!/[a-zñ]/.test(tok) && !/\d[A-Za-zÑñ]/.test(tok)) return tok;
    return [...tok].map((c) => (/\d/.test(c) ? digitByDigit(c, lang) : spell(c.toUpperCase(), lang))).join(" ");
  });
  s = s.replace(/([A-Za-zÑñ])-(\d)/g, "$1 $2");

  // Fechas (clase F), antes que la barra, que los teléfonos
  // con guiones y que la pareja de tensión: d/m/aaaa en es/pt,
  // m/d/aaaa en en, y la ISO aaaa-mm-dd en los tres idiomas.
  s = s.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y: string, mo: string, d: string) => readDate(d, mo, y, lang) ?? m);
  s = s.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (m, a: string, b: string, y: string) =>
    lang === "en" ? (readDate(b, a, y, lang) ?? m) : (readDate(a, b, y, lang) ?? m),
  );

  // Monedas antes de la cifra: $100, US$ 5, R$ 20,50, €10.
  s = s.replace(/(US\$|R\$|\$|€)\s?(\d[\d.,]*\d|\d)/g, (_m, cur: string, amount: string) => ` ${readMoney(amount, cur, lang)} `);

  // El signo menos se resuelve ANTES de la pasada de unidades
  // (clase G): si no, la unidad consume la cifra y el signo
  // queda como puntuación literal que Kokoro no pronuncia.
  s = s.replace(/(^|[\s(])[-−](\d)/g, `$1${words.minus} $2`);

  // Fracciones con nombre y pareja de tensión (clase E),
  // antes que la pasada de la barra: la pareja clínica no
  // lleva la palabra de división, y puede cerrar con mmHg.
  s = s.replace(/\b(1\/2|1\/4|3\/4|2\/3)\b/g, (m) => NAMED_FRACTIONS[lang][m]);
  s = s.replace(/\b(\d{2,3})\/(\d{2,3})\b(\s?mmHg)?/g, (_m, a: string, b: string, mm: string | undefined) =>
    ` ${readBloodPressure(a, b, lang)}${mm ? ` ${unitWord("mmHg", "2", lang)}` : ""} `,
  );

  // Unidades compuestas con barra (clase H), antes que las
  // sueltas: «10 mg/kg» es «diez miligramos por kilo», no
  // «diez miligramos kg»; y la dosis de cada 24 h se nombra
  // como lo que es, la del día.
  s = s.replace(new RegExp(`(?<![\\d.,])(\\d[\\d.,]*\\d|\\d)\\s?(mg|ml|g|kg)\\/24\\s?h\\b`, "g"), (_m, amount: string, unit: string) =>
    ` ${expandWithUnit(amount, unit, lang)} ${lang === "es" ? "al día" : lang === "en" ? "per day" : "por dia"} `,
  );
  s = s.replace(new RegExp(`(?<![\\d.,])(\\d[\\d.,]*\\d|\\d)\\s?(mg|ml|g|kg)\\/(kg|ml)(?![\\p{L}])`, "gu"), (_m, amount: string, unit: string, per: string) =>
    ` ${expandWithUnit(amount, unit, lang)} ${PER_UNIT[lang][per]} `,
  );

  // Teléfonos con guiones o espacios: 555-123-4567 → cifra a
  // cifra. Tras las fechas: su patrón ya no puede capturar la
  // forma ISO, que era su captura medida en la clase F.
  s = s.replace(/\b\d{2,4}(?:[- ]\d{2,4}){2,}\b/g, (m) => digitByDigit(m, lang));

  // «1-0-1» no es un rango (clase D): es un esquema de tomas
  // (mañana, mediodía, noche) y se lee con pausas. Se protege
  // antes de la pasada de rangos para que no salga convertido
  // en «uno a cero a uno».
  s = s.replace(/\b(\d)-(\d)-(\d)\b/g, (_m, a: string, b: string, c: string) =>
    `${digitByDigit(a, lang)}, ${digitByDigit(b, lang)}, ${digitByDigit(c, lang)}`,
  );

  // Rangos (clase D), ANTES que la pasada de unidades y con la
  // unidad que los cierra leída en la misma pasada: si la
  // unidad corre primero, se come el extremo derecho y el
  // guion llega literal a Kokoro («cinco- diez miligramos»).
  s = s.replace(
    new RegExp(`(?<![\\d.,])(\\d[\\d.,]*\\d|\\d)\\s*-\\s*(\\d[\\d.,]*\\d|\\d)(?:\\s?(${UNIT_PATTERN})(?![\\p{L}]))?`, "gu"),
    (_m, a: string, b: string, unit: string | undefined) =>
      ` ${readNumber(a, lang)} ${lang === "en" ? "to" : "a"} ${unit ? expandWithUnit(b, unit, lang) : readNumber(b, lang)} `,
  );

  // Unidades tras la cifra: 5 km, 37,5 °C, 20%.
  // «(?<![\d.,])»: la cifra empieza donde empieza el número. Sin eso, una
  // tira larga de cifras se recorre desde cada posición (coste cuadrático:
  // 4.000 cifras pasaban del segundo en Hermes).
  s = s.replace(new RegExp(`(?<![\\d.,])(\\d[\\d.,]*\\d|\\d)\\s?(${UNIT_PATTERN})(?![\\p{L}])`, "gu"), (_m, amount: string, unit: string) => {
    // N-3 (solo es, acotada a la forma de la dirimación): la
    // coma de dosis «d,ddd» ante unidad de dosis se deletrea
    // entera («uno coma dos cinco cero miligramos»), porque
    // el deletreo suena igual bajo las dos convenciones de la
    // coma y nadie oye una dosis mil veces mayor. Fuera
    // quedan el punto («1.250 mg» es miles en las dos
    // convenciones), el grupo inicial «0» (la clase B, ya
    // curada) y el pt entero (su coma ya es decimal aquí).
    if (lang === "es" && DOSE_UNITS.has(unit)) {
      const dose = amount.match(/^([1-9]),(\d{3})$/);
      if (dose) return ` ${digitByDigit(dose[1], lang)} coma ${digitByDigit(dose[2], lang)} ${unitWord(unit, "2", lang)} `;
    }
    return ` ${expandWithUnit(amount, unit, lang)} `;
  });
  s = s.replace(/(?<![\d.,])(\d[\d.,]*\d|\d)\s?%/g, (_m, amount: string) => ` ${readNumber(amount, lang)} ${words.percent} `);
  // Horas: 10:30, 7:05. En inglés, «3:45 pm» o «7 a.m.»: las letras se
  // deletrean («pee em»), no se leen como la palabra «pm».
  if (lang === "en") {
    s = s.replace(/(\d)\s?([ap])\.?\s?m\.?(?=[\s,;:!?)]|$)/gi, (_m, d: string, ap: string) =>
      `${d} ${ap.toLowerCase() === "a" ? "ay" : "pee"} em`,
    );
  }
  // Las 24:00 en punto (frontera de la clase I, declarada):
  // la expresión de horas llega a 23 y las dejaba al crudo
  // («veinticuatro:cero cero»); se leen como la hora en punto
  // que son.
  s = s.replace(/\b24:00\b/g, () => readTime("24", "00", lang));
  s = s.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (_m, h: string, m: string) => readTime(h, m, lang));
  // Ordinales: 1.º 2ª 3er 1st 2nd.
  if (lang === "en") {
    s = s.replace(/\b(\d+)(st|nd|rd|th)\b/gi, (_m, n: string) => ordinal(Number(n), "en"));
  } else {
    s = s.replace(/\b(\d+)\.?(º|°|ª|o|a)(?![\p{L}\d])/gu, (_m, n: string, mark: string) =>
      ordinal(Number(n), lang, mark === "ª" || mark === "a"),
    );
    s = s.replace(/\b(\d+)(er|ra|ro)\b/g, (_m, n: string, suf: string) => ordinal(Number(n), lang, suf === "ra"));
  }
  // Signos entre cifras.
  s = s.replace(/(\d)\s?\+\s?(\d)/g, `$1 ${words.plus} $2`);
  s = s.replace(/(\d)\s?=\s?(\d)/g, `$1 ${words.equals} $2`);
  s = s.replace(/(\d)\s?\/\s?(\d)/g, `$1 ${words.slash} $2`);
  s = s.replace(/(^|[\s(])[-−](\d)/g, `$1${words.minus} $2`);
  s = s.replace(/(\d)\s?-\s?(\d)/g, `$1 ${lang === "en" ? "to" : lang === "es" ? "a" : "a"} $2`);
  // Años en inglés por pares.
  if (lang === "en") {
    s = s.replace(/\b(1[1-9]\d\d|20[1-9]\d)\b(?![.,]\d)/g, (m) => englishYear(Number(m)) ?? m);
  }
  // El resto de cifras.
  s = s.replace(/\d[\d.,]*\d|\d/g, (m) => readNumber(m, lang));
  s = s.replace(/&/g, ` ${words.and} `);
  s = s.replace(/@/g, ` ${words.at} `);
  // Siglas.
  s = s.replace(/\b[A-ZÑ]{2,5}\b/g, (w) => (isSpelledAcronym(w) ? spell(w, lang) : w));
  // Lo que no es letra ni pausa se vuelve espacio.
  s = s.replace(/[–—]/g, ", ");
  s = s.replace(/\.{3}/g, "…");
  s = s.replace(/[^\p{L}\p{M}'’\s.,;:!?¿¡…"()-]/gu, " ");
  // Ninguna palabra de verdad pasa de MAX_WORD_LETTERS letras; una tira
  // así no se puede pronunciar y, en inglés, su coste crece con el
  // cuadrado del largo (4.000 letras: segundos con el teléfono parado).
  s = s.replace(LONG_WORD, " ");
  s = s.replace(/\s+/g, " ").trim();
  // Los cambios de arriba van entre espacios; ninguno queda antes de una pausa.
  s = s.replace(/ ([.,;:!?…)])/g, "$1");
  return s;
}
