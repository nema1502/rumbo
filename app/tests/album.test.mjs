// El álbum de /eventos y /cuenta: qué evento va de tapa y en qué orden van los demás, cómo se dice cuándo es cada uno, y la luz
// de la hora con la que se dibuja cada isla.
import assert from "node:assert/strict";
import { test } from "node:test";

const { shelve, isOn, isOver } = await import("../src/components/album/shelf.ts");
const { eventHour, isDarkSky, skyAt, starAt } = await import("../src/components/album/hour.ts");
const { clockAt, shortWhen } = await import("../src/components/album/when.ts");
const { makeT } = await import("../src/i18n/index.ts");
const { ACCENT_IDS, THEME_IDS } = await import("../src/world/types.ts");

const BOLIVIA = "America/La_Paz";
const evento = (name, startsAt, endsAt = null) => ({ name, startsAt, endsAt, timezone: BOLIVIA });
/** Domingo 27 de diciembre de 2026, las diez de la mañana en Bolivia. */
const AHORA = Date.parse("2026-12-27T14:00:00Z");

// ---------- El orden ----------

const CURSO = evento("curso", "2026-12-27T04:00:00Z", "2027-02-01T03:00:00Z");
const JUEVES = evento("jueves", "2026-12-31T23:00:00Z", "2027-01-01T01:00:00Z");
const SABADO = evento("sábado", "2027-01-02T13:00:00Z", "2027-01-02T23:00:00Z");
const HOY = evento("hoy temprano", "2026-12-27T10:58:00Z", "2026-12-27T13:58:00Z");
const NOVIEMBRE = evento("noviembre", "2026-11-28T13:00:00Z", "2026-11-28T22:00:00Z");
const nombres = (shelf) => ({ next: shelf.next?.name ?? null, also: shelf.also.map((e) => e.name), later: shelf.later.map((e) => e.name), past: shelf.past.map((e) => e.name) });

test("de tapa va el que está pasando, después los que vienen por cercanía, y los que pasaron del más nuevo al más viejo", () => {
  const shelf = shelve([NOVIEMBRE, SABADO, HOY, JUEVES, CURSO], (e) => e, AHORA);
  assert.deepEqual(nombres(shelf), { next: "curso", also: [], later: ["jueves", "sábado"], past: ["hoy temprano", "noviembre"] });
});

test("otro que ya empezó no va con los que vienen: también es ahora", () => {
  const FERIA = evento("feria", "2026-12-27T13:00:00Z", "2026-12-27T23:00:00Z");
  assert.deepEqual(nombres(shelve([SABADO, FERIA, CURSO], (e) => e, AHORA)), { next: "curso", also: ["feria"], later: ["sábado"], past: [] });
});

test("si ya pasaron todos no hay tapa, y sin eventos no hay nada", () => {
  assert.deepEqual(nombres(shelve([NOVIEMBRE, HOY], (e) => e, AHORA)), { next: null, also: [], later: [], past: ["hoy temprano", "noviembre"] });
  assert.deepEqual(nombres(shelve([], (e) => e, AHORA)), { next: null, also: [], later: [], past: [] });
});

test("un evento sin hora de final sigue hasta que vencen los códigos de sus puestos, un día y medio después de empezar", () => {
  const abierto = evento("abierto", "2026-12-26T13:00:00Z");
  assert.equal(isOn(abierto, AHORA), true);
  assert.equal(isOver(abierto, Date.parse("2026-12-28T00:59:00Z")), false);
  assert.equal(isOver(abierto, Date.parse("2026-12-28T01:00:00Z")), true);
});

test("ordenar no toca la lista que recibe", () => {
  const lista = Object.freeze([SABADO, JUEVES]);
  assert.doesNotThrow(() => shelve(lista, (e) => e, AHORA));
});

// ---------- Cuándo ----------

const cuando = (lang, event) => shortWhen(makeT(lang), lang, event, AHORA);

test("cuándo es se dice como se habla: ahora, hoy, mañana, este jueves, y con la fecha si falta más de una semana", () => {
  assert.equal(cuando("es", CURSO), "Ahora");
  assert.equal(cuando("es", evento("", "2026-12-27T23:00:00Z")), "Hoy, 19:00");
  assert.equal(cuando("es", evento("", "2026-12-28T13:00:00Z")), "Mañana, 9:00");
  assert.equal(cuando("es", JUEVES), "Este jueves, 19:00");
  assert.equal(cuando("es", SABADO), "Este sábado, 9:00");
  assert.equal(cuando("en", SABADO), "This Saturday, 9:00 AM");
  assert.equal(cuando("en", evento("", "2026-12-28T13:00:00Z")), "Tomorrow, 9:00 AM");
});

test("el mismo día de la semana que viene lleva la fecha: «este domingo» sería hoy", () => {
  assert.match(cuando("es", evento("", "2027-01-03T13:00:00Z")), /^Dom, 3 ene 2027$/);
  assert.match(cuando("en", evento("", "2027-01-16T13:00:00Z")), /^Sat, Jan 16, 2027$/);
});

test("uno que ya pasó lleva la fecha, con el año solo si no es este", () => {
  assert.equal(cuando("es", NOVIEMBRE), "Sáb, 28 nov");
  assert.equal(cuando("es", evento("", "2025-11-28T13:00:00Z", "2025-11-28T22:00:00Z")), "Vie, 28 nov 2025");
});

test("la hora va sin el cero de adelante, y a la medianoche sigue diciendo cero", () => {
  assert.equal(clockAt("es", "2026-12-12T12:55:00Z", BOLIVIA), "8:55");
  assert.equal(clockAt("es", "2026-12-12T04:05:00Z", BOLIVIA), "0:05");
  assert.equal(clockAt("en", "2026-12-12T12:55:00Z", BOLIVIA), "8:55 AM");
});

// ---------- La luz ----------

test("la isla de un evento que está pasando lleva la hora de ahora, y la de los demás, la de su comienzo", () => {
  assert.equal(eventHour(CURSO, AHORA), 10);
  assert.equal(eventHour(JUEVES, AHORA), 19);
  assert.equal(eventHour(NOVIEMBRE, AHORA), 9);
  // En la hora del lugar, no en la de quien mira.
  assert.equal(eventHour({ ...JUEVES, timezone: "America/Bogota" }, AHORA), 18);
});

test("el sol sale por la izquierda, al mediodía está arriba y se va por la derecha; después sale la luna", () => {
  const [sale, mediodia, cae] = [starAt(5.5), starAt(12.5), starAt(19.4)];
  assert.ok(sale.x < -150 && cae.x > 150, "de costado a costado");
  assert.ok(Math.abs(mediodia.x) <= 1 && mediodia.y < sale.y && mediodia.y < cae.y, "arriba al mediodía");
  assert.deepEqual([sale.isMoon, mediodia.isMoon, cae.isMoon], [false, false, false]);
  assert.equal(starAt(19.5).isMoon, true);
  assert.ok(starAt(19.5).x < -150 && starAt(5.4).x > 150, "la luna hace el mismo camino");
  // En el papel de la isla lo de arriba es negativo: a ninguna hora queda abajo del aro.
  for (let hora = 0; hora < 24; hora += 0.25) assert.ok(starAt(hora).y <= -78, `las ${hora}`);
});

function luminancia(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map((par) => {
    const c = parseInt(par, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("a cualquier hora y con cualquier color, lo que se escribe sobre el cielo se lee", () => {
  const [TINTA, CREMA] = ["#0f1c2e", "#f4efe6"];
  for (const theme of THEME_IDS) {
    for (const accent of ACCENT_IDS) {
      for (let hora = 0; hora < 24; hora += 0.5) {
        const [fondo, letra] = [skyAt({ theme, accent }, hora).sky, isDarkSky({ theme }, hora) ? CREMA : TINTA].map(luminancia);
        const contraste = (Math.max(fondo, letra) + 0.05) / (Math.min(fondo, letra) + 0.05);
        assert.ok(contraste >= 7, `${theme} ${accent} a las ${hora}: ${contraste.toFixed(2)}`);
      }
    }
  }
});
