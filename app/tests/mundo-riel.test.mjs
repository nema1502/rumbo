// El riel de la medianoche de fin de año (src/world/engine/view/rail.ts): la cámara baja, cruza la puerta y se para un paso atrás de
// quienes entraron. Que pase por el hueco y no por la pared, que no dé tirones, que entren todas las cabezas con el año arriba, que la
// luz venga siempre de atrás, que las bandas cambien con la cámara, y que en cualquier otra noche no quede nada de esto.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./lib/azar.mjs";

const { bandsAt, hitAt, isClearedAt, isHeldAt, railAt } = await import("../src/world/engine/view/rail.ts");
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
const { roundOf } = await import("../src/world/engine/day/round.ts");
const { Bands } = await import("../src/world/engine/midnight/bands.ts");
const { flashAt, NEEDLE_LOCKS, viewAt } = await import("../src/world/midnight-show.ts");
const { Color, Vector3 } = await import("three");

const WIDE = 16 / 9;
const PHONE = 390 / 844;
const FULL = { aspect: WIDE, hasPeople: true, still: false };
const FRAME = 1 / 60;
/** Los segundos en que la cámara corta: a oscuras, para ver la aguja desde el cielo, para la foto de grupo, y para el final. */
const CUTS = [-10, -0.5, 5.4, 9.1, 30.3];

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
  for (const [from, until] of [[-32, 13], [12, 30.2], [30, 46]]) smooth(from, until);
});

function smooth(from, until) {
  const { at, step, rig } = wall({ from: from - 5 });
  at(from);
  let before = null;
  let speed = null;
  for (let now = from; now < until; ) {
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
}

test("a las doce está clavada hasta que llega el trueno, y al despegar no se hunde en el piso", () => {
  const first = railAt(0, FULL);
  for (const at of [0.1, 0.3, 0.49]) assert.deepEqual([railAt(at, FULL).eye, railAt(at, FULL).look], [first.eye, first.look]);
  assert.ok(railAt(3, FULL).eye.z < first.eye.z, "y recién ahí da un paso adelante");
  for (const at of [...seconds(-10, 17.1), ...seconds(30.3, 42.9)]) assert.ok(railAt(at, FULL).eye.y >= 0.999, `a los ${at.toFixed(2)}`);
});

test("la aguja se mira desde el cielo: derecho para abajo, con el norte arriba y el aro entero en el cuadro", () => {
  const { rig, at } = wall({ from: 4 });
  for (const second of [5.5, NEEDLE_LOCKS, 9.08]) {
    at(second);
    assert.ok(railAt(second, FULL).isAbove && rig.camera.getWorldDirection(new Vector3()).y < -0.99);
    const [north, south] = [rig.project({ x: 0, y: 0.8, z: -20.6 }), rig.project({ x: 0, y: 0.8, z: 20.6 })];
    assert.ok(north.y > 0 && north.y < 120 && south.y > 960 && south.y < 1075, `a los ${second}: ${north.y.toFixed(0)}, ${south.y.toFixed(0)}`);
    assert.ok(Math.abs(north.x - 960) < 1 && Math.abs(south.x - 960) < 1, "sin torcerse");
  }
  assert.equal(railAt(5.39, FULL).isAbove, false);
  assert.equal(railAt(9.11, FULL).isAbove, false);
});

test("cuando parece que terminó hay un rato en que tampoco se mueven la cámara ni las bandas", () => {
  const shot = (at) => [railAt(at, FULL).eye, railAt(at, FULL).look, railAt(at, FULL).lens, bandsAt(at)];
  for (const at of seconds(35.75, 36.95)) assert.deepEqual(shot(at), shot(35.7), `a los ${at.toFixed(2)}`);
});

test("parece que terminó: la mirada baja a la gente a oscuras, nadie se mueve hasta el último trueno, y ahí se despega", () => {
  const up = (at) => railAt(at, FULL).look.y;
  assert.ok(up(36.5) < up(33) - 1 && up(38.6) > up(37));
  assert.ok(railAt(36.5, FULL).base < 0.06);
  for (const at of [-0.4, 0, 0.49, 35, 37, 37.49]) assert.ok(isHeldAt(at), `quieta a los ${at}`);
  for (const at of [-5, 0.5, 11, 33, 37.5]) assert.ok(!isHeldAt(at), `suelta a los ${at}`);
  assert.equal(railAt(36, FULL).weight, 1);
  assert.equal(railAt(43, FULL), null, "y la noche dorada es del director");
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

test("después de la foto la cámara no para: da la vuelta por afuera del aro, con la isla y el año en el cuadro, y termina frente a la puerta", () => {
  const { rig, at } = wall({ from: 12 });
  const turns = [];
  for (const second of [18, 20, 22, 24, 26, 28, 29]) {
    at(second);
    const { x, y, z } = rig.camera.position;
    assert.ok(Math.hypot(x, z) > 30 && y > 4 && y < 12, `a los ${second}: ${Math.hypot(x, z).toFixed(1)}, ${y.toFixed(1)}`);
    turns.push(Math.atan2(x, z));
    // El borde del aro que pasa adelante, y el año con su saludo, que va atrás de la isla (new-year.ts).
    const [out, back] = [rig.turn, rig.turn + Math.PI];
    const near = rig.project({ x: Math.sin(out) * 20.6, y: 0.8, z: Math.cos(out) * 20.6 });
    const year = rig.project({ x: Math.sin(back) * 7, y: 12 + 7.6 * 0.6, z: Math.cos(back) * 7 });
    // Al subir lo pasa por arriba, y enseguida lo tiene adelante.
    if (second > 19) assert.ok(near.y > 750 && near.y < 1080, `el aro a los ${second}: ${near.y.toFixed(0)}`);
    assert.ok(year.y > 180 && year.y < 420, `el año a los ${second}: ${year.y.toFixed(0)}`);
    assert.equal(railAt(second, FULL).among, 0, "de lejos hay más luz que la de atrás");
  }
  assert.ok(turns[0] > 0.5 && turns.every((turn, i) => i === 0 || turn < turns[i - 1] + 0.01), `${turns}`);
  const { x, y, z } = at(30.28).position;
  assert.ok(Math.abs(x) < 0.4 && y > 3 && z < 26, "y se larga hacia la puerta, por arriba del aro");
  // En un celular parado el aro no entra a lo ancho: ahí la mira de lejos, como en cualquier noche.
  assert.equal(railAt(20, { ...FULL, aspect: PHONE }), null);
});

test("cuando el riel suelta la cámara queda como siempre: la misma lente, y sin acercarse más de la cuenta", () => {
  const { rig, at } = wall({ from: 38 });
  at(47);
  const free = wall({ from: 38, hasPeople: false });
  free.at(47);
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

test("al subir y al bajar no se dibuja lo que pasa pegado a la cámara: en un celular parado, el travesaño de la puerta la taparía", () => {
  const { rig, at } = wall({ width: 390, height: 844, from: 36 });
  at(38);
  assert.ok(rig.camera.near < 0.5, "entre la gente sí");
  for (const second of [38.8, 39.2, 40]) {
    at(second);
    // El travesaño va de 9,35 a 9,85, y la cámara le pasa por arriba.
    assert.ok(rig.camera.near > 2 && rig.camera.near < 4, `${second}`);
  }
  const down = wall({ width: 390, height: 844, from: -31 });
  down.at(-25);
  assert.ok(down.rig.camera.near > 2);
});

// ---------- Lo que entra en el cuadro ----------

/** La coronilla de alguien con capa, parado en la plaza. */
const HEAD = 0.6 + 1.29;

test("con diez, quince o veinte personas se ven todas las cabezas abajo del cielo, y el año arriba de ellas", () => {
  for (const [second, room] of [[-5, [0.55, 0.8]], [0.3, [0.55, 0.85]], [11, [0.55, 0.8]]]) {
    const { rig, at } = wall({ from: second - 1 });
    at(second);
    const seen = (point) => {
      const { x, y } = rig.project(point);
      return { x: x / 1920, y: y / 1080 };
    };
    for (const people of [10, 15, 20]) {
      const heads = roundOf(people).map(({ x, z }) => seen({ x, y: HEAD, z }));
      for (const { x, y } of heads) assert.ok(x > 0 && x < 1 && y > room[0] && y < room[1], `${people} a los ${second}: ${x.toFixed(2)}, ${y.toFixed(2)}`);
    }
    // El año, donde lo pone new-year.ts cuando se mira desde adentro.
    const [left, right] = [seen({ x: -7.4, y: 5.7, z: -8 }), seen({ x: 7.4, y: 5.7, z: -8 })];
    if (second !== 11) continue;
    assert.ok(Math.abs(left.x + right.x - 1) < 0.08, "en el medio");
    assert.ok(right.x - left.x > 0.35 && right.x - left.x < 0.5, `ocupa ${(right.x - left.x).toFixed(2)} del ancho`);
    assert.ok(Math.max(left.y, right.y) < 0.58, "y ninguna cabeza lo toca");
  }
});

test("quienes están adelante quedan en el medio, y el resto no se les pone al lado", () => {
  const { rig, at } = wall({ from: -6 });
  at(-5);
  const [first, second, ...others] = roundOf(15).map(({ x, z }) => rig.project({ x, y: HEAD, z }).x / 1920);
  assert.ok(Math.abs((first + second) / 2 - 0.5) < 0.02, `${first} y ${second}`);
  // De los que están de este lado de la plaza: los del fondo se ven chicos, atrás.
  const near = roundOf(15).slice(2).flatMap(({ z }, i) => (z > 0 ? [others[i]] : []));
  assert.ok(near.length > 0 && near.every((x) => Math.abs(x - 0.5) > 0.2), `${near}`);
});

test("en un celular parado la lente se abre, y entran a los dos lados", () => {
  const { rig, at } = wall({ width: 390, height: 844, from: -6 });
  at(-5);
  const near = roundOf(15).filter(({ z }) => z > 3.9).map(({ x, z }) => rig.project({ x, y: HEAD, z }).x / 390);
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
    figures.draw(crowd, 0, true, { eye });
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
  for (const at of [...seconds(-10, 13.4, 0.2), ...seconds(30.3, 38.5, 0.2)]) {
    const { fill, isAbove } = railAt(at, FULL);
    assert.ok(isAbove || fill < 0.2, `${at}`);
  }
});

test("los puestos se corren mientras se está entre la gente, y desde el cielo y desde lejos están en su lugar", () => {
  for (const at of [-10, -5, 0, 5.3, 9.1, 13.3, 31, 36, 38]) assert.ok(isClearedAt(at), `${at}`);
  for (const at of [-20, -10.1, 5.4, 9, 13.4, 20, 38.6, 60]) assert.ok(!isClearedAt(at), `${at}`);
});

test("el cielo entero se enciende dos veces en la noche: a las doce y con el último fuego", () => {
  assert.deepEqual([flashAt(-1), flashAt(-0.001)], [0, 0]);
  for (const at of [0, 37]) assert.ok(flashAt(at + 0.03) > 0.9 && flashAt(at + 0.5) < 0.4 && flashAt(at + 3) < 0.01, `${at}`);
});

const mood = (extra) => ({ gold: 1, left: 0.14, glow: 0, black: 1, from: { x: 0, y: 15, z: -11 }, aimed: 1, warm: new Color("#FFE3A6"), fill: 0.14, edge: 0.4, lamp: 0, own: 0.02, flash: 0, ...extra });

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
  const { uAmount, uFlash, uFollow } = sky.mesh.material.uniforms;
  sky.light(4);
  const usual = uAmount.value;
  assert.ok(usual > 0.5 && uFollow.value === 0);
  sky.light(4, mood({ gold: 0, black: 1 }));
  assert.deepEqual([uAmount.value, sky.mesh.visible], [0, false]);
  sky.light(4, mood({ gold: 1 }));
  assert.deepEqual([uAmount.value, uFollow.value], [1, 1], "a las doce es negro, y el resplandor va atrás del fuego");
  sky.light(4, mood({ gold: 1, flash: 0.8 }));
  assert.equal(uFlash.value, 0.8);
  sky.light(4, null);
  assert.deepEqual([uAmount.value, uFollow.value, uFlash.value], [usual, 0, 0]);
});

test("en cualquier otro evento no hay filo ni se va ningún color", () => {
  const { edge, gilt, windowShare } = new Materials();
  assert.deepEqual([edge.uniforms.uEdge.value, gilt.value, windowShare], [0, 0, 1]);
});

// ---------- Las bandas del cine ----------

test("las bandas negras se cierran cuando se mira a la gente y se abren cuando se mira el cielo, en el mismo segundo que la cámara", () => {
  const closed = [-13.3, -5, -0.6, 9.1, 11, 12.3, 36.3, 36.9];
  const open = [-30, -17, -0.5, 0.3, 5, 7, 9.09, 13.2, 17, 31, 34.4, 37.2, 60];
  for (const at of closed) assert.equal(bandsAt(at), 1, `cerradas a los ${at}`);
  for (const at of open) assert.equal(bandsAt(at), 0, `abiertas a los ${at}`);
  assert.ok(bandsAt(-15) > 0.2 && bandsAt(-15) < 0.8, "al bajar, de a poco");
  // La foto de grupo empieza con un corte: la banda y la cámara cambian juntas.
  assert.ok(Math.abs(railAt(9.09, FULL).eye.y - railAt(9.11, FULL).eye.y) > 5);
});

test("las bandas dejan una pantalla de cine, y en una parada o en una más ancha no van", () => {
  const bands = new Bands();
  const high = (closed, aspect) => {
    bands.step(closed, aspect);
    return bands.mesh.visible ? bands.mesh.material.uniforms.uHigh.value : 0;
  };
  // Lo que queda entre las dos tiene la forma del cine.
  assert.ok(Math.abs(WIDE / (1 - 2 * high(1, WIDE)) - 2.39) < 1e-9);
  assert.ok(high(0.5, WIDE) < high(1, WIDE));
  assert.deepEqual([high(0, WIDE), high(1, PHONE), high(1, 2.6)], [0, 0, 0]);
});
