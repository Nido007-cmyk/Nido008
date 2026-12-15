# Changelog

All notable changes to NIDO PC are recorded here. Versions are
early alphas while the app matures; each one promises fewer
failures than the one before it.

## 0.1.7-alpha (unreleased)

The eighth public alpha of NIDO PC for Windows. It carries the
fixes of a screen-by-screen audit of the interface, the same
audit the phone app went through, looking for rows that squeeze
their text and internal names shown instead of words. Each fix
has a check that keeps it from coming back.

- **The sidebar no longer squeezes its sections.** With a short
  window, the sections of the sidebar kept their height and the
  sidebar scrolls instead of crushing them on top of each other,
  and it no longer scrolls sideways.
- **Download progress reads in full.** The text on a progress
  bar is no longer cut at the top and bottom.
- **Long model names wrap.** A long model name moves its source
  tag to the next line instead of pushing it out of the row.
- **Agent permissions speak your language.** Each tool in
  Settings shows its name and what it does in English, Spanish
  or Portuguese, instead of its internal name.

## 0.1.6-alpha (2026-12-12)

The seventh public alpha of NIDO PC for Windows. The desktop
app takes the phone app's design across every screen, and it
receives the cures of the phone app's latest outside audit,
ported over and rechecked on PC, because the two apps share
their core.

- **One design across both apps.** Same colors, same type
  (Atkinson and Source Serif), same buttons and icons on every
  screen; emojis gave way to the shared icon set, the theme
  follows the system by default, and ninety-one lines with a
  long dash left the visible texts under a permanent CI check.
- **Ambiguous numbers now ask.** A number that reads two ways
  ("1.000", "12,500") asks which reading you mean, in the
  app's three languages; a clear number is rewritten silently,
  and scheduled work never stops to ask.
- **A memory that cannot be read says so.** The app warns you
  and points you to "Memoria" in the sidebar instead of
  answering as if it remembered nothing.
- **Reminders save behind a safety net,** note search stays
  fast on long pasted texts, and the Emergency tab serves its
  built-in fixed table if the installed packs cannot be read,
  so it is never empty.
- **Long conversations page in** sixty messages at a time,
  and a summary that fails now leaves a trace in the local
  telemetry (never the conversation's text) instead of
  passing in silence.

## 0.1.5-alpha (2026-12-09)

The sixth public alpha of NIDO PC for Windows. It carries the fixes
of an outside audit of v0.1.4 and brings over the cures the phone
app had already proven.

- **Answers show their real sources, and only those.** The chat
  asks the model to cite its sources as [n], but it showed the
  model's text as written: invented numbers, a literal "[n]" and
  the reference lists the model sometimes writes to itself all
  reached the screen. The chat now cleans them like the phone app
  does, a source marker repeated in an answer shows once, and
  bullet points the model writes on one line are put on their own
  lines. Only the display changes; the saved message stays as it
  was written.
- **Code in answers stays exactly as written.** The citation
  cleanup took an index like `list[5]` for a stray marker and
  flattened indentation inside code blocks; the printable document
  did the same, and with no sources it dropped every index. Deep
  research no longer renumbers indexes inside code either.
- **Portuguese is recognised by its own letters.** A short
  question in Portuguese that starts with a word Spanish shares
  ("Compare a Revolução Francesa…") had no language at all; now
  "ç" and "õ" decide it, as in the phone app, without taking
  English or Spanish words that only look alike ("tomatoes",
  "Macao").
- **One article no longer fills the sources.** The same article
  in two or three packs counted separately in each and could push
  the second topic of a question out; now it gives at most two
  sources across all packs together, as in the phone app.
- **The AI engine is locked down.** node-llama-cpp is pinned to
  one exact version, the dependency bot no longer proposes it, and
  a new embedding-compatibility check must pass before any engine
  update ships, so the knowledge packs you have keep being read
  the same way.
- **The privacy policy says exactly what happens with updates.**
  The published installers carry no update source, so the app
  checks for nothing; the policy said that it reads this
  repository's releases when asked.

## 0.1.4-alpha (2026-12-07)

The fifth public alpha of NIDO PC for Windows. It is the
reliability release: four defects found and fixed first in the
phone app were checked for in PC, found here too, and fixed,
together with the end of the dependency cleanup the last
alpha announced. A fifth defect of the same family, found in
the phone app's next audit round, was checked for, found and
cured the same way before this alpha closed; it is the second
entry below.

- **Settings that cannot be read now fail closed** (mobile
  H-10, owner's decision): if the list of agent tools you
  turned off cannot be read at unlock, the tools stay off,
  the settings carry an unconfirmed mark that survives other
  saves, and Settings offers a "Start with everything off"
  button that confirms the list only once the save has
  landed. The warning texts were corrected in English,
  Spanish and Portuguese.
- **A passing read failure can no longer erase your
  settings** (mobile H-1, with the H-3 distinction): settings
  reads now tell a transient I/O failure apart from real
  damage. A transient failure leaves no recovery marker and
  refuses every save until the file reads again, so the next
  change can never write factory defaults over the user's
  real settings; only real damage takes the reset path, and
  the permissions card says so plainly in English, Spanish
  and Portuguese, noting that locking and unlocking does not
  fix it because the same damaged file is read again. On PC
  the damage arrives through the unseal step rather than as
  broken text, so the classification reads the error's shape
  (locked vault and errno failures are transient; a seal
  rejection is damage), which is the one deliberate divergence
  from the phone app's form, proven by its own battery.
- **The message router can no longer stall on one long,
  strange message**: a family of costly text patterns was
  censused at 59 places in 16 files, each now carrying the
  phone app's guard, proven equivalent to the old patterns
  on 5,670 cases with zero differences, with a permanent
  regression battery.
- **Writers that matter now write atomically**: a census of
  46 write sites found 7 that could leave a file half-written
  (the imported-pack registry, CrashGuard, the native
  session, the install diary, the sealed key files, the
  settings-reset marker and the window state); all of them
  now write to a temporary file and rename, each proven with
  a simulated death mid-write.
- **Answers now remember where they came from**: the
  provenance of every answer is saved with its message and
  the badge is repainted when a conversation reopens, and
  every answer carries the Report button the phone app
  gained, with its mark saved on this computer. The report
  opens a pre-addressed draft in your mail app; the app
  itself sends nothing.
- **The dependency cleanup is closed**: the nested tar copy
  that stayed on 7.5.24 under node-gyp is gone from both
  lock files; what remains open in Dependabot (18 alerts in
  this repository, all in the development scope, all the
  same tar line; the count was 16 when the cleanup was first
  reported and two more advisories were published against
  those same build-tool copies afterwards) is the copy the
  build tools themselves carry, which never enters the
  installer. The root manifests are at zero and the tar that
  ships is 8.1.2.
- The README's Android link now names the current mobile
  release (v0.1.141-alpha) and its verified CI milestone is
  recomposed with the run on this release's tree.

## 0.1.3-alpha (2026-12-06)

The fourth public alpha of NIDO PC for Windows. It is the
dependency-security release: it closes the critical dependency
finding of the full audit of both apps and turns on the
watching that keeps dependencies from going stale again.

- **cross-spawn 7.0.6 → 7.1.2 in both manifests**, closing the
  known Windows command-injection vulnerability
  (GHSA-ghv9-86vm-4v8m). A single 7.1.2 copy remains in each
  lock file.
- **tar 8.1.2 in both manifests.** The archive extraction
  path that opens model and pack downloads was rewritten for
  tar 8, which removed the stream API the old code used, and
  is covered by a new hostile-archive battery of 55 cases.
- **minimatch 11.0.10 in both manifests**, a single copy in
  each lock file.
- **electron-builder 27.0.0-alpha.17 in the app.** The
  previous builder could not finish the NSIS installer with
  the cross-spawn fix in place; alpha.17 launches the
  installer compiler directly, so the installer builds with
  every security fix kept.
- **Dependabot alerts enabled and a weekly audit workflow
  added** in both PC repositories.
- **The public face corrected:** README counts and the
  third-party notices recomposed from the actual code and
  lock files.
- Still open, in the open: 40 Dependabot alerts, all for
  transitive tar 7.5.24 copies that build tools require with
  ranges that do not yet accept tar 8. The tar the app uses
  to open downloads is 8.1.2.

## 0.1.2-alpha (2026-12-06)

The third public alpha of NIDO PC for Windows. It closes the
pending findings of the external security audit and brings one
emergency fix from the development branch.

- **The encrypted database is checked whole when it opens.**
  Every page of the file, including the ones that hold no data,
  is checked against its own signature; a file changed anywhere
  does not open. About half a second more on a 230 MB database.
- **Backups are sealed with their header.** A backup made with
  this version does not open, even with the right password, if
  anything in its header was changed. Earlier backups still
  restore; a v0.1.2 backup is refused as too new by older
  versions.
- **The password envelope is sealed with its settings**, a
  second check on top of the one that already refused changed
  settings. Earlier vaults and backups still open.
- **The database key reaches the database through memory that is
  wiped right after use**, instead of inside a text command.
- **Old unencrypted data is overwritten with zeros** after it is
  moved to the encrypted format and the copy is verified (best
  effort: no program can certify erasure on an SSD).
- **The app window blocks frames and redirects that try to leave
  the app**, like every other navigation, and its logs of blocked
  attempts keep the latest 200 entries.
- **"El niño" and "o menino" no longer hide an emergency.** "El
  niño se tragó unas bolitas magnéticas" now brings the emergency
  answer at once; the end of "niño" was read as a "no".
- Electron 45.6.1, node-llama-cpp 3.22.4 and other patch updates.

## 0.1.1-alpha (2026-12-05)

The second public alpha of NIDO PC for Windows. It fixes every
finding of the third independent audit of the first alpha, and
brings the desktop up to date with the fixes of the mobile app
0.1.130 to 0.1.133.

- **Windows: the vault and its backups are fixed.** On Windows, the
  app's protected writes could fail ("operation not permitted"),
  including creating your vault password, because a file was
  flushed through a read-only handle. Recovering with your backup
  key could also fail if the app had been unlocked earlier in the
  same session. Both are fixed, and backups made on Windows now name
  their entries the same way on every platform.
- **Crisis support answers more ways of saying it.** Messages
  that name a method, a goodbye letter, or "I don't want to be
  here anymore", in English, Spanish and Portuguese, now bring
  the crisis answer with its helpline at once. A story, a song
  or a figure of speech still does not.
- **More emergencies open the emergency answer.** A child who
  chewed or swallowed a button battery, several magnetic balls,
  or a tongue and lips that are swelling now bring the
  emergency answer, told in any order. Asking how many batteries
  a smoke alarm needs no longer does.
- **The grounding judge catches more flipped instructions.** If
  the model drops a "do not" ("induce vomiting" against the
  guide's "do not induce vomiting"), even with a different verb
  form or with the "never" in a side clause ("use ice on a
  burn" against "cool water, never ice"), the guide's own
  sentence is served instead.
- **The right first-aid guide for the question.** A child
  choking now gets the choking guide, not the fever guide, and
  an adult's emergency is no longer answered with a children's
  guide.
- **Memory and commands understand more.** The app now
  remembers changes to your number of children, marital status,
  address and medication dose, and "I live in peace" is no
  longer saved as a city. "Create note:" without "a", "create a
  reminder", "lista as minhas notas, obrigado" and messages that
  end with a "please" meant for the person you are writing to
  now work as you would expect.
- **Accessibility:** the adaptive routing switch in Settings is
  now named for screen readers.
- **Code:** test files that came from another project were
  rewritten from scratch, and the whole test battery now passes on
  Windows as well as on Linux; the public CI runs it on both.

## 0.1.0-alpha (2026-12-04)

The first public alpha of NIDO PC for Windows: the offline
assistant with large local models, encrypted memory, calendar,
contacts, reminders, scheduled tasks, the document library,
on-device voice and the built-in guide. Windows installer
published with its SHA-256 hash for verification.
