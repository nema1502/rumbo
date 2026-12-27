// Lo que dice la pantalla en vivo alrededor de la isla: qué línea sale en la cinta y cuánto se queda, cómo se llama cada
// número, y que los números no se contradigan mientras la gente todavía está cruzando el puente.
import assert from "node:assert/strict";
import { test } from "node:test";

const { makeT } = await import("../src/i18n/index.ts");
const { formatDollars } = await import("../src/components/world/live/format.ts");
const { withPlacesInUse } = await import("../src/components/world/live/places.ts");
const { MAX_ROWS, liveRows } = await import("../src/components/world/live/rows.ts");
const { agreeing } = await import("../src/components/world/live/shown.ts");
const { hear, lineFor, startTape, turn } = await import("../src/components/world/live/tape.ts");
const { hourIn } = await import("../src/world/clock.ts");
const { viewFrom, VIEW_QUERY } = await import("../src/lib/pantalla.ts");

const t = makeT("es");
const benefit = (name, templateKey, delivered = 0, kind = "other") => ({ id: name, name, kind, templateKey, delivered });
const WORLD = {
  registered: 50, entered: 35, handed: {}, stamps: 0, raffle: null, vote: null, ended: false,
  sponsor: { perPerson: 1, deposited: 50, paid: 33, returned: 17, counted: 33, closed: false },
};

// ---------- La cinta ----------

const context = { t, lang: "es", served: [benefit("Almuerzo", "lunch", 40, "lunch"), benefit("Polera", "merch", 3, "merch"), benefit("Polera del equipo", "staffMerch", 2, "merch")], sponsor: WORLD.sponsor };
const say = (news, extra = {}) => lineFor(news, { ...context, ...extra }).text;

test("cada noticia se dice con las palabras del evento, en los dos idiomas", () => {
  assert.equal(say({ kind: "entered", total: 35 }), "Alguien cruzó el puente. Ya son 35.");
  assert.equal(say({ kind: "food", total: 40 }), "Almuerzo: ya van 40.");
  assert.equal(say({ kind: "shirts", total: 5 }), "Poleras: ya van 5.", "con dos canjes en la mesa, el nombre es el de la mesa");
  assert.equal(say({ kind: "raffleWinner", pass: 17 }), "El premio es para la credencial 17.");
  for (const kind of ["voteOpened", "voteClosed", "ended"]) assert.doesNotMatch(say({ kind }), /mundo\./, kind);
  for (const kind of ["entered", "counted", "food", "coffee", "shirts", "stamp", "voted"]) {
    assert.doesNotMatch(lineFor({ kind, total: 3 }, { ...context, t: makeT("en"), lang: "en" }).text, /mundo\.|\{/, kind);
  }
});

test("cada momento del día, cada botón de la línea y cada luz al publicar tiene su texto en los dos idiomas", () => {
  const keys = [
    ...["doors", "food", "vote", "raffle", "end", "seguir", "pausar", "deNuevo"].map((id) => `mundo.vivo.dia.${id}`),
    ...["lista", "ahora", "falta"].map((state) => `mundo.vivo.publicar.${state}`),
    ...["nadie", "empieza", "fin", "volvio"].map((headline) => `mundo.vivo.cinta.${headline}`),
  ];
  for (const lang of ["es", "en"]) for (const key of keys) assert.notEqual(makeT(lang)(key), key, `${lang} ${key}`);
});

test("la plata se dice como se habla: un dólar, y los centavos enteros", () => {
  assert.equal(say({ kind: "counted", total: 33 }), "La fuente pagó un dólar por alguien que vino. Van 33.");
  assert.equal(say({ kind: "counted", total: 33 }, { sponsor: { ...WORLD.sponsor, perPerson: 0.5 } }), "La fuente pagó 0,50 dólares por alguien que vino. Van 33.");
  assert.equal(say({ kind: "sponsorClosed", returned: 14 }), "Cerró el auspicio. Vuelven 14 dólares a quien los puso.");
  assert.equal(say({ kind: "sponsorClosed", returned: 1 }), "Cerró el auspicio. Vuelve un dólar a quien lo puso.");
  assert.deepEqual([12, 0.5, 0.1 * 3, 28.25, 1234.5].map((amount) => formatDollars("en", amount)), ["12", "0.50", "0.30", "28.25", "1,234.50"]);
});

const small = (text) => ({ text, weight: "small" });
const big = (text) => ({ text, weight: "big" });

test("una línea se puede leer antes de que la saque otra, y de las que esperan sale la más nueva", () => {
  const first = hear(startTape("Empieza"), small("Uno"), 1000);
  assert.equal(first.line.text, "Uno");
  const waiting = hear(hear(first, small("Dos"), 1100), small("Tres"), 1200);
  assert.equal(waiting.line.text, "Uno");
  assert.equal(turn(waiting, 1300), waiting, "todavía no le toca");
  assert.equal(turn(waiting, waiting.until).line.text, "Tres");
});

test("lo que pasa una sola vez sale enseguida, y lo chico no lo tapa", () => {
  const opened = hear(hear(startTape("Empieza"), small("Uno"), 1000), big("Se abrió la votación"), 1100);
  assert.equal(opened.line.text, "Se abrió la votación");
  const later = hear(hear(opened, big("Se cerró la votación"), 1200), small("Dos"), 1300);
  assert.equal(later.line.text, "Se abrió la votación");
  assert.equal(turn(later, later.until).line.text, "Se cerró la votación");
});

test("al lector de pantalla se le lee lo importante enseguida, y lo demás cada tanto", () => {
  let tape = hear(startTape("Empieza"), small("Uno"), 100_000);
  assert.equal(tape.spoken, "Uno");
  tape = hear(tape, small("Dos"), 105_000);
  assert.deepEqual([tape.line.text, tape.spoken], ["Dos", "Uno"]);
  tape = hear(tape, big("Se abrió la votación"), 106_000);
  assert.equal(tape.spoken, "Se abrió la votación");
  assert.equal(hear(tape, small("Tres"), 130_000).spoken, "Tres");
});

// ---------- Los números de al lado ----------

test("una línea por mesa, con el nombre que le puso quien organiza; lo que no tiene mesa también figura", () => {
  const served = [benefit("Desayuno", "breakfast", 30), benefit("Almuerzo del sábado", "lunch", 12, "lunch"), benefit("Cena", "dinner"), benefit("Café de Acme", "sponsorCoffee", 8), benefit("La foto", null, 4)];
  const shown = { ...WORLD, handed: { food: 11, coffee: 8 }, stamps: 20, raffle: { eligible: 34, frozen: false, winner: null } };
  assert.deepEqual(liveRows(t, served, shown).map(({ icon, label, count }) => [icon, label, count]), [
    ["food", "Almuerzo del sábado", 11],
    ["coffee", "Café de Acme", 8],
    ["check", "La foto", 4],
    ["booths", "Sellos", 20],
    ["raffle", "En el sorteo", 34],
  ]);
  assert.deepEqual(liveRows(t, [], WORLD), []);
  assert.ok(MAX_ROWS >= 5);
});

test("los números no se contradicen: ni el auspicio ni el sorteo cuentan a quien todavía no se vio entrar", () => {
  const early = { ...WORLD, entered: 30, raffle: { eligible: 35, frozen: false, winner: null } };
  const { sponsor, raffle } = agreeing(early);
  assert.deepEqual([sponsor.counted, sponsor.paid, sponsor.returned, raffle.eligible], [30, 30, 20, 30]);
  assert.deepEqual(agreeing(WORLD), WORLD);
  // Una lista cerrada es la que es, aunque la pantalla se haya abierto recién.
  const locked = { ...early, raffle: { eligible: 35, frozen: true, winner: null } };
  assert.equal(agreeing(locked).raffle.eligible, 35);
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
