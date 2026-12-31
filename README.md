> **Language:** English · [Español](README.es.md)

<p align="center">
  <img src="app/public/mascot-nido.png" alt="NIDO mascot" width="120">
</p>

<h1 align="center">NIDO PC</h1>

<p align="center"><b>Your agent, your world, on your computer.</b><br>
A private AI assistant for desktop. Everything the app does with
what you already have works 100% offline.</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-green"></a>
  <a href="https://github.com/Nido007-cmyk/Nido008/releases/tag/v0.1.14-alpha"><img alt="Version: v0.1.14-alpha" src="https://img.shields.io/badge/version-v0.1.14--alpha-blue"></a>
  <a href="https://github.com/Nido007-cmyk/Nido008/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Nido007-cmyk/Nido008/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Platform: Windows" src="https://img.shields.io/badge/platform-Windows-3A563F">
</p>

NIDO PC is a private personal assistant for desktop that runs
large language models on your own machine. The first time you
open the app, you download the language model you choose for
this computer. Downloads happen only when you ask for them: the
models and packs you add later are downloaded once and then
work with no connection. Everything the app does with what you
already have works 100% offline. No accounts, no telemetry, no
cloud. Your conversations, notes, reminders and personal
documents live in an encrypted local database that only your
password opens. It shares the soul of the
[NIDO mobile app](https://github.com/Nido007-cmyk/Nido) and adds
what a computer unlocks: larger models by default, long
contexts, and the full tool catalog always present.

**The model is for conversation. The help is not.**

> **Fourteenth alpha.** The latest public alpha of NIDO PC,
> [v0.1.14-alpha](https://github.com/Nido007-cmyk/Nido008/releases/tag/v0.1.14-alpha),
> is published in Releases with its Windows installer and its
> verification hash. It is early alpha software: it can fail,
> and it will change. If something breaks, please report it:
> bug reports are how this app gets better.

## Support NIDO

NIDO is free, and it stays free. One person builds it and
pays for all of it: the test devices, the compute that
builds each offline map, the accounts. If NIDO is useful
to you, there are three ways to help it keep going.

1. **Check a language.** NIDO speaks several languages
   and gets some of them wrong. If you are a native
   speaker, the language issues on this repo are open for
   reviewers.
2. **Test it and report what breaks.** Every report gets
   read, and most fixes in recent releases started as one.
3. **Chip in, if you can.** A few dollars a month covers
   map builds, test hardware and CI. Details and options
   are on the
   [support page](https://salvorapacks.com/apoyar-a-nido.html).
   Nothing is unlocked by donating, and donations are not
   tax-deductible. The app is the same either way.

## What it does today

- **Chat with a large local model.** Pick from a catalog of open
  models sized for your machine, from small and fast to 32B
  class models on machines with the memory for them, Gemma 4
  E2B included since 0.1.8. NIDO tells you plainly what fits
  your computer and what does not.
- **Answers checked against sources.** A grounding judge checks
  what the model claims against the sources at hand, sentence
  by sentence, and each answer carries a badge that says how it
  was checked.
- **Official knowledge packs.** Local knowledge packs (the NIDO
  and SALVORA packs, the same ones the mobile app uses) answer
  from verified local content with no network at all.
- **Your own documents.** Import your documents and ask about
  them; answers cite the document and the page.
- **Deep research.** Give NIDO a hard question and it breaks it
  down into sub-questions, searches your knowledge packs and
  your documents for each one, and puts every claim through the
  grounding judge before it reaches you. You see the plan and
  its estimated cost before anything runs, and you can edit it.
  The report comes in four styles and stays saved in the app,
  and if you close NIDO in the middle of a run, the session
  resumes where it stopped when you come back.
- **Memory, calendar and reminders on your machine.** What NIDO
  remembers for you, your calendar and your contacts live
  inside the app, encrypted, and never sync anywhere.
- **Calendar and contacts move with you.** Import and export
  your calendar and contacts as standard .ics and .vcf files,
  with a preview of what will change before anything is written.
- **Scheduled tasks.** Create tasks that run later or on a
  schedule, inside the app, and read their results when you
  come back.
- **A network log you can read.** Settings shows every
  connection the app has made: what kind it was, where it went,
  how much data it carried and when. Never the content.
- **An optional local API for your other apps.** Since 0.1.8.
  It is off until you turn it on in
  Settings, under Security. Then other apps on this computer can
  talk to NIDO the way they talk to the OpenAI API, at
  127.0.0.1 with a key that NIDO creates. It never listens on
  your network, every answer still goes through NIDO's checks,
  and anything NIDO would do or save for that app asks you first
  in NIDO's window.
- **Tools from other programs (MCP), with a yes for every use.**
  Since 0.1.8. NIDO comes with none: you add a
  program that speaks MCP in Settings, next to the agent's
  permissions, and NIDO starts it while it is unlocked. Every
  time the agent wants to use one of its tools, NIDO asks you
  first in the conversation, showing the program, the tool and
  the exact data it would send, in full.
- **A built-in guide.** The Learn section inside the Library
  teaches every feature with examples you can tap, written only
  for what the app really does.
- **Voice on your device.** Dictate your messages and have
  answers read aloud, in English, Spanish and Portuguese, with
  speech models that run entirely on your machine.
- **Three languages.** The whole interface speaks English,
  Spanish and Portuguese.

## Watch

A first look at NIDO PC running, recorded during development:
the [sneak peek video](https://github.com/Nido007-cmyk/Nido008/issues/1),
in this repo's first issue.

## Install

1. Download the Windows installer, `nido-pc.Windows.0.1.14.x64.exe`,
   from the
   [v0.1.14-alpha release](https://github.com/Nido007-cmyk/Nido008/releases/tag/v0.1.14-alpha),
   together with its `.sha256` file.
2. Verify the download before opening it. In a Command Prompt
   window, in the folder where you saved it:

   ```bat
   certutil -hashfile nido-pc.Windows.0.1.14.x64.exe SHA256
   ```

   The value must match the `.sha256` file exactly. The
   SHA-256 of the installer is `01cef711365e17dd7761e0641c5329159a880046a0e931ab34665dbe3b9c372d`. If the
   value does not match, delete the download and get it again
   from the release page.
3. Run the installer. Windows will show a SmartScreen notice
   because the installer carries no commercial code-signing
   certificate. That is expected, and it is a decision, not an
   oversight: NIDO PC is free and open source, and its
   guarantee is the open code plus the matching hash, not a
   purchased signature. If your hash matched in step 2, choose
   **More info** and then **Run anyway**.
4. On first launch you download the language model you choose
   for this computer. Downloads happen only when you ask for
   them: models and packs you add later download once and then
   work offline. Everything the app does with what you have
   runs 100% offline.

You can also build NIDO PC from source; see
[Build from source](#build-from-source) below.

## Privacy and security

- Everything runs on your machine. After the downloads you
  approve (models, voice models and knowledge packs, each
  verified by its hash), the app needs no internet. It listens
  only for NIDO messages on your local network, after you
  accept its terms, and for the optional local API, which is
  off until you turn it on and listens only on this computer
  (127.0.0.1). Details in [PRIVACY.md](PRIVACY.md).
  If you add a program for MCP tools, NIDO talks to it only on
  this computer, through its input and output, but that program
  can use the internet on its own.
- No accounts, no telemetry, no analytics, nothing phones home.
- Your data is stored encrypted. Lose the password and the
  data is gone: there is no recovery, by design.
- A NIDO PC backup restores only on NIDO PC, and a phone
  backup only on a phone. To carry your memory between the
  two, use **Portable memory** (Settings, under Security); see
  [docs/MEMORY_EXPORT.md](docs/MEMORY_EXPORT.md).
- The full statement is in [PRIVACY.md](PRIVACY.md), and how
  to report a vulnerability privately is in
  [SECURITY.md](SECURITY.md).

## Status

NIDO PC is in active development, version 0.1.14. The latest
public alpha, v0.1.14-alpha, is published in Releases with its
Windows installer; it follows v0.1.13-alpha, v0.1.12-alpha, v0.1.11-alpha, v0.1.10-alpha, v0.1.9-alpha, v0.1.8-alpha, v0.1.7-alpha, v0.1.6-alpha, v0.1.5-alpha, v0.1.4-alpha, v0.1.3-alpha, v0.1.2-alpha, v0.1.1-alpha and v0.1.0-alpha. The code in this repository is the development
branch itself: it moves ahead of the latest public alpha
between releases. Working today: the chat, the model catalog with its verified
downloads, the encrypted memory, the calendar, contacts and
reminders, calendar and contact import and export in .ics and
.vcf, scheduled tasks, the document library, on-device voice
(dictation and read-aloud), deep research with its saved
reports, the built-in guide, the optional local API for other
apps on this computer and MCP tools with a yes for every call.

At the last verified milestone (the CI run on main, run 52929850869 on 8942f054, the commit v0.1.14-alpha was built from), the test battery passed with no failures, on Windows and on Linux: 819 test files passing and 18 skipped; 16842 tests passing on Linux and 16837 on Windows, 10 expected failures and 154 (Linux) to 159 (Windows) skipped (the suites that need the house's own model files declare their skip by name).

The public CI runs the full battery, on Windows and on Linux,
on what this repository ships: the suites that need the house's own model files
declare their skip by name, and everything else runs.

NIDO PC is early alpha software. It can fail, and it will
change. What every version promises is fewer failures than the
one before it, and release notes that say plainly what got
better.

## NIDO on your phone

NIDO also lives on Android, with the same promise: fully
offline, private, no accounts. Get the newest Android
version from the
[releases page of the mobile repository](https://github.com/Nido007-cmyk/Nido/releases).

## Build from source

```sh
npm install
npm test            # the full test battery (the core, src/)
npm run typecheck   # typecheck the core
npm run catalog     # per-machine-class catalog verdicts
npm run probe       # engine smoke test from the terminal
```

The desktop shell lives in `app/`:

```sh
cd app
npm install
npm run typecheck
npm run build:vite  # build the app
npm run dist:dir    # package it, unpacked, with electron-builder
```

Packaging uses electron-builder 27.0.0-alpha.17 and the update
check uses electron-updater 7.0.0-alpha.16; both are
pre-release versions. Only the Windows installer is published
and tested. The macOS and Linux targets are configured but not
published or tested, and a macOS build from source carries
only an ad hoc signature, so macOS may warn about it or refuse
to open it. The published installer has no update source:
new versions come from the Releases page.

The public architecture overview lives in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The rules for
contributing are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Project layout

- `src/`: the core of the app (agent, retrieval, grounding,
  models, security), shared logic with no platform code.
- `app/`: the desktop shell (Electron), its services and the
  interface.
- `scripts/`: the public build and verification scripts (the
  catalog report, the engine probe and the knowledge-pack
  library the tests use).
- `knowledge-packs/`: the official packs this app accepts.
- `assets/`: the retrieval corpus and the pack files that the
  test battery reads. The installer does not ship them.
- `docs/`: the project's constitution and principles, and the
  architecture overview.

## Contributing

Bug reports and feedback from testers are the most useful
contribution right now. Please use the issue templates: the
app's own "Report a problem" opens the same door. For code,
read [CONTRIBUTING.md](CONTRIBUTING.md) and the
[code of conduct](CODE_OF_CONDUCT.md) first.

## Contact

Bugs and feedback: write from your own mail app to
arsrs91@gmail.com. NIDO never sends anything by itself.

## Credits and license

NIDO PC is NIDO's own code, written for the desktop, under
NIDO's own MIT license. The mobile line's history and
attributions live in the mobile repository. Third-party
components keep their own licenses, listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); the AI
models you download keep their own licenses too, and the app
never redistributes model weights: you download each model
from its publisher.

MIT. See [LICENSE](LICENSE).

Copyright (c) 2026 NIDO contributors.
