// La pantalla que cierra la inscripción de un equipo: si de este servidor no salen correos, no dice que salieron, y deja el
// enlace de cada integrante para pasárselo.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";
import { dictionaries, makeT } from "../src/i18n/index.ts";

const jsx = (type, props) => ({ type, props });
const nodos = (arbol) => (!arbol || typeof arbol !== "object" ? [] : Array.isArray(arbol) ? arbol.flatMap(nodos) : [arbol, ...nodos(arbol.props?.children)]);
const texto = (arbol) => (arbol === null || arbol === undefined || typeof arbol === "boolean" ? "" : typeof arbol !== "object" ? String(arbol) : Array.isArray(arbol) ? arbol.map(texto).join(" ") : texto(arbol.props?.children));

/** Lo que dibuja la pantalla, con sus piezas por el nombre: acá solo importa qué dice y a dónde lleva. */
function pantalla(done, lang) {
  const piezas = {
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "Fragment" },
    "@/i18n/client.tsx": { useT: () => makeT(lang) },
  };
  const porNombre = new Proxy({}, { get: (_, nombre) => nombre });
  const codigo = ts.transpileModule(readFileSync(new URL("../src/components/entry/TeamDone.tsx", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("require", "exports", codigo)((nombre) => piezas[nombre] ?? porNombre, exports);
  return exports.TeamDone({ tone: "day", look: {}, event: "Hackatón", isle: null, done, back: "/e/hackaton" });
}

const EQUIPO = { team: "Los Cóndores", registered: 2, failed: 0, members: [{ name: "Ana", path: "/p/AAAAAAAA?k=clave" }, { name: "Beto", path: null }] };

for (const lang of Object.keys(dictionaries)) {
  test(`sin correo, cada integrante nuevo tiene su enlace para abrir y copiar, y no se habla de un correo que no salió (${lang})`, () => {
    const arbol = pantalla({ ...EQUIPO, emailed: false }, lang);
    const enlaces = nodos(arbol).filter((n) => n.type === "a" || n.type === "BotonCopiarEnlace").map((n) => [n.type, n.props.href]);
    assert.deepEqual(enlaces, [["a", "/p/AAAAAAAA?k=clave"], ["BotonCopiarEnlace", "/p/AAAAAAAA?k=clave"]]);
    const dice = texto(arbol);
    assert.ok(dice.includes("Ana") && dice.includes("Beto") && dice.includes(makeT(lang)("kit.equipo.listoYaTenia")));
    assert.ok(dice.includes("Los Cóndores"));
    assert.doesNotMatch(dice, /correo|email/);
  });
}

test("con el correo andando, dice que salieron y no deja los enlaces a la vista", () => {
  const arbol = pantalla({ ...EQUIPO, emailed: true }, "es");
  assert.equal(nodos(arbol).some((n) => n.type === "BotonCopiarEnlace"), false);
  assert.match(texto(arbol), /por correo/);
});
