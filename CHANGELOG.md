# Changelog

All notable changes to NIDO PC are recorded here. Versions are
early alphas while the app matures; each one promises fewer
failures than the one before it.

## Unreleased

## 0.1.14-alpha (2026-12-31)

- **"He won't let me leave the house" and "he touches me and I don't
  want him to" get their own answer**, with numbers and safe steps. So
  does wanting to shake a baby who won't stop crying. A stroke, a
  severe allergic reaction and labor open their guide when you say
  the signs.
- **"Take 2 pills at 8" is today, not March 2.** In Spanish and
  Portuguese, NIDO read "tomar 2" as "mar 2" and saved the reminder
  for March.
- **"Two days before February 14" reminds you on the 12th**, and
  different doses are different reminders, each with its amount.
- **The voice says short forms in full**: "No. 5", "c/u", "s/n" and
  "Capítulo IV".
- **"I already took the pills" opens with the emergency call.** After
  an overdose, a hanging or a cut that has already happened, NIDO
  starts with the call and your country's number, then the crisis
  line, then what to do until help comes. It used to open with the
  line alone, or with nothing.
- **Crisis support recognizes many more ways of saying it** in
  Spanish, English and Portuguese, also with typos or spaced out
  letters, and stays quiet with everyday phrases such as "I'm dying
  of laughter" and with study questions.
- **NIDO listens to what comes right after.** "I have it all planned"
  or "I bought a rope" says nothing alone. Right after a message
  about wanting to die, it now gets the crisis lines.
- **Violence at home, wanting to hurt someone and mixing dangerous
  chemicals have their own fixed answer**, with numbers and safe
  steps, and never reach the model.
- **"Call an ambulance" gives you the number.** NIDO cannot place the
  call from a computer and now says so, instead of looking for a
  contact with that name.
- **"My left arm hurts and I'm in a cold sweat" opens the heart attack
  guide.** NIDO took it for an everyday ache. Other warning signs next
  to an ache are no longer waved off either.
- **"Help", "SOS" or "911" alone gets the call to emergency services**,
  with your country's number, in the three languages.
- **With a child, the danger signs come first.** For a cough or an ache
  NIDO has no guide about, it used to open with "see a doctor if it
  doesn't get better". It also recognizes a child by age, as in "my
  8 month old", and works without the children's collection.
- **An adult's burn no longer opens the children's guide.**
- **A sick dog or cat no longer gets advice for people.** No guide for
  people opens, and the answer no longer leans on articles about human
  illnesses. NIDO opens its first aid guide for dogs and cats.
- **"I have had a cough for 3 months" counts as something happening
  now.** NIDO says it has no guide for it, when to see a doctor and
  which signs cannot wait, instead of showing a guide that does not
  apply.
- **A source that says "do not" is no longer turned around.** When an
  answer recommends what its own guide forbids, NIDO shows the
  guide's sentence instead.
- **Reminders understand more.** "Fridays" repeats every Friday, "at
  8, 2 and 10" makes three, "every day except Sundays", "until
  Friday" and "the last Friday of the month" are kept, and "cancel
  the 6 o'clock alarm" finds it by its time.
- **NIDO no longer claims it did something it did not do**, in more
  wordings of the three languages.
- **The voice reads decades, versions, powers and currency codes the
  way people say them.**

## 0.1.13-alpha (2026-12-24)

- **The first connection is post-quantum too.** Your pairing code
  now carries the fingerprint of an ML-DSA-65 key, and every
  connection has to prove it. Someone who one day breaks today's
  signatures could not pose as your contact, not even the first
  time. If the proof does not match, NIDO does not connect and
  tells you. Contacts you already have keep working; read each
  other's code again to add it.
- **What to do about a gas leak or an electric shock**, the same as
  the phone: written from official sources, shown without the
  model, with the emergency number of the country you chose.
- **"My son is choking" is an emergency, not a name.** In English,
  NIDO could save a person called "Choking" instead of opening the
  guide. Saving a real name still works.
- **What you say is happening opens its guide.** "My dad is unconscious"
  goes straight to the guide, in Spanish, English and Portuguese, even when
  the search puts another one first. The phone does the same since 0.1.157.
- **A backache no longer opens a guide about something else.** NIDO has no
  guide for everyday aches, a cough or heartburn. It now says so, and shows
  when you should not wait.
- **Crisis support recognizes more ways of saying it**, the same ones
  in the three languages. "I hurt myself playing soccer" no longer
  gets it.
- **A long guide opens at its start.** While NIDO answered, the chat
  kept jumping to the end, so a long guide opened at its last line.
  Now the chat follows the answer only while it fits, and a longer one
  stays with its first line at the top. The phone does the same.
- **A guide shown as written is not repeated under it.** The source
  card showed the same passage again below the guide. Now it only
  appears when the answer tells the source in other words.
- **Each Emergency topic has its own icon.** Choking, bleeding and
  burns no longer share the warning triangle with carbon monoxide.
- **The icons match the phone's.** Photo, clothes, voice, flag and
  speaker come from the same shared set as NIDO for Android.

## 0.1.12-alpha (2026-12-21)

- **A paired contact can no longer fill your disk.** The storage
  limit counted only the text of chat messages. Task requests,
  oversized message ids and empty messages went around it.
- **Blocked means blocked.** A blocked contact could still reach
  you with proposals, pack offers, timer changes and carried
  messages. All of those doors are closed now.
- **Nobody on your network can switch off the quantum
  protection.** Dropping a single message made a conversation
  continue without ML-KEM after five seconds. Now nothing with
  content is sent that way: your messages wait, NIDO connects
  again, and the NIDO panel says why.
- **Each connection now vouches for the next one.** Every
  protected connection leaves a secret key on both devices, and
  the next one checks it. Someone who one day breaks today's
  signatures could sign as your contact, but would not have that
  key, and NIDO would tell you. It does not cover the first
  connection with a contact.
- **Crisis help, the same as the phone.** It understands more
  everyday ways of saying it in Spanish, English and Portuguese,
  and gives the crisis line for your region. Symptoms near a lit
  stove or heater get the carbon monoxide warning.
- **A copied guide with one piece changed is not served.** Above
  for below, before for after, adults for children: NIDO now
  shows the guide's own sentence.
- **Backups that survive a power cut.** A cut while restoring
  could lose the last changes or leave the app unable to open.
  Backups over 2 GB, which could be made but not restored, now
  work, and a lack of space is said before anything is touched.
- **What it says is what it did.** NIDO no longer claims it saved
  a reminder it did not save. "At 8 and at 20" and "Mondays and
  Wednesdays" create exactly those reminders.
- **Ask NIDO how to use NIDO.** "How do I make a backup?" is
  answered by the built-in guide, which you can now search.
- **A text that froze the app** (a polite phrase repeated many
  times before a reminder) no longer does.

## 0.1.11-alpha (2026-12-20)

- **A key change that stops halfway now undoes itself.** When
  the key that encrypts your databases is changed, each
  database is re-encrypted in turn. If one of them failed in
  the middle, the ones already changed kept the new key while
  the app still held the old one, and they would not open
  again until a restart. Now the ones already changed go back
  to the old key at once, so every database opens with the key
  the app actually has.
- **The release notes are checked by code now.** Before an
  alpha is published, its notes have to pass a check that runs
  in CI and again right before publishing: notes that still
  carry an unfinished marker, or wording the project ruled
  out, stop the release instead of reaching the page.

## 0.1.10-alpha (2026-12-20)

- **Crisis help knows more forms of the words**, the same as the
  phone. A dictionary of verb forms in Spanish, English and
  Portuguese ("me mataré", "me mataría", "vou me matar", "I'm
  going to end it") joins the phrase lists, so a form nobody wrote
  down one by one is still recognised.
- **"Never" followed by "but today" is heard.** "Nunca pensé en
  matarme, pero hoy pienso en hacerlo", "pero hoy sí lo pienso",
  "but today I think about it" and "mas hoje penso nisso" now get
  the crisis help. Before, the "never" hid what came after it.
  Talking about something else after the turn ("pero hoy pienso en
  otra cosa") still does not raise the alarm.

## 0.1.9-alpha (2026-12-20)

- **Crisis help that understands more ways of saying it**, the
  same as the phone. In Spanish, English and Portuguese, NIDO now
  recognises a decision announced, a method named, preparation,
  chat spelling ("kiero morir") and phrases where the help used to
  stay silent ("nunca había pensado en suicidarme hasta ahora").
  When you worry about someone else ("my brother is going to kill
  himself"), NIDO treats it as a crisis. Everyday sayings no
  longer raise the alarm. Every change is checked against more
  than 13,000 test phrases, and the phone and the computer give
  the same answer on each of them.
- **Your data is safer when NIDO updates its storage.** Before
  the memory database changes format, NIDO makes a checked copy,
  and if the copy fails nothing changes. Packs are checked again
  when they open, and a pack download that stops answering no
  longer hangs forever.
- **Faster start and lighter on memory.** The window opens before
  the slow work is done, chat history is stored one conversation
  at a time, and only the 12 most recently used packs stay open.
- **A NIDO contact can no longer make this computer place a
  call.**
- **Spanish reads the same everywhere** (one American Spanish,
  "archivo", "haz clic"), Portuguese says "baixar", and pairing
  accepts its answer in Spanish and Portuguese too.
- **The NIDO voice reads numbers and doses right**: "2.500,5 mg"
  is "dos mil quinientos coma cinco miligramos", and "1,250 mg" in
  Spanish is read digit by digit so it cannot be mistaken. Plus
  the calculator, contacts and dates fixes from the 19 December
  audit: February with its year, contacts sorted before they are
  cut, "no name" translated, calculator errors in your language.
- **The built-in guide tells the truth** about the vault
  password (it can be changed) and has lessons for NIDO messages
  and for the local API and MCP tools.
- **Places near you** search the whole radius you ask for, and a
  photo description that stops responding ends after 15 minutes
  instead of hanging.

## 0.1.8-alpha (2026-12-16)

- **An optional local API for your other apps.** Other apps on
  this computer can use NIDO the way they use OpenAI's API
  (`/v1/models` and `/v1/chat/completions`, model name `nido`).
  It is off until you turn it on in Settings › Security. It
  listens only on this computer (127.0.0.1, port 11470 unless
  you pick another), only while NIDO is unlocked, and only for
  apps that send the key NIDO creates. Web pages are refused.
  Every answer still goes through NIDO's checks. Anything NIDO
  would save or do for that app, and reading your NIDO
  messages, asks you first in NIDO's window.
- **Tools from other programs (MCP), with a yes for every use.**
  You can connect programs that speak MCP in Settings (up to 10
  programs, 40 tools each). NIDO comes with none. Each tool is
  offered only in chat. Every call asks you first and shows the
  exact data it would send, in full. A call with more than
  8,000 characters of data is neither asked nor made. There is
  no "always allow".
- **Gemma 4 E2B in the catalog**, the same entry as on the
  phone.

Fixes:

- With the local API on, the person in front of NIDO comes
  first: a question typed in the chat (Emergency included)
  stops a question from another app instead of being refused.
- Confirmation cards that NIDO closed (when you stop, lock, or
  the other app hangs up) also close in the window.
- Requests without the key close their connection.
- Adding an MCP program with a name you already use no longer
  replaces the old one.
- A tool list that was cut short is now shown as cut.

## 0.1.7-alpha (2026-12-15)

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

A second audit, of everything else: what each feature does,
errors, accessibility, languages, security and privacy, compared
line by line with the phone app. Each fix has a test that failed
before it.

- **Emergencies answer like the phone.** Once you say it is an
  emergency and no guide covers it, NIDO PC gives the fixed safe
  text before the model writes anything. Carbon monoxide symptoms
  next to the same appliances as on the phone, singular or plural,
  get the carbon monoxide answer.
- **A figure that doesn't match the source is flagged.** Under an
  answer that quotes a guide, up to two notes say when a figure in
  the answer differs from the source, and they come back when you
  reopen the conversation.
- **Numbers and dates in your language.** English uses a decimal
  point and Spanish and Portuguese a comma, in the Library and the
  network log too.
- **A failing background job no longer closes the app.** When
  announcing a lock, opening messages, summarising or expiring a
  deletion fails, the failure is written to the diagnostic log and
  the app stays open, instead of showing the fatal error dialog.
- **The keyboard behaves.** Enter that confirms an accented letter
  or an Asian input method no longer sends the message; Esc in the
  palette or the search no longer stops the answer; Ctrl+K does
  nothing while the vault is locked; two quick zoom presses count
  as two; your text size stays on the unlock screen.
- **Security and privacy, as they really are.** The documents now
  say that NIDO messages listen on the local network and announce
  themselves while they are on. Exporting a backup or your memory
  asks for the vault password again and writes only where you
  chose. The window that prints a PDF runs no scripts and reaches
  nothing outside it. Only NIDO itself can be granted the
  microphone or notifications. Temporary files are private to you,
  every vault file is erased, and dictation has size and time
  limits. Reporting an answer only marks it if your mail app
  opened.
- **Accessibility.** Your text size reaches every measure; dialogs
  take the keyboard focus and give it back; the palette reads as a
  list with its active option; screen readers hear when an answer
  is ready; the panel edges can be resized with the keyboard;
  holding the mouse or focus on the undo notice pauses the
  deletion; start-up texts are in Brazilian Portuguese; a failure
  opening the vault or managing a model explains itself instead of
  leaving the screen stuck.
- **Like the phone.** You can report a NIDO messages contact; a
  contact that stops answering drops off after 150 seconds, with a
  heartbeat every 45; a backup made on the phone is named as such,
  with a pointer to portable memory; Spanish says "computadora"
  everywhere.
- **Dependencies up to date.** semver 7.8.6 under the update
  library and the installer builder closes the moderate GitHub
  alert (a crafted version range could hang it); the quantum-safe
  key exchange uses @noble/post-quantum 0.8.0; tar is 8.1.7 in the
  core and 8.1.8 in the desktop shell. `npm audit` finds nothing in
  either. The third-party notices are regenerated from this
  version's lock files by a new `npm run notices`; they had stayed
  on the 0.1.2 list.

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
