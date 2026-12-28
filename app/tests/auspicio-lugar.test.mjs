// La página de quien auspicia un evento de verdad (/auspiciar/<enlace>): en qué escena está, qué hay para hacer y cuántas palabras quedan a
// la vista. Lo que manda: sale de lo que contestó el servidor, así recargar vuelve al mismo lugar, y a quien abre el enlace desde otro
// celular no se le ofrece nada que no pueda hacer.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime.js";
import { createElement } from "react";
import { entornoDePrueba } from "./lib/entorno.mjs";
import { aLaVista, dibujar as dibujarSuelto, palabras as cuantas } from "./lib/dibujar.mjs";

entornoDePrueba();
const { gestureOf, isSwapped, lightsOf, sceneOf, troubleOf } = await import("../src/components/sponsor/seat/seat-view.ts");
const { DealScene } = await import("../src/components/sponsor/seat/DealScene.tsx");
const { PuttingScene } = await import("../src/components/sponsor/seat/PuttingScene.tsx");
const { SeatScene } = await import("../src/components/sponsor/seat/SeatScene.tsx");
const { DoorPhoneAsk } = await import("../src/components/sponsor/seat/DoorPhoneAsk.tsx");
const { DealMore, SeatMore } = await import("../src/components/sponsor/seat/SeatMore.tsx");
const { defaultLook } = await import("../src/world/templates.ts");
const { dictionaries } = await import("../src/i18n/index.ts");
const { auspicia } = await import("../src/i18n/auspicia.ts");

const DEAL = { network: "", gate: "CPUERTA", pool: "CPOZO", asset: { code: "USDC", issuer: "G" }, perPerson: "1", maxPeople: 20, advance: "0", closesAt: 4_000_000_000 };
const NUMBERS = { people: 2, maxPeople: 20, released: 2, pending: 0, refund: 18, closed: false };
const PHONE = { key: "una", letters: "K7QX2M", status: "waiting" };
const STATE = { phase: "open", isMine: true, account: "G", station: 1, deposit: 20, path: "/pozo/CPOZO/7", numbers: NUMBERS, waiting: 0, phones: [], txs: {} };
const NADA = { doing: null, isKnown: true, isOver: false };
const escena = (phase, isMine, mas = {}) => sceneOf({ ...NADA, ...mas, state: { phase, isMine } });

test("en qué escena está sale de lo que contestó el servidor", () => {
  assert.equal(escena("invited", false), "deal");
  assert.equal(escena("signing", true), "half", "este celular empezó y falta terminar");
  assert.equal(escena("signing", false), "other", "lo tomó otro celular");
  assert.equal(escena("open", true), "seat");
  assert.equal(escena("closed", true), "seat");
  assert.equal(escena("open", false), "other", "con la plata de otro celular, acá no se ofrece autorizar");
  assert.equal(escena("invited", false, { isOver: true }), "late");
  for (const doing of ["account", "station", "deposit"]) assert.equal(escena("signing", true, { doing }), "putting");
  assert.equal(escena("open", true, { doing: "deposit" }), "seat", "con la plata adentro ya está en su lugar");
});

test("mientras no se sabe de quién es, a nadie se le dice que es de otro", () => {
  assert.equal(escena("open", false, { isKnown: false }), "seat");
  assert.equal(escena("signing", false, { isKnown: false }), "half");
});

test("una sola cosa para hacer: autorizar al que pide contar, pedir lo que sobra, o mirar la página pública", () => {
  const [otro, retirado] = [{ ...PHONE, key: "otra", letters: "PLT4WA" }, { ...PHONE, key: "vieja", status: "retired" }];
  const hace = (cambios, isOver = false, noEs = []) => gestureOf({ ...STATE, ...cambios }, isOver, new Set(noEs));
  assert.deepEqual(hace({}), { kind: "check" });
  assert.deepEqual(hace({ phones: [retirado, { ...PHONE, status: "active" }, otro] }), { kind: "phone", phone: otro });
  assert.deepEqual(hace({ phones: [PHONE, otro] }, false, ["una"]), { kind: "phone", phone: otro }, "al que dijo que no era no se le vuelve a preguntar");
  assert.deepEqual(hace({ phones: [PHONE] }, true), { kind: "close" }, "cerrada la puerta ya no se autoriza a nadie");
  assert.deepEqual(hace({ phase: "closed", phones: [PHONE] }, true), { kind: "check" });
  assert.deepEqual(hace({ isMine: false, phones: [PHONE] }), { kind: "check" });
});

test("las luces del aro son los pasos que se hicieron de verdad", () => {
  assert.deepEqual(lightsOf("deposit", true), ["on", "on", "on"], "con la plata adentro se cierra");
  assert.deepEqual([null, "account", "station", "deposit"].map((doing) => lightsOf(doing)), [["next", "off", "off"], ["next", "off", "off"], ["on", "next", "off"], ["on", "on", "next"]]);
});

test("cada cosa que puede fallar tiene su frase en los dos idiomas", () => {
  const errores = ["closed", "taken", "changed", "too_many", "full_today", "busy", "signature", "not_read", "organizer", "usdc", "network", "bad_request", "offline", "wont_sign"];
  for (const error of errores) for (const cerrando of [false, true]) for (const lang of ["es", "en"]) assert.ok(auspicia[lang][`auspicia.falla.${troubleOf(error, cerrando)}`], `${error} en ${lang}`);
  assert.deepEqual([troubleOf("bad_request"), troubleOf("bad_request", true), troubleOf("wont_sign"), troubleOf("changed")], ["network", "early", "changed", "changed"]);
});

/** Con la dirección de la página, que la usa el menú de arriba. Lo que está cerrado hasta que se lo toca no queda a la vista. */
const dibujar = (pantalla, props, lang) => dibujarSuelto(SearchParamsContext, { value: new URLSearchParams(), children: createElement(pantalla, props) }, lang);
const aLaVistaSin = (html) => aLaVista(html.replaceAll('class="pop-body', 'hidden class="pop-body'));
const palabras = (html) => cuantas(html.replaceAll('class="pop-body', 'hidden class="pop-body'));

const look = defaultLook(null);
const TRATO = { tone: "day", look, event: "Noche de demos", isle: null, deal: DEAL, isHalf: false, isLooking: false, isUnsaved: false, trouble: null, onDeposit() {} };
const LUGAR = { look, event: "Noche de demos", deal: DEAL, state: STATE, gesture: { kind: "check" }, isKnown: true, isOver: false, isClosing: false, isCounting: false, changing: null, ownPhone: null, trouble: null, onPhone() {}, onNotThat() {}, onClose() {} };

for (const lang of ["es", "en"]) {
  test(`ninguna escena tiene más de veinte palabras a la vista (${lang})`, () => {
    const escenas = {
      "el trato": dibujar(DealScene, TRATO, lang),
      "a medias": dibujar(DealScene, { ...TRATO, isHalf: true }, lang),
      "guardando": dibujar(PuttingScene, { look, event: "Noche de demos", total: "20", doing: "station", hasLanded: false }, lang),
      "sin nadie en la puerta": dibujar(SeatScene, LUGAR, lang),
      "un celular pide contar": dibujar(SeatScene, { ...LUGAR, state: { ...STATE, phones: [PHONE], waiting: 3 }, gesture: { kind: "phone", phone: PHONE } }, lang),
      "sumando a quienes ya entraron": dibujar(SeatScene, { ...LUGAR, isCounting: true, state: { ...STATE, phones: [{ ...PHONE, status: "active" }] } }, lang),
      "terminó": dibujar(SeatScene, { ...LUGAR, isOver: true, gesture: { kind: "close" } }, lang),
      "cerró": dibujar(SeatScene, { ...LUGAR, isOver: true, state: { ...STATE, phase: "closed" } }, lang),
    };
    for (const [nombre, html] of Object.entries(escenas)) assert.ok(palabras(html) <= 20, `${nombre}: ${palabras(html)}, ${aLaVistaSin(html).join(" | ")}`);
  });

  test(`ninguna clave del diccionario quedó escrita en la pantalla (${lang})`, () => {
    const todo = [
      dibujar(DealScene, { ...TRATO, deal: { ...DEAL, advance: "4" }, trouble: "usdc" }, lang),
      dibujar(DealScene, { ...TRATO, isUnsaved: true }, lang),
      dibujar(DealMore, { event: EVENTO, deal: { ...DEAL, advance: "4" } }, lang),
      dibujar(SeatMore, { event: EVENTO, path: "/auspiciar/x", phones: [PHONE, { ...PHONE, key: "b", status: "active" }, { ...PHONE, key: "c", status: "retired" }], changing: "b", isOver: false, onPhone() {} }, lang),
      dibujar(SeatMore, { event: EVENTO, path: "/auspiciar/x", phones: [], changing: null, isOver: false, onPhone() {} }, lang),
    ].join("");
    assert.deepEqual(todo.match(/\b(?:auspicia|pozo|panel)\.[\w.]+/g), null);
  });
}
const EVENTO = { name: "Noche de demos", path: "/e/noche-de-demos", when: "Sábado, 2 de enero, 19:00", where: "Santa Cruz", organizer: "La comunidad", closes: "domingo, 3 de enero" };

test("si el navegador no guarda la llave, no se ofrece poner la plata", () => {
  const html = dibujar(DealScene, { ...TRATO, isUnsaved: true });
  assert.ok(html.includes(dictionaries.es["auspicia.sinGuardar"]));
  assert.ok(!html.includes("Poner 20 USDC"));
});

test("si lo que llegó cambió, el botón vuelve a mirar: tocar el mismo fallaría siempre", () => {
  const pide = { gesture: { kind: "phone", phone: PHONE } };
  for (const html of [dibujar(DealScene, { ...TRATO, trouble: "changed" }), dibujar(SeatScene, { ...LUGAR, ...pide, trouble: "changed" })]) {
    assert.ok(html.includes(">Volver a mirar</button>"));
    assert.ok(!html.includes("Poner 20 USDC") && !html.includes("Que cuente"));
  }
});

test("el botón que autoriza un celular aparece un momento después que sus letras", () => {
  const html = dibujar(SeatScene, { ...LUGAR, gesture: { kind: "phone", phone: PHONE } });
  assert.match(html, /<button[^>]*aria-disabled="true"[^>]*data-rests="true"[^>]*>Que cuente</);
});

test("si sacan de la puerta el celular que se está comparando y aparece otro, se dice que es otro", () => {
  const otro = { ...PHONE, key: "otra", letters: "PLT4WA" };
  assert.equal(isSwapped("una", "otra", [otro]), true, "quien organiza lo descartó");
  assert.equal(isSwapped("una", "otra", [PHONE, otro]), false, "se dijo que no era, o ya cuenta: sigue en la lista");
  assert.deepEqual([isSwapped(null, "una", [PHONE]), isSwapped("una", "una", [PHONE])], [false, false]);
  const pregunta = { letters: PHONE.letters, isOwn: false, isChanging: false, onCount() {}, onNotThat() {} };
  assert.ok(dibujar(DoorPhoneAsk, { ...pregunta, isSwapped: true }).includes("Es otro. ¿El de la puerta dice esto?"));
  assert.ok(dibujar(DoorPhoneAsk, { ...pregunta, isSwapped: false }).includes("¿El celular de la puerta dice esto?"));
});

test("el anticipo, que no vuelve, se dice antes de poner la plata", () => {
  assert.ok(dibujar(DealScene, { ...TRATO, deal: { ...DEAL, advance: "4" } }).includes("4 USDC van por adelantado, y no vuelven."));
  assert.ok(!dibujar(DealScene, TRATO).includes("adelantado"));
});

test("el celular que pide contar muestra sus seis letras, de a una, y si es este mismo no hay nada que comparar", () => {
  const pide = { ...LUGAR, gesture: { kind: "phone", phone: PHONE } };
  const html = dibujar(SeatScene, pide);
  assert.match(html, /aria-label="K 7 Q X 2 M"/);
  assert.ok(html.includes("¿El celular de la puerta dice esto?") && html.includes(">No es<"));
  const propio = dibujar(SeatScene, { ...pide, ownPhone: "una" });
  assert.ok(propio.includes("Este mismo celular atiende la puerta.") && !propio.includes(">No es<"));
});

test("cuando cierra, lo que manda es lo que volvió, y por cuánta gente se pagó", () => {
  const cerrado = (numbers) => dibujar(SeatScene, { ...LUGAR, isOver: true, state: { ...STATE, phase: "closed", numbers: { ...NUMBERS, closed: true, ...numbers } } });
  const html = cerrado({});
  assert.ok(html.includes("Te volvieron") && html.includes("Pagaste 2 USDC por 2 personas."));
  assert.match(html, /<b class="big-number" data-dato="true"><span class="oculto-visual">18</);
  assert.ok(cerrado({ people: 1, released: 1, refund: 19 }).includes("Pagaste 1 USDC por una persona."));
  assert.ok(cerrado({ people: 0, released: 4, refund: 16 }).includes("Pagaste 4 USDC de anticipo. Nadie contó."));
  assert.ok(cerrado({ people: 0, released: 0, refund: 20 }).includes(">Nadie contó.<"));
});

test("mientras un celular pide contar se dice a cuánta gente ya leyó, y con el tope lleno, que se llenó", () => {
  assert.ok(dibujar(SeatScene, { ...LUGAR, state: { ...STATE, phones: [PHONE], waiting: 3 }, gesture: { kind: "phone", phone: PHONE } }).includes("Esperan 3. Plata de prueba."));
  assert.ok(dibujar(SeatScene, { ...LUGAR, state: { ...STATE, phones: [{ ...PHONE, status: "active" }], numbers: { ...NUMBERS, people: 20, released: 20, refund: 0 } } }).includes("Llegó a tu tope. Plata de prueba."));
});

test("si Stellar todavía no contestó, no se inventa ningún número: la plata que puso está entera", () => {
  const html = dibujar(SeatScene, { ...LUGAR, state: { ...STATE, numbers: null } });
  assert.match(html, /20 <small>USDC<\/small>/);
});
