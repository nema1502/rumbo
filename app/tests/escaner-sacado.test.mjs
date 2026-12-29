// Sacar a un solo celular de un puesto sin cambiar el código a los demás: el panel lista los celulares de
// cada puesto (quedan anotados con su ficha en la base, sesion-escaner.ts, porque la ficha firmada no se
// guarda en ningún lado) y le saca a uno: su ficha contesta 401 session_revoked (distinto de "vencida" y de
// "cerrado") y los demás del mismo puesto siguen sincronizando. Si ese celular vuelve a abrir el puesto con
// el código, vuelve a estar dentro. En el celular, la baja borra la foto del evento que tenía guardada sin
// tocar los registros pendientes de la cola. Sin red.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
const { getRepo } = await import("../src/server/repo.ts");
const { ensureStationCodes, getOrCreateOrganizerKey, getPanelState, regenerateStationCode } = await import("../src/server/panel.ts");
const { abrirCola, nuevaEntrada } = await import("../src/lib/cola.ts");
const { SCAN_SESSION_TTL_MS, SEEN_EVERY_MS, issueScanSession, markScannerSeen, revokeScanner, scannerSessionsByEvent } = await import("../src/server/sesion-escaner.ts");
const rutas = {
  open: (await import("../src/app/api/scan/open/route.ts")).POST,
  sync: (await import("../src/app/api/scan/sync/route.ts")).POST,
  sacar: (await import("../src/app/api/admin/[slug]/escaneres/route.ts")).POST,
};

const repo = getRepo();

// Sin red: las cuentas y el contrato son de mentira (la entrada entra igual).
let numero = 0;
globalThis.__rumboAccounts = {
  kind: "dev",
  getOrCreateForPerson: async (personId) => `G${personId.replace(/-/g, "").toUpperCase().padEnd(55, "A").slice(0, 55)}`,
};
const stellar = await import("../src/server/stellar.ts");
stellar.rumboPass.checkIn = async () => ({ hash: `hc-${++numero}`, ledger: 1, returnValue: numero, arrival: numero });

const llamar = async (ruta, body, ip = "200.1.1.1") => {
  const res = await rutas[ruta](await pedido(`http://localhost/api/busca/${ruta}`, { body, ip }));
  return { status: res.status, cuerpo: res.headers.get("content-type")?.includes("json") ? await res.json() : null };
};
const abrir = (code, ip, scannerId) => llamar("open", { code, scannerId }, ip);
const sacar = async (d, body, key) => {
  const res = await rutas.sacar(await pedido(`http://localhost/api/admin/${d.event.slug}/escaneres?k=${key}`, { body }), { params: Promise.resolve({ slug: d.event.slug }) });
  return { status: res.status, cuerpo: res.headers.get("content-type")?.includes("json") ? await res.json() : null };
};

async function evento() {
  const d = await eventoDePrueba(repo);
  const codigos = await ensureStationCodes(d.event, repo);
  return { ...d, puerta: codigos.find((c) => c.kind === "gate").code, mesa: codigos.find((c) => c.kind === "benefit").code };
}

test("abrir un puesto deja anotado a cada celular con su primera y su última vista, y el panel los lista por puesto", async () => {
  const d = await evento();
  const antes = Date.now();
  assert.equal((await abrir(d.puerta, "10.0.0.1", "celu-1")).status, 200);
  assert.equal((await abrir(d.puerta, "10.0.0.2", "celu-2")).status, 200);
  // El celular de una lectura (la foto fresca) también cuenta como conexión: llega con la ficha, no con el código.
  const sesionDelUno = (await abrir(d.puerta, "10.0.0.1", "celu-1")).cuerpo.session.token;
  await new Promise((r) => setTimeout(r, 15));
  assert.equal((await llamar("sync", { token: sesionDelUno, snapshot: false, items: [] }, "10.0.0.1")).status, 200);

  const sesiones = (await scannerSessionsByEvent(d.event.id)).filter((s) => s.code === d.puerta);
  assert.deepEqual(
    sesiones.map((s) => [s.scannerId, s.revokedAt]),
    [["celu-1", null], ["celu-2", null]],
  );
  const celu1 = sesiones.find((s) => s.scannerId === "celu-1");
  assert.ok(Date.parse(celu1.firstSeenAt) >= antes - 1000, "la primera vista es de hace un momento");
  assert.ok(Date.parse(celu1.lastSeenAt) > Date.parse(celu1.firstSeenAt), "la última quedó después, en cada conexión con la ficha");

  const state = await getPanelState(d.event);
  const puesto = state.stations.find((s) => s.code === d.puerta);
  assert.deepEqual(
    puesto.scanners.map((s) => [s.scannerId, s.revokedAt]),
    [["celu-1", null], ["celu-2", null]],
    "del más reciente al más viejo, con la baja que no",
  );
  const mesa = state.stations.find((s) => s.code === d.mesa);
  assert.deepEqual(mesa.scanners, [], "un puesto que nunca abrió un celular no lista nada");
});

test("sacar a un celular del puesto: su ficha contesta 401 session_revoked, los demás siguen, y reabrir con el código lo vuelve a dejar entrar", async () => {
  const d = await evento();
  const ana = await paseDePrueba(repo, d, { name: "Ana Quiroga", email: "ana.q@example.com" });
  const qr = await qrImpreso(d.event.id, ana.pass.id);
  const ttl = (n) => ({ clientId: n, action: "checkin", passId: ana.pass.id, benefitId: null, scannedAt: new Date().toISOString(), scannerId: "celu", qr });

  const uno = (await abrir(d.puerta, "10.0.0.1", "celu-1")).cuerpo.session.token;
  const dos = (await abrir(d.puerta, "10.0.0.2", "celu-2")).cuerpo.session.token;
  assert.equal((await llamar("sync", { token: uno, snapshot: false, items: [ttl("s-1")] }, "10.0.0.1")).cuerpo.results[0].status, "synced");

  const clave = await getOrCreateOrganizerKey(d.event.id);
  const { status, cuerpo } = await sacar(d, { code: d.puerta, scannerId: "celu-1" }, clave);
  assert.equal(status, 200);
  const puesto = cuerpo.state.stations.find((s) => s.code === d.puerta);
  assert.deepEqual(
    puesto.scanners.map((s) => [s.scannerId, s.revokedAt !== null]),
    [["celu-2", false], ["celu-1", true]],
    "los que quedan primero, el sacado al final",
  );

  // El sacado: 401 session_revoked, una y otra vez (no es vencida ni cerrado).
  for (let i = 0; i < 2; i++) assert.deepEqual(await llamar("sync", { token: uno, snapshot: false, items: [] }, "10.0.0.1"), { status: 401, cuerpo: { error: "session_revoked" } });
  // Los demás del mismo puesto siguen andando, y el puesto en sí no cambió.
  assert.equal((await llamar("sync", { token: dos, snapshot: false, items: [ttl("s-2")] }, "10.0.0.2")).cuerpo.results[0].status, "synced");
  // La última vista del sacado no se siguió moviendo: quedó en la hora de la baja.
  const revocado = (await scannerSessionsByEvent(d.event.id)).find((s) => s.scannerId === "celu-1" && s.code === d.puerta);
  assert.ok(revocado.revokedAt, "la baja quedó anotada en la base");

  // El mismo celular vuelve a abrir el puesto con el código: vuelve a estar dentro, con ficha nueva.
  const deVuelta = await abrir(d.puerta, "10.0.0.1", "celu-1");
  assert.equal(deVuelta.status, 200);
  assert.equal((await llamar("sync", { token: deVuelta.cuerpo.session.token, snapshot: false, items: [] }, "10.0.0.1")).status, 200);
  const vuelto = (await scannerSessionsByEvent(d.event.id)).find((s) => s.scannerId === "celu-1" && s.code === d.puerta);
  assert.equal(vuelto.revokedAt, null, "el upsert de reabrir borró la baja");
});

test("a quien sacaron se le dice eso también con la ficha vencida: su celular tiene el código, y con otra respuesta volvería a abrir solo", async () => {
  const d = await evento();
  for (const scannerId of ["celu-1", "celu-2"]) await abrir(d.puerta, "10.0.0.1", scannerId);
  await revokeScanner(d.event.id, d.puerta, "celu-1");
  const contesta = async (scannerId) => {
    const { token } = await issueScanSession({ eventId: d.event.id, code: d.puerta, scannerId }, Date.now() - SCAN_SESSION_TTL_MS - 1000);
    return (await llamar("sync", { token, snapshot: false, items: [] }, "10.0.0.1")).cuerpo;
  };
  assert.deepEqual([await contesta("celu-1"), await contesta("celu-2")], [{ error: "session_revoked" }, { error: "session_expired" }]);
});

test("la ruta de sacar pide la clave del panel, un cuerpo bien formado y un celular que está en el puesto", async () => {
  const d = await evento();
  await abrir(d.puerta, "10.0.0.1", "celu-1");
  const clave = await getOrCreateOrganizerKey(d.event.id);
  assert.deepEqual(await sacar(d, { code: d.puerta, scannerId: "celu-1" }, "malisima"), { status: 401, cuerpo: { error: "unauthorized" } });
  const bien = await sacar(d, { code: d.puerta, scannerId: "celu-1" }, clave);
  assert.equal(bien.status, 200);
  assert.deepEqual(
    bien.cuerpo.state.stations.find((s) => s.code === d.puerta).scanners.map((s) => [s.scannerId, s.revokedAt !== null]),
    [["celu-1", true]],
  );
  assert.equal((await sacar(d, { code: d.puerta, scannerId: "celu-1" }, clave)).status, 404, "sacar dos veces al mismo celular: la segunda ya no está dentro");
  assert.equal((await sacar(d, { code: d.mesa, scannerId: "celu-1" }, clave)).status, 404, "un celular de otro puesto");
  assert.equal((await sacar(d, { code: d.puerta }, clave)).status, 400, "sin scannerId");
  assert.equal((await sacar(d, {}, clave)).status, 400, "sin código");
});

test("la baja borra en el celular la foto del evento guardada, sin tocar los registros pendientes de la cola", async () => {
  const d = await evento();
  const cola = await abrirCola();
  await cola.saveSession({ code: d.puerta, token: "ficha-no-vale", scannerId: "celu-1", snapshot: { event: { id: d.event.id }, station: { id: "gate" } }, savedAt: new Date().toISOString() });
  const entrada = await nuevaEntrada({ eventId: d.event.id, stationId: "gate", code: d.puerta, token: "ficha-no-vale", action: "checkin", passId: "AAAAAAAA", benefitId: null, scannerId: "celu-1" });
  await cola.add(entrada);
  await cola.clearSession();
  assert.equal(await cola.getSession(), null, "la foto del evento y su ficha quedan borradas");
  assert.deepEqual((await cola.listPendingAll()).map((e) => e.clientId), [entrada.clientId], "lo pendiente de la cola queda, y sale cuando vuelva a abrir el puesto");
});

test("la ficha no cambia de celular: pedir otra con otro id sigue siendo del mismo, y quien abre sin decir su id también queda en el panel", async () => {
  const d = await evento();
  const uno = (await abrir(d.puerta, "10.0.0.1", "celu-1")).cuerpo.session.token;
  const otra = (await llamar("open", { token: uno, scannerId: "celu-9" }, "10.0.0.1")).cuerpo.session.token;
  assert.equal(await revokeScanner(d.event.id, d.puerta, "celu-1"), true);
  assert.deepEqual(await llamar("sync", { token: otra, snapshot: false, items: [] }, "10.0.0.1"), { status: 401, cuerpo: { error: "session_revoked" } });
  const enLaPuerta = async () => (await scannerSessionsByEvent(d.event.id)).filter((s) => s.code === d.puerta).map((s) => s.scannerId);
  assert.deepEqual(await enLaPuerta(), ["celu-1"], "celu-9 no aparece como uno más");

  const sinId = (await llamar("open", { code: d.puerta }, "10.0.0.3")).cuerpo.session.token;
  const nuevo = (await enLaPuerta()).find((id) => id !== "celu-1");
  assert.ok(nuevo, "se le puso un id y quedó anotado");
  await revokeScanner(d.event.id, d.puerta, nuevo);
  assert.equal((await llamar("sync", { token: sinId, snapshot: false, items: [] }, "10.0.0.3")).status, 401);
});

test("la última vista se escribe cada tanto, no en cada pedido; la baja se mira siempre", async () => {
  const d = await evento();
  const t0 = Date.now();
  const vista = async () => Date.parse((await scannerSessionsByEvent(d.event.id))[0].lastSeenAt);
  assert.equal(await markScannerSeen(d.event.id, d.puerta, "celu-1", t0), true);
  assert.equal(await markScannerSeen(d.event.id, d.puerta, "celu-1", t0 + 5_000), true);
  assert.equal(await vista(), t0);
  assert.equal(await markScannerSeen(d.event.id, d.puerta, "celu-1", t0 + SEEN_EVERY_MS), true);
  assert.equal(await vista(), t0 + SEEN_EVERY_MS);
  await revokeScanner(d.event.id, d.puerta, "celu-1");
  assert.equal(await markScannerSeen(d.event.id, d.puerta, "celu-1", t0 + SEEN_EVERY_MS + 1), false);
});

test("sacar un celular queda anotado en lo que se hizo en el panel, y cambiar el código se lleva la lista de celulares", async () => {
  const d = await evento();
  await abrir(d.puerta, "10.0.0.1", "celu-1");
  const clave = await getOrCreateOrganizerKey(d.event.id);
  const { cuerpo } = await sacar(d, { code: d.puerta, scannerId: "celu-1" }, clave);
  assert.ok(JSON.stringify(cuerpo.state).includes('"scanner_removed"'));
  const nuevo = await regenerateStationCode(d.event, d.puerta, repo);
  const puesto = (await getPanelState(d.event)).stations.find((s) => s.code === nuevo.code);
  assert.deepEqual(puesto.scanners, []);
  assert.deepEqual((await scannerSessionsByEvent(d.event.id)).filter((s) => s.code === d.puerta), []);
});
