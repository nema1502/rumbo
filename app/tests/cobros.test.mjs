// El stand cobra, sin red: armar la cuenta con los precios de la base, pagarla una sola vez pase lo que pase (dos toques,
// dos personas, un corte antes o después de mandar, el servidor que se cae), quién puede pagar, y que nadie vea quién
// compró qué. La red es de mentira (lib/red-de-cobros.mjs): cuenta cada transferencia.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import { MOTOR, capturarConsola, entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";
import { redDeCobros } from "./lib/red-de-cobros.mjs";

entornoDePrueba();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { UsdcUnavailable } = await import("../src/server/stellar.ts");
const { chargeNetwork } = await import("../src/server/cobros/red.ts");
const { TillError, cancel, createCharge, dropProduct, saveProduct, tillOf } = await import("../src/server/cobros/caja.ts");
const { currentCharge, declineCharge, lookAtCharge, payCharge, waitForChange } = await import("../src/server/cobros/pagar.ts");
const { buyerKey, readyStandAccount } = await import("../src/server/cobros/cuentas.ts");
const { buildSalesCsv, eventSales, salesTotal } = await import("../src/server/cobros/ventas.ts");
const { readSponsorReport } = await import("../src/server/informe/auspicio.ts");
const { getCharge, getStandAccount, listProducts } = await import("../src/server/cobros/tablas.ts");
const { proveLook, provePay } = await import("../src/lib/cobros/firma.ts");
const { buildLiveGrant } = await import("../src/server/qr.ts");
const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
const { buildLivePayload } = await import("../src/lib/qr-live.ts");
const stands = await import("../src/server/stands.ts");

const repo = getRepo();
let red;
beforeEach(() => {
  red = redDeCobros(chargeNetwork);
});

/** Un evento publicado con un stand que vende dos cosas. */
async function feria({ publicado = true } = {}) {
  const datos = await eventoDePrueba(repo);
  const event = await repo.updateEvent(datos.event.id, { published: publicado });
  const stand = await stands.createStand(event, { name: "Luna Estudio" }, repo);
  await saveProduct(stand.id, { name: "Sticker", cents: 150 });
  await saveProduct(stand.id, { name: "Print", cents: 1000 });
  const mesa = await listProducts(stand.id);
  return { ...datos, event, stand, mesa, sticker: mesa[0], print: mesa[1] };
}

/** Una persona con su credencial en el celular (la semilla con la que firma) y la cuenta con la que paga. */
async function persona(d, nombre = "Ana Prueba", email) {
  const { person, pass } = await paseDePrueba(repo, d, { name: nombre, email });
  const { seed } = buildLiveGrant(pass.id, await getEventQrKeys(d.event.id));
  return { person, pass, cuenta: await buyerKey(pass), celular: { passId: pass.id, seed } };
}

const cobrar = (d, { lines = [{ id: d.print.id, qty: 1 }], looseCents = 0, cents = 1000, clientId = randomUUID() } = {}) => createCharge(d.stand, d.event, { clientId, lines, looseCents, cents });
const pagar = async (cobro, quien, cents = cobro.cents) => payCharge(cobro.code, await provePay(quien.celular, cobro.code, cents));
const mirar = async (cobro, ...quienes) => lookAtCharge(cobro.code, await Promise.all(quienes.map((q) => proveLook(q.celular, cobro.code))));
const conCodigo = (code) => (error) => error instanceof TillError && error.code === code;
/** Como si el pago hubiera salido hace rato y quien lo mandó ya no estuviera. */
const envejecer = (cobro, segundos = 30) => getDb().run("UPDATE stand_charges SET tx_built_at = ? WHERE code = ?", [new Date(Date.now() - segundos * 1000).toISOString(), cobro.code]);
const vencer = (cobro) => getDb().run("UPDATE stand_charges SET expires_at = ? WHERE code = ?", [new Date(Date.now() - 1000).toISOString(), cobro.code]);
const callado = (fn) => capturarConsola(fn).then(({ resultado }) => resultado);
const hasta = async (listo) => {
  for (let i = 0; i < 200 && !(await listo()); i++) await new Promise((r) => setTimeout(r, 10));
};

// ---------- La mesa y la cuenta ----------

test("la mesa: hasta doce productos, también si dos celulares suman a la vez, y sin precios que no valen", async () => {
  const d = await feria();
  for (let i = 0; i < 9; i++) await saveProduct(d.stand.id, { name: `Pin ${i}`, cents: 200 });
  const dos = await Promise.allSettled([saveProduct(d.stand.id, { name: "Uno", cents: 100 }), saveProduct(d.stand.id, { name: "Otro", cents: 100 })]);
  assert.deepEqual(dos.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.equal((await listProducts(d.stand.id)).length, 12);
  await assert.rejects(saveProduct(d.stand.id, { name: "Trece", cents: 100 }), conCodigo("full"));

  for (const cents of [0, -5, 1.5, 50_001, NaN, "300", null]) await assert.rejects(saveProduct(d.stand.id, { id: d.print.id, name: "Print", cents }), conCodigo("invalid_price"), String(cents));
  for (const name of ["", "   ", "\u200b", null, 7]) await assert.rejects(saveProduct(d.stand.id, { id: d.print.id, name, cents: 100 }), conCodigo("invalid_name"), String(name));
  await saveProduct(d.stand.id, { id: d.print.id, name: "  Print   grande con marco y mucho más ", cents: 1200 });
  assert.deepEqual((await listProducts(d.stand.id))[1], { id: d.print.id, name: "Print grande con marco y", cents: 1200, tone: 1 }, "cambiar el nombre o el precio no le cambia el color");

  const otra = await feria();
  await assert.rejects(saveProduct(otra.stand.id, { id: d.print.id, name: "Ajeno", cents: 1 }), conCodigo("not_found"), "un stand no toca la mesa de otro");
  await assert.rejects(dropProduct(otra.stand.id, d.print.id), conCodigo("not_found"));
  await dropProduct(d.stand.id, d.print.id);
  assert.equal((await listProducts(d.stand.id)).length, 11);
});

test("el precio lo pone la base: si lo que vio el stand no suma lo mismo, no se cobra", async () => {
  const d = await feria();
  const lines = [{ id: d.sticker.id, qty: 2 }, { id: d.print.id, qty: 1 }];
  const cobro = await cobrar(d, { lines, looseCents: 250, cents: 1550 });
  assert.deepEqual([cobro.cents, cobro.phase, cobro.items.length], [1550, "open", 3]);
  assert.match(cobro.code, /^[A-Z2-7]{10}$/);
  await assert.rejects(cobrar(d, { lines, cents: 1 }), conCodigo("changed"), "un celular alterado no elige cuánto");
  await saveProduct(d.stand.id, { id: d.print.id, name: "Print", cents: 1100 });
  await assert.rejects(cobrar(d, { lines, cents: 1300 }), conCodigo("changed"), "otro celular cambió el precio");
  assert.equal((await getCharge(cobro.code)).cents, 1550, "lo que ya estaba armado queda como se armó");
  const ajeno = await feria();
  await assert.rejects(cobrar(d, { lines: [{ id: ajeno.print.id, qty: 1 }], cents: 1000 }), conCodigo("changed"), "ni un producto de otro stand");
});

test("una cuenta con montos o cantidades raras no se arma", async () => {
  const d = await feria();
  const linea = (qty) => [{ id: d.sticker.id, qty }];
  for (const qty of [0, -1, 1.5, 100, "1", null, NaN]) await assert.rejects(cobrar(d, { lines: linea(qty), cents: 150 }), conCodigo("bad_request"), String(qty));
  await assert.rejects(cobrar(d, { lines: [...linea(1), ...linea(1)], cents: 300 }), conCodigo("bad_request"), "la misma cosa dos veces");
  for (const looseCents of [-100, 0.0000001, 12.5, NaN, 50_001, 2 ** 60, "100", "1,5"]) await assert.rejects(cobrar(d, { lines: [], looseCents, cents: 100 }), conCodigo("bad_request"), String(looseCents));
  for (const lines of [null, "x", {}, Array.from({ length: 13 }, () => ({ id: "x", qty: 1 }))]) await assert.rejects(createCharge(d.stand, d.event, { clientId: randomUUID(), lines, cents: 1 }), conCodigo("bad_request"));
  await assert.rejects(cobrar(d, { lines: [], cents: 0 }), conCodigo("empty"));
  await assert.rejects(cobrar(d, { lines: [{ id: d.print.id, qty: 51 }], cents: 51_000 }), conCodigo("too_much"));
  for (const clientId of ["", "corto", null, 5, "x".repeat(65), "con espacios y ñ"]) await assert.rejects(cobrar(d, { clientId }), conCodigo("bad_request"));
});

test("pedir el mismo cobro dos veces porque se cortó la señal es un solo cobro, y el id de otro stand no muestra nada", async () => {
  const [d, otra] = [await feria(), await feria()];
  const clientId = randomUUID();
  const [uno, dos] = await Promise.all([cobrar(d, { clientId }), cobrar(d, { clientId })]);
  assert.equal(uno.code, dos.code);
  await assert.rejects(cobrar(otra, { clientId }), conCodigo("bad_request"));
});

test("no se cobra en un borrador, ni cuando el evento ya terminó, ni sin parar", async () => {
  const borrador = await feria({ publicado: false });
  await assert.rejects(cobrar(borrador), conCodigo("closed"));
  const d = await feria();
  await assert.rejects(createCharge(d.stand, { ...d.event, startsAt: "2020-01-01T09:00:00-04:00", endsAt: null }, { clientId: randomUUID(), lines: [{ id: d.print.id, qty: 1 }], cents: 1000 }), conCodigo("closed"));
  assert.equal((await tillOf(d.stand, d.event)).open, true);
  for (let i = 0; i < 20; i++) await cobrar(d);
  await assert.rejects(cobrar(d), conCodigo("too_many"), "veinte cuentas esperando a la vez es demasiado");
  process.env.RUMBO_CHAIN = "solana";
  try {
    await assert.rejects(cobrar(d), conCodigo("closed"), "en la otra edición no se ofrece");
    assert.equal(await eventSales(d.event), null);
  } finally {
    delete process.env.RUMBO_CHAIN;
  }
});

test("lo que nadie pagó se borra al rato, también lo de un stand que ya no cobra; lo vendido queda", async () => {
  const d = await feria();
  const ana = await persona(d);
  const [vieja, vendida] = [await cobrar(d), await cobrar(d)];
  assert.equal((await pagar(vendida, ana)).ok, true);
  const hace2h = new Date(Date.now() - 2 * 3600_000).toISOString();
  await getDb().run("UPDATE stand_charges SET expires_at = ? WHERE stand_id = ?", [hace2h, d.stand.id]);
  const otro = await stands.createStand(d.event, { name: "Kiosco Kawaii" }, repo);
  await createCharge(otro, d.event, { clientId: randomUUID(), lines: [], looseCents: 100, cents: 100 });
  assert.equal(await getCharge(vieja.code), null);
  assert.equal((await getCharge(vendida.code)).status, "paid");
});

test("armar cobros sin parar desde muchos stands no llena la base: un evento guarda hasta veinte mil sin pagar", async () => {
  const [d, otra] = [await feria(), await feria()];
  const ana = await persona(d);
  assert.equal((await pagar(await cobrar(d), ana)).ok, true);
  const vence = new Date(Date.now() + 60_000).toISOString();
  const [hora, json] = MOTOR === "sqlite" ? ["?", "'[]'"] : ["CAST(? AS timestamptz)", "'[]'::jsonb"];
  await getDb().run(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 20000)
     INSERT INTO stand_charges (code, client_id, stand_id, event_id, items_json, cents, status, created_at, expires_at)
     SELECT 'X' || i, 'cliente-' || i, ?, ?, ${json}, 100, 'cancelled', ${hora}, ${hora} FROM n`,
    [d.stand.id, d.event.id, vence, vence],
  );
  await assert.rejects(cobrar(d), conCodigo("too_many"));
  assert.equal((await cobrar(otra)).phase, "open", "y no le toca a otro evento");
  await getDb().run("DELETE FROM stand_charges WHERE event_id = ? AND status = 'cancelled'", [d.event.id]);
  assert.equal((await cobrar(d)).phase, "open");
});

// ---------- Pagar una sola vez ----------

test("se paga con un toque: una transferencia por el monto justo, a la cuenta del stand, y el comprobante", async () => {
  const d = await feria();
  const ana = await persona(d);
  red.saldos.set(ana.cuenta.publicKey(), 200_000_000n);
  const cobro = await cobrar(d);
  const { ok, receipt } = await pagar(cobro, ana);
  assert.equal(ok, true);
  const cuenta = await getStandAccount(d.stand.id);
  assert.deepEqual(red.transferencias.map(({ de, a, cents }) => [de, a, cents]), [[ana.cuenta.publicKey(), cuenta.publicKey, 1000]]);
  assert.deepEqual([receipt.cents, receipt.stand.name, receipt.balance, receipt.items], [1000, "Luna Estudio", 1000, cobro.items]);
  assert.ok(receipt.url.endsWith(`/tx/${red.transferencias[0].hash}`));
  const { today, sales, accountUrl } = await tillOf(d.stand, d.event);
  assert.deepEqual([today, sales.length, accountUrl.endsWith(cuenta.publicKey)], [{ count: 1, cents: 1000 }, 1, true]);
});

test("cinco toques a la vez, o volver a pedirlo después, es un solo pago y el mismo comprobante", async () => {
  const d = await feria();
  const ana = await persona(d);
  red.demora = 20;
  const cobro = await cobrar(d);
  const todos = await Promise.all(Array.from({ length: 5 }, () => pagar(cobro, ana)));
  assert.equal(red.transferencias.length, 1);
  assert.deepEqual(new Set(todos.map((r) => r.receipt?.url)).size, 1);
  assert.equal((await pagar(cobro, ana)).receipt.url, todos[0].receipt.url);
  assert.equal(red.transferencias.length, 1);
});

test("dos personas a la vez: paga una sola, y a la otra no se le cobra ni se le dice quién fue", async () => {
  const d = await feria();
  const gente = await Promise.all([persona(d, "Ana"), persona(d, "Beto"), persona(d, "Caro")]);
  red.demora = 20;
  const cobro = await cobrar(d);
  const todos = await Promise.all(gente.map((p) => pagar(cobro, p)));
  assert.equal(red.transferencias.length, 1);
  assert.equal(todos.filter((r) => r.ok).length, 1);
  assert.deepEqual(todos.filter((r) => !r.ok), [{ ok: false, error: "taken" }, { ok: false, error: "taken" }]);
});

test("se cortó justo después de mandarlo: la red dice que entró, y queda pago", async () => {
  const d = await feria();
  const ana = await persona(d);
  red.guion = ["entra y se corta"];
  const cobro = await cobrar(d);
  const { ok } = await callado(() => pagar(cobro, ana));
  assert.equal(ok, true);
  assert.deepEqual([red.transferencias.length, red.armadas], [1, 1]);
});

test("el servidor se cae después de mandar y antes de anotarlo: quien mire después lo encuentra pago, sin mandar otro", async () => {
  const d = await feria();
  const ana = await persona(d);
  red.guion = ["entra y se cae el servidor"];
  const cobro = await cobrar(d);
  void pagar(cobro, ana);
  await hasta(async () => (await getCharge(cobro.code)).status === "paying" && red.transferencias.length === 1);
  assert.equal((await getCharge(cobro.code)).pending.hash, red.transferencias[0].hash, "el hash ya estaba anotado");
  // Recién mandado nadie pregunta: lo está esperando quien lo mandó.
  assert.equal((await currentCharge(cobro.code)).status, "paying");
  await envejecer(cobro);
  const { sales } = await tillOf(d.stand, d.event);
  assert.equal(sales.length, 1, "la caja del stand lo resuelve sola");
  assert.equal((await pagar(cobro, ana)).ok, true);
  assert.equal(red.transferencias.length, 1);
});

test("el servidor se cae antes de mandar: se manda el mismo pago, una vez, y no se arma otro", async () => {
  const d = await feria();
  const ana = await persona(d);
  red.guion = ["se cae el servidor"];
  const cobro = await cobrar(d);
  void pagar(cobro, ana);
  await hasta(async () => (await getCharge(cobro.code)).status === "paying");
  await envejecer(cobro);
  const { ok } = await pagar(cobro, ana);
  assert.equal(ok, true);
  assert.deepEqual([red.transferencias.length, red.armadas], [1, 1]);
});

test("un pago que ya no puede entrar suelta la cuenta: la puede pagar otra persona, una sola vez", async () => {
  const d = await feria();
  const [ana, beto] = [await persona(d, "Ana"), await persona(d, "Beto")];
  red.guion = ["se cae el servidor"];
  const cobro = await cobrar(d);
  void pagar(cobro, ana);
  await hasta(async () => (await getCharge(cobro.code)).status === "paying");
  assert.deepEqual(await pagar(cobro, beto), { ok: false, error: "taken" }, "mientras no se sepa, nadie más la paga");
  await envejecer(cobro, 90);
  red.vencidas = true;
  assert.equal((await pagar(cobro, beto)).ok, true);
  assert.deepEqual(red.transferencias.map((t) => t.de), [beto.cuenta.publicKey()]);
});

test("con la red llena el pago vence sin entrar: recién cuando se sabe se arma otro, solo, y se cobra una vez", async () => {
  const d = await feria();
  const [ana, beto] = [await persona(d, "Ana"), await persona(d, "Beto")];
  red.guion = ["vence sin entrar"];
  const cobro = await cobrar(d);
  const pago = pagar(cobro, ana);
  await hasta(async () => (await getCharge(cobro.code)).status === "paying");
  assert.deepEqual(await pagar(cobro, beto), { ok: false, error: "taken" });
  assert.equal(red.armadas, 1, "mientras puede entrar, nadie arma otro");
  red.vencidas = true;
  await envejecer(cobro, 90);
  assert.equal((await pago).ok, true);
  assert.deepEqual([red.transferencias.length, red.armadas], [1, 2]);
});

test("la red rechaza el pago: se arma de nuevo, y a la tercera se dice que no se cobró", async () => {
  const d = await feria();
  const ana = await persona(d);
  red.guion = ["rechazada"];
  const uno = await cobrar(d);
  assert.equal((await callado(() => pagar(uno, ana))).ok, true);
  assert.deepEqual([red.transferencias.length, red.armadas], [1, 2]);
  red.guion = ["rechazada", "rechazada", "rechazada"];
  const dos = await cobrar(d);
  assert.deepEqual(await callado(() => pagar(dos, ana)), { ok: false, error: "network" });
  assert.equal((await getCharge(dos.code)).status, "open", "sigue esperando: se puede volver a intentar");
  assert.equal(red.transferencias.length, 1);
});

test("si no se sabe cómo terminó, se dice que no se sabe, y la cuenta queda tomada", async () => {
  const d = await feria();
  const [ana, beto] = [await persona(d, "Ana"), await persona(d, "Beto")];
  red.guion = ["se corta sin llegar"];
  const cobro = await cobrar(d);
  assert.deepEqual(await callado(() => pagar(cobro, ana)), { ok: false, error: "pending" });
  assert.deepEqual(await pagar(cobro, beto), { ok: false, error: "taken" });
  // Con la red caída tampoco se suelta: preguntar y no recibir respuesta no prueba nada.
  await envejecer(cobro, 90);
  red.caida = true;
  assert.equal((await callado(() => currentCharge(cobro.code))).status, "paying");
});

test("sin red desde el principio no se cobra nada, y sin nadie que venda USDC de prueba se dice", async () => {
  const d = await feria();
  const ana = await persona(d);
  await readyStandAccount(d.stand.id);
  const cobro = await cobrar(d);
  red.caida = true;
  assert.deepEqual(await callado(() => pagar(cobro, ana)), { ok: false, error: "network" });
  red.caida = false;
  chargeNetwork.pay = async () => {
    throw new UsdcUnavailable("no_path", "nadie vende");
  };
  assert.deepEqual(await callado(() => pagar(cobro, ana)), { ok: false, error: "no_usdc" });
  assert.equal((await getCharge(cobro.code)).status, "open");
});

test("vencida o anulada no se paga; y una que se está pagando no se anula", async () => {
  const d = await feria();
  const ana = await persona(d);
  const vencida = await cobrar(d);
  await vencer(vencida);
  assert.deepEqual(await pagar(vencida, ana), { ok: false, error: "expired" });

  const anulada = await cobrar(d);
  const otra = await feria();
  await assert.rejects(cancel(otra.stand, anulada.code), conCodigo("not_found"), "un stand no anula lo de otro");
  await cancel(d.stand, anulada.code);
  await cancel(d.stand, anulada.code);
  assert.deepEqual(await pagar(anulada, ana), { ok: false, error: "cancelled" });

  red.demora = 60;
  const enCurso = await cobrar(d);
  const pago = pagar(enCurso, ana);
  await hasta(async () => (await getCharge(enCurso.code)).status === "paying");
  await vencer(enCurso);
  await assert.rejects(cancel(d.stand, enCurso.code), conCodigo("paying"));
  await assert.rejects(stands.deleteStand(d.stand.id), (e) => e.code === "has_sales", "con un pago en camino, el stand tampoco se saca");
  assert.equal((await pago).ok, true, "la que ya se estaba pagando termina, aunque pase la hora");
  await assert.rejects(cancel(d.stand, enCurso.code), conCodigo("paying"));
  assert.equal(red.transferencias.length, 1);
});

// ---------- Quién puede pagar ----------

test("sin la firma de una credencial de este evento no se paga nada", async () => {
  const [d, otra] = [await feria(), await feria()];
  const [ana, beto, ajena] = [await persona(d, "Ana"), await persona(d, "Beto"), await persona(otra, "Ajena")];
  const cobro = await cobrar(d);
  const buena = await provePay(ana.celular, cobro.code, 1000);
  const qrDeLaPuerta = (await buildLivePayload(buildLiveGrant(ana.pass.id, await getEventQrKeys(d.event.id)), Date.now())).split(".").at(-1);
  const intentos = {
    "la firma de mirar": await proveLook(ana.celular, cobro.code),
    "otro monto": await provePay(ana.celular, cobro.code, 1),
    "la firma de otra cuenta": await provePay(ana.celular, "ABCDEFGH23", 1000),
    "la firma de Ana con el pase de Beto": { ...buena, passId: beto.pass.id },
    "una credencial de otro evento": await provePay(ajena.celular, cobro.code, 1000),
    "el QR que se muestra en la puerta": { passId: ana.pass.id, signature: qrDeLaPuerta },
    "nada": { passId: ana.pass.id, signature: "" },
    "basura": { passId: ana.pass.id, signature: "%%%" },
    "un pase que no existe": { passId: "ZZZZZZZZ", signature: buena.signature },
    "otra cosa": { passId: "../../x", signature: buena.signature },
  };
  for (const [que, prueba] of Object.entries(intentos)) assert.deepEqual(await payCharge(cobro.code, prueba), { ok: false, error: "no_pass" }, que);
  assert.deepEqual(await payCharge("ABCDEFGH23", buena), { ok: false, error: "not_found" });
  await repo.updatePass(beto.pass.id, { status: "pending" });
  assert.deepEqual(await pagar(cobro, beto), { ok: false, error: "no_pass" }, "una credencial sin activar tampoco");
  await getDb().run("UPDATE passes SET revoked_at = ? WHERE id = ?", [new Date().toISOString(), ana.pass.id]);
  assert.deepEqual(await pagar(cobro, ana), { ok: false, error: "no_pass" }, "ni una dada de baja");
  assert.equal(red.armadas, 0);
});

test("con el correo de otra persona, anotada en otro evento, no se gasta lo que ella tiene en este", async () => {
  const [d, ajena] = [await feria(), await feria()];
  const correo = `ana-${randomUUID()}@example.com`;
  const ana = await persona(d, "Ana", correo);
  red.saldos.set(ana.cuenta.publicKey(), 200_000_000n);
  // Quien arma la otra feria la anota con su correo y se queda con esa credencial: es la misma persona para la base.
  const impostora = await persona(ajena, "Ana", correo);
  assert.equal(impostora.person.id, ana.person.id);
  assert.equal((await mirar(await cobrar(ajena), impostora)).balance, 0, "ni ve cuánto tiene");
  assert.equal((await pagar(await cobrar(ajena), impostora)).ok, true);
  assert.equal(red.saldos.get(ana.cuenta.publicKey()), 200_000_000n, "lo de Ana sigue entero");
  assert.notEqual(red.transferencias[0].de, ana.cuenta.publicKey());
});

test("la cuenta con la que se compra es siempre la misma para esa credencial, y no aparece en ninguna otra parte", async () => {
  const d = await feria();
  const ana = await persona(d);
  assert.equal((await buyerKey(ana.pass)).publicKey(), ana.cuenta.publicKey());
  assert.notEqual((await persona(d, "Beto")).cuenta.publicKey(), ana.cuenta.publicKey());
  assert.notEqual(ana.pass.account, ana.cuenta.publicKey(), "no es la que está en el contrato, que quien organiza conoce");
  await pagar(await cobrar(d), ana);
  assert.equal(await repo.getDevAccount(ana.person.id), null, "ni es la de su persona");
});

test("una copia de la base tampoco dice quién compró qué, y quien pagó igual vuelve a abrir su comprobante", async () => {
  const d = await feria();
  const [ana, beto] = [await persona(d, "Ana Privada"), await persona(d, "Beto")];
  const cobros = [await cobrar(d), await cobrar(d)];
  for (const cobro of cobros) await pagar(cobro, ana);
  const tablas = JSON.stringify([await getDb().all("SELECT * FROM stand_charges WHERE event_id = ?", [d.event.id]), await getDb().all("SELECT stand_id, public_key FROM stand_accounts")]);
  for (const dato of [ana.pass.id, ana.person.id, ana.person.name, ana.cuenta.publicKey(), ana.cuenta.secret()]) assert.ok(!tablas.includes(dato), dato);
  const [una, otra] = await Promise.all(cobros.map((c) => getCharge(c.code)));
  assert.notEqual(una.payerMark, otra.payerMark, "ni que las dos son de la misma persona");
  assert.equal((await mirar(cobros[0], ana)).receipt.cents, 1000);
  assert.equal((await mirar(cobros[0], beto)).receipt, null);
});

test("al leer el QR se elige la credencial de este evento entre las del celular, y el stand se entera", async () => {
  const [d, otra] = [await feria(), await feria()];
  const [ana, ajena] = [await persona(d, "Ana"), await persona(otra, "Ana en otro evento")];
  const cobro = await cobrar(d);
  assert.deepEqual(await mirar(cobro, ajena), { phase: "open", passId: null, choose: [], mine: false, balance: null, topUp: 0, receipt: null }, "con la de otro evento, a inscribirse");
  assert.equal((await currentCharge(cobro.code)).seenAt, null, "y al stand no se le avisa nada");

  const primera = await mirar(cobro, ajena, ana);
  assert.deepEqual([primera.passId, primera.balance, primera.topUp], [ana.pass.id, 0, 2000], "la primera compra carga veinte");
  assert.equal((await waitForChange(cobro.code, "open", 50)).phase, "seen");
  await declineCharge(cobro.code, await proveLook(ajena.celular, cobro.code));
  assert.equal((await waitForChange(cobro.code, null, 0)).phase, "seen", "el no de otra persona no cuenta");
  await declineCharge(cobro.code, await proveLook(ana.celular, cobro.code));
  assert.equal((await waitForChange(cobro.code, "seen", 50)).phase, "open");

  red.saldos.set(ana.cuenta.publicKey(), 50_000_000n);
  assert.deepEqual(await mirar(cobro, ana).then((m) => [m.balance, m.topUp]), [500, 2000]);
  red.saldos.set(ana.cuenta.publicKey(), 150_000_000n);
  assert.deepEqual(await mirar(cobro, ana).then((m) => [m.balance, m.topUp]), [1500, 0]);
  red.caida = true;
  assert.deepEqual(await mirar(cobro, ana).then((m) => [m.passId, m.balance]), [ana.pass.id, null], "sin poder leer el saldo se paga igual");
});

test("con dos credenciales del evento en el mismo celular no se adivina quién paga: se elige, y después se mira solo esa", async () => {
  const [d, otra] = [await feria(), await feria()];
  const [ana, hijo, ajena] = [await persona(d, "Ana"), await persona(d, "Su hijo"), await persona(otra, "Ana en otro evento")];
  red.saldos.set(hijo.cuenta.publicKey(), 30_000_000n);
  const cobro = await cobrar(d);
  for (const orden of [[ana, ajena, hijo], [hijo, ana]]) {
    const { passId, choose, balance, receipt } = await mirar(cobro, ...orden);
    assert.deepEqual([passId, balance, receipt], [null, null, null]);
    assert.deepEqual([...choose].sort(), [ana.pass.id, hijo.pass.id].sort(), "solo las de este evento");
  }
  assert.equal((await waitForChange(cobro.code, null, 0)).phase, "seen", "el stand se entera igual");
  assert.deepEqual(await mirar(cobro, hijo).then((m) => [m.passId, m.choose, m.balance]), [hijo.pass.id, [], 300]);
  assert.deepEqual(await mirar(cobro, ana, ana).then((m) => [m.passId, m.choose]), [ana.pass.id, []], "la misma guardada dos veces es una");
});

test("el comprobante lo vuelve a abrir quien pagó, y nadie más", async () => {
  const d = await feria();
  const [ana, beto] = [await persona(d, "Ana"), await persona(d, "Beto")];
  const cobro = await cobrar(d);
  await pagar(cobro, ana);
  assert.equal((await mirar(cobro, ana)).receipt.cents, 1000);
  assert.equal((await mirar(cobro, ana)).mine, true);
  const ajeno = await mirar(cobro, beto);
  assert.deepEqual([ajeno.phase, ajeno.mine, ajeno.receipt], ["paid", false, null]);
  const compartido = await mirar(cobro, beto, ana);
  assert.deepEqual([compartido.passId, compartido.receipt?.cents], [ana.pass.id, 1000], "con las dos credenciales en el mismo celular, sale el de quien pagó");
});

test("esperar un cambio contesta apenas cambia, y una cuenta que no existe no espera", async () => {
  const d = await feria();
  const ana = await persona(d);
  const cobro = await cobrar(d);
  const espera = waitForChange(cobro.code, "open", 5000);
  await pagar(cobro, ana);
  assert.equal((await espera).phase, "paid");
  assert.equal(await waitForChange("ABCDEFGH23", "open", 5000), null);
  const inicio = Date.now();
  await waitForChange((await cobrar(d)).code, "open", 100);
  assert.ok(Date.now() - inicio >= 90, "sin cambios espera lo que se le dijo");
});

// ---------- La cuenta del stand y lo vendido ----------

test("la cuenta del stand nace una sola vez, con su llave cifrada donde corresponde y fuera de todo lo que se manda", async () => {
  const d = await feria();
  const cuentas = await Promise.all([readyStandAccount(d.stand.id), readyStandAccount(d.stand.id), readyStandAccount(d.stand.id)]);
  assert.equal(new Set(cuentas).size, 1);
  assert.deepEqual(red.abiertas, [cuentas[0]]);
  await readyStandAccount(d.stand.id);
  assert.equal(red.abiertas.length, 1, "la segunda vez ni le pregunta a la red");
  const { secret_key: guardada } = await getDb().one("SELECT secret_key FROM stand_accounts WHERE stand_id = ?", [d.stand.id]);
  if (MOTOR === "sqlite") assert.match(guardada, /^S[A-Z2-7]{55}$/);
  else assert.ok(guardada instanceof Uint8Array && !Buffer.from(guardada).toString("latin1").includes("S".repeat(1) + cuentas[0].slice(1, 9)), "en Postgres va cifrada");
  assert.doesNotMatch(JSON.stringify([await tillOf(d.stand, d.event), await eventSales(d.event)]), /\bS[A-Z2-7]{55}\b/);
});

test("si la cuenta del stand no se pudo abrir, el próximo intento sigue con la misma", async () => {
  const d = await feria();
  red.caida = true;
  await assert.rejects(readyStandAccount(d.stand.id));
  const primera = (await getStandAccount(d.stand.id)).publicKey;
  red.caida = false;
  assert.equal(await readyStandAccount(d.stand.id), primera);
});

test("quien organiza ve cada stand y el total; quien auspicia, solo el total; y nadie ve quién compró", async () => {
  const d = await feria();
  const otro = await stands.createStand(d.event, { name: "Kiosco Kawaii" }, repo);
  await stands.createStand(d.event, { name: "Sin ventas" }, repo);
  assert.deepEqual([await salesTotal(d.event.id), (await eventSales(d.event)).count], [null, 0]);
  const [ana, beto] = [await persona(d, "Ana Privada"), await persona(d, "Beto Privado")];
  await pagar(await cobrar(d), ana);
  await pagar(await cobrar(d, { lines: [{ id: d.sticker.id, qty: 3 }], cents: 450 }), beto);
  const suelto = await createCharge(otro, d.event, { clientId: randomUUID(), lines: [], looseCents: 2050, cents: 2050 });
  await pagar(suelto, beto);
  await cobrar(d); // sin pagar: no cuenta

  const ventas = await eventSales(d.event);
  assert.deepEqual([ventas.count, ventas.cents], [3, 3500]);
  assert.deepEqual(ventas.stands.map((s) => [s.name, s.count, s.cents]), [["Kiosco Kawaii", 1, 2050], ["Luna Estudio", 2, 1450]]);
  assert.deepEqual(await salesTotal(d.event.id), { count: 3, cents: 3500 });
  const informe = await readSponsorReport(d.event);
  assert.deepEqual([informe.sales, informe.stands.map((s) => Object.keys(s).join())], [{ count: 3, cents: 3500 }, Array(3).fill("id,name,visits")], "en el informe, cuánto vendió cada uno no está");
  for (const stand of ventas.stands) assert.equal(red.saldos.get(stand.account.address), BigInt(stand.cents) * 100_000n, "lo que dice el panel es lo que hay en la red");

  const visible = JSON.stringify([ventas, await tillOf(d.stand, d.event), await buildSalesCsv(d.stand, d.event, "es")]);
  for (const { person, pass, cuenta } of [ana, beto]) for (const dato of [person.name, person.email, pass.id, cuenta.publicKey()]) assert.ok(!visible.includes(dato), dato);
  await assert.rejects(stands.deleteStand(d.stand.id), (e) => e.code === "has_sales");
  await assert.rejects(getDb().run("DELETE FROM stands WHERE id = ?", [d.stand.id]), /foreign key/i, "la base tampoco deja, aunque lo pida una versión anterior de la app");
  assert.ok(await getStandAccount(d.stand.id), "la llave de esa cuenta sigue");

  const [sinVender] = (await stands.listStands(d.event.id)).filter((s) => s.name === "Sin ventas");
  await createCharge(sinVender, d.event, { clientId: randomUUID(), lines: [], looseCents: 100, cents: 100 });
  await readyStandAccount(sinVender.id);
  await stands.deleteStand(sinVender.id);
  assert.equal(await stands.getStand(sinVender.id), null, "uno que cobró y nadie le pagó se saca como siempre");
});

test("la planilla: una fila por venta, con la hora del evento, y sin fórmulas", async () => {
  const d = await feria();
  const ana = await persona(d);
  await saveProduct(d.stand.id, { name: "=1+1", cents: 250 });
  const trampa = (await listProducts(d.stand.id)).at(-1);
  await pagar(await cobrar(d, { lines: [{ id: trampa.id, qty: 1 }, { id: d.print.id, qty: 2 }], looseCents: 50, cents: 2300 }), ana);
  await getDb().run("UPDATE stand_charges SET paid_at = ? WHERE stand_id = ?", ["2026-12-20T01:30:00.000Z", d.stand.id]);
  const [cabecera, fila] = (await buildSalesCsv(d.stand, d.event, "es")).slice(1).trim().split("\r\n");
  assert.equal(cabecera, "día,hora,qué se llevó,dólares de prueba,comprobante");
  assert.ok(fila.startsWith('2026-12-19,21:30:00,"1 =1+1, 2 Print, Monto suelto",23,https://stellar.expert/explorer/testnet/tx/'), fila);
  assert.match(await buildSalesCsv(d.stand, d.event, "en"), /Other amount",23,/);
});
