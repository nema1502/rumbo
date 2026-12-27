// Lo que dice la pantalla en vivo alrededor de la isla: qué sale en la cinta y cuánto se queda, qué se anota al costado, y dónde
// va el nombre de cada momento del día.
import assert from "node:assert/strict";
import { test } from "node:test";

const { makeT } = await import("../src/i18n/index.ts");
const { layMoments } = await import("../src/components/world/live/moments.ts");
const { withPlacesInUse } = await import("../src/components/world/live/places.ts");
const { MAX_ROWS, withoutTable } = await import("../src/components/world/live/rows.ts");
const { hear, lineFor, startTape, turn } = await import("../src/components/world/live/tape.ts");
const { hourIn } = await import("../src/world/clock.ts");
const { formatDollars } = await import("../src/world/money.ts");
const { mealName } = await import("../src/world/tables.ts");
const { viewFrom, VIEW_QUERY } = await import("../src/lib/pantalla.ts");

const t = makeT("es");
const benefit = (name, templateKey, delivered = 0, kind = "other") => ({ id: name, name, kind, templateKey, delivered });
const WORLD = {
  registered: 50, entered: 35, handed: {}, stamps: 0, raffle: null, vote: null, ended: false,
  sponsor: { perPerson: 1, deposited: 50, paid: 33, returned: 17, counted: 33, closed: false },
};

// ---------- La cinta ----------

const context = { t, lang: "es", template: null, registered: 50, sponsor: WORLD.sponsor, isReplay: false };
const say = (news, extra = {}) => lineFor(news, { ...context, ...extra }).text;

test("cada noticia tiene su frase en los dos idiomas, con el nombre que lleva el lugar en la isla", () => {
  assert.equal(say({ kind: "entered", total: 35 }), "35 adentro, de 50.");
  assert.equal(say({ kind: "shirts", total: 5 }), "Poleras: 5.");
  assert.equal(say({ kind: "shirts", total: 5 }, { template: "taller" }), "Kits: 5.");
  assert.equal(say({ kind: "raffleWinner", pass: 17 }), "El premio es para la credencial 17.");
  const news = [
    ...["entered", "counted", "food", "coffee", "shirts", "stamp", "voted"].map((kind) => ({ kind, total: 3 })),
    ...["voteOpened", "voteClosed"].map((kind) => ({ kind })),
    { kind: "raffleLocked", eligible: 9 }, { kind: "raffleWinner", pass: 4 }, { kind: "sponsorClosed", returned: 14 },
  ];
  for (const lang of ["es", "en"]) for (const each of news) assert.doesNotMatch(lineFor(each, { ...context, t: makeT(lang), lang }).text, /mundo\.|\{|^$/, `${lang} ${each.kind}`);
});

test("lo que la isla ya cuenta con su número no se escribe: se dice en voz alta y nada más", () => {
  const seen = (news) => lineFor(news, context).weight !== "heard";
  for (const kind of ["entered", "food", "coffee", "shirts", "stamp", "voted"]) assert.equal(seen({ kind, total: 7 }), false, kind);
  for (const kind of ["voteOpened", "voteClosed"]) assert.equal(seen({ kind }), true, kind);
  assert.equal(seen({ kind: "counted", total: 7 }), true, "que el auspicio pagó no se ve en ningún número");
  // Cada cincuenta personas se festeja.
  assert.equal(say({ kind: "entered", total: 100 }), "¡Ya son 100!");
  assert.equal(seen({ kind: "entered", total: 100 }), true);
  assert.equal(lineFor({ kind: "entered", total: 100 }, { ...context, isReplay: true }).weight, "heard", "en un minuto, el festejo llegaría tarde");
});

test("cada momento del día, cada botón de la línea y cada luz al publicar tiene su texto en los dos idiomas", () => {
  const keys = [
    ...["doors", "food", "vote", "raffle", "end", "seguir", "pausar", "deNuevo"].map((id) => `mundo.vivo.dia.${id}`),
    ...["lista", "ahora", "falta"].map((state) => `mundo.vivo.publicar.${state}`),
    ...["nadie", "volvio", "dia", "ended", "adentro"].map((headline) => `mundo.vivo.cinta.${headline}`),
  ];
  for (const lang of ["es", "en"]) for (const key of keys) assert.notEqual(makeT(lang)(key), key, `${lang} ${key}`);
});

test("la plata lleva su signo, y los centavos van enteros", () => {
  assert.equal(say({ kind: "counted", total: 33 }), "Entró alguien: el auspicio paga $1");
  assert.equal(say({ kind: "counted", total: 33 }, { sponsor: { ...WORLD.sponsor, perPerson: 0.5 } }), "Entró alguien: el auspicio paga $0,50");
  assert.equal(say({ kind: "sponsorClosed", returned: 14 }), "Cerró el auspicio: vuelven $14");
  assert.deepEqual([12, 0.5, 0.1 * 3, 28.25, 1234.5].map((amount) => formatDollars("en", amount)), ["$12", "$0.50", "$0.30", "$28.25", "$1,234.50"]);
  assert.equal(formatDollars("es", 0.5), "$0,50");
});

const small = (text) => ({ text, weight: "small" });
const big = (text) => ({ text, weight: "big" });

const heard = (text) => ({ text, weight: "heard" });
const callada = startTape("Empieza");

test("la cinta empieza callada, cada línea se va sola, y lo chico sale muy de vez en cuando", () => {
  assert.equal(callada.line, null);
  const first = hear(callada, small("Uno"), 1000);
  assert.equal(first.line.text, "Uno");
  assert.equal(turn(first, 1300), first, "todavía no le toca");
  const quiet = turn(first, first.until);
  assert.equal(quiet.line, null);
  // Con cien personas entrando sería un cartel todo el tiempo.
  assert.equal(hear(quiet, small("Dos"), first.until + 5000).line, null);
  assert.equal(hear(quiet, small("Tres"), first.until + 60_000).line.text, "Tres");
});

test("lo que pasa una sola vez sale enseguida, no se pierde y lo chico no lo tapa", () => {
  const opened = hear(hear(callada, small("Uno"), 1000), big("Se abrió la votación"), 1100);
  assert.equal(opened.line.text, "Se abrió la votación");
  const later = hear(hear(opened, big("Se cerró la votación"), 1200), small("Dos"), 1300);
  assert.equal(later.line.text, "Se abrió la votación");
  assert.equal(turn(later, later.until).line.text, "Se cerró la votación");
});

test("al lector de pantalla se le lee lo importante enseguida, y lo demás cada tanto", () => {
  let tape = hear(callada, heard("Uno"), 100_000);
  assert.deepEqual([tape.line, tape.spoken], [null, "Uno"]);
  tape = hear(tape, heard("Dos"), 105_000);
  assert.equal(tape.spoken, "Uno");
  tape = hear(tape, big("Se abrió la votación"), 106_000);
  assert.equal(tape.spoken, "Se abrió la votación");
  assert.equal(hear(tape, heard("Tres"), 130_000).spoken, "Tres");
});

// ---------- Los números de al lado ----------

test("al costado va solo lo que no tiene un lugar en la isla: lo de cada mesa ya lo dice su cartel", () => {
  const served = [benefit("Almuerzo", "lunch", 12, "lunch"), benefit("Café de Acme", "sponsorCoffee", 8), benefit("La foto", null, 4), benefit("Una taza", null, 0)];
  assert.deepEqual(withoutTable(served).map(({ name, delivered }) => [name, delivered]), [["La foto", 4]]);
  assert.deepEqual(withoutTable([]), []);
  assert.ok(MAX_ROWS >= 3);
});

test("con más de una comida, el cartel dice cuál se está sirviendo: si no, el número parecía bajar", () => {
  const day = (breakfast, lunch) => [benefit("Desayuno", "breakfast", breakfast), benefit("Almuerzo", "lunch", lunch, "lunch")];
  assert.equal(mealName(day(53, 0)), "Desayuno");
  assert.equal(mealName(day(53, 2)), "Almuerzo");
  assert.equal(mealName([benefit("Lunch", "lunch", 9, "lunch")]), null, "con una sola, la palabra es la de la isla");
  assert.equal(mealName([]), null);
  assert.equal(mealName([benefit("Desayuno, día 1", "breakfast-1", 9), benefit("Almuerzo, día 1", "lunch-1", 0, "lunch")]), "Desayuno");
});

test("cada momento lleva su nombre justo abajo; si dos quedan pegados van sus dibujos, sin pisarse", () => {
  assert.deepEqual(layMoments([50, 400, 900]).map(({ isTight, aside }) => [isTight, aside]), [[false, 0], [false, 0], [false, 0]]);
  const juntos = layMoments([50, 60, 65, 400]);
  assert.deepEqual(juntos.map(({ isTight }) => isTight), [true, true, true, false]);
  const lugares = [50, 60, 65, 400].map((at, i) => at + juntos[i].aside);
  for (const i of [1, 2, 3]) assert.ok(lugares[i] - lugares[i - 1] >= 32, `${lugares}`);
  assert.deepEqual(layMoments([]), []);
});

test("una votación o un canje que se suman con el evento andando aparecen en la isla", () => {
  const places = ["stage", "food"];
  assert.equal(withPlacesInUse(places, { ...WORLD, sponsor: null, handed: { food: 0 } }), places, "sin nada nuevo, la misma lista");
  const later = { ...WORLD, handed: { food: 3, coffee: 0 }, stamps: 1, vote: { status: "open", voted: 0, results: null } };
  assert.deepEqual(withPlacesInUse(places, later), ["stage", "food", "coffee", "booths", "vote", "fountain"]);
});

// ---------- La hora y el enlace ----------

test("la hora es la del lugar del evento, no la de quien mira", () => {
  const instant = Date.parse("2026-11-28T22:30:00Z");
  assert.equal(hourIn(instant, "America/La_Paz"), 18.5);
  assert.equal(hourIn(instant, "UTC"), 22.5);
  assert.equal(hourIn(Date.parse("2026-11-28T04:00:00Z"), "America/La_Paz"), 0);
});

test("un enlace abre directo en cada vista, y cualquier otra cosa abre en la isla", () => {
  for (const view of ["island", "numbers", "day"]) assert.equal(viewFrom(VIEW_QUERY[view]), view);
  assert.equal(viewFrom({ dia: "1", vista: "cifras" }), "day");
  assert.equal(viewFrom({ dia: ["1", "1"], vista: "otra" }), "island");
});
