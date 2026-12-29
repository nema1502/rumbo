// La mesa entera abre con un solo código: los canjes que en el panel tienen la misma mesa ("Mesa 1" para el
// desayuno y el almuerzo) comparten código, y el escáner elige en el selector qué se entrega ahora, con el
// nombre de ese canje grande arriba y la mesa debajo. Del celular de la mesa bajan solo los canjes de esa
// mesa, cada opción con su tope, y el servidor acepta de ese código los canjes de cualquiera de ellas (y
// rechaza los de las otras y las entradas). Los códigos por canje quedan intactos y siguen valiendo solo
// para el suyo. Sin red: la cadena es de mentira.
import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
const { getRepo } = await import("../src/server/repo.ts");
const { getDb } = await import("../src/server/base/index.ts");
const { ensureStationCodes, resolveStationCode, regenerateStationCode, getPanelState } = await import("../src/server/panel.ts");
const { processScanItems, stationOf } = await import("../src/server/escaner.ts");
const { estacionDeOpcion, decideVerdict } = await import("../src/lib/escaner-api.ts");
const { openPglite } = await import("../src/server/base/pglite.ts");
const { plainSecrets } = await import("../src/server/base/cifrado.ts");
const { migratePostgres } = await import("../src/server/base/migrar.ts");
const MIGRACIONES_PG = join("src", "server", "migrations-pg");

const repo = getRepo();
const ahora = () => new Date().toISOString();
/** La cadena de mentira: cada transacción entra con su hash. */
const red = {
  redeem: async (_contract, _account, _benefit, hooks) => {
    await hooks?.onSubmitted?.("tx");
    return { hash: "tx" };
  },
  checkIn: async (_contract, _account, hooks) => {
    await hooks?.onSubmitted?.("tx1");
    return { hash: "tx1" };
  },
  outcome: async () => "success",
};
const rutas = {
  open: (await import("../src/app/api/scan/open/route.ts")).POST,
};
const llamar = async (ruta, body) => {
  const res = await rutas[ruta](await pedido(`http://localhost/api/scan/${ruta}`, { body, ip: "200.1.1.1" }));
  return { status: res.status, cuerpo: await res.json() };
};
const porId = (lista) => [...lista].sort((a, b) => String(a.id ?? a).localeCompare(String(b.id ?? b)));
/** Cada lectura viaja con el QR del impreso: así la lectura llega hasta el espejo. */
const qrDe = (d, pass) => qrImpreso(d.event.id, pass.id);
const canje = (pass, benefitId, clientId, extra = {}) => ({
  clientId,
  action: "redeem",
  passId: pass.id,
  benefitId,
  scannedAt: ahora(),
  scannerId: "celu",
  ...extra,
});

/** Un evento de prueba con dos canjes de comida en una mesa, un souvenir en la misma mesa y una taza en otra. */
async function mesaDePrueba() {
  const d = await eventoDePrueba(repo, { beneficio: false });
  const desayuno = await repo.createBenefit({ eventId: d.event.id, name: "Desayuno", kind: "lunch", station: "Mesa 1" });
  const almuerzo = await repo.createBenefit({ eventId: d.event.id, name: "Almuerzo", kind: "lunch", station: "Mesa 1", stock: 2 });
  const souvenir = await repo.createBenefit({ eventId: d.event.id, name: "Souvenir", kind: "merch", station: "Mesa 1", stock: 7 });
  const taza = await repo.createBenefit({ eventId: d.event.id, name: "Taza de Acme", kind: "merch", station: "Mesa 2" });
  let indice = 0;
  for (const benefit of [desayuno, almuerzo, souvenir, taza]) await repo.linkBenefit(d.ticket.id, benefit.id, indice++);
  const codigos = await ensureStationCodes(d.event, repo);
  return { ...d, desayuno, almuerzo, souvenir, taza, codigos, mesa: codigos.find((c) => c.kind === "mesa") };
}

test("los canjes con la misma mesa abren con un solo código, que trae sus canjes, y cada canje conserva su código propio", async () => {
  const d = await mesaDePrueba();
  assert.ok(d.mesa, "hay un código para la mesa con tres canjes");
  assert.deepEqual([d.mesa.eventId, d.mesa.benefitId, d.mesa.standId, d.mesa.mesa], [d.event.id, null, null, "Mesa 1"]);
  assert.equal(d.codigos.filter((c) => c.kind === "benefit").length, 4, "cada canje conserva su propio código");
  assert.equal((await ensureStationCodes(d.event, repo)).length, d.codigos.length, "abrir el panel de nuevo no agrega más");
  // El código de la mesa abre el puesto con sus canjes (desayuno, almuerzo y souvenir; no la taza).
  const acceso = await resolveStationCode(d.mesa.code, repo);
  assert.equal(acceso.kind, "mesa");
  assert.deepEqual(acceso.mesaBenefits.map((b) => b.id).sort(), [d.desayuno.id, d.almuerzo.id, d.souvenir.id].sort(), "los canjes de la mesa");
  // La compatibilidad: cada código por canje sigue valiendo, y solo para el suyo.
  for (const benefit of [d.desayuno, d.almuerzo, d.souvenir, d.taza]) {
    const suyo = await resolveStationCode(d.codigos.find((c) => c.kind === "benefit" && c.benefitId === benefit.id).code, repo);
    assert.deepEqual([suyo.kind, suyo.benefit?.id], ["benefit", benefit.id]);
  }
  // La puerta no se toca: un evento sin canjes compartiendo mesa no recibe códigos de mesa.
  const otro = await eventoDePrueba(repo, { beneficio: false });
  const codigos = await ensureStationCodes(otro.event, repo);
  assert.ok(!codigos.some((c) => c.kind === "mesa"), "sin mesa compartida, no hay código de mesa");
});

// Reproduce resolveStationCode + stationOf de ce57f88: un kind desconocido caía a la puerta.
async function puestoAnterior(db, code) {
  const row = await db.one("SELECT * FROM station_codes WHERE code = ?", [code]);
  if (!row) return null;
  if (row.kind === "benefit") return row.benefit_id || null;
  if (row.kind === "stand") return row.stand_id || null;
  return "gate";
}

async function probarMigracion(db, eventId, code) {
  assert.equal(await puestoAnterior(db, code), null, "al volver al despliegue anterior el código no abre nada");
  const insert = () => db.run("INSERT INTO station_codes (code, event_id, kind, mesa_key, created_at) SELECT 'ZZZZZZZZMMMM', event_id, 'benefit', mesa_key, created_at FROM station_codes WHERE code = ?", [code]);
  await assert.rejects(insert(), undefined, "una mesa, un código por evento");
  await assert.rejects(db.run("UPDATE station_codes SET kind = 'gate' WHERE code = ?", [code]));
  await assert.rejects(db.run("INSERT INTO station_codes (code, event_id, kind, created_at) VALUES ('ZZZZZZZZOOOO', ?, 'mesa', ?)", [eventId, ahora()]));
}

test("rollback: el despliegue anterior no abre la mesa como puerta", async () => {
  const d = await mesaDePrueba();
  await probarMigracion(getDb(), d.event.id, d.mesa.code);
  assert.equal(await puestoAnterior(getDb(), d.codigos.find((c) => c.kind === "gate").code), "gate");
});

test("Postgres: índice de mesa y rollback cerrado", async () => {
  const db = openPglite(null, plainSecrets);
  try {
    await migratePostgres(db, MIGRACIONES_PG);
    await db.run("INSERT INTO events (id, slug, name, starts_at, place, organizer_name, created_at) VALUES ('e1', 'una-mesa', 'Una mesa', '2026-11-22T09:00:00-04:00', 'Santa Cruz', 'La comunidad', ?)", [ahora()]);
    await db.run("INSERT INTO station_codes (code, event_id, kind, mesa_key, created_at) VALUES ('AAAAMMMMPPPP', 'e1', 'benefit', 'grupo', ?)", [ahora()]);
    await probarMigracion(db, "e1", "AAAAMMMMPPPP");
  } finally {
    await db.close();
  }
});

test("dos celulares sin señal: baja en ambas opciones y dos colas que sobreviven al cambio de nombre", async () => {
  const { abrirCola, nuevaEntrada, agruparParaSincronizar } = await import("../src/lib/cola.ts");
  const d = await eventoDePrueba(repo, { beneficio: false });
  const comidas = [];
  for (const name of ["Desayuno", "Almuerzo"]) {
    const b = await repo.createBenefit({ eventId: d.event.id, name, kind: "lunch", station: "Patio" });
    await repo.linkBenefit(d.ticket.id, b.id, comidas.length);
    comidas.push(b);
  }
  const { code } = (await ensureStationCodes(d.event, repo)).find((c) => c.kind === "mesa");
  const { pass } = await paseDePrueba(repo, d, { name: "Ana", account: "GANA8880" });
  const baja = (await paseDePrueba(repo, d, { name: "Baja", account: "GBAJA888" })).pass;
  await repo.updatePass(pass.id, { checkedInAt: ahora() });
  await repo.updatePass(baja.id, { checkedInAt: ahora(), diet: "privada" });
  await repo.revokePass(d.event.id, baja.id);
  const celulares = [];
  for (const comida of comidas) {
    const scannerId = `celu-${comida.name}`;
    const { cuerpo: foto } = await llamar("open", { code, scannerId });
    assert.ok(!JSON.stringify(foto).includes(baja.id));
    assert.ok(!JSON.stringify(foto).includes("privada"));
    const opcion = estacionDeOpcion(foto.station, comida.id);
    const leer = (p) => decideVerdict({ ok: true, passId: p.id, via: "printed" }, opcion, foto.passes.find((v) => v.id === p.id));
    assert.equal(leer(baja).reason, "revoked");
    assert.equal(leer(pass).kind, "ok");
    const entrada = nuevaEntrada({ eventId: d.event.id, stationId: foto.station.id, code, token: foto.session.token, scannerId, passId: pass.id, action: "redeem", benefitId: opcion.id, qr: await qrDe(d, pass) });
    const cola = await abrirCola();
    await cola.add(entrada);
    celulares.push({ scannerId, cola });
  }
  for (const b of comidas) await repo.updateBenefit(b.id, { station: "Jardín" });
  const mesa = (await ensureStationCodes(d.event, repo)).find((c) => c.kind === "mesa");
  assert.deepEqual([mesa.code, mesa.mesa], [code, "Jardín"]);
  for (const { scannerId, cola } of celulares) {
    const pendientes = await cola.list(d.event.id);
    assert.equal(pendientes.length, 1);
    const { cuerpo: foto } = await llamar("open", { token: pendientes[0].token, scannerId });
    assert.equal(foto.station.id, pendientes[0].stationId);
    const [grupo] = agruparParaSincronizar(pendientes, { code, token: foto.session.token, eventId: d.event.id, stationId: foto.station.id });
    assert.equal(grupo.token, foto.session.token);
    const station = stationOf(await resolveStationCode(grupo.code, repo));
    const [result] = await processScanItems(repo, d.event, station, grupo.entries, red);
    assert.equal(result.status, "synced");
    await cola.update(result.clientId, { status: result.status });
    assert.equal((await cola.list(d.event.id))[0].status, "synced");
  }
  assert.deepEqual((await repo.listRedemptions(d.event.id)).map((r) => r.benefitId).sort(), comidas.map((b) => b.id).sort());
});

test("el código no sigue al nombre si la mesa cambia de canjes", async () => {
  const d = await mesaDePrueba();
  await repo.updateBenefit(d.taza.id, { station: "Mesa 1" });
  const nueva = (await ensureStationCodes(d.event, repo)).filter((c) => c.kind === "mesa");
  assert.equal(nueva.length, 1);
  assert.notEqual(nueva[0].code, d.mesa.code);
  assert.equal(await resolveStationCode(d.mesa.code, repo), null);
});

test("abrir la mesa con el código baja solo sus canjes: el selector trae a los tres con su tope, y la dieta de quien come ahí", async () => {
  const d = await mesaDePrueba();
  const ana = await paseDePrueba(repo, d, { name: "Ana Mesa", account: "GANA8880" });
  await repo.updatePass(ana.pass.id, { diet: "vegetariana" });
  // Bea termina solo el souvenir: trae un canje de la mesa pero no comida, y su dieta igual no baja.
  const soloSouvenir = await repo.createTicketType({ eventId: d.event.id, name: "Solo souvenir", priceUsdc: 0, contractId: "CPRUEBA" });
  await repo.linkBenefit(soloSouvenir.id, d.souvenir.id, 0);
  const bea = await paseDePrueba(repo, { event: d.event, ticket: soloSouvenir }, { name: "Bea Merch", account: "GBEA8880" });
  await repo.updatePass(bea.pass.id, { diet: "vegana" });

  const { status, cuerpo } = await llamar("open", { code: d.mesa.code, scannerId: "celu-mesa" });
  assert.equal(status, 200);
  const mesa = cuerpo.station;
  assert.equal(mesa.kind, "mesa");
  assert.deepEqual([mesa.name, mesa.place], ["Mesa 1", "Mesa 1"]);
  assert.equal(mesa.food, true, "la mesa tiene canjes de comida");
  const opciones = porId(mesa.options.map((o) => ({ id: o.id, name: o.name, food: Boolean(o.food), stock: o.stock ?? null })));
  assert.deepEqual(opciones, porId([
    { id: d.desayuno.id, name: "Desayuno", food: true, stock: null },
    { id: d.almuerzo.id, name: "Almuerzo", food: true, stock: { total: 2, left: 2, over: 0 } },
    { id: d.souvenir.id, name: "Souvenir", food: false, stock: { total: 7, left: 7, over: 0 } },
  ]), "cada opción lleva el tope de su canje");
  assert.deepEqual(cuerpo.stock, null, "la foto no lleva un tope único: el de cada opción va en su selector");
  const anaFoto = cuerpo.passes.find((p) => p.id === ana.pass.id);
  assert.deepEqual(anaFoto.benefits.sort(), [d.desayuno.id, d.almuerzo.id, d.souvenir.id].sort(), "los canjes de la mesa, no el resto");
  assert.deepEqual(anaFoto.redeemed, {}, "nada canjeado todavía");
  assert.equal(anaFoto.diet, "vegetariana", "la dieta baja de quien trae comida de la mesa");
  const beaFoto = cuerpo.passes.find((p) => p.id === bea.pass.id);
  assert.deepEqual([beaFoto.benefits, beaFoto.diet], [[d.souvenir.id], null], "sin comida en los canjes de la mesa, la dieta no baja");
  assert.ok(!cuerpo.passes.some((p) => p.benefits.includes(d.taza.id)), "los canjes de la otra mesa no bajan");

  // Tras entregar un almuerzo, la foto fresca lo lleva canjeado y el tope del almuerzo baja.
  const r = await processScanItems(repo, d.event, stationOf(await resolveStationCode(d.mesa.code, repo)), [canje(ana.pass, d.almuerzo.id, "m-1", { qr: await qrDe(d, ana.pass) })], red);
  assert.deepEqual(r.map((x) => x.status), ["synced"]);
  const fresca = await llamar("open", { code: d.mesa.code, scannerId: "celu-mesa" });
  const anaDeNuevo = fresca.cuerpo.passes.find((p) => p.id === ana.pass.id);
  assert.ok(anaDeNuevo.redeemed[d.almuerzo.id], "el canje quedó en la foto");
  assert.equal(fresca.cuerpo.station.options.find((o) => o.id === d.almuerzo.id).stock.left, 1, "queda un almuerzo");
});

test("del código de la mesa salen los canjes de sus opciones, y nada más: ni los de otra mesa ni entradas ni visitas", async () => {
  const d = await mesaDePrueba();
  const ana = await paseDePrueba(repo, d, { name: "Ana Mesa", account: "GANA8880" });
  const station = stationOf(await resolveStationCode(d.mesa.code, repo));
  assert.deepEqual(station.kind, "mesa");
  const envio = async (item) => (await processScanItems(repo, d.event, station, [item], red))[0];
  assert.equal((await envio(canje(ana.pass, d.almuerzo.id, "m-almuerzo", { qr: await qrDe(d, ana.pass) }))).status, "synced", "el canje de la mesa entra");
  assert.equal((await envio(canje(ana.pass, d.desayuno.id, "m-desayuno", { qr: await qrDe(d, ana.pass) }))).status, "synced", "el otro canje de la mesa también");
  assert.deepEqual(await envio(canje(ana.pass, d.taza.id, "m-taza", { qr: await qrDe(d, ana.pass) })), { clientId: "m-taza", status: "rejected", txHash: null, error: "fuera del puesto" }, "un canje de la otra mesa no entra");
  assert.deepEqual(
    await envio({ clientId: "m-entrada", action: "checkin", passId: ana.pass.id, benefitId: null, scannedAt: ahora(), scannerId: "celu", via: "manual" }),
    { clientId: "m-entrada", status: "rejected", txHash: null, error: "fuera del puesto" },
    "una entrada a mano sin su código de puerta tampoco",
  );
  assert.deepEqual(
    await envio({ clientId: "m-visita", action: "visit", passId: ana.pass.id, benefitId: null, scannedAt: ahora(), scannerId: "celu" }),
    { clientId: "m-visita", status: "rejected", txHash: null, error: "fuera del puesto" },
    "una visita es de un stand",
  );
  // Y con el código antiguo del canje (compatibilidad) nada cambia: entra solo su canje.
  const vieja = stationOf(await resolveStationCode(d.codigos.find((c) => c.kind === "benefit" && c.benefitId === d.souvenir.id).code, repo));
  const conViejo = async (item) => (await processScanItems(repo, d.event, vieja, [item], red))[0];
  assert.equal((await conViejo(canje(ana.pass, d.souvenir.id, "v-souvenir", { qr: await qrDe(d, ana.pass) }))).status, "synced", "el código del canje sigue valiendo para el suyo");
  assert.deepEqual(await conViejo(canje(ana.pass, d.almuerzo.id, "v-almuerzo", { qr: await qrDe(d, ana.pass) })), { clientId: "v-almuerzo", status: "rejected", txHash: null, error: "fuera del puesto" }, "y solo para el suyo");
});

test("el selector del escáner arma el puesto del canje elegido: decide con él, sin cámara", () => {
  const mesa = { id: "Mesa 1", kind: "mesa", name: "Mesa 1", place: "Mesa 1", food: true, options: [{ id: "d", name: "Desayuno", food: true }, { id: "a", name: "Almuerzo", food: true, stock: { total: 2, left: 2, over: 0 } }] };
  assert.deepEqual(estacionDeOpcion(mesa, "a"), { id: "a", kind: "benefit", name: "Almuerzo", place: "Mesa 1", food: true });
  assert.equal(estacionDeOpcion(mesa, "x"), null, "una opción que no es de la mesa no abre nada");
  assert.equal(estacionDeOpcion(mesa, null)?.id, "d", "sin elección, la primera");
  assert.equal(estacionDeOpcion({ id: "gate", kind: "gate", name: "", place: null }, "a"), null, "la puerta no es una mesa");

  // Con la opción elegida el veredicto se decide igual que en un puesto de mesa de canje.
  const elegido = estacionDeOpcion(mesa, "a");
  const verification = { ok: true, passId: "PASS1234", via: "live" };
  const traeAlmuerzo = { id: "PASS1234", name: "Ana Mesa", benefits: ["a"], checkedInAt: "2026-11-22T10:00:00Z", redeemed: {}, diet: "vegetariana" };
  assert.deepEqual(decideVerdict(verification, elegido, traeAlmuerzo, undefined), { kind: "ok", action: "redeem", passId: "PASS1234", name: "Ana Mesa", credential: "attendee", team: null, diet: "vegetariana" });
  assert.equal(decideVerdict(verification, elegido, { ...traeAlmuerzo, benefits: [] }, undefined).reason, "not_included", "una entrada sin ese canje no corresponde");
  assert.equal(decideVerdict(verification, elegido, { ...traeAlmuerzo, redeemed: { a: "2026-11-22T10:05:00Z" } }, undefined).kind, "already", "ya canjeado");
});

test("el panel muestra el código de la mesa con los canjes que abre, y cambiarlo deja el mismo puesto", async () => {
  const d = await mesaDePrueba();
  const state = await getPanelState(d.event, repo);
  const fila = state.stations.find((s) => s.kind === "mesa");
  assert.ok(fila, "el panel lista el código de la mesa");
  assert.equal(fila.code, d.mesa.code, "el código de la mesa");
  assert.equal(fila.station, "Mesa 1", "la mesa queda anotada");
  assert.equal(fila.benefitName, state.benefits.filter((b) => b.station === "Mesa 1").map((b) => b.name).join(", "), "los nombres de los canjes que abre");
  // Cambiar el código desde el panel conserva el puesto: la misma mesa.
  const nuevo = await regenerateStationCode(d.event, d.mesa.code, repo);
  assert.ok(nuevo && nuevo.code !== d.mesa.code);
  assert.deepEqual([nuevo.kind, nuevo.mesa, nuevo.benefitId], ["mesa", "Mesa 1", null]);
  assert.deepEqual((await resolveStationCode(nuevo.code, repo)).mesaBenefits.map((b) => b.id).sort(), [d.desayuno.id, d.almuerzo.id, d.souvenir.id].sort(), "el nuevo abre los mismos canjes");
  assert.equal(await resolveStationCode(d.mesa.code, repo), null, "el viejo deja de abrir");
});

test("Postgres antes de 048: panel con puerta, canjes y stand; mesa solo desde 048", async () => {
  const db = openPglite(null, plainSecrets);
  const previous = getDb();
  try {
    await migratePostgres(db, MIGRACIONES_PG);
    await db.exec("ALTER TABLE station_codes DROP COLUMN mesa_ids, DROP COLUMN mesa_key CASCADE");
    globalThis.__rumboDb = db;
    const { SqlRepo } = await import("../src/server/repo/sql.ts");
    const pg = new SqlRepo(db);
    const d = await eventoDePrueba(pg, { beneficio: false });
    for (const name of ["A", "B"]) await pg.createBenefit({ eventId: d.event.id, name, kind: "lunch", station: "Mesa" });
    await db.run("INSERT INTO stands (id, event_id, name, created_at) VALUES ('s', ?, 'Stand', ?)", [d.event.id, ahora()]);
    assert.deepEqual((await ensureStationCodes(d.event, pg)).map(c => c.kind).sort(), ["benefit", "benefit", "gate", "stand"]);
    await db.exec("ALTER TABLE station_codes ADD COLUMN mesa_key TEXT");
    assert.equal((await ensureStationCodes(d.event, pg)).length, 5);
  } finally { globalThis.__rumboDb = previous; await db.close(); }
});

for (const legacy of [false, true]) test(`al sumar un canje solo sube la cola original, sin foto ni permisos nuevos (${legacy ? "código de 048" : "050"})`, async (t) => {
  const { networkChain } = await import("../src/server/escaner.ts");
  const { revokeScanner } = await import("../src/server/sesion-escaner.ts");
  const redeem = t.mock.method(networkChain, "redeem", red.redeem);
  rutas.sync = (await import("../src/app/api/scan/sync/route.ts")).POST;
  rutas.anotar = (await import("../src/app/api/scan/anotar/route.ts")).POST;
  const d = await mesaDePrueba();
  const { pass } = await paseDePrueba(repo, d);
  await repo.updatePass(pass.id, { checkedInAt: ahora() });
  const { code } = d.mesa;
  const { cuerpo: foto } = await llamar("open", { code, scannerId: "celu" });
  const token = foto.session.token;
  const qr = await qrDe(d, pass);
  const item = canje(pass, d.desayuno.id, `pendiente-${legacy}`, { qr });
  await repo.updateBenefit(d.taza.id, { station: "Mesa 1" });
  await ensureStationCodes(d.event, repo);
  if (legacy) {
    await getDb().run("UPDATE station_codes SET mesa_ids = NULL WHERE code = ?", [code]);
    await getDb().run("DELETE FROM mesa_snapshots WHERE event_id = ?", [d.event.id]);
  }
  const auth = { token, ...(legacy ? { mesaIds: foto.station.options.map(o => o.id) } : {}) };
  for (const [ruta, body] of [["open", { code }], ["open", auth], ["anotar", { ...auth, item }], ["sync", { code, items: [item] }]]) {
    assert.deepEqual(await llamar(ruta, body), { status: 409, cuerpo: { error: "table_regrouping" } });
  }
  const sync = (...items) => llamar("sync", { ...auth, items, snapshot: true });
  assert.equal((await sync({ ...item, scannerId: "otro" })).status, 400);
  if (legacy) assert.equal((await llamar("sync", { token, mesaIds: [...auth.mesaIds, d.taza.id], items: [item] })).status, 409);
  const late = (await paseDePrueba(repo, d)).pass;
  const forged = canje(late, d.desayuno.id, `late-${late.id}`, { qr: await qrDe(d, late), scannedAt: item.scannedAt });
  assert.equal((await sync(forged)).cuerpo.results[0].status, "rejected");
  const denied = await sync({ ...item, benefitId: d.taza.id }, { ...item, action: "checkin", benefitId: null }, { ...item, action: "visit", benefitId: null });
  assert.deepEqual(denied.cuerpo.results.map(r => r.status), ["rejected", "rejected", "rejected"]);
  assert.equal(denied.cuerpo.snapshot, null);
  assert.deepEqual(await repo.listRedemptions(d.event.id), []);
  assert.equal(redeem.mock.callCount(), 0);
  const ok = await sync(item);
  assert.equal(ok.cuerpo.results[0].status, "synced");
  assert.equal(ok.cuerpo.tableChanged, true);
  assert.equal(ok.cuerpo.snapshot, null);
  assert.equal(await revokeScanner(d.event.id, code, "celu"), true);
  assert.equal((await sync(canje(pass, d.almuerzo.id, "baja", { qr }))).cuerpo.error, "session_revoked");
  assert.deepEqual((await repo.listRedemptions(d.event.id)).map(r => r.benefitId), [d.desayuno.id]);
  assert.equal(redeem.mock.callCount(), 1);
});

for (const refresh of [false, true]) test(`mesa cambiada: cola mixta limitada a la última foto de esta ficha (${refresh ? "sync" : "open"}), aunque falseen la hora`, async (t) => {
  const { networkChain } = await import("../src/server/escaner.ts");
  const redeem = t.mock.method(networkChain, "redeem", red.redeem);
  rutas.sync = (await import("../src/app/api/scan/sync/route.ts")).POST;
  const d = await mesaDePrueba();
  const { code } = d.mesa;
  const open = async () => (await llamar("open", { code, scannerId: "celu" })).cuerpo.session.token;
  const prior = await open();
  const issue = async () => {
    const { pass } = await paseDePrueba(repo, d);
    await repo.updatePass(pass.id, { checkedInAt: ahora() });
    return canje(pass, d.desayuno.id, `mix-${pass.id}`, { qr: await qrDe(d, pass) });
  };
  const known = await issue();
  const token = refresh ? prior : await open();
  if (refresh) {
    const { cuerpo } = await llamar("sync", { token, items: [], snapshot: true });
    assert.ok(cuerpo.snapshot.passes.some(p => p.id === known.passId));
  }
  const unseen = await issue();
  await repo.updateBenefit(d.desayuno.id, { station: "Otra mesa" });
  await ensureStationCodes(d.event, repo);
  assert.equal((await llamar("open", { token })).status, 409);
  const fresh = await issue();
  const forged = item => ({ ...item, scannedAt: known.scannedAt });
  const { cuerpo, status } = await llamar("sync", { token, items: [forged(fresh), known, forged(unseen)], snapshot: true });
  assert.equal(status, 200);
  assert.equal(cuerpo.snapshot, null);
  assert.equal(cuerpo.tableChanged, true);
  assert.deepEqual(cuerpo.results.map(r => [r.clientId, r.status]), [[fresh.clientId, "rejected"], [known.clientId, "synced"], [unseen.clientId, "rejected"]]);
  assert.deepEqual((await repo.listRedemptions(d.event.id)).map(r => r.passId), [known.passId]);
  assert.equal(redeem.mock.callCount(), 1);
  if (!refresh) {
    const other = await llamar("sync", { token: prior, items: [{ ...known, clientId: `other-${known.passId}` }] });
    assert.equal(other.cuerpo.results[0].status, "rejected", "otra ficha del mismo celular no hereda la foto");
    assert.equal((await repo.listRedemptions(d.event.id)).length, 1);
  }
});
