/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */
export const FORBIDDEN_PHRASE = "has not been tested on a physical phone yet";
const UNFINISHED = /\b(?:PENDING|PENDIENTE)\b/;

/** v0.1.10-alpha.md → [0,1,10] */
function versionOf(name) {
  const m = /^v(\d+)\.(\d+)\.(\d+)-alpha\.md$/.exec(name);
  return m ? m.slice(1, 4).map(Number) : null;
}
function cmp(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

export function checkNotes(files, currentVersion, { publish = false, extra = [] } = {}) {
  const cur = currentVersion.split(".").map(Number);
  const out = [];
  const scan = (file, text, unfinished) => {
    text.split("\n").forEach((line, i) => {
      if (line.toLowerCase().includes(FORBIDDEN_PHRASE)) {
        out.push({ file, line: i + 1, message: `frase prohibida «${FORBIDDEN_PHRASE}»` });
      }
      if (unfinished && UNFINISHED.test(line)) {
        out.push({ file, line: i + 1, message: `marcador sin cerrar: ${line.trim().slice(0, 100)}` });
      }
    });
  };
  for (const f of files) {
    const v = versionOf(f.name);
    if (!v) continue;
    const older = cmp(v, cur) < 0;
    const isCurrent = cmp(v, cur) === 0;
    scan(`.github/release-notes/${f.name}`, f.text, older || (isCurrent && publish));
  }
  if (publish) {
    if (!files.some((f) => versionOf(f.name) && cmp(versionOf(f.name), cur) === 0)) {
      out.push({ file: ".github/release-notes", line: 1, message: `no hay notas para v${currentVersion}-alpha` });
    }
    for (const f of extra) scan(f.name, f.text, true);
  }
  return out;
}
