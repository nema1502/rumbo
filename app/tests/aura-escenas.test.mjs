// Lo que deciden las escenas, sin dibujarlas: quién es cada persona, de qué tamaño va un nombre, qué luz hay a cada hora, con qué tinta
// se escribe sobre el color de cada evento, y qué dibujo le toca a cada cosa que incluye.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { lookOf } = await import("../src/components/aura/person/look.ts");
const { nameSize } = await import("../src/components/aura/big-name.ts");
const { hourIn, toneAt } = await import("../src/components/aura/hour.ts");
const { eventColors, skyColors, DAWN_SKY } = await import("../src/components/aura/event-colors.ts");
const { drawIncluded, placeFor } = await import("../src/components/entry/included.ts");
const { formatEventHeadline } = await import("../src/server/evento/fecha.ts");
const { makeT } = await import("../src/i18n/index.ts");
const { SAMPLE_NAMES, sampleName } = await import("../src/lib/nombres-muestra.ts");
const { ACCENT_IDS } = await import("../src/world/types.ts");

// ---------- Quién es cada persona ----------

test("el mismo nombre es siempre la misma persona, se escriba como se escriba", () => {
  assert.deepEqual(lookOf("Lía Colibrí"), lookOf("Lía Colibrí"));
  assert.deepEqual(lookOf("lia  colibri "), lookOf("Lía Colibrí"));
  assert.notDeepEqual(lookOf("Lía Colibrí"), lookOf("Teo Jaguar"));
});

test("cada letra que se escribe cambia una sola pieza: el personaje se arma, no salta", () => {
  const pieces = { head: ["hair", "hairColor"], outfit: ["top", "bottom", "skirt"], skin: ["skin"], extra: ["glasses", "wheelchair"] };
  const name = "Maximiliano Wechsler";
  for (let i = 1; i < name.length; i++) {
    const [before, after] = [lookOf(name.slice(0, i)), lookOf(name.slice(0, i + 1))];
    // La silla de ruedas se lleva también a la pollera: atravesaría el asiento.
    const changed = Object.entries(pieces).filter(([, keys]) => keys.some((key) => key !== "skirt" && before[key] !== after[key]));
    assert.ok(changed.length <= 1, `${name.slice(0, i + 1)}: cambiaron ${changed.map(([id]) => id)}`);
  }
});

test("en silla de ruedas no hay pollera, y sin nombre también hay alguien", () => {
  const everyone = Array.from({ length: 400 }, (_, i) => lookOf(`persona ${i * 7919}`));
  assert.ok(everyone.some(({ wheelchair }) => wheelchair) && everyone.some(({ glasses }) => glasses));
  assert.ok(everyone.every(({ wheelchair, skirt }) => !(wheelchair && skirt)));
  assert.ok(lookOf("").skin && lookOf("王小明").skin && lookOf("!?").skin);
});

test("los cien nombres de muestra dan personajes que se distinguen", () => {
  const faces = Array.from({ length: SAMPLE_NAMES }, (_, n) => lookOf(sampleName(n))).map(({ hair, hairColor, skin, top }) => [hair, hairColor, skin, top].join());
  assert.ok(new Set(faces).size >= 85, `solo ${new Set(faces).size} distintos`);
});

// ---------- Los nombres ----------

const ROOM = { width: 350, height: 150, most: 76 };

test("un nombre corto va enorme y uno largo entra entero, sin bajar de lo que se lee", () => {
  assert.equal(nameSize("Ana", ROOM), 76);
  const long = nameSize("María Fernanda Gutiérrez Suárez de la Barra", ROOM);
  assert.ok(long >= 40 && long < 76, `${long}`);
  assert.ok(nameSize("Wolfeschlegelsteinhausenbergerdorff", ROOM) >= 16, "una sola palabra larguísima tampoco se corta");
});

test("con lugar para un solo renglón, el tamaño sale de lo que mide el nombre de corrido", () => {
  const line = { ...ROOM, height: 60, lines: 1 };
  const [short, middle, long] = ["Lía", "Maximiliano Wechsler", "Lía Colibrí de los Ríos y Toborochi"].map((name) => nameSize(name, line));
  assert.ok(short > middle && middle > long, `${[short, middle, long]}`);
});

// ---------- La luz ----------

test("cada hora tiene su luz, y la noche da la vuelta a la medianoche", () => {
  assert.deepEqual([0, 5, 6, 9, 12, 16.9, 18, 19, 23.9].map(toneAt), ["night", "night", "dawn", "day", "day", "day", "dawn", "night", "night"]);
  const noonInGreenwich = new Date("2026-12-27T12:30:00Z");
  assert.equal(hourIn("America/La_Paz", noonInGreenwich), 8.5);
  assert.equal(hourIn("Asia/Tokyo", noonInGreenwich), 21.5);
});

// ---------- La tinta ----------

function contrast(a, b) {
  const light = (hex) => {
    const [r, g, blue] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
  };
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test("sobre el color de cada evento se lee lo que se escribe, y el botón dado vuelta también", () => {
  for (const accent of ACCENT_IDS) {
    const colors = eventColors({ accent });
    for (const sky of ["--event-near", "--event-far"]) assert.ok(contrast(colors[sky], colors["--on-event"]) >= 4.5, `${accent} ${sky}: ${contrast(colors[sky], colors["--on-event"])}`);
    assert.ok(contrast(colors["--on-event"], colors["--over-event"]) >= 7, accent);
  }
});

test("quien usa un lector de pantalla oye qué se está esperando", () => {
  assert.match(readFileSync(new URL("../src/components/entry/WaitingScene.tsx", import.meta.url), "utf8"), /<p className="waiting-status[^"]*" role="status"/);
});

test("la barra del celular se pinta del mismo cielo que la escena, y solo la de día sigue al sistema", () => {
  const island = { theme: "island", accent: "orange" };
  assert.deepEqual(skyColors("day", island), { day: "#ffe5d7", night: "#222741" });
  assert.deepEqual(skyColors("night", island), { day: "#222741", night: "#222741" });
  assert.ok(readFileSync(new URL("../src/components/aura/scene.css", import.meta.url), "utf8").includes(`--ring-5: ${DAWN_SKY};`), "el aro de afuera es el mismo color");
});

// ---------- Lo que incluye ----------

const thing = (id, name, kind, templateKey = null) => ({ benefit: { id, name, kind, templateKey }, detail: null });

test("cada cosa que incluye el evento tiene su lugar de la isla", () => {
  const places = [["lunch", null], ["other", "breakfast-2"], ["other", "dinner"], ["other", "sponsorCoffee"], ["merch", "staffMerch"], ["prize", "prize"], ["other", null]];
  assert.deepEqual(places.map(([kind, templateKey]) => placeFor({ kind, templateKey })), ["food", "coffee", "food", "coffee", "shirts", "raffle", "booths"]);
});

test("la misma comida de cada día es un solo dibujo con su cuenta, y lo demás queda como está", () => {
  const drawn = drawIncluded(makeT("es"), [thing("a", "Almuerzo del día 1", "lunch", "lunch-1"), thing("b", "Desayuno del día 2", "other", "breakfast-2"), thing("c", "Almuerzo del día 2", "lunch", "lunch-2"), thing("d", "Polera", "merch")]);
  assert.deepEqual(drawn.map(({ name, times }) => [name, times]), [["Almuerzo", 2], ["Desayuno", 1], ["Polera", 1]]);
});

// ---------- Cuándo y dónde ----------

test("debajo del nombre va cuándo empieza y dónde; mientras pasa, dice que es ahora", () => {
  const event = { startsAt: "2027-01-02T13:00:00Z", endsAt: "2027-01-02T23:00:00Z", timezone: "America/La_Paz", place: "Santa Cruz", venue: null };
  const at = (iso) => formatEventHeadline("es", event, Date.parse(iso));
  assert.deepEqual(at("2026-12-27T12:00:00Z"), { when: "Sábado, 2 de enero, 09:00", where: "Santa Cruz" });
  assert.equal(at("2027-01-02T15:00:00Z").when, "Ahora");
  assert.equal(at("2027-01-03T15:00:00Z").when, "Sábado, 2 de enero, 09:00");
  assert.equal(formatEventHeadline("en", event, Date.parse("2027-01-02T15:00:00Z")).when, "On now");
});

// ---------- Las preguntas de la inscripción ----------

const { dietText, problemWith, questionsFor } = await import("../src/components/entry/questions.ts");
const ANA = { name: "Ana", email: "ana@example.com", avoids: [], avoidsToo: "", contact: false };

test("se pregunta solo lo que hace falta: el correo que confirmó su cuenta no, y la comida, si el evento da de comer", () => {
  assert.deepEqual(questionsFor({ hasFood: true, confirmedEmail: null }), ["name", "email", "diet"]);
  assert.deepEqual(questionsFor({ hasFood: false, confirmedEmail: null }), ["name", "email"]);
  assert.deepEqual(questionsFor({ hasFood: false, confirmedEmail: "ana@example.com" }), ["name"]);
});

test("no se sigue sin un nombre y un correo que sirvan; no comer algo es opcional", () => {
  assert.deepEqual([" ", "A", "Al"].map((name) => problemWith("name", { ...ANA, name })), ["evento.form.nombreCorto", "evento.form.nombreCorto", null]);
  assert.deepEqual(["", "ana@", "ana@example.com "].map((email) => problemWith("email", { ...ANA, email })), ["campo.correoInvalido", "campo.correoInvalido", null]);
  assert.equal(problemWith("diet", ANA), null);
});

test("la cocina lee una frase, en el orden de las fichas y sin pasarse de lo que entra en la credencial", () => {
  assert.equal(dietText(makeT("es"), ANA), "");
  assert.equal(dietText(makeT("es"), { ...ANA, avoids: ["gluten", "meat"] }), "Sin carne, gluten");
  assert.equal(dietText(makeT("en"), { ...ANA, avoids: ["peanut"], avoidsToo: " Low salt " }), "No peanuts. Low salt");
  assert.equal(dietText(makeT("es"), { ...ANA, avoidsToo: "x".repeat(300) }).length, 120);
});

// ---------- El equipo ----------

const { firstUnready, mateProblem, NOBODY } = await import("../src/components/entry/team.ts");

test("un equipo sale cuando cada quien que se anotó está completo; los lugares vacíos no cuentan", () => {
  const [ana, beto] = [{ name: "Ana", email: "ana@example.com" }, { name: "Beto", email: "" }];
  assert.deepEqual([ana, beto, NOBODY].map(mateProblem), [null, "campo.correoInvalido", "evento.form.nombreCorto"]);
  assert.equal(firstUnready([ana, NOBODY, NOBODY]), null);
  assert.equal(firstUnready([ana, beto, NOBODY]), 1);
  assert.equal(firstUnready([NOBODY, NOBODY]), 0, "un equipo sin nadie no sale");
});

// ---------- Cuando se corta la conexión ----------

const { orSay } = await import("../src/components/entry/asking.ts");

test("si el servidor no contesta se dice y se puede probar de nuevo; el salto a la credencial no es un error", async () => {
  const calla = { warn: console.warn };
  console.warn = () => {};
  try {
    const cortada = orSay(async () => { throw new TypeError("Failed to fetch"); }, "Probá de nuevo");
    assert.deepEqual(await cortada({}, new FormData()), { error: "Probá de nuevo" });
    const salta = orSay(async () => { throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/p/ABC;303;" }); }, "Probá de nuevo");
    await assert.rejects(salta({}, new FormData()), /NEXT_REDIRECT/);
    assert.deepEqual(await orSay(async () => ({ existing: {} }), "x")({}, new FormData()), { existing: {} });
  } finally {
    console.warn = calla.warn;
  }
});
