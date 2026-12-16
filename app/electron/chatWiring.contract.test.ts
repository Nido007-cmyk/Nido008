/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La pieza de cableado de chat (C-1 a C-5): los contratos
 * de superficie y de principal de la pieza, en la forma
 * que el §5 del loop firmó para sus cargos de vista (PC
 * no tiene arnés de componentes: cero .test.tsx, sin
 * jsdom; los cargos se cobran como contratos sobre la
 * fuente, y su fragilidad queda declarada: cobran la
 * cadena, no el gesto en vivo). La rama de C-4 es la A
 * (la fase se sirve), dirimida en la apertura por sus
 * dos mitades cobradas contra la punta; el caso de la
 * emisión del núcleo vive en `turnPipeline.test.ts`,
 * fichero vivo, junto a este arnés.
 *
 * El arnés crece acto a acto: cada commit de la pieza
 * suma los contratos de su acto, en verde sobre su
 * cura, y el nacimiento entero (los siete contratos y
 * el caso del núcleo, en rojo cada uno por su causa)
 * quedó cobrado en copia de desecho antes de la
 * primera cura. Los cargos:
 *
 * 1. C-2, la silla del chat: la chip de idea pasa por
 *    la costura sellada `exampleTap` y aplica su texto
 *    con `setDraft`; el envío directo del prompt
 *    (`send(idea.prompt)`) sale de la superficie
 *    entera.
 * 2. C-2, la silla de la bienvenida: el `onIdea` de la
 *    carcasa pasa por la misma costura y aterriza en
 *    `guideDraft`, sin llamar a `turnSend` ni crear
 *    conversación alguna.
 * 3. C-1, la persistencia: el principal importa la
 *    decisión pura `decideContextNote`, la cobra en
 *    `runOneTurn` desde los turnos guardados y guarda
 *    el tipo decidido en el turno de asistente, cuyo
 *    tipo (`StoredTurn`) gana el campo.
 * 4. C-1, el pintado: la rama del asistente pinta
 *    `t.contextNote` con las dos letras, y la vista ya
 *    no trae la maquinaria local de la decisión (el
 *    estado `noteState` y el reinicio mueren enteros).
 * 5. C-3, la tarjeta en Emergencia: EmergencyView
 *    escucha `onConfirmRequest` filtrando los kinds
 *    del turno (`tool` y `policy`), pinta la misma
 *    tarjeta de confirmación y responde por
 *    `confirmResponse`. El contrato nace contra el
 *    hecho cobrado en la apertura: la escucha de
 *    ChatView no filtra por kind hoy; la filtrada del
 *    precedente (paso 8 de E5) es la de PacksTab, y el
 *    rojo de este caso es la ausencia de escucha en
 *    EmergencyView.
 * 6. C-5, la cabecera: la línea del modelo distingue
 *    residente, instalado sin cargar (con la clave
 *    nueva `modelNotLoaded`) y ninguno (`modelNone`),
 *    y la clave vive en los tres locales con su letra
 *    prescrita (es «sin cargar», en «not loaded», pt
 *    «sem carregar»).
 * 7. C-4, la lectura: la escucha `onTurnPhase` del
 *    renderizador lee el paquete y mapea las dos
 *    fases a sus dos claves (`searching` →
 *    `phaseSearching`, `writing` → `phaseWriting`);
 *    la forma que ignoraba el paquete muere.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { indexOfTopLevel, readAppSource } from "../src/App/appSource.testkit.js";
import { readServicesSource } from "./servicesSource.testkit.js";

const appSrc = readAppSource();
const servicesSrc = readServicesSource();

function locale(lang: string): Record<string, Record<string, string>> {
  return JSON.parse(
    readFileSync(fileURLToPath(new URL(`../../src/i18n/locales/${lang}.json`, import.meta.url)), "utf8"),
  ) as Record<string, Record<string, string>>;
}

/** La región de una componente: de su declaración a la siguiente función de primer nivel. */
function region(src: string, startMarker: string): string {
  const start = src.indexOf(startMarker);
  expect(start, `la componente ${startMarker} existe`).toBeGreaterThan(-1);
  const next = indexOfTopLevel(src, "\nfunction ", start + startMarker.length);
  return src.slice(start, next === -1 ? src.length : next);
}

describe("cableado de chat · contratos de superficie y de principal (C-1 a C-5)", () => {
  it("C-2 · la chip del chat pasa por exampleTap y el envío directo del prompt muere", () => {
    const chat = region(appSrc, "function ChatView");
    expect(chat).toContain("exampleTap(idea.prompt)");
    expect(appSrc).not.toContain("send(idea.prompt)");
  });

  it("C-2 · el onIdea de la bienvenida aterriza en guideDraft por la costura, sin turnSend", () => {
    const start = appSrc.indexOf("onIdea={(prompt) => {");
    expect(start, "el manejador onIdea de la bienvenida existe").toBeGreaterThan(-1);
    const block = appSrc.slice(start, start + 500);
    expect(block).toContain("exampleTap(prompt)");
    // Sucesión ronda 12 (cura 1, Δ +0): el onIdea ya no
    // escribe la semilla a mano: pasa por el escritor único
    // de la raíz, plantExample, que es quien escribe en
    // guideDraft; el pin sigue a la sustancia (la costura
    // aterriza en la semilla, sin enviar).
    expect(block).toContain("plantExample(");
    expect(block).not.toContain("turnSend");
    expect(appSrc).not.toContain("text: prompt");
  });

  it("C-1 · el principal decide la nota desde los turnos guardados y la persiste con el turno", () => {
    expect(servicesSrc).toContain('from "../../src/turn/contextNote.js"');
    expect(servicesSrc).toContain("decideContextNote(");
    const stored = region(servicesSrc, "interface StoredTurn");
    expect(stored).toContain("contextNote?:");
    const run = region(servicesSrc, "async function runOneTurn");
    expect(run).toMatch(/contextNote:\s*decided\.note/);
  });

  it("C-1 · la vista pinta t.contextNote y su maquinaria local de la decisión muere entera", () => {
    // Sucesión OPT-3 (2026-11-26, Δ +0): la fila del turno
    // asentado se extrajo al componente memoizado TurnRow, en
    // este mismo fichero y antes de ChatView, y el pintado de
    // t.contextNote vive ahí; la sustancia del contrato no
    // cambia: la nota se pinta en la vista y la maquinaria
    // local de la decisión sigue muerta entera.
    const fila = region(appSrc, "const TurnRow");
    expect(fila).toContain("t.contextNote");
    expect(appSrc).not.toContain("noteState");
    expect(appSrc).not.toContain("EMPTY_CONTEXT_NOTE_STATE");
  });

  it("C-3 · EmergencyView escucha la confirmación filtrada a los kinds del turno y pinta la tarjeta", () => {
    const emergency = region(appSrc, "function EmergencyView");
    expect(emergency).toContain("onConfirmRequest");
    expect(emergency).toContain('p.kind === "tool"');
    expect(emergency).toContain('p.kind === "policy"');
    // Auditoría 2026-12-15 (PF6): la tarjeta va por el marco común.
    expect(emergency).toContain("<ConfirmFrame");
    expect(emergency).toContain("confirmResponse");
  });

  it("C-5 · la cabecera distingue el modelo instalado sin cargar, con su clave en los tres locales", () => {
    const chat = region(appSrc, "function ChatView");
    expect(chat).toContain("modelNotLoaded");
    expect(locale("es").pcSurface.modelNotLoaded).toBe("sin cargar");
    expect(locale("en").pcSurface.modelNotLoaded).toBe("not loaded");
    expect(locale("pt").pcSurface.modelNotLoaded).toBe("sem carregar");
  });

  it("C-4 · la escucha de fase lee el paquete y mapea las dos fases a sus dos claves", () => {
    expect(appSrc).toContain("onTurnPhase((p)");
    expect(appSrc).toContain('p.phase === "searching"');
    expect(appSrc).toContain("phaseSearching");
    expect(appSrc).not.toContain('onTurnPhase(() => setPhase("phaseWriting"))');
  });

  it("ronda 10 · la burbuja del parado vacío no se pinta: la condición de TurnRow nombra la forma parada-y-vacía junto a la de sin-modelo (cura 3)", () => {
    // La fila ya oculta la burbuja del asistente vacío del
    // sin-modelo; el parado antes de la primera palabra es
    // la misma clase de silencio y su forma tiene que vivir
    // en la misma condición, junto a la otra. La fila de
    // metadatos sigue enseñando «parado»: lo que no se
    // pinta es una burbuja sin nada dentro.
    const fila = region(appSrc, "const TurnRow");
    const burbuja = fila.indexOf('className="bubble"');
    expect(burbuja, "la burbuja de la fila existe").toBeGreaterThan(-1);
    const guarda = fila.slice(Math.max(0, burbuja - 500), burbuja);
    expect(guarda).toContain('t.text.trim() === ""');
    expect(guarda).toContain("no-generate-step:no-model-available");
    expect(guarda).toContain("t.stopped");
  });

  it("ronda 10 · cura 4: la condición de la burbuja nombra también el desborde de la ventana", () => {
    // El turno del desborde se asienta vacío con su aviso:
    // su fila enseña el aviso en llano, no una burbuja sin
    // nada dentro; la forma vive en la misma condición.
    const fila = region(appSrc, "const TurnRow");
    const burbuja = fila.indexOf('className="bubble"');
    expect(burbuja, "la burbuja de la fila existe").toBeGreaterThan(-1);
    const guarda = fila.slice(Math.max(0, burbuja - 500), burbuja);
    expect(guarda).toContain("context-overflow");
  });

  it("ronda 10 · cura 4: el envío trata el desborde como el sin-modelo (el borrador vuelve y los adjuntos se quedan)", () => {
    // La rama que restaura el borrador y conserva los
    // adjuntos cuando el turno no generó tiene que nombrar
    // el aviso de desborde: el pegado largo de la persona no
    // se pierde por no caber.
    const envio = region(appSrc, "const noGenerate", "await refresh();");
    expect(envio).toContain("context-overflow");
    expect(envio).toContain("setDraft(clean)");
  });

  it("ronda 10 · paso 3: la cascada del borrado vive en el cuerpo del borrado (recoge los informes de la condenada y los borra antes de guardar la lista)", () => {
    // Nota de sucesión (UI B · UI-5, 2026-11-27): la
    // cascada nació dentro del manejador de
    // nido:conversation-delete y la prep de UI B ordenó
    // factorizar el borrado entero como
    // finalizeConversationDelete para que la expiración
    // del pendiente ejecute el mismo cuerpo; la sede del
    // contrato se mueve con la pieza (Δ 0 casos) y la
    // sustancia no cambia: el cuerpo cobra la condenada,
    // recoge los researchReportId de SUS turnos y borra
    // cada informe con deleteResearchReport antes de
    // filtrar y guardar la lista, y el manejador delega
    // en él tras sus guardas.
    const inicio = servicesSrc.indexOf("async function finalizeConversationDelete");
    expect(inicio).toBeGreaterThan(-1);
    const fin = servicesSrc.indexOf("\n}\n", inicio);
    const cuerpo = servicesSrc.slice(inicio, fin === -1 ? undefined : fin);
    expect(cuerpo).toContain("borrarInformesDe(condemned)");
    expect(cuerpo).toContain("saveConversations()");
    const cascada = servicesSrc.indexOf("async function borrarInformesDe");
    expect(cascada).toBeGreaterThan(-1);
    const finCascada = servicesSrc.indexOf("\n}\n", cascada);
    const ayudante = servicesSrc.slice(cascada, finCascada === -1 ? undefined : finCascada);
    expect(ayudante).toContain("researchReportId");
    expect(ayudante).toContain("deleteResearchReport");
    // El borrado inmediato se retiró (auditoría de cableado,
    // 2026-12-05): el único camino es el pendiente, y su
    // expiración ejecuta el mismo cuerpo compartido.
    expect(servicesSrc).not.toContain('handle("nido:conversation-delete",');
    const eInicio = servicesSrc.indexOf("async function expirePendingDelete");
    expect(eInicio).toBeGreaterThan(-1);
    const eFin = servicesSrc.indexOf("\n}\n", eInicio);
    const expiracion = servicesSrc.slice(eInicio, eFin === -1 ? undefined : eFin);
    expect(expiracion).toContain("finalizeConversationDelete(id)");
  });

  it("ronda 10 · cura 6: el predicado de la reutilización nombra las tres formas del turno no servido", () => {
    // La reutilización del par vive en runOneTurn, tras
    // componer el texto del turno y antes del empuje: su
    // tramo nombra el failed y los dos avisos de no servido
    // (las tres formas selladas de un turno que no
    // respondió). La forma viva de la cola de sin-modelo no
    // se conduce en la escena de la integridad, que siembra
    // su modelo: el contrato cobra el predicado y la escena
    // cobra la cola fallida.
    // Visión (preguntar sobre fotos): el texto del turno es la
    // marca de foto con la pregunta cuando el envío es una foto,
    // y si no, el compuesto de siempre: el ancla es su asignación.
    const inicio = servicesSrc.indexOf("const turnText = photo");
    expect(inicio).toBeGreaterThan(-1);
    const fin = servicesSrc.indexOf("conv.turns.push", inicio);
    const tramo = servicesSrc.slice(inicio, fin === -1 ? undefined : fin);
    expect(tramo).toContain("failed");
    expect(tramo).toContain("model-unavailable");
    expect(tramo).toContain("no-generate-step:no-model-available");
  });

  it("ronda 10 · cura 7: la ficha de imagen del compositor nombra su trato antes de enviarse", () => {
    // La ficha con kind de imagen pinta la nota de
    // attachmentImageNote: la persona sabe antes de enviar
    // que su imagen entrará, si entra, como texto leído.
    const ficha = appSrc.indexOf('className="attachment-chip"');
    expect(ficha).toBeGreaterThan(-1);
    const tramo = appSrc.slice(Math.max(0, ficha - 200), ficha + 900);
    expect(tramo).toContain("attachmentImageNote");
    expect(tramo).toContain('kind === "image"');
  });

  it("ronda 10 · paso 3 (guarda): la recogida se acota a los turnos de la condenada (ninguna lectura de la lista entera de informes)", () => {
    // Los informes de las demás conversaciones no se tocan:
    // la cascada nace de los turnos de la que se borra, no
    // de listar el almacén de informes.
    const inicio = servicesSrc.indexOf("async function finalizeConversationDelete");
    expect(inicio).toBeGreaterThan(-1);
    const fin = servicesSrc.indexOf("\n}\n", inicio);
    const cuerpo = servicesSrc.slice(inicio, fin === -1 ? undefined : fin);
    expect(cuerpo).not.toContain("listResearchReports");
    const pInicio = servicesSrc.indexOf('handle("nido:conversation-delete-pending"');
    const pFin = servicesSrc.indexOf('handle("', pInicio + 10);
    expect(servicesSrc.slice(pInicio, pFin)).not.toContain("listResearchReports");
  });

  it("ronda 11 · H-2: con un turno en vuelo, la emergencia cobra el borrador si es emergencia", () => {
    // La persona escribió su emergencia y apretó la
    // píldora con un turno en vuelo: lo encolado es su
    // texto si la puerta lo reconoce como emergencia, no
    // la consulta genérica. Sin ese cobro, el mecanismo
    // encolaba siempre la frase guardada y su emergencia
    // escrita se perdía.
    const inicio = appSrc.indexOf("const emergencyNow");
    const fin = appSrc.indexOf("const onScroll", inicio);
    expect(inicio).toBeGreaterThan(-1);
    expect(fin).toBeGreaterThan(inicio);
    const tramo = appSrc.slice(inicio, fin);
    expect(tramo).toContain("isEmergencyText(");
    expect(tramo).toContain("draft");
  });

  it("ronda 11 · H-2 (guarda): la emergencia sigue cayendo a la consulta guardada", () => {
    // Sin borrador de emergencia, lo encolado (y lo
    // enviado sin vuelo) sigue siendo la consulta
    // guardada de la píldora: la cura no toca esa caída.
    const inicio = appSrc.indexOf("const emergencyNow");
    const fin = appSrc.indexOf("const onScroll", inicio);
    const tramo = appSrc.slice(inicio, fin);
    expect(tramo).toContain("emergencyQuery");
  });

  it("ronda 12 · cura 1: el efecto de la semilla la consume en el mismo pase que la escribe", () => {
    // La vista escribe el ejemplo y, en el mismo efecto,
    // llama al consumo que la raíz le pasa por prop; la
    // raíz lo ejecuta como la anulación de la semilla.
    // Sin ese pase, la semilla seguiría viva tras la
    // primera escritura y resucitaría en cada vuelta a la
    // sección (el ejemplo enviado, el borrado a mano).
    const chat = region(appSrc, "function ChatView");
    const efecto = chat.indexOf("if (!guideDraft) return;");
    expect(efecto, "el efecto de la semilla existe").toBeGreaterThan(-1);
    const tramo = chat.slice(efecto, efecto + 500);
    expect(tramo).toContain("setDraft(guideDraft.text)");
    expect(tramo.indexOf("onGuideDraftConsumed()")).toBeGreaterThan(
      tramo.indexOf("setDraft(guideDraft.text)"),
    );
    expect(chat).toContain("onGuideDraftConsumed,");
    expect(appSrc).toContain("onGuideDraftConsumed={onGuideDraftConsumed}");
    expect(appSrc).toContain("setGuideDraft(null)");
  });

  it("ronda 12 · cura 1: escritor único de la semilla y muerte del seq", () => {
    // Los tres caminos que siembran (el ejemplo de
    // Aprende, el aterrizaje de la primera descarga y el
    // onIdea de la bienvenida) pasan por el único escritor
    // de la raíz, que escribe la semilla, limpia el texto
    // guardado de la persona y navega. La semilla pierde
    // el campo seq, que nació como mecanismo de consumo y
    // nunca tuvo lector: con el consumo real por
    // anulación sobra entero.
    expect(appSrc).toContain("const plantExample = useCallback(");
    const escritor = appSrc.slice(
      appSrc.indexOf("const plantExample = useCallback("),
      appSrc.indexOf("const onGuideExample = useCallback("),
    );
    expect(escritor).toContain("setGuideDraft({ text: outcome.composerText })");
    expect(escritor).toContain("setSeededText(null)");
    expect(escritor).toContain("setWelcomeSeen(true)");
    expect(escritor).toContain("setSection(outcome.navigateTo)");
    expect(appSrc).toContain("plantExample(exampleTap(text))");
    expect(appSrc).toContain("plantExample(exampleTap(example))");
    expect(appSrc).toContain("plantExample(exampleTap(prompt))");
    expect(appSrc).not.toContain("setGuideDraft({ text: outcome.composerText, seq: Date.now() })");
    expect(appSrc).not.toContain("guideDraft: { text: string; seq: number }");
    const raiz = appSrc.slice(
      appSrc.indexOf("const [guideDraft, setGuideDraft]"),
      appSrc.indexOf("const [guideDraft, setGuideDraft]") + 120,
    );
    expect(raiz).toContain("useState<{ text: string } | null>(null)");
  });

  it("ronda 12 · cura 1: la edición de la persona sobre el ejemplo se guarda en la raíz y vuelve", () => {
    // La vista recuerda la base sembrada en una referencia
    // y espeja el borrador con el patrón de sendingRef; la
    // raíz guarda el texto que la persona hizo suyo y la
    // vista lo recibe por prop, para escribirlo al montar
    // antes que ninguna semilla nueva.
    const chat = region(appSrc, "function ChatView");
    expect(chat).toContain("seedBaseRef");
    expect(chat).toContain("draftRef");
    expect(chat).toContain("onSeededText(");
    expect(appSrc).toContain("const [seededText, setSeededText] = useState<string | null>(null)");
    expect(appSrc).toContain("seededText={seededText}");
    expect(appSrc).toContain("onSeededText={setSeededText}");
  });

  it("ronda 12 · cura 1: la limpieza de desmontaje dirime el agotamiento y no envía", () => {
    // Sin base sembrada en el montaje, nada se guarda (la
    // muerte general del borrador no es de esta costura).
    // Con base: borrador vacío (enviado o borrado) o
    // prístino intacto de una semilla, se agota; editado,
    // o texto de la persona que sigue vivo, la raíz lo
    // guarda. Y la limpieza no conoce el envío.
    const chat = region(appSrc, "function ChatView");
    expect(chat).toContain("const base = seedBaseRef.current;");
    expect(chat).toContain("if (!base) return;");
    expect(chat).toContain('base.origin === "seed"');
    expect(chat).toContain("onSeededText(null)");
    expect(chat).toContain("onSeededText(text)");
    const limpieza = chat.slice(
      chat.indexOf("const base = seedBaseRef.current;"),
      chat.indexOf("const base = seedBaseRef.current;") + 700,
    );
    expect(limpieza).not.toContain("turnSend");
    expect(limpieza).not.toMatch(/\bsend\(/);
  });

  it("ronda 12 · cura 1 (guarda): el envío no se toca: el servido limpia, el no servido restaura entero, y la costura no envía", () => {
    // La garantía del toque sigue entera tras la cura: el
    // envío servido sigue limpiando el borrador y el no
    // servido lo sigue restaurando carácter a carácter
    // (S-8), el efecto de la semilla no conoce el envío y
    // la limpieza que para el turno en vuelo sigue siendo
    // turnStop, no un envío.
    const envio = region(appSrc, "const noGenerate", "await refresh();");
    expect(envio).toContain("setDraft(clean)");
    expect(envio).toContain('setDraft("")');
    const chat = region(appSrc, "function ChatView");
    const efecto = chat.slice(
      chat.indexOf("if (!guideDraft) return;"),
      chat.indexOf("if (!guideDraft) return;") + 500,
    );
    expect(efecto).not.toContain("turnSend");
    expect(efecto).not.toMatch(/\bsend\(/);
    const parada = chat.slice(
      chat.indexOf("if (sendingRef.current)"),
      chat.indexOf("if (sendingRef.current)") + 200,
    );
    expect(parada).toContain("turnStop()");
    expect(parada).not.toContain("turnSend");
  });

  it("ronda 12 · cura 2: la ficha de ideas respeta el borrador tecleado", () => {
    // Con texto de la persona en el compositor, la ficha
    // no escribe: la condición sobre el borrador precede
    // y gobierna al setDraft del resultado de la costura.
    // El texto de la persona manda sobre cualquier
    // ejemplo, la misma regla de la semilla.
    const chat = region(appSrc, "function ChatView");
    const ficha = chat.indexOf('className="idea-chip"');
    expect(ficha, "la ficha de ideas del compositor existe").toBeGreaterThan(-1);
    const tramo = chat.slice(ficha, ficha + 600);
    expect(tramo).toContain('draft.trim() === ""');
    expect(tramo.indexOf("setDraft(outcome.composerText)")).toBeGreaterThan(
      tramo.indexOf('draft.trim() === ""'),
    );
  });

  it("ronda 12 · cura 2 (guarda): con el borrador vacío, la ficha escribe por la costura como hoy", () => {
    // La condición no mata el gesto que la guía promete:
    // sin texto de la persona, la ficha resuelve por
    // exampleTap, escribe su texto y enfoca el compositor,
    // como el contrato C-2 ya cobraba.
    const chat = region(appSrc, "function ChatView");
    const ficha = chat.indexOf('className="idea-chip"');
    expect(ficha, "la ficha de ideas del compositor existe").toBeGreaterThan(-1);
    const tramo = chat.slice(ficha, ficha + 600);
    expect(tramo).toContain("exampleTap(idea.prompt)");
    expect(tramo).toContain("setDraft(outcome.composerText)");
    expect(tramo).toContain("composerRef.current?.focus()");
  });
});
