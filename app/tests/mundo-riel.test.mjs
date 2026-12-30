// El riel de la medianoche de fin de año (src/world/engine/view/rail.ts): la cámara baja, cruza la puerta y se para un paso atrás de
// quienes entraron. Que pase por el hueco y no por la pared, que no dé tirones, que entren todas las cabezas con el año arriba, que la
// luz venga siempre de atrás, y que en cualquier otra noche no quede nada de esto.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const { hitAt, railAt } = await import("../src/world/engine/view/rail.ts");
const { CameraRig } = await import("../src/world/engine/view/camera.ts");
const { Director } = await import("../src/world/engine/view/director.ts");
const { Lighting } = await import("../src/world/engine/view/lighting.ts");
const { Sky } = await import("../src/world/engine/view/sky.ts");
const { Crowd } = await import("../src/world/engine/crowd/crowd.ts");
const { Figures } = await import("../src/world/engine/crowd/figures.ts");
const { createPerson } = await import("../src/world/engine/crowd/person.ts");
const { randomLook } = await import("../src/world/engine/crowd/wardrobe.ts");
const { Materials } = await import("../src/world/engine/kit/materials.ts");
const { orbit } = await import("../src/world/engine/themes/orbit/index.ts");
const { island } = await import("../src/world/engine/themes/island/index.ts");
const { viewAt } = await import("../src/world/midnight-show.ts");
const { Color } = await import("three");

const WIDE = 16 / 9;
const PHONE = 390 / 844;
const FULL = { aspect: WIDE, hasPeople: true, still: false };
const FRAME = 1 / 60;
/** Los segundos en que la cámara corta: a oscuras, y para la foto de grupo. */
const CUTS = [-10, -0.5, 9.1];

const seconds = (from, until, step = 0.05) => Array.from({ length: Math.round((until - from) / step) + 1 }, (_, i) => from + i * step);
const apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** La cámara de la pared en una pantalla de ese tamaño, con el director andando abajo. `at` la lleva hasta un segundo. */
function wall({ width = 1920, height = 1080, hasPeople = true, from = -62 } = {}) {
  const rig = new CameraRig();
  const director = new Director(rig, "live", () => {});
  director.resize(width, height);
  let now = from;
  const step = () => {
    now += FRAME;
    rig.ride(railAt(now, { aspect: width / height, hasPeople, still: false }));
    director.watchMidnight(viewAt(now, hasPeople), now > -1 && now < 1);
    director.step(FRAME, false, () => true);
    rig.step(FRAME, false);
    return now;
  };
  const at = (second) => {
    while (now < second) step();
    return rig.camera;
  };
  return { rig, at, step };
}

// ---------- Por dónde va ----------

test("baja de la toma general, cruza la puerta por el hueco y se para un paso atrás de la ronda", () => {
  const { at, step, rig } = wall();
  assert.ok(at(-31).position.length() > 50, "todavía mira la isla desde arriba");
  let crossed = 0;
  for (let now = -31; now < -10; now = step()) {
    const { x, y, z } = rig.camera.position;
    // El umbral de la puerta: entre las dos torres, arriba del piso y abajo del letrero.
    if (z < 10.2 && z > 9) crossed++;
    if (z < 10.2) assert.ok(Math.abs(x) < 0.5 && y > 0.9 && y < 2.3, `a los ${now.toFixed(2)}: ${x.toFixed(2)}, ${y.toFixed(2)}`);
  }
  assert.ok(crossed > 5, "y no de un salto");
  const { z, y } = at(-9.9).position;
  assert.ok(z > 8 && z < 9.2 && y < 1.2, "a la altura de la cintura");
});

test("se mueve sin tirones: despacio por el puente, y adentro de un plano nunca salta", () => {
  const { at, step, rig } = wall();
  at(-32);
  let before = null;
  let speed = null;
  for (let now = -32; now < 19; ) {
    now = step();
    const here = rig.camera.position.clone();
    const isCut = CUTS.some((cut) => now >= cut && now - FRAME < cut);
    if (before && !isCut) {
      const next = apart(here, before) / FRAME;
      if (now > -17 && now < -9) assert.ok(next < 3.8, `${next.toFixed(1)} por segundo a los ${now.toFixed(2)}`);
      // Lo que cambia de un cuadro a otro, contra lo lejos que está: de cerca, cada unidad se ve grande.
      const jolt = Math.abs(next - (speed ?? next)) / Math.max(8, here.length());
      assert.ok(jolt < 0.05, `un tirón a los ${now.toFixed(2)}: de ${speed?.toFixed(1)} a ${next.toFixed(1)}`);
      speed = next;
    } else speed = null;
    before = here;
  }
});

test("a las doce está clavada hasta que llega el trueno, y al despegar no se hunde en el piso", () => {
  const first = railAt(0, FULL);
  for (const at of [0.1, 0.3, 0.49]) assert.deepEqual([railAt(at, FULL).eye, railAt(at, FULL).look], [first.eye, first.look]);
  assert.ok(railAt(3, FULL).eye.z < first.eye.z, "y recién ahí da un paso adelante");
  for (const at of seconds(-10, 17.1)) assert.ok(railAt(at, FULL).eye.y >= 0.999, `a los ${at.toFixed(2)}`);
});

test("en los tres últimos números se acerca cada vez más rápido", () => {
  const steps = [-3, -2, -1, -0.51].map((at) => railAt(at, FULL).eye.z);
  assert.ok(steps[0] - steps[1] < steps[1] - steps[2] && steps[1] - steps[2] < (steps[2] - steps[3]) * 2, `${steps}`);
});

test("sin nadie adentro no hay atrás de quién pararse, y con movimiento reducido no hay viaje: una foto y nada más", () => {
  for (const at of seconds(-60, 45, 0.5)) {
    assert.equal(railAt(at, { ...FULL, hasPeople: false }), null);
    assert.equal(railAt(at, { ...FULL, still: true }) !== null, at >= -10 && at < 0, `quieta a los ${at}`);
  }
});

test("cuando el riel suelta la cámara queda como siempre: la misma lente, y sin acercarse más de la cuenta", () => {
  const { rig, at } = wall({ from: 15 });
  at(20);
  const free = wall({ from: 15, hasPeople: false });
  free.at(20);
  assert.equal(rig.camera.fov, free.rig.camera.fov);
  assert.equal(rig.camera.near, 5);
  assert.equal(rig.inside, null);
  assert.ok(apart(rig.camera.position, free.rig.camera.position) < 1.5);
  rig.ride(railAt(-5, FULL));
  rig.step(FRAME, false);
  assert.ok(rig.camera.near < 0.5, "adentro hay gente al lado de la cámara");
  assert.deepEqual(rig.inside, rig.camera.position);
  rig.ride(null);
  rig.step(0, true);
  assert.equal(rig.camera.near, 5);
});

// ---------- Lo que entra en el cuadro ----------

const HEAD = 0.6 + 1.24;
const ring = (people) =>
  Array.from({ length: people }, (_, i) => {
    const angle = Math.PI / 8 + ((i + 0.5) / people) * 2 * Math.PI;
    return { x: Math.sin(angle) * 4.15, z: Math.cos(angle) * 4.15 };
  });

test("con diez, quince o veinte personas se ven todas las cabezas abajo del cielo, y el año arriba de ellas", () => {
  for (const [second, room] of [[-5, [0.55, 0.8]], [0.3, [0.55, 0.85]], [11, [0.55, 0.8]]]) {
    const { rig, at } = wall({ from: second - 1 });
    at(second);
    const seen = (point) => {
      const { x, y } = rig.project(point);
      return { x: x / 1920, y: y / 1080 };
    };
    for (const people of [10, 15, 20]) {
      const heads = ring(people).map(({ x, z }) => seen({ x, y: HEAD, z }));
      for (const { x, y } of heads) assert.ok(x > 0 && x < 1 && y > room[0] && y < room[1], `${people} a los ${second}: ${x.toFixed(2)}, ${y.toFixed(2)}`);
    }
    // El año, donde lo pone new-year.ts cuando se mira desde adentro.
    const [left, right] = [seen({ x: -7.4, y: 4.8, z: -8 }), seen({ x: 7.4, y: 4.8, z: -8 })];
    if (second !== 11) continue;
    assert.ok(Math.abs(left.x + right.x - 1) < 0.08, "en el medio");
    assert.ok(right.x - left.x > 0.35 && right.x - left.x < 0.5, `ocupa ${(right.x - left.x).toFixed(2)} del ancho`);
    assert.ok(left.y < 0.62, "y ninguna cabeza le tapa más que el borde de abajo");
  }
});

test("en un celular parado la lente se abre, y entran a los dos lados", () => {
  const { rig, at } = wall({ width: 390, height: 844, from: -6 });
  at(-5);
  const near = ring(15).filter(({ z }) => z > 3.9).map(({ x, z }) => rig.project({ x, y: HEAD, z }).x / 390);
  assert.ok(near.length >= 2 && near.every((x) => x > 0 && x < 1), `${near}`);
  assert.ok(railAt(-5, { ...FULL, aspect: PHONE }).lens > railAt(-5, FULL).lens);
});

test("quien pasa al lado de la cámara no la tapa: se achica, y vuelve a su tamaño al alejarse", () => {
  const figures = new Figures(new Materials(), []);
  const crowd = new Crowd();
  const person = createPerson("inside", { ...randomLook(), wheelchair: false, skirt: false }, { x: 0, y: 0.6, z: 0, heading: 0 });
  crowd.add(person);
  const torso = figures.objects.find(({ castShadow }) => castShadow);
  const tall = (eye) => {
    figures.draw(crowd, 0, true, eye);
    return torso.instanceMatrix.array[5];
  };
  const usual = tall(null);
  assert.equal(tall({ x: 0, y: 1, z: 6 }), usual);
  assert.ok(tall({ x: 0, y: 1, z: 1 }) < usual * 0.5);
  assert.equal(tall(null), usual, "y mirada desde lejos es la de siempre");
});

// ---------- La luz ----------

test("cada número pega un golpe de luz más flojo que el anterior, uno por segundo, y se apaga antes del que sigue", () => {
  const peaks = Array.from({ length: 10 }, (_, i) => Math.max(...seconds(-10 + i, -9.01 + i, 0.01).map(hitAt)));
  assert.ok(peaks[0] > 0.98 && Math.abs(peaks[9] - 0.5) < 0.02, `${peaks}`);
  peaks.forEach((peak, i) => assert.ok(i === 0 || peak < peaks[i - 1]));
  for (const second of [-10, -7, -1]) {
    assert.equal(hitAt(second), 0);
    assert.ok(hitAt(second + 0.09) > hitAt(second + 0.5) && hitAt(second + 0.999) < 0.02);
  }
  assert.equal(hitAt(-10.01), 0);
  assert.equal(hitAt(0), 0);
});

test("entre un golpe y otro queda cada vez menos, y a las doce la isla está a oscuras", () => {
  const between = [-4.05, -3.05, -2.05, -1.05].map((at) => railAt(at, FULL).base);
  between.forEach((base, i) => assert.ok(i === 0 || base <= between[i - 1]));
  assert.equal(railAt(-0.6, FULL).base, 0);
  assert.ok(railAt(0.2, FULL).base < 0.2);
  // De atrás de la gente la luz que viene de todos lados es casi nada: si no, no habría silueta.
  for (const at of seconds(-10, 13.4, 0.2)) assert.ok(railAt(at, FULL).fill < 0.2, `${at}`);
});

const mood = (extra) => ({ gold: 1, left: 0.14, glow: 0, black: 1, from: { x: 0, y: 15, z: -11 }, aimed: 1, warm: new Color("#FFE3A6"), fill: 0.14, edge: 0.4, lamp: 0, own: 0.02, ...extra });

test("la luz sale de donde explota, y no de todos lados; al terminar vuelve a ser la de cualquier noche", () => {
  for (const theme of [orbit, island]) {
    const lighting = new Lighting(theme.light, 4, () => {});
    lighting.apply();
    const [sun, ambient, plaza] = lighting.objects;
    const usual = () => [sun.intensity, ambient.intensity, plaza.intensity, lighting.night, ...sun.position, ...sun.color, ...ambient.color, ...ambient.groundColor];
    const before = usual();
    lighting.festive(mood({ glow: 0.7 }));
    assert.ok(sun.position.z < 0 && sun.position.y > 0, "de atrás y de arriba");
    assert.ok(sun.intensity > 40 * ambient.intensity, `${sun.intensity} contra ${ambient.intensity}`);
    assert.equal(plaza.intensity, 0, "el farol de la plaza alumbraría a la gente de frente");
    lighting.festive(mood({ glow: 0.7, from: { x: -14, y: 14, z: -10 } }));
    assert.ok(sun.position.x < -10, "y cambia de lado con cada fuego");
    lighting.festive(null);
    assert.deepEqual(usual(), before);
  }
});

test("mientras se cuenta el cielo se corre, para que atrás se vea el número; en cualquier otra hora es el de siempre", () => {
  const sky = new Sky(orbit.light);
  const { uAmount, uFollow } = sky.mesh.material.uniforms;
  sky.light(4);
  const usual = uAmount.value;
  assert.ok(usual > 0.5 && uFollow.value === 0);
  sky.light(4, mood({ gold: 0, black: 1 }));
  assert.deepEqual([uAmount.value, sky.mesh.visible], [0, false]);
  sky.light(4, mood({ gold: 1 }));
  assert.deepEqual([uAmount.value, uFollow.value], [1, 1], "a las doce es negro, y el resplandor va atrás del fuego");
  sky.light(4, null);
  assert.deepEqual([uAmount.value, uFollow.value], [usual, 0]);
});

test("en cualquier otro evento no hay filo ni se va ningún color", () => {
  const { edge, gilt, windowShare } = new Materials();
  assert.deepEqual([edge.uniforms.uEdge.value, gilt.value, windowShare], [0, 0, 1]);
});

// ---------- Las bandas del cine ----------

test("las bandas negras se cierran cuando se mira a la gente y se abren cuando se mira el cielo, en el mismo segundo que la cámara", () => {
  const css = readFileSync(new URL("../src/components/world/live/midnight.css", import.meta.url), "utf8");
  const [, frames] = /@keyframes mid-bands \{([\s\S]*?)\n\}/.exec(css);
  // Toda la medianoche dura cien segundos, desde el último minuto: cada uno por ciento es un segundo.
  const marks = [...frames.matchAll(/([\d.%, ]+) \{ translate: 0 ([^;]+);/g)]
    .flatMap(([, at, where]) => at.split(",").map((share) => ({ at: parseFloat(share) - 60, isClosed: where === "0" })))
    .sort((a, b) => a.at - b.at);
  const isClosed = (second) => {
    const after = marks.findIndex(({ at }) => at > second);
    const [from, to] = [marks[after - 1], marks[after]];
    return from.isClosed === to.isClosed || second - from.at < 0.001 ? from.isClosed : null;
  };
  const expected = { "-30": false, "-13.3": true, "-5": true, "-0.6": true, 0.3: false, 5: false, 9.05: false, 9.15: true, 11: true, 13.2: false, 17: false, 36.5: true, 37.2: false };
  for (const [second, closed] of Object.entries(expected)) assert.equal(isClosed(Number(second)), closed, `a los ${second}`);
  // La foto de grupo empieza con un corte: la banda y la cámara cambian juntas.
  assert.ok(Math.abs(railAt(9.09, FULL).eye.x - railAt(9.11, FULL).eye.x) > 0.5);
});
