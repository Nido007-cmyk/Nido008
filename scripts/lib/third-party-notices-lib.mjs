/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * third-party-notices-lib.mjs — lógica pura de THIRD_PARTY_NOTICES.md.
 *
 * Lee los paquetes de producción de los package-lock.json (el núcleo y
 * la carcasa de escritorio): todo lo que no es dev ni devOptional ni un
 * enlace local. Une los dos ficheros sin repetir nombre y versión, y
 * agrupa por la licencia que cada paquete declara en el propio lock.
 */

/** Nombre del paquete de una entrada del lock (respeta alias y ámbitos). */
export function packageName(path, entry) {
  if (entry.name) return entry.name;
  const at = path.lastIndexOf("node_modules/");
  return at === -1 ? path : path.slice(at + "node_modules/".length);
}

/** Paquetes de producción de uno o varios locks, sin duplicados. */
export function productionPackages(locks) {
  const byKey = new Map();
  for (const lock of locks) {
    for (const [path, entry] of Object.entries(lock.packages ?? {})) {
      if (path === "" || entry.link || entry.dev || entry.devOptional) continue;
      if (!entry.version) continue;
      const name = packageName(path, entry);
      const key = `${name}@${entry.version}`;
      if (!byKey.has(key)) byKey.set(key, { name, version: entry.version, license: entry.license || "UNKNOWN" });
    }
  }
  return [...byKey.values()];
}

const ascii = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Agrupa por licencia; licencias y paquetes en orden ASCII. */
export function groupByLicense(packages) {
  const groups = new Map();
  for (const pkg of packages) {
    if (!groups.has(pkg.license)) groups.set(pkg.license, []);
    groups.get(pkg.license).push(pkg);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => ascii(a, b))
    .map(([license, list]) => [license, list.sort((a, b) => ascii(a.name, b.name) || ascii(a.version, b.version))]);
}

export function renderMarkdown(packages, version) {
  const lines = [
    "# Third-party notices",
    "",
    "NIDO PC is built with open source components. This file lists",
    "the third-party packages bundled with the app, with the",
    "version and the license each one declares in its own",
    "package metadata. Each component keeps its own license; the",
    "full license texts ship inside the packages themselves.",
    "",
    "Generated from the production dependencies in the",
    `\`package-lock.json\` files of the ${version} candidate`,
    "(the core and the desktop shell) by `npm run notices`.",
  ];
  for (const [license, list] of groupByLicense(packages)) {
    lines.push("", `## ${license}`, "");
    for (const pkg of list) lines.push(`- \`${pkg.name}\` ${pkg.version}`);
  }
  return `${lines.join("\n")}\n`;
}
