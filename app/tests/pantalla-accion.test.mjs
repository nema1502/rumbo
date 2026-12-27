// La zona fija de abajo (.pantalla-accion) tapa el formulario cuando un aviso la agranda (issue 52):
// sticky en el pie, con un degradado que arriba es transparente. Con un aviso adentro la franja crece
// hacia arriba y la parte transparente queda encima del contenido del formulario (la etiqueta de la
// dieta, los campos del equipo). Acá fijamos lo que lo arregla: mientras hay un aviso, la zona tiene
// fondo pleno (var(--papel)), y el aviso sigue dentro de la zona, así el fondo pleno lo cubre.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
const inscripcion = readFileSync(new URL("../src/components/entry/SignUpScene.tsx", import.meta.url), "utf8");
const equipo = readFileSync(new URL("../src/components/kit/FormularioEquipo.tsx", import.meta.url), "utf8");

const regla = (selector) => css.match(new RegExp(`${selector.replace(/[:()]/g, "\\$&")}\\s*\\{[^}]*\\}`))?.[0] ?? null;

test("sin aviso, la zona fija sigue como siempre: sticky con degradado, no fondo entero", () => {
  const base = regla(".pantalla-accion");
  assert.ok(base, "falta la regla de .pantalla-accion");
  assert.match(base, /position:\s*sticky/);
  assert.match(base, /bottom:\s*0/);
  assert.match(base, /linear-gradient/);
});

test("mientras hay un aviso, la zona tiene fondo pleno, no el degradado transparente", () => {
  const conAviso = regla(".pantalla-accion:has(.aviso)");
  assert.ok(conAviso, "falta la regla de .pantalla-accion con aviso");
  assert.match(conAviso, /background:\s*var\(--papel\)/);
  assert.doesNotMatch(conAviso, /transparent/);
});

test("en el equipo, el aviso va dentro de la zona fija, así que el fondo pleno lo cubre", () => {
  assert.match(equipo, /className="pantalla-accion"\s*>\s*<Estado/);
});

test("en la inscripción, que es una pregunta por pantalla, el aviso va arriba del botón y nada queda detrás", () => {
  assert.match(inscripcion, /action=\{\s*<>\s*\{problem && !problem\.question && <Aviso tono="alerta">/);
});
