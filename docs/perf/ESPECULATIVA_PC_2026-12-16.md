# Decodificación especulativa en NIDO PC: medidas del 16 de diciembre de 2026

## Qué se midió

El motor de PC (node-llama-cpp 3.22.4) puede cargar junto al modelo grande un modelo
pequeño de la misma familia que propone tokens con `DraftSequenceTokenPredictor`. El
modelo grande comprueba cada propuesta y decide cada token, así que el texto sale del
modelo grande. La pregunta era si eso da más tokens por segundo en un ordenador normal.

Se midió con `scripts/especulativaBench.ts`, que carga los modelos con las mismas opciones
que la app (contexto de 2048, sin tarjeta gráfica), calienta el modelo y genera hasta 128
tokens con 6 preguntas fijas en español, inglés y portugués. Para cada pareja se midió
primero el modelo grande solo y después con borrador, con estas variantes:

- temperatura 0 y 0,7 (la app genera a 0,7 si el usuario no cambia nada);
- hasta 4 y hasta 8 tokens propuestos por vez, con confianza mínima 0,6;
- el borrador con los hilos por defecto o limitado a 2 hilos.

Los modelos se bajaron del catálogo de la app con su tamaño y su huella sha256
comprobados.

## Máquinas

Máquinas de GitHub Actions, sin tarjeta gráfica:

- Linux: Ubuntu 24.04, 4 núcleos (Intel Xeon Platinum 8573C y Xeon 6975P-C), 15,3 a 15,6 GiB.
- Windows: Windows Server (10.0.26100), 4 núcleos (AMD EPYC 9V74 e Intel Xeon Platinum 8370C), 16 GiB.

## Parejas que no casan

El motor comprueba al cargar, con la comprobación nativa de llama.cpp, que el borrador
comparte vocabulario y tokens especiales con el modelo grande. Qwen3-8B y Qwen3-14B del
catálogo vienen de Qwen y los Qwen3 pequeños de unsloth, y llama.cpp los rechaza
(«Speculative draft model special tokens must match the target model special tokens»):

- Qwen3-8B con Qwen3-0.6B y con Qwen3-1.7B: no casan.
- Qwen3-14B con Qwen3-0.6B y con Qwen3-1.7B: no casan.

Por eso ser de la misma familia no basta, y la app nunca carga un borrador que no pase
esa comprobación: el modelo grande sigue solo.

## Resultados

Tokens por segundo del modelo grande solo, de la mejor variante con borrador, y la
relación entre ambos (×1 es igual de rápido; por debajo de 1 es más lento). La última
columna es la peor variante.

| Sistema | Pareja | Temp. | Solo | Mejor con borrador | Mejor | Peor |
|---|---|---|---|---|---|---|
| Linux | Qwen2.5-7B + 0.5B | 0 | 5,03 | 4,54 (8 tokens, hilos por defecto) | ×0,90 | ×0,83 |
| Linux | Qwen2.5-7B + 0.5B | 0,7 | 4,95 | 4,57 (8 tokens, hilos por defecto) | ×0,92 | ×0,83 |
| Linux | Qwen2.5-7B + 1.5B | 0 | 4,85 | 3,88 (4 tokens, hilos por defecto) | ×0,80 | ×0,76 |
| Linux | Qwen2.5-7B + 1.5B | 0,7 | 4,76 | 4,03 (8 tokens, hilos por defecto) | ×0,85 | ×0,78 |
| Linux | Qwen3-4B-2507 + 0.6B | 0 | 8,36 | 6,32 (4 tokens, 2 hilos) | ×0,76 | ×0,70 |
| Linux | Qwen3-4B-2507 + 0.6B | 0,7 | 8,41 | 6,61 (8 tokens, 2 hilos) | ×0,79 | ×0,72 |
| Linux | Qwen3-1.7B + 0.6B | 0 | 18,39 | 12,53 (8 tokens, 2 hilos) | ×0,68 | ×0,60 |
| Linux | Qwen3-1.7B + 0.6B | 0,7 | 18,19 | 13,41 (8 tokens, 2 hilos) | ×0,74 | ×0,64 |
| Windows | Qwen2.5-7B + 0.5B | 0 | 4,71 | 4,26 (8 tokens, 2 hilos) | ×0,90 | ×0,63 |
| Windows | Qwen2.5-7B + 0.5B | 0,7 | 5,10 | 4,57 (8 tokens, 2 hilos) | ×0,90 | ×0,83 |
| Windows | Qwen2.5-7B + 1.5B | 0 | 5,09 | 3,88 (8 tokens, 2 hilos) | ×0,76 | ×0,72 |
| Windows | Qwen2.5-7B + 1.5B | 0,7 | 5,12 | 3,96 (4 tokens, 2 hilos) | ×0,77 | ×0,50 |
| Windows | Qwen3-4B-2507 + 0.6B | 0 | 10,76 | 10,41 (8 tokens, 2 hilos) | ×0,97 | ×0,91 |
| Windows | Qwen3-4B-2507 + 0.6B | 0,7 | 12,03 | 11,00 (4 tokens, 2 hilos) | ×0,91 | ×0,56 |
| Windows | Qwen3-1.7B + 0.6B | 0 | 26,64 | 19,32 (8 tokens, hilos por defecto) | ×0,73 | ×0,67 |
| Windows | Qwen3-1.7B + 0.6B | 0,7 | 25,87 | 22,20 (8 tokens, 2 hilos) | ×0,86 | ×0,79 |

Ninguna pareja fue más rápida en ninguna máquina ni con ninguna variante. Algunas
preguntas sueltas superaron ×1 (hasta ×1,20 con Qwen3-4B en Windows), pero el conjunto
siempre quedó por debajo.

## Por qué

En node-llama-cpp el borrador trabaja a la vez que el modelo grande en los mismos
núcleos. Con 4 núcleos y sin tarjeta gráfica, el tiempo que gasta el borrador se lo quita
al modelo grande. Además, el contador del motor muestra que la mayoría de las propuestas
llegan tarde y no se usan: en todas las variantes de Qwen3-4B y en algunas de Qwen2.5-7B no
se llegó a comprobar ninguna, y en el resto se comprobaron muy pocas (la mitad aceptadas con 4 tokens por vez, una cuarta parte con 8).
La app móvil usa la decodificación especulativa de llama.cpp de forma síncrona y allí
Qwen2.5-7B + 0.5B sí ganó (×1,13 con un 78 % aceptado, ver
`docs/perf/ESPECULATIVA_2026-11-28.md` en el repositorio de la app móvil).

## Calidad

Con temperatura 0 el texto salió igual que sin borrador en las 6 preguntas en 23 de las 32
variantes. En las otras 9, 1 de las 6 respuestas cambió: al
evaluar varios tokens en bloque, los cálculos dan resultados casi iguales pero no
idénticos, y en un empate muy ajustado puede salir otro token. Con temperatura 0,7 el
texto cambia igual que cambia de una respuesta a otra sin borrador.

## Lo que no se midió

- Ordenadores con tarjeta gráfica: las máquinas de GitHub no tienen.
- Qwen3-32B y Qwen3-30B-A3B: no caben en 16 GiB junto a un borrador.
- La app de escritorio abierta en un Windows real: se midió el motor con las mismas
  opciones de carga, no la ventana de la app.
