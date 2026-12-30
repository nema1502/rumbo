// Los totales que mueven la isla en la pantalla en vivo (`world` en getLiveState): sin auspicio ni votación, con los dos, y
// con la red caída. A la red se le pregunta cada treinta segundos y no en cada pedido, y el voto de nadie queda a la vista.
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { capturarConsola, entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { freezeRaffleList, getLiveState } = await import("../src/server/vivo.ts");
const { hasEnded } = await import("../src/server/vivo/isla.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { abrirAuspicio, abrirVotacion, contar, red } = await import("./lib/vivo-de-mentira.mjs");

const repo = getRepo();
const SEGUNDO = 1000;

beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: Date.now() });
  Object.assign(red, { caida: false, preguntas: { pozo: 0, votacion: 0 } });
});
afterEach(() => mock.timers.reset());

const mundo = async (event) => (await getLiveState(event)).world;
const pasan = (segundos) => mock.timers.tick(segundos * SEGUNDO);

/** Un evento con gente: `adentro` ya entraron. */
async function conGente({ inscritas = 6, adentro = 4 } = {}) {
  const d = await eventoDePrueba(repo);
  const pases = [];
  for (let i = 0; i < inscritas; i++) pases.push((await paseDePrueba(repo, d, { name: `Persona ${i}` })).pass);
  for (const pass of pases.slice(0, adentro)) await repo.updatePass(pass.id, { status: "checked_in" });
  return { ...d, pases };
}
const canje = (d, clave, extra = {}) => repo.createBenefit({ eventId: d.event.id, name: clave, kind: "other", templateKey: clave, ...extra });
let canjes = 0;
const entregar = (d, benefit, pases) => Promise.all(pases.map((pass) => repo.recordRedemption({ clientId: `isla-${++canjes}`, eventId: d.event.id, passId: pass.id, benefitId: benefit.id })));

test("sin auspicio, sin votación y sin sorteo, la isla cuenta lo que hay y no le pregunta nada a la red", async () => {
  const d = await conGente();
  await entregar(d, d.lunch, d.pases.slice(0, 3));
  assert.deepEqual(await mundo(d.event), {
    registered: 6, entered: 4, handed: { food: 3 }, stamps: 0, sponsor: null, vote: null, raffle: null, ended: false,
  });
  assert.deepEqual(red.preguntas, { pozo: 0, votacion: 0 });
});

test("la pared sabe la ciudad y no la dirección: en una fiesta es la casa de alguien, y a la pared se entra con un enlace que se pasa", async () => {
  const d = await conGente();
  const state = await getLiveState({ ...d.event, place: "Santa Cruz de la Sierra", venue: "Calle de alguien 123" });
  assert.equal(state.event.place, "Santa Cruz de la Sierra");
  assert.doesNotMatch(JSON.stringify(state), /Calle de alguien/);
});

test("con auspicio y votación: lo que puso, lo que pagó por cada persona contada y lo que vuelve; los votos, de a cinco", async () => {
  const d = await conGente();
  await abrirAuspicio(d.event, { perPerson: 2n, maxPeople: 10 });
  for (const pass of d.pases.slice(0, 3)) await contar(d.event, pass.id);
  await contar(d.event, d.pases[0].id);
  await abrirVotacion(d.event, ["Agua clara", "Mapa de ferias"], [6, 3]);
  const { sponsor, vote } = await mundo(d.event);
  assert.deepEqual(sponsor, { perPerson: 2, deposited: 20, paid: 6, returned: 14, counted: 3, closed: false }, "una persona leída dos veces es una");
  assert.deepEqual([vote.status, vote.voted, vote.results], ["open", 5, null], "votaron nueve: el último no se ve");
  assert.ok(vote.id && vote.question, "la pared dice qué se pregunta, y con su código se llega al resultado");
});

test("con un anticipo, eso ya está pagado aunque no haya llegado nadie", async () => {
  const d = await conGente();
  await abrirAuspicio(d.event, { perPerson: 1n, maxPeople: 10, advance: 4n });
  assert.deepEqual((await mundo(d.event)).sponsor, { perPerson: 1, deposited: 10, paid: 4, returned: 6, counted: 0, closed: false });
});

test("a la red se le pregunta una vez cada treinta segundos, no en cada pedido", async () => {
  const d = await conGente();
  const auspicio = await abrirAuspicio(d.event);
  const votacion = await abrirVotacion(d.event, ["Sí", "No"], [5, 0]);
  await Promise.all([mundo(d.event), mundo(d.event), mundo(d.event)]);
  votacion.votar([12, 3]);
  auspicio.cerrar(4);
  for (let i = 0; i < 9; i++) {
    pasan(3);
    const { vote, sponsor } = await mundo(d.event);
    assert.deepEqual([vote.voted, sponsor.closed], [5, false]);
  }
  assert.deepEqual(red.preguntas, { pozo: 1, votacion: 1 });
  pasan(3);
  const despues = await mundo(d.event);
  assert.deepEqual([despues.vote.status, despues.vote.voted, despues.vote.results], ["open", 15, null]);
  assert.deepEqual(despues.sponsor, { perPerson: 1, deposited: 10, paid: 4, returned: 6, counted: 4, closed: true });
  assert.deepEqual(red.preguntas, { pozo: 2, votacion: 2 });
});

test("con la red caída el auspicio sigue con lo que sabe la base, la votación falta, y lo demás no se entera", async () => {
  const d = await conGente();
  await abrirAuspicio(d.event);
  await contar(d.event, d.pases[0].id);
  await abrirVotacion(d.event, ["Sí", "No"], [5, 5]);
  red.caida = true;
  const { resultado, lineas } = await capturarConsola(() => mundo(d.event));
  assert.deepEqual([resultado.entered, resultado.sponsor.paid, resultado.sponsor.closed, resultado.vote], [4, 1, false, null]);
  assert.ok(lineas.some((linea) => linea.includes("La red no contestó cómo va una votación")), "queda anotado para quien opera");
  assert.ok(!lineas.join().includes("Persona"), "sin nombres");
});

test("si la red ya había contestado y se cae, vale lo último que dijo", async () => {
  const d = await conGente();
  const auspicio = await abrirAuspicio(d.event);
  await abrirVotacion(d.event, ["Sí", "No"], [5, 5]);
  auspicio.cerrar(3);
  const antes = await mundo(d.event);
  red.caida = true;
  pasan(31);
  const { resultado } = await capturarConsola(() => mundo(d.event));
  assert.deepEqual(resultado, antes);
});

test("al cerrar, el resultado sale en el acto y entero, aunque lo último leído fuera de antes del cierre", async () => {
  const d = await conGente();
  const votacion = await abrirVotacion(d.event, ["Agua clara", "Mapa de ferias"], [4, 3]);
  assert.equal((await mundo(d.event)).vote.voted, 5);
  // La base ya sabe del cierre, y la copia corta de la votación es de un instante antes.
  votacion.votar([5, 3]);
  await votacion.cerrar();
  const { vote } = await mundo(d.event);
  assert.deepEqual([vote.status, vote.voted], ["closed", 8]);
  assert.deepEqual(vote.results, [{ label: "Agua clara", votes: 5 }, { label: "Mapa de ferias", votes: 3 }]);
});

test("en la hackatón, la comida es la de la franja de ahora y no la suma", async () => {
  const d = await conGente({ inscritas: 5, adentro: 5 });
  await getDb().run("DELETE FROM ticket_type_benefits WHERE benefit_id = ?", [d.lunch.id]);
  await repo.deleteBenefit(d.lunch.id);
  const desayuno = await canje(d, "breakfast-1", { sortOrder: 0 });
  const almuerzo = await canje(d, "lunch-1", { sortOrder: 1, kind: "lunch" });
  await canje(d, "snack-1", { sortOrder: 2 });
  const cafe = await canje(d, "sponsorCoffee", { sortOrder: 3 });
  const polera = await canje(d, "merch", { sortOrder: 4, kind: "merch" });
  const deStaff = await canje(d, "staffMerch", { sortOrder: 5, kind: "merch" });
  assert.deepEqual((await mundo(d.event)).handed, { food: 0, coffee: 0, shirts: 0 });
  await entregar(d, desayuno, d.pases);
  await entregar(d, cafe, d.pases.slice(0, 2));
  await entregar(d, polera, d.pases.slice(0, 1));
  await entregar(d, deStaff, d.pases.slice(1, 3));
  assert.deepEqual((await mundo(d.event)).handed, { food: 5, coffee: 2, shirts: 3 });
  await entregar(d, almuerzo, d.pases.slice(0, 2));
  assert.deepEqual((await mundo(d.event)).handed, { food: 2, coffee: 2, shirts: 3 });
});

test("el sorteo: cuántas participan, si la lista se cerró, y el número de la credencial que salió", async () => {
  const d = await conGente();
  const premio = await canje(d, "prize", { kind: "prize" });
  assert.deepEqual((await mundo(d.event)).raffle, { eligible: 4, frozen: false, winner: null });
  await freezeRaffleList(d.event);
  await repo.updatePass(d.pases[5].id, { status: "checked_in" });
  assert.deepEqual((await mundo(d.event)).raffle, { eligible: 4, frozen: true, winner: null }, "quien entra después no suma");
  await repo.updatePass(d.pases[2].id, { chainNumber: 3 });
  await getDb().run("INSERT INTO raffle_winners (benefit_id, pass_id, event_id, proof_url, created_at) VALUES (?, ?, ?, ?, ?)", [
    premio.id, d.pases[2].id, d.event.id, "https://example.com/comprobante", new Date().toISOString(),
  ]);
  assert.deepEqual((await mundo(d.event)).raffle, { eligible: 4, frozen: true, winner: 3 });
});

test("el evento termina a su hora o, si no la tiene, cuando vencen los códigos de los puestos", () => {
  const event = { startsAt: "2026-11-28T09:00:00-04:00", endsAt: "2026-11-28T18:00:00-04:00" };
  assert.equal(hasEnded(event, Date.parse("2026-11-28T17:59:00-04:00")), false);
  assert.equal(hasEnded(event, Date.parse("2026-11-28T18:00:00-04:00")), true);
  const sinFinal = { ...event, endsAt: null };
  assert.equal(hasEnded(sinFinal, Date.parse("2026-11-29T20:00:00-04:00")), false);
  assert.equal(hasEnded(sinFinal, Date.parse("2026-11-29T21:00:00-04:00")), true);
});
