// La votación de la credencial, sin dibujarla: qué se ve en cada momento, cuánto se enciende el farol, la cuenta que baja y dónde
// flotan los demás votos.
import assert from "node:assert/strict";
import { test } from "node:test";

const { countdown, lightOf, shortErrorKey, voteView } = await import("../src/lib/voto/escena.ts");
const { isSecret } = await import("../src/lib/voto/mezcla.ts");
const { MINIMO_ANOTADOS } = await import("../src/lib/voto/minimo.ts");
const { lanternAt, lanternSky } = await import("../src/components/voto/lantern-sky.ts");
const { voto } = await import("../src/i18n/voto.ts");

const moment = (more = {}) => ({ fase: "votar", busy: null, needsPeople: false, isMixed: true, isUncertain: false, isSample: false, isClosed: false, ...more });
const view = (more) => voteView(moment(more));

test("en el evento de muestra, elegir y votar es un solo gesto: ni la lista ni la espera se ven", () => {
  const sample = { isSample: true, isMixed: false };
  assert.equal(view({ ...sample, fase: "anotarse" }), "choose");
  assert.equal(view({ ...sample, fase: "anotarse", busy: "enrolling" }), "lantern", "anotarse ya es parte de votar");
  assert.equal(view({ ...sample, fase: "votar" }), "choose");
  assert.equal(view({ ...sample, needsPeople: true }), "people", "sin gente suficiente tampoco se vota acá");
});

test("en un evento de verdad primero va la lista, después una espera corta, y recién ahí las opciones", () => {
  assert.equal(view({ fase: "anotarse" }), "join");
  assert.equal(view({ fase: "anotarse", busy: "enrolling" }), "join", "anotarse no enciende el farol: todavía no votó");
  assert.equal(view({ needsPeople: true, isMixed: false }), "people");
  assert.equal(view({ isMixed: false }), "countdown");
  assert.equal(view({}), "choose");
});

test("lo que pasó con el voto manda sobre lo demás", () => {
  for (const busy of ["downloading", "building", "sending", "confirming"]) assert.equal(view({ busy }), "lantern", busy);
  assert.equal(view({ isUncertain: true }), "retry", "si pudo haber llegado, no se elige otra vez");
  assert.equal(view({ fase: "listo" }), "up");
  assert.deepEqual([view({ fase: "cerrada", isClosed: true }), view({ fase: "listo", isClosed: true })], ["won", "won"], "cerrada se ve quién ganó, haya votado o no");
  assert.equal(view({ fase: "cerrada" }), "notice", "cerró recién y el resultado todavía no llegó: no se inventa un ganador");
  for (const fase of ["otro", "sinConexion"]) assert.equal(view({ fase }), "notice", fase);
  for (const fase of ["nada", "antes"]) assert.equal(view({ fase }), "none", "antes de entrar no hay nada que tocar");
  assert.deepEqual([view({ fase: "cargando" }), view({ fase: "cuenta" })], ["loading", "account"]);
});

test("el farol se enciende con el avance de verdad, y nunca se apaga en el camino", () => {
  const steps = [null, "enrolling", "downloading", "building", "sending", "confirming"].map(lightOf);
  assert.deepEqual(steps, [0, 1, 1, 2, 3, 4]);
});

test("la espera se lee como un reloj, y al llegar a cero ya no se muestra", () => {
  assert.equal(countdown(161_000, 0), "2:41");
  assert.equal(countdown(9_100, 0), "0:10", "se redondea para arriba: no promete antes de tiempo");
  assert.equal(countdown(1_000, 1_000), null);
});

test("cada cosa que puede fallar tiene su texto entero y su texto corto, en los dos idiomas", () => {
  const problems = Object.keys(voto.es).filter((key) => key.startsWith("voto.error.")).map((key) => key.slice("voto.error.".length));
  assert.ok(problems.length > 15);
  for (const lang of ["es", "en"]) {
    for (const problem of problems) assert.ok(voto[lang][shortErrorKey(problem)], `${lang} ${problem}`);
    const used = new Set(problems.map(shortErrorKey));
    const written = Object.keys(voto[lang]).filter((key) => key.startsWith("voto.corto."));
    assert.deepEqual(written.filter((key) => !used.has(key)), [], "cortos que no usa nadie");
    for (const key of written) assert.ok(voto[lang][key].split(" ").length <= 6, `${key} es corto de verdad`);
  }
  for (const problem of ["unconfirmed", "unchecked", "invalid", "busy", "general"]) assert.equal(shortErrorKey(problem), "voto.corto.maybe", "si pudo llegar, no se dice que no salió");
});

test("el secreto se promete solo cuando lo hay: con pocos votos, o con todos en la misma opción, se sabe quién votó qué", () => {
  assert.deepEqual([1, MINIMO_ANOTADOS.desde - 1, MINIMO_ANOTADOS.desde, 40].map((votes) => isSecret(votes)), [false, false, true, true]);
  const results = (...votes) => votes.map((n) => ({ votes: n }));
  assert.equal(isSecret(30, results(0, 30, 0)), false, "todas votaron lo mismo");
  assert.equal(isSecret(30, results(1, 29)), true);
  assert.equal(isSecret(30, results(null, null)), true, "abierta: los resultados todavía no se muestran");
  assert.match(voto.es["voto.tarjeta.listoPocos"], /^Cuando suban más/);
  assert.match(voto.en["voto.tarjeta.listoPocos"], /^Once more go up/);
});

test("hay un farol por cada voto contado, siempre en el mismo sitio y adentro del cielo", () => {
  assert.equal(lanternSky(0).length, 0);
  assert.equal(lanternSky(9).length, 9);
  assert.ok(lanternSky(5000).length < 200, "un cielo lleno no necesita más");
  assert.deepEqual(lanternSky(9), lanternSky(9));
  for (const { x, y } of lanternSky(100)) assert.ok(x >= 7 && x <= 93 && y >= 0 && y <= 100, `${x} ${y}`);
  const widest = (votes) => Math.max(...lanternSky(votes).map(({ scale }) => scale));
  assert.ok(widest(80) < widest(20) * 0.6, "con muchos, cada uno es más chico, y se siguen viendo de a uno");
  assert.deepEqual(lanternAt(8, 9), lanternSky(9)[8], "el que sube va al sitio que le toca entre los demás");
});
