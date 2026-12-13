// Lo que se hizo en cada evento (#63): pedir un código de puesto nuevo, importar la lista, cambiar un stand o la
// clave del panel deja una fila con qué pasó, quién (la cuenta de organizador, o "con la clave") y cuándo. Se anota
// desde el servidor y solo si la acción salió bien. Nunca un nombre ni un correo de quien asiste. La lista se ve en el
// panel, con su misma entrada (401 sin ella). Sin red, en los tres motores.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, test } from "node:test";
import { APP_DIR, entornoDePrueba, pedido } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
process.env.RUMBO_ACCOUNTS = "pollar";
process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY = "pk_prueba";
const { NextRequest } = await import("next/server");
const { Keypair } = await import("@stellar/stellar-sdk");
const { getRepo } = await import("../src/server/repo.ts");
const { getDb } = await import("../src/server/base/index.ts");
const org = await import("../src/server/organizador.ts");
const co = await import("../src/server/coorganizar.ts");
const { eventCreateAttempts } = await import("../src/server/limites.ts");
const { publishEvent } = await import("../src/server/kit/publicar.ts");
const { ensureStationCodes, getOrCreateOrganizerKey, getPanelState, listStationCodes } = await import("../src/server/panel.ts");
const stellar = await import("../src/server/stellar.ts");
const { panel } = await import("../src/i18n/panel.ts");
const { GET: panelGet } = await import("../src/app/api/admin/[slug]/route.ts");
const { POST: puestos } = await import("../src/app/api/admin/[slug]/puestos/route.ts");
const { POST: standsPost } = await import("../src/app/api/admin/[slug]/stands/route.ts");
const { POST: equipoPost } = await import("../src/app/api/admin/[slug]/equipo/route.ts");
const { POST: importar } = await import("../src/app/api/admin/[slug]/importar/route.ts");

const repo = getRepo();
const enRuta = (slug) => ({ params: Promise.resolve({ slug }) });
const conCookie = (quien) => ({ cookie: `${org.ORGANIZER_COOKIE}=${quien.token}` });

// Sin red: las cuentas, el contrato y el correo son de mentira (los mismos ganchos que kit-importar-api).
let numero = 0;
globalThis.__rumboAccounts = {
  kind: "dev",
  getOrCreateForPerson: async (personId) => `G${personId.replace(/-/g, "").toUpperCase().padEnd(55, "A").slice(0, 55)}`,
  authSigner: async () => ({ address: "GFIRMA", signAuthEntry: async (entry) => entry }),
};
globalThis.__rumboKitChain = {
  register: async () => ({ hash: `h-${++numero}`, ledger: 1, returnValue: numero, number: numero }),
  status: async () => ({ has_pass: true, number: 1, checked_in: false, redeemed: [] }),
};
stellar.rumboPass.register = async () => ({ hash: `h-${++numero}`, ledger: 1, returnValue: numero, number: numero });
globalThis.__rumboMailer = { kind: "dev", send: async () => ({ id: "1" }) };

beforeEach(async () => {
  await eventCreateAttempts().clear();
});

async function cuenta(nombre) {
  const organizer = await repo.upsertOrganizer({ publicKey: Keypair.random().publicKey(), provider: "pollar", name: nombre });
  const token = randomBytes(16).toString("base64url");
  await repo.createOrganizerSession({ id: org.sessionIdOf(token), organizerId: organizer.id, expiresAt: new Date(Date.now() + 3600_000).toISOString() });
  return { organizer, token };
}

let n = 0;
let contratos = 0;
async function eventoDe(dueña) {
  const r = await org.createEventWithAccount(repo, dueña.organizer, { template: "meetup", lang: "es", name: `Meetup del registro ${++n}`, startsAtLocal: "2026-12-05T19:00", place: "Santa Cruz", organizerName: "La comunidad" });
  assert.equal(r.ok, true, JSON.stringify(r));
  await publishEvent(repo, r.event, { deploy: async () => `CREG${++contratos}` });
  return repo.getEventById(r.event.id);
}

/** Las filas del registro de ese evento, tal como quedan en la base. */
const filas = (event) => getDb().all("SELECT * FROM event_actions WHERE event_id = ? ORDER BY id ASC", [event.id]);
const conClave = async (event) => ({ cookie: `rumbo.panel.${event.slug}=${await getOrCreateOrganizerKey(event.id)}` });

test("pedir un código de puesto nuevo con la clave deja una fila 'con la clave'; uno que falla no deja nada", async () => {
  const dueña = await cuenta("Dueña Puestos");
  const event = await eventoDe(dueña);
  const [puerta] = await ensureStationCodes(event);
  const url = `http://localhost/api/admin/${event.slug}/puestos`;

  const mal = await puestos(await pedido(url, { body: { code: "NOEXISTE" }, headers: await conClave(event) }), enRuta(event.slug));
  assert.equal(mal.status, 404);
  assert.equal((await filas(event)).length, 0, "lo que no salió no se anota");

  const res = await puestos(await pedido(url, { body: { code: puerta.code }, headers: await conClave(event) }), enRuta(event.slug));
  assert.equal(res.status, 200);
  const [fila, ...resto] = await filas(event);
  assert.equal(resto.length, 0);
  assert.equal(fila.action, "station_code");
  assert.equal(fila.via, "key");
  assert.equal(fila.organizer_id, null);
  assert.ok(fila.created_at);

  // En el panel, quien lo hizo se dice "con la clave".
  const [entrada] = (await getPanelState(event)).actions;
  assert.deepEqual([entrada.action, entrada.via, entrada.by], ["station_code", "key", null]);
  assert.equal(panel.es["panel.actividad.conClave"], "con la clave");
  assert.equal(panel.en["panel.actividad.conClave"], "with the key");
});

test("cada cambio de un stand deja su fila, con la cuenta de quien lo hizo", async () => {
  const dueña = await cuenta("Dueña Stands");
  const ana = await cuenta("Ana Coorganiza");
  const event = await eventoDe(dueña);
  await co.acceptInvite((await co.createInvite(event, dueña.organizer)).token, ana.organizer, event);
  const url = `http://localhost/api/admin/${event.slug}/stands`;
  const stands = async (quien, body) => {
    const res = await standsPost(await pedido(url, { body, headers: conCookie(quien) }), enRuta(event.slug));
    return { status: res.status, cuerpo: await res.json() };
  };

  const creado = await stands(dueña, { action: "create", name: "Acme Cloud" });
  assert.equal(creado.status, 200);
  const standId = creado.cuerpo.stands[0].id;
  assert.equal((await stands(ana, { action: "update", standId, name: "Acme Nube" })).status, 200);
  assert.equal((await stands(ana, { action: "regenerate", standId })).status, 200);
  assert.equal((await stands(ana, { action: "update", standId: "otro", name: "x" })).status, 404);
  assert.equal((await stands(ana, { action: "create", name: "" })).status, 400);
  assert.equal((await stands(dueña, { action: "delete", standId })).status, 200);

  const quien = (r) => [r.action, r.via, r.organizer_id];
  assert.deepEqual((await filas(event)).map(quien), [
    ["stand_created", "organizer", dueña.organizer.id],
    ["stand_changed", "organizer", ana.organizer.id],
    ["station_code", "organizer", ana.organizer.id],
    ["stand_deleted", "organizer", dueña.organizer.id],
  ]);
  // En el panel, la cuenta abreviada, aunque cambie el nombre; lo último primero.
  const titular = co.shortAccount(dueña.organizer.publicKey);
  const invitada = co.shortAccount(ana.organizer.publicKey);
  await repo.upsertOrganizer({ publicKey: ana.organizer.publicKey, provider: "pollar", name: "Otro nombre" });
  const acciones = (await getPanelState(event)).actions;
  assert.deepEqual(
    acciones.map((a) => [a.action, a.via, a.by]),
    [
      ["stand_deleted", "organizer", titular],
      ["station_code", "organizer", invitada],
      ["stand_changed", "organizer", invitada],
      ["stand_created", "organizer", titular],
    ],
  );
});

for (const ruta of ["puestos", "stands"]) {
  test(`${ruta}: si falla el reemplazo, siguen el código anterior y el mismo registro`, async (t) => {
    const dueña = await cuenta("Dueña Código");
    const event = await eventoDe(dueña);
    const headers = conCookie(dueña);
    const url = `http://localhost/api/admin/${event.slug}/${ruta}`;
    if (ruta === "stands") {
      const crear = await pedido(url, { body: { action: "create", name: "Acme" }, headers });
      assert.equal((await standsPost(crear, enRuta(event.slug))).status, 200);
    }
    const antes = await ensureStationCodes(event);
    const puesto = antes.find((c) => c.kind === (ruta === "stands" ? "stand" : "gate"));
    const historial = await filas(event);
    const db = getDb();
    const run = db.run.bind(db);
    t.mock.method(db, "run", async (sql, args) => {
      if (/^(INSERT INTO|UPDATE) station_codes/.test(sql)) throw new Error("falló el reemplazo");
      return run(sql, args);
    });
    const body = ruta === "stands" ? { action: "regenerate", standId: puesto.standId } : { code: puesto.code };
    const post = ruta === "stands" ? standsPost : puestos;
    await assert.rejects(post(await pedido(url, { body, headers }), enRuta(event.slug)), /falló el reemplazo/);
    assert.deepEqual(await listStationCodes(event.id), antes);
    assert.deepEqual(await filas(event), historial);
  });
}

test("si falla el código, el stand ya creado queda en el registro", async (t) => {
  const dueña = await cuenta("Dueña Stand");
  const event = await eventoDe(dueña);
  const db = getDb();
  const run = db.run.bind(db);
  t.mock.method(db, "run", async (sql, args) => {
    if (sql.startsWith("INSERT INTO station_codes")) throw new Error("falló el código");
    return run(sql, args);
  });
  const request = await pedido(`http://localhost/api/admin/${event.slug}/stands`, { body: { action: "create", name: "Acme" }, headers: conCookie(dueña) });
  await assert.rejects(standsPost(request, enRuta(event.slug)), /falló el código/);
  assert.deepEqual((await filas(event)).map((r) => r.action), ["stand_created"]);
});

test("cambiar la clave del panel queda a nombre de la dueña", async () => {
  const dueña = await cuenta("Dueña Clave");
  const event = await eventoDe(dueña);
  const res = await equipoPost(await pedido(`http://localhost/api/admin/${event.slug}/equipo`, { body: { accion: "cambiarClave" }, headers: conCookie(dueña) }), enRuta(event.slug));
  assert.equal(res.status, 200);
  assert.deepEqual(
    (await filas(event)).map((r) => [r.action, r.via, r.organizer_id]),
    [["panel_key", "organizer", dueña.organizer.id]],
  );
});

test("importar la lista deja una fila, sin nombres ni correos de quienes asisten", async () => {
  const dueña = await cuenta("Dueña Importa");
  const event = await eventoDe(dueña);
  const archivo = () => new File([readFileSync(join(APP_DIR, "tests", "fixtures", "luma-invitados.csv.txt"))], "invitados.csv", { type: "text/csv" });
  const llamar = async (campos, headers) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(campos)) form.set(k, v);
    const request = new NextRequest(`http://localhost/api/admin/${event.slug}/importar`, { method: "POST", body: form, headers });
    const res = await importar(request, enRuta(event.slug));
    return { status: res.status, cuerpo: await res.json() };
  };
  const vista = await llamar({ accion: "vista", archivo: archivo() }, await conClave(event));
  assert.equal(vista.status, 200);
  assert.equal((await filas(event)).length, 0, "mirar la lista no es importarla");

  const r = await llamar({ accion: "importar", archivo: archivo(), estados: '["approved"]', tipos: "{}", tipoPorDefecto: vista.cuerpo.preview.defaultTypeId }, conCookie(dueña));
  assert.equal(r.status, 200, JSON.stringify(r.cuerpo));
  const lista = await filas(event);
  assert.deepEqual(
    lista.map((f) => [f.action, f.via, f.organizer_id]),
    [["import", "organizer", dueña.organizer.id]],
  );

  // Ni en la base ni en el panel: ningún nombre ni correo de las personas importadas.
  const personas = (await repo.listPassesWithPerson(event.id)).map((p) => p.person);
  assert.ok(personas.length > 0);
  const guardado = JSON.stringify([lista, (await getPanelState(event)).actions]);
  assert.doesNotMatch(guardado, /@/);
  for (const persona of personas) {
    assert.ok(!guardado.includes(persona.name), `no guarda el nombre de ${persona.id}`);
    assert.ok(!guardado.includes(persona.email));
  }
  assert.deepEqual(Object.keys(lista[0]).sort(), ["action", "created_at", "event_id", "id", "organizer_id", "via"]);
});

test("la lista solo se ve con entrada al panel: sin la clave ni la cuenta, 401", async () => {
  const dueña = await cuenta(""); // Una cuenta sin nombre también tiene que identificarse.
  const otra = await cuenta("Otra Cuenta");
  const event = await eventoDe(dueña);
  const [puerta] = await ensureStationCodes(event);
  await puestos(await pedido(`http://localhost/api/admin/${event.slug}/puestos`, { body: { code: puerta.code }, headers: conCookie(dueña) }), enRuta(event.slug));
  const url = `http://localhost/api/admin/${event.slug}`;

  const sin = await panelGet(await pedido(url, { method: "GET" }), enRuta(event.slug));
  assert.equal(sin.status, 401);
  assert.equal((await sin.json()).actions, undefined);
  const ajena = await panelGet(await pedido(url, { method: "GET", headers: conCookie(otra) }), enRuta(event.slug));
  assert.equal(ajena.status, 401);

  const con = await panelGet(await pedido(url, { method: "GET", headers: await conClave(event) }), enRuta(event.slug));
  assert.equal(con.status, 200);
  assert.deepEqual(
    (await con.json()).actions.map((a) => [a.action, a.via, a.by]),
    [["station_code", "organizer", co.shortAccount(dueña.organizer.publicKey)]],
  );
});
