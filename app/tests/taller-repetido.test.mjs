// Los datos del taller que repite pnpm replay: que las cuentas cierren, que digan lo que dice docs/replay.md, y que no haya
// nada que parezca de una persona.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { REPLAY_TEXT } from "../scripts/lib/replay-text.mjs";
import { replayedEvent } from "../src/lib/replayed-event.ts";
import { NAME_MAX } from "../src/server/kit/borrador.ts";

const text = readFileSync(new URL("../scripts/data/workshop-2026-08-22.json", import.meta.url), "utf8");
const day = JSON.parse(text);
const minuteOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

test("las cuentas del taller cierran", () => {
  assert.equal(day.confirmed + day.notApproved + day.declined, day.asked);
  assert.equal(day.entries.reduce((sum, { people }) => sum + people, 0), day.entered);
  assert.deepEqual([day.asked, day.confirmed, day.entered, day.confirmed - day.entered], [62, 49, 35, 14]);
});

test("los minutos van en orden, dentro del taller y con alguien en cada uno", () => {
  const minutes = day.entries.map(({ minute }) => minute);
  assert.ok(minutes.every((minute) => /^\d{2}:\d{2}$/.test(minute) && minute >= day.event.starts && minute <= day.event.ends));
  assert.deepEqual(minutes, [...new Set(minutes)].sort());
  assert.ok(day.entries.every(({ people }) => Number.isInteger(people) && people > 0));
});

test("27 de los ingresos se anotaron dentro de diez minutos, y no hay diez minutos con más", () => {
  const within = day.entries.map(({ minute }) => day.entries.filter((e) => minuteOf(e.minute) >= minuteOf(minute) && minuteOf(e.minute) < minuteOf(minute) + 10).reduce((sum, { people }) => sum + people, 0));
  assert.equal(Math.max(...within), 27);
});

test("no hay nada que parezca un nombre, un correo ni un teléfono", () => {
  // Solo estos campos: uno nuevo, como la lista de quién entró, tiene que pasar por acá.
  assert.deepEqual(Object.keys(day).sort(), ["about", "asked", "confirmed", "declined", "entered", "entries", "event", "invitedNoAnswer", "notApproved"]);
  assert.deepEqual(Object.keys(day.event).sort(), ["city", "date", "ends", "starts", "utcOffset", "what"]);
  for (const entry of day.entries) assert.deepEqual(Object.keys(entry), ["minute", "people"]);
  assert.doesNotMatch(text, /@|https?:/);
  assert.doesNotMatch(text.replaceAll(day.event.date, ""), /\d[\d\s().-]{5,}\d/);
  // Una palabra con mayúscula que no empieza una frase puede ser un nombre: solo estas.
  const words = [day.about, ...Object.values(day.event)].flatMap((value) => value.replace(/(^|[.:] )\p{Lu}/gu, "$1").match(/\p{Lu}\p{L}*/gu) ?? []);
  assert.deepEqual(words.filter((word) => !["Luma", "Cruz", "Sierra"].includes(word)), []);
});

test("el nombre y el lugar del evento ya dicen que es una repetición: son lo único que muestran la lista y el informe", () => {
  assert.match(REPLAY_TEXT.en.name, /^Replay with invented names/);
  assert.match(REPLAY_TEXT.es.name, /^Repetición con nombres inventados/);
  for (const { name, place, description } of Object.values(REPLAY_TEXT)) {
    assert.ok(name.length <= NAME_MAX);
    assert.doesNotMatch(place, /Santa Cruz/);
    assert.match(description, /nobody sponsored that workshop|nadie auspició aquel taller/);
  }
});

test("en el informe y en el auspicio, arriba va el taller y abajo, siempre a la vista, que es una repetición", async () => {
  assert.equal(replayedEvent(REPLAY_TEXT.en.name), "A Saturday workshop");
  assert.equal(replayedEvent(REPLAY_TEXT.es.name), "Un taller de sábado");
  assert.equal(replayedEvent("Hackatón del Oriente"), null, "un evento cualquiera no es una repetición");
  const { pozo } = await import("../src/i18n/pozo.ts");
  assert.match(pozo.en["pozo.verdad.replay"], /replayed with invented names.*test money/i);
  assert.match(pozo.es["pozo.verdad.replay"], /repetido con nombres inventados.*plata de prueba/i);
  // Su página también: el nombre va corto, así que la línea que lo dice no puede faltar.
  const page = readFileSync(new URL("../src/app/e/[slug]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /name: replayed \?\? event\.name/);
  assert.match(page, /replayed !== null && <p className="scene-note">\{t\("pozo\.verdad\.replay"\)\}/);
});

test("docs/replay.md dice en el primer párrafo que Rumbo no operó ese evento, y sus cuentas son las de los datos", () => {
  const doc = readFileSync(new URL("../../docs/replay.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const [title, first] = doc.split("\n\n");
  assert.match(title, /replay.*invented names/);
  assert.match(first, /^\*\*This is not an event that Rumbo ran\./);
  const rows = { "Asked for a seat": day.asked, Confirmed: day.confirmed, "Never approved": day.notApproved, "Not accepted": day.declined, "Confirmed, with an entry recorded": day.entered, "Confirmed, without one": day.confirmed - day.entered };
  for (const [what, count] of Object.entries(rows)) assert.ok(doc.includes(`| ${what} | ${count} |`), what);
});
