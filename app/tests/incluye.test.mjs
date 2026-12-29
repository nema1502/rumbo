// Lo que se le promete a quien se inscribe: un premio que se gana durante el evento (el que se da a mano, el de un equipo, el de la ruta
// de stands) no es parte de ninguna entrada ni se sortea, y la página, la API y el servidor MCP no lo cuentan como incluido.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { eventIncludes, prizesToEarn, ticketIncludes } = await import("../src/server/evento/incluye.ts");
const { addBenefit } = await import("../src/server/kit/canjes.ts");
const { getEvent } = await import("../src/server/mcp/herramientas.ts");
const { createStand, setRouteGoal } = await import("../src/server/stands.ts");
const { GET } = await import("../src/app/api/evento/[slug]/route.ts");
const repo = getRepo();

/** Lo que arma la página del evento: cada cosa con su nota. */
async function pagina({ event, ticket }) {
  const catalog = await repo.listBenefits(event.id);
  const benefits = new Map([[ticket.id, ticketIncludes(await repo.listTicketTypeBenefits(ticket.id))]]);
  return eventIncludes(catalog, [ticket], benefits, await prizesToEarn(catalog)).map(({ benefit, detail }) => [benefit.name, detail?.kind ?? null]);
}

test("los premios que se ganan en el evento no se le prometen a quien se inscribe; el del sorteo, sí, con su nota", async () => {
  const d = await eventoDePrueba(repo);
  const voluntarios = await repo.createTicketType({ eventId: d.event.id, name: "Voluntariado", contractId: "CPRUEBA", credentialKind: "volunteer" });
  await repo.createBenefit({ eventId: d.event.id, name: "Una bici", kind: "prize", templateKey: "prize" });
  const deAntes = [["Almuerzo", null], ["Una bici", "sorteo"]];
  assert.deepEqual(await pagina(d), deAntes);

  const sumar = (name, id, prize = true) => addBenefit(repo, d.event, { name, stock: 1, ticketTypeIds: [id], prize }, async () => 64);
  assert.ok((await sumar("Libro", d.ticket.id)).ok);
  assert.ok((await sumar("Gorra del equipo", voluntarios.id)).ok);
  await createStand(d.event, { name: "Acme" });
  await setRouteGoal(d.event, { target: 1 });
  assert.deepEqual(await pagina(d), deAntes, "ni el que se da a mano, ni el del equipo, ni el de la ruta de stands");
  assert.ok((await sumar("Café", d.ticket.id, false)).ok);
  const conCafe = await pagina(d);
  assert.deepEqual(conCafe.map(([name]) => name).sort(), ["Almuerzo", "Café", "Una bici"], "lo que reciben todas las credenciales se sigue mostrando");

  const { slug } = d.event;
  const api = await (await GET(await pedido(`http://localhost/api/evento/${slug}`, { method: "GET" }), { params: Promise.resolve({ slug }) })).json();
  const mcp = await getEvent({ repo, lang: "es", origin: "http://localhost:3000", organizerKey: null, createKey: null, provisioner: {} }, { event: slug });
  for (const { tickets } of [api, mcp]) assert.deepEqual(tickets.find(({ id }) => id === d.ticket.id).benefits.map(({ name }) => name).sort(), ["Almuerzo", "Café"]);
});

test("un premio sin lugar en ninguna credencial se sigue anunciando como sorteo", async () => {
  const d = await eventoDePrueba(repo, { beneficio: false });
  await repo.createBenefit({ eventId: d.event.id, name: "Premio del sorteo", kind: "prize", station: "Escenario" });
  assert.deepEqual(await pagina(d), [["Premio del sorteo", "sorteo"]]);
});
