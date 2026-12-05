/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Los dos cargos de superficie de la espina de escucha de E9
 * (paso 1), como contratos sobre la fuente en la forma de la
 * casa (PC no tiene arnés de componentes: cobran la cadena,
 * no el gesto en vivo; su fragilidad queda declarada aquí
 * como en chatWiring.contract.test.ts):
 *
 *   1. El dictado se enseña antes de enviar: el gesto del
 *      composer aplica el texto de la sesión con setDraft y
 *      en su región no hay envío alguno (ni send ni
 *      turnSend): lo dictado se revisa y lo manda la persona.
 *   2. El turno de voz pasa por el mismo enrutador y el
 *      mismo juez que el de texto: hay exactamente UNA
 *      puerta de turno (nido:turn-send) en los servicios, y
 *      la sección de canales de voz no toca el cauce del
 *      turno (ni runOneTurn ni turn-send): la voz no tiene
 *      atajo ni respuesta propia.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const appSrc = readFileSync(
  fileURLToPath(new URL("../src/App/App.tsx", import.meta.url)),
  "utf8",
);
const servicesSrc = readFileSync(
  fileURLToPath(new URL("./services.ts", import.meta.url)),
  "utf8",
);
const voicePortSrc = readFileSync(
  fileURLToPath(new URL("../src/App/voicePort.ts", import.meta.url)),
  "utf8",
);
const preloadSrc = readFileSync(
  fileURLToPath(new URL("./preload.ts", import.meta.url)),
  "utf8",
);
const ttsSrc = readFileSync(
  fileURLToPath(new URL("../../src/voice/tts.ts", import.meta.url)),
  "utf8",
);
const assetCatalogSrc = readFileSync(
  fileURLToPath(new URL("./core/assetCatalog.ts", import.meta.url)),
  "utf8",
);

/** La región entre dos marcas de la fuente. */
function region(src: string, from: string, to: string): string {
  const start = src.indexOf(from);
  const end = src.indexOf(to, start + from.length);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return src.slice(start, end);
}

describe("el dictado en el composer (E9 paso 1)", () => {
  it("el dictado se enseña en el borrador antes de enviar, sin envío en su gesto", () => {
    const gesto = region(
      appSrc,
      "const toggleDictation = useCallback",
      "// La semilla de la guía",
    );
    expect(gesto).toContain("startListening()");
    expect(gesto).toContain("setDraft(");
    expect(gesto).not.toContain("turnSend");
    expect(gesto).not.toMatch(/[^a-zA-Z]send\(/);
    // El botón existe solo con la escucha presente (oferta y UI).
    expect(appSrc).toContain("voiceAvailable ? (");
    expect(appSrc).toContain("toggleDictation()");
  });

  it("el turno de voz entra por la misma puerta que el tecleado: una sola nido:turn-send y la voz sin atajos", () => {
    const puertas = servicesSrc.match(/handle\("nido:turn-send"/g) ?? [];
    expect(puertas).toHaveLength(1);
    const voz = region(
      servicesSrc,
      "// La voz (E9 paso 1): el dictado vive en su proceso propio",
      "\n}\n",
    );
    expect(voz).toContain("nido:voice-dictation-start");
    expect(voz).not.toContain("runOneTurn");
    expect(voz).not.toContain("turn-send");
    expect(voz).not.toContain("turnSend");
  });
});

describe("rondas 6+7 paso 4 · la cadena del renderizador", () => {
  it("cura V1: el origen automático viaja entero: speakText lo declara, el adaptador y el puente lo pasan, el canal lo cobra bajo auto", () => {
    // El núcleo: speakText gana el origen y lo pasa por frase.
    expect(ttsSrc).toContain("auto?: boolean");
    expect(ttsSrc).toContain("appLanguage, opts");
    // El adaptador y el puente lo pasan al canal.
    expect(voicePortSrc).toContain(
      "voiceSynth(sentence, appLanguage, opts?.auto === true)",
    );
    expect(preloadSrc).toContain("{text, lang, auto}");
    // El canal: solo bajo auto === true cobra el ajuste.
    const canal = region(
      servicesSrc,
      'handle("nido:voice-synth"',
      'handle("nido:voice-speak-release"',
    );
    expect(canal).toContain("a.auto === true");
    expect(canal).toContain("getReadAloudEnabled()");
    expect(canal).toContain("read-aloud-disabled");
  });

  it("cura V4: el adaptador solo releva con la ausencia: la rama de la reserva cuelga de reason === not-installed", () => {
    const adaptador = region(
      voicePortSrc,
      "const ttsAdapter",
      "let ttsInstalled",
    );
    expect(adaptador).toContain('reply?.reason === "not-installed"');
    expect(adaptador).toContain("reserveOffered && systemVoicePresent()");
  });

  it("cura V4 (guarda): la otra orilla: una sola rama enseña systemText y el adaptador cae a null sin relevo", () => {
    const adaptador = region(
      voicePortSrc,
      "const ttsAdapter",
      "let ttsInstalled",
    );
    const reservas = adaptador.match(/systemText: sentence/g) ?? [];
    expect(reservas).toHaveLength(1);
    expect(adaptador).toContain("return null;");
  });

  it("cura V5: instalar lo retirado contesta su nombre: el canal resuelve solo dentro del conjunto de superficie", () => {
    const instalacion = region(
      servicesSrc,
      'handle("nido:voice-asset-install"',
      "\n}\n",
    );
    expect(instalacion).toContain("SURFACE_VOICE_ASSET_IDS.includes(e.id)");
    expect(instalacion).toContain("unknown-asset");
  });

  it("cura V5 (guarda): el banco no nota la retirada: el catálogo conserva sus nueve entradas y el gestor resuelve desde el entero", () => {
    const entradas = assetCatalogSrc.match(/\n    id: "/g) ?? [];
    expect(entradas).toHaveLength(9);
    const gestor = readFileSync(
      fileURLToPath(new URL("./voiceProcess.ts", import.meta.url)),
      "utf8",
    );
    expect(gestor).toContain("transcribeFile");
    expect(gestor).toContain("synthesizePiper");
    expect(gestor).toContain("ASSET_CATALOG.find");
  });

  it("cura V6: la muerte durante el arranque cierra la captura: la marca nace, se pone en el error y se cobra tras abrir", () => {
    expect(voicePortSrc).toContain("sessionDiedDuringStart");
    expect(voicePortSrc).toContain("sessionDiedDuringStart = true");
    expect(voicePortSrc).toContain("sessionDiedDuringStart = false");
    expect(voicePortSrc).toContain("dictation-session-died");
    const arranque = region(
      voicePortSrc,
      "async startListening()",
      "async stopListening()",
    );
    expect(arranque).toContain("await startVoiceCapture()");
    expect(arranque).toContain("stopVoiceCapture()");
  });

  it("cura V6 (guarda): el arranque sano no nota la cura: la captura se abre tras el ok y el P-V1 sigue cerrando la sesión si la captura rechaza", () => {
    const arranque = region(
      voicePortSrc,
      "async startListening()",
      "async stopListening()",
    );
    expect(arranque).toContain("await window.nido.voiceDictationStart()");
    expect(arranque).toContain("await startVoiceCapture()");
    expect(arranque).toContain("window.nido.voiceDictationStop()");
    const suscripcion = region(
      voicePortSrc,
      "window.nido.onVoiceEvent",
      "// ---------------------------------------------------------------------\n// La captura del micrófono",
    );
    const cierres = suscripcion.match(/stopVoiceCapture\(\)/g) ?? [];
    expect(cierres.length).toBeGreaterThanOrEqual(2);
  });

  it("cura V8: la lectura muere con su vista: useReading gana su limpieza al desmontar con la pareja de parada", () => {
    const hook = region(
      appSrc,
      "function useReading(lang: string)",
      "function useSpeechAvailable",
    );
    expect(hook).toContain("stopSpeaking();\n      releaseSpeechEngine();");
  });

  it("cura V8: el dictado muere con su vista: el componente del gesto gana su limpieza al desmontar", () => {
    const gesto = region(
      appSrc,
      "const toggleDictation = useCallback",
      "const sendingRef",
    );
    expect(gesto).toContain("void stopListening();\n      stopVoiceCapture();");
  });

  it("cura V10: la sección cobra y pinta la escucha: voiceEngineState al montar y tras instalar, y la línea con sus dos claves", () => {
    const seccion = region(
      appSrc,
      "function VoiceSection",
      "function VaultBackupCard",
    );
    const cobros = seccion.match(/voiceEngineState\(\)/g) ?? [];
    expect(cobros.length).toBeGreaterThanOrEqual(2);
    expect(seccion).toContain('V("listenReady")');
    expect(seccion).toContain('V("listenMissing")');
  });
});
