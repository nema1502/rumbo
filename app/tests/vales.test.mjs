import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { createStand, deleteStand, recordVisit, updateStand, setRouteGoal } = await import("../src/server/stands.ts");
const { availableGifts, issueVoucher, claimVoucher } = await import("../src/server/vales.ts");
const repo = getRepo();

async function setup(stock = 1) {
  const d = await eventoDePrueba(repo);
  const event = d.event.id;
  const { id: prize } = await repo.createBenefit({ eventId: event, name: "Premio", kind: "prize", stock });
  await repo.linkBenefit(d.ticket.id, prize, 1);
  const pass = async () => (await paseDePrueba(repo, d)).pass.id;
  const id = await pass();
  const offered = async () => (await availableGifts(await repo.getEventById(event), await repo.listBenefits(event))).some((gift) => gift.id === prize && gift.ticketTypeIds.includes(d.ticket.id));
  return { ...d, event, prize, pass, id, offered, issue: (p = id, stand) => issueVoucher(event, p, prize, stand) };
}

test("un vale da el premio una sola vez al pase elegido, sin canjearlo", async () => {
  const { issue, id, pass, prize } = await setup(null);
  const other = await pass();
  const before = await repo.listPassBenefits(id);
  const token = await issue();
  assert.match(token, /^[\w-]{43}$/);
  assert.equal(await claimVoucher(token + "x"), null);
  assert.deepEqual(await repo.listPassBenefits(id), before);
  assert.deepEqual((await Promise.all([claimVoucher(token), claimVoucher(token)])).sort(), ["Premio", null]);
  assert.equal(await claimVoucher(token), null);
  assert.equal(await issue(), null);
  const benefits = await repo.listPassBenefits(id);
  assert.equal(benefits.length, before.length + 1);
  assert.equal(benefits.find(b => b.id === prize).chainIndex, 1);
  assert.ok(!(await repo.listPassBenefits(other)).some(b => b.id === prize));
  assert.deepEqual(await repo.listRedemptionsForPass(id), []);
});

test("un QR que se cerró se vuelve a hacer, no deja el lugar tomado, y sirve solo el último", async () => {
  const { issue, pass, offered } = await setup(1);
  const cerrado = await issue();
  const otra = await pass();
  assert.equal(await offered(), true, "nadie lo confirmó: sigue habiendo uno");
  const deOtra = await issue(otra);
  assert.ok(deOtra, "y se le puede dar a otra persona");
  const [a, b] = await Promise.all([issue(), issue()]);
  assert.equal(await claimVoucher(cerrado), null, "el que se cerró ya no sirve");
  assert.deepEqual((await Promise.all([claimVoucher(a), claimVoucher(b)])).sort(), ["Premio", null], "de dos hechos a la vez, uno");
  assert.equal(await claimVoucher(deOtra), null, "había uno solo, y lo tiene quien confirmó primero");
  assert.equal(await offered(), false);
  assert.equal(await issue(otra), null);
});

test("con diez QR a la vez y un tope de tres, salen tres", async () => {
  const { issue, pass } = await setup(3);
  const tokens = [await issue()];
  while (tokens.length < 10) tokens.push(await issue(await pass()));
  assert.ok(tokens.every(Boolean));
  const salieron = await Promise.all(tokens.map((token) => claimVoucher(token)));
  assert.equal(salieron.filter(Boolean).length, 3);
});

test("cuenta para el tope lo que se dio por otro lado; lo de una baja vuelve, salvo que ya lo haya retirado", async () => {
  const { issue, id, pass, prize, event, offered } = await setup(1);
  const token = await issue();
  await repo.grantBenefit(id, prize, "manual");
  assert.equal(await claimVoucher(token), null, "ya lo tiene, por su equipo");
  assert.equal(await offered(), false);
  await repo.revokePass(event, id);
  assert.equal(await offered(), true, "se dio de baja sin retirarlo");
  const beto = await pass();
  assert.equal(await claimVoucher(await issue(beto)), "Premio");
  await repo.recordRedemption({ eventId: event, passId: beto, benefitId: prize });
  await repo.revokePass(event, beto);
  assert.equal(await offered(), false, "ese ya se entregó");
  assert.equal(await issue(await pass()), null);
});

test("el stand exige visita, vínculo vigente y tope, no permiso de contacto", async () => {
  const { issue, event, id, prize, ticket, pass } = await setup(null);
  const stand = await createStand(await repo.getEventById(event), { name: "Mesa", benefitId: prize });
  const give = () => issue(id, stand.id);
  await repo.updateBenefit(prize, { stock: 1 });
  assert.equal(await give(), null);
  await recordVisit({ standId: stand.id, passId: id, clientId: "visita", scannerId: "mesa", scannedAt: new Date().toISOString() });
  await repo.updateBenefit(prize, { stock: null });
  assert.equal(await give(), null);
  await repo.updateBenefit(prize, { stock: 1 });
  const other = await repo.createBenefit({ eventId: event, name: "Otro", kind: "prize", stock: 1 });
  await repo.linkBenefit(ticket.id, other.id, 2);
  assert.equal(await issueVoucher(event, id, other.id, stand.id), null);
  const token = await give();
  assert.ok(token);
  await updateStand(stand.id, { benefitId: other.id });
  assert.equal(await claimVoucher(token), null);
  assert.equal(await claimVoucher(await issueVoucher(event, id, other.id, stand.id)), "Otro");
  assert.ok(!(await repo.listPassBenefits(id)).some(b => b.id === prize));
  await updateStand(stand.id, { benefitId: prize });
  const delStand = await give();
  await deleteStand(stand.id);
  assert.equal(await claimVoucher(delStand), null, "sin el stand, su vale no vale");
  assert.equal(await claimVoucher(await issue()), "Premio", "y desde el panel se hace otro");
  assert.equal(await issue(await pass()), null);
});

test("no se entrega fuera del evento, sin lugar en el contrato ni sobre un beneficio incluido", async () => {
  const { event, id, prize, issue, ticket, lunch } = await setup();
  const other = await setup();
  assert.equal(await issue(other.id), null);
  assert.equal(await issueVoucher(event, id, other.prize), null);
  assert.equal(await issueVoucher(event, id, lunch.id), null);
  await repo.clearTicketTypeBenefits(ticket.id);
  assert.equal(await issue(), null);
  await repo.linkBenefit(ticket.id, prize, 64);
  assert.equal(await issue(), null);
  await repo.linkBenefit(ticket.id, prize, 63);
  const token = await issue();
  assert.ok(token);
  await repo.linkBenefit(ticket.id, prize, 1);
  assert.equal(await claimVoucher(token), null);
});

test("ni el premio de sorteo ni el de la ruta se dan por vale aunque tengan lugar", async () => {
  const { event, ticket, id } = await setup();
  const raffle = await repo.createBenefit({ eventId: event, name: "Sorteo", kind: "prize", templateKey: "sorteo" });
  const record = await repo.getEventById(event);
  await createStand(record, { name: "Ruta" });
  const { prizeBenefitId } = await setRouteGoal(record, { target: 1 });
  await repo.linkBenefit(ticket.id, raffle.id, 2);
  await repo.linkBenefit(ticket.id, prizeBenefitId, 3);
  assert.equal(await issueVoucher(event, id, prizeBenefitId), null);
  assert.equal(await issueVoucher(event, id, raffle.id), null);
});

for (const [reason, change] of Object.entries({
  baja: d => repo.revokePass(d.event, d.id),
  pendiente: d => repo.updatePass(d.id, { status: "pending" }),
  borrador: d => repo.updateEvent(d.event, { published: false }),
  terminado: d => repo.updateEvent(d.event, { endsAt: new Date(0).toISOString() }),
})) test(`no se emite ni se confirma: ${reason}`, async () => {
  const a = await setup(), b = await setup();
  const token = await a.issue();
  assert.ok(token);
  await change(a);
  await change(b);
  assert.equal(await b.issue(), null);
  assert.equal(await claimVoucher(token), null);
  assert.ok(!(await repo.listPassBenefits(a.id)).some(x => x.id === a.prize));
});
