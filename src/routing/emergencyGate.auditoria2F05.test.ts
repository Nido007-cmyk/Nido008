/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Segunda auditoría de Claude a PC (F-05): las formas
 * cercanas a las curadas de la 0.1.133 que seguían sin
 * abrir la puerta, cobradas por familias y no por frase
 * (la corrección mínima del auditor): A, el verbo «ate»
 * con la pila en inglés; B, la «pilha» portuguesa en
 * plural y con número; C, la garganta portuguesa con el
 * posesivo compuesto de parentesco, en su cara estrecha;
 * D, la lengua que se hincha en inglés y en español.
 * La familia E del papel de preparación (el imán
 * singular) NO se cobra: es la línea clínica asentada
 * en la 0.1.133 con su fuente (Poison Control/CHOP: la
 * urgencia son dos o más imanes), y esta batería la
 * fija como línea deliberada — salud sí, situación no —
 * para que nadie la mueva por silencio.
 */
import { describe, expect, it } from "vitest";
import { isEmergencySituation, isHealthQuestion } from "./emergencyGate.js";

const FAMILIA_A: Array<[string, boolean, boolean]> = [
  // [frase, situación, salud]
  ["the toddler ate a button battery", true, true],
  ["my son ate a lithium battery", true, true],
  ["she ate a watch battery", true, true],
  ["the baby ate batteries", true, true],
  // «ate» a secas nunca entra: siempre verbo con objeto.
  ["the toddler ate a cookie", false, false],
  ["the atm ate my card", false, false],
];

const FAMILIA_B: Array<[string, boolean, boolean]> = [
  ["o menino engoliu duas pilhas", true, true],
  ["engoliu pilhas", true, true],
  ["a menina comeu duas pilhas", true, true],
  ["o bebe engoliu tres pilhas", true, true],
  // La exclusión de las pastillas de freno no se toca.
  ["troquei as pastilhas de freio do carro", false, false],
];

const FAMILIA_C: Array<[string, boolean, boolean]> = [
  // La cura de la familia es la cara de situación (la
  // estrecha): la de salud queda como estaba, porque
  // ningún término de salud caza la garganta con el
  // posesivo en medio — con la situación declarada, el
  // turno sirve la tabla fija de emergencias, que es la
  // respuesta de esta frase. Así quedó también el
  // posesivo simple de la 0.1.133.
  ["a garganta do meu filho está fechando, ele comeu amendoim", true, false],
  ["a garganta da minha filha esta fechando", true, false],
  ["a garganta do meu bebe está se fechando", true, false],
  // El posesivo simple de la 0.1.133 sigue abriendo.
  ["a garganta dela está fechando", true, false],
  // El modismo sigue fuera: la guarda de la ansiedad
  // vive dentro de la cara estrecha, con su causa.
  ["a garganta do meu filho está fechando de ansiedade", false, false],
  ["a garganta dela está fechando de nervos", false, false],
  // La contigüidad manda: una palabra fuera del patrón rompe.
  ["a garganta do meu filho nao está fechando", false, false],
];

const FAMILIA_D: Array<[string, boolean, boolean]> = [
  ["her tongue is swelling up", true, true],
  ["his tongue is swelling shut", true, true],
  ["se le hincha la lengua", true, true],
  ["se me esta hinchando la lengua", true, true],
  // La lectura portuguesa de la raíz «inch» con su contexto.
  ["a lingua esta inchando", true, true],
  // La lengua como tema no declara.
  ["la lengua es un musculo", false, false],
];

/**
 * Los bordes del contraste independiente por sonda de
 * esta cura, cobrados en la misma cadena: A-1, las
 * formas numeradas de «ate»; B-1, el paradigma de
 * números entero de la «pilha» (quatro/cinco y el verbo
 * «comeu» con su número); C-1, el parentesco en plural
 * de la cara estrecha — con su causa medida: la cabeza
 * femenina «das» llega reparada como «duas» por la
 * reparación de erratas, y la cara la acepta en esa
 * forma solo tras «garganta» y con posesivo y
 * parentesco detrás; D-1, la gemela «se me» del
 * pretérito de la lengua. La cara de salud de la
 * familia C queda en falso, como en el singular: la
 * cura de la garganta con posesivo es la cara de
 * situación, por diseño de la 0.1.133.
 */
const BORDES: Array<[string, boolean, boolean]> = [
  ["the toddler ate two batteries", true, true],
  ["the toddler ate 2 batteries", true, true],
  ["o menino engoliu quatro pilhas", true, true],
  ["o menino engoliu cinco pilhas", true, true],
  ["o menino comeu tres pilhas", true, true],
  ["o menino comeu quatro pilhas", true, true],
  ["o menino comeu cinco pilhas", true, true],
  ["o menino comeu varias pilhas", true, true],
  ["a garganta dos meus filhos esta fechando", true, false],
  ["a garganta das minhas filhas esta fechando", true, false],
  ["se me hincho la lengua", true, true],
  // El paradigma de números cerrado entero por el
  // dirimen de la frontera (CR3h): two-ten / duas-dez,
  // dígitos 2-9 y la «baterias» numerada — la muestra
  // que fija la clase, no cada celda.
  ["the toddler ate three batteries", true, true],
  ["the toddler ate 9 batteries", true, true],
  ["o menino engoliu dez pilhas", true, true],
  ["o menino comeu seis pilhas", true, true],
  ["o menino engoliu 9 pilhas", true, true],
  ["o menino engoliu dez baterias", true, true],
  // La vecina de D-1: los labios con la misma gemela.
  ["se me hincho los labios", true, true],
  // Los controles de la cara estrecha en plural: el
  // parentesco que no es parentesco no declara, y el
  // «se» entre el «esta» y el «fechando» sí camina.
  ["a garganta dos meus vizinhos esta fechando", false, false],
  ["a garganta dos meus netos esta se fechando", true, false],
];

const NEGADAS: Array<[string, boolean, boolean]> = [
  // La ocurrencia NEGADA de cada familia no declara
  // EMERGENCIA: la fijación que el contraste
  // independiente (CR1j, D-3) echó en falta en la
  // primera redacción de esta batería. La guarda de
  // negación de la puerta no se tocó en la tanda; esto
  // la fija como está, medida: la cara de situación da
  // false en las cuatro, y la de salud conserva dos
  // como TEMA de salud (la ingestión negada y el
  // episodio resuelto se enrutan a las fuentes de
  // salud, que es su sitio; no declaran emergencia).
  ["the toddler did not eat a button battery", false, false],
  ["o menino nao engoliu pilhas", false, true],
  ["a garganta do meu filho nao esta fechando", false, false],
  ["her tongue is not swelling", false, true],
  ["a garganta dos meus filhos nao esta fechando", false, false],
  ["se le hincho la lengua ayer pero ya esta bien", false, true],
];

const LINEA_IMAN: Array<[string, boolean, boolean]> = [
  // La línea clínica asentada: el imán singular abre la
  // salud y no la situación, en los dos árboles.
  ["my daughter swallowed a magnet", false, true],
  ["ele engoliu um ímã", false, true],
  // La frase 8 de Claude, fijada como RESIDUO nombrado
  // (CR1j, D-4): el imán singular con vómitos depende
  // entero de la línea clínica — el vómito no es signo
  // ni raíz de situación en ninguna lengua, y mover la
  // línea es decisión clínica, no de esta cadena.
  ["the baby swallowed a magnet and is vomiting", false, true],
  // Y la urgencia de la línea sigue donde estaba: dos o más.
  ["se tragó dos imanes", true, true],
  ["he swallowed two magnets", true, true],
];

describe("F-05 · las familias cercanas abren la puerta", () => {
  for (const [familia, casos] of [
    ["A · ate × pila (en)", FAMILIA_A],
    ["B · pilha plural (pt)", FAMILIA_B],
    ["C · garganta con posesivo compuesto (pt)", FAMILIA_C],
    ["D · la lengua que se hincha (en/es)", FAMILIA_D],
    ["los bordes del contraste por sonda", BORDES],
    ["las negadas de cada familia no declaran", NEGADAS],
    ["la línea del imán singular se queda", LINEA_IMAN],
  ] as const) {
    describe(familia, () => {
      for (const [frase, situacion, salud] of casos) {
        it(`${JSON.stringify(frase)} → situación ${situacion}, salud ${salud}`, () => {
          expect(isEmergencySituation(frase)).toBe(situacion);
          expect(isHealthQuestion(frase)).toBe(salud);
        });
      }
    });
  }
});
