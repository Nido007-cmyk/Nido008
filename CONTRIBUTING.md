Language: English · [Español](CONTRIBUTING.es.md)

# Contributing to NIDO PC

Thanks for wanting to help. NIDO PC is a privacy-first desktop
assistant: everything runs on the user's machine, offline, with no
accounts and no telemetry. Contributions are welcome when they
keep that promise intact.

## Ground rules

- **Privacy is not negotiable.** No feature may send user data
  anywhere, add telemetry or analytics, or require an account. If
  a change needs the network for anything beyond the downloads the
  user explicitly approves (models and knowledge packs, verified
  by hash), it does not belong here.
- **Clean room.** This repository is original code under NIDO's
  own MIT license. Do not bring in code copied from other
  assistants or from the mobile line's upstream history. Ideas and
  behavior can be discussed; code is written here.
- **Every contribution arrives under the MIT license** of this
  repository (see [LICENSE](LICENSE)).
- **The sealed thresholds stay sealed.** Retrieval and grounding
  constants, security posture and data formats change only with a
  measured defect, a minimal change and a regression test that
  proves the fix.

## How to contribute

1. Open an issue first for anything larger than a small fix, so
   the shape of the change is agreed before code is written.
2. Work in a branch and open a pull request against `main`.
   Releases enter only through pull requests with green CI.
3. Run the battery before you ask for review:

   ```sh
   npm install
   npm test
   npm run typecheck
   ```

4. In the pull request, say what you tested, with what evidence,
   and what remains untested. Green tests alone do not prove a
   change works on a real machine; say so when that is the case.

## Writing

- User-facing text ships in the three languages of the app
  (English, Spanish, Portuguese) in the same change. Translations
  are written to sound natural in their own language, never word
  for word from another one.
- Plain, human tone: write like a person, in the first person
  where the app speaks for itself, with no marketing filler.

## How reports are handled

We read every report. Anything that can be fixed gets fixed and
lands in a later version; we do not promise dates. Before each
version, the open bug reports in this repository are read in full:
the ones we can reproduce are confirmed against the app and the
fixable ones enter that version's work. If a report cannot be
reproduced, we will ask for the missing detail, and the report
form tells you which detail that usually is.

To report a bug, use the bug report form. The app itself can
prepare a diagnostics summary for you: in the app, open Settings,
then About, and use **Report a problem**. The app prepares the
text on your machine and sends nothing; you review it, copy it and
paste it into the form.

Security vulnerabilities never go in a public issue: see
[SECURITY.md](SECURITY.md) for the private channel.

## Releasing

Releases are published from this repository, and each one closes
with this checklist before its tag is created:

- [ ] `THIRD_PARTY_NOTICES.md` regenerated from the
  `package-lock.json` files of the release candidate (the core
  and the desktop shell), so the versions and licenses it
  declares are the ones the candidate actually ships:
  `npm run notices`, and `npm run notices -- --check` must pass.
- [ ] Update-path gate (DEP-5): before any update source is
  switched on (the first `app-update.yml`), `electron-updater`
  must be on a stable release, or there must be a signed record
  of why the alpha stays, with its signature battery exercised.
  Today it is pinned at 7.0.0-alpha.16 and stays inert while no
  update source exists.
- [ ] `electron-builder` review (DEP-5): as soon as a stable 27
  release compatible with this app exists, review moving the
  installer toolchain off 27.0.0-alpha.17 (the pin in
  `app/package.json`).
- [ ] Embedding-compatibility gate: if the version changes the
  `node-llama-cpp` pin (exact, the same in `package.json` and
  `app/package.json`), capture the fixed probe set
  (`src/rag/embeddingProbes.json`) twice with the same model
  file and prefix, once with the current engine and once with
  the candidate: `npm run embed:probes -- <model.gguf> <out.json>`
  (`--prefix "passage: "` for multilingual-e5). Then
  `npm run verify:embedding-compat -- <current.json> <candidate.json>`
  must exit 0 (every probe's cosine ≥ 0.99988,
  `src/rag/embeddingCompat.ts`). Below the floor the engine does
  not ship, or the packs are re-embedded first. Dependabot never
  proposes `node-llama-cpp`: an engine bump is a manual pull
  request that carries the gate's output.
- [ ] Release notes: the new file in `.github/release-notes/`
  closes with the support line, word for word: "NIDO is built and funded by one person, and it is free for
  everyone. If it helps you, the
  [support page](https://salvorapacks.com/apoyar-a-nido.html)
  lists three ways to help back, from checking a
  translation to chipping in toward the next city map."
- [ ] Public face, after publishing (the same day, each repo by
  pull request): the badge, the cover text, the installer name
  and its SHA-256 in `README.md` and `README.es.md` of the public
  repository, and the supported version in `SECURITY.md` and
  `SECURITY.es.md`; the installer name, its release link and its
  SHA-256 in the README of nido-pc-dev's live branch; the link
  to the PC release in the mobile READMEs;
  and "the current version" of PC on the website's front page
  (`salvorapacks-site/index.html`). Every fingerprint is copied
  from the release's own `.sha256` file, never from memory. The
  closing check is `scripts/check-public-face.mjs` in the mobile
  repository (its `AGENTS.md`, "After the release", has the exact
  command); it must pass. Without this step, v0.1.3-alpha and
  v0.1.4-alpha shipped while the READMEs still announced v0.1.2
  and its fingerprint.
