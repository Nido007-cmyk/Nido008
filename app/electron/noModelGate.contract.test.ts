// PV-puerta · La puerta de «sin modelo» se abre y la
// primera descarga aterriza (PV-2 + PV-3 + PV-6, con la
// adopción M-2 del estudio de rivales dentro).
//
// Hasta esta tanda, sin un modelo descargado la sección
// «chat» se sustituía entera por NoModelView: el ejemplo
// de la guía que la persona tocaba en Aprende se perdía
// por el camino (PV-2), la tarjeta decía una frase
// absoluta falsa en los tres idiomas (PV-3: «todo lo que
// digo sale de un modelo», cuando las emergencias, la
// hora, las cuentas y la guía responden sin modelo), y
// esa pantalla no tenía ningún gesto hacia la guía
// (PV-6). Y cuando la primera descarga por fin
// terminaba, la app se quedaba en Modelos: nadie cargaba
// el modelo ni llevaba a la persona al chat (M-2).
//
// Esta batería es de contratos sobre la fuente y de
// guardas de letra sobre los locales, en la forma de las
// vecinas (settingsSurfaceWiring): su fragilidad como
// contratos de fuente queda declarada aquí, como en
// ellas. El cobro en vivo de las dos conductas (el
// ejemplo que aterriza sin modelo y el aterrizaje de la
// primera descarga) vive en las re-conducciones de la
// pasada final (RC-PV-PUERTA y RC-PV-ATERIZAJE), no en
// esta batería: la misma división que CONF-1 firmó para
// su pierna condicionada.
import { describe, it, expect } from "vitest";
import { readFile } from "node:fs/promises";
import path from "node:path";

const appPath = path.join(process.cwd(), "app", "src", "App", "App.tsx");
const tapPath = path.join(process.cwd(), "src", "guide", "exampleTap.ts");

async function appSource(): Promise<string> {
  return readFile(appPath, "utf8");
}

async function locale(lang: string): Promise<Record<string, any>> {
  return JSON.parse(
    await readFile(
      path.join(process.cwd(), "src", "i18n", "locales", `${lang}.json`),
      "utf8",
    ),
  );
}

/** La región de la fuente entre dos marcadores, en orden. */
function region(src: string, from: string, to: string): string {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a + from.length);
  expect(a, `marcador de apertura: ${from}`).toBeGreaterThanOrEqual(0);
  expect(b, `marcador de cierre: ${to}`).toBeGreaterThan(a);
  return src.slice(a, b);
}

function chatRegion(src: string): string {
  return region(src, '{section === "chat" &&', '{section === "emergency"');
}

function chatViewRegion(src: string): string {
  return region(src, "function ChatView({", "function ResearchTurnExtras({");
}

function modelsTabRegion(src: string): string {
  return region(src, "function ModelsTab({", "function AboutTab({");
}

function downloadRegion(src: string): string {
  return region(modelsTabRegion(src), "const download = async", "const discard = async");
}

// La letra fijada de la tanda (PREP-PVPUERTA §5.1), al
// carácter: las dos mitades de la verdad, sin la frase
// absoluta vieja.
const BODY: Record<string, { text: string; absolute: string }> = {
  es: {
    text: "La conversación libre necesita un modelo que vive aquí, en tu computadora, y todavía no hay ninguno descargado. Sin descargar nada ya puedo ayudarte: las emergencias, la hora, las cuentas y la guía responden al momento. Descarga el recomendado para esta computadora y podrás conversar de todo.",
    absolute: "todo lo que digo sale de un modelo",
  },
  en: {
    text: "Free conversation needs a model that lives here, on your computer, and none is downloaded yet. With nothing downloaded I can already help: emergencies, the time, calculations and the guide answer right away. Download the one recommended for this computer and you can chat about everything.",
    absolute: "everything I say comes from a model",
  },
  pt: {
    text: "A conversa livre precisa de um modelo que vive aqui, no seu computador, e ainda não há nenhum baixado. Sem baixar nada, você já pode contar comigo: emergências, as horas, as contas e o guia respondem na hora. Baixe o recomendado para este computador e você poderá conversar sobre tudo.",
    absolute: "tudo o que digo sai de um modelo",
  },
};

// La clave nueva de PV-6 (PREP-PVPUERTA §5.2): la misma
// letra que el enlace del Acerca de ya sirve.
const LEARN: Record<string, string> = {
  es: "Aprende a usar NIDO",
  en: "Learn to use NIDO",
  pt: "Aprenda a usar o NIDO",
};

describe("PV-puerta · la puerta de «sin modelo» y el aterrizaje de M-2", () => {
  it("caso 1 · la puerta no existe: la sección «chat» ya no sustituye el chat por NoModelView ni nombra los hechos de la puerta", async () => {
    const src = await appSource();
    const chat = chatRegion(src);
    expect(chat).not.toContain("NoModelView");
    expect(chat).not.toContain("anyInstalled");
    expect(chat).not.toContain("resident");
    // La forma restante es la que ya gobernaba el estado
    // con modelo: bienvenida la primera vez, chat después.
    expect(chat).toContain("<WelcomeView");
    expect(chat).toContain("<ChatView");
    expect(chat).toContain("guideDraft={guideDraft}");
  });

  it("caso 2 · el ejemplo aterriza: la cadena del toque vive entera y ninguna interposición la consume", async () => {
    const src = await appSource();
    // El toque en la raíz: por la costura, con el borrador
    // y la bienvenida marcada como vista.
    // Sucesión ronda 12 (cura 1, Δ +0): la escritura a mano
    // del toque se fundió en el escritor único de la raíz,
    // plantExample; el toque cobra la llamada por la
    // costura y los pines de la escritura viven sobre la
    // región del escritor, con la misma sustancia.
    const tap = region(src, "const onGuideExample = useCallback(", "const goLearn = useCallback(");
    expect(tap).toContain("exampleTap(text)");
    expect(tap).toContain("plantExample(exampleTap(text))");
    const writer = region(src, "const plantExample = useCallback(", "const onGuideExample = useCallback(");
    expect(writer).toContain("setGuideDraft(");
    expect(writer).toContain("setWelcomeSeen(true)");
    expect(writer).toContain("setSection(outcome.navigateTo)");
    // La costura misma: escribe, nunca envía, navega al chat.
    const seam = await readFile(tapPath, "utf8");
    expect(seam).toContain('navigateTo: "chat"');
    expect(seam).toContain("send: false");
    // El efecto de ChatView: escribe el borrador y enfoca.
    const chat = chatViewRegion(src);
    expect(chat).toContain("if (!guideDraft) return;");
    expect(chat).toContain("setDraft(guideDraft.text)");
    expect(chat).toContain("composerRef.current?.focus()");
    // Sin interposición: la región del chat no conoce
    // ninguna pantalla sustituta y el borrador llega a
    // ChatView como prop.
    const sectionChat = chatRegion(src);
    expect(sectionChat).not.toContain("NoModelView");
    expect(sectionChat).toContain("guideDraft={guideDraft}");
  });

  it("caso 3 · la letra es: noModelBody dice las dos mitades de la verdad y la frase absoluta murió", async () => {
    const body = (await locale("es"))?.pcSurface?.noModelBody;
    expect(body).toBe(BODY.es.text);
    expect(body).not.toContain(BODY.es.absolute);
  });

  it("caso 4 · la letra en: noModelBody says both halves of the truth and the absolute sentence is gone", async () => {
    const body = (await locale("en"))?.pcSurface?.noModelBody;
    expect(body).toBe(BODY.en.text);
    expect(body).not.toContain(BODY.en.absolute);
  });

  it("caso 5 · la letra pt: noModelBody diz as duas metades da verdade, com você, e a frase absoluta morreu", async () => {
    const body = (await locale("pt"))?.pcSurface?.noModelBody;
    expect(body).toBe(BODY.pt.text);
    expect(body).not.toContain(BODY.pt.absolute);
  });

  it("caso 6 · el gesto y las claves muertas: la tarjeta cablea goLearn y pinta noModelLearn, y NoModelView y noModelComposerWhy no existen", async () => {
    const src = await appSource();
    const chat = chatViewRegion(src);
    // La tarjeta vive dentro del chat, con su estado
    // derivado de los dos hechos que la vista ya deriva.
    expect(chat).toContain("const noModelState = !anyInstalled && !resident;");
    expect(chat).toContain("(noModelState || noModelTurn || storedNoModel)");
    // El gesto de la guía: la prop llega y la tarjeta la
    // invoca pintando la clave nueva.
    expect(chat).toContain("goLearn");
    expect(chat).toContain('P("noModelLearn")');
    expect(chatRegion(src)).toContain("goLearn={goLearn}");
    // La clave nueva, con su letra fijada, en los tres.
    for (const lang of ["es", "en", "pt"]) {
      expect((await locale(lang))?.pcSurface?.noModelLearn).toBe(LEARN[lang]);
    }
    // Las dos muertas: la pantalla no existe en la app y
    // su clave no existe en ningún local ni tiene
    // consumidor en la fuente.
    expect(src).not.toContain("NoModelView");
    expect(src).not.toContain("noModelComposerWhy");
    for (const lang of ["es", "en", "pt"]) {
      expect((await locale(lang))?.pcSurface?.noModelComposerWhy).toBeUndefined();
    }
  });

  it("caso 7 · el aterrizaje está cableado: la continuación de download() carga el modelo y solo entonces llama a la prop, fuera de applyModels", async () => {
    const src = await appSource();
    const tab = modelsTabRegion(src);
    // La foto previa del gesto, sobre el estado que la
    // vista pinta.
    expect(tab).toContain("const hadLlm = models.some(");
    expect(tab).toContain("const hadResident = models.some(");
    // La continuación encadena la carga por la vía de hoy
    // tras el asentamiento, y la llamada a la prop va
    // después de la carga, nunca dentro de applyModels.
    const download = downloadRegion(src);
    const apply = region(tab, "const applyModels = (", "const download = async");
    expect(apply).not.toContain("onFirstModelReady");
    expect(download.indexOf("window.nido.modelLoad(id)")).toBeGreaterThan(
      download.indexOf("applyModels(r, seq)"),
    );
    expect(download.indexOf("onFirstModelReady()")).toBeGreaterThan(
      download.indexOf("window.nido.modelLoad(id)"),
    );
    // El padre: la prop nace como useCallback, pasa por
    // ModelsView y su gesto resuelve el primer ejemplo de
    // hablar-con-nido del árbol, por la costura.
    expect(src).toContain("const onFirstModelReady = useCallback(");
    const landing = src.slice(src.indexOf("const onFirstModelReady = useCallback("), src.indexOf("const onFirstModelReady = useCallback(") + 1600);
    expect(landing).toContain('"empezar"');
    expect(landing).toContain('"hablar-con-nido"');
    expect(landing).toContain("exampleTap(");
    // Sucesión ronda 12 (cura 1, Δ +0): con ejemplo, el
    // aterrizaje siembra por el escritor único de la raíz;
    // sin ejemplo aterriza igual, sin borrador, con la
    // bienvenida y la sección en su propio cuerpo.
    expect(landing).toContain("plantExample(");
    expect(landing).toContain("setWelcomeSeen(true)");
    expect(landing).toContain('setSection("chat")');
    const view = region(src, "function ModelsView({", "function ModelsTab({");
    expect(view).toContain("onFirstModelReady={onFirstModelReady}");
    // Sucesión #118-B (casa Evaluation, Δ +0): el render de
    // la raíz crece con las puertas de la casa (el turno en
    // vuelo, Ajustes, la sección y el aviso del banco) y el
    // literal fijado es la forma nueva, entera.
    // Sucesión ronda de curas de #118-B (E-1, Δ +0): el
    // estado del banco entra en el render (la raíz lo pasa
    // a ModelsView para frenar el gestor en corrida) y el
    // literal fijado es la forma nueva, entera.
    expect(src).toContain(
      `{section === "modelos" && (\n          <ModelsView\n            boot={boot}\n            refresh={refresh}\n            onFirstModelReady={onFirstModelReady}\n            sending={sending}\n            benchRunning={benchRunning}\n            openSettings={openSettings}\n            setSection={setSection}\n            onBenchRunningChange={setBenchRunning}\n          />\n        )}`,
    );
  });

  it("caso 8 · el aterrizaje no se dispara fuera de su momento: la conjunción de guardas manda y la prop solo se llama tras la carga en ok", async () => {
    const src = await appSource();
    const download = downloadRegion(src);
    // Las guardas, nombradas como conjunción en la fuente:
    // sin LLM ni residente en la foto previa, resultado no
    // pausado, el modelo instalado en la foto devuelta y
    // conversaciones en 0 al completarse.
    expect(download).toContain("!hadLlm");
    expect(download).toContain("!hadResident");
    expect(download).toContain("!r.paused");
    expect(download).toContain("m.id === id && m.installed");
    expect(download).toContain("conversations.length === 0");
    // Un solo sitio de llamada en todo el gestor, y va
    // dentro del bloque de la carga en ok: ningún camino
    // llama a la prop con la carga fallida o sin intentarla.
    const tab = modelsTabRegion(src);
    expect(tab.split("onFirstModelReady()").length - 1).toBe(1);
    expect(download).toMatch(/if \(loadReply\.ok\) \{[^}]*onFirstModelReady\(\)/);
  });
});
