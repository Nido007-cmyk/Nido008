Idioma: [English](PRIVACY.md) · Español

# Privacidad

NIDO PC está hecho para que tus datos no tengan que salir nunca
de tu computadora. Esta página dice, sin rodeos y de forma
comprobable, qué hace la app con tu información. El código es
abierto, así que cada afirmación de aquí se puede verificar en
este repositorio.

## La versión corta

- Sin cuentas. No hay nada a lo que registrarse ni ningún perfil
  en ningún servidor.
- Sin telemetría, sin analítica, sin envío de informes de cierre
  a ningún sitio.
- Todo lo que creas con NIDO PC se queda en tu máquina, en una
  base local cifrada.
- Después de tus propias descargas, la app no usa internet en
  absoluto. La única excepción, dentro de tu propia red, son los
  Mensajes NIDO, y solo después de aceptar sus condiciones: mira
  más abajo.
- La API local opcional, apagada hasta que la enciendas, deja que
  otras apps de esta misma computadora le pregunten a NIDO. Nunca
  escucha en tu red: mira más abajo.
- Las herramientas de otros programas (MCP) no hacen nada hasta
  que tú añades un programa. NIDO habla con él solo en esta
  computadora y te pregunta antes de cada uso de sus
  herramientas: mira más abajo.

## Lo que se queda en tu máquina

Las conversaciones, las notas, los recordatorios, tu calendario,
tus contactos, los datos que NIDO recuerda por ti y los
documentos personales que importas se guardan en local y
cifrados. La clave de cifrado se deriva de tu contraseña y no
sale nunca del aparato. No hay sincronización, ni servicio de
respaldo, ni copia en la nube: no podríamos leer tus datos ni
queriendo, porque nunca los recibimos.

Cuando preguntas en el chat sobre una foto o una captura de
pantalla, el modelo de fotos la mira en tu computadora, sin red.
NIDO trabaja con una copia temporal, reducida y sin los metadatos
de la foto (como la ubicación), y borra esa copia en cuanto
termina la respuesta. La conversación guarda tu pregunta, no la
imagen.

Si pierdes tu contraseña, tus datos no se pueden recuperar. Es el
precio honesto de este diseño, y la app lo dice cuando creas tu
bóveda.

## La única red que la app usa jamás

Tres descargas, las tres iniciadas por ti y las tres verificadas
contra una huella publicada antes de usar nada:

1. **Modelos.** Cuando eliges descargar un modelo, la app lo trae
   del repositorio de su publicador. El servicio de descarga del
   publicador puede ver la petición como cualquier descarga; NIDO
   no envía con ella ningún identificador, ninguna cuenta y
   ningún dato de uso.
2. **Paquetes de conocimiento.** Los paquetes oficiales se traen
   de las releases de este proyecto, con la misma regla: una
   descarga llana, una comprobación de huella y nada tuyo pegado
   a ella.
3. **Modelos de voz.** Cuando los descargas en los ajustes de
   voz, los modelos de voz se traen de las releases del
   proyecto abierto sherpa-onnx en GitHub, con la misma regla:
   cada archivo se comprueba contra su huella publicada antes de
   usarlo.

### De PC a PC (Wi-Fi local)

Los Mensajes NIDO hablan con tus contactos emparejados directo
por tu propia red local, nunca por internet. Nada de esto se pone
en marcha hasta que abres Mensajes NIDO y aceptas sus
condiciones. Desde entonces, mientras NIDO esté desbloqueado:

- Espera a tus contactos en un puerto aleatorio de tu dirección
  de la red local, y solo acepta conexiones de direcciones de la
  red local, nunca de internet.
- Se anuncia en esa red (DNS multidifusión, puerto 5353) con un
  nombre aleatorio que cambia en cada arranque y un tipo de
  servicio fijo: otros dispositivos de la misma red pueden ver
  que hay un NIDO, pero no quién eres.
- El saludo comprueba que el otro lado sea un contacto
  emparejado; un desconocido se rechaza. Los mensajes se cifran
  en tu máquina.
- La primera vez, Windows puede preguntar si NIDO puede usar las
  redes privadas; ese permiso es lo que deja que otro NIDO de tu
  Wi-Fi te encuentre.

Se detiene cuando NIDO se bloquea, y puedes detenerlo tú con el
botón de Mensajes NIDO; vuelve a ponerse en marcha la próxima vez
que desbloqueas NIDO. NIDO PC no usa Bluetooth. Cada conexión
local también aparece en el registro de red.

### Otras apps de esta computadora (API local)

La API local todavía no está en ninguna versión publicada. Está
apagada hasta que la enciendes en Ajustes, en Seguridad. Cuando
está encendida, y solo mientras NIDO esté desbloqueado:

- Escucha solo en esta computadora (127.0.0.1), en el puerto
  11470 salvo que elijas otro. Nunca escucha en tu red local ni en
  internet, y rechaza las peticiones que llegan desde una página
  web.
- Una app tiene que mandar la clave que NIDO crea la primera vez
  que la enciendes. La clave se guarda con tus ajustes, cifrada
  con tu bóveda, y puedes cambiarla cuando quieras; la anterior
  deja de valer en el acto.
- Una app con la clave puede preguntarle a NIDO lo mismo que tú,
  también sobre tus documentos y lo que NIDO recuerda por ti, y
  recibe las respuestas. NIDO no manda nada a ningún sitio por su
  cuenta, pero no puede controlar qué hace esa app con las
  respuestas después. Da la clave solo a apps de confianza.
- Cada respuesta sigue pasando por las comprobaciones de NIDO.
  Todo lo que NIDO vaya a hacer o guardar para esa app (una nota,
  un recordatorio, un dato, un contacto, un evento, un mensaje) te
  lo pregunta antes en la ventana de NIDO, y no pasa nada si dices
  que no o si nadie contesta.
- Lo que lee sin preguntar: tus notas, tu calendario, tus
  contactos, tus documentos, los paquetes, lo que NIDO recuerda y
  la lista de tareas que otras personas te pidieron aprobar, igual
  que cuando preguntas en el chat. Tus mensajes NIDO son la
  excepción: leerlos los marca como leídos, así que la app tiene
  que esperar antes tu sí en la ventana de NIDO.
- Sus preguntas y respuestas no se guardan como conversaciones en
  NIDO.

Se detiene cuando NIDO se bloquea o cuando la apagas. El registro
de red apunta cada vez que se enciende o se apaga, no las
preguntas.

Cada alfa se publica en las Releases de este repositorio, y
las actualizaciones siguen la misma regla que todo lo demás en
esta app: la app nunca busca actualizaciones por su cuenta.
Los instaladores publicados no traen hoy ninguna fuente de
actualización, así que la app no comprueba nada: «Acerca de»
lo dice, y las versiones nuevas se instalan a mano desde las
Releases, verificables como la primera. Si algún día se
activa una fuente de actualización, la comprobación solo
correrá cuando tú la pidas y solo leerá las releases de este
repositorio, y esta página lo dirá antes.

### Herramientas de otros programas (MCP)

Las herramientas MCP todavía no están en ninguna versión
publicada. NIDO no trae ningún programa MCP, y nada cambia hasta
que tú añades uno en Ajustes, junto a los permisos del agente.
Cuando añades uno:

- NIDO arranca ese programa cuando desbloqueas NIDO y lo cierra
  cuando NIDO se bloquea o se cierra. Lo arranca directamente,
  sin consola de comandos, y habla con él solo por la entrada y
  la salida estándar del programa: NIDO no abre ninguna conexión
  de red para esto.
- El programa funciona con los permisos de tu usuario. Por su
  cuenta puede usar internet o tus archivos, y NIDO no puede ni
  verlo ni limitarlo; no aparece en el registro de red. Añade
  solo programas en los que confíes.
- Sus herramientas solo se ofrecen en los turnos del chat. Cada
  vez que NIDO quiere usar una, te pregunta primero en la
  conversación, con el programa, la herramienta y los datos
  exactos que le enviaría, enteros. Una llamada con más de 8.000
  caracteres de datos no se pregunta ni se hace. Nada llega al
  programa si dices que no o si nadie responde, y no existe
  «permitir siempre».
- Lo que apruebas se envía a ese programa, y NIDO no puede
  controlar lo que el programa haga con ello después. Lo que el
  programa responde se trata como contenido no confiable.
- El programa recibe solo las pocas variables de entorno que
  necesita para arrancar, como dónde están los programas y tus
  carpetas; ninguna propia de NIDO.
- La lista de programas se guarda con tus ajustes, cifrada con
  tu bóveda.

## Lo que la app no hace nunca

- Nunca sube tus conversaciones, notas, documentos ni ningún
  contenido personal, ni a nosotros ni a nadie.
- Nunca crea un perfil tuyo, ni en la máquina ni en otro sitio,
  más allá de la memoria que tú mismo puedes ver, editar y borrar
  dentro de la app.
- Nunca contacta con ningún servicio de publicidad ni de
  analítica.
- Nunca escanea tu disco. Los documentos se leen solo donde tú
  apuntas la app, cuando los importas.

## El diagnóstico que tú eliges compartir

Si algo se rompe, la app puede preparar en tu máquina un resumen
corto de diagnóstico: versión de la app, sistema, memoria y el
modelo en uso. No contiene conversaciones, notas, nombres ni
documentos. Nada se envía: la app te enseña el texto entero, y
solo sale de tu máquina si tú lo copias y lo pegas en un reporte
de fallo.


## Reportar respuestas

Cada respuesta de la IA tiene un botón **Reportar**. Al pulsarlo
se abre tu propia app de correo con un borrador dirigido al
proyecto (la pregunta, la respuesta y la versión de la app). NIDO
no lo envía: tú lo lees, lo editas y decides si lo mandas. Cuando
el borrador se abre, la respuesta queda marcada como reportada en
tu máquina; si no se abre ninguna app de correo, no se marca nada
y puedes volver a intentarlo.

## Menores, cambios y preguntas

NIDO PC es una herramienta de propósito general y no recoge nada
de nadie, de ninguna edad, porque no recoge nada en absoluto.

Si esta política cambia, el cambio se verá en el historial de
este fichero en este repositorio. Las preguntas sobre privacidad
pueden abrirse como issue; lo sensible pertenece al canal privado
descrito en [SECURITY.es.md](SECURITY.es.md).
