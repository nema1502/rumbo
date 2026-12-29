import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

test("la espera con cuenta conserva el estado cuando no hay nada que contestar", () => {
  const source = readFileSync(new URL("../src/components/entry/AccountSignUp.tsx", import.meta.url), "utf8");
  const file = ts.createSourceFile("AccountSignUp.tsx", source, ts.ScriptTarget.Latest, true);
  const scenes = [];
  function visit(node) {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === "WaitingScene") scenes.push(node);
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.equal(scenes.length, 1);
  // Dos expresiones vacías producen un arreglo verdadero y WaitingScene oculta el estado.
  const children = scenes[0].children.filter((child) => !ts.isJsxText(child) || child.text.trim());
  assert.equal(children.length, 1);
});
