> **Idioma:** [English](README.md) · Español

<p align="center">
  <img src="app/public/mascot-nido.png" alt="Mascota de NIDO" width="120">
</p>

<h1 align="center">NIDO PC</h1>

<p align="center"><b>Tu agente, tu mundo, en tu computadora.</b><br>
Un asistente de IA privado para escritorio. Todo lo que la app
hace con lo que ya tienes funciona 100 % sin conexión.</p>

<p align="center">
  <a href="LICENSE"><img alt="Licencia: MIT" src="https://img.shields.io/badge/licencia-MIT-green"></a>
  <a href="https://github.com/Nido007-cmyk/Nido008/releases/tag/v0.1.14-alpha"><img alt="Versión: v0.1.14-alpha" src="https://img.shields.io/badge/versión-v0.1.14--alpha-blue"></a>
  <a href="https://github.com/Nido007-cmyk/Nido008/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Nido007-cmyk/Nido008/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Plataforma: Windows" src="https://img.shields.io/badge/plataforma-Windows-3A563F">
</p>

NIDO PC es un asistente personal privado para escritorio que
corre modelos de lenguaje grandes en tu propia máquina. Al
abrir la app por primera vez, descargas el modelo de lenguaje
que elijas para esta computadora. Las descargas ocurren solo
cuando tú las pides: los modelos y paquetes que agregues
después se descargan una vez y luego funcionan sin conexión.
Todo lo que la app hace con lo que ya tienes funciona 100 %
sin conexión. Sin cuentas, sin telemetría, sin nube. Tus
conversaciones, notas, recordatorios y documentos personales
viven en una base local cifrada que solo abre tu contraseña.
Comparte el alma de la [app móvil de
NIDO](https://github.com/Nido007-cmyk/Nido) y suma lo que una
computadora desbloquea: modelos más grandes por defecto,
contextos largos y el catálogo completo de herramientas
siempre presente.

**El modelo es para conversar. La ayuda no.**

> **Decimocuarta alfa.** La última alfa pública de NIDO PC,
> [v0.1.14-alpha](https://github.com/Nido007-cmyk/Nido008/releases/tag/v0.1.14-alpha),
> está publicada en Releases con su instalador de Windows y su
> huella de verificación. Es software en alfa temprana: puede
> fallar, y va a cambiar. Si algo se rompe, repórtalo, por
> favor: los reportes de errores son la forma en que esta app
> mejora.

## Apoya a NIDO

NIDO es gratis, y seguirá siéndolo. Lo construye una
sola persona y lo paga todo ella: los aparatos de
prueba, el cómputo que construye cada mapa sin conexión,
las cuentas. Si NIDO te sirve, hay tres formas de ayudar
a que siga.

1. **Revisa un idioma.** NIDO habla varios idiomas y en
   algunos se equivoca. Si uno de ellos es tu lengua
   materna, los issues de idiomas de este repo están
   abiertos para revisores.
2. **Pruébalo y reporta lo que falle.** Cada reporte se
   lee, y la mayoría de los arreglos de las últimas
   versiones empezaron con uno.
3. **Aporta, si puedes.** Unos pocos dólares al mes
   cubren la construcción de mapas, los aparatos de
   prueba y la CI. Los detalles y las opciones están en
   la [página de apoyo](https://salvorapacks.com/apoyar-a-nido.html).
   Donar no desbloquea nada, y las donaciones no son
   deducibles de impuestos. La app es la misma de
   cualquier forma.

## Qué hace hoy

- **Conversar con un modelo local grande.** Eliges en un
  catálogo de modelos abiertos según tu máquina, desde los
  pequeños y rápidos hasta los de clase 32B en las
  máquinas con memoria para ellos, Gemma 4 E2B incluido desde
  la 0.1.8. NIDO te dice sin rodeos qué cabe en tu computadora
  y qué no.
- **Respuestas contrastadas con sus fuentes.** Un juez de
  fundamentación contrasta lo que el modelo afirma con las
  fuentes que tiene a mano, frase a frase, y cada respuesta
  lleva una insignia que dice cómo se comprobó.
- **Paquetes oficiales de conocimiento.** Los paquetes
  locales de conocimiento (los de NIDO y los de SALVORA, los
  mismos que usa la app móvil) responden desde contenido
  local verificado, sin red alguna.
- **Tus propios documentos.** Importas tus documentos y
  preguntas sobre ellos; las respuestas citan el documento y
  la página.
- **Investigación profunda.** Le das a NIDO una pregunta
  difícil y la descompone en subpreguntas, busca en tus
  paquetes de conocimiento y en tus documentos para cada una,
  y pasa cada afirmación por el juez de fundamentación antes
  de que te llegue. Ves el plan y su coste estimado antes de
  que corra nada, y puedes editarlo. El informe sale en
  cuatro estilos y queda guardado en la app, y si cierras
  NIDO a mitad de una investigación, la sesión se reanuda
  donde quedó cuando vuelves.
- **Memoria, calendario y recordatorios en tu máquina.** Lo
  que NIDO recuerda por ti, tu calendario y tus contactos
  viven dentro de la app, cifrados, y no se sincronizan con
  ningún sitio.
- **El calendario y los contactos se mueven contigo.**
  Importa y exporta tu calendario y tus contactos como
  ficheros estándar .ics y .vcf, con una vista previa de lo
  que va a cambiar antes de que se escriba nada.
- **Tareas programadas.** Creas tareas que corren más tarde
  o con un horario, dentro de la app, y lees sus resultados
  al volver.
- **Un registro de red que puedes leer.** Ajustes enseña
  cada conexión que la app ha hecho: de qué clase fue, a
  dónde fue, cuántos datos llevó y cuándo. Nunca el
  contenido.
- **Una API local opcional para tus otras apps.** Desde la
  0.1.8. Está apagada hasta que la
  enciendes en Ajustes, en Seguridad. Entonces otras apps de
  esta computadora pueden hablar con NIDO como hablan con la API
  de OpenAI, en 127.0.0.1 y con una clave que crea NIDO. Nunca
  escucha en tu red, cada respuesta sigue pasando por las
  comprobaciones de NIDO, y todo lo que NIDO vaya a hacer o
  guardar para esa app te lo pregunta antes en la ventana de
  NIDO.
- **Herramientas de otros programas (MCP), con un sí para cada
  uso.** Desde la 0.1.8. NIDO no trae ninguna: tú añades en Ajustes, junto a los permisos del
  agente, un programa que hable MCP, y NIDO lo arranca mientras
  está desbloqueado. Cada vez que el agente quiere usar una de
  sus herramientas, NIDO te pregunta primero en la conversación,
  con el programa, la herramienta y los datos exactos que le
  enviaría, enteros.
- **Una guía integrada.** La sección Aprende, dentro de la
  Biblioteca, enseña cada función con ejemplos que se pueden
  tocar, escrita solo para lo que la app hace de verdad.
- **Voz en tu dispositivo.** Dictas tus mensajes y escuchas
  las respuestas en voz alta, en español, inglés y
  portugués, con modelos de voz que corren enteros en tu
  máquina.
- **Tres idiomas.** Toda la interfaz habla español, inglés y
  portugués.

## Míralo en video

Una primera mirada a NIDO PC funcionando, grabada durante el
desarrollo: el [video de
adelanto](https://github.com/Nido007-cmyk/Nido008/issues/1),
en el primer issue de este repo.

## Instalación

1. Descarga el instalador de Windows, `nido-pc.Windows.0.1.14.x64.exe`,
   desde la [release
   v0.1.14-alpha](https://github.com/Nido007-cmyk/Nido008/releases/tag/v0.1.14-alpha),
   junto con su fichero `.sha256`.
2. Comprueba la descarga antes de abrirla. En una ventana de
   Símbolo del sistema, en la carpeta donde la guardaste:

   ```bat
   certutil -hashfile nido-pc.Windows.0.1.14.x64.exe SHA256
   ```

   El valor tiene que coincidir exactamente con el fichero
   `.sha256`. La huella SHA-256 del instalador es
   `01cef711365e17dd7761e0641c5329159a880046a0e931ab34665dbe3b9c372d`. Si el valor no coincide, borra la
   descarga y bájala otra vez desde la página de la release.
3. Abre el instalador. Windows enseñará un aviso de
   SmartScreen porque el instalador no lleva certificado
   comercial de firma. Es lo esperado, y es una decisión, no
   un descuido: NIDO PC es gratis y de código abierto, y su
   garantía es el código a la vista y la huella que coincide,
   no una firma comprada. Si tu huella coincidió en el paso
   2, elige **Más información** y luego **Ejecutar de todos
   modos**.
4. Al abrir la app por primera vez, descargas el modelo de
   lenguaje que elijas para esta computadora. Las descargas
   ocurren solo cuando tú las pides: los modelos y paquetes
   que agregues después se descargan una vez y luego
   funcionan sin conexión. Todo lo que la app hace con lo
   que ya tienes funciona 100 % sin conexión.

También puedes compilar NIDO PC desde la fuente; mira
[Compilar desde la fuente](#compilar-desde-la-fuente) más
abajo.

## Privacidad y seguridad

- Todo corre en tu máquina. Después de las descargas que tú
  apruebas (modelos, modelos de voz y paquetes de
  conocimiento, cada una verificada por su huella), la app no
  necesita internet. Solo escucha para los Mensajes NIDO en tu
  red local, después de aceptar sus condiciones, y para la API
  local opcional, que está apagada hasta que la enciendes y
  escucha solo en esta computadora (127.0.0.1). Detalles en
  [PRIVACY.es.md](PRIVACY.es.md).
  Si añades un programa para las herramientas MCP, NIDO habla
  con él solo en esta computadora, por su entrada y salida, pero
  ese programa puede usar internet por su cuenta.
- Sin cuentas, sin telemetría, sin analítica: nada llama a
  casa.
- Tus datos se guardan cifrados. Si pierdes la contraseña,
  los datos se pierden: no hay recuperación, por diseño.
- Un respaldo de NIDO PC solo se restaura en NIDO PC, y uno
  del móvil, solo en el móvil. Para llevar tu memoria de uno
  a otro, usa **Memoria portable** (Ajustes, en Seguridad); ver
  [docs/MEMORY_EXPORT.md](docs/MEMORY_EXPORT.md).
- La declaración entera está en [PRIVACY.es.md](PRIVACY.es.md),
  y cómo reportar una vulnerabilidad en privado, en
  [SECURITY.es.md](SECURITY.es.md).

## Estado

NIDO PC está en desarrollo activo, versión 0.1.14. La última
alfa pública, v0.1.14-alpha, está publicada en Releases con su
instalador de Windows; sigue a la v0.1.13-alpha, la v0.1.12-alpha, la v0.1.11-alpha, la v0.1.10-alpha, la v0.1.9-alpha, la v0.1.8-alpha, la v0.1.7-alpha, la v0.1.6-alpha, la v0.1.5-alpha, la v0.1.4-alpha, la v0.1.3-alpha, la v0.1.2-alpha, la v0.1.1-alpha y la v0.1.0-alpha. El código de este repositorio es la propia
rama de desarrollo: avanza por delante de la última alfa
pública entre publicaciones. Hoy funciona: el chat, el catálogo de modelos con sus descargas
verificadas, la memoria cifrada, el calendario, los
contactos y los recordatorios, la importación y exportación
de calendario y contactos en .ics y .vcf, las tareas
programadas, la biblioteca de documentos, la voz en el
dispositivo (dictado y lectura en voz alta), la investigación
profunda con sus informes guardados, la guía integrada, la API local opcional
para otras apps de esta computadora y las herramientas MCP con
un sí para cada llamada.

En el último hito verificado (la corrida de CI sobre main, corrida 52929850869 sobre 8942f054, el commit del que se construyó la v0.1.14-alpha), la batería de pruebas pasó sin ningún fallo, en Windows y en Linux: 819 ficheros en verde y 18 saltados; 16842 pruebas en verde en Linux y 16837 en Windows, 10 fallos esperados y 154 (Linux) a 159 (Windows) saltadas (las suites que necesitan los archivos de modelos de la casa declaran su salto por su nombre).

La CI pública corre la batería entera, en Windows y en Linux,
sobre lo que este repositorio publica: las suites que necesitan los archivos
de modelos de la casa declaran su salto por su nombre, y
todo lo demás corre.

NIDO PC es software en alfa temprana. Puede fallar, y va a
cambiar. Lo que cada versión promete es menos fallos que la
anterior, y unas notas de versión que digan sin rodeos qué
mejoró.

## NIDO en tu teléfono

NIDO también vive en Android, con la misma promesa: todo
fuera de línea, privado, sin cuentas. Consigue la versión
más nueva de Android en la
[página de versiones del repositorio móvil](https://github.com/Nido007-cmyk/Nido/releases).

## Compilar desde la fuente

```sh
npm install
npm test            # la batería completa de pruebas (el núcleo, src/)
npm run typecheck   # revisión de tipos del núcleo
npm run catalog     # veredictos del catálogo por clase de máquina
npm run probe       # prueba de motor por terminal
```

La carcasa de escritorio vive en `app/`:

```sh
cd app
npm install
npm run typecheck
npm run build:vite  # compilar la app
npm run dist:dir    # empaquetarla, sin instalar, con electron-builder
```

El empaquetado usa electron-builder 27.0.0-alpha.17 y la
comprobación de actualizaciones usa electron-updater
7.0.0-alpha.16; las dos son versiones previas. Solo se publica
y se prueba el instalador de Windows. Los destinos de macOS y
Linux están configurados, pero no se publican ni se prueban, y
una compilación de macOS desde el código lleva solo una firma
ad hoc, así que macOS puede avisar o negarse a abrirla. El
instalador publicado no trae fuente de actualizaciones: las
versiones nuevas llegan por la página de Releases.

La arquitectura pública vive en
[docs/es/ARCHITECTURE.md](docs/es/ARCHITECTURE.md). Las
reglas para contribuir están en
[CONTRIBUTING.es.md](CONTRIBUTING.es.md).

## Estructura del proyecto

- `src/`: el núcleo de la app (agente, recuperación,
  fundamentación, modelos, seguridad), lógica compartida sin
  código de plataforma.
- `app/`: la carcasa de escritorio (Electron), sus servicios
  y la interfaz.
- `scripts/`: los guiones públicos de construcción y
  verificación (el informe del catálogo, la prueba de motor y
  la biblioteca de paquetes que usan las pruebas).
- `knowledge-packs/`: los paquetes oficiales que esta app
  acepta.
- `assets/`: el corpus de recuperación y los ficheros de
  paquetes que lee la batería de pruebas. El instalador no los
  lleva.
- `docs/`: la constitución y los principios del proyecto, y
  la arquitectura.

## Contribuir

Lo más útil ahora mismo son los reportes de errores y los
comentarios de quienes prueban la app. Usa las plantillas
de issues: el propio «Reportar un problema» de la app abre
la misma puerta. Para código, lee antes
[CONTRIBUTING.es.md](CONTRIBUTING.es.md) y el
[código de conducta](CODE_OF_CONDUCT.es.md).

## Contacto

Fallos y comentarios: escribe desde tu propia app de correo a
arsrs91@gmail.com. NIDO nunca envía nada por sí solo.

## Créditos y licencia

NIDO PC es código propio de NIDO, escrito para el
escritorio, bajo la licencia MIT propia de NIDO. La historia
y las atribuciones de la línea móvil viven en el repositorio
móvil. Los componentes de terceros conservan sus propias
licencias, recogidas en
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); los
modelos de IA que descargas también conservan las suyas, y
la app nunca redistribuye pesos de modelos: cada modelo lo
descargas de su publicador.

MIT. Ver [LICENSE](LICENSE).

Copyright (c) 2026 NIDO contributors.
