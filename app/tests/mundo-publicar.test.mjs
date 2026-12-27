// Lo que la isla deja elegido y pasa recién al publicar: los stands se crean solos, tantos como se eligieron y una sola vez;
// la votación y el auspicio quedan puestos en el panel, sin abrir ni depositar nada. Sin red: los contratos son de mentira.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { entornoDePrueba, pedido } from "./lib/entorno.mjs";
import { navegador } from "./lib/navegador-falso.mjs";

entornoDePrueba();
process.env.RUMBO_EVENTS_PER_DAY = "100";
const { getRepo } = await import("../src/server/repo.ts");
const { createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const { getOrCreateOrganizerKey, listStationCodes } = await import("../src/server/panel.ts");
const { createStand, deleteStand, listStands } = await import("../src/server/stands.ts");
const { eventBallots, QUESTION_MAX, OPTION_MAX } = await import("../src/server/voto/votacion.ts");
const { publishDraft } = await import("../src/server/mcp/herramientas.ts");
const { eventWorld } = await import("../src/server/world/event-world.ts");
const { panelProposal } = await import("../src/server/world/after-publish.ts");
const { openIsland } = await import("../src/server/world/drafts.ts");
const { makeT } = await import("../src/i18n/index.ts");
const { propuestaDe } = await import("../src/components/voto/propuesta.ts");
const { proposePlan, withCapacity } = await import("../src/world/plan.ts");
const { publicarMundo } = await import("../src/app/admin/nuevo/actions.ts");
const { guardarMundo } = await import("../src/app/admin/[slug]/armar/actions.ts");
const { POST: publicarRuta } = await import("../src/app/api/admin/[slug]/publicar/route.ts");

const repo = getRepo();
const t = makeT("es");
const desplegador = { deploy: async () => `C${randomUUID()}`, allow: async () => ({ ok: true }) };
globalThis.__rumboProvisioner = desplegador;

const PEDIDO = { t, city: "La Paz", organizer: "La comunidad", today: new Date() };
const proponer = (plantilla) => proposePlan(plantilla, { ...PEDIDO, without: ["fountain"] });
const conStands = (plan, count) => ({ ...plan, places: [...new Set([...plan.places, "booths"])], options: { ...plan.options, booths: { count } } });

/** Crea el evento desde la isla, y con qué navegador se sigue. */
async function crear(plan) {
  const quien = navegador();
  const { va } = await quien.pide(publicarMundo, plan, "publish");
  return { quien, event: await repo.getEventBySlug(va.split("/")[2]) };
}

/** Un paso de publicar, como lo pide la pantalla. */
async function paso(event, lang = "es") {
  const url = `http://localhost/api/admin/${event.slug}/publicar?k=${await getOrCreateOrganizerKey(event.id)}&lang=${lang}`;
  const res = await publicarRuta(await pedido(url), { params: Promise.resolve({ slug: event.slug }) });
  return { status: res.status, ...(await res.json()) };
}
async function publicar(event, lang) {
  for (;;) {
    const avance = await paso(event, lang);
    assert.equal(avance.status, 200);
    if (avance.published && avance.done === avance.total) return;
  }
}
const nombres = async (event) => (await listStands(event.id)).map((stand) => stand.name);

test("los stands aparecen apenas el evento abre, tantos como en la isla y cada uno con su código", async () => {
  const { event } = await crear(conStands(proponer("devfest"), 5));
  assert.deepEqual(await nombres(event), [], "un borrador todavía no los tiene");
  assert.equal((await paso(event)).published, true);
  assert.deepEqual(await nombres(event), [1, 2, 3, 4, 5].map((n) => `Auspiciante ${n}`));
  const codigos = (await listStationCodes(event.id)).filter((codigo) => codigo.kind === "stand");
  assert.equal(new Set(codigos.map((codigo) => codigo.standId)).size, 5);
  assert.deepEqual((await eventWorld(event)).options.booths, { count: 5 });
});

test("se crean una sola vez: el que se saca no vuelve, y dos pestañas publicando no los repiten", async () => {
  const { event } = await crear(conStands(proponer("meetup"), 3));
  while (!(await paso(event)).published);
  await deleteStand((await listStands(event.id))[1].id);
  await publicar(event);
  assert.deepEqual(await nombres(event), ["Auspiciante 1", "Auspiciante 3"]);

  const { event: otro } = await crear(conStands(proponer("meetup"), 4));
  while (!(await repo.getEventById(otro.id)).published) await Promise.all([paso(otro), paso(otro), paso(otro)]);
  assert.equal((await nombres(otro)).length, 4);
});

test("los que ya se habían sumado cuentan, y los que faltan llevan el número que sigue, en el idioma de quien publica", async () => {
  const { event } = await crear(conStands(proponer("taller"), 3));
  await createStand(event, { name: "Acme" });
  await publicar(event, "en");
  assert.deepEqual(await nombres(event), ["Acme", "Sponsor 2", "Sponsor 3"]);

  const { event: conDeMas } = await crear(conStands(proponer("taller"), 2));
  for (const name of ["Uno", "Dos", "Tres"]) await createStand(conDeMas, { name });
  await publicar(conDeMas);
  assert.deepEqual(await nombres(conDeMas), ["Uno", "Dos", "Tres"]);
});

test("un evento sin stands en la isla, o que nadie armó como isla, se publica sin ninguno", async () => {
  const { event } = await crear(proponer("meetup"));
  const deAntes = await createEventFromTemplate(repo, { template: "devfest", lang: "es", startsAtLocal: "2027-01-16T09:00", place: "La Paz", organizerName: "La comunidad" });
  for (const uno of [event, deAntes]) {
    await publicar(uno);
    assert.deepEqual(await nombres(uno), []);
    assert.ok(!(await eventWorld(uno)).places.includes("booths"));
  }
});

test("publicar desde un asistente (MCP) también los crea", async () => {
  const { event } = await crear(conStands(proponer("devfest"), 2));
  const asistente = { repo, lang: "es", origin: null, organizerKey: await getOrCreateOrganizerKey(event.id), createKey: null, provisioner: desplegador };
  await publishDraft(asistente, { event: event.slug });
  assert.deepEqual(await nombres(event), ["Auspiciante 1", "Auspiciante 2"]);
});

test("la votación y el auspicio quedan puestos en el panel, y nada se abre solo", async () => {
  process.env.RUMBO_PRESENCE = "1";
  try {
    const { event } = await crear(proposePlan("hackaton", PEDIDO));
    assert.deepEqual(await panelProposal(event), { topic: "project", sponsor: { perPerson: 0.5, maxPeople: 200 } });
    assert.deepEqual(await eventBallots(event.id), []);
    // Si el evento se agranda, el monto elegido alcanza para menos gente: nunca se propone más que el tope de 100.
    assert.deepEqual((await panelProposal(await repo.updateEvent(event.id, { capacity: 1000 }))).sponsor, { perPerson: 0.5, maxPeople: 200 });
    assert.deepEqual((await panelProposal(await repo.updateEvent(event.id, { capacity: 30 }))).sponsor, { perPerson: 0.5, maxPeople: 30 });
  } finally {
    delete process.env.RUMBO_PRESENCE;
  }
});

test("sin votación ni fuente en la isla, el panel es el de siempre; sacarlas de un borrador también las saca de ahí", async () => {
  const deAntes = await createEventFromTemplate(repo, { template: "hackaton", lang: "es", startsAtLocal: "2027-01-16T09:00", place: "La Paz", organizerName: "La comunidad" });
  assert.deepEqual(await panelProposal(deAntes), { topic: null, sponsor: null });
  const { quien, event } = await crear(proponer("hackaton"));
  assert.equal((await panelProposal(event)).topic, "project");
  const { plan, version } = await openIsland(repo, event, "es");
  assert.equal((await quien.pide(guardarMundo, event.id, version, { ...plan, places: plan.places.filter((id) => id !== "vote") }, false)).ok, true);
  assert.equal((await panelProposal(event)).topic, null);
});

test("cada votación propuesta se puede abrir como viene, en los dos idiomas; la de proyectos toma los equipos que haya", () => {
  for (const lang of ["es", "en"]) {
    for (const tema of ["project", "talk", "topic"]) {
      const { pregunta, opciones } = propuestaDe(tema, ["Agua clara", "Micro a tiempo"], makeT(lang));
      assert.ok(pregunta.endsWith("?") && pregunta.length <= QUESTION_MAX, pregunta);
      assert.ok(opciones.length >= 2 && new Set(opciones).size === opciones.length, opciones.join());
      for (const opcion of opciones) assert.ok(opcion.length <= OPTION_MAX && !opcion.startsWith("mundo."), opcion);
    }
  }
  assert.deepEqual(propuestaDe("project", ["Agua clara"], t).opciones, ["Agua clara"]);
});

test("agrandar el evento en la isla deja el auspicio en un monto que alcanza para todo el cupo", async () => {
  process.env.RUMBO_PRESENCE = "1";
  try {
    const { event } = await crear(withCapacity(proposePlan("hackaton", PEDIDO), 300));
    const { sponsor } = await panelProposal(event);
    assert.deepEqual(sponsor, { perPerson: 0.25, maxPeople: 300 });
  } finally {
    delete process.env.RUMBO_PRESENCE;
  }
});

test("un borrador que se retoma después de su día no abre la inscripción de algo que ya terminó", async () => {
  const { event } = await crear({ ...proponer("meetup"), name: "Meetup de noviembre" });
  await repo.updateEvent(event.id, { startsAt: "2026-11-05T19:00:00-04:00", endsAt: "2026-11-05T22:00:00-04:00" });
  assert.deepEqual(await paso(event), { status: 422, error: "past_date" });
  const despues = await repo.getEventById(event.id);
  assert.deepEqual([despues.published, (await repo.listTicketTypes(event.id)).some((type) => type.contractId)], [false, false]);
});
