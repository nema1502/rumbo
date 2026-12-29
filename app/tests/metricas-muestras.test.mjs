import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { test } from "node:test";
import { promisify } from "node:util";
import { startLocalPostgres } from "../scripts/lib/postgres-local.mjs";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo, SqlRepo } = await import("../src/server/repo.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { plainSecrets } = await import("../src/server/base/cifrado.ts");
const { migratePostgres } = await import("../src/server/base/migrar.ts");
const { openPostgres } = await import("../src/server/base/postgres.ts");
const { getMetrics } = await import("../src/server/metricas.ts");
const { createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const { chooseGate } = await import("../src/server/presencia/tablas.ts");
const { createEvent, findEvent } = await import("../scripts/lib/day-event.mjs");
const { resumeOwnSample } = await import("../scripts/lib/muestra.mjs");
const { main } = await import("../scripts/metricas-muestras.mjs");
const { countPublic } = await import("../src/server/contar.ts");
const repo = getRepo();
const organizer = { publicKey: () => "organizador-de-muestra" };
const input = { name: "Taller", organizerName: "Grupo", place: "Sucre", startsAt: "2027-02-01T09:00:00-04:00" };
// A ambos lados de la medianoche de Bolivia, sin cambiar el reloj del motor.
const day = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const first = day(-1), last = day(1);
const totals = async () => (await getMetrics(first, last)).totals;

test("la creación común cuenta, aun con dirección de muestra; ni formulario ni edición cambian la marca", async () => {
  const before = await totals();
  const real = await repo.createEvent({ ...input, slug: "whole-day" });
  await repo.updateEvent(real.id, { countsInMetrics: false, name: "Otro taller" });
  await createEventFromTemplate(repo, { ...input, template: "meetup", lang: "es", startsAtLocal: "2027-02-01T09:00", countsInMetrics: false });
  await assert.rejects(findEvent(repo, real.slug, organizer), { message: "/e/whole-day is another event. Choose a different name with --slug" });
  assert.equal((await repo.getEventById(real.id)).name, "Otro taller");
  assert.deepEqual(await totals(), { ...before, events: before.events + 2, published: before.published + 1 });
});

test("el día entero nace fuera de las métricas incluso con otra dirección y al retomarlo", async () => {
  const before = await totals();
  const event = await createEvent(repo, { slug: "otro-dia", lang: "en", people: 10, organizer });
  assert.deepEqual(await totals(), before);
  assert.equal((await findEvent(repo, event.slug, organizer)).id, event.id);
  assert.deepEqual(await totals(), before);
});

test("la creación directa de muestras no cuenta ni al publicar y editar", async () => {
  const before = await totals();
  const event = await repo.createEvent({ ...input, slug: "ensayo", countsInMetrics: false, published: false });
  assert.deepEqual(await totals(), before);
  await repo.updateEvent(event.id, { countsInMetrics: true, published: true });
  assert.deepEqual(await totals(), before);
});

test("retomar muestras anteriores exige prueba, no solo la dirección", async () => {
  const before = await totals();
  const guided = await repo.createEvent({ ...input, slug: "pasa-por-la-puerta", name: "Sample hackathon", organizerName: "The community", capacity: 500,
    description: "A sample event, to try both sides of Rumbo: the people who arrive and the people at the door." });
  const replay = await repo.createEvent({ ...input, slug: "workshop-replay", organizerAccount: organizer.publicKey() });
  assert.equal(await repo.resumeSample(guided.id, { guided: true }), false);
  assert.equal(await repo.resumeSample(replay.id, { organizerAccount: "otro" }), false);
  assert.deepEqual(await totals(), { ...before, events: before.events + 2, published: before.published + 2 });
  await chooseGate(guided.id, { autoAuthorize: true });
  assert.equal(await repo.resumeSample(guided.id, { guided: true }), true);
  assert.equal(await repo.resumeSample(replay.id, { organizerAccount: organizer.publicKey() }), true);
  assert.deepEqual(await totals(), before);
});

test("la puerta automática no convierte un evento publicado en la muestra guiada", async () => {
  const real = await repo.createEvent({ ...input, slug: "puerta-publica", capacity: 500, published: true });
  await chooseGate(real.id, { autoAuthorize: true });
  const before = await totals();
  assert.equal(await repo.resumeSample(real.id, { guided: true }), false);
  assert.deepEqual(await totals(), before);
});

const seed = { ...input, slug: "hackaton-comunidad", name: "Community hackathon", organizerName: "The community",
  description: "A whole day to build as a team. Register for free, or add lunch." };

// La misma dirección en cada instalación, sin dejar la muestra para el caso siguiente.
test("la muestra anterior sin contrato compartido se reconoce por sus dos entradas", async () => {
  const rollback = new Error("fin de la prueba");
  await assert.rejects(getDb().transaction(async (tx) => {
    const isolated = new SqlRepo(tx);
    const event = await isolated.createEvent({ ...seed, name: "Hackatón de la comunidad", organizerName: "La comunidad",
      description: "Un día entero para construir en equipo. Inscribite gratis, o sumá el almuerzo.", contractId: null });
    await isolated.createTicketType({ eventId: event.id, name: "Inscripción", priceUsdc: 0, sortOrder: 0 });
    assert.equal(await isolated.resumeSample(event.id, { seedContract: null }), false);
    await isolated.createTicketType({ eventId: event.id, name: "Con almuerzo", priceUsdc: 10, sortOrder: 1 });
    assert.equal(await isolated.resumeSample(event.id, { seedContract: null }), true);
    throw rollback;
  }), (error) => error === rollback);
});

test("refresh reconoce la muestra en inglés antes de cambiar el contrato, no otro evento con la misma dirección", async () => {
  const before = await totals();
  const event = await repo.createEvent({ ...seed, contractId: "OLD", description: "Otro evento" });
  const free = await repo.createTicketType({ eventId: event.id, name: "Registration", priceUsdc: 0, sortOrder: 0, contractId: "OLD" });
  await repo.createTicketType({ eventId: event.id, name: "Full day", priceUsdc: 10, sortOrder: 1, contractId: "PAID" });
  assert.equal(await repo.resumeSample(event.id, { seedContract: "NEW" }), false);
  assert.deepEqual(await repo.getEventById(event.id), event);
  assert.deepEqual(await totals(), { ...before, events: before.events + 1, published: before.published + 1 });
  await repo.updateEvent(event.id, { description: seed.description });
  assert.equal(await repo.resumeSample(event.id, { seedContract: "NEW" }), true);
  assert.deepEqual(await totals(), before);
  await repo.updateEvent(event.id, { contractId: "NEW" });
  await repo.updateTicketType(free.id, { contractId: "NEW" });
  assert.equal((await repo.getEventById(event.id)).contractId, "NEW");
  assert.equal((await repo.getTicketType(free.id)).contractId, "NEW");
  assert.deepEqual(await totals(), before);
});

test("la muestra de un clon viejo a la que le cambiaron el nombre se sigue usando, con un aviso; un evento con dueña no se toca", async () => {
  const avisos = [];
  const seguir = (event, proof) => resumeOwnSample(repo, event, proof, (aviso) => avisos.push(aviso));
  const conPuerta = await repo.createEvent({ ...input, slug: "muestra-renombrada", name: "Mi muestra", capacity: 500 });
  await chooseGate(conPuerta.id, { autoAuthorize: true });
  const before = await totals();
  await seguir(conPuerta, { guided: true });
  assert.deepEqual([avisos.length, /\/e\/muestra-renombrada\b.*works the same/.test(avisos[0])], [1, true]);
  assert.deepEqual(await totals(), before, "sin reconocerla no se la saca");
  const conocida = await repo.createEvent({ ...input, slug: "otro-dia-igual", organizerAccount: organizer.publicKey() });
  await seguir(conocida, { organizerAccount: organizer.publicKey() });
  assert.equal(avisos.length, 1);
  assert.deepEqual(await totals(), before);
  const { id: organizerId } = await repo.upsertOrganizer({ publicKey: "organiza-de-verdad", provider: "pollar" });
  const ajeno = await repo.createEvent({ ...input, slug: "de-otra-persona", organizerId });
  await assert.rejects(seguir(ajeno, { guided: true }), /\/e\/de-otra-persona is another event/);
});

/** El guion con la base de la prueba: con qué sale, y lo que dice. */
async function guion(...args) {
  const dice = [], reclama = [];
  const sale = await main(args, { open: async () => ({ db: getDb(), close: async () => {}, name: "la-base" }), say: (linea) => dice.push(linea), complain: (linea) => reclama.push(linea) });
  return { sale, dice: dice.join("\n"), reclama: reclama.join("\n") };
}

test("el guion muestra los eventos sin cuenta dueña que suman, y recién con --aplicar los saca, con sus visitas", async () => {
  const { id: organizerId } = await repo.upsertOrganizer({ publicKey: "organiza-la-feria", provider: "pollar" });
  const real = await repo.createEvent({ ...input, slug: "feria-de-verdad", organizerId });
  const muestra = await repo.createEvent({ ...input, slug: "muestra-de-antes", name: "Una muestra" });
  const sinCuenta = await repo.createEvent({ ...input, slug: "real-sin-cuenta" });
  for (const { slug } of [real, muestra, sinCuenta]) assert.equal(await countPublic({ tipo: "visita", pagina: "/e/[slug]", evento: slug }), 204);
  const visitas = async () => (await getDb().all("SELECT e.slug FROM metric_counts c JOIN events e ON e.id = c.event_id ORDER BY e.slug")).map(({ slug }) => slug);
  const before = await totals();

  const lista = await guion();
  assert.equal(lista.sale, 0);
  assert.match(lista.dice, /\/e\/muestra-de-antes {2}"Una muestra", published, 0 passes, created \d{4}-\d\d-\d\d/);
  assert.match(lista.dice, /Nothing was changed/);
  for (const args of [["--aplicar", "--menos=no-existe"], ["--aplicar", "--tambien=no-existe"], ["--borrar"], ["--menos="]]) assert.equal((await guion(...args)).sale, 2, args.join(" "));
  assert.deepEqual(await totals(), before);
  assert.deepEqual(await visitas(), ["feria-de-verdad", "muestra-de-antes", "real-sin-cuenta"]);

  const hecho = await guion("--aplicar", "--menos=real-sin-cuenta");
  assert.equal(hecho.sale, 0);
  assert.match(hecho.dice, /\/e\/real-sin-cuenta .*\(stays\)/);
  assert.deepEqual(await visitas(), ["feria-de-verdad", "real-sin-cuenta"]);
  const quedan = await getDb().all("SELECT slug FROM events WHERE counts_in_metrics AND organizer_id IS NULL");
  assert.deepEqual(quedan.map(({ slug }) => slug), ["real-sin-cuenta"]);
  assert.equal((await guion("--aplicar")).sale, 0);
  assert.match((await guion()).dice, /No event without an owner account counts in la-base/);
  assert.deepEqual(await visitas(), ["feria-de-verdad"]);
});

test("los que se hicieron con una cuenta se muestran aparte, y sale solo el que se nombra: un ensayo del equipo, o uno que no se hizo", async () => {
  const { id: organizerId } = await repo.upsertOrganizer({ publicKey: "cuenta-del-equipo", provider: "pollar" });
  await repo.createEvent({ ...input, slug: "encuentro-de-verdad", organizerId });
  const ensayo = await repo.createEvent({ ...input, slug: "ensayo-del-equipo", name: "Ensayo", startsAt: "2026-02-01T09:00:00-04:00", organizerId });
  const muestra = await repo.createEvent({ ...input, slug: "otra-muestra" });
  assert.equal(await countPublic({ tipo: "visita", pagina: "/e/[slug]", evento: ensayo.slug }), 204);
  const suman = async () => (await getDb().all("SELECT slug FROM events WHERE counts_in_metrics AND organizer_id = ? ORDER BY slug", [organizerId])).map(({ slug }) => slug);

  const lista = (await guion()).dice;
  const [muestras, conCuenta] = lista.split("Events made with an account");
  assert.match(muestras, /otra-muestra/);
  assert.match(conCuenta, /\/e\/encuentro-de-verdad .*created \d{4}-\d\d-\d\d \(stays\)/);
  assert.match(conCuenta, /\/e\/ensayo-del-equipo {2}"Ensayo", published, 0 passes, created \d{4}-\d\d-\d\d, already over \(stays\)/);
  assert.match(conCuenta, /--tambien=/, "y cómo sacarlo");

  await guion("--aplicar", `--menos=${muestra.slug}`);
  assert.deepEqual(await suman(), ["encuentro-de-verdad", "ensayo-del-equipo"], "sin nombrarlos no sale ninguno");
  const before = await totals();
  assert.match((await guion("--aplicar", `--menos=${muestra.slug}`, "--tambien=ensayo-del-equipo")).dice, /Out of the team metrics: 1/);
  assert.deepEqual(await suman(), ["encuentro-de-verdad"]);
  assert.deepEqual(await totals(), { ...before, events: before.events - 1, published: before.published - 1 });
  assert.equal(await getDb().one("SELECT 1 FROM metric_counts WHERE event_id = ?", [ensayo.id]), null, "se van también sus visitas");
  await guion("--aplicar");
});

test("con solo DATABASE_URL, como se corre pnpm db:migrate, el guion mira esa base y no la de este clon", async (t) => {
  const servidor = await startLocalPostgres();
  const db = openPostgres(servidor.url, plainSecrets);
  t.after(async () => { await db.close(); await servidor.stop(); });
  await migratePostgres(db, "src/server/migrations-pg");
  await new SqlRepo(db).createEvent({ ...input, slug: "muestra-de-la-red" });
  const correr = async (DATABASE_URL, ...args) => {
    const env = { ...process.env, DATABASE_URL };
    for (const variable of ["RUMBO_REPO", "RUMBO_DATA_KEY"]) delete env[variable];
    return promisify(execFile)(process.execPath, ["scripts/metricas-muestras.mjs", ...args], { env });
  };
  const donde = new URL(servidor.url).host;
  const { stdout } = await correr(servidor.url, "--aplicar");
  assert.match(stdout, new RegExp(`^Database: ${donde}/postgres\n`));
  assert.match(stdout, /muestra-de-la-red[^]*Out of the team metrics: 1/);
  assert.deepEqual(await db.all("SELECT slug FROM events WHERE counts_in_metrics"), []);
  assert.ok((await correr(servidor.url)).stdout.includes(`No event without an owner account counts in ${donde}/postgres`));
  // Una cadena mal copiada se dice sin mostrarla: lleva la clave.
  const { stderr } = await correr("postgres//usuario:clave-de-mentira@servidor").then(() => assert.fail("esa cadena no sirve"), (error) => error);
  assert.match(stderr, /DATABASE_URL/);
  assert.doesNotMatch(stderr, /clave-de-mentira/);
});

test("sin las migraciones de las métricas, el guion dice cuáles faltan", async () => {
  const reclama = [];
  const db = { engine: "sqlite", all: async () => { throw new Error("no such column: e.counts_in_metrics"); } };
  assert.equal(await main([], { open: async () => ({ db, close: async () => {} }), say() {}, complain: (linea) => reclama.push(linea) }), 2);
  assert.match(reclama[0], /038 and 039/);
});
