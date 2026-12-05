/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * toolDescriptions.ts — las descripciones del catálogo de herramientas en
 * inglés y portugués (auditoría de la 0.1.112, bloque 4).
 *
 * El catálogo entraba en español en el prompt de sistema de un turno en
 * inglés o portugués. La descripción española sigue viviendo en el
 * manifiesto (manifest.ts), que es la fuente de verdad del contrato; aquí
 * van sus gemelas, escritas para leerse naturales en cada lengua, no
 * traducidas palabra por palabra. Los nombres de herramienta y de
 * parámetro no se traducen: son el contrato con el despachador.
 *
 * Las gemelas de las herramientas cuya descripción de PC dice lo mismo
 * que la del móvil son las del móvil; las de las que PC adaptó a esta
 * computadora (la agenda y el calendario propios, el transporte NIDO a
 * NIDO que aún no existe aquí, el selector de archivos que aún no está)
 * están escritas para el significado de PC, no copiadas del teléfono.
 *
 * La batería del bloque 4 (systemPromptLang0112.test.ts) exige una
 * entrada por herramienta del manifiesto: una herramienta nueva sin
 * sus gemelas rompe la batería.
 */

export const TOOL_DESCRIPTIONS_I18N: Readonly<Record<string, { en: string; pt: string }>> = {
  save_note: {
    en: "Saves a text note in the encrypted local store.",
    pt: "Guarda uma nota de texto no armazenamento local cifrado.",
  },
  list_notes: {
    en: "Lists the saved notes (titles and dates, without their content).",
    pt: "Lista as notas guardadas (títulos e datas, sem o conteúdo).",
  },
  read_note: {
    en: "Reads a note's content by its id.",
    pt: "Lê o conteúdo de uma nota pelo id.",
  },
  delete_note: {
    en: "Deletes a note by its id. It can't be undone and asks the user to confirm; the title goes in the confirmation so they know what is being deleted.",
    pt: "Apaga uma nota pelo id. Não tem volta e pede confirmação ao usuário; o título vai na confirmação para que saiba o que está sendo apagado.",
  },
  delete_memory: {
    en: "Forgets a saved memory (a fact or a person) by its id. It can't be undone and asks the user to confirm; the memory goes in the confirmation so they know what is being deleted.",
    pt: "Esquece uma memória guardada (um dado ou uma pessoa) pelo id. Não tem volta e pede confirmação ao usuário; a memória vai na confirmação para que saiba o que está sendo apagado.",
  },
  create_reminder: {
    en: "Creates a local reminder (a system alarm, no cloud).",
    pt: "Cria um lembrete local (alarme do sistema, sem nuvem).",
  },
  delete_reminder: {
    en: "Deletes a reminder by its id and cancels its notification. It can't be undone and asks the user to confirm; the text goes in the confirmation so they know what is being deleted.",
    pt: "Apaga um lembrete pelo id e cancela o aviso. Não tem volta e pede confirmação ao usuário; o texto vai na confirmação para que saiba o que está sendo apagado.",
  },
  remember_fact: {
    en: "Saves a fact about the user in persistent memory.",
    pt: "Guarda um dado sobre o usuário na memória persistente.",
  },
  save_person: {
    en: "Saves a person in NIDO's address book (name, family tie or relationship, notes, phone number and birthday). If it comes with a birthday, NIDO sets up its yearly reminder.",
    pt: "Guarda uma pessoa na agenda do NIDO (nome, parentesco ou relação, notas, telefone e aniversário). Se vier com aniversário, o NIDO monta o aviso anual dele.",
  },
  device_time: {
    en: "Returns the device's current date and time.",
    pt: "Devolve a data e a hora atuais do aparelho.",
  },
  calculate: {
    en: "Deterministic calculator: evaluates an arithmetic expression with no internet. Operators: + - * / % ^ and parentheses. Functions: sqrt abs round floor ceil sin cos tan ln log exp. Constants: pi, e. For percentages use x/100*y (e.g. «15/100*200» for 15% of 200).",
    pt: "Calculadora determinística: avalia uma expressão aritmética sem internet. Operadores: + - * / % ^ e parênteses. Funções: sqrt abs round floor ceil sin cos tan ln log exp. Constantes: pi, e. Para porcentagens use x/100*y (ex.: «15/100*200» para 15% de 200).",
  },
  convert_units: {
    en: "Converts between units of length, weight, temperature, volume and time. Accepts names in Spanish and English («meters», «pounds», «inches»). Units: m km cm mm mi ft in | kg g lb oz | c f k | l ml gal cup | s min h day.",
    pt: "Converte entre unidades de comprimento, peso, temperatura, volume e tempo. Aceita nomes em espanhol e inglês («metros», «libras», «polegadas»). Unidades: m km cm mm mi ft in | kg g lb oz | c f k | l ml gal cup | s min h day.",
  },
  create_calendar_event: {
    en: "Creates an event in this computer's NIDO calendar, stored in its encrypted database. It doesn't touch the system calendar.",
    pt: "Cria um evento no calendário do NIDO deste computador, guardado na sua base cifrada. Não mexe no calendário do sistema.",
  },
  list_calendar_events: {
    en: "Lists events from this computer's NIDO calendar within a date range.",
    pt: "Lista eventos do calendário do NIDO deste computador num intervalo de datas.",
  },
  find_contact: {
    en: "Searches by name in this computer's NIDO address book, stored in its encrypted database. It never dumps the whole address book.",
    pt: "Procura pelo nome na agenda do NIDO deste computador, guardada na sua base cifrada. Nunca despeja a agenda inteira.",
  },
  find_help_nearby: {
    en: "Finds help near a named place in the installed places pack (drinking water, hospitals, clinics, pharmacies, fire stations, police and assistance or weather shelters): it returns what is nearest in a straight line with the date of the data. With no pack installed or no place named, it says so and invents nothing.",
    pt: "Busca ajuda perto de um lugar nomeado no pacote de lugares instalado (água potável, hospitais, clínicas, farmácias, bombeiros, polícia e abrigos de assistência ou contra intempéries): devolve o que está mais perto em linha reta com a data dos dados. Sem pacote instalado ou sem lugar nomeado, diz isso e não inventa nada.",
  },
  read_picked_file: {
    en: "Reads as text the content of a file the user picks (up to 200 KB). On PC the file picker isn't available yet at this stage: the tool says exactly that and points to importing the document from the NIDO Library or pasting its text into the chat.",
    pt: "Lê como texto o conteúdo de um arquivo que o usuário escolha (até 200 KB). No PC o seletor de arquivos ainda não está disponível nesta etapa: a ferramenta responde isso mesmo e remete a importar o documento da Biblioteca do NIDO ou a colar o texto no chat.",
  },
  use_skill: {
    en: "Loads a skill's detailed step-by-step instructions. Use it when the task fits one of the skills listed in your prompt.",
    pt: "Carrega as instruções detalhadas, passo a passo, de uma skill. Use quando a tarefa se encaixar numa das skills listadas no seu prompt.",
  },
  analyze_table: {
    en: "Analyzes tabular data (CSV/TSV) you already have as text: columns, numeric statistics (sum, average, min, max), text values and the first rows. Supports filter («product=bread», «amount>100», combine with «;»), sort_by («-column» = descending) and top_n.",
    pt: "Analisa dados em tabela (CSV/TSV) que você já tenha como texto: colunas, estatísticas numéricas (soma, média, mín., máx.), valores de texto e as primeiras linhas. Aceita filter («produto=pão», «valor>100», combine com «;»), sort_by («-coluna» = decrescente) e top_n.",
  },
  nido_send_message: {
    en: "Saves a message for an already paired NIDO contact in this session's outbox, unencrypted. On PC there is no NIDO-to-NIDO transport yet: the message isn't delivered on its own and is lost when the app closes. If the name isn't a paired contact, the tool saves nothing and says so.",
    pt: "Guarda uma mensagem para um contato NIDO já pareado na fila de saída desta sessão, sem cifrar. No PC ainda não há transporte de NIDO para NIDO: a mensagem não se entrega sozinha e se perde ao fechar o app. Se o nome não for de um contato pareado, a ferramenta não guarda nada e diz isso.",
  },
  nido_read_inbox: {
    en: "Reads the received NIDO messages that haven't been read yet. On PC the inbox is always empty at this stage: there is no transport receiving messages yet.",
    pt: "Lê as mensagens NIDO recebidas que ainda não foram lidas. No PC a caixa de entrada está sempre vazia nesta etapa: ainda não há transporte que receba mensagens.",
  },
  nido_my_code: {
    en: "Shows your NIDO pairing code (for the other device to scan as a QR) and your fingerprint to check in person.",
    pt: "Mostra o seu código de emparelhamento NIDO (para o outro dispositivo escanear como QR) e a sua impressão digital para conferir pessoalmente.",
  },
  nido_pair: {
    en: "Pairs a NIDO contact by scanning their code (the QR text their NIDO shows you). This is the only way contacts are accepted: mutual opt-in. If the code clashes by name with another live contact of a DIFFERENT identity, you must ask the user for an explicit choice (see disambiguation): without a choice, pairing is cancelled; never assume «replace».",
    pt: "Pareia um contato NIDO escaneando o código dele (o texto do QR que o NIDO dele te mostra). Só assim se aceitam contatos: opt-in mútuo. Se o código colidir pelo nome com outro contato ativo de OUTRA identidade, peça ao usuário uma escolha explícita (ver disambiguation): sem escolha, o emparelhamento é cancelado; nunca presuma «replace».",
  },
  nido_review_tasks: {
    en: "Shows the remote NIDO tasks waiting for your approval: who asks, what they ask and when they arrived. Read only.",
    pt: "Mostra as tarefas NIDO remotas que aguardam a sua aprovação: quem pede, o que pede e quando chegaram. Só leitura.",
  },
  nido_approve_task: {
    en: "Approves a queued remote NIDO task (the user's explicit decision). It doesn't run it: it only records the approval.",
    pt: "Aprova uma tarefa NIDO remota na fila (decisão explícita do usuário). Não a executa: só registra a aprovação.",
  },
  nido_reject_task: {
    en: "Rejects a queued remote NIDO task (the user's explicit decision).",
    pt: "Recusa uma tarefa NIDO remota na fila (decisão explícita do usuário).",
  },
};
