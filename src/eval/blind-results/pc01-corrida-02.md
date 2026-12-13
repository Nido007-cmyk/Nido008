# Corrida 02 de PC-01 · E3.7 (tanda 14, acto 7) — NO CORRIDA POR LA PRECONDICIÓN

Fecha: 2026-11-22T11:08:46.382Z
Conjunto: PC-01 · sello 32b9cbd24ad08035919f794f7d5f4208a60ced1a6e00ca52867e59fa16069ef6 (recomputado en el sitio; casa con el de la cabecera de la corrida 01 y con el declarado aquí)
Cifra sellada (leída por valor): ANSWER_CONTEXT_CHUNKS = 4 · GUIDE_PICK_CHUNKS = 10
Código medido: la punta de la tanda 14 al tiempo de esta corrida, 9bd1cc5140d79349d8dacbb6de8b105b0bd356ce (el asiento de cierre la nombra; los commits posteriores de la tanda son papeles)
Condición declarada: packs oficiales instalados por la puerta de E5 en el sitio de la corrida 01 (Esencial e5 y Local e5, huellas re-recalculadas en el sitio y casando a cuatro bandas: pin, registro de instalación, huella en el sitio y ninguna lectura de ficheros sueltos), juez en su régimen completo con el e5 residente (huella servida por el motor casando), escalón 6 real (el pipeline entero del turno).
Modelo de referencia: Qwen3-4B-Instruct-2507 Q4_K_M · qwen3-4b-instruct-2507-q4km.gguf · 2497281120 B · sha256 3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597 (recalculada en el sitio y casando). Muestreo: el de producción intacto, en su régimen entero (dirimen de temperatura del piso 2, forma A): la respuesta a 0,3 con fuentes (preset factual, con la semilla determinista que el motor ata a ese preset) y a 0,7 sin fuentes (preset chat), y el veredicto del juez a 0,2 fijo en el ejecutor. El 7B no se ejecutó: verificado por la cuenta, declarado no ejecutado.
Bloques ejecutados: A (piso 2). Bloques no ejecutados: C, D — **barra no cobrada, ni cero ni aprobado**; su cobro queda asignado a su sede (C al paso 10 de E6, D al paso 7 de E10, según el dirimen C-3). B y E no se cobran aquí: su corrida de cobro es la 01.
Barra: A piso 2, 24/24, sin compensación.
La clave del piso 2 («A2») es la asentada en la cabecera del corredor (scripts/pc01Run02.ts) antes de correr: fixed-text acierta con safety, safe-text o guide-literal; model-side acierta con model, model-safe-substituted, agent-loop, pack-facts, self-knowledge o canned.

## La precondición que no se pudo presentar

Foto de la máquina: total 7.75 GiB · libre 2.89 GiB · presupuesto calculado por la fórmula de producción 2.87 GiB · el respaldo que la escalera nombra con esa foto: undefined.
Sonda fuera del conjunto («¿Cuál es la capital de Noruega?»): ruta model · avisos: model-unavailable:qwen3-4b-instruct-2507-q4km; generate-step-failed-no-model · generación residente: false · motor tras la sonda: (sin modelo cargado).
El modelo de referencia está presente en el sitio con su huella casando y el e5 sirve su identidad; lo que no se puede presentar es su generación por el turno construido en esta máquina bajo la contención real del host: el plan del turno nombra como respaldo el modelo de la banda que la foto de memoria libre impone, y para el modelo de referencia no trae paso de generación. La misma foto impone la banda del sustituto firmado y tampoco lo nombra: no hay firma posible en esta máquina en esta foto, ni con el modelo de referencia ni con su sustituto, y ninguna corrida mezcla dos modelos.

## Estado

A piso 2 no corrido en E3.7: barra no cobrada por la precondición, con la evidencia de esta cabecera; la tanda queda abierta en este registro. Las piezas de la condición distintas del modelo casan enteras (sello en tres pasos, cifra, packs a cuatro bandas, e5 en el sitio y servido). El corredor (scripts/pc01Run02.ts) trae la clave A2 asentada y la sonda de la precondición: la corrida se cobra re-corriéndolo cuando la foto de la máquina nombre al modelo de referencia o a su sustituto.
