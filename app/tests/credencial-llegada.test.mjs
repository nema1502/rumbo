// "Con vos somos 9": cuántas personas del evento habían entrado cuando la puerta leyó esta credencial. La cuenta la hace el
// servidor con la hora de cada lectura, llega con la credencial y con la consulta que se repite, y no nombra a nadie. Sin red.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { loadCredentialUnchecked } = await import("../src/server/evento/credencial.ts");
const { arrivalOf, withReadings } = await import("../src/server/evento/llegada.ts");
const { GET } = await import("../src/app/api/pase/[passId]/route.ts");

const repo = getRepo();
const at = (minute) => new Date(Date.UTC(2026, 11, 27, 12, minute)).toISOString();
const entered = (id, minute) => ({ id, status: "checked_in", checkedInAt: at(minute) });
const outside = (id) => ({ id, status: "active", checkedInAt: null });

test("el lugar es el de la hora en que la leyeron, no el orden en que se inscribió", () => {
  const passes = [entered("C", 30), outside("D"), entered("A", 10), entered("B", 20)];
  assert.deepEqual(arrivalOf(passes, "A"), { inside: 3, waiting: 1, place: 1, at: at(10) });
  assert.deepEqual(["B", "C"].map((id) => arrivalOf(passes, id).place), [2, 3]);
});

test("antes de entrar se sabe cuántas personas hay, y no hay lugar que decir", () => {
  assert.deepEqual(arrivalOf([entered("A", 10), outside("B")], "B"), { inside: 1, waiting: 1, place: null, at: null });
  assert.deepEqual(arrivalOf([outside("B"), { ...outside("P"), status: "pending" }], "B"), { inside: 0, waiting: 1, place: null, at: null }, "una inscripción a medias no espera a nadie");
});

test("dos leídas en el mismo instante tienen cada una su lugar", () => {
  const passes = [entered("B", 10), entered("A", 10), entered("C", 11)];
  assert.deepEqual(["A", "B", "C"].map((id) => arrivalOf(passes, id).place), [1, 2, 3]);
});

test("apenas la puerta la lee ya tiene su lugar, aunque la red todavía no haya contestado, y cuando contesta es el mismo", async () => {
  const d = await eventoDePrueba(repo);
  const [ana, beto, caro] = [await paseDePrueba(repo, d, { name: "Ana" }), await paseDePrueba(repo, d, { name: "Beto" }), await paseDePrueba(repo, d, { name: "Caro" })];
  const arrival = async ({ pass }) => (await loadCredentialUnchecked(pass.id, { chain: false })).arrival;
  const read = ({ pass }, scannedAt) => repo.recordCheckIn({ clientId: `lectura-${pass.id}`, eventId: d.event.id, passId: pass.id, scannerId: "cel-1", scannedAt });
  await repo.updatePass(ana.pass.id, { status: "checked_in", checkedInAt: at(5) });
  await read(caro, at(9));
  await read(beto, at(7));

  const before = await arrival(beto);
  assert.deepEqual([before.place, before.inside, before.waiting, Date.parse(before.at)], [2, 3, 0, Date.parse(at(7))]);
  assert.equal((await arrival(caro)).place, 3, "dos sin confirmar no comparten lugar");
  await repo.updatePass(beto.pass.id, { status: "checked_in", checkedInAt: at(7) });
  await repo.updatePass(caro.pass.id, { status: "checked_in", checkedInAt: at(9) });
  assert.deepEqual([(await arrival(beto)).place, (await arrival(caro)).place], [2, 3]);
});

test("leída dos veces entra a la hora de la primera, y nunca después de que el servidor se enteró", () => {
  const passes = [entered("A", 10), outside("B")];
  const reading = (scanned, received) => ({ passId: "B", scannedAt: at(scanned), receivedAt: at(received) });
  const timeOf = (readings) => arrivalOf(withReadings(passes, readings), "B").at;
  assert.equal(Date.parse(timeOf([reading(20, 21), reading(12, 22)])), Date.parse(at(12)));
  assert.equal(Date.parse(timeOf([reading(50, 14)])), Date.parse(at(14)), "el reloj del celular iba adelantado");
  assert.deepEqual(withReadings(passes, []), passes);
});

test("llega con la credencial y con la consulta que se repite, y quien entra después no lo cambia", async () => {
  const d = await eventoDePrueba(repo);
  const [ana, beto, caro] = [await paseDePrueba(repo, d, { name: "Ana" }), await paseDePrueba(repo, d, { name: "Beto" }), await paseDePrueba(repo, d, { name: "Caro" })];
  const enter = ({ pass }, minute) => repo.updatePass(pass.id, { status: "checked_in", checkedInAt: at(minute) });
  const ask = async ({ pass }) => {
    const url = `http://localhost/api/pase/${pass.id}?k=${await getOrCreateAccessKey(pass.id)}&fuente=base`;
    return (await GET(await pedido(url, { method: "GET" }), { params: Promise.resolve({ passId: pass.id }) })).json();
  };

  await enter(ana, 5);
  assert.deepEqual((await ask(beto)).arrival, { inside: 1, waiting: 2, place: null, at: null });
  await enter(beto, 9);
  await enter(caro, 12);
  const answer = await ask(beto);
  const { at: readAt, ...counts } = answer.arrival;
  assert.deepEqual(counts, { inside: 3, waiting: 0, place: 2 });
  assert.equal(Date.parse(readAt), Date.parse(at(9)));
  assert.deepEqual((await loadCredentialUnchecked(beto.pass.id, { chain: false })).arrival, answer.arrival);
  assert.ok(!/Ana|Caro/.test(JSON.stringify(answer)), "ni quién llegó antes ni quién después");

  // Un evento aparte no suma.
  const other = await eventoDePrueba(repo);
  await enter(await paseDePrueba(repo, other), 1);
  assert.equal((await ask(beto)).arrival.place, 2);
});
