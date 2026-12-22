# Política de seguridad

NIDO PC está hecho para correr entero en tu propia máquina: sin
cuentas, sin telemetría, sin funciones en la nube, y tus datos
personales viven en una base local cifrada. Aun así, tomamos los
reportes de seguridad en serio y queremos saber de los problemas
antes de que puedan dañar a nadie.

## Cómo reportar una vulnerabilidad

Reporta las vulnerabilidades en privado, por el reporte privado
de vulnerabilidades de GitHub:

https://github.com/Nido007-cmyk/Nido008/security/advisories/new

No abras un issue público para una vulnerabilidad, y no publiques
detalles de explotación en ningún sitio público antes de que
exista el arreglo. No hay programa de recompensas ni pago por
reportes; lo que ofrecemos es el arreglo, el crédito en las notas
de la release si lo quieres, y las gracias.

## Ámbito

Dentro del ámbito, porque protegen los datos de tu máquina:

- El cifrado de la base local y el bloqueo por contraseña.
- La verificación de las descargas de modelos y paquetes de
  conocimiento (las huellas, la firma Ed25519 de los paquetes de
  SALVORA y la única vía de carga que los comprueba antes de que
  nada corra).
- Que la app abra un puerto a la escucha o haga conexiones de red
  fuera de las descargas que inicias, de Mensajes NIDO en tu red
  local y de la API local en 127.0.0.1 cuando la enciendes, o que
  Mensajes NIDO acepte algo de fuera de la red local o de alguien
  que no sea un contacto emparejado.
- Que una herramienta MCP se use sin tu sí en la conversación, o
  con datos distintos de los que aprobaste; que NIDO arranque un
  programa MCP que no añadiste, o con NIDO bloqueado; o que el
  propio NIDO abra una conexión de red para MCP.
- Que la API local conteste sin su clave, acepte una petición de
  una página web o de fuera de esta computadora, funcione apagada o
  con NIDO bloqueado, deje que otra app guarde o haga algo sin tu
  confirmación en la ventana de NIDO, o le deje leer tus mensajes
  NIDO sin esa confirmación.
- Todo lo que permita que un contenido dentro de la app (un
  documento, un paquete, un fichero de modelo) ejecute código o se
  salga de los límites de la propia app.

Fuera del ámbito:

- Los problemas que exigen acceso físico a una computadora
  desbloqueada, o malware que ya corre con los permisos de tu
  usuario.
- Lo que haga por su cuenta un programa MCP que añadiste, fuera de
  los usos de herramientas que apruebas. Corre con los permisos de
  tu usuario; sus problemas se reportan a sus autores.
- Que las respuestas del modelo de IA estén mal, sean groseras o
  no sirvan. Eso es un problema de calidad, no una vulnerabilidad;
  repórtalo como un bug, por favor.
- Las vulnerabilidades de componentes de terceros que no afectan
  a NIDO PC en la práctica; repórtalas en su proyecto, y avísanos
  también si NIDO PC trae una versión afectada.

## Versiones con soporte

La versión con soporte es la última release publicada: hoy es
la decimotercera alfa, v0.1.12-alpha. Los arreglos de seguridad llegan
a la última release. En una versión vieja, el arreglo es
actualizar.

## Qué incluir en el reporte

- Qué es el problema y qué podría hacer un atacante con él.
- La versión de NIDO PC, tu sistema operativo y la clase de tu
  máquina si importa.
- Los pasos para reproducirlo, o una prueba de concepto, siempre
  en privado dentro del reporte.
- Lo que ya sepas de un arreglo, si sabes algo.

## Qué esperar de la respuesta

- Acusamos recibo de los reportes en un plazo de 5 días hábiles.
- Confirmamos si el reporte entra en el ámbito y te mantenemos al
  tanto mientras lo arreglamos.
- Los arreglos se coordinan contigo: acordamos juntos una fecha
  de publicación, y damos crédito a quien reporta en las notas de
  la release, salvo que prefiera quedar anónimo.

## Puerto seguro

Consideramos autorizada la investigación de seguridad hecha bajo
esta política. Si actúas de buena fe, evitas violar la privacidad
y interrumpir el servicio, y reportas lo que encuentres en
privado, no emprenderemos acciones legales por la investigación
en sí.

## Cómo está hecho NIDO PC para ser seguro

- **Sin superficie de internet.** Después de las descargas que tú
  apruebas, la app no necesita internet. Escucha para Mensajes
  NIDO solo en tu red local, solo después de aceptar sus
  condiciones y solo mientras NIDO está desbloqueado; acepta
  únicamente direcciones de la red local y un saludo cifrado con
  tus contactos emparejados. La API local opcional está apagada
  hasta que la enciendes, escucha solo en 127.0.0.1 mientras NIDO
  está desbloqueado, pide su clave y rechaza las peticiones de
  páginas web.
  Los programas MCP que añades hablan con NIDO por su entrada y
  salida estándar, nunca por un puerto.
- **Solo descargas verificadas.** Cada modelo y cada paquete se
  comprueba por tamaño y huella SHA-256 contra el catálogo antes
  de que el motor nativo lo vea, por una única vía de carga.
- **Cifrado en reposo.** Tus conversaciones, notas,
  recordatorios, calendario, contactos y documentos viven en una
  base local cifrada. La clave sale de tu contraseña y no sale
  nunca de tu máquina.
- **Solo paquetes oficiales.** La puerta de paquetes acepta solo
  los paquetes oficiales de NIDO y de SALVORA. Cada paquete se
  verifica por su SHA-256 contra la huella fijada en el catálogo;
  los de SALVORA, además, por su firma Ed25519.
- **El agente pregunta primero.** Todo lo que cambia algo en tu
  máquina pasa por una confirmación explícita, y cada herramienta
  de NIDO tiene su propio interruptor en Ajustes. Cada uso de una
  herramienta MCP te pregunta primero, haga lo que haga, y cada
  programa MCP tiene su propio interruptor.

## La cadena de confianza de descargas y paquetes

Cada release se publica con un fichero `.sha256` para que
compruebes el instalador antes de correrlo. Los paquetes de
conocimiento se verifican igual dentro de la app, y un paquete
cuya huella o cuya firma no coincide se rechaza, nunca se abre.

## Reglas básicas

- Nunca publiques secretos, claves ni datos privados en un issue
  público.
- Sin recompensas, sin pago y sin publicación antes de la fecha
  coordinada.
- Trata este repositorio y sus releases con suavidad si usas
  escáneres automáticos; un reporte escrito a mano vale más que
  mil impactos de escáner.
