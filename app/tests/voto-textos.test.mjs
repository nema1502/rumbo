// Los textos de la votación. Las reglas de siempre las mira textos.test.mjs; acá, lo propio: nada de técnica, toda
// clave que usa el código existe, y se dice lo que hay que decir sobre el secreto.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { APP_DIR } from "./lib/entorno.mjs";

const { voto } = await import("../src/i18n/voto.ts");
const con = (lang, re) => Object.entries(voto[lang]).filter(([, texto]) => re.test(texto)).map(([clave, texto]) => `${clave}: ${texto}`);

test("a la gente no se le habla de pruebas, claves ni compromisos", () => {
  assert.deepEqual(con("es", /\b(prueba de conocimiento|conocimiento cero|zk|snark|merkle|árbol|nullifier|compromiso|criptograf\w*|cifrad\w*|clave|blockchain|cadena)\b/iu), []);
  assert.deepEqual(con("en", /\b(zero.knowledge|zk|snark|merkle|tree|nullifier|commitment|cryptograph\w*|encrypt\w*|key|blockchain|chain)\b/i), []);
});

test("castellano con voseo", () => {
  assert.deepEqual(con("es", /(?<!\p{L})(tienes|puedes|quieres|necesitas|eres|elige|revisa|prueba)(?!\p{L})/iu), []);
});

test("los huecos {así} son los mismos en los dos idiomas", () => {
  const huecos = (texto) => [...texto.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const clave of Object.keys(voto.es)) assert.deepEqual(huecos(voto.en[clave]), huecos(voto.es[clave]), clave);
});

test("toda clave voto.* que usa el código existe, también las que se arman por partes", () => {
  const dir = join(APP_DIR, "src", "components", "voto");
  const codigo = readdirSync(dir).filter((n) => /\.tsx?$/.test(n)).map((n) => readFileSync(join(dir, n), "utf8")).join("\n");
  const usadas = new Set([...codigo.matchAll(/["'`](voto\.[A-Za-z0-9_.]+)["'`]/g)].map((m) => m[1]));
  for (const paso of ["downloading", "building", "sending"]) usadas.add(`voto.tarjeta.avance.${paso}`);
  for (const p of ["not_checked_in", "pending", "full", "other_device", "signature_invalid", "too_few", "invalid", "busy", "not_in_list", "download", "general"]) usadas.add(`voto.error.${p}`);
  for (const p of ["quien", "seVe", "noSeVe", "limites"]) for (const q of ["titulo", "texto"]) usadas.add(`voto.publica.${p}.${q}`);
  for (const p of ["not_published", "too_many"]) usadas.add(`voto.panel.error.${p}`);
  assert.deepEqual([...usadas].filter((clave) => !(clave in voto.es)), []);
  assert.deepEqual(Object.keys(voto.es).filter((clave) => !usadas.has(clave)), [], "claves que ya no usa nadie");
});

test("se explica por qué son dos pasos, y la página pública también dice lo que no se puede asegurar", () => {
  assert.match(voto.es["voto.tarjeta.porque"], /dos pasos.*nadie pueda unir tu voto con vos/);
  assert.match(voto.es["voto.tarjeta.celular"], /este celular/);
  assert.match(voto.es["voto.publica.limites.texto"], /maneja la puerta/);
});
