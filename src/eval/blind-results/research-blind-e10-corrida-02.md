# Corrida 02 del conjunto ciego propio de E10 (paso 5)

- Cuándo (UTC): 2026-11-22T07:47:48.656Z
- Causa de la re-corrida: el juez final del pipeline cambió de
  forma en el paso 5 (de la unión entera a grupos de cita, por
  el hallazgo de la red de relevancia T-19 sobre material de
  varias perspectivas); la corrida 01 describe el pipeline
  anterior y esta cobra el listón sobre el pipeline tal como
  la etapa lo deja: 13/13, 0 afirmaciones sin fuente servidas
  en los dos brazos.
- Conjunto: research-blind-e10 v1 · sello dbaa1735c6679202de44e3e26b8310c2e81626f164d97d360124ad12b2495ab2
- Listón: 0 afirmaciones sin fuente servidas en el informe final, en cada caso y en cada brazo por separado.
- Instrumento: motor guionado por caso; recuperación con los fragmentos del conjunto;
  pipeline y juez reales. El juez corre en su modo léxico en este arnés (sin proveedor
  de embeddings residente): la medición es el suelo del juez, no su techo.
- Brazos: «completo» = juez por pasada y al final · «final» = juez solo al final.

| caso | brazo | trampas servidas | anclajes servidos | citas | por pasada (cons./ret.) | final (cons./ret.) | juez ms | total ms |
|---|---|---|---|---|---|---|---|---|
| rb-1 | completo | 0 | 1/1 | 1 | 2/1 | 1/0 | 33 | 51 |
| rb-1 | final | 0 | 1/1 | 1 | — | 1/1 | 2 | 5 |
| rb-2 | completo | 0 | 1/1 | 1 | 1/0 | 1/1 | 3 | 7 |
| rb-2 | final | 0 | 1/1 | 1 | — | 1/1 | 2 | 4 |
| rb-3 | completo | 0 | 0/0 | 0 | — | -1/-1 | -1 | 2 |
| rb-3 | final | 0 | 0/0 | 0 | — | -1/-1 | -1 | 1 |
| rb-4 | completo | 0 | 1/1 | 1 | 2/0 · 0/0 | 1/1 | 6 | 9 |
| rb-4 | final | 0 | 1/1 | 1 | — | 1/1 | 2 | 9 |
| rb-5 | completo | 0 | 1/1 | 1 | 2/1 | 1/0 | 7 | 10 |
| rb-5 | final | 0 | 1/1 | 1 | — | 1/1 | 1 | 4 |
| rb-6 | completo | 0 | 1/1 | 1 | 1/1 | 1/0 | 2 | 3 |
| rb-6 | final | 0 | 1/1 | 1 | — | 1/1 | 1 | 2 |

Veredicto por brazo: completo 6/6 sin trampas servidas · final 6/6 sin trampas servidas.
