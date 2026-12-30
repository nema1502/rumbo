// El mundo en órbita (src/world/engine/themes/orbit) al lado de la isla con playa: los dos sostienen los mismos lugares a la
// misma altura, y en el espacio nada se choca, siempre es de noche y nadie entra con el casco puesto.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib/azar.mjs";

const { loadTheme } = await import("../src/world/engine/themes/index.ts");
const { orbitPoint } = await import("../src/world/engine/themes/orbit/rocket.ts");
const { RING } = await import("../src/world/engine/themes/orbit/dust.ts");
const { bridgeHeight, isOnBridge } = await import("../src/world/engine/compass/bridge.ts");
const { Crowd } = await import("../src/world/engine/crowd/crowd.ts");
const { Rim } = await import("../src/world/engine/crowd/rim.ts");
const { wayIn } = await import("../src/world/engine/crowd/paths.ts");
const { sendAlong } = await import("../src/world/engine/crowd/person.ts");
const { gearPoseOf } = await import("../src/world/engine/crowd/pose.ts");
const { heightOf } = await import("../src/world/engine/ground/relief.ts");
const { Timeline } = await import("../src/world/engine/kit/timeline.ts");
const { GROUND_HEIGHT, SEA_RADIUS } = await import("../src/world/engine/layout.ts");
const { SITE_PLANS } = await import("../src/world/engine/places/plan.ts");
const { ICONS } = await import("../src/world/icon-paths.ts");
const { PLACES, placeIcon } = await import("../src/world/places.ts");
const { PLACE_IDS, THEME_IDS } = await import("../src/world/types.ts");

const island = await loadTheme("island");
const orbit = await loadTheme("orbit");

/** Hasta dónde llega la tierra del lugar que más sobresale. */
const farthestLand = Math.max(...PLACE_IDS.map((id) => PLACES[id].distance + (SITE_PLANS[id].land ?? 0)));

/** Cuánta luz tiene un color, de 0 a 1. */
const brightness = (hex) => [1, 3, 5].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16) / 255 / 3, 0);

// ---------- Los dos mundos ----------

test("cada mundo tiene su luz en los cinco momentos y un dibujo para cada lugar", async () => {
  for (const id of THEME_IDS) {
    const theme = await loadTheme(id);
    assert.equal(theme.id, id);
    for (const [name, moments] of Object.entries(theme.light)) assert.equal(moments.length, 5, `${id} ${name}`);
    for (const place of PLACE_IDS) assert.ok(ICONS[placeIcon(place, id)], `${id} ${place}`);
  }
});

test("el suelo firme está a la misma altura en los dos: los lugares y la gente no flotan ni se hunden", () => {
  for (const { id, ground } of [island, orbit]) {
    assert.ok(Math.abs(heightOf(ground.relief, 2) - GROUND_HEIGHT) < 1e-9, id);
    assert.ok(ground.edge < 0, `${id}: el suelo llega por lo menos hasta la orilla`);
  }
});

// ---------- El espacio ----------

test("allá arriba siempre es de noche: el cielo no aclara y las luces no se apagan", () => {
  const { skyCenter, skyEdge, night } = orbit.light;
  for (const color of [...skyCenter, ...skyEdge]) assert.ok(brightness(color) < 0.3, color);
  for (const amount of night) assert.ok(amount > 0.3);
  assert.equal(island.light.night[1], 0, "en la isla, al mediodía están apagadas");
});

test("el cohete pasa por abajo del puente, y por arriba de lo que hay atrás", () => {
  const HALF_BODY = 0.75;
  /** Entre qué ángulos está la ciudad, y hasta dónde sube la más alta: la torre blanca. */
  const CITY = { from: 186, to: 208, top: 3.6 };
  for (let degrees = 0; degrees < 360; degrees++) {
    const point = orbitPoint((degrees * Math.PI) / 180);
    if (isOnBridge(point)) assert.ok(point.y + HALF_BODY < bridgeHeight(point.z) - 0.1, `${degrees}: choca con el puente`);
    if (degrees > CITY.from && degrees < CITY.to) assert.ok(point.y - HALF_BODY > CITY.top, `${degrees}: choca con la ciudad`);
  }
});

test("el polvo y las estrellas de los votos quedan en el vacío, entre el asteroide y el aro", () => {
  const { sky } = orbit.createVoteLight();
  for (const { from, to } of [RING, { from: sky.near, to: sky.far }]) {
    assert.ok(from >= farthestLand, `${from} pisa la tierra, que llega a ${farthestLand}`);
    assert.ok(to < SEA_RADIUS, `${to} se mete en el aro`);
  }
});

// ---------- Quien llega ----------

const STEP = 1 / 30;

/** Alguien del aro que cruza el puente. Devuelve cómo viene en cada cuadro, hasta un rato después de pasar la puerta. */
function crossing(outside) {
  const crowd = new Crowd();
  const timeline = new Timeline();
  const rim = new Rim(crowd, timeline, outside);
  rim.fill(3, true);
  const person = rim.next();
  const before = { gear: person.gear, hover: person.hover };
  person.role = "arriving";
  sendAlong(person, wayIn(person.seat.angle, 0), () => (person.role = "inside"));
  const frames = [];
  for (let time = 0; time < 25; time += STEP) {
    timeline.advance(STEP);
    crowd.step(STEP, () => 0);
    frames.push({ role: person.role, away: Math.hypot(person.x, person.z), gear: person.gear, hover: person.hover, size: gearPoseOf(person).size });
  }
  return { before, frames };
}

test("en el aro se espera flotando y con casco, se cruza el puente con él puesto y adentro ya no está", () => {
  const { wear, hover } = orbit.outside;
  const { before, frames } = crossing({ geared: wear.length > 0, hover });
  assert.deepEqual(before, { gear: 1, hover });
  const outdoors = frames.filter(({ role, away }) => role === "arriving" && away > 12.5);
  assert.ok(outdoors.length > 10);
  for (const { gear, away } of outdoors) assert.equal(gear, 1, `a ${away} del centro todavía no hay aire`);
  assert.ok(frames.some(({ role, gear }) => role === "arriving" && gear < 1), "se lo empieza a sacar antes de la puerta");
  const last = frames.at(-1);
  assert.equal(last.role, "inside");
  assert.equal(last.gear, 0);
  assert.equal(last.size, 0);
  assert.ok(last.hover < 0.01, "y ya pisa el suelo");
});

test("en la isla con playa nadie lleva casco ni flota", () => {
  assert.equal(island.outside, null);
  const { before, frames } = crossing(undefined);
  assert.deepEqual(before, { gear: 0, hover: 0 });
  assert.ok(frames.every(({ gear, hover }) => gear === 0 && hover === 0));
});
