// Lo que deciden las escenas, sin dibujarlas: quién es cada persona, de qué tamaño va un nombre, qué luz hay a cada hora, con qué tinta
// se escribe sobre el color de cada evento, y qué dibujo le toca a cada cosa que incluye.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { lookOf } = await import("../src/components/scene/person/look.ts");
const { readName } = await import("../src/components/scene/person/reading.ts");
const { nameSize } = await import("../src/components/scene/big-name.ts");
const { partOf } = await import("../src/components/scene/hour.ts");
const { eventColors, skyColors, RING_SKIES } = await import("../src/components/scene/event-colors.ts");
const { drawIncluded, isInItsRow, placeFor } = await import("../src/components/entry/included.ts");
const { formatEventHeadline } = await import("../src/server/evento/fecha.ts");
const { makeT } = await import("../src/i18n/index.ts");
const { CHARACTERS } = await import("../src/lib/nombres-muestra.ts");
const { ACCENT_IDS } = await import("../src/world/types.ts");
const read = (file) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");

// ---------- Quién es cada persona ----------

test("el mismo nombre es siempre la misma persona, se escriba como se escriba", () => {
  assert.deepEqual(lookOf("Lía Colibrí"), lookOf("Lía Colibrí"));
  assert.deepEqual(lookOf("lia  colibri "), lookOf("Lía Colibrí"));
  assert.notDeepEqual(lookOf("Lía Colibrí"), lookOf("Teo Jaguar"));
});

test("cada letra que se escribe cambia una sola pieza: el personaje se arma, no salta. Si el nombre pasa a leerse de otra manera, cambia también la cabeza", () => {
  const pieces = { head: ["hair", "hairColor"], outfit: ["top", "bottom", "skirt"], skin: ["skin"], extra: ["glasses", "wheelchair"] };
  const name = "Maximiliano Wechsler";
  for (let i = 1; i < name.length; i++) {
    const [before, after] = [lookOf(name.slice(0, i)), lookOf(name.slice(0, i + 1))];
    // La silla de ruedas se lleva también a la pollera: atravesaría el asiento.
    const changed = Object.entries(pieces).filter(([, keys]) => keys.some((key) => key !== "skirt" && before[key] !== after[key]));
    const readsElse = readName(name.slice(0, i)) !== readName(name.slice(0, i + 1));
    assert.ok(changed.filter(([piece]) => !(readsElse && piece === "head")).length <= 1, `${name.slice(0, i + 1)}: cambiaron ${changed.map(([id]) => id)}`);
  }
});

test("en silla de ruedas no hay pollera, y sin nombre también hay alguien", () => {
  const everyone = Array.from({ length: 400 }, (_, i) => lookOf(`persona ${i * 7919}`));
  assert.ok(everyone.some(({ wheelchair }) => wheelchair) && everyone.some(({ glasses }) => glasses));
  assert.ok(everyone.every(({ wheelchair, skirt }) => !(wheelchair && skirt)));
  assert.ok(lookOf("").skin && lookOf("王小明").skin && lookOf("!?").skin);
});

test("el dado da gente de todo tipo: ningún personaje se repite, y dos seguidos no se parecen", () => {
  const looks = CHARACTERS.map(lookOf);
  const kinds = (key) => new Set(looks.map((look) => look[key])).size;
  // La figura y la cara son solo de la credencial encendida: sin ellas también son todas distintas
  assert.equal(new Set(looks.map((look) => JSON.stringify({ ...look, figure: 0, face: 0 }))).size, CHARACTERS.length);
  assert.deepEqual([kinds("hair"), kinds("skin"), kinds("top")], [6, 7, 10], "están todos los peinados, todas las pieles y toda la ropa");
  assert.ok(looks.some(({ wheelchair }) => wheelchair) && looks.some(({ glasses }) => glasses));
  looks.forEach(({ skin, hair, hairColor }, i) => {
    const next = looks[(i + 1) % looks.length];
    assert.ok(skin !== next.skin && hair + hairColor !== next.hair + next.hairColor, `${CHARACTERS[i]} y quien sigue`);
  });
});

test("cada nombre del dado entra en un renglón de un celular, así al tirarlo no se mueve nada", () => {
  // Al lado va el dado: quedan 278 de los 350 píxeles, con la letra de 43 (.my-name, en entry.css).
  for (const name of CHARACTERS) assert.equal(nameSize(name, { width: 278, height: 60, most: 43, lines: 1 }), 43, name);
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

test("cada hora cae en su parte del día, y la noche da la vuelta a la medianoche", () => {
  const parts = [[0, "night"], [5.4, "night"], [5.5, "dawn"], [7.9, "dawn"], [8, "day"], [16.9, "day"], [17, "dusk"], [19.4, "dusk"], [19.5, "night"], [23.9, "night"]];
  for (const [hour, part] of parts) assert.equal(partOf(hour), part, `las ${hour}`);
});

test("la tabla de las horas es una sola: la página del evento, la lista y el cielo de cada isla toman la misma", () => {
  for (const file of ["server/evento/lugar.tsx", "components/album/hour.ts", "components/album/HourSky.tsx"]) assert.match(read(file), /import \{[^}]*\bpartOf\b[^}]*\} from "[^"]*scene\/hour\.ts"/, file);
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

test("sobre el color de cada evento se lee lo que se escribe", () => {
  for (const accent of ACCENT_IDS) {
    const colors = eventColors({ accent });
    assert.ok(contrast(colors["--event-far"], colors["--on-event"]) >= 4.5, `${accent}: ${contrast(colors["--event-far"], colors["--on-event"])}`);
  }
});

/** Los aros de un cielo, de adentro hacia afuera, como están en la hoja de estilos. */
const ringsOf = (tone) => [...read("components/scene/scene.css").match(new RegExp(`\\[data-tone="${tone}"\\] \\{([^}]*--ring-1[^}]*)\\}`))[1].matchAll(/--ring-\d: (#[0-9a-f]{6})/g)].map(([, color]) => color);

test("al amanecer se escribe con tinta y al atardecer con crema, y se lee en todos los aros donde hay letras", () => {
  const [INK, CREAM] = ["#0f1c2e", "#f4efe6"];
  for (const ring of ringsOf("dawn")) assert.ok(contrast(ring, INK) >= 4.5, ring);
  // El de adentro es el sol: queda atrás de la isla, y ahí no se escribe.
  for (const ring of ringsOf("dusk").slice(1)) assert.ok(contrast(ring, CREAM) >= 4.5, `${ring}: ${contrast(ring, CREAM)}`);
});

test("quien usa un lector de pantalla oye qué se está esperando", () => {
  assert.match(read("components/entry/WaitingScene.tsx"), /<p className="waiting-status[^"]*" role="status"/);
});

test("la barra del celular se pinta del mismo cielo que la escena, y solo la de día sigue al sistema", () => {
  const island = { theme: "island", accent: "orange" };
  assert.deepEqual(skyColors("day", island), { day: "#ffe5d7", night: "#222741" });
  assert.deepEqual(skyColors("night", island), { day: "#222741", night: "#222741" });
  for (const tone of ["dawn", "dusk"]) {
    assert.deepEqual(skyColors(tone, island), { day: RING_SKIES[tone], night: RING_SKIES[tone] });
    assert.equal(ringsOf(tone).at(-1), RING_SKIES[tone], "el aro de afuera es el mismo color");
  }
});

// ---------- Lo que incluye ----------

const thing = (id, name, kind, templateKey = null) => ({ benefit: { id, name, kind, templateKey }, detail: null });

test("cada cosa que incluye el evento se dibuja en el lugar de la isla donde se entrega", () => {
  const places = [["lunch", null], ["other", "breakfast-2"], ["other", "dinner"], ["other", "sponsorCoffee"], ["merch", "staffMerch"], ["prize", "prize"], ["other", null]];
  assert.deepEqual(places.map(([kind, templateKey]) => placeFor({ kind, templateKey })), ["food", "food", "food", "coffee", "shirts", "raffle", "booths"]);
});

test("la misma comida de cada día es un solo dibujo con su cuenta, y lo demás queda como está", () => {
  const drawn = drawIncluded(makeT("es"), [thing("a", "Almuerzo del día 1", "lunch", "lunch-1"), thing("b", "Desayuno del día 2", "other", "breakfast-2"), thing("c", "Almuerzo del día 2", "lunch", "lunch-2"), thing("d", "Polera", "merch")]);
  assert.deepEqual(drawn.map(({ name, times }) => [name, times]), [["Almuerzo", 2], ["Desayuno", 1], ["Polera", 1]]);
});

test("lo que trae solo una entrada con renglón propio se dibuja en ese renglón; el resto, arriba", () => {
  const rows = new Set(["vip", "taller"]);
  const only = (...ids) => ({ kind: "con", tickets: ids.map((id) => ({ id })) });
  assert.deepEqual([null, { kind: "sorteo" }, only("vip"), only("vip", "taller"), only("vip", "general")].map((detail) => isInItsRow(detail, rows)), [false, false, true, true, false]);
});

// ---------- Cuándo y dónde ----------

test("debajo del nombre va cuándo empieza y dónde; mientras pasa, hasta cuándo", () => {
  const event = { startsAt: "2027-01-02T13:00:00Z", endsAt: "2027-01-02T23:00:00Z", timezone: "America/La_Paz", place: "Santa Cruz", venue: null };
  const at = (iso) => formatEventHeadline("es", event, Date.parse(iso));
  assert.deepEqual(at("2026-12-27T12:00:00Z"), { when: "Sábado, 2 de enero, 09:00", where: "Santa Cruz" });
  assert.equal(at("2027-01-02T15:00:00Z").when, "Ahora, hasta las 19:00");
  assert.equal(at("2027-01-03T15:00:00Z").when, "Sábado, 2 de enero, 09:00");
  assert.equal(formatEventHeadline("en", event, Date.parse("2027-01-02T15:00:00Z")).when, "On now, until 7:00 PM");
  // Si termina otro día, se dice cuál. El último día vuelve a decir la hora.
  const long = { ...event, endsAt: "2027-01-31T03:00:00Z" };
  assert.equal(formatEventHeadline("es", long, Date.parse("2027-01-02T15:00:00Z")).when, "Ahora, hasta el 30 de enero");
  assert.equal(formatEventHeadline("en", long, Date.parse("2027-01-30T15:00:00Z")).when, "On now, until 11:00 PM");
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
