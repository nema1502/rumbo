// Lo que queda de una persona después de borrarla. Se llena la base con alguien que usó todo (su cuenta, su personaje, su perfil, un equipo,
// un stand, el correo, un premio) y se busca, tabla por tabla, cualquier cosa que diga quién es. Con el borrado apagado no pasa nada de esto.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { characterOf, encodeCharacter } = await import("../src/components/scene/person/look.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { emailKey, getRepo } = await import("../src/server/repo.ts");
const { confirmRecipient, sendGuarded } = await import("../src/server/mailer.ts");
const { disableProfile, readEditor, readPublic, saveProfile } = await import("../src/server/perfil/service.ts");
const { accountCharacter, passCharacter, saveAccountCharacter } = await import("../src/server/personaje.ts");
const { borrarPase, conoceSuCuenta } = await import("../src/server/retencion/borrar.ts");
const { procesarEvento, registrarPedido } = await import("../src/server/retencion/proceso.ts");
const stands = await import("../src/server/stands.ts");
const { claimVoucher, issueVoucher } = await import("../src/server/vales.ts");
const db = getDb();
const repo = getRepo();
const HOY = "2027-01-01T00:00:00.000Z";
const LUEGO = "2027-04-01T00:00:00.000Z";
const PERSONAJE = encodeCharacter({ ...characterOf("Zoraida Camba"), glasses: true, wheelchair: true });

/** Los correos de cada cuenta, como los confirma Pollar. */
const correos = new Map();
globalThis.__rumboPollarPerson = async (cuenta) => (correos.has(cuenta) ? { kind: "confirmed", email: correos.get(cuenta), name: "", solanaAddress: null } : { kind: "unknown" });

const tablas = async () => (await db.all(db.dialect === "sqlite"
  ? "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  : "SELECT tablename AS name FROM pg_tables WHERE schemaname = current_schema() ORDER BY tablename")).map(({ name }) => String(name));

/** En qué tabla y columna de toda la base aparece alguno de esos datos. */
async function rastros(...datos) {
  const halladas = new Set();
  for (const tabla of await tablas()) {
    for (const fila of await db.all(`SELECT * FROM ${tabla}`)) {
      for (const [columna, valor] of Object.entries(fila)) {
        const texto = (typeof valor === "string" ? valor : (JSON.stringify(valor) ?? "")).toLowerCase();
        if (datos.some((dato) => texto.includes(dato.toLowerCase()))) halladas.add(`${tabla}.${columna}`);
      }
    }
  }
  return [...halladas].sort();
}

const borrar = async (id, etapa = "solicitud", fecha = HOY) => {
  if (etapa === "solicitud") await db.run("INSERT INTO retention_pass (pass_id, requested_at) VALUES (?, ?) ON CONFLICT (pass_id) DO UPDATE SET requested_at = excluded.requested_at", [id, fecha]);
  await db.transaction((tx) => borrarPase(tx, id, etapa, fecha));
};

let n = 0;
/** Alguien que entró con su cuenta y usó todo. Con `evento`, en ese evento. Con `porLista`, la credencial no se hizo con esa cuenta. */
async function persona({ nombre = "Zoraida Camba", evento, porLista = false } = {}) {
  const d = evento ?? await eventoDePrueba(repo);
  const cuenta = `GCUENTA${++n}`.padEnd(56, "Q");
  const usuario = `${nombre.split(" ")[0].toLowerCase()}.${n}`;
  const correo = `${usuario}@example.org`;
  correos.set(cuenta, correo);
  const organizer = await repo.upsertOrganizer({ publicKey: cuenta, provider: "pollar", name: nombre });
  const { person, pass } = await paseDePrueba(repo, d, { name: nombre, email: correo, account: porLista ? undefined : cuenta });
  await repo.updatePass(pass.id, { status: "checked_in", diet: `Sin maní, avisar a ${nombre}`, contactConsent: true });
  await saveAccountCharacter(organizer, PERSONAJE);
  const publicar = (passIds, eventIds = []) => saveProfile(repo, organizer, { name: nombre, bio: `Soy ${nombre}`, community: "Club del toborochi", passIds, eventIds });
  const perfil = await publicar([pass.id]);
  assert.ok(perfil);
  return { ...d, cuenta, usuario, correo, organizer, person, id: pass.id, publicar, perfil: () => readPublic(repo, perfil.split("/").at(-1)) };
}

/** El correo de verdad, con un servicio de mentira: se pide confirmar, se confirma, y después llega uno. */
async function recibirCorreo({ correo, event, id }) {
  const enviados = [];
  const servicio = { kind: "resend", send: async (mail) => (enviados.push(mail), { id: `${enviados.length}`, outcome: "sent" }) };
  const mandar = () => sendGuarded({ to: correo, subject: "Tu credencial", text: "Hola" }, event.id, id, "es", servicio);
  assert.equal(await mandar(), "confirmation");
  assert.ok(await confirmRecipient(enviados[0].text.split("#").at(-1)));
  assert.equal(await mandar(), "sent");
}

test("si lo pide, no queda nada suyo en ninguna tabla: ni el personaje, ni el equipo, ni el perfil, ni el nombre de su cuenta, ni la huella del correo", async () => {
  const ana = await persona();
  await recibirCorreo(ana);
  await repo.linkWallet({ personId: ana.person.id, provider: "pollar", publicKey: ana.cuenta });
  await repo.setPassTeam(ana.id, (await repo.createTeam(ana.event.id, "El equipo de Zoraida")).team.id);
  const stand = await stands.createStand(ana.event, { name: "Acme" });
  await stands.recordVisit({ standId: stand.id, passId: ana.id });
  await stands.answerConsent(ana.id, stand.id, "granted");
  await stands.saveContactNote(stand.id, ana.id, { rating: 5, note: "Zoraida quiere una muestra" });
  await stands.setDisplay(ana.id, { alias: "Zoraidita" });
  const libro = await repo.createBenefit({ eventId: ana.event.id, name: "Libro", kind: "prize", stock: 1 });
  await repo.linkBenefit(ana.ticket.id, libro.id, 1);
  assert.equal(await claimVoucher(await issueVoucher(ana.event.id, ana.id, libro.id)), "Libro");

  const huella = createHash("sha256").update(emailKey(ana.correo)).digest("hex");
  const datos = ["Zoraida", "Zoraidita", "Camba", ana.usuario, huella, "toborochi", PERSONAJE];
  assert.deepEqual(await rastros(...datos), [
    "account_characters.code", "mail_daily.bucket", "mail_recipients.recipient", "organizers.name", "pass_characters.code", "passes.diet",
    "persons.email", "persons.email_key", "persons.name", "profiles.content", "route_display.alias", "stand_visits.note", "teams.name",
  ], "la persona de la prueba usó todo");

  await borrar(ana.id);
  assert.deepEqual(await rastros(...datos), []);
  // La cuenta es la clave pública que está en Stellar: el contrato la reconoce por ella, y no dice de quién es.
  assert.deepEqual(await rastros(ana.cuenta), ["organizers.public_key", "passes.account", "wallet_links.public_key"]);
  assert.equal(await ana.perfil(), null);
  assert.equal(await ana.publicar([]).then(() => readEditor(repo, ana.organizer)).then((editor) => editor.enabled), true, "la cuenta sigue siendo suya: puede publicar otro");
  await disableProfile(repo, ana.organizer);
});

test("a quien vino por una lista se le vacía también la cuenta con la que entró después, si su perfil muestra ese evento", async () => {
  const ana = await persona({ nombre: "Nazarena Ichilo", porLista: true });
  assert.equal(await passCharacter(ana.id), PERSONAJE, "la cuenta es suya: el correo es el mismo");
  await borrar(ana.id);
  assert.deepEqual(await rastros("Nazarena", "Ichilo", ana.usuario), []);
  assert.deepEqual([await accountCharacter(ana.organizer.id), await ana.perfil()], [null, null]);
});

test("si no lo muestra, la base no sabe que esa cuenta es suya: queda como estaba, y hay que pedírselo (docs/attendee-data.md)", async () => {
  const ana = await persona({ nombre: "Abril Guapay", porLista: true });
  await ana.publicar([]);
  assert.equal(await conoceSuCuenta(db, ana.id), false);
  await borrar(ana.id);
  assert.deepEqual(await rastros("Abril", "Guapay", ana.usuario), ["organizers.name", "profiles.content"]);
  assert.equal(await conoceSuCuenta(db, (await persona()).id), true);
});

test("a una pestaña abierta de antes no le alcanza para volver a publicar el perfil borrado", async () => {
  const ana = await persona();
  const { activation, href } = await readEditor(repo, ana.organizer);
  await borrar(ana.id);
  const viejo = { name: "Zoraida Camba", bio: "", community: "", passIds: [], eventIds: [] };
  for (const version of [href, activation, "new"]) assert.equal(await saveProfile(repo, ana.organizer, viejo, version), null);
  assert.equal((await readEditor(repo, ana.organizer)).enabled, false);
});

test("nada de las demás personas cambia, y el equipo sigue mientras quede alguien", async () => {
  const beto = await persona({ nombre: "Beto Tajibo" });
  const ana = await persona({ evento: beto });
  await recibirCorreo(beto);
  const { team } = await repo.createTeam(beto.event.id, "Los Tajibos");
  for (const { id } of [beto, ana]) await repo.setPassTeam(id, team.id);
  const antes = [await rastros("Beto", "Tajibo", beto.usuario), await beto.perfil(), await passCharacter(beto.id), await repo.getPassView(beto.id)];
  await borrar(ana.id);
  assert.deepEqual([await rastros("Beto", "Tajibo", beto.usuario), await beto.perfil(), await passCharacter(beto.id), await repo.getPassView(beto.id)], antes);
  assert.deepEqual((await repo.listTeamPasses(team.id)).map(({ id }) => id), [beto.id]);
  await borrar(beto.id);
  assert.equal(await repo.getTeam(team.id), null);
});

for (const [caso, usar] of Object.entries({
  "otra credencial": async (ana) => {
    const otro = await eventoDePrueba(repo);
    const pass = await repo.createPass({ eventId: otro.event.id, personId: ana.person.id, ticketTypeId: otro.ticket.id, account: ana.cuenta, status: "active" });
    return () => repo.getPassView(pass.id);
  },
  "una credencial que el plazo borró, y que la comunidad conserva": async (ana) => {
    const otro = await paseDePrueba(repo, await eventoDePrueba(repo), { email: ana.correo });
    await repo.updatePass(otro.pass.id, { contactConsent: true });
    await borrar(otro.pass.id, "datos");
    return () => repo.getPassView(otro.pass.id);
  },
  "un evento que organiza": async (ana) => {
    await repo.updateEvent((await eventoDePrueba(repo)).event.id, { organizerId: ana.organizer.id });
    return async () => null;
  },
  "un evento que coorganiza": async (ana) => {
    const { event } = await eventoDePrueba(repo);
    await db.run("INSERT INTO event_coorganizers (event_id, organizer_id, created_at) VALUES (?, ?, ?)", [event.id, ana.organizer.id, HOY]);
    return async () => null;
  },
})) test(`si usa su cuenta para ${caso}, la cuenta queda como estaba`, async () => {
  const ana = await persona();
  const mirar = await usar(ana);
  const antes = await mirar();
  await borrar(ana.id);
  assert.equal((await repo.getOrganizerById(ana.organizer.id)).name, "Zoraida Camba");
  assert.equal(await accountCharacter(ana.organizer.id), PERSONAJE);
  assert.equal((await ana.perfil()).name, "Zoraida Camba");
  assert.deepEqual(await mirar(), antes);
  // Cambiar el personaje de la cuenta no vuelve a vestir a la credencial borrada.
  await saveAccountCharacter(ana.organizer, encodeCharacter(characterOf("Otra")));
  assert.equal(await passCharacter(ana.id), null);
});

test("la huella del correo queda mientras ese correo siga en otra credencial", async () => {
  const ana = await persona();
  const otro = await paseDePrueba(repo, await eventoDePrueba(repo), { email: ana.correo });
  await recibirCorreo(ana);
  const huella = createHash("sha256").update(emailKey(ana.correo)).digest("hex");
  const antes = await rastros(huella);
  assert.deepEqual(antes, ["mail_daily.bucket", "mail_recipients.recipient"]);
  await borrar(ana.id);
  assert.deepEqual(await rastros(huella), antes);
  await borrar(otro.pass.id);
  assert.deepEqual(await rastros(huella), []);
});

test("al vencer el plazo se van el personaje y el equipo, y la cuenta queda; si lo pide después, se vacía una sola vez", async (t) => {
  const ana = await persona({ nombre: "Quimey Tajy" });
  await repo.updatePass(ana.id, { contactConsent: false });
  await repo.setPassTeam(ana.id, (await repo.createTeam(ana.event.id, "Quimey y compañía")).team.id);
  const dia = 86_400_000, fin = Date.parse(LUEGO);
  await db.run("UPDATE events SET starts_at = ?, ends_at = ? WHERE id = ?", [new Date(fin - dia).toISOString(), LUEGO, ana.event.id]);
  process.env.RUMBO_RETENTION = "enabled";
  t.after(() => { delete process.env.RUMBO_RETENTION; });
  const correr = (dias) => procesarEvento(ana.event.id, { ahora: fin + dias * dia, enviar: async () => true });
  await correr(89);
  assert.equal((await correr(90)).borrados, 1);
  assert.deepEqual(await rastros("Quimey", "Tajy", ana.usuario), ["organizers.name", "profiles.content"]);
  assert.equal(await passCharacter(ana.id), null);
  assert.equal((await ana.perfil()).badges.length, 1, "la insignia la eligió ella, y la puede sacar de su perfil");
  await registrarPedido(ana.event.id, ana.id, "solicitud", fin + 100 * dia);
  await correr(100);
  assert.equal((await correr(101)).borrados, 1);
  assert.deepEqual(await rastros("Quimey", "Tajy", ana.usuario), []);
  for (const dias of [101, 102, 200]) assert.deepEqual([(await correr(dias)).borrados, (await correr(dias)).avisos], [0, 0]);
});

/** Las tablas que apuntan a una credencial, a una persona o a su cuenta, y qué hace con cada una el borrado. */
const REVISADAS = {
  account_characters: "se borra si la cuenta queda sin uso",
  badges: "solo el número de su insignia y con qué contrato",
  checkins: "a qué hora entró, sin su nombre",
  dev_accounts: "la cuenta de prueba, que está en el contrato",
  event_actions: "lo que hizo quien organiza",
  event_coorganizers: "quien organiza conserva su cuenta",
  events: "quien organiza conserva su cuenta",
  mail_recipients: "se borra",
  organizer_sessions: "vencen solas, y guardan solo una huella",
  pass_access: "la clave de una credencial que ya no tiene nombre",
  pass_benefits: "qué retiró, sin su nombre",
  pass_characters: "se borra",
  pass_teams: "se borra",
  passes: "se queda sin la dieta y sin la persona",
  phone_keys: "las llaves de sus lecturas",
  presences: "las lecturas firmadas para quien auspicia",
  profiles: "se apaga si la cuenta queda sin uso",
  raffle_winners: "qué credencial ganó",
  redemptions: "qué retiró, sin su nombre",
  retention_pass: "lo que pidió, y su nombre solo si eligió conservarlo en el certificado",
  route_display: "se borra el alias y no aparece en la pantalla",
  stand_visits: "se borran la nota y la calificación",
  vouchers: "la huella de un vale de una credencial sin nombre",
  wallet_auth_requests: "lo que se firmó con su cuenta",
  wallet_links: "la cuenta, que está en el contrato",
};

test("cada tabla que apunta a una persona tiene decidido qué hace el borrado con ella", async () => {
  const nuevas = [];
  for (const tabla of await tablas()) {
    const columnas = (await db.all(db.dialect === "sqlite" ? `SELECT name FROM pragma_table_info('${tabla}')` : `SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = '${tabla}'`)).map(({ name }) => name);
    if (columnas.some((columna) => ["pass_id", "person_id", "organizer_id"].includes(columna)) && !(tabla in REVISADAS)) nuevas.push(tabla);
  }
  assert.deepEqual(nuevas, [], "Decidí si guardan algo que dice quién es la persona. Si es así, que lo borre src/server/retencion/borrar.ts; después sumalas a esta lista y a docs/attendee-data.md");
});
