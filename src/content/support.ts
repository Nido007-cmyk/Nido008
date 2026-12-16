/**
 * support.ts · Fuente única del apoyo voluntario en PC (tanda 14, S-9).
 *
 * Aquí viven UNA SOLA VEZ en el código de PC:
 *  - las dos direcciones de aportación de la tarjeta «Desarrollo de
 *    NIDO», recreadas de la fuente única del móvil
 *    (`src/ui/aboutSupport.ts` del árbol 0.1.108) y verificadas contra
 *    las dos transcripciones independientes de sus baterías;
 *  - la nota de SALVORA en los tres idiomas, citada carácter a
 *    carácter de su redacción sellada (`DIRECTIVA-SALVORA-DONACIONES`
 *    §6.2; redacción preparada en `e5p8-prep/SALVORA.md` §3). La nota
 *    NACE en PC: no se recrea del móvil. Su primera sede es el Acerca
 *    de (S-9); el paso 8 de E5 la consume para la sección de paquetes
 *    sin escribir el texto por segunda vez;
 *  - la dirección de la tarjeta cruzada del Acerca de (la release
 *    de Android vigente el día de fijarla), fijada por su etiqueta
 *    y su fecha (ENCARGO-E13 §5.1).
 *
 * Los textos de la tarjeta de donaciones (título, cuerpo, etiquetas,
 * botón y aviso) viven en los locales (`aboutScreen.development*`),
 * verificados idénticos a la hoja firmada; aquí solo viven las
 * direcciones y la nota, que son lo que exige fuente única de código.
 *
 * La batería `support.test.ts` transcribe direcciones y nota por
 * segunda vez, de forma independiente, y censura que cada dirección
 * aparezca una sola vez en `src/` fuera de las baterías.
 */

export type SupportLang = "es" | "en" | "pt";

/** Dirección de aportación en la red Solana (USDC u otro token). */
export const SOLANA_ADDRESS = "G74aAtEB41eFAcXtRbBVcRVpZDgELBCoFeUo9AyTnjRK";

/** Dirección de aportación en la red Base (USDC u otro token). */
export const BASE_ADDRESS = "0x5c030688FAcF0c74a5fF5eB00686A0021d95c1fC";

/** La web de SALVORA, enseñada como texto en la nota. */
export const SALVORA_SITE = "salvorapacks.com";

/**
 * La dirección de la tarjeta cruzada del Acerca de: la release
 * de Android vigente el día de fijarla (etiqueta
 * v0.1.133-alpha, publicada el 2026-12-03), fijada por su
 * etiqueta y su fecha (ENCARGO-E13 §5.1). Se re-fija contra
 * la release vigente el día de cada ciclo de publicación,
 * re-cobrada por la API ese día, nunca de memoria.
 */
export const MOBILE_CARD_URL =
  "https://github.com/Nido007-cmyk/Nido/releases/tag/v0.1.133-alpha";

/**
 * La nota de SALVORA, citada de su redacción sellada. Sin direcciones
 * ni botón de copiar en ninguna sede: eso vive solo en la tarjeta de
 * donaciones.
 */
export const SALVORA_NOTE: Record<SupportLang, string> = {
  es: "NIDO es gratuito, sin cuentas y sin funciones de pago. Quien quiera apoyar su desarrollo puede comprar paquetes de guías de SALVORA en salvorapacks.com: cada compra ayuda a seguir desarrollando NIDO. Comprar no desbloquea nada, porque en NIDO no hay contenido bloqueado. Los paquetes son conocimiento que entra en tu biblioteca por la puerta firmada de siempre, igual que los demás paquetes de esta lista.",
  en: "NIDO is free, with no accounts and no paid features. If you would like to support its development, you can buy SALVORA guide packs at salvorapacks.com: every purchase helps NIDO keep growing. Buying unlocks nothing, because NIDO has no locked content. The packs are knowledge that joins your library through the same signed door as always, just like the other packs on this list.",
  pt: "O NIDO é gratuito, sem contas e sem recursos pagos. Quem quiser apoiar o seu desenvolvimento pode comprar pacotes de guias da SALVORA em salvorapacks.com: cada compra ajuda o NIDO a continuar crescendo. Comprar não desbloqueia nada, porque no NIDO não há conteúdo bloqueado. Os pacotes são conhecimento que entra na sua biblioteca pela porta assinada de sempre, igual aos outros pacotes desta lista.",
};

export function salvoraNote(lang: SupportLang): string {
  return SALVORA_NOTE[lang] ?? SALVORA_NOTE.es;
}

/**
 * Las descripciones de la ficha de cada modelo (F-22): letra
 * gobernada en esta sede, gemela de la nota de SALVORA. El
 * catálogo (src/core/catalog.ts) guarda datos y su asiento
 * interno (`internalNote`), que nunca se sirve ni se pinta;
 * lo que la ficha enseña sale de aquí, por idioma de sesión.
 *
 * Redacción cobrada en la puerta de letra de la apertura de
 * F-22: solo características estables del modelo; ningún
 * veredicto de encaje (lo calcula la insignia en vivo),
 * ninguna velocidad (su sede es «Medido en esta
 * computadora»), ningún superlativo sin cobrar contra el
 * propio catálogo o la fuente oficial, ninguna afirmación
 * sobre el gesto de descarga que la app no hace. El bge no
 * se registra: no se ofrece en la superficie y su ficha no
 * existe, así que su ausencia es parte de la cura y
 * `modelDescription` devuelve null para él.
 */
export const MODEL_DESCRIPTIONS: Record<string, Record<SupportLang, string>> = {
  "qwen3-0.6b-q4km": {
    es: "El más ligero del catálogo, pensado para computadoras de 8 GB o con la memoria ya muy ocupada.",
    en: "The lightest model in the catalog, made for 8 GB computers or machines whose memory is already busy.",
    pt: "O mais leve do catálogo, feito para computadores de 8 GB ou com a memória já bem ocupada.",
  },
  "qwen2.5-0.5b-instruct-q4km": {
    es: "La opción mínima: un modelo muy pequeño para máquinas con muy poca memoria de sobra.",
    en: "The minimum option: a very small model for machines with very little memory to spare.",
    pt: "A opção mínima: um modelo bem pequeno para máquinas com pouquíssima memória sobrando.",
  },
  "qwen2.5-1.5b-instruct-q4km": {
    es: "Un clásico ligero de la generación Qwen2.5: más capaz que los pequeños y todavía cómodo en máquinas modestas.",
    en: "A light classic from the Qwen2.5 generation: more capable than the small ones, still comfortable on modest machines.",
    pt: "Um clássico leve da geração Qwen2.5: mais capaz que os pequenos e ainda confortável em máquinas modestas.",
  },
  "qwen3-1.7b-q4km": {
    es: "El equilibrio para máquinas de 8 GB: generación nueva de Qwen3, con contexto amplio de sobra.",
    en: "The balance point for 8 GB machines: a new Qwen3 generation model, with context to spare.",
    pt: "O equilíbrio para máquinas de 8 GB: geração nova do Qwen3, com contexto de sobra.",
  },
  "qwen3-4b-instruct-2507-q4km": {
    es: "Un salto claro sobre todo lo que un teléfono puede cargar: 4B denso de la generación 2507, pensado para máquinas de 16 GB.",
    en: "A clear step above anything a phone can load: a dense 4B from the 2507 generation, made for 16 GB machines.",
    pt: "Um salto claro acima de tudo o que um telefone consegue carregar: 4B denso da geração 2507, feito para máquinas de 16 GB.",
  },
  "qwen2.5-7b-instruct-q4km": {
    es: "El fuerte clásico de Qwen2.5, de razonamiento sólido, para máquinas de 16 GB en adelante.",
    en: "The classic Qwen2.5 strong model, with solid reasoning, for machines with 16 GB and up.",
    pt: "O forte clássico do Qwen2.5, de raciocínio sólido, para máquinas de 16 GB em diante.",
  },
  "lfm2.5-8b-a1b-q4km": {
    es: "Un MoE de 8B con cerca de 1,5B activos por token: una arquitectura rápida, de LiquidAI. Razona antes de responder. Su licencia limita el uso comercial a entidades con menos de 10 millones de dólares de ingresos al año.",
    en: "An 8B MoE with about 1.5B active per token: a fast architecture from LiquidAI. It reasons before answering. Its license limits commercial use to entities with under 10 million US dollars in yearly revenue.",
    pt: "Um MoE de 8B com cerca de 1,5B ativos por token: uma arquitetura rápida, da LiquidAI. Ele raciocina antes de responder. Sua licença limita o uso comercial a entidades com menos de 10 milhões de dólares de receita por ano.",
  },
  "gemma-4-e4b-it-q4_0": {
    es: "La alternativa de Google, con cuantización QAT oficial.",
    en: "Google's alternative, with official QAT quantization.",
    pt: "A alternativa do Google, com quantização QAT oficial.",
  },
  "gemma-4-e2b-it-q4_0": {
    es: "La Gemma 4 pequeña de Google: más ligera que la E4B, para PCs modestos.",
    en: "Google's smaller Gemma 4: lighter than the E4B, for modest PCs.",
    pt: "A Gemma 4 menor do Google: mais leve que a E4B, para PCs modestos.",
  },
  "qwen3-8b-q4km": {
    es: "El fuerte moderno de Qwen3: una generación después del 7B clásico, con licencia Apache pura.",
    en: "The modern Qwen3 strong model: one generation after the classic 7B, under a pure Apache license.",
    pt: "O forte moderno do Qwen3: uma geração depois do 7B clássico, com licença Apache pura.",
  },
  "qwen3-14b-q4km": {
    es: "El peldaño denso intermedio de Qwen3, para máquinas con mucha memoria.",
    en: "The intermediate dense step in the Qwen3 line, for machines with plenty of memory.",
    pt: "O degrau denso intermediário do Qwen3, para máquinas com bastante memória.",
  },
  "qwen3-32b-q4km": {
    es: "El techo denso del catálogo: el Qwen3 más grande, para máquinas de 32 GB que prefieren un modelo denso a un MoE.",
    en: "The dense ceiling of the catalog: the largest Qwen3, for 32 GB machines that prefer a dense model over an MoE.",
    pt: "O teto denso do catálogo: o maior Qwen3, para máquinas de 32 GB que preferem um modelo denso a um MoE.",
  },
  "qwen3-30b-a3b-q4km": {
    es: "El MoE original de 30B, con modo de pensamiento híbrido. Para conversar, su variante Instruct-2507 suele ser la mejor elección.",
    en: "The original 30B MoE, with a hybrid thinking mode. For chatting, its Instruct-2507 variant is usually the best pick.",
    pt: "O MoE original de 30B, com modo de pensamento híbrido. Para conversar, a variante Instruct-2507 costuma ser a melhor escolha.",
  },
  "qwen3-30b-a3b-instruct-2507-q4km": {
    es: "El recomendado para conversar en máquinas de 32 GB: un MoE de 30B sin modo de pensamiento y sin condiciones de licencia.",
    en: "The recommended chat model for 32 GB machines: a 30B MoE with no thinking mode and no license conditions.",
    pt: "O recomendado para conversar em máquinas de 32 GB: um MoE de 30B sem modo de pensamento e sem condições de licença.",
  },
  "mistral-small-3.1-24b-q4km": {
    es: "La alternativa europea de 24B, de Mistral, con licencia Apache. Solo para máquinas de 32 GB.",
    en: "The European 24B alternative, from Mistral, under an Apache license. Only for 32 GB machines.",
    pt: "A alternativa europeia de 24B, da Mistral, com licença Apache. Só para máquinas de 32 GB.",
  },
  "phi-4-q4km": {
    es: "El razonador de Microsoft con licencia MIT: 14B pensado para máquinas de 16 GB. Su contexto máximo es de 16.384, la mitad del techo de su clase.",
    en: "Microsoft's reasoning model under an MIT license: 14B made for 16 GB machines. Its maximum context is 16,384, half the ceiling of its class.",
    pt: "O modelo de raciocínio da Microsoft com licença MIT: 14B feito para máquinas de 16 GB. Seu contexto máximo é de 16.384, metade do teto da sua classe.",
  },
  "llama-3.1-8b-instruct-q4km": {
    es: "El 8B de Meta, con la licencia comunitaria de Llama. A igual tamaño, el Qwen3-8B trae licencia Apache pura.",
    en: "Meta's 8B, under the Llama community license. At the same size, Qwen3-8B carries a pure Apache license.",
    pt: "O 8B da Meta, com a licença comunitária do Llama. No mesmo tamanho, o Qwen3-8B traz licença Apache pura.",
  },
  "gemma-3-12b-it-q4km": {
    es: "El 12B de Google bajo los términos de Gemma. Su atención híbrida hace su memoria de contexto más ligera de lo que su tamaño sugiere.",
    en: "Google's 12B under the Gemma terms. Its hybrid attention makes its context memory lighter than its size suggests.",
    pt: "O 12B do Google sob os termos do Gemma. Sua atenção híbrida deixa a memória de contexto mais leve do que o tamanho sugere.",
  },
  "gemma-3-27b-it-qat-q4_0": {
    es: "El Gemma grande, con cuantización QAT oficial y atención híbrida, bajo los términos de Gemma.",
    en: "The large Gemma, with official QAT quantization and hybrid attention, under the Gemma terms.",
    pt: "O Gemma grande, com quantização QAT oficial e atenção híbrida, sob os termos do Gemma.",
  },
  "lfm2-vl-450m-q4_0": {
    es: "El modelo de fotos: contesta preguntas sobre una foto o una captura, sin internet. Responde en español e inglés. Necesita su proyector de visión. Su licencia limita el uso comercial a entidades con menos de 10 millones de dólares de ingresos al año.",
    en: "The photo model: it answers questions about a photo or a screenshot, offline. It answers in Spanish and English. It needs its vision projector. Its license limits commercial use to entities with under 10 million US dollars in yearly revenue.",
    pt: "O modelo de fotos: responde perguntas sobre uma foto ou uma captura de tela, sem internet. Responde em espanhol e inglês. Precisa do seu projetor de visão. Sua licença limita o uso comercial a entidades com menos de 10 milhões de dólares de receita por ano.",
  },
  "lfm2-vl-450m-mmproj-q8_0": {
    es: "Los ojos del modelo de fotos: descárgalo junto a ese modelo para que pueda ver tus fotos.",
    en: "The eyes of the photo model: download it together with that model so it can see your photos.",
    pt: "Os olhos do modelo de fotos: baixe junto com esse modelo para que ele possa ver suas fotos.",
  },
  "gemma-4-e4b-it-mmproj": {
    es: "Funciona junto al modelo Gemma 4 E4B para que conteste preguntas sobre fotos en español, inglés y portugués, cuando Gemma 4 es tu modelo de chat.",
    en: "Works together with the Gemma 4 E4B model so it can answer questions about photos in Spanish, English and Portuguese, when Gemma 4 is your chat model.",
    pt: "Funciona junto com o modelo Gemma 4 E4B para que ele responda perguntas sobre fotos em espanhol, inglês e português, quando o Gemma 4 é o seu modelo de chat.",
  },
  "multilingual-e5-small-q8": {
    es: "El modelo de búsqueda de NIDO: convierte tus paquetes y tus documentos en vectores en español, inglés y portugués, para encontrarlos por su significado. NIDO lo gestiona por su cuenta.",
    en: "NIDO's search model: it turns your packs and your documents into vectors in Spanish, English and Portuguese, so they can be found by what they mean. NIDO manages it on its own.",
    pt: "O modelo de busca do NIDO: transforma seus pacotes e seus documentos em vetores em espanhol, inglês e português, para encontrá-los pelo significado. O NIDO cuida dele por conta própria.",
  },
};

/**
 * La descripción de la ficha de un modelo, por idioma de
 * sesión; null cuando el modelo no se registra (el bge) o
 * el id no existe: la descripción ausente es un dato, no un
 * error, y la ficha simplemente no pinta el párrafo.
 */
export function modelDescription(id: string, lang: SupportLang): string | null {
  const entry = MODEL_DESCRIPTIONS[id];
  if (!entry) return null;
  return entry[lang] ?? entry.es;
}
