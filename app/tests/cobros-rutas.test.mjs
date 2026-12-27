// Las rutas de los cobros, sin red: qué abre cada código, qué contesta cada error, cuerpos que no son lo que se espera, la
// espera del celular del stand, y que ni la caja ni la página de la cuenta digan quién compró.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";
import { redDeCobros } from "./lib/red-de-cobros.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { chargeNetwork } = await import("../src/server/cobros/red.ts");
const { buyerKey } = await import("../src/server/cobros/cuentas.ts");
const { viewBill } = await import("../src/server/cobros/vista.ts");
const { tillTicket } = await import("../src/server/cobros/pedido.ts");
const { ensureStationCodes, getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { formatStationCode } = await import("../src/lib/station-code.ts");
const { proveLook, provePay } = await import("../src/lib/cobros/firma.ts");
const { buildLiveGrant } = await import("../src/server/qr.ts");
const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
const stands = await import("../src/server/stands.ts");
const caja = await import("../src/app/api/stand/[codigo]/caja/route.ts");
const planilla = await import("../src/app/api/stand/[codigo]/caja/csv/route.ts");
const cuenta = await import("../src/app/api/pagar/[codigo]/route.ts");
const ventas = await import("../src/app/api/admin/[slug]/ventas/route.ts");

const repo = getRepo();
beforeEach(() => redDeCobros(chargeNetwork));

const conCodigo = (codigo) => ({ params: Promise.resolve({ codigo }) });
const leer = async (respuesta) => ({ status: respuesta.status, data: await respuesta.json() });
const enCaja = async (codigo, body) => leer(await caja.POST(await pedido("http://x/api", { body }), conCodigo(codigo)));
const verCaja = async (codigo) => leer(await caja.GET(await pedido("http://x/api", { method: "GET" }), conCodigo(codigo)));
const enCuenta = async (code, body) => leer(await cuenta.POST(await pedido("http://x/api", { body }), conCodigo(code)));
const fase = async (code, desde = "") => leer(await cuenta.GET(await pedido(`http://x/api/pagar/x${desde && `?desde=${desde}`}`, { method: "GET" }), conCodigo(code)));

async function feria() {
  const datos = await eventoDePrueba(repo);
  const event = await repo.updateEvent(datos.event.id, { published: true });
  const stand = await stands.createStand(event, { name: "Luna Estudio" }, repo);
  const codigos = await ensureStationCodes(event, repo);
  const codigo = formatStationCode(codigos.find((c) => c.kind === "stand").code);
  const { data } = await enCaja(codigo, { action: "product", name: "Print", cents: 1000 });
  return { ...datos, event, stand, codigo, puerta: codigos.find((c) => c.kind === "gate").code, print: data.till.products[0] };
}

async function persona(d, name = "Ana Privada") {
  const { person, pass } = await paseDePrueba(repo, d, { name });
  const { seed } = buildLiveGrant(pass.id, await getEventQrKeys(d.event.id));
  return { person, pass, llave: await buyerKey(pass), celular: { passId: pass.id, seed } };
}

const cobro = (d, extra = {}) => ({ action: "charge", clientId: randomUUID(), lines: [{ id: d.print.id, qty: 1 }], looseCents: 0, cents: 1000, ...extra });

test("la caja la abre el código del stand, escrito como sea; el de la puerta y uno inventado, no", async () => {
  const d = await feria();
  assert.equal((await verCaja(d.codigo)).data.till.stand.name, "Luna Estudio");
  assert.equal((await verCaja(d.codigo.toLowerCase().replaceAll("-", ""))).status, 200);
  for (const codigo of [d.puerta, "AAAA-BBBB-CCCC", "x"]) {
    assert.deepEqual(await verCaja(codigo), { status: 401, data: { error: "wrong_code" } });
    assert.equal((await enCaja(codigo, cobro(d))).status, 401);
    assert.equal((await planilla.GET(await pedido("http://x/api", { method: "GET" }), conCodigo(codigo))).status, 401);
  }
});

test("quien prueba códigos al azar en el mismo wifi no deja sin cobrar a las cajas que ya estaban abiertas", async () => {
  const [d, otro] = [await feria(), await feria()];
  const { scannerStationCodeAttempts } = await import("../src/server/limites.ts");
  const con = (ficha) => pedido("http://x/api", { method: "GET", headers: { "x-rumbo-caja": ficha } });
  const abrir = async (codigo, ficha) => (await caja.GET(await con(ficha), conCodigo(codigo))).status;
  try {
    for (let i = 0; i < 24; i++) await verCaja("AAAA-BBBB-CCCC");
    assert.equal((await verCaja(d.codigo)).status, 429, "sin ficha, la conexión entera quedó frenada");
    const ficha = await tillTicket(d.event.id, d.codigo);
    assert.equal(await abrir(d.codigo, ficha), 200, "la caja que ya estaba abierta sigue cobrando");
    assert.equal(await abrir(otro.codigo, ficha), 429, "la ficha de un stand no abre otro");
    for (const falsa of ["", "x", ficha.slice(1), `${ficha}A`]) assert.equal(await abrir(d.codigo, falsa), 429, "ni una inventada");
    assert.equal(await abrir("AAAA-BBBB-CCCC", ficha), 429, "ni sirve para seguir probando códigos");
    const nuevo = await stands.regenerateStandCode(d.event, d.stand.id, repo);
    assert.equal(await abrir(d.codigo, ficha), 429, "si se cambia el código, la ficha vieja no abre nada");
    assert.equal(await abrir(formatStationCode(nuevo), await tillTicket(d.event.id, formatStationCode(nuevo))), 200);
  } finally {
    await scannerStationCodeAttempts().clear();
  }
});

test("la mesa se arma por la ruta, y cada error vuelve con su código", async () => {
  const d = await feria();
  const { id } = d.print;
  assert.equal((await enCaja(d.codigo, { action: "product", id, name: "Print A4", cents: 1100 })).data.till.products[0].name, "Print A4");
  assert.deepEqual(await enCaja(d.codigo, { action: "product", name: "", cents: 100 }), { status: 400, data: { error: "invalid_name" } });
  assert.deepEqual(await enCaja(d.codigo, { action: "product", name: "X", cents: "100" }), { status: 400, data: { error: "invalid_price" } });
  assert.deepEqual(await enCaja(d.codigo, { action: "remove", id: "otro" }), { status: 404, data: { error: "not_found" } });
  assert.deepEqual(await enCaja(d.codigo, cobro(d)), { status: 409, data: { error: "changed" } }, "el precio ya no es ese");
  assert.deepEqual((await enCaja(d.codigo, { action: "remove", id })).data.till.products, []);
  for (const body of [null, [], "x", 5, {}, { action: "vaciar" }, { action: "charge" }]) assert.equal((await enCaja(d.codigo, body)).status, 400, JSON.stringify(body));
});

test("de punta a punta: el stand cobra, la persona se reconoce, paga, y los dos lo ven", async () => {
  const d = await feria();
  const ana = await persona(d);
  const { data } = await enCaja(d.codigo, cobro(d));
  const { code } = data.charge;
  assert.deepEqual([data.charge.phase, data.charge.cents], ["open", 1000]);

  assert.equal((await fase(code.toLowerCase())).data.phase, "open", "la dirección también vale en minúsculas");
  const espera = fase(code, "open");
  const mirada = await enCuenta(code, { action: "look", proofs: [await proveLook(ana.celular, code)] });
  assert.deepEqual([mirada.data.passId, mirada.data.topUp], [ana.pass.id, 2000]);
  assert.equal((await espera).data.phase, "seen", "el celular del stand se entera sin preguntar");
  assert.deepEqual(await enCuenta(code, { action: "decline", proof: await proveLook(ana.celular, code) }), { status: 200, data: { ok: true } });
  assert.equal((await fase(code)).data.phase, "open");

  const paga = await enCuenta(code, { action: "pay", proof: await provePay(ana.celular, code, 1000) });
  assert.deepEqual([paga.status, paga.data.receipt.cents], [200, 1000]);
  const despues = (await fase(code, "open")).data;
  assert.deepEqual(Object.keys(despues).sort(), ["expiresAt", "paidAt", "phase"], "a quien pregunta sin firmar no se le dice cuánto era ni quién pagó");
  assert.equal(despues.paidAt, paga.data.receipt.paidAt, "el sello del stand y el de quien pagó dicen la misma hora");
  assert.equal((await enCaja(d.codigo, { action: "cancel", code })).data.error, "paying", "una cuenta paga no se anula");
  assert.deepEqual((await verCaja(d.codigo)).data.till.today, { count: 1, cents: 1000 });
});

test("cada negativa al pagar tiene su respuesta", async () => {
  const d = await feria();
  const [ana, beto] = [await persona(d), await persona(d, "Beto Privado")];
  const nuevo = async () => (await enCaja(d.codigo, cobro(d))).data.charge.code;
  const code = await nuevo();
  assert.deepEqual(await enCuenta(code, { action: "pay", proof: await provePay(ana.celular, code, 1) }), { status: 403, data: { error: "no_pass" } });
  assert.equal((await enCuenta(code, { action: "pay", proof: await provePay(ana.celular, code, 1000) })).status, 200);
  assert.deepEqual(await enCuenta(code, { action: "pay", proof: await provePay(beto.celular, code, 1000) }), { status: 409, data: { error: "taken" } });
  const anulada = await nuevo();
  await enCaja(d.codigo, { action: "cancel", code: anulada });
  assert.deepEqual(await enCuenta(anulada, { action: "pay", proof: await provePay(ana.celular, anulada, 1000) }), { status: 409, data: { error: "cancelled" } });
  for (const mal of ["ABCDEFGH23", "x", "..%2f"]) {
    assert.equal((await fase(mal)).status, 404);
    assert.equal((await enCuenta(mal, { action: "look", proofs: [] })).status, 404);
  }
  const otra = await nuevo();
  for (const body of [null, [], {}, { action: "pay" }, { action: "pay", proof: { passId: 5 } }, { action: "pay", proof: { passId: "A", signature: "x".repeat(500) } }, { action: "look" }]) {
    assert.equal((await enCuenta(otra, body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await enCuenta(otra, { action: "look", proofs: [null, 5, { passId: "x" }] })).data.passId, null);
});

test("la página muestra la cuenta mientras espera, y después solo en qué quedó", async () => {
  const d = await feria();
  const ana = await persona(d);
  const { code } = (await enCaja(d.codigo, cobro(d))).data.charge;
  const antes = await viewBill(code);
  assert.deepEqual([antes.stand.name, antes.bill.cents, antes.event.name], ["Luna Estudio", 1000, d.event.name]);
  assert.equal(antes.signUp, `/e/${d.event.slug}/inscripcion?entrada=${d.ticket.id}`, "con una sola entrada gratis se va derecho a inscribirse");
  await enCuenta(code, { action: "pay", proof: await provePay(ana.celular, code, 1000) });
  const despues = await viewBill(code);
  assert.deepEqual([despues.phase, despues.bill], ["paid", null], "lo que compró alguien no lo ve quien tenga el enlace");
  assert.equal(await viewBill("ABCDEFGH23"), null);

  process.env.RUMBO_LIST_ONLY_EVENTS = d.event.slug;
  try {
    assert.equal((await viewBill(code)).signUp, null, "a un evento por lista no se manda a nadie a inscribirse");
  } finally {
    delete process.env.RUMBO_LIST_ONLY_EVENTS;
  }
  await repo.createTicketType({ eventId: d.event.id, name: "Otra", priceUsdc: 0 });
  assert.equal((await viewBill(code)).signUp, `/e/${d.event.slug}`, "con dos para elegir, a la página del evento");
});

test("las ventas las ve quien organiza, con su clave, y la planilla la baja el stand: sin nadie que compró", async () => {
  const d = await feria();
  const ana = await persona(d);
  const { code } = (await enCaja(d.codigo, cobro(d))).data.charge;
  await enCuenta(code, { action: "pay", proof: await provePay(ana.celular, code, 1000) });
  const pedir = async (k) => leer(await ventas.GET(await pedido(`http://x/api?k=${k}`, { method: "GET" }), { params: Promise.resolve({ slug: d.event.slug }) }));
  assert.equal((await pedir("no-es")).status, 401);
  const panel = await pedir(await getOrCreateOrganizerKey(d.event.id));
  assert.deepEqual([panel.data.sales.count, panel.data.sales.cents, panel.data.sales.stands[0].name], [1, 1000, "Luna Estudio"]);

  const csv = await planilla.GET(await pedido("http://x/api?lang=en", { method: "GET" }), conCodigo(d.codigo));
  assert.match(csv.headers.get("content-disposition"), /^attachment; filename="ventas-luna-estudio-\d{4}-\d\d-\d\d\.csv"$/);
  const texto = await csv.text();
  assert.match(texto, /day,time,what they took,test dollars,receipt/);
  const visible = JSON.stringify([panel.data, (await verCaja(d.codigo)).data, texto]);
  for (const dato of [ana.person.name, ana.person.email, ana.pass.id, ana.llave.publicKey()]) assert.ok(!visible.includes(dato), dato);
  // Con el código de una cuenta y el enlace de cada credencial, que quien organiza tiene, se podría preguntar quién la pagó.
  assert.ok(!visible.includes(code), "lo vendido no trae el código de su cuenta");
});

test("en la otra edición no hay caja ni cuentas", async () => {
  const d = await feria();
  const { code } = (await enCaja(d.codigo, cobro(d))).data.charge;
  process.env.RUMBO_CHAIN = "solana";
  try {
    assert.deepEqual(await enCaja(d.codigo, cobro(d)), { status: 409, data: { error: "closed" } });
    assert.equal((await fase(code)).status, 404);
    assert.equal((await enCuenta(code, { action: "look", proofs: [] })).status, 404);
  } finally {
    delete process.env.RUMBO_CHAIN;
  }
});
