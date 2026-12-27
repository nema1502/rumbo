// El plan de un evento: lo que propone cada plantilla en la isla, y que lo que se ve en ella es lo que se guarda. La ida
// y la vuelta van por el código de siempre: se crea el evento, se guarda el borrador con el formulario de armar
// (saveDraftForm) y se lo vuelve a leer (readDraft).
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
// Con el auspicio por persona ofrecido, como en producción: si no, la fuente no se puede guardar.
process.env.RUMBO_PRESENCE = "1";
const { getRepo } = await import("../src/server/repo.ts");
const { TEMPLATES, TEMPLATE_IDS, checkTemplateInput, createEventFromTemplate } = await import("../src/server/kit/plantillas.ts");
const { defaultDraft, draftVersion, isoToLocal, readDraft, saveDraft } = await import("../src/server/kit/borrador.ts");
const { saveDraftForm } = await import("../src/server/kit/guardar-borrador.ts");
const { dictionaries, makeT } = await import("../src/i18n/index.ts");
const { PLACES, amountsFor } = await import("../src/world/places.ts");
const { PLACE_IDS } = await import("../src/world/types.ts");
const { NAMES_EACH, TEMPLATE_WORLDS, nameKeys } = await import("../src/world/templates.ts");
const { crewOf } = await import("../src/world/credentials.ts");
const { draftForm, endOf, extrasOf, hourOf, newEventInput, nextDateLike, planFromDraft, proposePlan, suggestedDates, suggestedName, withCapacity } = await import("../src/world/plan.ts");

const repo = getRepo();
const t = makeT("es");
const HOY = new Date("2026-12-27T22:00:00Z");
const OPCIONALES = PLACE_IDS.filter((id) => id !== "gate");

const proponer = (plantilla, extra = {}) => proposePlan(plantilla, { t, city: "La Paz", organizer: "Comunidad de prueba", today: HOY, ...extra });
const conOpciones = (plan, options) => ({ ...plan, options: { ...plan.options, ...options } });

// ---------- Ida y vuelta por la base ----------

async function leer(eventId) {
  const event = await repo.getEventById(eventId);
  return { event, draft: await readDraft(repo, event, "es") };
}

/** Guarda la isla en el borrador, como al tocar Publicar. `antes` es la isla como se abrió, si el evento ya estaba. */
async function guardar(eventId, plan, antes) {
  const { event, draft } = await leer(eventId);
  const guardado = await saveDraftForm(repo, event, draft.template, draftForm(plan, draft, antes), await draftVersion(repo, event), "es");
  assert.equal(guardado.ok, true, JSON.stringify(guardado));
}

async function crear(plan) {
  const event = await createEventFromTemplate(repo, { ...newEventInput(plan), lang: "es" });
  await guardar(event.id, plan);
  return event.id;
}

/** Vuelve a abrir la isla desde lo guardado. `extras` es lo que queda aparte del borrador (event_worlds). */
async function abrir(eventId, extras = null) {
  const { event, draft } = await leer(eventId);
  return planFromDraft({ ...event, startsAtLocal: isoToLocal(event.startsAt, event.timezone) }, draft, extras);
}

/** El plan como se ve: los lugares siempre en el mismo orden, y de cada uno solo lo que la isla muestra. */
function loQueSeVe(plan) {
  const places = PLACE_IDS.filter((id) => plan.places.includes(id));
  const options = Object.fromEntries(Object.entries(plan.options).filter(([id]) => places.includes(id)));
  // Las poleras de quienes ayudan no se cuentan.
  if (options.shirts?.for === "crew") options.shirts = { for: "crew" };
  return { ...plan, places, options };
}

/** Qué se lleva cada credencial del borrador, para comparar antes y después. */
const recibe = (draft) => Object.fromEntries(draft.slots.filter((s) => s.included).map((s) => [s.slot, s.benefits]));

// ---------- Lo que propone cada plantilla ----------

test("cada plantilla propone un evento entero, que se puede crear sin tocar nada, en los dos idiomas", () => {
  for (const id of TEMPLATE_IDS) {
    for (const lang of ["es", "en"]) {
      const plan = proposePlan(id, { t: makeT(lang), city: "Santa Cruz de la Sierra", organizer: "Mi comunidad", today: HOY });
      const { startsAt, capacity, spec } = checkTemplateInput({ ...newEventInput(plan), lang });
      assert.ok(startsAt, id);
      // El cupo, las comidas, quién ayuda y la cena son los de la plantilla.
      assert.equal(capacity, TEMPLATES[id].capacity, id);
      const { stage, food } = plan.options;
      assert.deepEqual(stage.roles.filter((role) => !spec.slots[role].included), [], id);
      assert.deepEqual(food.meals, ["breakfast", "lunch", "snack"].filter((m) => spec.slots.attendee.benefits.some((key) => key.startsWith(m))), id);
      const conCena = Object.values(spec.slots).filter((s) => s.included && s.benefits.some((key) => key.startsWith("dinner")));
      assert.equal(food.dinner, conCena.length === 0 ? "no" : conCena.includes(spec.slots.attendee) ? "everyone" : "crew", id);
    }
    const { places, suggests } = TEMPLATE_WORLDS[id];
    assert.deepEqual([...places, ...suggests].sort(), [...OPCIONALES].sort(), `${id}: cada lugar está puesto o se sugiere, una sola vez`);
  }
  assert.deepEqual(TEMPLATE_IDS.filter((id) => TEMPLATE_WORLDS[id].look.theme === "orbit"), ["build-with-ai", "hackaton"]);
});

test("los nombres sugeridos existen en los dos idiomas, son todos distintos y entran en el largo permitido", () => {
  for (const id of TEMPLATE_IDS) {
    for (const lang of ["es", "en"]) {
      for (const key of nameKeys(id)) assert.ok(dictionaries[lang][key], `${lang} ${key}`);
      const nombres = nameKeys(id).map((_, tiro) => suggestedName(makeT(lang), id, "Tarija", tiro));
      assert.match(nombres[0], /Tarija/);
      assert.equal(nombres.length, NAMES_EACH);
      assert.equal(new Set(nombres).size, NAMES_EACH, `${lang} ${id}`);
      assert.equal(suggestedName(makeT(lang), id, "Tarija", NAMES_EACH), nombres[0], "después del último se empieza de nuevo");
    }
    // Sin ciudad todavía, o con una larguísima, el nombre sigue sirviendo para crear el evento.
    for (const city of ["", "x".repeat(80)]) {
      const plan = { ...proponer(id, { city }), city: "Tarija" };
      assert.ok(checkTemplateInput({ ...newEventInput(plan), lang: "es" }).name.length >= 3, id);
    }
  }
});

test("las fechas sugeridas son tres, seguidas, el mismo día de la semana y con dos semanas por delante", () => {
  for (let dia = 0; dia < 7; dia++) {
    const hoy = new Date(HOY.getTime() + dia * 24 * 3600 * 1000);
    for (const weekday of [0, 4, 6]) {
      const fechas = suggestedDates(weekday, hoy).map((fecha) => new Date(`${fecha}T12:00:00Z`));
      assert.deepEqual(fechas.map((f) => f.getUTCDay()), [weekday, weekday, weekday]);
      const faltan = (fechas[0].getTime() - hoy.getTime()) / (24 * 3600 * 1000);
      assert.ok(faltan > 13 && faltan < 21, `faltan ${faltan} días`);
      assert.deepEqual([fechas[1] - fechas[0], fechas[2] - fechas[1]], [7 * 24 * 3600 * 1000, 7 * 24 * 3600 * 1000]);
    }
  }
  // Un borrador que se retoma cuando su día ya pasó: el mismo día de la semana y a la misma hora, de acá a dos semanas.
  assert.equal(nextDateLike("2026-11-19T19:30", HOY), "2027-01-14T19:30");
  assert.equal(nextDateLike("2026-12-13T10:00", HOY), "2027-01-10T10:00");
  // Un meetup va un jueves a la noche; los demás, un sábado.
  assert.equal(proponer("meetup").startsAtLocal, "2027-01-14T19:00");
  assert.equal(proponer("hackaton").startsAtLocal, "2027-01-16T09:00");
  assert.equal(hourOf({ startsAtLocal: "2027-01-16T19:30" }), 19.5);
});

test("cambiar el cupo respeta lo que se había elegido: el monto más parecido, y una polera por persona si la había", () => {
  for (let cupo = 1; cupo <= 1000; cupo++) {
    const { perPerson } = withCapacity(proponer("devfest"), cupo).options.fountain;
    assert.ok(amountsFor(cupo).includes(perPerson), `${perPerson} no se ofrece con ${cupo} lugares`);
  }
  const taller = proponer("taller");
  assert.equal(withCapacity(taller, 80).options.shirts.count, 80);
  const conPocas = conOpciones(taller, { shirts: { for: "everyone", count: 30 }, fountain: { perPerson: 0.2 } });
  const mas = withCapacity(conPocas, 60);
  assert.equal(mas.options.shirts.count, 30, "alguien puso 30: siguen siendo 30");
  assert.equal(mas.options.fountain.perPerson, 0.25, "de 0,25, 0,5 y 1, el más parecido a 0,2");
  assert.equal(taller.capacity, 40, "el plan de antes no cambia");
});

test("donde no hay auspicios ni votaciones, la isla nace sin la fuente ni el faro", () => {
  assert.deepEqual(proponer("hackaton", { without: ["fountain", "vote"] }).places, ["food", "teams", "coffee", "stage", "raffle"]);
});

// ---------- Lo que se ve es lo que se guarda ----------

test("las seis plantillas, con un toque: lo que se ve en la isla se guarda, y al volver a abrirla está igual", async () => {
  for (const id of TEMPLATE_IDS) {
    const plan = proponer(id);
    const eventId = await crear(plan);
    assert.deepEqual(loQueSeVe(await abrir(eventId, extrasOf(plan))), loQueSeVe(plan), id);
    // La isla no toca los nombres, ni las mesas, ni cuándo termina: quedan los que propuso la plantilla.
    const { event, draft } = await leer(eventId);
    const propuesto = defaultDraft(TEMPLATES[id], "es");
    for (const s of draft.slots) assert.equal(s.name, propuesto.slots[s.slot].name, id);
    for (const b of draft.benefits) assert.deepEqual([b.name, b.place], [propuesto.benefits[b.key].name, propuesto.benefits[b.key].place], id);
    assert.equal(Date.parse(event.endsAt) - Date.parse(event.startsAt), ((TEMPLATES[id].days - 1) * 24 + TEMPLATES[id].hours) * 3600 * 1000, id);
  }
});

/** Números al azar, siempre los mismos (mulberry32): si una combinación falla, vuelve a fallar. */
function azarCon(semilla) {
  let estado = semilla;
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let n = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Una isla cualquiera de las que se pueden armar: se tocan al azar las fichas de cada lugar (places.ts). */
function islaAlAzar(plan, azar) {
  const uno = (lista) => lista[Math.floor(azar() * lista.length)];
  const tocar = (options, choice) => {
    if (choice.kind === "one") return uno(choice.chips).tap(options);
    if (choice.kind === "amount") return choice.write(options, uno(amountsFor(plan.capacity)));
    if (choice.kind === "count") return choice.write(options, choice.min + choice.step * Math.floor((azar() * (choice.max - choice.min)) / choice.step));
    const tocadas = choice.chips.filter(() => azar() < 0.5).reduce((o, chip) => chip.tap(o), options);
    // La pantalla no deja un lugar sin nada elegido.
    return choice.chips.some((chip) => chip.isOn(tocadas)) ? tocadas : uno(choice.chips).tap(tocadas);
  };
  const options = Object.values(PLACES).flatMap((place) => place.choices).reduce(tocar, plan.options);
  return { ...plan, places: OPCIONALES.filter(() => azar() < 0.5), options };
}

/** Si algo es para quienes ayudan y no quedó nadie, se guarda la organización: la isla se abre con ella en el escenario. */
function conSuGente(plan) {
  const roles = crewOf(plan);
  return roles.length === 0 ? plan : { ...conOpciones(plan, { stage: { roles } }), places: [...plan.places, "stage"] };
}

test("sesenta islas al azar: cada una se guarda y se abre igual, y pasa a cualquier otra sin que le quede nada de antes", async () => {
  const azar = azarCon(20261229);
  for (let i = 0; i < 30; i++) {
    const cupo = [30, 60, 120, 200, 300][i % 5];
    const base = withCapacity(proponer(TEMPLATE_IDS[i % TEMPLATE_IDS.length]), cupo);
    const primera = islaAlAzar(base, azar);
    const eventId = await crear(primera);
    const abierta = await abrir(eventId, extrasOf(primera));
    assert.deepEqual(loQueSeVe(abierta), loQueSeVe(conSuGente(primera)), `isla ${i}, recién creada: ${JSON.stringify(primera)}`);

    const segunda = islaAlAzar(abierta, azar);
    await guardar(eventId, segunda, abierta);
    const otraVez = await abrir(eventId, extrasOf(segunda));
    assert.deepEqual(loQueSeVe(otraVez), loQueSeVe(conSuGente(segunda)), `isla ${i}, cambiada: ${JSON.stringify([primera, segunda])}`);
  }
});

test("en la hackatón cada comida va los dos días, y la cena para quienes ayudan no le llega a quien asiste", async () => {
  const plan = conOpciones(proponer("hackaton"), { food: { meals: ["lunch"], dinner: "crew" } });
  const { draft } = await leer(await crear(plan));
  const { attendee, judge, sponsor } = recibe(draft);
  assert.deepEqual(attendee, ["lunch-1", "lunch-2", "sponsorCoffee"]);
  assert.deepEqual(judge, ["lunch-1", "dinner-1", "lunch-2", "dinner-2"]);
  assert.deepEqual(sponsor, ["lunch-1", "lunch-2", "sponsorCoffee"], "quien auspicia come lo mismo que quien asiste");
});

test("unas poleras para quienes ayudan, sin nadie en el escenario, le llegan a la organización", async () => {
  const plan = { ...conOpciones(proponer("meetup"), { shirts: { for: "crew", count: 60 } }), places: ["shirts"] };
  assert.deepEqual(crewOf(plan), ["organizer"]);
  assert.deepEqual(crewOf({ ...plan, places: [] }), []);
  const { draft } = await leer(await crear(plan));
  assert.deepEqual(recibe(draft), { attendee: [], organizer: ["staffMerch"] });
});

// ---------- La isla y los detalles no se pisan ----------

/** Un DevFest afinado en "Todos los detalles": cosas que la isla no muestra. */
async function conDetalles() {
  const event = await createEventFromTemplate(repo, { ...newEventInput(proponer("devfest")), lang: "es" });
  const input = defaultDraft(TEMPLATES.devfest, "es");
  input.slots.mentor.benefits = ["snack", "dinner"];
  input.slots.volunteer.name = "Equipo de apoyo";
  Object.assign(input.slots.attendeePaid, { included: true, price: 12.5 });
  input.benefits.lunch = { name: "Almuerzo del sábado", place: "Patio", stock: 250 };
  input.benefits.merch.stock = 35;
  await saveDraft(repo, event, input, "es");
  return event.id;
}

test("lo que se afinó en los detalles sigue ahí después de cambiar otra cosa en la isla", async () => {
  const eventId = await conDetalles();
  const { draft: antes } = await leer(eventId);
  const abierta = await abrir(eventId);
  assert.deepEqual(abierta.places, ["food", "coffee", "shirts", "raffle", "stage"], "sin stands ni votación: nadie los eligió");
  assert.deepEqual(abierta.look, { theme: "island", accent: "green", emblem: "megaphone", logoUrl: null }, "se ve como su plantilla");

  await guardar(eventId, conOpciones(abierta, { raffle: { prizes: 5 } }), abierta);
  const { draft: despues } = await leer(eventId);
  assert.deepEqual(despues.slots, antes.slots, "las credenciales quedan iguales: nombres, precio y lo que trae cada una");
  assert.deepEqual(despues.benefits.filter((b) => b.key !== "prize"), antes.benefits.filter((b) => b.key !== "prize"));
  assert.equal(despues.benefits.find((b) => b.key === "prize").stock, 5);
});

test("al cambiar un lugar cambia solo eso: el desayuno se suma, y la mentoría sigue sin almuerzo", async () => {
  const eventId = await conDetalles();
  const abierta = await abrir(eventId);
  await guardar(eventId, conOpciones(abierta, { food: { meals: ["breakfast", "lunch", "snack"], dinner: "no" } }), abierta);
  const { attendee, attendeePaid, mentor, speaker, volunteer } = recibe((await leer(eventId)).draft);
  assert.deepEqual(attendee, ["breakfast", "lunch", "snack", "sponsorCoffee"]);
  assert.deepEqual(attendeePaid, ["breakfast", "lunch", "snack", "merch", "sponsorCoffee"], "la entrada paga sigue con su polera");
  assert.deepEqual(mentor, ["breakfast", "snack"], "sin almuerzo, como en los detalles, y ya sin cena");
  assert.deepEqual(speaker, ["breakfast", "lunch", "snack", "merch"]);
  assert.deepEqual(volunteer, ["breakfast", "lunch", "snack", "staffMerch"]);
});

test("sacar un lugar de la isla lo saca de todas las credenciales, también de la entrada paga", async () => {
  const eventId = await conDetalles();
  const abierta = await abrir(eventId);
  await guardar(eventId, { ...abierta, places: abierta.places.filter((id) => id !== "shirts") }, abierta);
  const { draft } = await leer(eventId);
  assert.ok(!Object.values(recibe(draft)).flat().some((key) => key === "merch" || key === "staffMerch"));
  assert.ok(!(await abrir(eventId)).places.includes("shirts"));
});

test("una credencial que se suma recibe lo que hay en la isla, no lo que proponía la plantilla", async () => {
  const eventId = await crear(conOpciones(proponer("meetup"), { food: { meals: ["breakfast"], dinner: "no" } }));
  const abierta = await abrir(eventId);
  await guardar(eventId, conOpciones(abierta, { stage: { roles: [...abierta.options.stage.roles, "judge"] } }), abierta);
  assert.deepEqual(recibe((await leer(eventId)).draft).judge, ["breakfast"], "el refrigerio del meetup ya no está");
});

test("si se corre la fecha, el final se corre lo mismo", async () => {
  const { draft } = await leer(await crear(proponer("hackaton")));
  const abierta = { ...proponer("hackaton"), startsAtLocal: "2027-01-16T09:00" };
  assert.equal(draft.endsAtLocal, "2027-01-17T15:00");
  assert.equal(endOf(abierta, draft, abierta), "2027-01-17T15:00");
  assert.equal(endOf({ ...abierta, startsAtLocal: "2027-01-30T10:30" }, draft, abierta), "2027-01-31T16:30");
  assert.equal(endOf({ ...abierta, startsAtLocal: "2027-02-06T09:00" }, { ...draft, endsAtLocal: "" }, abierta), "", "si no tenía final, sigue sin final");
});
