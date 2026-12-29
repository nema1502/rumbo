// La tapa de cada evento: su isla y cuánta gente hay, en su página, en la lista y en la imagen de compartir. Y lo que el
// servidor le da al camino de una credencial. Si la isla no se puede leer, todo lo demás sale igual.
import assert from "node:assert/strict";
import { test } from "node:test";
import { capturarConsola, entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";
import { comoTexto, jpg, png, webp } from "./lib/imagenes.mjs";

entornoDePrueba();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { loadCredentialUnchecked } = await import("../src/server/evento/credencial.ts");
const { benefitPlace, passPath } = await import("../src/server/evento/camino.ts");
const { createTeamFor, passTeamState } = await import("../src/server/evento/equipo.ts");
const { eventCover, eventIslands, freeEvents, withEmbeddedLogo } = await import("../src/server/evento/tapa.ts");
const { createEventFromTemplate, TEMPLATES } = await import("../src/server/kit/plantillas.ts");
const { createStand, getPassRoute, setRouteGoal } = await import("../src/server/stands.ts");
const { rumboPass } = await import("../src/server/stellar.ts");
const { decodeLogo } = await import("../src/server/world/logo.ts");
const { saveWorld } = await import("../src/server/world/tables.ts");
const { ATTEMPTS } = await import("../src/components/world/build/logo-file.ts");
const { pathOf } = await import("../src/components/world/path/stops.ts");
const { defaultLook } = await import("../src/world/templates.ts");

const repo = getRepo();
// Ninguna de estas pruebas habla con la red: el cupo y el estado salen de la base.
rumboPass.info = rumboPass.status = async () => {
  throw new Error("sin red");
};

const plantilla = (template, startsAtLocal = "2027-01-16T09:00") => createEventFromTemplate(repo, { template, lang: "es", startsAtLocal, place: "La Paz", organizerName: "La comunidad" });
const LOOK = { theme: "orbit", accent: "blue", emblem: "star", logoUrl: null };

// ---------- La tapa ----------

test("la tapa cuenta a quienes tienen su credencial y a quienes ya entraron, y no a quien dejó el pago a medias", async () => {
  const d = await eventoDePrueba(repo);
  const ana = await paseDePrueba(repo, d);
  await repo.updatePass(ana.pass.id, { status: "checked_in" });
  for (let i = 0; i < 2; i++) await paseDePrueba(repo, d);
  const beto = await repo.upsertPerson({ name: "Beto", email: "beto@example.com" });
  await repo.createPass({ eventId: d.event.id, personId: beto.id, ticketTypeId: d.ticket.id, status: "pending" });
  assert.deepEqual(await eventCover(d.event), { look: defaultLook(null), places: ["food"], registered: 3, entered: 1 });
});

test("la lista trae las islas y las entradas gratis con las mismas consultas, sean dos eventos o cinco", async () => {
  const gratis = await eventoDePrueba(repo);
  const pago = await eventoDePrueba(repo, { precio: 10 });
  // Una credencial de quien ayuda no cuesta, y no por eso la inscripción es gratis.
  await repo.createTicketType({ eventId: pago.event.id, name: "Jurado", credentialKind: "judge" });
  const others = [await plantilla("meetup"), await plantilla("hackaton"), await plantilla("iwd")];

  const db = getDb();
  const original = { all: db.all, one: db.one };
  const queriesFor = async (events) => {
    let count = 0;
    for (const method of ["all", "one"]) db[method] = (...args) => (count++, original[method].apply(db, args));
    try {
      return { islands: await eventIslands(events), free: await freeEvents(events), count };
    } finally {
      Object.assign(db, original);
    }
  };
  // La primera vez, en Postgres, mira además si las tablas ya están.
  await eventIslands([gratis.event]);
  const two = await queriesFor([gratis.event, pago.event]);
  const five = await queriesFor([gratis.event, pago.event, ...others]);
  assert.equal(five.count, two.count);
  assert.deepEqual([...two.free], [gratis.event.id]);
  assert.equal(five.islands.size, 5);
  assert.equal(five.islands.get(others[1].id).look.theme, "orbit", "la hackatón nace en órbita");
  assert.deepEqual([await eventIslands([]), await freeEvents([])], [new Map(), new Set()]);
});

test("si la isla no se puede leer, el evento sale igual y sin tapa", async () => {
  const { event } = await eventoDePrueba(repo);
  const db = getDb();
  const original = db.all;
  db.all = async () => {
    throw new Error("la base no contesta");
  };
  try {
    const { resultado, lineas } = await capturarConsola(async () => [await eventCover(event), await eventIslands([event]), await passPath(event, null, null)]);
    assert.deepEqual(resultado, [undefined, new Map(), undefined]);
    assert.equal(lineas.length, 3, "queda anotado para quien opera");
  } finally {
    db.all = original;
  }
});

test("todo logo que sale del navegador llega a la imagen de compartir; uno viejo en WebP deja el dibujo de la bandera", async () => {
  const event = await plantilla("taller");
  const sharedLook = async (logo) => {
    await saveWorld(event.id, { look: LOOK, booths: null, topic: null, perPerson: null }, decodeLogo(logo));
    const cover = await eventCover(event);
    assert.match(cover.look.logoUrl, /^\/api\/logo\//);
    return (await withEmbeddedLogo(cover)).look;
  };
  const files = { "image/png": png(64, 64), "image/jpeg": jpg(64, 64) };
  for (const type of new Set(ATTEMPTS.map((attempt) => attempt.type))) {
    const logo = comoTexto(files[type], type);
    assert.deepEqual(await sharedLook(logo), { ...LOOK, logoUrl: logo }, type);
  }
  assert.deepEqual(await sharedLook(comoTexto(webp(64, 64))), LOOK);
});

// ---------- El camino de la credencial ----------

test("cada canje sabe en qué lugar de la isla se busca", () => {
  const [withTeam, alone] = [true, false];
  const place = (hasTeam, benefit) => benefitPlace({ id: "x", kind: "other", templateKey: null, source: "ticket", ...benefit }, hasTeam, "route-prize");
  assert.equal(place(withTeam, { templateKey: "breakfast-2" }), "food");
  assert.equal(place(withTeam, { templateKey: "sponsorCoffee" }), "coffee");
  assert.equal(place(withTeam, { templateKey: "staffMerch", kind: "merch" }), "shirts");
  assert.equal(place(withTeam, { templateKey: "prize", kind: "prize", source: "raffle" }), "raffle");
  assert.equal(place(withTeam, { kind: "prize", source: "manual" }), "teams", "el premio que ganó con su equipo");
  assert.equal(place(withTeam, { id: "route-prize", kind: "prize", source: "manual" }), "booths");
  assert.equal(place(withTeam, { kind: "other" }), null, "un canje suelto no es de ningún lugar");
  assert.equal(place(alone, { kind: "lunch" }), "food");
  assert.equal(place(alone, { kind: "merch" }), "shirts");
  assert.equal(place(alone, { kind: "prize", source: "raffle" }), "raffle");
  assert.equal(place(alone, { kind: "prize", source: "manual" }), null, "el que se da a mano no salió en ningún sorteo");
});

/** La credencial como la arma su página: con el camino. */
async function credentialOf(event, pass) {
  const view = await loadCredentialUnchecked(pass.id, { chain: false });
  const path = await passPath(event, await getPassRoute(pass.id), await passTeamState(repo, event, pass));
  const { stops } = pathOf({ checkedIn: view.checkedIn, isCounted: false, benefits: view.benefits, cards: [], ...path });
  return { path, stops: stops.map(({ id, state }) => `${id} ${state}`) };
}

test("el camino de una hackatón sale entero de lo que la credencial ya trae", async () => {
  const event = await plantilla("hackaton");
  await saveWorld(event.id, { look: LOOK, booths: null, topic: "project", perPerson: null }, "keep");
  const ticket = (await repo.listTicketTypes(event.id)).find(({ templateSlot }) => templateSlot === "attendee");
  const { pass } = await paseDePrueba(repo, { event, ticket });
  assert.deepEqual((await credentialOf(event, pass)).stops, ["gate ready", "food idle", "coffee idle", "teams ready", "vote idle", "raffle idle"]);

  const breakfast = (await repo.listPassBenefits(pass.id)).find(({ templateKey }) => templateKey === "breakfast-1");
  await repo.recordCheckIn({ clientId: "a", eventId: event.id, passId: pass.id });
  await repo.recordRedemption({ clientId: "b", eventId: event.id, passId: pass.id, benefitId: breakfast.id });
  await createTeamFor(repo, event, pass, "Los Andes");
  await createStand(event, { name: "Acme" });
  await setRouteGoal(event, { target: 1 });
  const { path: { places, ...path }, stops } = await credentialOf(event, (await repo.getPass(pass.id)));
  assert.deepEqual([...places].sort(), [...(await eventCover(event)).places].sort(), "la isla de la credencial es la del evento");
  assert.deepEqual(path, { look: LOOK, booths: { visited: 0, goal: 1 }, team: { name: "Los Andes" }, vote: { progress: "waiting" }, isOver: false });
  assert.deepEqual(stops, ["gate done", "food started", "teams done", "coffee ready", "booths ready", "vote idle", "raffle joined"]);
});

test("un premio que se da a mano no dice que salió la credencial ni manda a armar un equipo: va en la lista, con su mesa", async () => {
  for (const template of Object.keys(TEMPLATES)) {
    const event = await plantilla(template);
    const [ticket] = await repo.listTicketTypes(event.id);
    const { pass } = await paseDePrueba(repo, { event, ticket });
    await repo.recordCheckIn({ clientId: `entra-${template}`, eventId: event.id, passId: pass.id });
    const { stops } = await credentialOf(event, pass);
    const { id } = await repo.createBenefit({ eventId: event.id, name: "Libro", kind: "prize", station: "Mesa de premios" });
    await repo.grantBenefit(pass.id, id, "manual");
    const libro = async () => (await loadCredentialUnchecked(pass.id, { chain: false })).benefits.find((benefit) => benefit.id === id);
    assert.deepEqual((await credentialOf(event, pass)).stops, stops, `${template}: el camino es el de antes del premio`);
    const { state, station, place } = await libro();
    assert.deepEqual([state, station, place], ["ganado", "Mesa de premios", null], template);
    if (!event.teamSignup) continue;
    await createTeamFor(repo, event, pass, "Los Tajibos");
    assert.equal((await libro()).place, "teams", "con su equipo armado, va en los equipos");
  }
});

test("cuando el evento ya pasó, el camino no espera una votación que no se abrió", async () => {
  const event = await plantilla("meetup", "2026-01-15T19:00");
  await saveWorld(event.id, { look: LOOK, booths: null, topic: "topic", perPerson: null }, "keep");
  const { places, ...path } = await passPath(event, null, null);
  assert.ok(places.includes("vote"), "en la isla, la votación sigue estando");
  assert.deepEqual(path, { look: LOOK, booths: null, team: null, vote: null, isOver: true });
});
