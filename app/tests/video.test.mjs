// El video de la portada (scripts/grabar-video.mjs), sin grabarlo: que escriba poco y lo mismo en los dos idiomas, que las cuentas del
// principio sean las de aquel taller, que diga de verdad cuánto se aceleró, que la música caiga con lo que se ve, y que reconozca lo que
// nunca puede mostrar.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { perform } from "../scripts/lib/video/music.mjs";
import { Take } from "../scripts/lib/video/stage/kit.js";
import { privateIn } from "../scripts/lib/video/takes.mjs";
import { WORDS } from "../scripts/lib/video/words.mjs";

/** Lo que se lee de un texto partido en renglones, sin las marcas del acento. */
const read = (lines) => lines.join(" ").replaceAll("*", "");
const count = (said) => said.split(/\s+/).length;

test("cada escena dice cinco palabras o menos, y lo mismo a lo ancho que en el parado", () => {
  for (const [lang, words] of Object.entries(WORDS)) {
    for (const [scene, text] of Object.entries(words)) {
      if (typeof text === "string") continue;
      assert.ok(count(read(text.wide)) <= 5, `${lang}, ${scene}: ${read(text.wide)}`);
      assert.equal(read(text.wide), read(text.tall), `${lang}, ${scene}`);
    }
    assert.ok(count(`${read(words.scan.wide)} ${read(words.inside.wide)}`) <= 5, `${lang}: la lectura y la entrada van en la misma escena`);
    assert.ok(count(`${read(words.youWereThere.wide)} ${read(words.onStellar.wide)}`) <= 5, `${lang}: las dos frases de la medalla van en la misma escena`);
  }
});

test("los dos idiomas tienen los mismos textos", () => {
  assert.deepEqual(Object.keys(WORDS.es), Object.keys(WORDS.en));
});

test("la gente que se anotó y la que fue son las que se contaron aquel sábado", () => {
  const { confirmed, entered } = JSON.parse(readFileSync(new URL("../scripts/data/workshop-2026-08-22.json", import.meta.url), "utf8"));
  for (const [lang, { signedUp, came }] of Object.entries(WORDS)) {
    assert.match(read(signedUp.wide), new RegExp(`\\b${confirmed}\\b`), lang);
    assert.match(read(came.wide), new RegExp(`\\b${entered}\\b`), lang);
  }
});

test("el cartel de lo que se acelera cuenta lo que tardó de verdad, aunque el reloj de la página fuera más despacio", () => {
  const clock = [{ real: 50_000, shown: 0, rate: 1 }, { real: 52_000, shown: 2000, rate: 1 / 3 }];
  const take = new Take({ clock });
  // Un segundo a su paso y dos con el reloj al tercio: siete de verdad, vistos en uno
  assert.equal(Math.round(take.speed(1000, 4000, 1)), 7);
  assert.equal(Math.round(take.speed(0, 1000, 1)), 1);
});

test("la música dura lo que el video, sale al volumen de las plataformas, y el «no» del contrato la corta en seco", () => {
  const RATE = 48_000;
  const NO = 2.5;
  const { sides, loudness } = perform({
    seconds: 3.5,
    cuts: [{ scene: "again", from: 0 }],
    beats: [{ t: 0.5, scene: "again", kind: "amber" }, { t: NO, scene: "again", kind: "no" }],
  });
  assert.deepEqual(sides.map((side) => side.length), [3.5 * RATE, 3.5 * RATE]);
  assert.ok(Math.abs(loudness + 16) < 0.5, `suena a ${loudness.toFixed(1)} LUFS`);
  const loud = (from, to) => Math.max(...sides.map((side) => side.slice(from * RATE, to * RATE).reduce((most, value) => Math.max(most, Math.abs(value)), 0)));
  assert.ok(loud(0, 3.5) < 1, "no satura");
  assert.ok(loud(NO, NO + 0.05) > 0.3, "el golpe cae en su segundo");
  assert.ok(loud(NO + 0.4, NO + 0.8) < 0.001, "y después no suena nada");
});

test("antes de que pegue la medalla no suena casi nada, y el golpe se lleva todo", () => {
  const RATE = 48_000;
  const [HIT, seconds] = [2, 5];
  const { sides } = perform({
    seconds,
    cuts: [{ scene: "badge", from: 0 }],
    beats: [[0, "door"], [0.75, "ignite"], [HIT, "strike"], [3.5, "opens"]].map(([t, kind]) => ({ t, scene: "badge", kind })),
  });
  const power = (from, to) => sides.reduce((sum, side) => sum + side.slice(from * RATE, to * RATE).reduce((all, value) => all + value * value, 0), 0) / (to - from);
  assert.ok(power(HIT, HIT + 0.15) > 100 * power(HIT - 0.9, HIT - 0.6), "veinte decibeles, o más");
});

test("si algo cae en el video y no tiene sonido, el montaje se corta y lo dice", () => {
  const score = { seconds: 2, cuts: [{ scene: "again", from: 0 }], beats: [{ t: 1, scene: "again", kind: "fireworks" }] };
  assert.throws(() => perform(score), /se ve y no suena: again\/fireworks/);
});

test("un correo, un enlace con su clave, el código de un puesto y una clave de la red cortan la grabación", () => {
  for (const secret of ["ana@example.com", "/p/abc?k=9f2", "ABCD-1234-EFGH", `S${"A".repeat(55)}`]) assert.ok(privateIn(`En la pantalla se lee ${secret} y nada más`), secret);
  assert.equal(privateIn("Checked in. Sami Toborochi, at 3:57 PM. 32 inside. rumbo-eventos.vercel.app"), null);
});
