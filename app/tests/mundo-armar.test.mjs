// Lo que decide la pantalla de armar: qué pasa al tocar un lugar, qué se sugiere, qué se deshace, qué sigue a la ciudad y al
// cupo, qué se pide si algo falta, qué dice la credencial de muestra y qué recuerda la pestaña.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { dictionaries, makeT } = await import("../src/i18n/index.ts");
const { TEMPLATE_IDS } = await import("../src/lib/plantillas.ts");
const { MAX_CAPACITY, checkTemplateInput } = await import("../src/server/kit/plantillas.ts");
const { safeReturnPath } = await import("../src/server/panel-sesion.ts");
const { SAVE_ERRORS } = await import("../src/world/saving.ts");
const { PLACES, amountsFor } = await import("../src/world/places.ts");
const { newEventInput, proposePlan } = await import("../src/world/plan.ts");
const { TEMPLATE_WORLDS } = await import("../src/world/templates.ts");
const { newIslandHref, signInHref, templateIn } = await import("../src/components/world/build/address.ts");
const { citiesFor } = await import("../src/components/world/build/cities.ts");
const { formatDollars, helpersNeeded, sponsorForecast } = await import("../src/components/world/build/estimates.ts");
const { attendeeName, crewSentence, passLines } = await import("../src/components/world/build/pass.ts");
const { CAPACITY_CHIPS, CAPACITY_RANGE, inLanguage, nextSuggestion, openBuild, reduceBuild, stepped } = await import("../src/components/world/build/state.ts");
const { problemOf, quotaText } = await import("../src/components/world/build/saving.ts");
const { NEW_EVENT, forgetPlan, recallPlan, rememberPlan } = await import("../src/components/world/build/tab-memory.ts");
const { clock, endSentence, shortDay } = await import("../src/components/world/build/when.ts");

const t = makeT("es");
const REGLAS = { t, without: [], fixed: [] };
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
  const tirado = jugar(abrir("meetup"), [{ type: "rollName" }]).plan;
  assert.equal(inLanguage(tirado, "en").name, "Community night");
  assert.equal(inLanguage(inLanguage(tirado, "en"), "es").name, tirado.name);
  const propio = { ...tirado, name: "Jueves de datos" };
  assert.equal(inLanguage(propio, "en"), propio);
});

test("el dado da la vuelta entre tres nombres, y si pisa uno escrito a mano se puede volver atrás", () => {
  const tirar = { type: "rollName" };
  const nombres = [1, 2, 3].map((veces) => jugar(abrir("meetup"), Array(veces).fill(tirar)).plan.name);
  assert.deepEqual(nombres, ["Noche de comunidad", "Charlas y algo rico", "Meetup La Paz"]);
  const propio = jugar(abrir("meetup"), [{ type: "write", change: { name: "Jueves de datos" } }, tirar]);
  assert.equal(propio.plan.name, "Meetup La Paz");
  assert.equal(jugar(propio, [{ type: "undo" }]).plan.name, "Jueves de datos");
  assert.equal(jugar(abrir("meetup"), [tirar]).notice, null, "cambiar una sugerencia por otra no borra nada de nadie");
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

test("los cupos que se ofrecen los acepta el servidor, y el auspicio entra en el tope con todos", () => {
  assert.equal(CAPACITY_RANGE.max, MAX_CAPACITY);
  for (const capacity of CAPACITY_CHIPS) {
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
  assert.deepEqual(lineas(proponer("hackaton")), ["Desayuno, almuerzo, refrigerio y cena, cada día", "Café", "Tu equipo", "Tu voto secreto", "Entrás al sorteo"]);
  assert.deepEqual(lineas(proponer("taller")), ["Refrigerio", "Café", "Kit del taller"]);
  // La cena y las poleras de quienes ayudan no son de quien asiste.
  assert.deepEqual(lineas(proponer("devfest")), ["Almuerzo y refrigerio", "Café", "Ruta de 5 stands", "Entrás al sorteo"]);
  assert.deepEqual(lineas({ ...proponer("devfest"), places: [] }), []);
  const pocas = { ...proponer("iwd"), places: ["shirts"] };
  pocas.options = { ...pocas.options, shirts: { for: "everyone", count: 80 } };
  assert.deepEqual(lineas(pocas), ["Polera, hay 80"]);
});

test("dice quién más lleva credencial, y si no hay nadie más, nada", () => {
  assert.equal(crewSentence(t, "es", proponer("hackaton")), "También hay credencial para mentoría, jurado, voluntariado, organización y quien auspicia.");
  assert.equal(crewSentence(t, "es", { ...proponer("meetup"), places: ["coffee"] }), null);
  assert.equal(attendeeName("es", proponer("hackaton")), "Participante");
  assert.equal(attendeeName("en", proponer("meetup")), "Attendee");
});

test("cuánta gente ayudando hace falta: la puerta y una en cada mesa", () => {
  assert.deepEqual(helpersNeeded(proponer("hackaton")), { door: 2, tables: 2 });
  assert.deepEqual(helpersNeeded({ capacity: 40, places: ["stage"] }), { door: 1, tables: 0 });
});

test("el ejemplo del auspicio suma: lo que paga y lo que vuelve es lo que se puso", () => {
  for (const capacity of CAPACITY_CHIPS) {
    const { plan } = jugar(abrir("hackaton"), [{ type: "setCapacity", capacity }]);
    const { come, pays, returns } = sponsorForecast(plan);
    assert.ok(come < capacity && returns > 0);
    assert.equal(Math.round((pays + returns) * 100), Math.round(capacity * plan.options.fountain.perPerson * 100));
  }
  assert.deepEqual([formatDollars("es", 80), formatDollars("es", 0.5), formatDollars("en", 0.5)], ["80", "0,50", "0.50"]);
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

// ---------- La pestaña ----------

function conPestania(guardado = new Map()) {
  const store = { getItem: (key) => guardado.get(key) ?? null, setItem: (key, value) => guardado.set(key, value), removeItem: (key) => guardado.delete(key) };
  Object.defineProperty(globalThis, "sessionStorage", { value: store, configurable: true });
  return guardado;
}

test("la pestaña devuelve la isla como estaba, cada evento la suya", () => {
  conPestania();
  const plan = proponer("hackaton");
  assert.equal(recallPlan(NEW_EVENT), null);
  rememberPlan(NEW_EVENT, plan);
  assert.deepEqual(recallPlan(NEW_EVENT), plan);
  assert.equal(recallPlan({ event: "ev_1", base: "a" }), null);
  forgetPlan(NEW_EVENT);
  assert.equal(recallPlan(NEW_EVENT), null);
});

test("si alguien del equipo cambió el borrador, lo de esta pestaña no se usa", () => {
  conPestania();
  rememberPlan({ event: "ev_1", base: "huella-1" }, proponer("meetup"));
  assert.ok(recallPlan({ event: "ev_1", base: "huella-1" }));
  assert.equal(recallPlan({ event: "ev_1", base: "huella-2" }), null);
});

test("lo guardado por otra versión, o roto, se ignora; sin lugar para guardar se sigue armando", () => {
  const guardado = conPestania();
  guardado.set("rumbo.isla.nuevo", JSON.stringify({ version: 0, base: null, plan: { template: "otro" } }));
  assert.equal(recallPlan(NEW_EVENT), null);
  guardado.set("rumbo.isla.nuevo", "{roto");
  assert.equal(recallPlan(NEW_EVENT), null);
  const lleno = () => {
    throw new Error("QuotaExceededError");
  };
  Object.defineProperty(globalThis, "sessionStorage", { value: { getItem: lleno, setItem: lleno, removeItem: lleno }, configurable: true });
  rememberPlan(NEW_EVENT, proponer("meetup"));
  forgetPlan(NEW_EVENT);
  assert.equal(recallPlan(NEW_EVENT), null);
});
