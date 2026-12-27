// Guardar un evento que se arma como isla, por las acciones que llama la pantalla: crearlo entero de una vez, volver a
// abrirlo, cambiarlo sin pisar lo de otra persona, y todo lo que no se deja: un evento ajeno, un plan inventado, el tope. El
// formulario de siempre pasa por las mismas funciones y tiene que seguir igual.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";
import { comoTexto, png } from "./lib/imagenes.mjs";
import { navegador } from "./lib/navegador-falso.mjs";

entornoDePrueba();
process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
process.env.RUMBO_PRESENCE = "1";
const { getRepo } = await import("../src/server/repo.ts");
const org = await import("../src/server/organizador.ts");
const { eventCreateAttempts, stationCodeAttempts } = await import("../src/server/limites.ts");
const { createEventFromTemplate, TEMPLATE_IDS } = await import("../src/server/kit/plantillas.ts");
const { draftVersion, readDraft } = await import("../src/server/kit/borrador.ts");
const { noteEventContract } = await import("../src/server/kit/contratos-del-evento.ts");
const { PUBLISH_INTENT_COOKIE } = await import("../src/server/kit/publicar-pedido.ts");
const { withPublishTurn } = await import("../src/server/kit/publicar.ts");
const { getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { panelCookieName, panelTicket } = await import("../src/server/panel-sesion.ts");
const { chooseGate, getEventGate, listGatePasses, addGatePass, setGateContract } = await import("../src/server/presencia/tablas.ts");
const { missingPlaces, openIsland, usualAnswers } = await import("../src/server/world/drafts.ts");
const { readWorld } = await import("../src/server/world/tables.ts");
const { stationCodesExpireAt } = await import("../src/lib/station-code.ts");
const { dictionaries, makeT } = await import("../src/i18n/index.ts");
const { proposePlan, withCapacity } = await import("../src/world/plan.ts");
const { SAVE_ERRORS } = await import("../src/world/saving.ts");
const { PLACE_IDS } = await import("../src/world/types.ts");
const { crearBorrador, publicarMundo } = await import("../src/app/admin/nuevo/actions.ts");
const { guardarBorrador, guardarMundo } = await import("../src/app/admin/[slug]/armar/actions.ts");

const repo = getRepo();
const t = makeT("es");
const LOGO = comoTexto(png(64, 64));

beforeEach(async () => {
  await eventCreateAttempts().clear();
  await stationCodeAttempts().clear();
  process.env.RUMBO_EVENTS_PER_DAY = "100";
  delete process.env.RUMBO_CREATE_KEY;
});

/** La fecha que propone va siempre por delante de hoy: la de un evento que ya pasó no se publica. */
const proponer = (plantilla, extra = {}) => ({ ...proposePlan(plantilla, { t, city: "La Paz", organizer: "Comunidad de prueba", today: new Date() }), ...extra });

/** Una cuenta de organizador con la sesión abierta en su navegador. */
async function conCuenta(nombre = "Ana", ip = `10.1.${Math.floor(Math.random() * 250)}.7`) {
  const organizer = await repo.upsertOrganizer({ publicKey: `G${randomUUID()}`, provider: "pollar", name: nombre });
  const token = randomBytes(16).toString("base64url");
  await repo.createOrganizerSession({ id: org.sessionIdOf(token), organizerId: organizer.id, expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  return { organizer, ...navegador({ ip, cookies: { [org.ORGANIZER_COOKIE]: token } }) };
}

const suyos = (cuenta) => repo.listEventsByOrganizer(cuenta.organizer.id);

/** Crea el evento como al tocar "Guardar y seguir después" y lo vuelve a abrir. */
async function crear(cuenta, plan) {
  const salida = await cuenta.pide(publicarMundo, plan, "keep");
  const [event] = await suyos(cuenta);
  assert.deepEqual(salida, { va: `/admin/${event.slug}/armar?guardado=1` });
  return event;
}
const abrir = async (event) => openIsland(repo, await repo.getEventById(event.id), "es");

/** Lo que se ve de un plan: de los lugares que están, lo que se eligió. El logo se compara aparte, porque cambia de dirección. */
function loQueSeVe({ look, options, places, ...datos }) {
  const puestos = PLACE_IDS.filter((id) => places.includes(id));
  return { ...datos, look: { ...look, logoUrl: null }, places: puestos, options: Object.fromEntries(puestos.map((id) => [id, options[id]])) };
}

// ---------- Crear ----------

test("un toque en Publicar crea el evento con toda su isla, a nombre de la cuenta, y sigue a prepararlo", async () => {
  for (const plantilla of TEMPLATE_IDS) {
    const ana = await conCuenta();
    const plan = proponer(plantilla);
    const pedido = { ...plan, venue: "Biblioteca", places: [...new Set([...plan.places, "booths"])], look: { theme: "orbit", accent: "green", emblem: "star", logoUrl: LOGO } };
    const salida = await ana.pide(publicarMundo, pedido, "publish");

    const [event] = await suyos(ana);
    assert.deepEqual(salida, { va: `/admin/${event.slug}/publicando` });
    assert.deepEqual([event.published, event.name, event.venue, event.capacity], [false, plan.name, "Biblioteca", plan.capacity]);
    // La pantalla de publicar arranca sola solo con esta cookie, que ningún otro sitio puede mandar.
    assert.equal(ana.cookies.get(PUBLISH_INTENT_COOKIE).value, event.id);
    const { httpOnly, sameSite, secure, maxAge } = ana.cookies.puestas[PUBLISH_INTENT_COOKIE];
    assert.deepEqual([httpOnly, sameSite, secure, maxAge], [true, "strict", true, 120]);

    const { plan: guardado } = await abrir(event);
    assert.deepEqual(loQueSeVe(guardado), loQueSeVe(pedido), plantilla);
    assert.match(guardado.look.logoUrl, /^\/api\/logo\/[0-9a-f]{32}\.png$/, "el logo ya vive en la app");
  }
});

test("guardar para seguir después no publica nada, y un evento sin cuenta queda abierto en el navegador que lo creó", async () => {
  const nadie = navegador();
  const { va } = await nadie.pide(publicarMundo, proponer("meetup", { name: "Meetup sin cuenta" }), "keep");
  const event = await repo.getEventBySlug(va.split("/")[2]);
  assert.equal(va, `/admin/${event.slug}/armar?guardado=1`);
  assert.deepEqual([event.organizerId, nadie.cookies.get(PUBLISH_INTENT_COOKIE)], [null, undefined]);

  const { plan, version } = await abrir(event);
  assert.equal((await nadie.pide(guardarMundo, event.id, version, { ...plan, name: "Otro nombre" }, false)).ok, true);
  assert.deepEqual(await navegador().pide(guardarMundo, event.id, version, plan, false), { ok: false, error: "sesion" });

  // "Todos los detalles" también guarda antes de irse. Cualquier otro pedido se queda en la isla: publicar se pide con todas las letras.
  assert.match((await nadie.pide(publicarMundo, proponer("meetup"), "details")).va, /\/armar\?detalle=1$/);
  for (const raro of [undefined, true, "toString", { publish: 1 }]) assert.match((await nadie.pide(publicarMundo, proponer("meetup"), raro)).va, /\/armar\?guardado=1$/);
  assert.equal(nadie.cookies.get(PUBLISH_INTENT_COOKIE), undefined);
});

test("sin escribir quién organiza va lo que la cuenta usó en su último evento, y si es el primero, su nombre", async () => {
  const ana = await conCuenta("Ana Organiza");
  assert.deepEqual(await usualAnswers(repo, ana.organizer), { city: "", organizer: "Ana Organiza" });
  assert.equal((await crear(ana, proponer("taller", { organizer: "", city: "Tarija" }))).organizerName, "Ana Organiza");
  await repo.updateEvent((await suyos(ana))[0].id, { organizerName: "Comunidad del sur" });
  assert.deepEqual(await usualAnswers(repo, ana.organizer), { city: "Tarija", organizer: "Comunidad del sur" });
  assert.deepEqual(await navegador().pide(publicarMundo, proponer("taller", { organizer: " " }), "keep"), { ok: false, error: "organizer" });
  assert.deepEqual(await usualAnswers(repo, null), { city: "", organizer: "" });
});

// ---------- Quién puede, y cuántos ----------

test("donde hace falta la clave de la casa, sin cuenta se pide entrar; y eso no cuenta como un intento de adivinarla", async () => {
  process.env.RUMBO_CREATE_KEY = "la-clave-de-la-casa";
  const plan = proponer("meetup");
  const nadie = navegador({ ip: "10.0.9.1" });
  for (let i = 0; i < 12; i++) assert.deepEqual(await nadie.pide(publicarMundo, plan, "publish"), { ok: false, error: "cuenta" });
  assert.match((await nadie.pide(publicarMundo, plan, "publish", "la-clave-de-la-casa")).va, /publicando$/);
  for (let i = 0; i < 8; i++) assert.deepEqual(await nadie.pide(publicarMundo, plan, "publish", `intento-${i}`), { ok: false, error: "clave" });
  assert.deepEqual(await nadie.pide(publicarMundo, plan, "publish", "la-clave-de-la-casa"), { ok: false, error: "frenado" });
  // Con una cuenta no hace falta ninguna clave.
  assert.match((await (await conCuenta()).pide(publicarMundo, plan, "publish")).va, /publicando$/);
});

test("con el tope del día alcanzado no se crea nada, y se dice cuándo se libera", async () => {
  process.env.RUMBO_EVENTS_PER_DAY = "1";
  const ana = await conCuenta();
  await crear(ana, proponer("meetup"));
  const { ok, error, quota } = await ana.pide(publicarMundo, proponer("meetup"), "publish");
  assert.deepEqual([ok, error, quota.reason, quota.limit], [false, "tope", "quota", 1]);
  assert.ok(quota.freesInMs > 23 * 3_600_000);
  assert.equal((await suyos(ana)).length, 1);
});

test("dos toques seguidos en Publicar crean un solo evento", async () => {
  const ana = await conCuenta();
  const salidas = await Promise.all([1, 2].map(() => ana.pide(publicarMundo, proponer("meetup"), "publish")));
  assert.equal(salidas.filter((salida) => salida.va).length, 1);
  assert.deepEqual(salidas.find((salida) => !salida.va), { ok: false, error: "ocupado" });
  assert.equal((await suyos(ana)).length, 1);
});

// ---------- Lo que no sirve ----------

const cambiar = (lugar, valores) => (plan) => ({ ...plan, options: { ...plan.options, [lugar]: valores } });
const conAspecto = (valores) => (plan) => ({ ...plan, look: { ...plan.look, ...valores } });
const conLogo = (logoUrl) => conAspecto({ logoUrl });
const con = (valores) => (plan) => ({ ...plan, ...valores });

test("lo que alguien puede escribir mal se dice con su nombre, y no gasta un turno del tope", async () => {
  const casos = {
    name: [con({ name: "AI" }), con({ name: "x".repeat(81) })],
    place: [con({ city: " " }), con({ city: "x".repeat(81) })],
    venue: [con({ venue: "x".repeat(81) })],
    organizer: [con({ organizer: "x".repeat(81) })],
    date: [con({ startsAtLocal: "" }), con({ startsAtLocal: "mañana" }), con({ startsAtLocal: "2027-02-31T09:00" }), con({ startsAtLocal: "2027-01-16T25:00" })],
    capacity: [con({ capacity: 0 }), con({ capacity: 1001 }), con({ capacity: 10.5 }), con({ capacity: Number.NaN }), con({ capacity: null })],
    logo: [comoTexto(Buffer.from("<svg/>"), "image/svg+xml"), comoTexto(png(64, 64, { relleno: 45_000 })), "https://otro.example/logo.png", `/api/logo/${"a".repeat(32)}.png`].map(conLogo),
  };
  const ana = await conCuenta();
  for (const [error, cambios] of Object.entries(casos)) {
    for (const [i, cambio] of cambios.entries()) {
      assert.deepEqual(await ana.pide(publicarMundo, cambio(proponer("meetup")), "publish"), { ok: false, error }, `${error}, caso ${i}`);
    }
  }
  assert.deepEqual(await suyos(ana), []);
  process.env.RUMBO_EVENTS_PER_DAY = "1";
  assert.match((await ana.pide(publicarMundo, proponer("meetup"), "publish")).va, /publicando$/, "su único turno del día sigue ahí");
});

test("un nombre que no se ve no es un nombre: lo invisible y los saltos de línea se van, los emojis quedan", async () => {
  const ana = await conCuenta();
  const nada = ["\u200b\u200b\u200b\u200b", "\u3164\u3164\u3164", "\u0007\n\t ", "...", "\u202e\u202e\u202e\u202e"];
  for (const [error, campo] of [["name", "name"], ["place", "city"]]) {
    for (const vacio of nada) assert.deepEqual(await ana.pide(publicarMundo, proponer("meetup", { [campo]: vacio }), "publish"), { ok: false, error }, `${campo} ${JSON.stringify(vacio)}`);
  }
  assert.deepEqual(await suyos(ana), []);
  const event = await crear(ana, proponer("meetup", { name: "  Meetup\n de \u200bdatos 👩‍💻 ", organizer: "Las\tdel sur", venue: "\u200b" }));
  assert.deepEqual([event.name, event.organizerName, event.venue], ["Meetup de datos 👩‍💻", "Las del sur", null]);
});

test("la hora es la de la ciudad del evento: la zona viaja con el plan, y una que no existe no se cree", async () => {
  const ana = await conCuenta();
  const madrid = await crear(ana, proponer("meetup", { city: "Madrid", timezone: "Europe/Madrid", startsAtLocal: "2027-01-21T19:00" }));
  // El mismo instante, lo escriba como lo escriba cada base.
  assert.deepEqual([madrid.timezone, Date.parse(madrid.startsAt)], ["Europe/Madrid", Date.parse("2027-01-21T19:00:00+01:00")]);
  const { plan, version } = await abrir(madrid);
  assert.deepEqual([plan.timezone, plan.startsAtLocal], ["Europe/Madrid", "2027-01-21T19:00"]);
  // Con el evento ya guardado, la zona es la suya aunque el plan diga otra.
  const { island } = await ana.pide(guardarMundo, madrid.id, version, { ...plan, timezone: "Asia/Tokyo", startsAtLocal: "2027-01-22T19:00" }, false);
  assert.deepEqual([island.plan.timezone, Date.parse((await repo.getEventById(madrid.id)).startsAt)], ["Europe/Madrid", Date.parse("2027-01-22T19:00:00+01:00")]);
  for (const timezone of ["Marte/Olimpo", "x".repeat(65), 7, null]) {
    const event = await crear(ana, proponer("meetup", { timezone, startsAtLocal: "2027-01-21T19:00" }));
    assert.equal(Date.parse(event.startsAt), Date.parse("2027-01-21T19:00:00-04:00"), `${timezone}`);
  }
});

test("un evento que ya terminó no se publica: se guarda, y se pide otra fecha", async () => {
  const ana = await conCuenta();
  const vieja = proponer("meetup", { startsAtLocal: "2026-11-05T19:00" });
  assert.deepEqual(await ana.pide(publicarMundo, vieja, "publish"), { ok: false, error: "date" });
  assert.deepEqual(await suyos(ana), []);
  const event = await crear(ana, vieja);
  const { plan, version } = await abrir(event);
  assert.deepEqual(await ana.pide(guardarMundo, event.id, version, plan, true), { ok: false, error: "date" });
  // La huella sigue siendo la misma: se cambia la fecha ahí mismo y se publica.
  assert.deepEqual(await ana.pide(guardarMundo, event.id, version, { ...plan, startsAtLocal: proponer("meetup").startsAtLocal }, true), { va: `/admin/${event.slug}/publicando` });
});

test("un plan que no salió de la pantalla no crea nada", async () => {
  const inventados = [
    con({ template: "boda" }),
    con({ places: ["food", "food"] }),
    con({ places: ["gate"] }),
    con({ places: ["food", "piscina"] }),
    con({ name: { toString: "x" } }),
    con({ name: "x".repeat(501) }),
    cambiar("food", { meals: ["lunch", "lunch"], dinner: "no" }),
    cambiar("food", { meals: ["lunch"], dinner: "maybe" }),
    cambiar("coffee", { cap: 0 }),
    cambiar("shirts", { for: "everyone", count: -5 }),
    cambiar("shirts", { for: "everyone", count: 1e9 }),
    cambiar("booths", { count: 7 }),
    cambiar("booths", { count: 2.5 }),
    cambiar("raffle", {}),
    cambiar("stage", { roles: ["dj"] }),
    cambiar("vote", { topic: "quién se va" }),
    cambiar("fountain", { perPerson: -1 }),
    cambiar("fountain", { perPerson: Number.POSITIVE_INFINITY }),
    conAspecto({ theme: "volcano" }),
    conAspecto({ accent: "url(//otro.example)" }),
    conAspecto({ emblem: null }),
    conLogo(["data:image/png;base64,AAAA"]),
    ({ options, ...sinOpciones }) => sinOpciones,
    () => null,
    () => "hackaton",
    () => [],
  ];
  const ana = await conCuenta();
  for (const [i, inventar] of inventados.entries()) {
    assert.deepEqual(await ana.pide(publicarMundo, inventar(proponer("meetup")), "publish"), { ok: false, error: "general" }, `caso ${i}`);
  }
  assert.deepEqual(await suyos(ana), []);
});

test("un auspicio que no entra en el tope queda en el monto más parecido de los que sí", async () => {
  const ana = await conCuenta();
  const plan = proponer("hackaton");
  const event = await crear(ana, cambiar("fountain", { perPerson: 2 })(plan));
  assert.equal((await abrir(event)).plan.options.fountain.perPerson, 0.5, "con 200 personas, más de 0,5 pasa los 100");
});

test("cada motivo para no guardar tiene su explicación en los dos idiomas", () => {
  for (const [error, clave] of Object.entries(SAVE_ERRORS)) for (const lang of ["es", "en"]) assert.ok(dictionaries[lang][clave], `${error}, ${lang}`);
});

// ---------- Guardar un borrador ----------

test("cambiar todo en la isla lo cambia todo en el evento, y la pantalla sigue con la isla como quedó", async () => {
  const ana = await conCuenta();
  const event = await crear(ana, proponer("devfest"));
  const abierta = await abrir(event);
  const sinCena = cambiar("food", { meals: ["breakfast"], dinner: "no" })(abierta.plan);
  const datos = { name: "DevFest del sur", city: "Tarija", venue: "", organizer: "GDG Tarija", startsAtLocal: "2027-02-06T08:30" };
  const look = { theme: "orbit", accent: "pink", emblem: "heart", logoUrl: LOGO };
  const nueva = withCapacity({ ...sinCena, ...datos, places: ["food", "vote", "booths"], look }, 80);

  const { ok, island } = await ana.pide(guardarMundo, event.id, abierta.version, nueva, false);
  assert.equal(ok, true);
  assert.deepEqual(island, await abrir(event), "lo que contesta es lo que está guardado");
  assert.notEqual(island.version, abierta.version);
  assert.deepEqual(loQueSeVe(island.plan), loQueSeVe(nueva));
  const despues = await repo.getEventById(event.id);
  assert.deepEqual([despues.name, despues.place, despues.venue, despues.organizerName, despues.capacity], ["DevFest del sur", "Tarija", null, "GDG Tarija", 80]);
  assert.deepEqual([despues.startsAt, despues.endsAt].map((fecha) => new Date(fecha).toISOString()), ["2027-02-06T12:30:00.000Z", "2027-02-06T21:30:00.000Z"], "sigue durando nueve horas");
  assert.deepEqual([despues.slug, despues.description], [event.slug, event.description]);

  // Con la huella nueva se sigue: el logo queda sin volver a mandarlo, y sacarlo lo saca.
  const otra = await ana.pide(guardarMundo, event.id, island.version, { ...island.plan, name: "DevFest Tarija" }, false);
  assert.equal(otra.island.plan.look.logoUrl, island.plan.look.logoUrl);
  const sinLogo = await ana.pide(guardarMundo, event.id, otra.island.version, conLogo(null)(otra.island.plan), false);
  assert.equal(sinLogo.island.plan.look.logoUrl, null);
  const conFecha = { ...sinLogo.island.plan, startsAtLocal: proponer("devfest").startsAtLocal };
  assert.deepEqual(await ana.pide(guardarMundo, event.id, sinLogo.island.version, conFecha, true), { va: `/admin/${event.slug}/publicando` });
});

test("nadie toca la isla de un evento ajeno, ni con su propia cuenta ni con la clave de otro evento", async () => {
  const [ana, beto] = [await conCuenta("Ana"), await conCuenta("Beto")];
  const [event, deBeto] = [await crear(ana, proponer("meetup")), await crear(beto, proponer("taller"))];
  const { plan, version } = await abrir(event);
  const pintada = conAspecto({ accent: "green", logoUrl: LOGO })({ ...plan, name: "Tomado" });
  const conClaveAjena = navegador({ cookies: { [panelCookieName(event.slug)]: panelTicket(deBeto.id, await getOrCreateOrganizerKey(deBeto.id)) } });
  for (const quien of [beto, conClaveAjena, navegador()]) assert.deepEqual(await quien.pide(guardarMundo, event.id, version, pintada, true), { ok: false, error: "sesion" });
  const igual = await abrir(event);
  assert.deepEqual([igual.plan, igual.version], [plan, version], "quedó como estaba");
  assert.deepEqual(await beto.pide(guardarMundo, "no-existe", version, pintada, true), { va: "/admin" });
  assert.deepEqual(await beto.pide(guardarMundo, { id: event.id }, version, pintada, true), { va: "/admin" });

  // Con la clave de este evento, sí: es la que se le pasa a quien ayuda y no tiene cuenta.
  const conClave = navegador({ cookies: { [panelCookieName(event.slug)]: panelTicket(event.id, await getOrCreateOrganizerKey(event.id)) } });
  assert.equal((await conClave.pide(guardarMundo, event.id, version, pintada, false)).ok, true);
});

test("si alguien del equipo guardó en el medio, desde la isla o desde los detalles, no se pisa lo suyo", async () => {
  const ana = await conCuenta();
  const event = await crear(ana, proponer("meetup"));
  const cambios = [
    async ({ plan, version }) => ana.pide(guardarMundo, event.id, version, { ...plan, name: "El nombre de Beto" }, false),
    async ({ plan, version }) => ana.pide(guardarMundo, event.id, version, conAspecto({ accent: "blue" })(plan), false),
    async () => ana.pide(guardarBorrador, await formularioDe(event, { "bnombre.snack": "Salteñas" })),
  ];
  for (const [i, cambio] of cambios.entries()) {
    const abierta = await abrir(event);
    await cambio(abierta);
    const despues = await abrir(event);
    assert.notEqual(despues.version, abierta.version, `cambio ${i}`);
    assert.deepEqual(await ana.pide(guardarMundo, event.id, abierta.version, { ...abierta.plan, name: "Lo pisa" }, false), { ok: false, error: "cambiado" });
    assert.deepEqual(await abrir(event), despues);
  }
  // Mientras se prepara para publicar, el borrador no cambia debajo.
  const { plan, version } = await abrir(event);
  await withPublishTurn(event.id, async () => assert.deepEqual(await ana.pide(guardarMundo, event.id, version, plan, false), { ok: false, error: "publicando" }));
});

test("si dos personas guardan en el mismo instante, a la segunda se le dice la verdad: alguien guardó en el medio", async () => {
  const ana = await conCuenta();
  const event = await crear(ana, proponer("meetup"));
  const { plan, version } = await abrir(event);
  const salidas = await Promise.all(["De Ana", "De Beto"].map((name) => ana.pide(guardarMundo, event.id, version, { ...plan, name }, false)));
  assert.deepEqual(salidas.map(({ ok, error }) => (ok ? "guardado" : error)).sort(), ["cambiado", "guardado"]);
  assert.equal((await repo.getEventById(event.id)).name, salidas.find(({ ok }) => ok).island.plan.name);
});

test("un evento ya publicado no se vuelve a armar: se sigue en su panel", async () => {
  const ana = await conCuenta();
  const event = await crear(ana, proponer("meetup"));
  const { plan, version } = await abrir(event);
  await repo.updateEvent(event.id, { published: true });
  assert.deepEqual(await ana.pide(guardarMundo, event.id, version, { ...plan, name: "Tarde" }, true), { va: `/admin/${event.slug}` });
  assert.equal((await repo.getEventById(event.id)).name, plan.name);
});

test("no se puede cambiar de plantilla, ni guardar la isla de un evento que no salió de una", async () => {
  const ana = await conCuenta();
  const event = await crear(ana, proponer("meetup"));
  const { version } = await abrir(event);
  assert.deepEqual(await ana.pide(guardarMundo, event.id, version, proponer("hackaton"), false), { ok: false, error: "general" });
  await repo.updateEvent(event.id, { template: null });
  assert.equal(await abrir(event), null);
  assert.deepEqual(await ana.pide(guardarMundo, event.id, version, proponer("meetup"), false), { ok: false, error: "general" });
});

// ---------- Lo de antes ----------

/** El formulario de "Todos los detalles" como sale de la pantalla, con lo que se cambia encima. */
async function formularioDe(event, cambios = {}, accion = "guardar") {
  const draft = await readDraft(repo, await repo.getEventById(event.id), "es");
  const form = new FormData();
  form.set("evento_id", event.id);
  form.set("version", await draftVersion(repo, await repo.getEventById(event.id)));
  form.set("accion", accion);
  form.set("direccion", event.slug);
  form.set("termina", draft.endsAtLocal);
  if (draft.raffle) form.set("sorteo", "on");
  if (draft.teamSignup) form.set("equipos", "on");
  if (draft.sponsorPays?.chosen) form.set("auspicio", "on");
  for (const slot of draft.slots) {
    form.set(`nombre.${slot.slot}`, slot.name);
    form.set(`precio.${slot.slot}`, String(slot.price));
    if (slot.included) form.set(`tipo.${slot.slot}`, "on");
    for (const key of slot.benefits) form.set(`trae.${slot.slot}.${key}`, "on");
  }
  for (const benefit of draft.benefits) {
    form.set(`bnombre.${benefit.key}`, benefit.name);
    form.set(`blugar.${benefit.key}`, benefit.place);
    form.set(`bstock.${benefit.key}`, String(benefit.stock ?? ""));
  }
  for (const [campo, valor] of Object.entries(cambios)) form.set(campo, valor);
  return form;
}

test("un borrador de antes se abre como la isla de su plantilla, y guardarla no le cambia nada más", async () => {
  const ana = await conCuenta();
  const event = await createEventFromTemplate(repo, { template: "iwd", lang: "es", startsAtLocal: "2027-03-06T09:00", place: "Oruro", organizerName: "WTM", organizerId: ana.organizer.id });
  assert.equal(await readWorld(event), null);
  const antes = await readDraft(repo, event, "es");
  const { plan, version } = await abrir(event);
  assert.deepEqual(plan.look, { theme: "island", accent: "violet", emblem: "star", logoUrl: null });
  assert.equal((await ana.pide(guardarMundo, event.id, version, plan, false)).ok, true);
  assert.deepEqual(await readDraft(repo, await repo.getEventById(event.id), "es"), antes);
  assert.deepEqual(await repo.getEventById(event.id), event);
});

test("el formulario de siempre crea, vuelve con el error a la vista y sigue a armar, igual que antes", async () => {
  process.env.RUMBO_CREATE_KEY = "la-clave-de-la-casa";
  const campos = { plantilla: "taller", nombre: "Taller de siempre", cuando: "2027-01-16T15:00", ciudad: "Sucre", lugar: "", organiza: "La comunidad", cupo: "40" };
  const form = (cambios) => {
    const f = new FormData();
    for (const [campo, valor] of Object.entries({ ...campos, ...cambios })) f.set(campo, valor);
    return f;
  };
  const nadie = navegador({ ip: "10.0.9.2" });
  for (const clave of ["", "mala"]) {
    const { va } = await nadie.pide(crearBorrador, form({ clave }));
    assert.match(va, /^\/admin\/nuevo\?plantilla=taller&error=clave&nombre=Taller\+de\+siempre/, `con la clave "${clave}"`);
  }
  assert.match((await nadie.pide(crearBorrador, form({ clave: "la-clave-de-la-casa", ciudad: "" }))).va, /error=place/);
  assert.deepEqual(await nadie.pide(crearBorrador, form({ clave: "la-clave-de-la-casa" })), { va: "/admin/taller-de-siempre/armar?detalle=1" });
  assert.deepEqual(await nadie.pide(crearBorrador, form({ plantilla: "boda" })), { va: "/admin/nuevo" });

  process.env.RUMBO_EVENTS_PER_DAY = "1";
  const ana = await conCuenta();
  assert.match((await ana.pide(crearBorrador, form({ nombre: "Con cuenta" }))).va, /\/armar\?detalle=1$/);
  assert.match((await ana.pide(crearBorrador, form({ nombre: "Uno más" }))).va, /error=tope/);
});

test("el formulario de los detalles sigue guardando y publicando, y no toca el aspecto ni lo que solo elige la isla", async () => {
  const ana = await conCuenta();
  const event = await crear(ana, { ...proponer("devfest"), look: { theme: "orbit", accent: "blue", emblem: "spark", logoUrl: LOGO } });
  const antes = await readWorld(event);
  assert.deepEqual(await ana.pide(guardarBorrador, await formularioDe(event, { "nombre.speaker": "Oradoras" })), { va: `/admin/${event.slug}/armar?detalle=1&guardado=1` });
  assert.deepEqual(await readWorld(event), antes);
  assert.equal((await readDraft(repo, event, "es")).slots.find((s) => s.slot === "speaker").name, "Oradoras");
  const { va } = await ana.pide(guardarBorrador, await formularioDe(event, { direccion: "Ñandú" }));
  assert.equal(va, `/admin/${event.slug}/armar?detalle=1&error=direccion-formato&direccion=%C3%91and%C3%BA`);
  assert.deepEqual(await ana.pide(guardarBorrador, await formularioDe(event, {}, "publicar")), { va: `/admin/${event.slug}/publicando` });
  assert.equal(ana.cookies.get(PUBLISH_INTENT_COOKIE).value, event.id);
});

// ---------- Un publicar que quedó a medias ----------

/** Como si publicar hubiera creado ya la puerta y la credencial de quien asiste, y ahí se cortó. */
async function aMedias(event) {
  await chooseGate(event.id);
  const [puerta, pase] = [`CPUERTA${randomUUID()}`, `CPASE${randomUUID()}`];
  await setGateContract(event.id, { contractId: puerta, poolContract: "CPOZO", closesAt: new Date(stationCodesExpireAt(event)).toISOString() });
  const asistente = (await repo.listTicketTypes(event.id)).find((tipo) => tipo.templateSlot === "attendee");
  await repo.updateTicketType(asistente.id, { contractId: pase });
  await noteEventContract(event.id, asistente.id, pase);
  await addGatePass(event.id, pase);
  return { puerta, pase, contrato: async () => (await repo.getTicketType(asistente.id)).contractId };
}

test("con algo ya preparado, cambiar el aspecto no lo toca; otro cupo prepara de nuevo la credencial, y otra fecha también la puerta", async () => {
  const ana = await conCuenta();
  const event = await crear(ana, proponer("hackaton"));
  const listo = await aMedias(await repo.getEventById(event.id));
  const guardar = async (cambio) => {
    const { plan, version } = await abrir(event);
    const salida = await ana.pide(guardarMundo, event.id, version, cambio(plan), false);
    assert.equal(salida.ok, true, JSON.stringify(salida));
  };
  await guardar(conAspecto({ accent: "yellow" }));
  assert.deepEqual([await listo.contrato(), (await getEventGate(event.id)).contractId], [listo.pase, listo.puerta]);

  await guardar((plan) => withCapacity(plan, 150));
  assert.deepEqual([await listo.contrato(), (await getEventGate(event.id)).contractId], [null, listo.puerta], "el cupo va en la credencial, no en la puerta");

  const otraVez = await aMedias(await repo.getEventById(event.id));
  await guardar(con({ startsAtLocal: "2027-03-20T09:00" }));
  const puerta = await getEventGate(event.id);
  assert.deepEqual([await otraVez.contrato(), puerta.contractId, puerta.closesAt, await listGatePasses(event.id)], [null, null, null, []]);
  assert.ok((await abrir(event)).plan.places.includes("fountain"), "el auspicio sigue elegido");
});

test("cambiar cuándo termina en los detalles prepara otra puerta, y el auspicio sigue elegido aunque su casilla no viaje", async () => {
  const ana = await conCuenta();
  const event = await crear(ana, proponer("hackaton"));
  const listo = await aMedias(await repo.getEventById(event.id));
  const guardar = async (cambios) => {
    const form = await formularioDe(event, cambios);
    // Con la puerta ya creada, la pantalla apaga la casilla: el navegador no la manda.
    form.delete("auspicio");
    assert.match((await ana.pide(guardarBorrador, form)).va, /guardado=1/);
  };
  await guardar({ "nombre.judge": "Jurado invitado" });
  assert.deepEqual([(await getEventGate(event.id)).contractId, await listo.contrato()], [listo.puerta, listo.pase], "sin cambiar la fecha no se toca nada");
  const { endsAtLocal } = await readDraft(repo, await repo.getEventById(event.id), "es");
  await guardar({ termina: new Date(Date.parse(`${endsAtLocal}Z`) + 26 * 3_600_000).toISOString().slice(0, 16) });
  assert.deepEqual([(await getEventGate(event.id)).contractId, await listo.contrato()], [null, null]);
  assert.ok((await abrir(event)).plan.places.includes("fountain"));
});

test("un borrador no suelta credenciales preparadas sin fin: después de tres, el cupo queda como está", async () => {
  const ana = await conCuenta();
  const event = await crear(ana, proponer("meetup"));
  const asistente = (await repo.listTicketTypes(event.id)).find((tipo) => tipo.templateSlot === "attendee");
  const cambiarCupo = async (cupo) => {
    const contrato = `C${randomUUID()}`;
    await repo.updateTicketType(asistente.id, { contractId: contrato });
    await noteEventContract(event.id, asistente.id, contrato);
    const { plan, version } = await abrir(event);
    return ana.pide(guardarMundo, event.id, version, withCapacity(plan, cupo), false);
  };
  for (const cupo of [70, 80, 90]) assert.equal((await cambiarCupo(cupo)).ok, true);
  assert.deepEqual(await cambiarCupo(100), { ok: false, error: "preparadas" });
  assert.equal((await repo.getEventById(event.id)).capacity, 90);
});

test("la fuente que ya tiene su puerta no se puede sacar, y la pantalla lo sabe", async () => {
  const ana = await conCuenta();
  const event = await crear(ana, proponer("hackaton"));
  assert.deepEqual((await abrir(event)).fixed, []);
  await aMedias(await repo.getEventById(event.id));
  const { plan, version, fixed } = await abrir(event);
  assert.deepEqual(fixed, ["fountain"]);
  assert.deepEqual(await ana.pide(guardarMundo, event.id, version, { ...plan, places: plan.places.filter((id) => id !== "fountain") }, false), { ok: false, error: "general" });
});

// ---------- Lo que cada servidor puede ----------

test("donde no hay auspicios la isla no ofrece la fuente, y si llega igual no se guarda; la que ya estaba, sigue", async () => {
  const ana = await conCuenta();
  const conFuente = await crear(ana, proponer("hackaton"));
  assert.deepEqual(missingPlaces(), []);
  delete process.env.RUMBO_PRESENCE;
  try {
    assert.deepEqual(missingPlaces(), ["fountain"]);
    const sinFuente = await crear(ana, proponer("hackaton"));
    const { plan, missing } = await abrir(sinFuente);
    assert.deepEqual([missing, plan.places.includes("fountain"), plan.places.includes("vote")], [["fountain"], false, true]);
    const abierta = await abrir(conFuente);
    assert.deepEqual([abierta.missing, abierta.plan.places.includes("fountain")], [[], true]);
    assert.ok((await ana.pide(guardarMundo, conFuente.id, abierta.version, conAspecto({ accent: "pink" })(abierta.plan), false)).island.plan.places.includes("fountain"));
  } finally {
    process.env.RUMBO_PRESENCE = "1";
  }
});
