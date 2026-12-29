// Las horas de un evento para "El día otra vez" (GET /api/vivo/<evento>/dia): repetidas terminan en los totales de verdad, y
// ni ellas ni los totales de la isla llevan un nombre, el código de una credencial o la hora de un voto.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { freezeRaffleList, getLiveState, getOrCreateScreenKey } = await import("../src/server/vivo.ts");
const { readDay } = await import("../src/server/vivo/dia.ts");
const { getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { createStand, recordVisit } = await import("../src/server/stands.ts");
const { SCREEN_KEY_QUERY } = await import("../src/lib/pantalla.ts");
const { replayOf } = await import("../src/world/replay.ts");
const { abrirAuspicio, abrirVotacion, contar } = await import("./lib/vivo-de-mentira.mjs");
const dia = await import("../src/app/api/vivo/[slug]/dia/route.ts");

const repo = getRepo();
const MINUTO = 60_000;
/** El día de la prueba fue ayer: ya pasó entero. */
const PUERTAS = Date.now() - 24 * 60 * MINUTO;
const a = (minuto) => new Date(PUERTAS + minuto * MINUTO).toISOString();

/** Un taller que ya terminó: doce credenciales, ocho entraron, con almuerzo, stands, auspicio, votación y sorteo. */
async function tallerTerminado() {
  const d = await eventoDePrueba(repo);
  await repo.updateEvent(d.event.id, { startsAt: a(-30), endsAt: a(180) });
  d.event = await repo.getEventBySlug(d.event.slug);
  const pases = [];
  for (let i = 0; i < 12; i++) pases.push((await paseDePrueba(repo, d, { name: `Quiroga ${i}`, email: `quiroga${i}@example.com` })).pass);
  const adentro = pases.slice(0, 8);
  await abrirAuspicio(d.event, { maxPeople: 12 });
  const stand = await createStand(d.event, { name: "Acme" }, repo);
  for (const [i, pass] of adentro.entries()) {
    await repo.updatePass(pass.id, { status: "checked_in", checkedInAt: a(i * 5) });
    if (i < 7) await contar(d.event, pass.id, a(i * 5 + 1));
    if (i < 6) await repo.recordRedemption({ clientId: `dia-${pass.id}`, eventId: d.event.id, passId: pass.id, benefitId: d.lunch.id, scannedAt: a(70 + i) });
    if (i < 3) await recordVisit({ standId: stand.id, passId: pass.id, scannedAt: a(90 + i) }, repo);
  }
  await getDb().run("UPDATE stand_visits SET received_at = scanned_at WHERE event_id = ?", [d.event.id]);
  await getDb().run("UPDATE redemptions SET received_at = scanned_at WHERE event_id = ?", [d.event.id]);

  const { ballot, cerrar } = await abrirVotacion(d.event, ["Agua clara", "Mapa de ferias"], [4, 2]);
  await cerrar();
  await getDb().run("UPDATE ballots SET created_at = ?, closed_at = ? WHERE id = ?", [a(100), a(120), ballot.id]);

  const premio = await repo.createBenefit({ eventId: d.event.id, name: "Libro", kind: "prize", templateKey: "prize" });
  await freezeRaffleList(d.event);
  await getDb().run("UPDATE raffle_lists SET frozen_at = ? WHERE event_id = ?", [a(130), d.event.id]);
  await repo.updatePass(adentro[4].id, { chainNumber: 5 });
  await getDb().run("INSERT INTO raffle_winners (benefit_id, pass_id, event_id, proof_url, created_at) VALUES (?, ?, ?, ?, ?)", [premio.id, adentro[4].id, d.event.id, "https://example.com/c", a(131)]);
  return { ...d, pases };
}

test("el día repetido termina en los totales de la pantalla, y un instante antes las horas ya sumaban lo mismo", async () => {
  const { event } = await tallerTerminado();
  const { world } = await getLiveState(event);
  assert.deepEqual(world, {
    registered: 12,
    entered: 8,
    handed: { food: 6 },
    stamps: 3,
    sponsor: { perPerson: 1, deposited: 12, paid: 7, returned: 5, counted: 7, closed: false },
    vote: { id: world.vote.id, question: "¿Cuál te gustó más?", status: "closed", voted: 6, results: [{ label: "Agua clara", votes: 4 }, { label: "Mapa de ferias", votes: 2 }] },
    raffle: { eligible: 8, frozen: true, winner: 5 },
    ended: true,
  });
  const replay = replayOf(await readDay(event));
  assert.deepEqual(replay.at(replay.seconds).world, world);
  const seconds = Array.from({ length: replay.seconds * 10 }, (_, i) => i / 10);
  const beforeEnd = seconds.map((second) => replay.at(second).world).findLast(({ ended }) => !ended);
  assert.deepEqual({ ...beforeEnd, ended: true }, world);
});

test("cada cosa sale a su hora: desde la primera entrada, en segundos y en orden", async () => {
  const { event } = await tallerTerminado();
  const day = await readDay(event);
  assert.equal(day.startedAt, a(0));
  assert.deepEqual(day.entered, [0, 5, 10, 15, 20, 25, 30, 35].map((minuto) => minuto * 60));
  assert.deepEqual(day.raffled, day.entered);
  assert.deepEqual(day.counted, [1, 6, 11, 16, 21, 26, 31].map((minuto) => minuto * 60));
  assert.deepEqual(day.served.map(({ name, at }) => [name, at]), [["Almuerzo", [70, 71, 72, 73, 74, 75].map((minuto) => minuto * 60)]]);
  assert.deepEqual(day.stamps, [90, 91, 92].map((minuto) => minuto * 60));
  assert.deepEqual([day.voteOpened, day.voteClosed, day.raffleLocked, day.raffleDrawn, day.ended].map((at) => at / 60), [100, 120, 130, 131, 180]);
});

test("ni los totales ni las horas llevan un nombre, un correo, el código de una credencial o la hora de un voto", async () => {
  const { event, pases } = await tallerTerminado();
  const [day, { world }] = [await readDay(event), await getLiveState(event)];
  const text = JSON.stringify([day, world]);
  assert.doesNotMatch(text, /quiroga|@example/i);
  for (const { id, account } of pases) assert.ok(!text.includes(id) && !text.includes(account), "ninguna credencial ni cuenta");
  // De la votación se sabe cuándo abrió, cuándo cerró y el resultado. Seis votos, y ninguna lista de seis horas nueva.
  assert.deepEqual(Object.keys(day).sort(), ["counted", "ended", "entered", "final", "midnight", "raffleDrawn", "raffleLocked", "raffled", "served", "stamps", "startedAt", "voteClosed", "voteOpened"]);
  // Su número y su pregunta son públicos: están en la página donde cualquiera comprueba el resultado.
  assert.deepEqual(Object.keys(day.final.vote).sort(), ["id", "question", "results", "status", "voted"]);
});

test("lo que se abrió antes de que llegara alguien ya estaba al empezar el día, y una hora ilegible no lo rompe", async () => {
  const d = await tallerTerminado();
  await getDb().run("UPDATE ballots SET created_at = ? WHERE event_id = ?", [a(-600), d.event.id]);
  await getDb().run("UPDATE passes SET checked_in_at = NULL WHERE id = ?", [d.pases[7].id]);
  const day = await readDay(d.event);
  assert.equal(day.voteOpened, 0);
  assert.equal(day.entered.length, 8, "quien entró sin hora guardada cuenta igual");
  assert.ok(day.entered.every((at) => Number.isInteger(at) && at >= 0));
});

test("en la fiesta que cruzó el año se sabe a qué segundo fueron las doce, y solo si ya pasaron", async (t) => {
  const TWELVE = Date.parse("2025-01-01T04:00:00Z");
  const instant = (offset) => new Date(TWELVE + offset).toISOString();
  const d = await eventoDePrueba(repo);
  const day = async (changes) => {
    await repo.updateEvent(d.event.id, changes);
    return readDay(await repo.getEventBySlug(d.event.slug));
  };
  const party = { startsAt: instant(-3 * 60 * MINUTO), endsAt: instant(4 * 60 * MINUTO), timezone: "America/La_Paz" };
  const { pass } = await paseDePrueba(repo, d);
  await repo.updatePass(pass.id, { status: "checked_in", checkedInAt: instant(-90 * MINUTO - 400) });
  assert.equal((await day(party)).midnight, 90 * 60 + 0.4, "con decimales: la cuenta tiene que terminar a las doce en punto");
  assert.equal((await day({ ...party, endsAt: instant(-10 * MINUTO) })).midnight, null, "terminó a las 23:50");
  await repo.updatePass(pass.id, { checkedInAt: instant(20 * MINUTO) });
  assert.equal((await day(party)).midnight, null, "la primera persona entró después de las doce");
  await repo.updatePass(pass.id, { checkedInAt: instant(-20 * MINUTO) });
  await day(party);
  t.mock.timers.enable({ apis: ["Date"], now: TWELVE - MINUTO });
  assert.equal((await readDay(await repo.getEventBySlug(d.event.slug))).midnight, null, "todavía no son las doce");
});

test("un evento en curso cuenta hasta ahora, y uno sin gente no tiene horas", async () => {
  const d = await eventoDePrueba(repo);
  assert.deepEqual((await readDay(d.event)).entered, []);
  const { pass } = await paseDePrueba(repo, d);
  await repo.updatePass(pass.id, { status: "checked_in" });
  const day = await readDay(d.event);
  assert.deepEqual([day.entered, day.ended, day.final.ended], [[0], null, false]);
});

test("el día lo abre lo mismo que abre la pantalla: el panel, o el enlace del proyector de ese evento", async () => {
  const [d, otro] = [await eventoDePrueba(repo), await eventoDePrueba(repo)];
  const get = async (query, slug = d.event.slug) => dia.GET(await pedido(`http://localhost/api/vivo/${slug}/dia${query}`, { method: "GET" }), { params: Promise.resolve({ slug }) });
  const proyector = await getOrCreateScreenKey(d.event.id);
  const conEnlace = await get(`?${SCREEN_KEY_QUERY}=${proyector}`);
  assert.equal(conEnlace.status, 200);
  assert.equal(conEnlace.headers.get("cache-control"), "no-store");
  assert.ok(!(await conEnlace.text()).includes(proyector));
  assert.equal((await get(`?k=${await getOrCreateOrganizerKey(d.event.id)}`)).status, 200);
  assert.equal((await get("")).status, 401);
  assert.equal((await get(`?${SCREEN_KEY_QUERY}=${await getOrCreateScreenKey(otro.event.id)}`)).status, 401, "el de otro evento no sirve");
  assert.equal((await get(`?${SCREEN_KEY_QUERY}=${proyector}`, "no-existe")).status, 401);
});
