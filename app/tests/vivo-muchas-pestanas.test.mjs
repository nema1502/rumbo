// La pared de un evento abierta en muchas pantallas a la vez: se lee una vez y se contesta a todas. Quien organiza lee siempre de
// nuevo, y la de un evento de muestra, que la mira cualquiera, no lleva ni un nombre.
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { getOrCreateScreenKey } = await import("../src/server/vivo.ts");
const { shared } = await import("../src/server/vivo/compartida.ts");
const { getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { chooseGate } = await import("../src/server/presencia/tablas.ts");
const { createStand, recordVisit } = await import("../src/server/stands.ts");
const { SCREEN_KEY_QUERY } = await import("../src/lib/pantalla.ts");
const vivo = await import("../src/app/api/vivo/[slug]/route.ts");
const dia = await import("../src/app/api/vivo/[slug]/dia/route.ts");

const repo = getRepo();
beforeEach(() => mock.timers.enable({ apis: ["Date"], now: Date.now() }));
afterEach(() => mock.timers.reset());

const pedir = async (ruta, { slug }, query = "") => (await ruta.GET(await pedido(`http://localhost/x${query}`, { method: "GET" }), { params: Promise.resolve({ slug }) })).json();

/** Cuántas consultas a la base hace `fn`. */
async function consultas(fn) {
  const db = getDb();
  const original = { all: db.all, one: db.one };
  let cuantas = 0;
  for (const method of ["all", "one"]) db[method] = (...args) => (cuantas++, original[method].apply(db, args));
  try {
    await fn();
    return cuantas;
  } finally {
    Object.assign(db, original);
  }
}

/** Un evento con alguien adentro que ya pasó por un stand. */
async function conAlguien() {
  const d = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, d, { name: "Mariela Quiroga" });
  await repo.updatePass(pass.id, { status: "checked_in" });
  const stand = await createStand(d.event, { name: "Acme" }, repo);
  await recordVisit({ standId: stand.id, passId: pass.id }, repo);
  return { ...d, pass };
}

test("cincuenta pantallas a la vez leen la base como una, y a los dos segundos se vuelve a leer", async () => {
  const d = await conAlguien();
  const query = `?${SCREEN_KEY_QUERY}=${await getOrCreateScreenKey(d.event.id)}`;
  // En Postgres, el servidor mira una vez en su vida qué tablas hay: que lo haga antes de contar.
  await pedir(vivo, d.event, query);
  mock.timers.tick(2001);
  // Lo que cuesta saber si puede mirar se paga siempre; los números, una sola vez.
  const una = await consultas(() => pedir(vivo, d.event, query));
  const permiso = await consultas(() => pedir(vivo, d.event, query));
  assert.ok(una > permiso + 8, `la primera hizo ${una} consultas y la segunda ${permiso}`);
  mock.timers.tick(2001);
  const cincuenta = await consultas(() => Promise.all(Array.from({ length: 50 }, () => pedir(vivo, d.event, query))));
  assert.equal(cincuenta, una - permiso + 50 * permiso);

  const { pass } = await paseDePrueba(repo, d);
  await repo.updatePass(pass.id, { status: "checked_in" });
  assert.equal((await pedir(vivo, d.event, query)).entered, 1, "todavía vale lo que se leyó recién");
  assert.equal((await pedir(vivo, d.event, `?k=${await getOrCreateOrganizerKey(d.event.id)}`)).entered, 2, "quien organiza lo ve en el acto");
  mock.timers.tick(2001);
  assert.equal((await pedir(vivo, d.event, query)).entered, 2);
});

test("la pared de un evento de muestra no dice el nombre de nadie; la de los demás, el de pila de la ruta", async () => {
  const d = await conAlguien();
  const conEnlace = await pedir(vivo, d.event, `?${SCREEN_KEY_QUERY}=${await getOrCreateScreenKey(d.event.id)}`);
  assert.deepEqual(conEnlace.route.ranking.map(({ label }) => label), ["Mariela"]);
  await chooseGate(d.event.id, { autoAuthorize: true });
  const muestra = await pedir(vivo, d.event);
  assert.deepEqual(muestra.route.ranking, []);
  assert.equal(muestra.route.standCount, 1, "lo demás está");
  const horas = await pedir(dia, d.event);
  assert.doesNotMatch(JSON.stringify([muestra, horas]), /Mariela|Quiroga/);
});

test("mientras se lee se contesta lo mismo a todos; si falla, falla para todos y el próximo vuelve a probar", async () => {
  const leer = shared(1000);
  let lecturas = 0;
  const lenta = () => new Promise((listo) => setImmediate(() => listo(++lecturas)));
  assert.deepEqual(await Promise.all([leer("a", lenta), leer("a", lenta), leer("b", lenta)]), [1, 1, 2]);
  assert.equal(await leer("a", lenta), 1);
  mock.timers.tick(1001);
  assert.equal(await leer("a", lenta), 3);

  const rota = async () => {
    throw new Error("la base no contesta");
  };
  const [una, otra] = await Promise.allSettled([leer("c", rota), leer("c", rota)]);
  assert.deepEqual([una.status, otra.status], ["rejected", "rejected"]);
  assert.equal(await leer("c", lenta), 4);
});
