/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 *
 * Censo de accesibilidad del renderer (paridad con el censo del
 * móvil, src/ui/accessibilityCensus.test.ts). Se recorre el AST de
 * cada .tsx de app/src (con el parser fijado de typescript-5, como
 * stylesheetGuard) y se exige:
 *  - todo <button> sin texto visible lleva aria-label o title;
 *  - todo <input>/<textarea>/<select> está dentro de un <label> o
 *    lleva aria-label/aria-labelledby/id/placeholder/title (salvo
 *    el selector de ficheros oculto que abre un botón con nombre);
 *  - todo <img> lleva alt;
 *  - un <div>/<span>/<li> con onClick lleva role, salvo los velos
 *    de fondo (`*-veil`), que solo cierran y cuyo cierre por teclado
 *    es Escape (atajos.ts, «close-sheet»);
 *  - el contenedor que el velo envuelve es un diálogo modal con
 *    nombre (role="dialog", aria-modal, aria-label).
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript-5";

const root = fileURLToPath(new URL("../../app/src", import.meta.url));

function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...tsxFiles(p));
    else if (p.endsWith(".tsx") && !p.endsWith(".test.tsx")) out.push(p);
  }
  return out;
}

type Opening = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

function attrMap(open: Opening): Map<string, ts.JsxAttribute | null> {
  const m = new Map<string, ts.JsxAttribute | null>();
  for (const a of open.attributes.properties) {
    if (ts.isJsxSpreadAttribute(a)) m.set("...", null);
    else m.set(a.name.getText(), a);
  }
  return m;
}

function staticString(a: ts.JsxAttribute | null | undefined): string {
  const init = a?.initializer;
  if (!init) return "";
  if (ts.isStringLiteral(init)) return init.text;
  if (ts.isJsxExpression(init) && init.expression && ts.isStringLiteralLike(init.expression)) {
    return init.expression.text;
  }
  return "";
}

function hasVisibleText(node: ts.Node): boolean {
  if (!ts.isJsxElement(node)) return false;
  let found = false;
  const visit = (n: ts.Node) => {
    if (found) return;
    if (ts.isJsxText(n) && n.text.trim()) found = true;
    else if (
      ts.isJsxExpression(n) &&
      n.expression &&
      !ts.isJsxElement(n.expression) &&
      !ts.isJsxSelfClosingElement(n.expression)
    ) {
      found = true;
    } else ts.forEachChild(n, visit);
  };
  node.children.forEach(visit);
  return found;
}

function insideLabel(node: ts.Node): boolean {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isJsxElement(p) && p.openingElement.tagName.getText() === "label") return true;
  }
  return false;
}

function census(): { problems: string[]; buttons: number; dialogs: number } {
  const problems: string[] = [];
  let buttons = 0;
  let dialogs = 0;
  for (const file of tsxFiles(root)) {
    const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const rel = file.slice(root.length + 1);
    const visit = (node: ts.Node) => {
      const open: Opening | null = ts.isJsxElement(node)
        ? node.openingElement
        : ts.isJsxSelfClosingElement(node)
          ? node
          : null;
      if (open) {
        const tag = open.tagName.getText();
        const a = attrMap(open);
        const where = `${rel}:${sf.getLineAndCharacterOfPosition(open.getStart()).line + 1}`;
        const named = a.has("aria-label") || a.has("aria-labelledby") || a.has("title") || a.has("...");
        if (tag === "button") {
          buttons += 1;
          if (!named && !hasVisibleText(node)) problems.push(`${where} — <button> sin texto ni aria-label`);
        }
        if (["input", "textarea", "select"].includes(tag)) {
          const type = staticString(a.get("type"));
          // Un selector de ficheros oculto (display: none o el atributo
          // hidden) no está en el árbol de accesibilidad: lo abre un botón
          // con nombre.
          const hiddenPicker = a.has("hidden") || /display:\s*"none"/.test(a.get("style")?.getText() ?? "");
          if (type !== "hidden" && !hiddenPicker && !insideLabel(node) && !named && !a.has("id") && !a.has("placeholder")) {
            problems.push(`${where} — <${tag}${type ? ` type=${type}` : ""}> sin etiqueta`);
          }
        }
        if (tag === "img" && !a.has("alt")) problems.push(`${where} — <img> sin alt`);
        if (["div", "span", "li"].includes(tag) && a.has("onClick") && !a.has("role")) {
          const cls = staticString(a.get("className"));
          if (!/-veil\b/.test(cls)) problems.push(`${where} — <${tag}> con onClick sin role`);
          else if (ts.isJsxElement(node)) {
            // El velo envuelve un diálogo con nombre.
            const inner = node.children.find((c): c is ts.JsxElement => ts.isJsxElement(c));
            if (inner) {
              const ia = attrMap(inner.openingElement);
              const ok =
                staticString(ia.get("role")) === "dialog" &&
                ia.has("aria-modal") &&
                (ia.has("aria-label") || ia.has("aria-labelledby"));
              if (ok) dialogs += 1;
              else problems.push(`${where} — el velo no envuelve un role="dialog" modal con nombre`);
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return { problems, buttons, dialogs };
}

describe("censo de accesibilidad del renderer", () => {
  const result = census();
  it("ningún control sin nombre accesible, ningún clic sin rol, diálogos con nombre", () => {
    expect(result.problems).toEqual([]);
  });
  it("el censo ve el renderer entero", () => {
    expect(result.buttons).toBeGreaterThan(100);
    expect(result.dialogs).toBeGreaterThanOrEqual(3);
  });
});
