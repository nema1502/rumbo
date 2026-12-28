// Qué se lee en un nombre (components/scene/person/reading.ts) y qué cambia en el personaje (look.ts): el pelo y la ropa acompañan a un
// nombre que se lee claro, y si no se sabe, la persona lleva lo que le queda a cualquiera. Los nombres son inventados o de los más comunes.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const { readName } = await import("../src/components/scene/person/reading.ts");
const { GIVEN, KIND, WHOSE } = await import("../src/components/scene/person/name-endings.ts");
const { lookOf } = await import("../src/components/scene/person/look.ts");
const { CHARACTERS } = await import("../src/lib/nombres-muestra.ts");

/** Todos los de la lista se leen así. Si falla, dice cuáles no. */
const read = (expected, list) => assert.deepEqual(list.split(",").map((name) => name.trim()).filter((name) => readName(name) !== expected), []);

test("lee a casi cualquiera, con su apellido o sin él, y también con el apellido adelante", () => {
  read("f", "Andrea Rojas, María José Vargas, Guadalupe Flores, Noemí Calle, Ruth Apaza, Valentina Camargo, Jhoselin Franco, Rocío, Flor, Vicky, Lic. Carla Vargas, Sra. Rojas, QUISPE MAMANI MARIA");
  read("m", "José María Quispe, René Apaza, DIEGO ROJAS, Mateo Choque, Efraín Bravo, Jhon Mamani, Juan Pablo Ríos, Elías Gómez, beto, Pepe, Ing. Mayta Pedro, Sr. Flores, QUISPE MAMANI JUAN CARLOS, VERA JUAN");
});

test("lee los nombres comunes de otros idiomas, con apellidos que no conoce", () => {
  read("f", "Emily Johnson, Sarah Connor, Mary Anne Smith, Priya Patel, Fatima Zahra, Karen White, Olga Petrova, Grace Kim");
  read("m", "John Smith, James Brown, Keith Moon, Justin Hall, Tyler Green, Mohammed Ali, Ivan Petrov, Satoshi, Kwame Mensah, Arjun Rao");
});

test("ante la duda no contesta, y nunca por una mesa, una cuenta, una pareja u otro alfabeto", () => {
  read("", "Inti Mamani, Sam, Alex Cruz, Taylor Swift, Wei Chen, Yuki Tanaka, Cris, Gaby, Quispe, MEDINA QUISPE, Dr. García, A. Quispe, J");
  read("", "Mesa 4, Equipo Rojo, Familia Quispe, Los del fondo, Ana y Luis, Ana & Luis, ana@example.org, persona 12, 王小明, Анна, 🔥🔥🔥, __proto__");
  assert.equal(readName(""), "");
  // Con una expresión que se repite sobre sí misma, cada uno de estos tardaría minutos
  for (const long of ["x", "de ", "de la ", "1", " ", "(1) ", "lic ", "a "]) assert.equal(typeof readName(`${long.repeat(50_000)}!`), "string");
});

test("las tablas están bien escritas: sin repetir, y ningún final más largo de lo que se mira", () => {
  for (const table of [WHOSE, KIND, GIVEN]) {
    const all = Object.values(table).flatMap((endings) => endings.split(" "));
    assert.deepEqual(all.filter((ending) => !/^\^?[a-z]{1,20}$/.test(ending)), []);
    assert.equal(new Set(all).size, all.length);
  }
});

const looksOf = (reading) => Array.from({ length: 300 }, (_, i) => `${["Tajibo", "Cóndor", "Quinua", "Salar", "Totora"][i % 5]}`)
  .flatMap((surname, i) => ({ f: ["Ana", "Rosa", "Camila", "Lucía"], m: ["Beto", "Hugo", "Tomás", "Mateo"], "": ["Cris", "Inti", "Alex", "Sami"] })[reading].map((name) => `${name} ${"bcdfghjklm"[i % 10]}${surname}`))
  .filter((name) => readName(name) === reading).map(lookOf);

test("el pelo y la ropa acompañan al nombre, y a quien no se le lee nada le toca lo que le queda a cualquiera", () => {
  const [women, men, anyone] = ["f", "m", ""].map(looksOf);
  const heads = (looks) => new Set(looks.map(({ hair, under }) => (under ? `${hair} y ${under.cut}` : hair)));
  assert.ok(women.length > 100 && men.length > 100 && anyone.length > 100);
  // El pañuelo y el chullo dicen de quién es alguien o de dónde viene: no le tocan a nadie por su nombre
  assert.deepEqual([...heads(women)].sort(), ["braids", "bun", "curls", "hat y braids", "hat y long", "long"]);
  assert.deepEqual([...heads(men)].sort(), ["curls", "hat", "short"]);
  assert.deepEqual([...heads(anyone)].sort(), ["curls", "hat y ear"]);
  assert.ok(women.every(({ lashes }) => lashes));
  for (const some of ["skirt", "flower", "hoops"]) assert.ok(women.some((look) => look[some]) && women.some((look) => !look[some]), `${some}: algunas sí y otras no`);
  for (const look of [...men, ...anyone]) assert.ok(!look.lashes && !look.hoops && !look.skirt && !look.flower);
});

test("lo que se lee en un nombre no sale del dibujo: solo lo mira look.ts, y no se guarda ni se manda", () => {
  const sources = readdirSync(new URL("../src", import.meta.url), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name));
  const using = sources.filter((entry) => /person\/reading|\.\/reading\.ts|name-endings/.test(readFileSync(`${entry.parentPath}/${entry.name}`, "utf8"))).map(({ name }) => name).sort();
  assert.deepEqual(using, ["look.ts", "reading.ts"]);
  assert.ok(!Object.values(lookOf("Ana Colibrí")).some((value) => value === "f" || value === "m"), "el personaje no dice qué se leyó");
});

test("en la muestra hay mujeres, varones y gente de la que no se sabe, y ningún nombre inventado se lee al revés", () => {
  const by = (reading) => CHARACTERS.filter((name) => readName(name) === reading).map((name) => name.split(" ")[0]);
  assert.ok(by("f").length >= 8 && by("m").length >= 8 && by("").length >= 5);
  for (const name of ["Lía", "Olga", "Rosa", "Zoe", "Mara", "Ada"]) assert.ok(by("f").includes(name), name);
  for (const name of ["Tomás", "Hugo", "Mateo", "Nico", "Omar"]) assert.ok(by("m").includes(name), name);
});
