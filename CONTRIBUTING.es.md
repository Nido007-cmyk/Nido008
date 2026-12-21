Idioma: [English](CONTRIBUTING.md) · Español

# Contribuir a NIDO PC

Gracias por querer ayudar. NIDO PC es un asistente de escritorio
con la privacidad primero: todo corre en la máquina de la persona,
fuera de línea, sin cuentas y sin telemetría. Las contribuciones
son bienvenidas cuando mantienen esa promesa intacta.

## Reglas de fondo

- **La privacidad no se negocia.** Ninguna función puede enviar
  datos de la persona a ningún sitio, añadir telemetría o
  analítica, ni exigir una cuenta. Si un cambio necesita red para
  algo más que las descargas que la persona aprueba expresamente
  (modelos y paquetes de conocimiento, verificados por huella), no
  tiene sitio aquí.
- **Sala limpia.** Este repositorio es código original bajo la
  licencia MIT propia de NIDO. No traigas código copiado de otros
  asistentes ni del historial del que parte la línea móvil. Las
  ideas y el comportamiento se pueden discutir; el código se
  escribe aquí.
- **Toda contribución llega bajo la licencia MIT** de este
  repositorio (ver [LICENSE](LICENSE)).
- **Los umbrales sellados se quedan sellados.** Las constantes de
  recuperación y fundamentación, la postura de seguridad y los
  formatos de datos solo cambian con un defecto medido, un cambio
  mínimo y una prueba de regresión que demuestre el arreglo.

## Cómo contribuir

1. Abre primero un issue para todo lo que pase de un arreglo
   pequeño, para que la forma del cambio se acuerde antes de
   escribir código.
2. Trabaja en una rama y abre un pull request contra `main`. Las
   versiones entran solo por pull request con el CI en verde.
3. Corre la batería antes de pedir revisión:

   ```sh
   npm install
   npm test
   npm run typecheck
   ```

4. En el pull request, di qué probaste, con qué evidencia, y qué
   queda sin probar. Que las pruebas salgan en verde no prueba por
   sí solo que un cambio funcione en una máquina real; dilo cuando
   sea el caso.

## Textos

- Todo texto visible para la persona sale en los tres idiomas de
  la app (español, inglés y portugués) en el mismo cambio. Las
  traducciones se escriben para que suenen naturales en su propio
  idioma, nunca palabra por palabra desde otro.
- Tono llano y humano: escribe como una persona, en primera
  persona cuando la app habla por sí misma, sin relleno de
  mercadotecnia.

## Cómo se tratan los reportes

Leemos todos los reportes. Todo lo que se puede arreglar se
arregla y entra en una versión posterior; no prometemos fechas.
Antes de cada versión, los reportes de fallos abiertos de este
repositorio se leen enteros: los que se pueden reproducir se
confirman contra la app y los arreglables entran en el trabajo de
esa versión. Si un reporte no se puede reproducir, pediremos el
dato que falta, y el propio formulario te dice cuál suele ser.

Para reportar un fallo, usa el formulario de reporte de bugs. La
propia app puede prepararte un resumen de diagnóstico: dentro de
la app, abre Ajustes, después Acerca de, y usa **Reportar un
problema**. La app prepara el texto en tu máquina y no envía nada;
tú lo revisas, lo copias y lo pegas en el formulario.

Las vulnerabilidades de seguridad nunca van en un issue público:
el canal privado está en [SECURITY.es.md](SECURITY.es.md).

## Publicar una versión

Las versiones se publican desde este repositorio, y cada una
cierra con esta lista antes de crear su etiqueta:

- [ ] `THIRD_PARTY_NOTICES.md` regenerado desde los
  `package-lock.json` de la candidata a publicar (el núcleo y
  la carcasa de escritorio), para que las versiones y licencias
  que declara sean las que la candidata trae de verdad:
  `npm run notices`, y `npm run notices -- --check` debe pasar.
- [ ] Puerta de la ruta de actualización (DEP-5): antes de
  activar cualquier fuente de actualización (el primer
  `app-update.yml`), `electron-updater` tiene que estar en una
  versión estable, o tiene que existir un asiento firmado de
  por qué se queda la alfa, con su batería de firma ejercida.
  Hoy está fijado en 7.0.0-alpha.16 y permanece inerte mientras
  no exista fuente de actualización.
- [ ] Revisión de `electron-builder` (DEP-5): en cuanto exista
  una versión 27 estable compatible con esta app, revisar la
  salida de la cadena del instalador desde 27.0.0-alpha.17 (el
  pin de `app/package.json`).
- [ ] Puerta de compatibilidad de embeddings: si la versión
  cambia el pin de `node-llama-cpp` (exacto, el mismo en
  `package.json` y `app/package.json`), capturar el conjunto
  sonda fijo (`src/rag/embeddingProbes.json`) dos veces con el
  mismo fichero de modelo y el mismo prefijo, una con el motor
  vigente y otra con el candidato:
  `npm run embed:probes -- <modelo.gguf> <salida.json>`
  (`--prefix "passage: "` para multilingual-e5). Después
  `npm run verify:embedding-compat -- <vigente.json> <candidato.json>`
  tiene que salir con 0 (el coseno de cada sonda ≥ 0.99988,
  `src/rag/embeddingCompat.ts`). Por debajo del suelo el motor no
  se publica, o los paquetes se re-incrustan antes. Dependabot
  nunca propone `node-llama-cpp`: una subida del motor es un
  pull request manual que lleva la salida de la puerta.
- [ ] Notas de la versión: el fichero nuevo de
  `.github/release-notes/` cierra con la línea de apoyo,
  palabra por palabra: "NIDO is built and funded by one person, and it is free for
  everyone. If it helps you, the
  [support page](https://salvorapacks.com/apoyar-a-nido.html)
  lists three ways to help back, from checking a
  translation to chipping in toward the next city map."
- [ ] Cara pública, tras publicar (el mismo día, cada repo por
  pull request): la insignia, el texto de portada, el nombre del
  instalador y su SHA-256 en `README.md` y `README.es.md` del
  repositorio público, y la versión con soporte en `SECURITY.md`
  y `SECURITY.es.md`; el nombre del instalador, el enlace a su
  release y su SHA-256 en el README de la rama viva de
  nido-pc-dev; el enlace a la release del PC en los README
  del móvil; y «la versión actual» del PC en la portada de la web
  (`salvorapacks-site/index.html`). Cada huella se copia del
  `.sha256` de la propia release, nunca de memoria. El barrido de
  cierre es `scripts/check-public-face.mjs` del repositorio del
  móvil (su `AGENTS.md`, «Tras la release», tiene la orden exacta),
  y tiene que pasar. Sin este paso, la v0.1.3-alpha y la
  v0.1.4-alpha salieron con los README anunciando todavía la v0.1.2
  y su huella.
