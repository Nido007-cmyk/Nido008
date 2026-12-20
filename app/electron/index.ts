/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Entrada de producción del proceso principal de NIDO PC.
 *
 * La carcasa entera vive en shell.ts (ventana endurecida, permisos
 * denegados por defecto, arranque sin red silenciosa, guardia
 * contra la depuración remota, actualizador manual con su canal).
 * Los servicios de la app (services.ts: la bóveda con el registro
 * §8.9, el turno, los modelos, los ajustes) se instalan antes de
 * arrancar la carcasa, para que ningún canal quede sin atender
 * cuando la página despierte. El banco de pruebas tiene su
 * propia entrada (bench.ts) y su propio paquete
 * (CARCASA-BANCO-FUERA): esta entrada no lee ninguna variable
 * NIDO_BENCH*; el artefacto que E12 convertirá en instalador no
 * lleva el banco dentro.
 */
import {app, dialog} from "electron";
import os from "node:os";
import path from "node:path";
import {bootShell, claimSingleInstanceEarly} from "./shell.ts";
import {chosenLangIfLoaded, installServicesHead, noteExternalLink, noteLinkFromArgv, startServicesTail} from "./services.ts";
import {residentEnabledSync} from "./noticeShell.ts";
import {defaultLangForLocale} from "../../src/i18n/defaultLang.js";

// F-24, Pieza 2: la puerta de la excepción del
// principal (la opción B adoptada en §B-254 y cerrada
// en §B-265). Un solo registro, en el cuerpo del
// módulo, antes de que ninguna pieza pueda lanzar: su
// sola presencia retira el diálogo por defecto de
// Electron, que enseña la pila entera y no cierra la
// app. Los dos eventos entran a la misma puerta; el
// rechazo entra con su razón convertida en error. La
// puerta sirve el diálogo «NIDO PC» con la frase llana
// y el mensaje crudo del error (la pila nunca va de
// cara), espera defensivamente a que la app esté
// lista si aún no lo está, y sale siempre con
// app.quit(): la vía que cobra la estampa de salida
// limpia (§B-338). Sobrevivir sin declarar es el
// desenlace que esta pieza existe para cerrar. La
// bandera cierra la puerta tras la primera llegada:
// cualquier excepción durante la despedida es un
// no-op que deja morir al proceso.
let fatalDoorServed = false;
const FATAL_DETAIL_MAX = 400;

function fatalMessage(locale: string, detail: string): string {
    const lower = locale.toLowerCase();
    if (lower.startsWith("es"))
        return `NIDO encontró un problema interno y se va a cerrar. Todo lo que ya estaba guardado queda como estaba en este dispositivo.\n\n${detail}`;
    if (lower.startsWith("pt"))
        return `O NIDO encontrou um problema interno e vai fechar. Tudo o que já estava salvo fica como estava neste dispositivo.\n\n${detail}`;
    return `NIDO ran into an internal problem and will close. Everything already saved stays as it was on this device.\n\n${detail}`;
}

function onFatalMainError(err: unknown): void {
    if (fatalDoorServed)
        return;
    fatalDoorServed = true;
    // Auditoría 2026-12-15 (PF16): el detalle se acota (un mensaje
    // crudo puede ser enorme) y el idioma es el que la persona eligió
    // en NIDO si las preferencias ya se leyeron; si no, el del sistema.
    const raw = err instanceof Error ? err.message : String(err);
    const detail = raw.length > FATAL_DETAIL_MAX ? `${raw.slice(0, FATAL_DETAIL_MAX)}…` : raw;
    void (async () => {
        await app.whenReady().catch(() => undefined);
        dialog.showErrorBox("NIDO PC", fatalMessage(chosenLangIfLoaded() ?? app.getLocale(), detail));
        app.quit();
    })();
}

process.on("uncaughtException", (err) => {
    onFatalMainError(err);
});
process.on("unhandledRejection", (reason) => {
    onFatalMainError(reason instanceof Error ? reason : new Error(String(reason)));
});

// La carpeta de datos declarada (política de datos al
// desinstalar de E12, punto 1: carpeta única). En Windows
// los datos de la persona viven en %LOCALAPPDATA%\NIDO, y
// la carpeta userData de Electron queda dentro de ella,
// para que «los datos» sean una sola carpeta con un solo
// nombre en el instalador, en Ajustes y en la
// documentación. Este setPath va aquí, antes de que
// ninguna pieza lea la carpeta (installServices y la
// carcasa leen getPath("userData") al arrancar): su
// presencia sin su orden no cobra el cambio. En macOS y
// en Linux no hay desinstalador y sus rutas equivalentes
// se sellan en la pierna de cada plataforma; hasta
// entonces manda el valor por defecto de Electron.
if (process.platform === "win32") {
    const localAppData = process.env["LOCALAPPDATA"]
        ?? path.join(os.homedir(), "AppData", "Local");
    app.setPath("userData", path.join(localAppData, "NIDO"));
}

void (async () => {
    // Ronda 17 (cura H-1 de la caza post-E12): la
    // cerradura de instancia única se reclama en el
    // paso temprano de la carcasa, antes de instalar
    // servicio alguno: la segunda instancia sale sin
    // ejecutar la instalación entera, y el proceso que
    // se queda la corre una sola vez. Si el paso
    // devuelve falso (la guardia D-7 disparó, o la
    // cerradura la tiene la primera instancia), la
    // entrada termina aquí: ni servicios, ni diálogo
    // de error de arranque, ni carcasa.
    if (!claimSingleInstanceEarly({
        onSecondInstanceArgv: (argv) => noteLinkFromArgv(argv),
    })) {
        return;
    }
    try {
        await installServicesHead();
    } catch (err) {
        // El arranque no muere en silencio (auditoría del
        // arranque): si los servicios no se pueden instalar
        // (el directorio de datos no es escribible, por
        // ejemplo), la persona lo lee en un diálogo del sistema
        // antes de que la app se cierre, no una ventana que
        // nunca llega.
        const detail = err instanceof Error ? err.message : String(err);
        await app.whenReady().catch(() => undefined);
        // El idioma lo decide la escalera gobernada, como en
        // el resto de la carcasa; las tres letras quedan en
        // la tabla, al carácter.
        const message = {
            es: `NIDO no pudo preparar sus datos en este dispositivo y se va a cerrar.\n\n${detail}`,
            pt: `O NIDO não pôde preparar os dados neste dispositivo e vai fechar.\n\n${detail}`,
            en: `NIDO could not prepare its data on this device and will close.\n\n${detail}`,
        }[defaultLangForLocale(app.getLocale())];
        dialog.showErrorBox("NIDO PC", message);
        app.quit();
        return;
    }
    bootShell({
        singleInstance: true,
        residentEnabled: () => residentEnabledSync(),
        // E11 (paso 7): las dos llegadas del enlace: los
        // argumentos de la segunda instancia y open-url.
        onSecondInstanceArgv: (argv) => noteLinkFromArgv(argv),
        onOpenUrl: (url) => noteExternalLink(url),
    });
    // ARR-P3: la puerta ya está en pie; el bloque B de los
    // servicios (ejecutores, servidores y el resto de
    // canales) se instala en paralelo, sin esperarlo. El
    // desbloqueo y la creación de bóveda esperan su fin por
    // el cerrojo de servicesTailSettled.
    startServicesTail();
})();
