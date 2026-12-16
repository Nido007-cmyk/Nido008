> **Language:** English · [Español](es/ARCHITECTURE.md)

# NIDO PC architecture

This is the public overview of how NIDO PC is built: the pieces,
the security model and the memory math that decides which models a
given machine can run. It describes the code in this repository as
it stands.

## The shape

NIDO PC has two layers:

- **`src/` — the core.** Platform-free TypeScript: the agent loop,
  the deterministic tool layer, retrieval over local knowledge,
  the grounding judge, the model catalog and its memory math, the
  encrypted stores and the security primitives. The core knows
  nothing about the operating system or the window it runs in.
- **`app/` — the desktop shell.** An Electron app that hosts the
  core: the vault door, the views (chat, library, agenda, models,
  settings), the system services (notifications, tray, the
  scheduling clock) and the single verified door through which
  model and pack files enter the machine.

## The engine

Inference is llama.cpp through node-llama-cpp, running GGUF models
stored on the user's own machine, with precompiled engine binaries
per platform and GPU backends (CUDA, Vulkan, Metal) used when the
machine offers them. One model is loaded at a time; switching
models frees the previous one.

Questions about a photo or a screenshot take a second route, because
node-llama-cpp has no image input. They run on llama.cpp's
multimodal support through `@fugood/llama.node`, in a separate
utility process that lives for one question: it loads the vision
model and its projector on the CPU, answers, and exits. The vision
model is either the small LFM2-VL-450M with its projector, or
Gemma 4 E4B with its own projector when Gemma 4 E4B is the active
chat model. Before loading, the same memory math decides whether
the vision model fits next to the chat model or the chat model has
to be unloaded for the question. The photo is read from a temporary
copy, scaled down and re-encoded without its metadata, that is
deleted when the answer ends. The code lives in `src/vision/` and
`app/electron/visionProcess.ts`.

## Whether a model fits is computed, not guessed

A model's working set is accounted in full before anything loads:

```
working set = weights (the whole file)
            + KV cache (2 × layers × context × KV heads × head dimension × bytes per element)
            + compute buffers
            + logits
```

Against that stands the machine's budget: its available memory
minus a reserve of max(2 GiB, 20% of total RAM), capped at 8 GiB.
Context ceilings follow the budget class: 32,768 tokens at a budget
of 8 GiB or more, 16,384 at 4 GiB or more, 8,192 below that, with a
floor of 2,048. If a model only fits degraded, the app says what
was degraded and why; if it does not fit, it says so with the
numbers shown. The verdict the load path reaches is the verdict
the interface shows. The implementation lives in `src/core/ram.ts`
and `src/inference/ramBudget.ts`.

## Security model

- **No internet after your downloads.** The only internet the app
  uses is the download of models, voice models and knowledge
  packs that the user starts, each one verified before it is
  used. No accounts, no telemetry, no analytics and no online
  license checks. One listening port is NIDO messages on the
  local network (`src/p2p/lan/nodeLanManager.ts`, mDNS announcement
  in `src/p2p/lan/mdns.ts`), only after its terms are accepted and
  with the vault open. The other is the optional local API
  (`src/localApi/server.ts`, driven by `app/electron/localApi.ts`),
  bound to 127.0.0.1 only, off by default, with the vault open and
  a bearer key. Its turns run through the same `runTurn` pipeline
  and judge as the chat, and every tool that can change something
  asks in NIDO's window first (`src/localApi/writeGuard.ts`).
  Without either, zero sockets.
- **MCP tools: no network from NIDO, a yes before every call.**
  The optional MCP client (`src/mcp/client.ts`, managed by
  `app/electron/mcp.ts`) starts only programs the user added in
  Settings, without a shell and only while the vault is open, and
  speaks JSON-RPC over their standard input and output; no socket
  is opened for it. Each MCP tool joins the chat turn's catalog
  behind `withConfirmation` (`src/mcp/tools.ts`), so every call
  shows the program, the tool and the exact arguments (the whole
  JSON, with format and direction characters escaped; over
  `MCP_MAX_CONFIRM_ARGS_CHARS`, 8,000, the call is refused without
  asking) and needs a yes, with the same frozen-arguments check as
  NIDO's own tools.
  Tool descriptions and results are untrusted tool output. The
  program itself runs with the user's permissions and may use the
  network on its own, which NIDO neither sees nor logs.
- **One verified door.** Every model file is checked by exact size
  and sha256 against the catalog in a single function
  (`src/core/loadPath.ts`) before the native parser sees a single
  byte. Downloads land in a `.part` file, are verified, and are
  renamed atomically (`src/core/download.ts`). No URL ever reaches
  the engine.
- **Encrypted local data.** Conversations, notes, reminders,
  calendar, contacts and personal documents live in a local
  encrypted database (SQLCipher). The key is derived from the
  user's password and never leaves the machine; there is no
  recovery, by design.
- **Only official packs.** The pack door accepts only the official
  NIDO and SALVORA knowledge packs. Every pack is verified by its
  SHA-256 against the catalog pin; SALVORA packs are also verified
  by their Ed25519 signature.
- **The agent asks first.** Actions that change anything go
  through an explicit confirmation, and every tool the agent can
  use has its own switch in Settings.

## Knowledge and grounding

Answers are grounded in local sources: the official knowledge
packs, the documents the user imports and the app's own memory.
Retrieval uses a multilingual embedding model (multilingual-e5)
pinned by hash, and a grounding judge checks what the model claims
against the sources, sentence by sentence; each answer carries a
badge that states how it was checked.

## Languages

The interface and the deterministic layer speak English, Spanish
and Portuguese with full parity across the three: every string
exists in all three, and translations are written to sound natural
in their own language, never word for word.

## Testing

The core carries a full test battery (Vitest) that runs from this
repository (`npm test`), including negative tests for every
security door described above: a model file altered by a single
byte is refused by hash before the parser runs. What a given
machine cannot execute is declared as not executed, never
presented as tested.

## Licenses

NIDO PC is MIT (see [LICENSE](../LICENSE)). llama.cpp,
node-llama-cpp and `@fugood/llama.node` are MIT. Each model keeps its own license, shown on
its card before download; the app never redistributes model
weights.
