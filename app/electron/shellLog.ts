/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * shellLog.ts — el tope de los registros de la carcasa, como módulo
 * PURO (auditoría externa B-8): sin una sola importación de Electron,
 * para que la batería lo ejercite sin la carcasa entera.
 *
 * Los cuatro registros de shell.ts (ventanas, navegaciones, rechazos
 * del canal y descargas) eran listas sin tope durante toda la sesión:
 * una página que insistiera en navegar fuera los haría crecer sin
 * límite. Ahora cada uno guarda solo los últimos SHELL_LOG_CAP
 * intentos; los más viejos salen primero.
 */

export const SHELL_LOG_CAP = 200;

export function pushCapped<T>(list: T[], item: T, cap: number = SHELL_LOG_CAP): void {
    list.push(item);
    if (list.length > cap)
        list.splice(0, list.length - cap);
}
