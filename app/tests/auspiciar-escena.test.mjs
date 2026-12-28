// El juego de /auspiciar, por dentro: en qué escena va y dónde está cada moneda, con lo que contestó la red. Es lo que hace que recargar
// en cualquier momento vuelva al mismo lugar. Sin red y sin dibujar nada.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const { PEOPLE_TO_READ, coinsOf, comeIn, puttingDone, stepOf, troubleOf } = await import("../src/components/sponsor/game/steps.ts");

const COINS = 5;
const persona = (person, status = "counted") => ({ person, name: `Persona ${person}`, status, txHash: null });
const llegan = (desde) => [desde, desde + 1, desde + 2].map((person) => ({ person, name: `Persona ${person}`, codes: [], window: 0 }));
const juego = (cambios = {}) => ({ phase: "open", people: [], arriving: llegan(0), paid: 0, cheat: null, returned: null, ...cambios });
const trampa = { name: "Quien no vino", code: 102, txHash: "ab" };
const donde = (state) => coinsOf(state, COINS, 1).map(({ place }) => place);

test("cada escena sale de lo que contestó la red, y del gesto que todavía espera", () => {
  assert.equal(stepOf(null, null), "put");
  assert.equal(stepOf(null, "deposit"), "putting");
  assert.equal(stepOf(juego({ phase: "signing" }), null), "put", "quedó a medias: el botón sigue desde ahí");
  assert.equal(stepOf(juego({ phase: "signing" }), "deposit"), "putting");
  assert.equal(stepOf(juego(), "deposit"), "arrive", "la plata ya entró, aunque el toque no haya terminado");
  assert.equal(stepOf(juego({ people: [persona(0)], arriving: llegan(1) }), null), "arrive");
  assert.equal(stepOf(juego({ people: [0, 1, 2].map((n) => persona(n)) }), null), "trap");
  assert.equal(stepOf(juego({ people: [0, 1, 2].map((n) => persona(n)) }), "cheat"), "trying");
  assert.equal(stepOf(juego({ people: [0, 1, 2].map((n) => persona(n)), cheat: trampa }), "cheat"), "refused");
  assert.equal(stepOf(juego({ cheat: trampa }), "finish"), "back");
  assert.equal(stepOf(juego({ phase: "closed", returned: 2 }), "finish"), "end");
});

test("con tres personas leídas sigue la trampa, también si la red todavía no las contó, y si no llega nadie más no se espera", () => {
  const leidas = Array.from({ length: PEOPLE_TO_READ }, (_, n) => persona(n, "waiting"));
  assert.equal(stepOf(juego({ people: leidas }), null), "trap");
  assert.equal(stepOf(juego({ people: [persona(0)], arriving: [] }), null), "trap");
});

test("a quien la red no quiso contar no se le paga: no suma, y su moneda no se mueve", () => {
  const people = [persona(0), persona(1, "invalid"), persona(2)];
  assert.equal(comeIn(people).length, 2);
  assert.equal(stepOf(juego({ people }), null), "arrive");
  assert.deepEqual(donde(juego({ people })), ["organizer", "organizer", "jar", "jar", "jar"]);
});

test("las monedas están en su mano, en el frasco o con quien organiza, y siempre son las mismas cinco", () => {
  assert.deepEqual(donde(null), Array(COINS).fill("hand"));
  assert.deepEqual(donde(juego({ phase: "signing" })), Array(COINS).fill("hand"), "hasta que la red no la guarda, la plata es de quien juega");
  assert.deepEqual(donde(juego()), Array(COINS).fill("jar"));
  const tres = [0, 1, 2].map((n) => persona(n));
  assert.deepEqual(donde(juego({ people: tres, paid: 3 })), ["organizer", "organizer", "organizer", "jar", "jar"]);
  assert.deepEqual(donde(juego({ phase: "closed", people: tres, paid: 3, returned: 2 })), ["organizer", "organizer", "organizer", "hand", "hand"]);
});

test("la moneda se mueve con el toque, y queda firme recién cuando la red pagó", () => {
  const firmes = (state) => coinsOf(state, COINS, 1).map(({ isFirm }) => isFirm);
  const dos = [persona(0, "waiting"), persona(1, "waiting")];
  assert.deepEqual(firmes(juego({ people: dos })), [false, false, true, true, true]);
  assert.deepEqual(firmes(juego({ people: dos, paid: 1 })), [true, false, true, true, true]);
  assert.deepEqual(firmes(juego({ people: dos, paid: 2 })), Array(COINS).fill(true));
});

test("los tres pasos de poner la plata se prenden con lo que está pasando de verdad", () => {
  assert.equal(puttingDone("account", false), 0);
  assert.equal(puttingDone("station", false), 1);
  assert.equal(puttingDone("deposit", false), 2);
  assert.equal(puttingDone(null, true), 3);
});

test("cada motivo tiene su escena, y lo que no se conoce se trata como la red que tarda", () => {
  assert.equal(troubleOf("offline"), "offline");
  assert.equal(troubleOf("full_today"), "full");
  assert.equal(troubleOf("too_many"), "full");
  assert.equal(troubleOf("closed"), "over");
  assert.equal(troubleOf("wont_sign"), "changed");
  for (const error of ["network", "busy", "usdc", "organizer", "not_read", "otra cosa"]) assert.equal(troubleOf(error), "slow");
});

test("en la portada, la puerta al juego está escondida hasta que la app dice que lo ofrece", () => {
  const site = (name) => readFileSync(new URL(`../../site/${name}`, import.meta.url), "utf8");
  const [door] = site("index.html").match(/<a class="enlace auspicio-puerta"[^>]*>/) ?? [];
  assert.match(door ?? "", / hidden>$/);
  assert.match(door, /href="\/auspiciar\?lang=es" data-href-en="\/auspiciar\?lang=en"/);
  assert.match(site("viaje.js"), /fetch\("\/api\/auspiciar"\)[\s\S]*puerta\.hidden = !deal;/);
});
