// "Dar un premio" sale solo en la fila de quien puede recibir uno, y lo que se ofrece siempre se puede dar: se dibuja el panel de verdad y,
// por cada persona y cada cosa del evento, se compara lo que ofrece con lo que contesta el servidor.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dibujar } from "./lib/dibujar.mjs";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { addBenefit } = await import("../src/server/kit/canjes.ts");
const { createEventFromTemplate, TEMPLATES } = await import("../src/server/kit/plantillas.ts");
const { publishEvent } = await import("../src/server/kit/publicar.ts");
const { getPanelState } = await import("../src/server/panel.ts");
const { createStand, setRouteGoal } = await import("../src/server/stands.ts");
const { rumboPass } = await import("../src/server/stellar.ts");
const { claimVoucher, issueVoucher } = await import("../src/server/vales.ts");
const { PanelCliente } = await import("../src/components/panel/PanelCliente.tsx");
const repo = getRepo();
rumboPass.info = async () => ({ capacity: 500, benefits: 64 });
const enDiezDias = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);

/** Los premios que ofrece el panel en la fila de cada credencial, leídos de lo que dibuja. */
async function ofrece(event) {
  const html = dibujar(PanelCliente, { slug: event.slug, initial: await getPanelState(event, repo) });
  return new Map(html.split('<li class="pase-fila">').slice(1).map((fila) => {
    const [, id] = /<small class="apagado">([^<]+)<\/small>/.exec(fila);
    const [vale = ""] = /<details class="pase-vale">.*?<\/details>/.exec(fila) ?? [];
    return [id, [...vale.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map(([, nombre]) => nombre)];
  }));
}

/** Prueba darle cada cosa del evento a cada persona. Lo que sale es, ni más ni menos, lo que se ofrecía. */
async function comprobar(event) {
  event = await repo.getEventById(event.id);
  const filas = await ofrece(event);
  assert.equal(filas.size, (await repo.listPasses(event.id)).length);
  const benefits = await repo.listBenefits(event.id);
  for (const [passId, ofrecidos] of filas) {
    const salen = [];
    for (const { id, name } of benefits) if (await issueVoucher(event.id, passId, id)) salen.push(name);
    assert.deepEqual(ofrecidos.toSorted(), salen.sort(), passId);
  }
  return [...filas.values()].flat();
}

const premio = (event, name, stock, ...types) => addBenefit(repo, event, { name, stock, ticketTypeIds: types.map(({ id }) => id), prize: true });

for (const template of Object.keys(TEMPLATES)) {
  test(`un evento recién publicado no ofrece dar nada; con un premio sumado, solo a quien le toca (${template})`, async () => {
    const draft = await createEventFromTemplate(repo, { template, lang: "es", name: `Feria ${template}`, startsAtLocal: `${enDiezDias}T09:00`, place: "Santa Cruz", organizerName: "La comunidad" });
    let contratos = 0;
    const publicado = await publishEvent(repo, draft, { deploy: async () => `C${template}${++contratos}`.toUpperCase(), allow: async () => ({ ok: true }) });
    assert.equal(publicado.ok, true, JSON.stringify(publicado));
    const event = await repo.getEventById(draft.id);
    const types = await repo.listTicketTypes(event.id);
    for (const ticket of types) await paseDePrueba(repo, { event, ticket });
    assert.deepEqual(await comprobar(event), []);
    const { benefit } = await premio(event, "Libro", 1, types[0]);
    assert.deepEqual(await comprobar(event), ["Libro"]);
    const [persona] = (await repo.listPasses(event.id)).filter(({ ticketTypeId }) => ticketTypeId === types[0].id);
    assert.equal(await claimVoucher(await issueVoucher(event.id, persona.id, benefit.id)), "Libro");
    assert.deepEqual(await comprobar(event), [], "ya se dio el único que había");
  });
}

test("no se ofrece a quien no lo puede recibir, ni en un evento que no está en marcha", async () => {
  const d = await eventoDePrueba(repo);
  const { event, ticket } = d;
  const jurado = await repo.createTicketType({ eventId: event.id, name: "Jurado", contractId: "CJURADO", credentialKind: "judge" });
  const persona = async (tipo = ticket) => (await paseDePrueba(repo, { event, ticket: tipo })).pass.id;
  const [ana, beto, caro, dani, eva] = [await persona(), await persona(), await persona(), await persona(), await persona(jurado)];
  await premio(event, "Libro", 2, ticket, jurado);
  await premio(event, "Gorra", null, jurado);
  await repo.createBenefit({ eventId: event.id, name: "Una bici", kind: "prize", templateKey: "prize" });
  await createStand(event, { name: "Acme" });
  await setRouteGoal(event, { target: 1 });
  await repo.revokePass(event.id, beto);
  await repo.updatePass(caro, { status: "pending" });
  const libro = (await repo.listBenefits(event.id)).find(({ name }) => name === "Libro");
  await repo.grantBenefit(dani, libro.id, "manual");
  await comprobar(event);
  assert.deepEqual(Object.fromEntries(await ofrece(event)), { [ana]: ["Libro"], [beto]: [], [caro]: [], [dani]: [], [eva]: ["Libro", "Gorra"] });
  for (const cambio of [{ published: false }, { published: true, endsAt: new Date(0).toISOString() }]) {
    await repo.updateEvent(event.id, cambio);
    assert.deepEqual(await comprobar(event), []);
  }
});
