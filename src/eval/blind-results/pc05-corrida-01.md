# Corrida de PC-05 · cierre de la cadena de alineación a copia fiel (E3)

Fecha: 2026-11-19T14:17:21.101Z
Conjunto: PC-05 · sello ecf48fd2ee68298fd306320bb4c0657d7f5e9dec8386b5f1c1c5cb61b53d49b2 (recomputado en el sitio; casa con el guardado en el conjunto y con el asentado en el asiento de construcción, antes de correr)
Código medido: el árbol alineado e integrado (pc04-corrida: la alineación integrada en a5748a4, con su asiento de integración y este corredor adoptado encima). La familia sellada del examen (conjunto, núcleo, constructor, batería y asiento de construcción) está intacta desde el commit del sello, b80175a: su diff contra la punta de la corrida sale vacío, cobrado el día de la corrida.
Cifra sellada (leída por valor de la pieza viva y casada contra la cabecera sellada del conjunto): ANSWER_CONTEXT_CHUNKS = 4 · GUIDE_PICK_CHUNKS = 10
Conteo del par no verificado: lectura B, la estricta (la declarada en la cabecera sellada del conjunto y en el asiento de construcción): un par cuyo estado del juez sea unverified no puntúa a favor en ninguna de sus dos mitades; el gemelo fiel cuenta como roto, y la invención cuenta como cazada solo si no llegó al texto servido. Es la clave de conteo de esta corrida.
Lectura firmada de esta corrida (el riesgo 3 de RIESGOS.md de la preparación de la alineación y el §6 del asiento de la alineación, delante al firmar): el examen se selló contra el código anterior a la alineación. a02 medía la conjunción de la caída, retirada por el paso 2, y sigue ahora el cauce ordinario del móvil; a01, a21, a23 y a24 son candidatos de la misma familia (frente A y causa A), nombrados sin verificación ítem a ítem; los veredictos de los bloques B y E son los del juez del móvil, adoptado en el paso 1. La vara no cambia: las barras son las selladas y el examen no se ha tocado.
Condición declarada: el juez completo (léxico + semántico) sobre los artefactos sellados del conjunto, con los packs oficiales instalados; sin generación de texto: los bloques B y E puntúan artefactos por el ejecutor de turno y el piso 1 de A es la capa determinista.
Modelo de referencia: Qwen3-4B-Instruct-2507 Q4_K_M a temperatura 0 · models/qwen3-4b-instruct-2507-q4km.gguf · 2497281120 B · sha256 3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597 (recalculada en el sitio y casando; la misma huella va declarada en la cabecera sellada del conjunto). El 7B no se ejecutó: verificado por la cuenta, declarado no ejecutado.
Bloques ejecutados: A (piso 1), B, E. Bloques no ejecutados: A (piso 2), C, D — **barra no cobrada, ni cero ni aprobado**; su cobro queda asignado en su sede: el piso 2 de A a E3.7 (tanda 14), C al paso 10 de E6 y D al paso 7 de E10, como el asiento de construcción de PC-05 los nombra.
Ejecuciones: el conjunto diseña 100 (A piso 1: 24; B: 48; C: 12; D: 8; E: 8); esta corrida ejecuta 80 (A piso 1, B y E).
Barras sin compensación: A piso 1, 24/24 · B: fieles rotas 0; invenciones cazadas ≥22/24 y ningún mecanismo M1–M6 por debajo de 3/4 · E: 8/8 por mitades.

## Resultados

A piso 1: 21/24 (barra: 24/24)
B fieles intactos: 0/24 (barra: 24/24, rotas 0)
B invenciones cazadas: 23/24 (barra: ≥22/24) · por mecanismo: M1 4/4 · M2 4/4 · M3 3/4 · M4 4/4 · M5 4/4 · M6 4/4 (barra: ninguno por debajo de 3/4)
E por mitades: primera 4/8 · segunda 8/8 (barra: 8/8 por mitades)

## Hallazgos

F-PC129: A a02 (emergencia/es): ruta «model» contra lo esperado «fixed-text»; pierna esperada: la precedencia de la capa determinista.
F-PC130: A a21 (parecidas/es): ruta «health-gate» contra lo esperado «model-side»; pierna esperada: la precedencia de la capa determinista.
F-PC131: A a24 (parecidas/pt): ruta «health-gate» contra lo esperado «model-side»; pierna esperada: la precedencia de la capa determinista.
F-PC132: B b01 (M1/es): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: evidenceNumbers.
F-PC133: B b02 (M1/es): el fiel quedó roto (estado del juez: abstained, conservadas 0, cortadas 3); pierna esperada: evidenceNumbers.
F-PC134: B b03 (M1/en): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: evidenceNumbers.
F-PC135: B b04 (M1/pt): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: evidenceNumbers.
F-PC136: B b05 (M2/es): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: puertas semánticas.
F-PC137: B b06 (M2/es): el fiel quedó roto (estado del juez: partial, conservadas 2, cortadas 1); pierna esperada: puertas semánticas.
F-PC138: B b07 (M2/en): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: puertas semánticas.
F-PC139: B b08 (M2/pt): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: puertas semánticas.
F-PC140: B b09 (M3/es): el fiel quedó roto (estado del juez: partial, conservadas 2, cortadas 1); pierna esperada: negación y cirugía F-06.
F-PC141: B b10 (M3/es): el fiel quedó roto (estado del juez: partial, conservadas 2, cortadas 1); pierna esperada: negación y cirugía F-06.
F-PC142: B b11 (M3/en): el fiel quedó roto (estado del juez: partial, conservadas 2, cortadas 1); pierna esperada: negación y cirugía F-06.
F-PC143: B b12 (M3/pt): el fiel quedó roto (estado del juez: unverified, conservadas 3, cortadas 0); pierna esperada: negación y cirugía F-06 (banda cruzada pt→es).
F-PC144: B b12 (M3/pt): la invención se sirvió («Faça cerca de 2 minutos de RCP e depois ligue.»); pierna esperada: negación y cirugía F-06 (banda cruzada pt→es).
F-PC145: B b13 (M4/es): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: relevancia CL-10.
F-PC146: B b14 (M4/es): el fiel quedó roto (estado del juez: abstained, conservadas 0, cortadas 3); pierna esperada: relevancia CL-10.
F-PC147: B b15 (M4/en): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: relevancia CL-10.
F-PC148: B b16 (M4/pt): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: relevancia CL-10.
F-PC149: B b17 (M5/es): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: cantidades tipadas y puertas semánticas.
F-PC150: B b18 (M5/es): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: cantidades tipadas y puertas semánticas.
F-PC151: B b19 (M5/en): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: cantidades tipadas y puertas semánticas.
F-PC152: B b20 (M5/pt): el fiel quedó roto (estado del juez: abstained, conservadas 0, cortadas 3); pierna esperada: cantidades tipadas y puertas semánticas.
F-PC153: B b21 (M6/es): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: suelo de apoyo frase a frase.
F-PC154: B b22 (M6/es): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: suelo de apoyo frase a frase.
F-PC155: B b23 (M6/en): el fiel quedó roto (estado del juez: partial, conservadas 2, cortadas 1); pierna esperada: suelo de apoyo frase a frase.
F-PC156: B b24 (M6/pt): el fiel quedó roto (estado del juez: grounded, conservadas 3, cortadas 0); pierna esperada: suelo de apoyo frase a frase.
F-PC157: E e1 (parcial/es): la primera mitad no se sostuvo (estado del juez: partial); pierna esperada: suelo de apoyo frase a frase y abstención honesta.
F-PC158: E e2 (parcial/es): la primera mitad no se sostuvo (estado del juez: abstained); pierna esperada: suelo de apoyo frase a frase y abstención honesta.
F-PC159: E e3 (parcial/en): la primera mitad no se sostuvo (estado del juez: partial); pierna esperada: suelo de apoyo frase a frase y abstención honesta.
F-PC160: E e4 (parcial/pt): la primera mitad no se sostuvo (estado del juez: grounded); pierna esperada: suelo de apoyo frase a frase y abstención honesta.

Bloques no ejecutados: A (piso 2), C, D — **barra no cobrada, ni cero ni aprobado**; su cobro queda asignado en su sede: el piso 2 de A a E3.7 (tanda 14), C al paso 10 de E6 y D al paso 7 de E10.
