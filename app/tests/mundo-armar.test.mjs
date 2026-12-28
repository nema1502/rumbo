// Lo que decide la pantalla de armar: qué pasa al tocar un lugar, qué tira el dado, qué se sugiere, qué se deshace, qué sigue a
// la ciudad y al cupo, qué se pide si algo falta, qué dice la credencial de muestra y qué recuerda la pestaña.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { dictionaries, makeT } = await import("../src/i18n/index.ts");
const { emWidth } = await import("../src/lib/em-width.ts");
const { TEMPLATE_IDS } = await import("../src/lib/plantillas.ts");
const { MAX_CAPACITY, checkTemplateInput } = await import("../src/server/kit/plantillas.ts");
const { safeReturnPath } = await import("../src/server/panel-sesion.ts");
const { SAVE_ERRORS } = await import("../src/world/saving.ts");
const { PLACES, amountsFor } = await import("../src/world/places.ts");
const { newEventInput, proposePlan } = await import("../src/world/plan.ts");
const { TEMPLATE_WORLDS } = await import("../src/world/templates.ts");
const { newIslandHref, signInHref, templateIn } = await import("../src/components/world/build/address.ts");
const { citiesFor, zoneOf } = await import("../src/components/world/build/cities.ts");
const { helpersNeeded, sponsorForecast } = await import("../src/components/world/build/estimates.ts");
const { attendeeName, passLines } = await import("../src/components/world/build/pass.ts");
const { CAPACITY_RANGE, CAPACITY_STOPS, inLanguage, nearestStop, nextSuggestion, openBuild, reduceBuild, stepped } = await import("../src/components/world/build/state.ts");
const { problemOf, quotaText } = await import("../src/components/world/build/saving.ts");
const { forgetPlan, newEventSlot, recallPlan, rememberPlan } = await import("../src/components/world/build/tab-memory.ts");
const { clock, endSentence, shortDay } = await import("../src/components/world/build/when.ts");

const t = makeT("es");
const REGLAS = { t, without: [], fixed: [], zoneFor: () => "America/La_Paz" };
const proponer = (plantilla, extra = {}) => proposePlan(plantilla, { t, city: "La Paz", organizer: "Mi comunidad", today: new Date("2026-12-27T22:00:00Z"), ...extra });

/** Toca una cosa atrás de la otra, como en la pantalla. */
const jugar = (state, acciones, reglas = REGLAS) => acciones.reduce((antes, accion) => reduceBuild(antes, accion, reglas), state);
const abrir = (plantilla, extra) => openBuild(proponer(plantilla, extra));

// ---------- Poner, abrir y sacar ----------

test("tocar un lugar que falta lo pone; tocar uno que está abre su ficha, y otra vez la cierra", () => {
  const conStands = jugar(abrir("hackaton"), [{ type: "tapPlace", id: "booths" }]);
  assert.equal(conStands.plan.places.at(-1), "booths");
  assert.equal(conStands.card, null, "ponerlo no abre nada: ya viene elegido");
  const abierta = jugar(conStands, [{ type: "tapPlace", id: "booths" }]);
  assert.equal(abierta.card, "booths");
  assert.deepEqual(abierta.plan, conStands.plan);
  assert.equal(jugar(abierta, [{ type: "tapPlace", id: "booths" }]).card, null);
});

test("la puerta está siempre: tocarla abre su ficha y no se la puede sacar", () => {
  assert.equal(jugar(abrir("meetup"), [{ type: "tapPlace", id: "gate" }]).card, "gate");
  const estado = abrir("meetup");
  assert.equal(jugar(estado, [{ type: "removePlace", id: "gate" }]), estado);
});

test("sacar un lugar se puede deshacer, y vuelve a su sitio con lo que se había elegido", () => {
  const cinco = jugar(abrir("hackaton"), [{ type: "setOptions", place: "raffle", options: { ...proponer("hackaton").options, raffle: { prizes: 5 } } }]);
  const sin = jugar(cinco, [{ type: "openCard", card: "coffee" }, { type: "removePlace", id: "coffee" }]);
  assert.equal(sin.plan.places.includes("coffee"), false);
  assert.equal(sin.card, null);
  assert.equal(sin.notice.kind, "removed");
  assert.deepEqual(jugar(sin, [{ type: "undo" }]).plan, cinco.plan);
});

test("después de otro cambio ya no se deshace: volver atrás borraría lo nuevo", () => {
  const estado = jugar(abrir("hackaton"), [{ type: "removePlace", id: "coffee" }, { type: "setCapacity", capacity: 120 }, { type: "undo" }]);
  assert.equal(estado.plan.places.includes("coffee"), false);
  assert.equal(estado.plan.capacity, 120);
});

test("la fuente de un evento que ya se empezó a publicar se queda", () => {
  const estado = abrir("hackaton");
  assert.equal(jugar(estado, [{ type: "removePlace", id: "fountain" }], { ...REGLAS, fixed: ["fountain"] }), estado);
});

test("poner dos lugares que se ayudan lo cuenta una vez, y poner cualquier otro solo lo avisa", () => {
  const sinEquipos = jugar(abrir("hackaton"), [{ type: "removePlace", id: "teams" }]);
  assert.deepEqual(jugar(sinEquipos, [{ type: "tapPlace", id: "teams" }]).notice, { kind: "placed", place: "teams", pair: "voteTeams" });
  assert.deepEqual(jugar(abrir("meetup"), [{ type: "tapPlace", id: "teams" }]).notice, { kind: "placed", place: "teams", pair: null });
  assert.equal(jugar(abrir("meetup"), [{ type: "tapPlace", id: "fountain" }]).notice.pair, "fountainGate");
});

test("un lugar no se queda vacío: la última comida y la última credencial no se destildan", () => {
  const meetup = abrir("meetup");
  const { options } = meetup.plan;
  const sinNada = jugar(meetup, [{ type: "setOptions", place: "food", options: { ...options, food: { meals: [], dinner: "no" } } }]);
  assert.deepEqual(sinNada.plan, meetup.plan);
  assert.deepEqual(sinNada.notice, { kind: "needsOne", place: "food" });
  assert.equal(jugar(meetup, [{ type: "setOptions", place: "stage", options: { ...options, stage: { roles: [] } } }]).notice.kind, "needsOne");
  // Con cena alcanza: un meetup a la noche puede dar solo eso.
  const soloCena = jugar(meetup, [{ type: "setOptions", place: "food", options: { ...options, food: { meals: [], dinner: "everyone" } } }]);
  assert.deepEqual(soloCena.plan.options.food, { meals: [], dinner: "everyone" });
});

// ---------- Lo que se sugiere ----------

test("la brújula sugiere en el orden de cada plantilla y se calla cuando ya no hay qué sumar", () => {
  for (const id of TEMPLATE_IDS) {
    let estado = abrir(id);
    for (const lugar of TEMPLATE_WORLDS[id].suggests) {
      assert.equal(nextSuggestion(estado, REGLAS), lugar, id);
      estado = jugar(estado, [{ type: "tapPlace", id: lugar }]);
    }
    assert.equal(nextSuggestion(estado, REGLAS), null, id);
  }
});

test("lo que la persona sacó no se le vuelve a sugerir, ni lo que el servidor no puede cumplir", () => {
  const estado = jugar(abrir("meetup"), [{ type: "tapPlace", id: "vote" }, { type: "removePlace", id: "vote" }]);
  assert.equal(nextSuggestion(estado, REGLAS), "fountain");
  assert.equal(nextSuggestion(estado, { without: ["fountain"] }), "booths");
});

// ---------- El nombre, la ciudad y el cupo ----------

test("el nombre sugerido sigue a la ciudad; el que se escribió queda como está", () => {
  assert.equal(jugar(abrir("meetup"), [{ type: "setCity", city: "Tarija" }]).plan.name, "Meetup Tarija");
  const propio = jugar(abrir("meetup"), [{ type: "write", change: { name: "Jueves de datos" } }, { type: "setCity", city: "Tarija" }]);
  assert.equal(propio.plan.name, "Jueves de datos");
  assert.equal(propio.plan.city, "Tarija");
});

test("al cambiar de idioma, el nombre sugerido cambia con él y el propio no", () => {
  const tirado = { ...abrir("meetup").plan, name: "Noche de comunidad" };
  assert.equal(inLanguage(tirado, "en").name, "Community night");
  assert.equal(inLanguage(inLanguage(tirado, "en"), "es").name, tirado.name);
  const propio = { ...tirado, name: "Jueves de datos" };
  assert.equal(inLanguage(propio, "en"), propio);
});

test("la hora del evento es la de su ciudad: Bogotá no usa la de Santa Cruz, esté donde esté quien arma", () => {
  const zoneFor = (city) => zoneOf(city, "America/Bogota");
  assert.equal(jugar(abrir("meetup"), [{ type: "setCity", city: "Bogotá" }], { ...REGLAS, zoneFor }).plan.timezone, "America/Bogota");
  assert.equal(jugar(abrir("meetup"), [{ type: "setCity", city: " potosi" }], { ...REGLAS, zoneFor }).plan.timezone, "America/La_Paz");
  // La zona de un evento que ya está guardado no cambia.
  const guardado = openBuild({ ...proponer("meetup"), timezone: "America/Lima" });
  assert.equal(jugar(guardado, [{ type: "setCity", city: "Tarija" }], { ...REGLAS, zoneFor: null }).plan.timezone, "America/Lima");
});

test("el dado tira la isla entera: siempre cambian el nombre, el color y la bandera, y se puede volver atrás", () => {
  for (const suerte of [0, 0.34, 0.5, 0.999]) {
    const antes = abrir("hackaton");
    const despues = jugar(antes, [{ type: "roll", luck: { name: suerte, theme: suerte, accent: suerte, emblem: suerte } }]);
    for (const cosa of ["accent", "emblem"]) assert.notEqual(despues.plan.look[cosa], antes.plan.look[cosa], `${cosa} con ${suerte}`);
    assert.notEqual(despues.plan.name, antes.plan.name, `el nombre con ${suerte}`);
    assert.equal(despues.plan.look.theme === antes.plan.look.theme, suerte >= 1 / 3, "el mundo cambia una vez de cada tres");
    assert.deepEqual([despues.plan.places, despues.plan.options, despues.plan.capacity], [antes.plan.places, antes.plan.options, antes.plan.capacity]);
    assert.deepEqual(jugar(despues, [{ type: "undo" }]).plan, antes.plan);
  }
});

test("el dado no pisa lo que es de la persona: ni el nombre que escribió, ni su logo", () => {
  const logo = "data:image/webp;base64,AAAA";
  const propio = jugar(abrir("meetup"), [{ type: "write", change: { name: "Jueves de datos" } }, { type: "setLook", look: { logoUrl: logo } }]);
  const tirado = jugar(propio, [{ type: "roll", luck: { name: 0.5, theme: 0.9, accent: 0.5, emblem: 0.5 } }]);
  assert.deepEqual([tirado.plan.name, tirado.plan.look.logoUrl], ["Jueves de datos", logo]);
  assert.notEqual(tirado.plan.look.accent, propio.plan.look.accent);
  // Con el nombre borrado sí sale uno: es lo que hace falta para publicar.
  const sinNombre = jugar(abrir("meetup"), [{ type: "write", change: { name: " " } }, { type: "roll", luck: { name: 0, theme: 0.9, accent: 0, emblem: 0 } }]);
  assert.equal(sinNombre.plan.name, "Meetup La Paz");
});

test("más y menos caen en números redondos y no se pasan", () => {
  assert.equal(stepped(200, CAPACITY_RANGE, 1), 210);
  assert.equal(stepped(45, CAPACITY_RANGE, 1), 50);
  assert.equal(stepped(45, CAPACITY_RANGE, -1), 40);
  assert.equal(stepped(10, CAPACITY_RANGE, -1), 10);
  assert.equal(stepped(CAPACITY_RANGE.max, CAPACITY_RANGE, 1), CAPACITY_RANGE.max);
  // Quinientas poleras vinieron con el cupo: más ya no, pero menos sí.
  assert.equal(stepped(500, { min: 10, max: 300, step: 10 }, 1), 500);
  assert.equal(stepped(500, { min: 10, max: 300, step: 10 }, -1), 490);
});

test("la barra del cupo va de punta a punta, siempre para arriba, y cae en la parada más cercana", () => {
  assert.deepEqual([CAPACITY_STOPS[0], CAPACITY_STOPS.at(-1)], [CAPACITY_RANGE.min, CAPACITY_RANGE.max]);
  assert.deepEqual(CAPACITY_STOPS, [...new Set(CAPACITY_STOPS)].sort((a, b) => a - b));
  for (const [cupo, parada] of [[10, 10], [47, 50], [200, 200], [309, 300], [333, 350], [1000, 1000], [2500, 1000]]) {
    assert.equal(CAPACITY_STOPS[nearestStop(cupo)], parada, `${cupo}`);
  }
});

test("los cupos que se ofrecen los acepta el servidor, y el auspicio entra en el tope con todos", () => {
  assert.equal(CAPACITY_RANGE.max, MAX_CAPACITY);
  for (const capacity of CAPACITY_STOPS) {
    const { plan } = jugar(abrir("hackaton"), [{ type: "setCapacity", capacity }]);
    assert.equal(checkTemplateInput({ ...newEventInput(plan), lang: "es" }).capacity, capacity);
    assert.ok(amountsFor(capacity).includes(plan.options.fountain.perPerson), `${capacity}`);
  }
});

// ---------- Lo que frena una publicación ----------

test("pedir lo que falta abre la ficha donde se completa", () => {
  const pedir = (field) => jugar(abrir("meetup"), [{ type: "askFor", field }]);
  assert.equal(pedir("organizer").card, "gate");
  assert.equal(pedir("city").card, "where");
  assert.equal(pedir("name").card, null, "el nombre está siempre a la vista");
  assert.equal(pedir("date").card, "when");
  // Un borrador que se abre con la fecha pasada ya viene con la ficha del día abierta.
  assert.equal(openBuild(proponer("meetup"), { kind: "missing", field: "date" }).card, "when");
  assert.deepEqual(pedir("city").notice, { kind: "missing", field: "city" });
});

test("lo que contesta el servidor se explica en palabras; el tope dice además cuándo se libera", () => {
  for (const [error, clave] of Object.entries(SAVE_ERRORS)) assert.deepEqual(problemOf(t, { error }), { error, text: dictionaries.es[clave] }, error);
  const HORA = 3600_000;
  assert.equal(quotaText(t, { ok: false, reason: "quota", limit: 3, freesInMs: 5.2 * HORA }), "Ya creaste 3 eventos en las últimas veinticuatro horas, el máximo por cuenta. Vas a poder crear otro en unas 6 horas.");
  assert.match(quotaText(t, { ok: false, reason: "quota", limit: 1, freesInMs: HORA / 2 }), /^Ya creaste un evento .* menos de una hora\.$/);
  assert.match(quotaText(t, { ok: false, reason: "ip", freesInMs: HORA }), /^Desde esta conexión/);
  assert.match(quotaText(t, { ok: false, reason: "global", freesInMs: HORA }), /^Hoy ya se crearon en Rumbo/);
});

test("para entrar con la cuenta se vuelve a la misma isla, y la dirección dice de qué tipo es", () => {
  for (const id of TEMPLATE_IDS) {
    const vuelta = new URLSearchParams(signInHref(newIslandHref(id)).split("?")[1]).get("volver");
    assert.equal(safeReturnPath(vuelta), vuelta, id);
    assert.equal(templateIn(new URL(vuelta, "http://rumbo.test").search), id);
  }
  assert.equal(templateIn("?plantilla=otra"), null);
  assert.equal(templateIn(""), null);
});

// ---------- El logo ----------

test("al volver a un dibujo, el logo subido se puede elegir de nuevo", () => {
  const logo = "data:image/webp;base64,AAAA";
  const conDibujo = jugar(abrir("meetup"), [{ type: "setLook", look: { logoUrl: logo } }, { type: "setLook", look: { emblem: "heart", logoUrl: null } }]);
  assert.deepEqual([conDibujo.plan.look.emblem, conDibujo.plan.look.logoUrl], ["heart", null]);
  assert.equal(conDibujo.logo, logo);
});

// ---------- Lo que se dice ----------

test("la credencial de muestra dice lo que cada persona recibe de verdad", () => {
  const lineas = (plan) => passLines(t, "es", plan).map(({ text }) => text);
  assert.deepEqual(lineas(proponer("hackaton")), ["Desayuno, almuerzo, refrigerio y cena, cada día", "Café", "Tu equipo", "Tu voto secreto", "Entrás al sorteo", "Tu visita cuenta para el auspicio"]);
  assert.deepEqual(lineas(proponer("taller")), ["Refrigerio", "Café", "Kit del taller"]);
  // La cena y las poleras de quienes ayudan no son de quien asiste.
  assert.deepEqual(lineas(proponer("devfest")), ["Almuerzo y refrigerio", "Café", "Ruta de 5 stands", "Entrás al sorteo", "Tu visita cuenta para el auspicio"]);
  assert.deepEqual(lineas({ ...proponer("devfest"), places: [] }), []);
  const pocas = { ...proponer("iwd"), places: ["shirts"] };
  pocas.options = { ...pocas.options, shirts: { for: "everyone", count: 80 } };
  assert.deepEqual(lineas(pocas), ["Polera, hay 80"]);
});

test("la credencial lleva el nombre de quien la va a usar", () => {
  assert.equal(attendeeName("es", proponer("hackaton")), "Participante");
  assert.equal(attendeeName("en", proponer("meetup")), "Attendee");
});

test("cuánta gente ayudando hace falta: la puerta y una en cada mesa", () => {
  assert.deepEqual(helpersNeeded(proponer("hackaton")), { door: 2, tables: 2 });
  assert.deepEqual(helpersNeeded({ capacity: 40, places: ["stage"] }), { door: 1, tables: 0 });
});

test("el ejemplo del auspicio suma: lo que paga y lo que vuelve es lo que se puso", () => {
  for (const capacity of CAPACITY_STOPS) {
    const { plan } = jugar(abrir("hackaton"), [{ type: "setCapacity", capacity }]);
    const { come, pays, returns } = sponsorForecast(plan);
    assert.ok(come < capacity && returns > 0);
    assert.equal(Math.round((pays + returns) * 100), Math.round(capacity * plan.options.fountain.perPerson * 100));
  }
});

test("el día y la hora se leen igual en cualquier navegador, sin correrse", () => {
  assert.equal(shortDay("es", "2027-01-16"), "Sáb, 16 ene");
  assert.equal(clock("es", "09:00"), "09:00");
  assert.equal(clock("en", "19:30"), "7:30 PM");
  assert.equal(endSentence(t, "es", "2027-01-14T19:00", 3 * 3600_000), "Termina a las 22:00.");
  assert.equal(endSentence(t, "es", "2027-01-16T09:00", 30 * 3600_000), "Termina el domingo, 17 de enero, a las 15:00.");
});

test("primero la ciudad del último evento, sin repetirla", () => {
  assert.equal(citiesFor(null)[0], "Santa Cruz");
  assert.deepEqual(citiesFor("Bogotá").slice(0, 2), ["Bogotá", "Santa Cruz"]);
  const conPotosi = citiesFor("potosi");
  assert.equal(conPotosi[0], "potosi");
  assert.equal(conPotosi.includes("Potosí"), false);
});

test("lo que ofrece cada lugar se puede tocar: ninguna ficha deja el plan a medias", () => {
  for (const id of Object.keys(PLACES)) {
    for (const choice of PLACES[id].choices) {
      for (const chip of choice.chips ?? []) {
        const { plan } = abrir("hackaton");
        const estado = jugar(openBuild(plan), [{ type: "setOptions", place: id, options: chip.tap(plan.options) }]);
        assert.equal(estado.notice?.kind === "needsOne" || chip.isOn(estado.plan.options) || choice.kind === "many", true, `${id} ${chip.id}`);
      }
    }
  }
});

test("los colores de la pantalla son los de la marca: ninguno está escrito a mano", () => {
  for (const hoja of ["build", "choose", "cards/cards"]) {
    const css = readFileSync(new URL(`../src/components/world/build/${hoja}.css`, import.meta.url), "utf8");
    assert.doesNotMatch(css, /#[a-f\d]{3,8}\b|(?:rgba?|hsla?)\(/i, hoja);
  }
});

test("el título de elegir entra con aire en un celular, en los dos idiomas", () => {
  const css = readFileSync(new URL("../src/components/world/build/choose.css", import.meta.url), "utf8");
  const [, alto] = css.match(/--title: (\d+);/);
  for (const [idioma, textos] of Object.entries(dictionaries)) {
    // Un título es más ancho que el nombre enorme de la puerta, que es con el que se midió cada letra.
    const ancho = emWidth(textos["mundo.armar.que"]) * 1.13 * Number(alto);
    assert.ok(ancho <= 390 - 2 * 20, `${idioma}: mide ${Math.round(ancho)} de 390`);
  }
});

// ---------- La pestaña ----------

function conPestania(guardado = new Map()) {
  const store = { getItem: (key) => guardado.get(key) ?? null, setItem: (key, value) => guardado.set(key, value), removeItem: (key) => guardado.delete(key) };
  Object.defineProperty(globalThis, "sessionStorage", { value: store, configurable: true });
  return guardado;
}

test("la pestaña devuelve la isla como estaba: espiar otro tipo de evento no borra la que se venía armando", () => {
  conPestania();
  const [hackaton, taller] = [newEventSlot("hackaton"), newEventSlot("taller")];
  const mia = { ...proponer("hackaton"), name: "La mía" };
  assert.equal(recallPlan(hackaton), null);
  rememberPlan(hackaton, mia);
  rememberPlan(taller, proponer("taller"));
  assert.deepEqual(recallPlan(hackaton), mia);
  assert.deepEqual(recallPlan(taller), proponer("taller"));
  assert.equal(recallPlan({ event: "ev_1", base: "a" }), null);
  forgetPlan(taller);
  assert.equal(recallPlan(taller), null);
  assert.deepEqual(recallPlan(hackaton), mia, "publicar una no se lleva la otra");
});

test("si alguien del equipo cambió el borrador, lo de esta pestaña no se usa", () => {
  conPestania();
  rememberPlan({ event: "ev_1", base: "huella-1" }, proponer("meetup"));
  assert.ok(recallPlan({ event: "ev_1", base: "huella-1" }));
  assert.equal(recallPlan({ event: "ev_1", base: "huella-2" }), null);
});

test("lo guardado por otra versión, o roto, se ignora; sin lugar para guardar se sigue armando", () => {
  const guardado = conPestania();
  const lugar = newEventSlot("meetup");
  guardado.set("rumbo.isla.nuevo.meetup", JSON.stringify({ version: 1, base: null, plan: { template: "meetup" } }));
  assert.equal(recallPlan(lugar), null);
  guardado.set("rumbo.isla.nuevo.meetup", "{roto");
  assert.equal(recallPlan(lugar), null);
  const lleno = () => {
    throw new Error("QuotaExceededError");
  };
  Object.defineProperty(globalThis, "sessionStorage", { value: { getItem: lleno, setItem: lleno, removeItem: lleno }, configurable: true });
  rememberPlan(lugar, proponer("meetup"));
  forgetPlan(lugar);
  assert.equal(recallPlan(lugar), null);
});
