# Changelog

All notable changes to NIDO PC are recorded here. Versions are
early alphas while the app matures; each one promises fewer
failures than the one before it.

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
