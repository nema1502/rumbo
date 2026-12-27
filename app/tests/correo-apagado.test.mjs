// Con el correo apagado, como en lo publicado (NODE_ENV=production y ningún servicio), nadie espera una confirmación que no va a
// llegar: cada quien recibe su credencial en el momento, y quien organiza lee lo de siempre. Acá ni siquiera están las tablas de los
// topes (la migración 037): si algún camino las tocara, fallaría.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.NODE_ENV = "production";
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { getMailer, ResendMailer, sendGuarded } = await import("../src/server/mailer.ts");
const { registerTeam } = await import("../src/server/kit/equipos.ts");
const { activateBatch, defaultImportDeps, importStatus, parseGuests, prepareImport } = await import("../src/server/kit/importar.ts");
const { getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
const { addAtDoor } = await import("../src/server/puerta.ts");
const { createRumboMcpServer } = await import("../src/server/mcp/servidor.ts");
const { POST: inscribir } = await import("../src/app/api/evento/[slug]/inscripcion/route.ts");
const { POST: enlace } = await import("../src/app/api/admin/[slug]/enlace/route.ts");
const { makeT } = await import("../src/i18n/index.ts");
const stellar = await import("../src/server/stellar.ts");

const repo = getRepo();
for (const tabla of ["mail_recipients", "mail_daily"]) await getDb().run(`DROP TABLE ${tabla}`);

// Sin red: las cuentas y el contrato son de mentira. El correo, en cambio, es el de verdad: el que no manda nada.
let numero = 0;
globalThis.__rumboAccounts = {
  kind: "dev",
  getOrCreateForPerson: async (personId) => `G${personId.replace(/-/g, "").toUpperCase().padEnd(55, "A").slice(0, 55)}`,
  authSigner: async () => ({ address: "GFIRMA", signAuthEntry: async (entry) => entry }),
};
stellar.rumboPass.register = async () => ({ hash: `h-${++numero}`, ledger: 1, returnValue: numero, number: numero });
stellar.rumboPass.status = async () => ({ has_pass: true, number: 1, checked_in: false, redeemed: [] });

/** Un evento abierto. `equipos` lo hace de los que se inscriben por equipo. */
async function abierto(equipos = false) {
  const datos = await eventoDePrueba(repo);
  if (equipos) await getDb().run("UPDATE events SET team_signup = ? WHERE id = ?", [true, datos.event.id]);
  return { ...datos, event: await repo.getEventById(datos.event.id) };
}

test("ningún mensajero de este servidor manda nada, y ninguno mira la base", async () => {
  const mail = { to: "ana@example.org", subject: "x", text: "y" };
  for (const mensajero of [getMailer(), new ResendMailer("", ""), { kind: "none", send: () => assert.fail("no se lo llama") }]) {
    assert.equal(await sendGuarded(mail, "evento", "pase", "es", mensajero), "not_configured");
  }
});

test("quien se inscribe recibe su enlace en la respuesta, con un correo suyo o con uno inventado", async () => {
  const { event, ticket } = await abierto();
  const pedir = async (name, email) => {
    const res = await inscribir(await pedido(`http://localhost/api/evento/${event.slug}/inscripcion`, { body: { ticketTypeId: ticket.id, name, email, lang: "es" } }), { params: Promise.resolve({ slug: event.slug }) });
    return { http: res.status, ...(await res.json()) };
  };
  for (const [name, email] of [["Ana Quiroga", "ana.quiroga@example.org"], ["Personaje De Muestra", "personaje-de-muestra@example.com"]]) {
    const alta = await pedir(name, email);
    assert.deepEqual([alta.http, alta.status], [201, "created"]);
    assert.match(alta.url, new RegExp(`/p/${alta.passId}\\?k=[\\w-]{22}`));
    assert.equal((await repo.getPass(alta.passId)).status, "active");
    assert.deepEqual(await pedir(name, email), { http: 200, status: "existing" });
  }
});

test("cada integrante de un equipo tiene su enlace, y a quien se suma en la puerta se lo deja entrar", async () => {
  const { event } = await abierto(true);
  const members = ["Beto", "Caro"].map((name) => ({ name: `${name} Prueba`, email: `${name.toLowerCase()}@example.com` }));
  const equipo = await registerTeam({ slug: event.slug, teamName: "Los Cóndores", members, lang: "es" }, repo);
  assert.deepEqual([equipo.registered, equipo.failed], [2, []]);
  for (const { path } of equipo.members) assert.match(path, /^\/p\/\w+\?k=/);
  const enPuerta = await addAtDoor(repo, event, { name: "Dani Prueba", email: "dani@example.com", lang: "es" });
  assert.equal(enPuerta.kind, "added");
});

test("la lista importada sale entera, y quien organiza lee que falta el servicio de correo, no una confirmación", async () => {
  const { event, ticket } = await abierto();
  const lista = parseGuests("name,email\nEva Uno,eva@example.org\nFede Dos,fede@example.org");
  const { run } = await prepareImport(repo, event, lista, { statuses: ["approved"], mapping: {}, defaultTypeId: ticket.id });
  const tanda = await activateBatch(repo, event, run.id, 5, defaultImportDeps("es"));
  assert.deepEqual([tanda.activated, tanda.linkOnly, tanda.emailsHeld, tanda.emailsSent, tanda.emailsFailed, tanda.failed], [2, 2, 0, 0, 0, 0]);
  const { summary } = await importStatus(repo, run.id);
  assert.deepEqual([summary.linkOnly, summary.emailsHeld], [2, 0]);
  for (const [lang, dice] of [["es", /todavía no tiene un servicio de correo/], ["en", /has no email service yet/]]) assert.match(makeT(lang)("kit.importar.sinCorreo", { n: 2 }), dice);
  // Y desde el panel se copia el enlace de cualquiera.
  const [pase] = await repo.listPassesByImportRun(run.id);
  const clave = await getOrCreateOrganizerKey(event.id);
  const res = await enlace(await pedido(`http://localhost/api/admin/${event.slug}/enlace?k=${clave}`, { body: { passId: pase.id } }), { params: Promise.resolve({ slug: event.slug }) });
  assert.match((await res.json()).url, new RegExp(`/p/${pase.id}\\?k=`));
});

test("un asistente recibe lo mismo por el servidor MCP: prepara la lista y dice de dónde se bajan los enlaces", async () => {
  const { event } = await abierto();
  const server = createRumboMcpServer({ repo, lang: "es", origin: "http://localhost:3999", organizerKey: await getOrCreateOrganizerKey(event.id) });
  const [lado, otro] = InMemoryTransport.createLinkedPair();
  await server.connect(lado);
  const client = new Client({ name: "prueba", version: "0" });
  await client.connect(otro);
  const llamar = async (name, args) => (await client.callTool({ name, arguments: { event: event.slug, ...args } })).structuredContent;
  const { batch, next } = await llamar("import_guest_list", { csv: "name,email\nGabi Tres,gabi@example.org", confirm: true });
  assert.deepEqual([batch.activated, batch.linkOnly, batch.emailsHeld], [1, 1, 0]);
  assert.match(next, /this server has no email service configured, so nobody was emailed/);
  const reenvio = await llamar("resend_links", {});
  assert.deepEqual([reenvio.eligible, reenvio.notConfigured, reenvio.held, reenvio.sent], [1, 1, 0, 0]);
  assert.match(reenvio.next, /This server has no email service yet/);
  await client.close();
});
