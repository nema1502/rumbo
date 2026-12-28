// El video para compartir, en lo que se puede probar sin navegador: qué pasa en cada cuadro (moments.ts) y el archivo que sale (mp4.ts).
import assert from "node:assert/strict";
import { test } from "node:test";

const { FPS, momentsOf, stillOf } = await import("../src/components/pass/glow/moments.ts");
const { isSound, mp4 } = await import("../src/components/pass/glow/mp4.ts");

const FULL = [1, 1, 1, 1, 1];
const near = (a, b, by) => assert.ok(Math.abs(a - b) <= by, `${a} no está a ${by} de ${b}`);

// ---------- Qué pasa ----------

test("empieza igual que la imagen y termina igual, así la tapa está completa y al repetirse no salta", () => {
  for (const glow of [FULL, [1, 0, 0, 0, 0], [1, 1, 0.25, 1, 0]]) {
    const moments = [...momentsOf(glow, true)];
    const still = stillOf(glow);
    assert.deepEqual(moments[0], still);
    const last = moments.at(-1);
    last.glow.forEach((value, i) => near(value, glow[i], 0.004));
    for (const name of ["stamp", "size"]) near(last[name], 1, 0.004);
    near(last.turn[0], 0, 0.004);
    assert.equal(last.wave, still.wave);
  }
});

test("solo se prende lo que pasó", () => {
  for (const { glow } of momentsOf([1, 0, 0.5, 0, 0], true)) assert.deepEqual([glow[1], glow[3], glow[4]], [0, 0, 0]);
});

test("cada cosa prende lo suyo, de a una, y el número cae cuando ya está todo", () => {
  const moments = [...momentsOf(FULL, true)];
  const dark = moments.findIndex(({ glow }) => glow.every((value) => value < 0.5));
  const lit = FULL.map((_, k) => moments.findIndex(({ glow }, i) => i > dark && glow[k] > 0.5));
  assert.deepEqual(lit, [...lit].sort((a, b) => a - b));
  assert.equal(new Set(lit).size, 5);
  assert.ok(moments.findIndex(({ stamp }, i) => i > dark && stamp < 2.2) > lit[4]);
});

test("las luces del marco suben de a una y ninguna se vuelve a apagar", () => {
  for (const toured of [1, 0.4]) {
    const climbs = [...momentsOf([1, 1, toured, 1, 1], true)].map(({ glow }) => glow[2]);
    const lit = climbs.slice(climbs.indexOf(0));
    assert.deepEqual(lit, [...lit].sort((a, b) => a - b));
    assert.ok(Math.max(...lit) <= toured);
  }
});

test("sin número de llegada no hay golpe", () => {
  assert.ok([...momentsOf(FULL, false)].every(({ size }) => size === 1));
});

test("dura lo de una historia: entre cuatro y siete segundos", () => {
  for (const glow of [FULL, [1, 0, 0, 0, 0]]) {
    const seconds = [...momentsOf(glow, true)].length / FPS;
    assert.ok(seconds >= 4 && seconds <= 7, `${seconds} s`);
  }
});

// ---------- El archivo ----------

const AVCC = Uint8Array.of(1, 100, 0, 31, 255, 225, 0, 2, 103, 100, 1, 0, 2, 104, 206);
const FRAMES = [7, 3, 5, 4].map((length, i) => ({ data: new Uint8Array(length).fill(i + 1), isKey: i % 2 === 0 }));
const file = Buffer.from(await mp4({ codedWidth: 720, codedHeight: 1280, description: AVCC }, 30, FRAMES).arrayBuffer());

/** Dónde empieza y termina lo de adentro de una caja, bajando por esos nombres. */
function inside(names, from = 0, to = file.length) {
  for (let at = from; at < to; at += file.readUInt32BE(at)) {
    if (file.toString("latin1", at + 4, at + 8) !== names[0]) continue;
    const end = at + file.readUInt32BE(at);
    const skip = { stsd: 8, avc1: 78 }[names[0]] ?? 0;
    return names.length === 1 ? [at + 8, end] : inside(names.slice(1), at + 8 + skip, end);
  }
  throw new Error(`falta la caja ${names[0]}`);
}
const TABLE = ["moov", "trak", "mdia", "minf", "stbl"];
const numbers = (names, skip, count) => Array.from({ length: count }, (_, i) => file.readUInt32BE(inside(names)[0] + skip + i * 4));

test("el índice va adelante del video, y apunta al primer cuadro", () => {
  assert.ok(inside(["moov"])[1] < inside(["mdat"])[0]);
  const [first] = numbers([...TABLE, "stco"], 8, 1);
  assert.equal(first, inside(["mdat"])[0]);
  assert.deepEqual([...file.subarray(first)], FRAMES.flatMap(({ data }) => [...data]), "los cuadros van seguidos hasta el final");
});

test("dice cuánto mide cada cuadro, cuáles se entienden solos y cuánto dura", () => {
  assert.deepEqual(numbers([...TABLE, "stsz"], 8, 5), [4, 7, 3, 5, 4]);
  assert.deepEqual(numbers([...TABLE, "stss"], 4, 3), [2, 1, 3]);
  assert.deepEqual(numbers([...TABLE, "stts"], 4, 3), [1, 4, 3000]);
  assert.deepEqual(numbers(["moov", "mvhd"], 12, 2), [90_000, 12_000]);
});

test("si el navegador escribió mal lo que hace falta para abrirlo, no hay video", () => {
  assert.ok(isSound({ description: AVCC }));
  assert.ok(isSound({ description: AVCC.buffer }));
  // Así lo escribe Firefox 146: el primer byte de adentro, dos veces.
  assert.equal(isSound({ description: Uint8Array.from([...AVCC.subarray(0, 9), 103, ...AVCC.subarray(9)]) }), false);
  assert.equal(isSound({}), false);
});

test("lleva la medida, los colores y lo que hace falta para abrirlo", () => {
  const [track] = inside(["moov", "trak", "tkhd"]);
  assert.deepEqual([file.readUInt32BE(track + 76) >> 16, file.readUInt32BE(track + 80) >> 16], [720, 1280]);
  const picture = [...TABLE, "stsd", "avc1"];
  assert.deepEqual(file.subarray(...inside([...picture, "avcC"])), Buffer.from(AVCC));
  assert.equal(file.subarray(...inside([...picture, "colr"])).toString("hex"), `${Buffer.from("nclx").toString("hex")}00010001000100`);
});
