// Cuando se borran los datos de una persona, sus compras en los stands dejan de ser suyas: se va la marca que lo decía, y lo vendido
// queda igual al centavo. Desde ahí esa credencial no compra más, y a nadie se le dice que la cuenta la pagó otra persona.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { beforeEach, test } from "node:test";
import { capturarConsola, entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";
import { redDeCobros } from "./lib/red-de-cobros.mjs";

entornoDePrueba();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { rumboPass } = await import("../src/server/stellar.ts");
const { chargeNetwork } = await import("../src/server/cobros/red.ts");
const { createCharge, tillOf } = await import("../src/server/cobros/caja.ts");
const { lookAtCharge, payCharge } = await import("../src/server/cobros/pagar.ts");
const { getCharge } = await import("../src/server/cobros/tablas.ts");
const { buildSalesCsv, eventSales, salesTotal } = await import("../src/server/cobros/ventas.ts");
const { readSponsorReport } = await import("../src/server/informe/auspicio.ts");
const { borrarPase } = await import("../src/server/retencion/borrar.ts");
const { procesarEvento } = await import("../src/server/retencion/proceso.ts");
const { screenOf } = await import("../src/lib/cobros/pantalla.ts");
const { proveLook, provePay } = await import("../src/lib/cobros/firma.ts");
const { buildLiveGrant } = await import("../src/server/qr.ts");
const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
const stands = await import("../src/server/stands.ts");

rumboPass.info = async () => ({ capacity: 0 });
const [repo, db, dia] = [getRepo(), getDb(), 86_400_000];
let red;
beforeEach(() => {
  red = redDeCobros(chargeNetwork);
});

async function feria() {
  const datos = await eventoDePrueba(repo);
  const event = await repo.updateEvent(datos.event.id, { published: true });
  return { ...datos, event, stand: await stands.createStand(event, { name: "Luna Estudio" }, repo) };
}
async function persona(d, name) {
  const { person, pass } = await paseDePrueba(repo, d, { name });
  return { person, pass, celular: { passId: pass.id, seed: buildLiveGrant(pass.id, await getEventQrKeys(d.event.id)).seed } };
}
const cobrar = (d, cents) => createCharge(d.stand, d.event, { clientId: randomUUID(), lines: [], looseCents: cents, cents });
const pagar = async ({ code, cents }, { celular }) => payCharge(code, await provePay(celular, code, cents));
const mirar = async ({ code }, { celular }) => lookAtCharge(code, [await proveLook(celular, code)]);
const marcas = async (d) => (await db.all("SELECT code, payer_mark FROM stand_charges WHERE event_id = ? ORDER BY code", [d.event.id])).filter((r) => r.payer_mark !== null).map((r) => r.code);
const borrar = (quien, etapa = "solicitud") => db.transaction((tx) => borrarPase(tx, quien.pass.id, etapa, new Date().toISOString()));
/** Todo lo que se cuenta de lo vendido: la caja, el panel, la planilla y el informe. */
async function cuentas({ stand, event }) {
  const { generatedAt, ...informe } = await readSponsorReport(event);
  return JSON.stringify([await tillOf(stand, event), await eventSales(event), await salesTotal(event.id), await buildSalesCsv(stand, event, "es"), informe]);
}

test("a los noventa días ninguna venta dice quién compró, y las cuentas del stand quedan iguales al centavo", async (t) => {
  process.env.RUMBO_RETENTION = "enabled";
  t.after(() => delete process.env.RUMBO_RETENTION);
  const d = await feria();
  const [ana, beto] = [await persona(d, "Ana"), await persona(d, "Beto")];
  // Beto dejó que la comunidad le escriba: eso guarda su correo, y no lo que compró.
  await repo.updatePass(beto.pass.id, { contactConsent: true });
  const ventas = [];
  for (const [quien, cents] of [[ana, 1250], [beto, 300], [ana, 75]]) {
    const venta = await cobrar(d, cents);
    assert.equal((await pagar(venta, quien)).ok, true);
    ventas.push(venta);
  }
  const antes = await cuentas(d);
  const fin = Date.parse(d.event.startsAt) + dia;
  await db.run("UPDATE events SET ends_at = ? WHERE id = ?", [new Date(fin).toISOString(), d.event.id]);
  const correr = (dias) => procesarEvento(d.event.id, { ahora: fin + dias * dia, enviar: async () => true });
  await correr(89);
  assert.equal((await marcas(d)).length, 3, "antes del plazo cada quien abre su comprobante");
  assert.equal((await mirar(ventas[0], ana)).receipt.cents, 1250);

  assert.equal((await correr(90)).borrados, 2);
  assert.deepEqual(await marcas(d), []);
  assert.equal((await repo.getPassView(beto.pass.id)).person.email, beto.person.email);
  assert.equal(await cuentas(d), antes, "la caja, el panel, la planilla y el informe dicen lo mismo");
  assert.equal(red.transferencias.length, 3);

  // Quien pagó ya no abre su comprobante, y no se le dice que fue otra persona ni que no se le cobró.
  const mirada = await mirar(ventas[0], ana);
  assert.deepEqual([mirada.phase, mirada.mine, mirada.receipt, screenOf(mirada)], ["paid", false, null, "closed"]);
});

test("quien pide que borren lo suyo se lleva solo sus compras: las de los demás siguen siendo de cada quien", async () => {
  const [d, otra] = [await feria(), await feria()];
  const [ana, beto, caro] = [await persona(d, "Ana"), await persona(d, "Beto"), await persona(otra, "Caro")];
  const [deAna, deBeto, deCaro] = [await cobrar(d, 500), await cobrar(d, 700), await cobrar(otra, 900)];
  for (const [venta, quien] of [[deAna, ana], [deBeto, beto], [deCaro, caro]]) await pagar(venta, quien);
  await borrar(ana, "dieta");
  assert.ok((await mirar(deAna, ana)).receipt, "borrar la dieta no toca las compras");

  await borrar(ana);
  assert.deepEqual([await marcas(d), await marcas(otra)], [[deBeto.code], [deCaro.code]]);
  assert.equal((await mirar(deBeto, beto)).receipt.cents, 700);
  assert.deepEqual(await salesTotal(d.event.id), { count: 2, cents: 1200 });

  // Con esa credencial no se compra más: quedaría una marca nueva, que nadie volvería a borrar.
  const nueva = await cobrar(d, 100);
  assert.equal((await mirar(nueva, ana)).passId, null);
  assert.deepEqual(await pagar(nueva, ana), { ok: false, error: "no_pass" });
  assert.equal((await pagar(nueva, beto)).ok, true, "y la cuenta sigue ahí para otra persona");
});

for (const [que, hacer] of [["se borran sus datos", borrar], ["se da de baja su credencial", ({ pass }) => db.run("UPDATE passes SET revoked_at = ? WHERE id = ?", [new Date().toISOString(), pass.id])]]) {
  test(`si ${que} justo antes de mandar el pago, no sale nada`, async () => {
    const d = await feria();
    const ana = await persona(d, "Ana");
    const venta = await cobrar(d, 400);
    const { pay } = chargeNetwork;
    // Ya se había presentado, y el pago está armado y firmado: falta tomar la cuenta.
    chargeNetwork.pay = (orden, claim, ...mas) => pay(orden, async (tx) => (await hacer(ana), claim(tx)), ...mas);
    const { resultado } = await capturarConsola(() => pagar(venta, ana));
    assert.equal(resultado.ok, false);
    assert.equal(red.transferencias.length, 0);
    const { status, payerMark, txHash } = await getCharge(venta.code);
    assert.deepEqual([status, payerMark, txHash], ["open", null, null], "la cuenta sigue esperando a otra persona");
  });
}

test("si se borran sus datos con el pago en camino, la venta vale y a nadie se le dice que no pagó", async () => {
  const d = await feria();
  const ana = await persona(d, "Ana");
  red.demora = 80;
  const venta = await cobrar(d, 650);
  const pago = pagar(venta, ana);
  for (let i = 0; i < 200 && (await getCharge(venta.code)).status !== "paying"; i++) await new Promise((r) => setTimeout(r, 5));
  await borrar(ana);
  const enCamino = await mirar(venta, ana);
  assert.deepEqual([enCamino.phase, screenOf(enCamino)], ["paying", "paying"]);
  assert.deepEqual(await pago, { ok: false, error: "pending" }, "no se dice que la tomó otra persona");
  assert.equal(red.transferencias.length, 1);
  assert.deepEqual([(await tillOf(d.stand, d.event)).today, await marcas(d)], [{ count: 1, cents: 650 }, []]);
  assert.equal(screenOf(await mirar(venta, ana)), "closed");
});
