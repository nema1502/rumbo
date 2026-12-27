// Qué muestra cada celular en un cobro, y qué sabe el de quien paga: las credenciales que tiene guardadas y la cuenta a la
// que vuelve después de inscribirse. Sin pantalla y sin red.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const { afterPay, firstScreen, retryIn, screenOf, secondsLeft } = await import("../src/lib/cobros/pantalla.ts");
const { TONES } = await import("../src/lib/cobros/reglas.ts");
const { eventFirst, forgetBill, nameToChoose, passesHere, pendingBill, rememberBill } = await import("../src/lib/cobros/este-celular.ts");
const { billQr, billUrl } = await import("../src/lib/cobros/qr.ts");
const { abrir, guardar } = await import("../src/lib/credencial-local.ts");

/** El localStorage de un navegador: las claves se enumeran, como en el de verdad. */
function almacen(datos = {}) {
  const metodos = { getItem: (k) => (Object.hasOwn(datos, k) ? datos[k] : null), setItem: (k, v) => void (datos[k] = String(v)), removeItem: (k) => void delete datos[k] };
  return new Proxy(datos, { get: (o, k) => metodos[k] ?? o[k] });
}

const mirada = (cambio) => ({ phase: "open", passId: null, choose: [], mine: false, receipt: null, ...cambio });

test("al leer el QR: con credencial se paga, sin credencial se inscribe, y una cuenta que ya no sirve se dice", () => {
  assert.equal(screenOf(mirada({ passId: "A" })), "ready");
  assert.equal(screenOf(mirada({ phase: "seen", passId: "A" })), "ready", "que alguien ya la mire no la cierra");
  assert.equal(screenOf(mirada({})), "no_pass");
  assert.equal(screenOf(mirada({ choose: ["A", "B"] })), "choose", "con dos en el mismo celular, quién paga lo dice la persona");
  for (const phase of ["expired", "cancelled"]) {
    assert.equal(screenOf(mirada({ phase, passId: "A" })), phase);
    assert.equal(screenOf(mirada({ phase, choose: ["A", "B"] })), phase, "y si ya no se puede pagar, no hay nada que elegir");
    assert.equal(firstScreen(phase), phase, "eso se sabe sin preguntar");
  }
  assert.equal(firstScreen(null), "gone");
  assert.equal(firstScreen("paid"), "looking", "puede ser de este mismo celular: se pregunta antes de decir que es de otra persona");
});

test("una cuenta tomada: a quien la está pagando se le muestra su pago, y a los demás que ya la tomaron", () => {
  assert.equal(screenOf(mirada({ phase: "paying", passId: "A", mine: true })), "paying");
  assert.equal(screenOf(mirada({ phase: "paying", passId: "A" })), "taken");
  assert.equal(screenOf(mirada({ phase: "paid", passId: "A" })), "taken");
  assert.equal(screenOf(mirada({ phase: "paid", passId: "A", mine: true, receipt: {} })), "paid");
});

test("sin saber cómo terminó un pago nunca se dice que no se cobró", () => {
  assert.deepEqual(afterPay(null), { screen: "waiting" }, "se cortó la señal");
  assert.deepEqual(afterPay("pending"), { screen: "waiting" });
  assert.deepEqual(afterPay("algo que no se conoce"), { screen: "waiting" });
  for (const problem of ["network", "no_usdc", "blocked"]) assert.deepEqual(afterPay(problem), { screen: "ready", problem }, "y cuando es seguro, se dice por qué y se puede tocar de nuevo");
  for (const fin of ["taken", "expired", "cancelled"]) assert.deepEqual(afterPay(fin), { screen: fin });
  assert.deepEqual([afterPay("no_pass").screen, afterPay("not_found").screen], ["no_pass", "gone"]);
});

test("las esperas crecen y tienen tope, y lo que falta para vencer se dice recién al final", () => {
  assert.deepEqual([0, 1, 20].map(retryIn), [1000, 1600, 8000]);
  const ahora = Date.now();
  const en = (s) => new Date(ahora + s * 1000).toISOString();
  assert.deepEqual([300, 61, 60, 1, 0, -5].map((s) => secondsLeft(en(s), ahora)), [null, null, 60, 1, null, null]);
});

test("el celular encuentra sus credenciales guardadas, y una que no se puede leer no frena a las demás", async () => {
  const llave = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const datos = almacen({ "rumbo.theme": "dark", "rumbo.credencial.v1.11111111-1111-4111-8111-111111111111": "{roto" });
  const copia = (passId) => ({ live: { passId, seed: `semilla-${passId}`, certificate: "" }, view: { person: { name: `Dueña de ${passId}` }, number: 7, benefits: [], checkedIn: false }, evento: "Feria", detalle: "", lang: "es" });
  for (const id of ["AAAAAAA2", "BBBBBBB2"]) await guardar(datos, copia(id), `clave-${id}`, async () => llave);
  const abrirCon = (db, url) => abrir(db, url, async () => llave);
  const encontradas = await passesHere(datos, abrirCon);
  assert.deepEqual(encontradas.map(({ passId, seed, name, number, event }) => [passId, seed, name, number, event]).sort(), [["AAAAAAA2", "semilla-AAAAAAA2", "Dueña de AAAAAAA2", 7, "Feria"], ["BBBBBBB2", "semilla-BBBBBBB2", "Dueña de BBBBBBB2", 7, "Feria"]]);
  const { href } = encontradas[0];
  assert.equal((await abrirCon(datos, new URL(href, "https://x"))).live.passId, encontradas[0].passId, "el enlace del comprobante abre esa credencial");
  assert.deepEqual(await passesHere(almacen(), abrirCon), []);
});

test("para elegir quién paga: cada credencial con su nombre, y con su número si hay dos iguales; las de este evento primero", () => {
  const pase = (passId, name, number, event) => ({ passId, name, number, event });
  const [ana, otraAna, beto] = [pase("A", "Ana Rojas", 14, "Feria"), pase("B", "Ana Rojas", 15, "Feria"), pase("C", "Beto Paz", null, "Otra")];
  assert.deepEqual([ana, otraAna, beto].map((p) => nameToChoose(p, [ana, otraAna, beto])), ["Ana Rojas, 14", "Ana Rojas, 15", "Beto Paz"]);
  assert.equal(nameToChoose(ana, [ana, beto]), "Ana Rojas");
  assert.deepEqual(eventFirst([beto, ana, beto, otraAna], "Feria").map((p) => p.passId), ["A", "B", "C", "C"]);
});

test("después de inscribirse se vuelve a la cuenta de ese evento, y solo mientras sirva", () => {
  const datos = almacen();
  assert.equal(pendingBill("feria", datos), null);
  rememberBill({ code: "ABCDEFGH23", slug: "feria", leaving: false }, datos);
  assert.deepEqual(pendingBill("feria", datos), { code: "ABCDEFGH23", leaving: false }, "a quien abre una que ya tenía se le ofrece");
  rememberBill({ code: "ABCDEFGH23", slug: "feria", leaving: true }, datos);
  assert.deepEqual(pendingBill("feria", datos), { code: "ABCDEFGH23", leaving: true }, "quien salió a sacarla vuelve sola");
  assert.equal(pendingBill("otro-evento", datos), null, "inscribirse a otro evento no lleva a pagar nada");
  assert.equal(pendingBill("feria", datos, Date.now() + 11 * 60_000), null, "pasados unos minutos esa cuenta ya venció");
  forgetBill(datos);
  assert.equal(pendingBill("feria", datos), null);
  for (const basura of ["{roto", "5", "null", '{"code":"../../otro","slug":"feria","at":9e15}', '{"code":"https://otro.sitio","slug":"feria","at":1}']) {
    datos.setItem("rumbo.pagar.vuelta", basura);
    assert.equal(pendingBill("feria", datos), null, basura);
  }
  const lleno = { getItem: () => null, setItem: () => { throw new Error("sin lugar"); }, removeItem: () => undefined };
  rememberBill({ code: "ABCDEFGH23", slug: "feria", leaving: true }, lleno); // no lanza: se vuelve leyendo el QR otra vez
});

test("el QR lleva la dirección tal cual, y es chico: se lee de lejos", () => {
  assert.equal(billUrl("https://rumbo-eventos.vercel.app", "ABCDEFGH23"), "https://rumbo-eventos.vercel.app/pagar/ABCDEFGH23");
  const [, lado] = /viewBox="0 0 (\d+) /.exec(billQr("https://rumbo-eventos.vercel.app", "ABCDEFGH23"));
  assert.ok(Number(lado) / 4 - 6 <= 33, `${Number(lado) / 4 - 6} módulos de lado`);
});

test("cada pantalla de los cobros trae sus colores: la credencial, donde se ofrece volver a la cuenta, no los tiene de ningún otro lado", () => {
  const leer = (archivo) => readFileSync(new URL(`../src/components/cobros/${archivo}`, import.meta.url), "utf8");
  for (const pieza of ["Papel.tsx", "VolverAPagar.tsx"]) assert.match(leer(pieza), /^import "\.\/pegatinas\.css";$/m, pieza);
});

test("los colores de los cobros viven en un solo lugar, y todo lo que se lee encima de ellos se lee", () => {
  const leer = (archivo) => readFileSync(new URL(`../src/components/cobros/${archivo}.css`, import.meta.url), "utf8");
  for (const archivo of ["caja", "cobro", "pagar", "entrada"]) assert.doesNotMatch(leer(archivo), /#[a-f\d]{3,8}\b|(?:rgba?|hsla?)\(/i, archivo);
  const color = Object.fromEntries([...leer("pegatinas").matchAll(/--([\w-]+):\s*(#[\da-f]{6});/gi)].map(([, nombre, valor]) => [nombre, valor]));
  const luz = (hex) => {
    const [r, g, b] = hex.slice(1).match(/../g).map((par) => parseInt(par, 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const medir = (texto, fondo, minimo = 4.5) => {
    assert.ok(color[texto] && color[fondo], `${texto} / ${fondo}`);
    const [a, b] = [luz(color[texto]), luz(color[fondo])];
    const razon = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    assert.ok(razon >= minimo, `${texto} / ${fondo}: ${razon.toFixed(2)}`);
  };
  for (let tono = 0; tono < TONES; tono++) medir(`pega-${tono}-tinta`, `pega-${tono}`);
  for (const texto of ["ticket-tinta", "ticket-tinta-2", "sello"]) medir(texto, "ticket");
  for (const texto of ["mostrador-tinta", "mostrador-tinta-2", "mostrador-alerta"]) medir(texto, "mostrador");
  medir("ticket-tinta", "mostrador-acento");
  // El ticket se dibuja adentro de la caja y es de papel: ninguna regla de la pantalla entera le cambia la tinta con el tema.
  for (const archivo of ["caja", "cobro", "pagar"]) assert.doesNotMatch(leer(archivo), /\.(?:caja|cobro|pagar) \.(?:monto-moneda|chico)\b/, archivo);
});
