/**
 * La capa de texto para personas de los avisos del turno (§1.5:
 * ningún código crudo en pantalla). Los avisos conocidos se dicen
 * en llano; uno desconocido se enseña como aviso interno genérico,
 * nunca como su código. El dato crudo queda en el resultado del
 * turno, que es donde la pasada lo cobra.
 *
 * Módulo puro propio desde la repetición 2 del barrido pre-E12
 * (avisos §D): la función vivía encerrada en App.tsx, sin
 * batería que la cubriera; su batería vive en
 * app/electron/warningText.test.ts, contra los tres locales
 * reales, con la guarda-censo que exige que todo código nacido
 * en el ejecutor o el pipeline tenga aquí su rama o su
 * exención nombrada.
 *
 * El vocabulario entero, en su forma dirimida (el plegado):
 *  - «model-unavailable:<id>» dice que el modelo no cargó.
 *  - «generate-step-failed-no-model» no gana frase propia: si
 *    el turno ya trae un «model-unavailable», su verdad entera
 *    ya la dice esa frase, y componer las dos era la pareja
 *    contradictoria; nacido solo, cae en la de sin modelo.
 *  - «no-generate-step:no-model-available» dice que no hubo
 *    modelo disponible.
 *  - «embeddings-not-loaded» dice que la búsqueda por
 *    significado no corrió porque su modelo no está cargado:
 *    hasta esta tanda caía en el genérico y el turno declaraba
 *    con palabras falsas lo que sí sabía.
 *  - «context-overflow» dice que el mensaje no cupo en la
 *    ventana del modelo (ronda 10): el turno se declara sin
 *    generar y el borrador de la persona vuelve a su campo.
 *  - «unhandled-step-type:<tipo>» es la única exención
 *    nombrada (CENSO-AVISOS §3.5): sin alcance de usuario
 *    hoy, cae en el genérico como lo desconocido.
 */
export function warningText(warnings: string[], P: (k: string) => string): string {
  const texts: string[] = [];
  const hasUnavailable = warnings.some((w) => w.startsWith("model-unavailable"));
  for (const w of warnings) {
    if (w.startsWith("model-unavailable")) texts.push(P("warnModelUnavailable"));
    else if (w === "context-overflow") texts.push(P("warnContextOverflow"));
    else if (w === "embeddings-not-loaded") texts.push(P("warnSearchNotLoaded"));
    else if (w === "generate-step-failed-no-model") {
      // El plegado del nº 2: con el nº 1 presente no añade
      // frase; solo, su verdad es la de sin modelo.
      if (!hasUnavailable) texts.push(P("warnNoModel"));
    } else if (w.includes("no-model-available") || w.includes("no-model"))
      texts.push(P("warnNoModel"));
    else texts.push(P("warnGeneric"));
  }
  return [...new Set(texts)].join(" · ");
}
