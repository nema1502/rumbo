// Los textos de la votación. Las reglas de siempre las mira textos.test.mjs; acá, lo propio: nada de técnica, toda
// clave que usa el código existe, y se dice lo que hay que decir sobre el secreto.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { APP_DIR } from "./lib/entorno.mjs";

const { voto } = await import("../src/i18n/voto.ts");
const { shortErrorKey } = await import("../src/lib/voto/escena.ts");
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
  for (const paso of ["enrolling", "downloading", "building", "sending", "confirming"]) usadas.add(`voto.tarjeta.avance.${paso}`);
  // Lo que puede fallar: lo que contesta pedidos.ts y lo que ve useVoto.ts. Cada cosa tiene su texto corto y el entero.
  const fallas = ["not_checked_in", "pending", "full", "signature_invalid", "blocked", "too_few", "invalid", "busy", "not_in_list", "download", "not_sent", "node", "mismatch", "unconfirmed", "unchecked", "general"];
  const propias = [...readFileSync(join(dir, "useVoto.ts"), "utf8").matchAll(/setError\(([^\n]*)\);/g)].flatMap(([, valor]) => [...valor.matchAll(/(?<!=== )"(\w+)"/g)].map((m) => m[1]));
  assert.ok(propias.includes("elegir") && propias.includes("guardar"), "la prueba lee lo que falla en el navegador");
  for (const p of [...fallas, ...propias]) usadas.add(`voto.error.${p}`).add(shortErrorKey(p));
  for (const p of ["gente", "puerta", "enlace", "misma", "llave", "internet"]) usadas.add(`voto.publica.limites.${p}`);
  for (const p of ["quien", "seVe", "noSeVe"]) for (const q of ["titulo", "texto"]) usadas.add(`voto.publica.${p}.${q}`);
  for (const p of ["not_published", "too_many"]) usadas.add(`voto.panel.error.${p}`);
  assert.deepEqual([...usadas].filter((clave) => !(clave in voto.es)), []);
  assert.deepEqual(Object.keys(voto.es).filter((clave) => !usadas.has(clave)), [], "claves que ya no usa nadie");
});

test("el \"?\" son tres frases cortas: sin tu nombre, cómo, y cuándo se podría adivinar. Lo demás está en la página pública", () => {
  for (const lang of ["es", "en"]) {
    for (const como of ["porque", "deMuestra"]) {
      const frases = ["sinNombre", como, "pocos"].map((clave) => voto[lang][`voto.tarjeta.${clave}`]);
      const palabras = frases.join(" ").split(/\s+/).length;
      assert.ok(palabras <= 45, `${lang} ${como}: ${palabras} palabras`);
    }
  }
  const { es } = voto;
  assert.match(es["voto.tarjeta.porque"], /con tu credencial.*votás sin ella.*nadie une las dos cosas/);
  assert.match(es["voto.tarjeta.deMuestra"], /de una vez.*evento de verdad hay una espera/);
  assert.match(es["voto.tarjeta.pocos"], /se puede adivinar/);
  assert.match(es["voto.tarjeta.celular"], /este celular/, "antes de anotarse se dice desde dónde se va a votar");
  assert.match(es["voto.publica.noSeVe.texto"], /se anota con su credencial y después vota sin ella.*no guarda qué se eligió/);
});

test("la página pública dice sus límites: la puerta, los enlaces, quién armó la llave y el voto apurado", () => {
  const { es, en } = voto;
  assert.match(es["voto.publica.limites.gente"], /vota enseguida, se puede adivinar cuál es su voto, aunque haya mucha gente/);
  assert.match(es["voto.publica.limites.puerta"], /maneja la puerta.*gente propia/);
  assert.match(es["voto.publica.limites.enlace"], /quien organiza tiene esos enlaces\. Rumbo también/);
  assert.match(es["voto.publica.limites.misma"], /otra igual, con gente propia.*compará el identificador/);
  assert.match(es["voto.publica.limites.llave"], /uno lo sacó Rumbo y el otro, una máquina de GitHub\. Quien tuviera los dos podría inventar votos/);
  // Lo que el propio repositorio niega no se promete en ningún lado.
  assert.deepEqual(con("es", /nadie puede sumar un voto|ningún voto se adivina|no depende de Rumbo/i), []);
  assert.deepEqual(con("en", /nobody can add a vote|no vote can be guessed|does not depend on Rumbo/i), []);
  assert.equal(Object.keys(es).length, Object.keys(en).length);
});
