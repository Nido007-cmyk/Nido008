/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Tanda del rojo de modelos, paso 3 · CM-1 y la letra:
 * el freno selectivo en las dos filas y la segunda
 * letra del rojo. La forma de la casa para la vista
 * (PC no tiene arnés de componentes: contratos sobre
 * la fuente, con la fragilidad declarada, y el gesto
 * en vivo lo firma la auditoría final sobre el
 * instalado).
 *
 * El defecto, en tres piezas de App.tsx: `fitText`
 * pinta una sola letra para todo rojo
 * (`recommendationNoFit`, una afirmación sobre la
 * computadora para un veredicto que puede ser solo
 * del instante); `searchActionButton` frena los
 * gestos que inician transferencia ante CUALQUIER
 * rojo (CM-1, el defecto entero que la 0.1.116 curó
 * en el móvil); y `actionButton`, la fila LLM, no
 * frena nunca: ofrece descargar hasta en rojo de
 * aparato, los gigabytes muertos que el móvil dejó
 * de prometer en la 0.1.92.
 *
 * La forma adoptada es la del móvil al detalle: la
 * fuente viaja con el veredicto; la letra se parte
 * en dos; el gesto que inicia transferencia solo se
 * frena en rojo de aparato, con la regla defensiva
 * `deviceRed = red && redSource !== "moment"` (un
 * rojo sin fuente se lee como de aparato, la
 * conducta histórica); y reanudar en rojo de
 * momento es el remedio, no un gesto a frenar. El
 * freno de PC es desactivar el botón, no esconderlo:
 * la forma que su fila de búsqueda ya usa desde M-1.
 *
 * La letra que nace es la sellada del móvil, literal
 * en los tres idiomas (ningún calco nuevo), y nace
 * con consumidor vivo en este mismo paso (`fitText`).
 * Paridad medida contra la punta de ejecución: la
 * prep firmó 419 sobre su punta; la campaña sumó
 * claves desde entonces y la punta de esta tanda
 * trae 428 por local, así que la paridad cobrada es
 * 429 (asentado en el checkpoint de la tanda).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";

const appSrc = readAppSource();
const locales: Record<string, Record<string, string>> = {};
for (const lang of ["es", "en", "pt"]) {
  const parsed = JSON.parse(
    readFileSync(path.join(process.cwd(), "src", "i18n", "locales", `${lang}.json`), "utf8"),
  ) as Record<string, unknown>;
  locales[lang] = parsed["pcSurface"] as Record<string, string>;
}

function cut(from: string, to: string): string {
  const a = appSrc.indexOf(from);
  expect(a, `ancla no encontrada: ${from}`).toBeGreaterThanOrEqual(0);
  const b = to === "" ? -1 : indexOfTopLevel(appSrc, to, a + from.length);
  return appSrc.slice(a, b === -1 ? undefined : b);
}

const fitTextSrc = cut("function fitText(", "\n}\n");
const modelsTab = cut("function ModelsTab", "\nfunction ");
const m1Comment = cut("A-U4 (piezas 4 y M-1)", "const searchActionButton");
const searchFn = cut("const searchActionButton", "const actionButton");
const actionFn = cut("const actionButton", "\n  return (");
const modelInfo = cut("interface ModelInfo {", "\n}\n");
const count = (haystack: string, needle: string): number =>
  haystack.split(needle).length - 1;

const BRAKE = 'const brake = disabled || (m.fit === "red" && m.redSource !== "moment");';

describe("tanda del rojo · paso 3 · el freno selectivo y la segunda letra (CM-1)", () => {
  it("1 · las tres letras al carácter: pcSurface.fitRedMoment es la letra sellada del móvil en es/en/pt, con paridad de 459 claves por local", () => {
    expect(locales["es"]["fitRedMoment"]).toBe("Ahora mismo no hay memoria libre suficiente");
    expect(locales["en"]["fitRedMoment"]).toBe("Not enough free memory right now");
    expect(locales["pt"]["fitRedMoment"]).toBe("Agora não há memória livre suficiente");
    const counts = ["es", "en", "pt"].map((l) => Object.keys(locales[l]).length);
    // Nota de sucesión (2026-11-27, tanda del canal
    // D-1(a)): el pin nació en 429 en esta tanda y la
    // letra de la vuelta con el respaldo (11 claves
    // nuevas ×3) lo deja en 440; la paridad entre
    // locales es lo que el pin guarda.
    // Nota de sucesión (2026-11-27, UI A): las 8 claves
    // del gestor de modelos (5 de UI-4 y 3 de UI-1, ×3)
    // lo dejan en 448.
    // Nota de sucesión (2026-11-27, UI B · UI-5): las
    // 3 claves del toast con deshacer
    // (conversationDeleted, undoAction, toastDismiss,
    // ×3) lo dejan en 451.
    // Nota de sucesión (2026-11-27, UI B · UI-2): las
    // 4 claves del tiempo en palabras (los tres grupos
    // de recientes y la tabla de meses, ×3) lo dejan
    // en 455.
    // Nota de sucesión (2026-11-28, H-3): las 3 claves
    // de la superficie de emergencias bloqueada
    // (emergencyLockedOpen, emergencyLockedBody,
    // emergencyLockedBack, ×3) lo dejan en 458.
    // Nota de sucesión (2026-11-28, H-2 del
    // reempaque): la clave de la versión más nueva
    // (updatesAvailable, ×3) lo deja en 459.
    // Nota de sucesión (2026-11-28, ronda 14 · H-2):
    // la clave de la guarda de vuelo de paquetes
    // (packsBusy, ×3) lo deja en 460.
    // Nota de sucesión (2026-11-28, ronda 15 · H-2
    // y H-3): las tres claves de los avisos de
    // documentos (docsEvicted,
    // libDocsWarnOcrTruncated,
    // libDocsWarnImageTooManyPixels, ×3) lo dejan
    // en 463.
    // Nota de sucesión (2026-11-28, #118-B · casa
    // Evaluation): las 43 claves de la casa (la
    // entrada, el banco, los cuatro grupos, las
    // perillas del Motor con la letra del adaptativo
    // y las puertas, ×3) lo dejan en 506.
    // Nota de sucesión (2026-11-28, ronda de curas
    // de la auditoría de #118-B · E-2): la clave de
    // la parada del banco (evalBenchStop, ×3) lo
    // deja en 507.
    // Nota de sucesión (2026-11-28, ronda de
    // superficies · Press): las tres claves de la
    // tercera salida del menú de exportar
    // (exportAsPdf, exportPdfFailed, pressFaceLabel,
    // ×3) lo dejan en 510.
    // Nota de sucesión (2026-11-28, ronda de
    // superficies · Editar respuestas): las seis
    // claves de la edición (editAnswer,
    // editAnswerSave, editAnswerCancel, answerEdited,
    // editAnswerEmpty, editAnswerFailed, ×3) lo dejan
    // en 516.
    // Nota de sucesión (2026-11-29, ronda de curas
    // del bucle · B-3): las siete claves muertas del
    // censo B-3 (agendaDeclaredTitle,
    // agendaDeclaredBody, learnDeclaredBody,
    // memoryEnabled, modelLoadAction,
    // recommendationBudget, recommendationSize, ×3)
    // retiradas lo dejan en 509.
    // Nota de sucesión (2026-11-30, auditoría final
    // · §B-184): las dos claves de la paridad de la
    // tarjeta (fitYellowDetail y
    // measuredProvenContext, ×3) lo dejan en 511.
    // Nota de sucesión (2026-12-02, segunda
    // auditoría · F-21): las tres claves de los
    // avisos por fichero del multifichero
    // (libDocsWarnTooLarge, libDocsWarnTooManyChunks,
    // libDocsWarnScannedNoOcr, ×3) lo dejan en 514.
    // Nota de sucesión (2026-12-02, segunda
    // auditoría · gestos A-3): la clave de la caída
    // con la bóveda bloqueada (dropLocked, ×3) lo
    // deja en 515.
    // Nota de sucesión (2026-12-02, segunda
    // auditoría · gestos, commit B): la clave del
    // arrastre de paquetes que nombra los ficheros
    // no importados (packsDropIgnored, ×3) lo deja
    // en 516.
    // Nota de sucesión (2026-12-02, segunda
    // auditoría · reindexado): la clave de los
    // trozos que no se pudieron indexar
    // (libDocsSkipped, ×3) lo deja en 517.
    // Nota de sucesión (tanda 16, cura F-13): la
    // clave de la línea de la fuente manual de
    // actualizaciones (updatesManualLine, ×3, en
    // ac79a34) lo deja en 518; su re-firma quedó
    // pendiente entonces y se cobra ahora.
    // Nota de sucesión (CPC-3): la familia
    // vaultMemory* de la memoria portable (37 claves
    // por local) lo deja en 555.
    // Nota de sucesión (2026-12-07, cura PC n.º 4 ·
    // CM-1 y marca de reporte): las cuatro claves
    // del reporte de respuestas (reportAnswer,
    // reportAnswerDone, reportAnswerHint,
    // reportAnswerNoMail, ×3) lo dejan en 559.
    // Nota de sucesión (A-1, Mensajes NIDO reales en
    // PC): la sede declarada de NIDO deja paso al
    // panel y sus dos claves (nidoDeclaredTitle,
    // nidoDeclaredBody, ×3) se retiran: 557.
    // Nota de sucesión (2026-12-12, UI común): la clave del nombre del nav
    // de secciones (navLandmark, ×3) y la del tema «Como el sistema»
    // (themeSystem, ×3) lo dejan en 559.
    // Nota de sucesión (2026-12-12, curas de la auditoría 0.1.146 del
    // móvil · C-01): la clave de «Ver mensajes anteriores»
    // (loadEarlier, ×3) lo deja en 560.
    // Nota de sucesión (2026-12-15, auditoría · cifras de la fuente): el
    // aviso de cifra distinta a la de la fuente (numberConflict, ×3) lo
    // deja en 561.
    // Nota de sucesión (2026-12-15, auditoría PF19): el ajuste que no
    // se guardó y el enlace que no se abrió (settingNotSaved,
    // openExternalFailed, ×3) lo dejan en 563.
    // Nota de sucesión (2026-12-15, auditoría · seguridad PC): el aviso
    // de contraseña de bóveda que no abre al exportar
    // (vaultExportReauthFailed, ×3) lo deja en 564.
    // Nota de sucesión (2026-12-15, auditoría · accesibilidad PC): el
    // aviso de respuesta lista, el fallo de la puerta de la bóveda y los
    // dos tiradores de ancho (answerReady, vaultGateFailed,
    // resizeSidebar, resizeSources, ×3) lo dejan en 568.
    // Nota de sucesión (2026-12-15, auditoría · paridad PC, PA19): el
    // respaldo del móvil que se nombra como tal en lugar de «dañado»
    // (vaultRestoreFromPhone, ×3) lo deja en 569 (568 de la accesibilidad más esta).
    // Nota de sucesión (2026-12-16, visión en PC): la sección de
    // Modelos para preguntar sobre fotos (roleVision, photoTitle,
    // photoNote, photoLanguages, photoProjectorFor, ×3) lo deja en 574.
    // Nota de sucesión (2026-12-16, decodificación especulativa en PC):
    // el ajuste del borrador en el grupo Motor (evalSpeculativeActive,
    // evalSpeculativeEffect, evalSpeculativeLabel, evalSpeculativePair,
    // evalSpeculativePairs, evalSpeculativeStats, ×3) lo deja en 580
    // (574 de la visión más estas 6).
    // Nota de sucesión (2026-12-19, tanda J · EV-P3): las tres
    // claves del aviso de datos no leídos al desbloquear
    // (dataNoticeTitle, dataNoticeUnreadable, dataNoticeCorrupt,
    // ×3) lo dejan en 583.
    // Nota de sucesión (2026-12-21, F6-3 y F6-7): las dos razones de
    // «no cabe» (vaultNoSpace, packsReasonNoSpace, ×3) lo dejan en 585.
    expect(counts[0]).toBe(585);
    expect(counts[1]).toBe(counts[0]);
    expect(counts[2]).toBe(counts[0]);
  });

  it("2 · fitText parte la letra por la fuente: la del momento solo bajo redSource === \"moment\" y la de aparato como la otra orilla, con la regla defensiva", () => {
    expect(fitTextSrc).toContain("redSource: string | null | undefined");
    const momentAt = fitTextSrc.indexOf('redSource === "moment"');
    expect(momentAt).toBeGreaterThan(-1);
    const letterAt = fitTextSrc.indexOf('P("fitRedMoment")', momentAt);
    expect(letterAt).toBeGreaterThan(momentAt);
    expect(fitTextSrc).toContain('P("recommendationNoFit")');
  });

  it("3 · la fila de búsqueda frena por aparato: el freno cobra la fuente y el comentario de M-1 dice la regla nueva", () => {
    expect(searchFn).toContain(BRAKE);
    expect(searchFn).not.toContain('const brake = disabled || m.fit === "red";');
    expect(m1Comment).toContain("solo el rojo de aparato frena");
  });

  it("4 · la fila LLM gana el freno: las cuatro ramas que inician transferencia llevan disabled={brake} con la misma expresión de la fuente", () => {
    expect(actionFn).toContain(BRAKE);
    expect(count(actionFn, "disabled={brake}")).toBe(4);
  });

  it("5 · guarda: lo que no se frena — Pausar conserva su forma sin desactivar en las dos filas, y Descartar y Usar conservan disabled={disabled}", () => {
    const pauseSnippet = '<Button label={P("actionPause")} icon="pause" variant="secondary" onClick={() => void window.nido.modelDownloadPause(m.id)';
    expect(searchFn).toContain(pauseSnippet);
    expect(actionFn).toContain(pauseSnippet);
    expect(count(searchFn, "disabled={disabled} onClick={() => void discard(m.id)}")).toBe(1);
    expect(count(actionFn, "disabled={disabled} onClick={() => void discard(m.id)}")).toBe(1);
    expect(count(actionFn, "disabled={disabled} onClick={() => void load(m.id, false)}")).toBe(2);
  });

  it("6 · guarda de coherencia: ModelInfo declara redSource, las cinco llamadas a fitText pasan la fuente de su tarjeta y ninguna letra de rojo se pinta fuera de fitText", () => {
    expect(modelInfo).toContain("redSource?:");
    // La fila del modelo de visión (preguntar sobre fotos) suma la cuarta llamada de fila.
    expect(count(appSrc, "fitText(m.fit, m.redSource, P)")).toBe(4);
    expect(appSrc).toContain("fitText(recFit, recCard?.redSource ?? null, P)");
    // Ninguna letra de rojo fuera de fitText: cada
    // aparición de las dos claves pintadas vive en su
    // corte.
    for (const key of ["fitRedMoment", "recommendationNoFit"]) {
      expect(count(appSrc, `P("${key}")`), key).toBe(count(fitTextSrc, `P("${key}")`));
    }
  });
});

describe("tanda del rojo · paso 5 · el refresco al foco (CM-4)", () => {
  it("7 · el efecto de foco existe: ModelsTab registra focus y visibilitychange llamando a pull(true), con la limpieza al desmontar", () => {
    expect(modelsTab).toContain('window.addEventListener("focus", onFocus)');
    expect(modelsTab).toContain('document.addEventListener("visibilitychange", onVisibility)');
    expect(modelsTab).toContain('document.visibilityState === "visible"');
    expect(modelsTab).toContain('window.removeEventListener("focus", onFocus)');
    expect(modelsTab).toContain('document.removeEventListener("visibilitychange", onVisibility)');
  });

  it("8 · guarda: sin segundo sondeo — el efecto de los 600 ms conserva su puerta (anyDownloading) y el montaje conserva sus dos pulls", () => {
    expect(modelsTab).toContain("if (!anyDownloading) return;");
    expect(modelsTab).toContain("setInterval(() => void pull(true), 600)");
    expect(modelsTab).toContain("void pull(true);");
    expect(modelsTab).toContain("void pull(false);");
  });
});
