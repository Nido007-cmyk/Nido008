Language: English · [Español](PRIVACY.es.md)

# Privacy

NIDO PC is built so that your data never has to leave your
computer. This page states, plainly and checkably, what the app
does with your information. The code is open, so every statement
here can be verified in this repository.

## The short version

- No accounts. There is nothing to sign up for and no profile on
  any server.
- No telemetry, no analytics, no crash reporting sent anywhere.
- Everything you create with NIDO PC stays on your machine, in an
  encrypted local database.
- After your own downloads, the app uses no internet at all. The
  one exception on your own network is NIDO messages, and only
  after you accept its terms: see below.
- The optional local API, off until you turn it on, lets other
  apps on this same computer ask NIDO questions. It never listens
  on your network: see below.
- Tools from other programs (MCP) do nothing until you add a
  program yourself. NIDO talks to it only on this computer and
  asks you before every use of its tools: see below.

## What stays on your machine

Conversations, notes, reminders, your calendar, your contacts,
the facts NIDO remembers for you and the personal documents you
import are stored locally and encrypted. The encryption key is
derived from your password and never leaves the device. There is
no sync, no backup service and no cloud copy: we could not read
your data even if we wanted to, because we never receive it.

When you ask about a photo or a screenshot in the chat, the photo
model looks at it on your computer, with no network. NIDO works on
a temporary copy, scaled down and without the photo's metadata
(such as location), and deletes that copy as soon as the answer
ends. The conversation keeps your question, not the image.

If you lose your password, your data cannot be recovered. That is
the honest price of this design, and the app says so when you
create your vault.

## The only network the app ever uses

Three downloads, all started by you and all verified against a
published hash before anything is used:

1. **Models.** When you choose to download a model, the app
   fetches it from its publisher's repository. The publisher's
   download service can see the request the way any download
   works; NIDO itself sends no identifier, no account and no
   usage data with it.
2. **Knowledge packs.** The official packs are fetched from the
   project's releases, under the same rule: a plain download, a
   hash check, nothing about you attached.
3. **Voice models.** When you download them in the voice
   settings, the speech models are fetched from the releases of the
   open-source sherpa-onnx project on GitHub, under the same rule:
   every file is checked against its published hash before use.

### PC to PC (local Wi-Fi)

NIDO messages talk to your paired contacts directly over your
own local network, never over the internet. Nothing of this runs
until you open NIDO messages and accept its terms. From then on,
while NIDO is unlocked:

- It listens for your contacts on a random port of your local
  network address, and only accepts connections from local
  network addresses, never from the internet.
- It announces itself on that network (multicast DNS, port 5353)
  with a random name that changes on every start and a fixed
  service type, so other devices on the same network can see
  that a NIDO is there, but not who you are.
- The handshake checks that the other side is a paired contact;
  a stranger is rejected. Messages are encrypted on your machine.
- The first time, Windows may ask whether NIDO can use private
  networks; that permission is what lets another NIDO on your
  Wi-Fi find you.

It stops when NIDO locks, and you can stop it yourself with the
button in NIDO messages; it starts again the next time you unlock
NIDO. NIDO PC does not use Bluetooth. Every local connection also
appears in the network log.

### Other apps on this computer (local API)

The local API is not in a released version yet. It is off until
you turn it on in Settings, under Security. When it is on, and
only while NIDO is unlocked:

- It listens only on this computer (127.0.0.1), on port 11470
  unless you choose another one. It never listens on your local
  network or the internet, and it rejects requests that come from
  a web page.
- An app has to send the key that NIDO creates the first time you
  turn it on. The key is kept with your settings, encrypted with
  your vault, and you can change it at any time; the old key stops
  working at once.
- An app with the key can ask NIDO anything you could ask,
  including about your documents and what NIDO remembers for you,
  and it receives the answers. NIDO sends nothing anywhere by
  itself, but it cannot control what that app does with the
  answers afterwards. Give the key only to apps you trust.
- Every answer still goes through NIDO's checks. Anything NIDO
  would do or save for that app (a note, a reminder, a fact, a
  contact, an event, a message) asks you first in NIDO's window,
  and nothing happens if you say no or nobody answers.
- What it reads without asking: your notes, calendar, contacts,
  documents, packs, what NIDO remembers and the list of tasks
  other people asked you to approve, the same as when you ask in
  the chat. Your NIDO messages are the exception: reading them
  marks them as read, so the app has to wait for your yes in
  NIDO's window first.
- Its questions and answers are not saved as conversations in
  NIDO.

It stops when NIDO locks or when you turn it off. The network log
records each time it turns on or off, not the questions.

Every alpha is published in this repository's Releases, and
updates follow the same rule as everything else in this app:
the app never checks for updates on its own. The published
installers carry no update source today, so the app checks
nothing at all: About says so, and new versions are installed
by hand from the Releases, verifiable like the first install.
If an update source is ever switched on, the check will run
only when you ask for it and will read only this repository's
releases, and this page will say so first.

### Tools from other programs (MCP)

MCP tools are not in a released version yet. NIDO comes with no
MCP program, and nothing changes until you add one yourself in
Settings, next to the agent's permissions. When you add one:

- NIDO starts that program when you unlock NIDO and closes it
  when NIDO locks or quits. It starts the program directly,
  without a command console, and talks to it only through the
  program's standard input and output: NIDO opens no network
  connection for it.
- The program runs with your user's permissions. On its own it
  can use the internet or your files, and NIDO can neither see
  nor limit that; it does not appear in the network log. Add only
  programs you trust.
- Its tools are offered only in chat turns. Every time NIDO wants
  to use one, it asks you first in the conversation, showing the
  program, the tool and the exact data it would send, in full. A
  call whose data is longer than 8,000 characters is not asked
  and not made. Nothing reaches the program if you say no or
  nobody answers, and there is no "always allow".
- What you approve is sent to that program, and NIDO cannot
  control what the program does with it afterwards. What the
  program answers is treated as untrusted content.
- The program receives only the few environment variables it
  needs to start, such as where programs and your folders are;
  none of NIDO's own.
- The list of programs is kept with your settings, encrypted with
  your vault.

## What the app never does

- It never uploads your conversations, notes, documents or any
  personal content, to us or to anyone.
- It never builds a profile of you, on the machine or elsewhere,
  beyond the memory you can inspect, edit and delete inside the
  app itself.
- It never contacts an advertising or analytics service.
- It never scans your disk. Documents are read only where you
  point the app, when you import them.

## Diagnostics you choose to share

If something breaks, the app can prepare a short diagnostics
summary on your machine: app version, system, memory and the
model in use. It contains no conversations, notes, names or
documents. Nothing is sent: the app shows you the whole text, and
it only leaves your machine if you copy it and paste it into a
bug report yourself.

## Reporting answers

Every AI answer has a **Report** button. Clicking it opens your
own email app with a draft addressed to the project (the
question, the answer and the app version). NIDO does not send it:
you read it, edit it and decide whether to send it. Once the
draft opens, the answer is marked as reported on your machine; if
no email app opens, nothing is marked and you can try again.

## Children, changes and questions

NIDO PC is a general-purpose tool and collects nothing about
anyone, of any age, because it collects nothing at all.

If this policy changes, the change will be visible in this file's
history in this repository. Questions about privacy can be opened
as an issue; anything sensitive belongs in the private channel
described in [SECURITY.md](SECURITY.md).
