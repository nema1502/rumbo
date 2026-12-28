// La credencial para imprimir (100 por 150 milímetros): las filas de canjes nunca se pisan con la frase del pie,
// también con un nombre de dos líneas; lo que no entra se resume en "+N".
import assert from "node:assert/strict";
import { test } from "node:test";
import { ARO, TIP_COLOR, draw } from "../src/components/marca/aro.ts";
import { NAME } from "../src/components/marca/wordmark.ts";
import { emWidth } from "../src/lib/em-width.ts";

const { renderCredentialSvg } = await import("../src/server/evento/credencial-svg.ts");

const PIE_MINIMO = 20;

/** Una credencial de muestra, sin base ni red: alcanza con lo que dibuja el SVG. */
function vista(nombre, beneficios) {
  return {
    pass: { id: "PASEPRUEBA12" },
    person: { name: nombre },
    event: { name: "Hackatón de la comunidad", startsAt: "2026-11-22T09:00:00-04:00", endsAt: "2026-11-22T19:00:00-04:00", timezone: "America/La_Paz", place: "Santa Cruz de la Sierra", venue: null },
    ticketType: { name: "Con almuerzo" },
    kind: "attendee",
    team: null,
    number: 3,
    total: 200,
    paid: true,
    checkedIn: false,
    benefits: beneficios.map((name, i) => ({ name, state: i === 0 ? "pagada" : "pendiente" })),
    qrPayload: "PASEPRUEBA12.FIRMAFIRMAFIRMAFIRMAFIRMAFIRMA",
    live: { passId: "PASEPRUEBA12", key: "", keyId: "" },
    chainChecked: false,
  };
}

/** Las alturas (y) de las filas de canjes (en tinta) y del "+N" (apagado): los textos de 12 que empiezan en el margen izquierdo. */
function filas(svg) {
  return [...svg.matchAll(/<text x="32" y="([\d.]+)" font-family="[^"]*" font-weight="500" font-size="12" fill="(?:#0F1C2E|#5B6675)"/g)].map((m) => Number(m[1]));
}
function pie(svg) {
  const m = /<text x="200" y="([\d.]+)" font-family="[^"]*" font-size="10.5"/.exec(svg);
  assert.ok(m, "la frase del pie está");
  return Number(m[1]);
}

test("lleva el logo con el nombre dibujado, que no depende de las letras de quien imprime; sobre la banda naranja, con una sola tinta", () => {
  const { ink, tip, single } = draw(ARO);
  const asistente = renderCredentialSvg(vista("Ana", []), "es");
  assert.ok(asistente.includes(`<path d="${ink}"`) && asistente.includes(`<path d="${tip}" fill="${TIP_COLOR}"/>`));
  const jurado = renderCredentialSvg({ ...vista("Beto", []), kind: "judge" }, "es");
  assert.ok(jurado.includes(`<path d="${single}"`) && !jurado.includes(tip), "naranja sobre naranja, la punta no se ve");
  for (const svg of [asistente, jurado]) assert.ok(svg.includes(`<path d="${NAME}"`) && !svg.includes(">Rumbo<"));
});

test("el canje impreso lleva la mesa como texto", () => {
  const datos = vista("Ana", ["Almuerzo"]);
  datos.benefits[0].station = "Mesa <2>";
  assert.match(renderCredentialSvg(datos, "es"), /Almuerzo, Mesa &lt;2&gt;/);
});

test("con un nombre de dos líneas y tres canjes, las tres filas entran arriba del pie", () => {
  const svg = renderCredentialSvg(vista("Jorge Luis Rodriguez Pena", ["Almuerzo", "Polera talle M", "Premio del sorteo"]), "es");
  const ys = filas(svg);
  assert.equal(ys.length, 3);
  assert.ok(Math.max(...ys) <= pie(svg) - PIE_MINIMO, `la última fila (${Math.max(...ys)}) se pisa con el pie (${pie(svg)})`);
  assert.doesNotMatch(svg, />\+\d+</, "nada quedó afuera");
});

test("con un nombre de una línea entran cuatro canjes; el quinto va al +N, también arriba del pie", () => {
  const cuatro = renderCredentialSvg(vista("Ana Quiroga", ["Almuerzo", "Polera talle M", "Premio del sorteo", "Refrigerio"]), "es");
  assert.equal(filas(cuatro).length, 4);
  assert.ok(Math.max(...filas(cuatro)) <= pie(cuatro) - PIE_MINIMO);
  assert.doesNotMatch(cuatro, />\+\d+</);

  const seis = renderCredentialSvg(vista("Ana Quiroga", ["Desayuno", "Almuerzo", "Refrigerio", "Cena", "Polera talle M", "Premio del sorteo"]), "es");
  assert.match(seis, />\+3</, "tres filas y +3");
  assert.ok(Math.max(...filas(seis)) <= pie(seis) - PIE_MINIMO, "el +N también entra arriba del pie");
});

test("con un nombre de dos líneas y seis canjes quedan dos filas y +4", () => {
  const svg = renderCredentialSvg(vista("María Fernanda Gutiérrez Salvatierra", ["Desayuno", "Almuerzo", "Refrigerio", "Cena", "Polera talle M", "Premio del sorteo"]), "en");
  assert.match(svg, />\+4</);
  assert.ok(Math.max(...filas(svg)) <= pie(svg) - PIE_MINIMO);
});

test("un evento de varios días dice cuándo termina sin salirse del papel, y lo que va arriba del QR no lo toca", () => {
  const datos = vista("Ana", []);
  const largo = { ...datos.event, startsAt: "2026-09-23T09:00:00-04:00", endsAt: "2026-09-30T15:00:00-04:00", venue: "Centro de convenciones de la comunidad", place: "Santa Cruz de la Sierra" };
  for (const lang of ["es", "en"]) {
    const svg = renderCredentialSvg({ ...datos, event: largo }, lang);
    const renglones = [...svg.matchAll(/<text x="32" y="([\d.]+)" [^>]*font-size="12" fill="#3D4B5F">([^<]*)</g)].map(([, y, texto]) => ({ y: Number(y), texto }));
    assert.equal(renglones.length, 3, renglones.map((r) => r.texto).join(" / "));
    const cuando = `${renglones[0].texto} ${renglones[1].texto}`;
    assert.match(cuando, lang === "es" ? /23 de septiembre.*hasta el .*30 de septiembre, 15:00$/ : /September 23.*September 30.*3:00 PM$/, "entera, con la hora en que termina");
    // Del margen de adentro al otro hay 336, y la letra de una impresora puede ser un poco más ancha que la nuestra.
    for (const { texto } of renglones) assert.ok(emWidth(texto) * 12 * 1.08 <= 336, `${lang}: «${texto}» no entra`);
    const qr = Number(/<rect x="[\d.]+" y="([\d.]+)" width="202"/.exec(svg)[1]);
    assert.ok(Math.max(...renglones.map((r) => r.y)) + 4 <= qr, "el último renglón queda arriba del QR");
  }
  // El de un día sigue en uno
  assert.match(renderCredentialSvg(datos, "es"), /Domingo, 22 de noviembre, [^<]*19:00</);
});
