/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Carcasa compartida de NIDO PC: lo que la entrada de producción
 * (index.ts) y la entrada del banco (bench.ts) comparten, para que
 * el banco ejerza exactamente la misma carcasa que la app entrega.
 *
 * Sellos de la casa que viven aquí:
 *  - Ventana endurecida: contextIsolation sí, nodeIntegration no,
 *    sandbox sí y DevTools cerrado (devTools: false, C-ATQ-6 de la
 *    auditoría de carcasa) (SEGURIDAD-PC §5.6). La suite de
 *    endurecimiento lo comprueba contra el paquete, no contra
 *    este fichero.
 *  - Permisos denegados por defecto (CARCASA-PERMISOS, C-ATQ-2):
 *    sin manejador, Chromium concede todos los permisos en
 *    silencio; aquí los dos manejadores (petición y comprobación)
 *    deniegan todo lo que no esté en PERMISSION_ALLOWLIST: la
 *    app pide solo lo que usa, al usarlo (SEGURIDAD-PC §5.7).
 *    La lista nació vacía y su único contenido es «media»,
 *    añadido por E9 (paso 1) para el dictado, con su gesto, en
 *    esta constante y en ninguna otra parte. Las
 *    ventanas de la casa usan la sesión por defecto; si una etapa
 *    futura trajera una segunda sesión, hereda la obligación de
 *    instalar estos mismos manejadores sobre ella.
 *  - Arranque sin red silenciosa (CARCASA-RED-ARRANQUE, C-ATQ-3):
 *    el DoH integrado de Chromium apagado por
 *    configureHostResolver como primera llamada del ready (la API
 *    lo rechaza antes de ready), y la actualización de
 *    componentes de Chromium desactivada por interruptor (palanca
 *    de la decisión D-3 de la tanda de arreglos). La guardia
 *    permanente es el censo de red saliente del banco.
 *  - Guardia de arranque (decisión D-7): si el lanzamiento trae el
 *    interruptor de depuración remota de Chromium
 *    (--remote-debugging-port o --remote-debugging-pipe), la app
 *    escribe el asiento en su registro y sale sin crear ventana.
 *    La casa ya retiró el --inspect de Node por la misma clase de
 *    motivo (R-2 del censo de herencia); este interruptor no queda
 *    en silencio.
 *  - La variable de desarrollo no manda en producción
 *    (CARCASA-DEVURL, C-ATQ-4; decisión D-4, vía B):
 *    VITE_DEV_SERVER_URL solo se lee cuando la app no está
 *    empaquetada; en el binario entregado se ignora entera, como
 *    si no existiera.
 *  - Ninguna navegación ni window.open sale del contenido local:
 *    todo se deniega y queda registrado. (El scaffold abría los
 *    enlaces en el navegador del sistema; eso es justo lo que el
 *    sello prohíbe.)
 *  - Actualizador SOLO manual (SEGURIDAD-PC §6.2): sin descarga
 *    automática, sin instalación al salir y sin comprobación al
 *    arranque ni en segundo plano. Comprobar es una acción
 *    explícita de la persona por el canal IPC
 *    «nido:check-for-updates», y solo eso dispara una
 *    comprobación. El canal sigue el patrón de la decisión D-8:
 *    validación de emisor (solo la ventana de la casa, solo desde
 *    su propia URL; lo demás se rechaza y queda registrado), una
 *    sola comprobación en vuelo compartida por las invocaciones
 *    concurrentes, y estado honesto: sin fuente configurada (no
 *    existe app-update.yml junto a los recursos; la fuente es de
 *    E12) el canal responde «no-update-source» sin llamar al
 *    actualizador, en lugar del éxito vacío que devolvía antes.
 *    La verificación de firma de electron-updater queda en su
 *    valor seguro por defecto: verifyUpdateCodeSignature jamás se
 *    pone en false (lo vigila la suite sobre el paquete).
 *  - La insignia de actualización del scaffold, que consultaba la
 *    API de GitHub en segundo plano, se retiró de la ventana por
 *    la misma regla: aquí no hay red silenciosa.
 *  - La vía de carga de modelos del scaffold (su RPC por birpc, su
 *    estado y su selector libre de fichero) se RETIRÓ entera con
 *    el censo de herencia (defecto D-1 de la auditoría de ataque
 *    3): cargaba cualquier GGUF sin catálogo ni huella y llamaba a
 *    getLlama() sin skipDownload. No queda ninguna RPC de modelos:
 *    el único cargador de la app es el núcleo de la casa
 *    (LocalEngine + loadPath), el mismo que ejerce el banco.
 */
import {fileURLToPath} from "node:url";
import path from "node:path";
import fs from "node:fs";
import {app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, screen, session} from "electron";
import {autoUpdater} from "electron-updater";
import {APP_PAGE_URL, APP_SCHEME, isAppUrl as isAppUrlPure} from "./appUrl";
import {pushCapped} from "./shellLog";
import {mediaRequestAllowed} from "./permissionPolicy";
import {writeFileDurable} from "../../src/security/durableFs.js";

export {APP_PAGE_URL, APP_SCHEME};

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The built directory structure
//
// ├─┬─┬ dist
// │ │ └── index.html
// │ ├─┬ dist-electron
// │ │ ├── index.js
// │ │ └── preload.mjs
//
process.env.APP_ROOT = path.join(__dirname, "..");

// CARCASA-DEVURL (decisión D-4, vía B): la guarda isPackaged cubre
// la lectura y, por tanto, sus tres consumos (la bendición de
// origen en isAppUrl, el loadURL de la ventana y VITE_PUBLIC).
export const VITE_DEV_SERVER_URL = app.isPackaged
    ? undefined
    : process.env["VITE_DEV_SERVER_URL"];
export const RENDERER_DIST = path.join(process.env.APP_ROOT, "dist");

process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL
    ? path.join(process.env.APP_ROOT, "public")
    : RENDERER_DIST;

// La página de la casa se sirve por un esquema propio y
// privilegiado (nido://), no por file://. Motivo (CARCASA-F7,
// desviación asentada de la tanda de arreglos): con el fusible
// GrantFileProtocolExtraPrivileges en DISABLE, que es el arreglo
// de C-ATQ-1, Chromium retira también la vía con la que la ventana
// cargaba su propia página desde el asar (loadFile muere con
// ERR_FILE_NOT_FOUND, probado sobre el paquete construido; la
// evidencia de volteo de la auditoría no comprobó el DOM de la
// página servida). Servir la interfaz por el esquema propio es la
// compensación: la página vive en un origen estándar y seguro sin
// ningún privilegio sobre file://, y un fetch suyo a ficheros
// locales sigue rechazado. El registro del esquema va a nivel de
// módulo porque Electron exige declararlo antes de ready.
protocol.registerSchemesAsPrivileged([{
    scheme: APP_SCHEME,
    privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true
    }
}]);

const APP_MIME_TYPES: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon",
    ".ttf": "font/ttf",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".wasm": "application/wasm"
};

// Sirve los ficheros de dist/ bajo el esquema de la casa. La ruta
// pedida se contiene dentro de RENDERER_DIST (ningún «..» sale) y
// lo que no existe responde 404: el manejador no es una ventana a
// disco, es la carpeta pública de la app y nada más. La lectura va
// por fs del proceso principal, que lee dentro del asar por la
// integración de Electron, sin pasar por el protocolo file:.
function installAppProtocol() {
    protocol.handle(APP_SCHEME, async (request) => {
        try {
            const url = new URL(request.url);
            if (url.host !== "app")
                return new Response("not found", {status: 404});
            const pathname = decodeURIComponent(url.pathname);
            const relative = pathname === "/" || pathname === ""
                ? "index.html"
                : pathname.replace(/^\/+/, "");
            const filePath = path.join(RENDERER_DIST, relative);
            if (filePath !== RENDERER_DIST &&
                !filePath.startsWith(RENDERER_DIST + path.sep))
                return new Response("not found", {status: 404});
            const data = await fs.promises.readFile(filePath);
            const contentType = APP_MIME_TYPES[path.extname(filePath).toLowerCase()] ??
                "application/octet-stream";
            return new Response(new Uint8Array(data), {
                headers: {"content-type": contentType}
            });
        } catch {
            return new Response("not found", {status: 404});
        }
    });
}

// La configuración de ventana que la suite de endurecimiento exige.
// Vive en una constante para que el informe del banco registre
// exactamente lo que el código empaquetado pasa a BrowserWindow.
export const WEB_PREFERENCES = {
    preload: path.join(__dirname, "preload.mjs"),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    devTools: false,
    scrollBounce: true,
    // F-06 (auditoría de Claude a PC, 27620e2): el corrector
    // ortográfico de Chromium queda APAGADO. Es la tercera
    // palanca nombrada contra el residuo de red de D-3 (la
    // consulta a redirector.gvt1.com al arrancar): las dos
    // de la decisión (disable-component-update y
    // disable-background-networking) se midieron agotadas
    // en su tanda y esta nunca se midió — grep spellcheck
    // daba 0 en todo el árbol. Sin corrector, Chromium no
    // tiene servicio de ortografía que consultar; el
    // veredicto sobre el residuo se cobra repitiendo el
    // censo saliente (CARCASA-RED-ARRANQUE) sobre el
    // paquete construido con este cambio, y queda asentado
    // en el registro de la cadena.
    spellcheck: false
} as const;

// Registros de la carcasa: los intentos que los guardias frenan y
// los rechazos del canal. El banco los vuelca en su informe; en
// producción quedan como el registro en memoria de la sesión.
export const windowOpenAttempts: {url: string, decision: string}[] = [];
export const navigationAttempts: {url: string, blocked: boolean}[] = [];
export const ipcRejectedAttempts: {channel: string, at: string}[] = [];
// Ronda 17 (cura H-4): los intentos de descarga que la
// guarda de la sesión frena, junto a sus tres hermanos.
export const downloadAttempts: {url: string, filename: string}[] = [];
// Auditoría externa B-8: cada registro guarda solo los últimos
// SHELL_LOG_CAP intentos (pushCapped, módulo puro shellLog.ts).

let win: BrowserWindow | null = null;

// E8 (paso 6): una salida de verdad en curso (before-quit):
// el cierre de la ventana que la acompaña no es un gesto de
// «ocultar a la bandeja».
let quitting = false;

export function isAppUrl(rawUrl: string): boolean {
    // La lógica vive en el módulo puro appUrl.ts (F-PC76); esta es su
    // envoltura con la URL de desarrollo de la carcasa ya resuelta.
    return isAppUrlPure(rawUrl, VITE_DEV_SERVER_URL);
}

// ---------------------------------------------------------------------
// Permisos (CARCASA-PERMISOS): denegar por defecto, en petición y
// en comprobación. La lista nace vacía; su único sitio es esta
// constante. Su primer y único contenido llega con E9 (paso 1):
// «media», para el dictado por voz, y solo se pide desde su
// gesto — el botón de dictado del composer, que es el único
// sitio de la app que llama a getUserMedia, al pulsarlo y
// nunca antes. En petición, «media» se dirime además por los
// tipos pedidos (hallazgo F): solo audio, con la política de
// permissionPolicy.ts; la cámara no se concede por ningún
// camino.
// ---------------------------------------------------------------------
export const PERMISSION_ALLOWLIST: ReadonlySet<string> = new Set(["media"]);

function installPermissionHandlers() {
    session.defaultSession.setPermissionRequestHandler(
        (webContents, permission, callback, details) => {
            if (!PERMISSION_ALLOWLIST.has(permission)) {
                callback(false);
                return;
            }
            // Auditoría 2026-12-15 (PS9): el micrófono solo para la
            // página de la casa, nunca para otro origen que acabe
            // dentro de una vista.
            if (!isAppUrl(details?.requestingUrl || webContents?.getURL() || "")) {
                callback(false);
                return;
            }
            // Hallazgo F de la auditoría: «media» funde el
            // micrófono y la cámara, y conceder por nombre
            // concedía también la cámara, que no es una
            // capacidad del app por ningún camino (el censo
            // de vídeo del producto es cero; el único
            // llamante de getUserMedia es el dictado, con
            // {audio: …} y desde su gesto). La petición se
            // dirime por los tipos pedidos, con la política
            // pura de permissionPolicy.ts: solo audio, y
            // fail-closed sin detalle. El manejador de
            // comprobación no puede estrecharse igual (no
            // recibe el detalle): su letra la gobierna el
            // dirimen de la suite de endurecimiento.
            if (permission === "media") {
                const mediaTypes = details && "mediaTypes" in details ? details.mediaTypes : undefined;
                callback(mediaRequestAllowed(mediaTypes));
                return;
            }
            callback(true);
        });
    session.defaultSession.setPermissionCheckHandler(
        (webContents, permission) =>
            PERMISSION_ALLOWLIST.has(permission) && webContents !== null && isAppUrl(webContents.getURL()));
}

// Ronda 17 (cura H-4 de la caza post-E12): la guarda de
// descargas. La cabecera de este fichero firma que
// ninguna navegación ni window.open sale del contenido
// local: todo se deniega y queda registrado;
// will-download era el único evento de la misma clase
// sin su pieza. Por esta vía no sale nada legítimo (las
// exportaciones las entrega el proceso principal
// copiando a Descargas, y el arrastre hacia fuera va
// por su canal), así que la guarda es denegación total,
// sin lista de paso: el evento se previene y el intento
// queda asentado en downloadAttempts, junto a los
// registros hermanos, con su línea de consola en su
// forma.
function installDownloadGuard() {
    session.defaultSession.on("will-download", (event, item) => {
        event.preventDefault();
        const url = item.getURL();
        pushCapped(downloadAttempts, {url, filename: item.getFilename()});
        console.log(`NIDO-SHELL DOWNLOAD-DENIED ${url}`);
    });
}

// Segunda auditoría de Claude a PC (F-03): la superficie de
// sesión del corrector, la única palanca de red del arranque
// nunca aplicada. La sesión por defecto nace con el corrector
// de Chromium habilitado y su descargador de diccionarios
// apuntando al CDN de Chromium; la palanca por ventana
// (spellcheck: false en WEB_PREFERENCES) no toca la sesión, y
// las tres palancas medidas antes que esta (las dos de línea
// de comandos y la de ventana) dejaron el residuo de
// redirector.gvt1.com idéntico. Aquí se apaga el corrector de
// la sesión entera, se vacía su lista de idiomas (sin idiomas
// no hay diccionario que pedir) y su URL de descarga se
// apunta a un destino que no resuelve por construcción (el
// TLD .invalid está reservado y jamás resuelve): aunque algo
// pidiera un diccionario, no hay servicio real al otro lado.
// La app no usa el corrector en ninguna superficie (la de
// ventana ya va apagada), así que apagarlo en la sesión no
// cambia ninguna letra visible. Si el residuo persiste con
// esto, su causa no es el corrector en ninguna de sus dos
// superficies: lo dirime el censo saliente gobernado, con
// sede en la Fase A.
function installSessionSpellcheckOff() {
    const ses = session.defaultSession;
    ses.setSpellCheckerEnabled(false);
    ses.setSpellCheckerLanguages([]);
    ses.setSpellCheckerDictionaryDownloadURL("https://nido.invalid/dictionaries/");
}

// ---------------------------------------------------------------------
// Actualizador en modo manual (ver cabecera). Los contadores
// existen para que el banco pueda probar que al arrancar no se
// comprueba nada, y distinguen peticiones de la persona de
// comprobaciones lanzadas de verdad (patrón D-8).
// ---------------------------------------------------------------------
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;
// DEP-01 (19-dic): la cadena de actualización va en la serie
// estable (electron-updater 6.8.12). La decisión de cabeceras
// entre orígenes que la alpha 7.0.0 exigía no existe en la serie
// estable: sin cabeceras de petición configuradas (la casa no
// configura ninguna), ninguna credencial viaja a la fuente ni a
// su redirección; la fuente es pública y no las necesita.
let updateChecksRequested = 0;
let updateChecksLaunched = 0;
let updateCheckInFlight: Promise<unknown> | null = null;

export function updaterState() {
    return {
        autoDownload: autoUpdater.autoDownload,
        autoInstallOnAppQuit: autoUpdater.autoInstallOnAppQuit,
        updateChecksRequested,
        updateChecksLaunched
    };
}

function updateSourceConfigured(): boolean {
    // En desarrollo (sin empaquetar) la comprobación pasa a
    // electron-updater, que usa su vía de desarrollo. Empaquetada,
    // la fuente existe solo si E12 dejó su app-update.yml junto a
    // los recursos del paquete.
    if (!app.isPackaged)
        return true;
    return fs.existsSync(path.join(process.resourcesPath, "app-update.yml"));
}

// D-8 (enmienda, cuarto productor): la dirección cruda de
// la fuente, leída del app-update.yml en el lanzamiento.
// Sin fichero que leer (la vía de desarrollo) o ilegible,
// la cadena vacía: un destino desconocido se asienta como
// ningún destino, nunca como uno inventado. El saneado lo
// hace el asentamiento, con el `sanitizeEndpoint` del
// almacén, para que la carcasa no cargue la cadena de la
// base al arrancar (la forma de services.ts).
function updateSourceUrl(): string {
    if (!app.isPackaged)
        return "";
    try {
        const raw = fs.readFileSync(path.join(process.resourcesPath, "app-update.yml"), "utf8");
        const m = /^url:\s*(\S+)\s*$/m.exec(raw);
        if (!m)
            return "";
        return m[1].replace(/^["']|["']$/g, "");
    } catch {
        return "";
    }
}

// El asentamiento de la comprobación en el registro de red:
// una sola entrada por comprobación, en su desenlace. Nunca
// rompe el canal: el registro es best-effort y sus tres
// estados honestos se responden igual con el almacén caído.
async function auditUpdateCheck(sourceUrl: string, error?: string): Promise<void> {
    try {
        const {networkAudit, sanitizeEndpoint} = await import("../../src/privacy/networkAudit.js");
        networkAudit.log({
            kind: "update_check",
            endpoint: sourceUrl === "" ? "" : sanitizeEndpoint(sourceUrl),
            assetId: "",
            bytesExpected: 0,
            bytesReceived: 0,
            ...(error !== undefined ? {error} : {})
        });
    } catch {
        // El registro nunca rompe lo auditado.
    }
}

function installUpdateChannel() {
    ipcMain.handle("nido:check-for-updates", async (event) => {
        // Validación de emisor: solo la ventana de la casa y solo
        // desde la URL de la app. Lo que no casa se rechaza y
        // queda registrado, sin contar como petición.
        const senderIsHouseWindow = win != null &&
            event.sender === win.webContents &&
            event.senderFrame != null &&
            isAppUrl(event.senderFrame.url);
        if (!senderIsHouseWindow) {
            pushCapped(ipcRejectedAttempts, {
                channel: "nido:check-for-updates",
                at: new Date().toISOString()
            });
            return {state: "rejected-sender"};
        }
        updateChecksRequested += 1;
        // Estado honesto: sin fuente no hay comprobación que
        // lanzar, y el canal lo dice en vez de resolver un éxito
        // vacío.
        if (!updateSourceConfigured()) {
            // D-8: la comprobación sin fuente también se
            // asienta, con destino vacío y sin error: la
            // tarjeta enseña que se comprobó y que no fue a
            // ningún sitio, para que el silencio de la v1 sea
            // comprobable y no ambiguo.
            await auditUpdateCheck("");
            return {state: "no-update-source"};
        }
        // Single-flight: las invocaciones concurrentes comparten
        // la comprobación en vuelo.
        if (!updateCheckInFlight) {
            updateChecksLaunched += 1;
            // D-8: el registro sigue a launched, no a
            // requested: dos peticiones concurrentes
            // comparten la comprobación en vuelo y asientan
            // una sola entrada, en su desenlace, con el
            // destino de la fuente capturado en el
            // lanzamiento.
            const sourceUrl = updateSourceUrl();
            updateCheckInFlight = autoUpdater.checkForUpdates()
                // H-2 (ronda 17): el mapeo dirime por
                // disponibilidad. `updateInfo` es la
                // versión ENCONTRADA, no la instalada: con
                // una versión más nueva fuera, la rama de
                // siempre la presentaba como la propia y
                // la letra decía «ya tienes la última»
                // con el número de la nueva. Y el nulo
                // (actualizador inactivo) resuelve
                // check-failed, nunca un checked vacío.
                .then((result) => {
                    if (result == null) {
                        return {
                            state: "check-failed",
                            error: "checkForUpdates resolved null (updater inactive)"
                        };
                    }
                    if (result.isUpdateAvailable) {
                        return {
                            state: "update-available",
                            version: result.updateInfo.version
                        };
                    }
                    return {state: "checked", version: app.getVersion()};
                })
                .catch((err) => ({state: "check-failed", error: String(err)}))
                .then(async (outcome: {state: string; version?: string | null; error?: string}) => {
                    await auditUpdateCheck(
                        sourceUrl,
                        outcome.state === "check-failed" ? outcome.error : undefined);
                    return outcome;
                })
                .finally(() => {
                    updateCheckInFlight = null;
                });
        }
        return updateCheckInFlight;
    });

    // F-13 (auditoría de Claude a PC): la pregunta de solo
    // lectura por la fuente. La tarjeta de versión pinta el
    // botón de comprobar solo si hay fuente; sin fuente
    // pinta la línea fija de comprobación manual, porque el
    // rótulo del botón prometía lo que su única salida
    // negaba. Este canal no comprueba nada: no cuenta como
    // petición, no asienta en el registro de red y no lanza
    // el actualizador; solo lee la misma existencia de
    // fichero que el canal de comprobación lee primero. No
    // es una comprobación en segundo plano: es la respuesta
    // a «¿hay fuente?» para pintar la superficie honesta.
    ipcMain.handle("nido:update-source", async (event) => {
        const senderIsHouseWindow = win != null &&
            event.sender === win.webContents &&
            event.senderFrame != null &&
            isAppUrl(event.senderFrame.url);
        if (!senderIsHouseWindow) {
            pushCapped(ipcRejectedAttempts, {
                channel: "nido:update-source",
                at: new Date().toISOString()
            });
            return {configured: false};
        }
        return {configured: updateSourceConfigured()};
    });
}

// ---------------------------------------------------------------------
// La ventana de la casa, con sus guardias.
// ---------------------------------------------------------------------
export interface ShellHooks {
    // Se llama una sola vez por ventana, cuando la página se
    // asienta: did-finish-load en el camino normal, o
    // did-fail-load si la navegación murió antes (la corrida
    // hostil del banco termina en página de error sin finish-load
    // y aun así necesita su única corrida).
    onPageSettled?: (window: BrowserWindow) => void;
    // Instancia única (VENTANA-LINUX §4.2): solo la entrada de
    // producción la pide; el banco lanza cuantas instancias
    // necesite su arnés sin pelearse con esta cerradura.
    singleInstance?: boolean;
    // E11 (paso 7): la segunda instancia entrega sus
    // argumentos a la primera (el enlace nido:// viaja en
    // ellos); la primera ya despertó y enfocó su ventana
    // en el manejador de abajo. Sin este gancho, la
    // llegada en caliente perdería el enlace.
    onSecondInstanceArgv?: (argv: string[]) => void;
    // E11 (paso 7): la llegada por open-url de macOS. Se
    // registra siempre; en Windows y Linux el sistema
    // entrega el enlace por los argumentos y este camino
    // no se ejecuta (su prueba es de la plataforma, con
    // sede en E12).
    onOpenUrl?: (url: string) => void;
    // E8 (paso 6): el residente en bandeja, consultado al
    // cerrar la ventana y en window-all-closed. Con residente,
    // cerrar oculta la ventana y el proceso sigue (es el mismo
    // proceso principal, con la ventana oculta); sin residente,
    // cerrar sale, como siempre. Salir de verdad (app.quit,
    // desde el menú de la bandeja o el SO) pasa por before-quit
    // y nunca queda atrapado por este gancho.
    residentEnabled?: () => boolean;
}

// E8 (paso 6): la ventana principal, para la bandeja y el clic
// de la notificación (enseñarla es su «Ver»).
export function getMainWindow(): BrowserWindow | null {
    return win;
}

export function showMainWindow(): void {
    if (!win)
        return;
    if (win.isMinimized())
        win.restore();
    win.show();
    win.focus();
}

// Ronda 17 (cura H-3 de la caza post-E12): el despertar
// de la segunda instancia, compartido por el paso
// temprano de abajo y por la vía de reserva de
// bootShell, para que las dos llegadas despierten por
// la misma puerta y no puedan divergir: la vía de la
// casa, showMainWindow (restaurar si está minimizada,
// enseñar, enfocar; su guarda de ventana nula la hace
// segura antes de que exista ventana), y tras el
// despertar, la entrega del enlace. El par en línea de
// antes (restaurar y enfocar sobre la ventana
// posiblemente oculta en la bandeja) enfocaba una
// ventana invisible.
function wakeForSecondInstance(hooks: ShellHooks, argv: string[]): void {
    showMainWindow();
    // E11 (paso 7): el enlace de la segunda instancia se
    // entrega a la primera por el gancho; la instancia
    // que sale no resuelve nada por su cuenta.
    hooks.onSecondInstanceArgv?.(argv);
}

// La bandera del paso temprano: si la cerradura ya se
// reclamó al arrancar, la rama de bootShell no vuelve
// a pedirla ni a registrar el manejador.
let singleInstanceClaimed = false;

// Ronda 17 (cura H-1 de la caza post-E12): el paso
// temprano de la instancia única, que la entrada
// invoca antes de instalar servicio alguno. La
// cerradura de Electron está diseñada para ser la
// primera llamada del proceso; pedirla al final de
// bootShell obligaba a la segunda instancia a ejecutar
// la instalación entera (la compleción del borrado
// interrumpido, los ejecutores de avisos y de tareas,
// la reaplicación del autostart, la bandeja del
// residente) antes de rendirse. El orden interno es el
// de la cabecera de la carcasa entera: primero la
// guardia D-7, después la cerradura. Devuelve falso
// cuando este proceso no debe seguir: la guardia
// disparó, o la cerradura la tiene la primera
// instancia y este sale sin haber instalado nada. El
// proceso que se queda corre la instalación una sola
// vez, que es donde la compleción del borrado
// interrumpido debe correr.
export function claimSingleInstanceEarly(hooks: ShellHooks = {}): boolean {
    // Guardia de arranque (decisión D-7): el mismo par
    // de interruptores que abre bootShell; si están, el
    // paso lo asienta en el registro y sale.
    if (app.commandLine.hasSwitch("remote-debugging-port") ||
        app.commandLine.hasSwitch("remote-debugging-pipe")) {
        console.error("NIDO-SHELL GUARDIA D-7: interruptor de depuración " +
            "remota presente en el lanzamiento; la app sale sin crear ventana");
        app.exit(1);
        return false;
    }
    if (!app.requestSingleInstanceLock()) {
        app.quit();
        return false;
    }
    singleInstanceClaimed = true;
    app.on("second-instance", (_event, argv) => {
        wakeForSecondInstance(hooks, argv);
    });
    return true;
}

// ---------------------------------------------------------------------
// El estado de la ventana (VENTANA-LINUX §4.2, tanda 14): fuera de
// la bóveda, en su propio fichero, con exactamente cinco claves
// (x, y, ancho, alto, maximizado). La primera ventana nace a
// 1200×800 (la cifra dirimida de I-06) con mínimo 640×480; un
// fichero corrupto o unos límites fuera de pantalla caen a la
// geometría por defecto, en claro y sin ruido.
// ---------------------------------------------------------------------
interface WindowState {
    x: number | null;
    y: number | null;
    width: number;
    height: number;
    maximized: boolean;
}

const DEFAULT_WINDOW_STATE: WindowState = {
    x: null,
    y: null,
    width: 1200,
    height: 800,
    maximized: false
};

function windowStatePath(): string {
    return path.join(app.getPath("userData"), "window-state.json");
}

function loadWindowState(): WindowState {
    try {
        const parsed = JSON.parse(fs.readFileSync(windowStatePath(), "utf8")) as Partial<WindowState>;
        const width = typeof parsed.width === "number" ? Math.max(640, Math.round(parsed.width)) : 1200;
        const height = typeof parsed.height === "number" ? Math.max(480, Math.round(parsed.height)) : 800;
        const x = typeof parsed.x === "number" ? Math.round(parsed.x) : null;
        const y = typeof parsed.y === "number" ? Math.round(parsed.y) : null;
        if (x != null && y != null) {
            const onScreen = screen.getAllDisplays().some((d) => {
                const a = d.workArea;
                return x < a.x + a.width && x + width > a.x && y < a.y + a.height && y + height > a.y;
            });
            if (!onScreen)
                return {...DEFAULT_WINDOW_STATE};
        }
        return {x, y, width, height, maximized: parsed.maximized === true};
    } catch {
        return {...DEFAULT_WINDOW_STATE};
    }
}

// UI-14 (T-UI-D): el fondo con el que nace la ventana sigue el
// tema guardado, para que quien usa Night Garden no arranque
// sobre el fondo del otro tema. Se lee del fichero de
// preferencias de la casa (nido-prefs.json, el que services
// escribe) con la misma forma que loadWindowState lee el suyo:
// lectura síncrona al crear la ventana y caída al valor por
// defecto si no hay nada legible. Los dos fondos son los
// tokens --bg de la hoja (index.css, generados desde
// tokens/nido.tokens.json): Daylight #F6F4EF y Night Garden
// #0E1411; src/desktop/tokens.test.ts vigila que
// coincidan. Sin tema guardado que leer (la primera vez,
// antes de cualquier ajuste), o con «Como el sistema», manda
// el tema del sistema operativo, que es el de nacimiento.
function startupBackgroundColor(): string {
    let theme: unknown;
    try {
        theme = (JSON.parse(
            fs.readFileSync(path.join(app.getPath("userData"), "nido-prefs.json"), "utf8")
        ) as { theme?: unknown }).theme;
    } catch {
        // Sin preferencias legibles manda el tema de nacimiento.
    }
    if (theme === "night") return "#0E1411";
    if (theme === "daylight") return "#F6F4EF";
    // «Como el sistema» (y sin tema guardado, que es lo mismo
    // desde la UI común): el tema que pide el sistema operativo.
    return nativeTheme.shouldUseDarkColors ? "#0E1411" : "#F6F4EF";
}

function saveWindowState(win: BrowserWindow): void {
    try {
        const bounds = win.getNormalBounds();
        const state: WindowState = {
            x: bounds.x,
            y: bounds.y,
            width: bounds.width,
            height: bounds.height,
            maximized: win.isMaximized()
        };
        // Durable, nunca directo (cura de la cola de PC,
        // espejo del #473 del móvil): temporal con nombre
        // propio y renombrado, para que un corte al cerrar no
        // deje el JSON a medias. El temporal fijo
        // (window-state.json.tmp) está en el censo del borrado
        // total, como el propio fichero.
        const statePath = windowStatePath();
        writeFileDurable(statePath, JSON.stringify(state), { tmpPath: `${statePath}.tmp` });
    } catch {
        // El estado de la ventana es una comodidad, no un dato: si
        // no se puede guardar, la próxima ventana nace por defecto.
    }
}

// F-24 (Pieza 1): la frase de la segunda muerte del
// renderizador, en forma pura (horquilla dirimida en
// §B-338: el instrumento de la letra es el compositor
// puro, como defaultLangForLocale gobierna la suya). La
// escalera es la gobernada de la casa: es→es, pt→pt,
// resto→en, sobre el locale que la carcasa le pasa
// (app.getLocale()). La frase promete solo el cierre;
// el detalle que la acompaña en el diálogo lo cerca la
// puerta (la razón cruda, nunca códigos ni URLs).
export function rendererRecoveryMessage(locale: string): string {
    const lower = locale.toLowerCase();
    if (lower.startsWith("es"))
        return "NIDO tuvo un problema y se va a cerrar.";
    if (lower.startsWith("pt"))
        return "O NIDO teve um problema e vai fechar.";
    return "NIDO ran into a problem and will close.";
}

function createWindow(hooks: ShellHooks) {
    const state = loadWindowState();
    win = new BrowserWindow({
        icon: path.join(process.env.VITE_PUBLIC, "app-icon.png"),
        webPreferences: WEB_PREFERENCES,
        title: "NIDO PC",
        backgroundColor: startupBackgroundColor(),
        width: state.width,
        height: state.height,
        ...(state.x != null && state.y != null ? {x: state.x, y: state.y} : {}),
        minWidth: 640,
        minHeight: 480
    });
    if (state.maximized)
        win.maximize();
    win.on("close", (event) => {
        if (win)
            saveWindowState(win);
        // E8 (paso 6): con el residente encendido, cerrar la
        // ventana la oculta a la bandeja y el proceso sigue;
        // una salida de verdad (before-quit ya disparado) no
        // se intercepta.
        if (!quitting && hooks.residentEnabled?.()) {
            event.preventDefault();
            win?.hide();
        }
    });

    // Ninguna ventana nueva: ni a contenido local ni a fuera. Todo
    // intento queda registrado para la suite de endurecimiento.
    win.webContents.setWindowOpenHandler(({url}) => {
        pushCapped(windowOpenAttempts, {url, decision: "deny"});
        console.log(`NIDO-SHELL WINDOW-OPEN-DENIED ${url}`);
        return {action: "deny"};
    });

    // Ninguna navegación fuera de la propia página de la app.
    win.webContents.on("will-navigate", (event, url) => {
        if (!isAppUrl(url)) {
            event.preventDefault();
            pushCapped(navigationAttempts, {url, blocked: true});
            console.log(`NIDO-SHELL NAVIGATION-BLOCKED ${url}`);
        }
    });

    // Auditoría externa B-3: la misma guardia para los marcos
    // (will-frame-navigate también ve los subframes, que
    // will-navigate no ve) y para las redirecciones de servidor.
    // Hoy los tapa la CSP (default-src 'self' cubre frame-src); con
    // esto la carcasa tiene sus dos capas también aquí.
    win.webContents.on("will-frame-navigate", (event) => {
        if (!isAppUrl(event.url)) {
            event.preventDefault();
            pushCapped(navigationAttempts, {url: event.url, blocked: true});
            console.log(`NIDO-SHELL FRAME-NAVIGATION-BLOCKED ${event.url}`);
        }
    });
    win.webContents.on("will-redirect", (event, url) => {
        if (!isAppUrl(url)) {
            event.preventDefault();
            pushCapped(navigationAttempts, {url, blocked: true});
            console.log(`NIDO-SHELL REDIRECT-BLOCKED ${url}`);
        }
    });

    if (hooks.onPageSettled) {
        const onPageSettled = hooks.onPageSettled;
        let settled = false;
        const settle = () => {
            if (settled)
                return;
            settled = true;
            onPageSettled(win!);
        };
        win.webContents.on("did-finish-load", settle);
        win.webContents.on("did-fail-load", settle);
    }

    // F-24 (Pieza 1): la puerta de recarga gobernada ante
    // la muerte del renderizador. Máquina de estados por
    // ventana: la bandera nace con la ventana y no se
    // rearma jamás (ni la página recargada la repone). La
    // primera muerte asienta razón y código en la marca
    // de registro de la carcasa y recarga una vez; la
    // segunda compone el diálogo de la casa con la frase
    // gobernada y el detalle cercado (la razón cruda; de
    // la boca de carga, su token de error; nunca el
    // código numérico ni la URL validada), y sale por la
    // vía que cobra la estampa de salida limpia.
    // Servido el diálogo, la puerta queda cerrada. Lo
    // que no es muerte no es nada: la salida limpia del
    // proceso hijo, el fallo de carga abortado o de
    // subframe, y todo evento tras el cierre deliberado
    // de la ventana o con su contenido destruido.
    let recoverySpent = false;
    let recoveryServed = false;
    let windowGone = false;
    const contents = win.webContents;
    win.on("closed", () => {
        windowGone = true;
    });
    const onRendererDeath = (detail: string, code: string) => {
        if (recoveryServed || windowGone || contents.isDestroyed())
            return;
        if (!recoverySpent) {
            recoverySpent = true;
            console.log(`NIDO-SHELL RENDERER-RECOVERY recarga detail=${detail} code=${code}`);
            contents.reload();
            return;
        }
        recoveryServed = true;
        console.log(`NIDO-SHELL RENDERER-RECOVERY dialogo detail=${detail} code=${code}`);
        dialog.showErrorBox("NIDO PC", `${rendererRecoveryMessage(app.getLocale())}\n\n${detail}`);
        app.quit();
    };
    win.webContents.on("render-process-gone", (_event, details) => {
        if (details.reason === "clean-exit")
            return;
        onRendererDeath(details.reason, String(details.exitCode));
    });
    win.webContents.on("did-fail-load", (_event, errorCode, errorDescription, _validatedURL, isMainFrame) => {
        if (!isMainFrame || errorCode === -3)
            return;
        onRendererDeath(errorDescription, String(errorCode));
    });

    if (VITE_DEV_SERVER_URL)
        void win.loadURL(VITE_DEV_SERVER_URL);
    else
        void win.loadURL(APP_PAGE_URL);
}

// ---------------------------------------------------------------------
// Arranque compartido: lo llaman las dos entradas, y solo ellas.
// ---------------------------------------------------------------------
export function bootShell(hooks: ShellHooks = {}) {
    // Guardia de arranque (decisión D-7): el interruptor de
    // depuración remota entrega la página a cualquier proceso
    // local que lo pida; con él presente, la app lo asienta en su
    // registro y sale sin crear ventana.
    if (app.commandLine.hasSwitch("remote-debugging-port") ||
        app.commandLine.hasSwitch("remote-debugging-pipe")) {
        console.error("NIDO-SHELL GUARDIA D-7: interruptor de depuración " +
            "remota presente en el lanzamiento; la app sale sin crear ventana");
        app.exit(1);
        return;
    }

    // Instancia única (VENTANA-LINUX §4.2): la segunda instancia
    // no abre otra ventana ni otra bóveda; despierta a la primera
    // y sale. El menú de la aplicación se retira entero: la
    // superficie de NIDO no vive en una barra de menús.
    // Ronda 17 (cura H-1): esta rama es la vía de reserva
    // de quien no pasó por el paso temprano
    // (claimSingleInstanceEarly); si el paso ya reclamó,
    // la bandera manda y la rama no vuelve a pedir la
    // cerradura ni a registrar el manejador.
    Menu.setApplicationMenu(null);
    if (hooks.singleInstance && !singleInstanceClaimed) {
        if (!app.requestSingleInstanceLock()) {
            app.quit();
            return;
        }
        app.on("second-instance", (_event, argv) => {
            wakeForSecondInstance(hooks, argv);
        });
    }

    // E11 (paso 7): el cliente de protocolo declarado del
    // esquema nido. La app se anuncia al sistema como la
    // que abre los enlaces nido:// (su registro en el
    // sistema instalado es la partida de E12; aquí vive la
    // declaración y el manejo). La llegada es por los
    // argumentos (instancia única) en Windows y Linux, y
    // por open-url en macOS.
    if (process.defaultApp) {
        app.setAsDefaultProtocolClient("nido", process.execPath, [
            path.resolve(process.argv[1]),
        ]);
    } else {
        app.setAsDefaultProtocolClient("nido");
    }
    app.on("open-url", (event, url) => {
        event.preventDefault();
        hooks.onOpenUrl?.(url);
    });

    // Arranque sin red silenciosa (CARCASA-RED-ARRANQUE): la
    // actualización de componentes de Chromium, desactivada por
    // interruptor antes de ready, que es donde Chromium lo lee
    // (primera palanca de la decisión D-3). El censo saliente la
    // vio insuficiente sobre la app ya viva (la consulta a
    // redirector.gvt1.com seguía saliendo), así que la tanda
    // agota también la segunda palanca de D-3,
    // disable-background-networking, que apaga de una pieza la
    // red de fondo de Chromium (no solo los componentes); el
    // censo dirime si con las dos basta o queda residuo firmado.
    // El DoH integrado se apaga en el whenReady de más abajo: la
    // API de Electron 45 rechaza configureHostResolver antes de
    // ready («cannot be called before the app is ready», cazado
    // en la primera corrida de esta tanda: la app moría en el
    // arranque sin crear ventana), así que va como primera
    // llamada del ready, antes de crear ninguna ventana y de que
    // la casa resuelva nombre alguno.
    app.commandLine.appendSwitch("disable-component-update");
    app.commandLine.appendSwitch("disable-background-networking");

    installUpdateChannel();

    // La salida de verdad marca su bandera antes de que
    // ninguna ventana se cierre: el residente no la atrapa.
    app.on("before-quit", () => {
        quitting = true;
    });

    // Quit when all windows are closed, except on macOS — and
    // except with the resident on (E8, paso 6): the process is
    // the resident, and it leaves through Quit, not through
    // the window.
    app.on("window-all-closed", () => {
        if (process.platform !== "darwin" && !hooks.residentEnabled?.()) {
            app.quit();
            win = null;
        }
    });

    app.on("activate", () => {
        // On OS X it's common to re-create a window in the app when
        // the dock icon is clicked and there are no other windows
        // open.
        if (BrowserWindow.getAllWindows().length === 0)
            createWindow(hooks);
    });

    app.whenReady().then(() => {
        app.configureHostResolver({secureDnsMode: "off"});
        installPermissionHandlers();
        installDownloadGuard();
        installSessionSpellcheckOff();
        if (!VITE_DEV_SERVER_URL)
            installAppProtocol();
        createWindow(hooks);
    });
}
