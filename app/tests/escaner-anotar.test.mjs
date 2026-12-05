// La puerta anota la entrada apenas dice "Entró" (POST /api/scan/anotar): el servidor hace las mismas comprobaciones
// que el sync y escribe solo la fila del espejo, sin ir a la cadena. Así la mesa ya la ve como entrada antes de que
// el sync la lleve al contrato; el sync después encuentra esa fila por su clientId y deja una sola. En las dos
// redes: Stellar (sin RUMBO_CHAIN) y Solana (RUMBO_CHAIN=solana, con una capa de mentira en memoria). Sin red.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { beforeEach, test } from "node:test";
import { entornoDePrueba, mananaALas9, paseDePrueba, pedido, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
const chainAntes = process.env.RUMBO_CHAIN;
delete process.env.RUMBO_CHAIN;

const { getRepo } = await import("../src/server/repo.ts");
const stellar = await import("../src/server/stellar.ts");
const { isSolanaSignature } = await import("../src/server/solana/index.ts");
const { ensureStationCodes } = await import("../src/server/panel.ts");
const { stationCodeAttempts } = await import("../src/server/limites.ts");
const { UNKNOWN_PASS, UNVERIFIED_READ } = await import("../src/server/escaner.ts");
const rutas = {
  open: (await import("../src/app/api/scan/open/route.ts")).POST,
  sync: (await import("../src/app/api/scan/sync/route.ts")).POST,
  anotar: (await import("../src/app/api/scan/anotar/route.ts")).POST,
};

const repo = getRepo();
const llamar = async (ruta, body, ip = "200.1.1.1") => {
  const res = await rutas[ruta](await pedido(`http://localhost/api/scan/${ruta}`, { body, ip }));
  return { status: res.status, cuerpo: res.headers.get("content-type")?.includes("json") ? await res.json() : null };
};

beforeEach(async () => {
  await stationCodeAttempts().clear();
});

// ---------- Las dos cadenas, de mentira ----------

const ALFABETO = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(largo) {
  return Array.from(randomBytes(largo), (b) => ALFABETO[b % 58]).join("");
}

/** Lo que pasa por la cadena: cada entrada mandada, y "una sola vez" como el contrato. */
function cadenaDeMentira(firmar) {
  const entraron = new Set();
  const llamadas = [];
  const firmas = new Map();
  const canjeados = new Set();
  const canjes = [];
  const redeem = async (contrato, cuenta, indice, hooks) => {
    canjes.push([contrato, cuenta, indice]);
    const clave = `${contrato}:${cuenta}:${indice}`;
    if (canjeados.has(clave)) throw new stellar.ContractError("Ya canjeado", 6);
    const hash = firmar();
    await hooks?.onSubmitted?.(hash);
    canjeados.add(clave);
    firmas.set(hash, "success");
    return { hash, ledger: 1, returnValue: undefined };
  };
  const checkIn = async (contrato, cuenta, hooks) => {
    llamadas.push([contrato, cuenta]);
    const clave = `${contrato}:${cuenta}`;
    if (entraron.has(clave)) throw new stellar.ContractError("Ya entró", 4);
    const hash = firmar();
    await hooks?.onSubmitted?.(hash);
    entraron.add(clave);
    firmas.set(hash, "success");
    return { hash, ledger: 1, returnValue: entraron.size, arrival: entraron.size };
  };
  return { llamadas, canjes, checkIn, redeem, outcome: async (hash) => firmas.get(hash) ?? "missing" };
}

/** Pone la cadena pedida para una prueba y la saca al terminar. */
async function enCadena(t, cadena) {
  if (cadena === "solana") {
    const capa = cadenaDeMentira(() => base58(88));
    const contrato = base58(44);
    process.env.RUMBO_CHAIN = "solana";
    globalThis.__rumboSolanaPass = {
      checkIn: capa.checkIn,
      outcome: capa.outcome,
      redeem: capa.redeem,
    };
    t.after(() => {
      delete process.env.RUMBO_CHAIN;
      delete globalThis.__rumboSolanaPass;
    });
    return { capa, contrato, esFirma: isSolanaSignature };
  }
  const capa = cadenaDeMentira(() => randomBytes(32).toString("hex"));
  t.mock.method(stellar.rumboPass, "checkIn", capa.checkIn);
  t.mock.method(stellar.rumboPass, "redeem", capa.redeem);
  return { capa, contrato: `C${base58(55).toUpperCase()}`, esFirma: (h) => /^[0-9a-f]{64}$/.test(h) };
}

/** Un evento con su entrada en el contrato de la cadena, un beneficio (la mesa) y los dos puestos abiertos por la ruta. */
async function evento(contrato) {
  const event = await repo.createEvent({ slug: `anotar-${randomBytes(4).toString("hex")}`, name: "Evento de prueba", startsAt: mananaALas9(), place: "Santa Cruz", organizerName: "La comunidad", contractId: contrato });
  const ticket = await repo.createTicketType({ eventId: event.id, name: "Inscripción", priceUsdc: 0, contractId: contrato });
  const lunch = await repo.createBenefit({ eventId: event.id, name: "Almuerzo", kind: "lunch", station: "Mesa del almuerzo" });
  await repo.linkBenefit(ticket.id, lunch.id, 0);
  const codigos = await ensureStationCodes(event, repo);
  const puerta = codigos.find((c) => c.kind === "gate").code;
  const mesa = codigos.find((c) => c.kind === "benefit").code;
  const abrirPuerta = await llamar("open", { code: puerta, scannerId: "celu-puerta" });
  const abrirMesa = await llamar("open", { code: mesa, scannerId: "celu-mesa" });
  assert.equal(abrirPuerta.status, 200);
  assert.equal(abrirMesa.status, 200);
  return { event, ticket, lunch, puerta, mesa, tokenPuerta: abrirPuerta.cuerpo.session.token, tokenMesa: abrirMesa.cuerpo.session.token };
}

/** Lo que la mesa ve de un pase en la foto que baja (la lista de la mesa). */
async function laMesaVe(d, passId) {
  const { status, cuerpo } = await llamar("open", { token: d.tokenMesa, scannerId: "celu-mesa" });
  assert.equal(status, 200);
  return cuerpo.passes.find((p) => p.id === passId);
}

const ahora = () => new Date().toISOString();

for (const cadena of ["stellar", "solana"]) {
  for (const forma of ["qr", "manual"]) {
    test(`${cadena}, entrada ${forma === "qr" ? "leída con el QR" : "marcada a mano"}: anotada, la mesa ya la ve sin sync; el sync con el mismo clientId da synced y deja una sola fila`, async (t) => {
      const red = await enCadena(t, cadena);
      const d = await evento(red.contrato);
      const { pass } = await paseDePrueba(repo, d, { name: "Ana Puerta" });
      const item = {
        clientId: `anotar-${forma}-${cadena}`,
        action: "checkin",
        passId: pass.id,
        benefitId: null,
        scannedAt: ahora(),
        scannerId: "celu-puerta",
        ...(forma === "qr" ? { qr: await qrImpreso(d.event.id, pass.id) } : { via: "manual" }),
      };
      assert.equal((await laMesaVe(d, pass.id)).checkedInAt, null, "antes de anotar, la mesa no la ve");

      const anotada = await llamar("anotar", { token: d.tokenPuerta, item });
      assert.equal(anotada.status, 200);
      assert.deepEqual(anotada.cuerpo, { clientId: item.clientId, status: "noted", error: null });
      // Solo la fila del espejo: nada a la cadena, el pase todavía no figura como entrado.
      assert.equal(red.capa.llamadas.length, 0);
      let filas = await repo.listCheckInsForPass(pass.id);
      assert.equal(filas.length, 1);
      assert.deepEqual(
        [filas[0].clientId, filas[0].eventId, filas[0].scannedAt, filas[0].synced, filas[0].duplicate, filas[0].txHash, filas[0].via, filas[0].scannerId],
        [item.clientId, d.event.id, item.scannedAt, false, false, null, forma === "qr" ? "printed" : "manual", forma === "qr" ? "celu-puerta" : "manual:puerta:celu-puerta"],
      );
      assert.equal((await repo.getPass(pass.id)).status, "active");

      // La mesa ya la trae como entrada, sin que corra el sync.
      assert.equal((await laMesaVe(d, pass.id)).checkedInAt, item.scannedAt);

      // Anotar otra vez lo mismo (un reintento del celular) no suma filas.
      assert.deepEqual((await llamar("anotar", { token: d.tokenPuerta, item })).cuerpo, { clientId: item.clientId, status: "noted", error: null });
      assert.equal((await repo.listCheckInsForPass(pass.id)).length, 1);

      // El sync de siempre, con el mismo clientId: la lleva al contrato y deja una sola fila.
      const sync = await llamar("sync", { token: d.tokenPuerta, snapshot: false, items: [item] });
      assert.equal(sync.status, 200);
      assert.equal(sync.cuerpo.results.length, 1);
      const [r] = sync.cuerpo.results;
      assert.deepEqual([r.clientId, r.status, r.error], [item.clientId, "synced", null]);
      assert.ok(red.esFirma(r.txHash), r.txHash);
      assert.deepEqual(red.capa.llamadas, [[red.contrato, pass.account]]);
      filas = await repo.listCheckInsForPass(pass.id);
      assert.equal(filas.length, 1);
      assert.deepEqual([filas[0].clientId, filas[0].synced, filas[0].duplicate, filas[0].txHash], [item.clientId, true, false, r.txHash]);
      assert.equal((await repo.getPass(pass.id)).status, "checked_in");
      assert.equal((await laMesaVe(d, pass.id)).checkedInAt, item.scannedAt);

      // Anotar después del sync tampoco toca nada.
      assert.deepEqual((await llamar("anotar", { token: d.tokenPuerta, item })).cuerpo, { clientId: item.clientId, status: "noted", error: null });
      assert.equal((await repo.listCheckInsForPass(pass.id)).length, 1);
      assert.equal(red.capa.llamadas.length, 1);
    });
  }
}

test("anotar rechaza lo mismo que el sync y no escribe nada: otro puesto, un canje, sin QR verificado, un pase ajeno o sin activar, una hora imposible, un clientId de otro registro", async (t) => {
  const red = await enCadena(t, "stellar");
  const d = await evento(red.contrato);
  const { pass } = await paseDePrueba(repo, d, { name: "Ana" });
  const { pass: otro } = await paseDePrueba(repo, d, { name: "Beto" });
  const person = await repo.upsertPerson({ name: "Sin activar", email: "pendiente@example.com" });
  const pendiente = await repo.createPass({ eventId: d.event.id, personId: person.id, ticketTypeId: d.ticket.id, status: "pending" });
  const ajeno = await evento(red.contrato);
  const { pass: deOtroEvento } = await paseDePrueba(repo, ajeno, { name: "Ajena" });
  const qr = await qrImpreso(d.event.id, pass.id);
  const base = { clientId: "r-1", action: "checkin", passId: pass.id, benefitId: null, scannedAt: ahora(), scannerId: "celu-puerta", qr };

  // Una entrada que ya ocupa un clientId, para probar que otro pase no lo puede reusar.
  assert.equal((await llamar("anotar", { token: d.tokenPuerta, item: { ...base, clientId: "ocupado", passId: otro.id, qr: await qrImpreso(d.event.id, otro.id) } })).cuerpo.status, "noted");
  const antes = await repo.listCheckIns(d.event.id);
  assert.equal(antes.length, 1);

  const casos = [
    ["la mesa no anota entradas", d.tokenMesa, base, "fuera del puesto"],
    ["la mesa no anota canjes de otro beneficio", d.tokenMesa, { ...base, action: "redeem", benefitId: "otro-beneficio" }, "fuera del puesto"],
    ["la puerta no anota canjes", d.tokenPuerta, { ...base, action: "redeem", benefitId: d.lunch.id }, "fuera del puesto"],
    ["sin QR y sin marcar a mano", d.tokenPuerta, { ...base, qr: undefined }, UNVERIFIED_READ],
    ["el QR de otro pase", d.tokenPuerta, { ...base, qr: await qrImpreso(d.event.id, otro.id) }, UNVERIFIED_READ],
    // Cambia un carácter de la firma por otro distinto: con "AA" al final, el QR a veces quedaba igual al real.
    ["un QR que no cierra", d.tokenPuerta, { ...base, qr: (() => { const i = qr.length - 20; return qr.slice(0, i) + (qr[i] === "A" ? "B" : "A") + qr.slice(i + 1); })() }, UNVERIFIED_READ],
    ["a mano, un pase sin activar", d.tokenPuerta, { ...base, passId: pendiente.id, qr: undefined, via: "manual" }, UNKNOWN_PASS],
    ["a mano, un pase de otro evento", d.tokenPuerta, { ...base, passId: deOtroEvento.id, qr: undefined, via: "manual" }, UNKNOWN_PASS],
    ["una hora de hace una semana", d.tokenPuerta, { ...base, scannedAt: new Date(Date.now() - 7 * 86400_000).toISOString() }, "hora de la lectura fuera de rango"],
    ["una hora adelantada una hora", d.tokenPuerta, { ...base, scannedAt: new Date(Date.now() + 3600_000).toISOString() }, "hora de la lectura fuera de rango"],
    ["el clientId de otro registro", d.tokenPuerta, { ...base, clientId: "ocupado" }, "clientId de otro registro"],
  ];
  for (const [motivo, token, item, error] of casos) {
    const r = await llamar("anotar", { token, item });
    assert.equal(r.status, 200, motivo);
    assert.deepEqual(r.cuerpo, { clientId: item.clientId, status: "rejected", error }, motivo);
  }
  assert.deepEqual(await repo.listCheckIns(d.event.id), antes, "ninguna fila nueva ni tocada");
  assert.deepEqual(await repo.listCheckIns(ajeno.event.id), []);
  assert.deepEqual(await repo.listRedemptions(d.event.id), []);
  assert.equal((await repo.getPass(pass.id)).status, "active");
  assert.equal(red.capa.llamadas.length, 0, "nada fue a la cadena");
  assert.equal(red.capa.canjes.length, 0, "ningún canje fue a la cadena");
});

test("anotar pide lo mismo que el sync para entrar: un cuerpo mal armado es 400, una ficha inventada 401, y con el código pasa por el freno de códigos equivocados", async (t) => {
  const red = await enCadena(t, "stellar");
  const d = await evento(red.contrato);
  const { pass } = await paseDePrueba(repo, d, { name: "Ana" });
  const item = { clientId: "f-1", action: "checkin", passId: pass.id, benefitId: null, scannedAt: ahora(), scannerId: "celu-puerta", qr: await qrImpreso(d.event.id, pass.id) };

  const malos = [
    [{ token: d.tokenPuerta }, 400, { error: "bad_item" }],
    [{ token: d.tokenPuerta, item: [item] }, 400, { error: "bad_item" }],
    [{ token: d.tokenPuerta, item: { ...item, action: "bailar" } }, 400, { error: "bad_item" }],
    [{ token: d.tokenPuerta, item: { ...item, clientId: "chain:x" } }, 400, { error: "bad_item" }],
    [{ token: d.tokenPuerta, item: { ...item, scannedAt: "ayer" } }, 400, { error: "bad_item" }],
    [{ item }, 400, { error: "bad_request" }],
    [{ token: "aW52ZW50YWRh.firma", item }, 401, { error: "session_expired" }],
  ];
  for (const [body, status, cuerpo] of malos) assert.deepEqual(await llamar("anotar", body), { status, cuerpo }, JSON.stringify(body));
  const noEsObjeto = await rutas.anotar(new Request("http://localhost/api/scan/anotar", { method: "POST", headers: { "content-type": "application/json" }, body: "null" }));
  assert.equal(noEsObjeto.status, 400);

  // Con el código, como el sync: los equivocados cuentan por IP y frenan, también al código bueno.
  const ip = "190.9.9.9";
  for (let i = 0; i < 24; i++) assert.deepEqual(await llamar("anotar", { code: "ZZZZZZZZZZZZ", item }, ip), { status: 401, cuerpo: { error: "wrong_code" } });
  const frenado = await llamar("anotar", { code: d.puerta, item }, ip);
  assert.deepEqual(frenado, { status: 429, cuerpo: { error: "too_many_attempts" } });
  assert.equal((await llamar("sync", { code: d.puerta, items: [] }, ip)).status, 429, "es el mismo freno del sync");

  assert.deepEqual(await repo.listCheckIns(d.event.id), [], "nada escrito");
  assert.equal(red.capa.llamadas.length, 0);
  // Desde otra IP, con el código bueno, anota.
  assert.deepEqual((await llamar("anotar", { code: d.puerta, item }, "181.1.1.1")).cuerpo, { clientId: "f-1", status: "noted", error: null });
  assert.equal((await repo.listCheckIns(d.event.id)).length, 1);
});

/** Lo guardado de varios eventos (entradas y canjes), para comparar antes y después. */
async function loGuardado(eventIds) {
  return {
    entradas: await Promise.all(eventIds.map((id) => repo.listCheckIns(id))),
    canjes: await Promise.all(eventIds.map((id) => repo.listRedemptions(id))),
  };
}

test("anotar rechaza con el mismo error que el sync: pase sin cuenta, evento sin contrato, pase desconocido, ficha de otro evento, entrada a mano desde la mesa, visita en la puerta; nada escrito y nada a la cadena", async (t) => {
  const red = await enCadena(t, "stellar");
  const d = await evento(red.contrato);
  const ajeno = await evento(red.contrato);
  const sinContrato = await evento(null);
  const { pass } = await paseDePrueba(repo, d, { name: "Ana" });
  const sinCuenta = await repo.updatePass((await paseDePrueba(repo, d, { name: "Sin cuenta" })).pass.id, { account: null });
  const { pass: deSinContrato } = await paseDePrueba(repo, sinContrato, { name: "Sin contrato" });
  const base = { action: "checkin", passId: pass.id, benefitId: null, scannedAt: ahora(), scannerId: "celu-puerta", via: "manual" };

  const casos = [
    ["un pase sin cuenta", d.tokenPuerta, { ...base, passId: sinCuenta.id }],
    ["un evento sin contrato", sinContrato.tokenPuerta, { ...base, passId: deSinContrato.id }],
    ["a mano, un pase que no existe", d.tokenPuerta, { ...base, passId: "ZZZZZZZZ" }],
    ["a mano, con la ficha de otro evento", ajeno.tokenPuerta, base],
    ["con la ficha de otro evento y el QR de este", ajeno.tokenPuerta, { ...base, via: undefined, qr: await qrImpreso(d.event.id, pass.id) }],
    ["una entrada a mano desde la mesa", d.tokenMesa, base],
    ["una visita en la puerta", d.tokenPuerta, { ...base, action: "visit" }],
  ].map(([motivo, token, item], i) => [motivo, token, { ...item, clientId: `paridad-${i}` }]);

  const eventos = [d.event.id, ajeno.event.id, sinContrato.event.id];
  const antes = await loGuardado(eventos);
  for (const [motivo, token, item] of casos) {
    const anotada = await llamar("anotar", { token, item });
    assert.equal(anotada.status, 200, motivo);
    assert.equal(anotada.cuerpo.status, "rejected", motivo);
    const sync = await llamar("sync", { token, snapshot: false, items: [item] });
    assert.equal(sync.status, 200, motivo);
    const [r] = sync.cuerpo.results;
    assert.equal(r.status, "rejected", motivo);
    assert.ok(anotada.cuerpo.error, motivo);
    assert.deepEqual(anotada.cuerpo, { clientId: item.clientId, status: "rejected", error: r.error }, `${motivo}: el mismo error que el sync`);
  }
  assert.deepEqual(await loGuardado(eventos), antes, "ninguna entrada ni canje nuevo o tocado");
  assert.equal((await repo.getPass(pass.id)).status, "active");
  assert.equal(red.capa.llamadas.length, 0, "nada fue a la cadena");
});

test("un clientId ya anotado no se puede reusar en otro evento ni para otro pase: clientId de otro registro, y la fila original queda igual", async (t) => {
  const red = await enCadena(t, "stellar");
  const d = await evento(red.contrato);
  const ajeno = await evento(red.contrato);
  const { pass } = await paseDePrueba(repo, d, { name: "Ana" });
  const { pass: otro } = await paseDePrueba(repo, d, { name: "Beto" });
  const { pass: deOtroEvento } = await paseDePrueba(repo, ajeno, { name: "Ajena" });
  const item = { clientId: "compartido", action: "checkin", passId: pass.id, benefitId: null, scannedAt: ahora(), scannerId: "celu-puerta", via: "manual" };
  assert.equal((await llamar("anotar", { token: d.tokenPuerta, item })).cuerpo.status, "noted");
  const antes = await loGuardado([d.event.id, ajeno.event.id]);
  assert.equal(antes.entradas[0].length, 1);

  const casos = [
    ["en otro evento", ajeno.tokenPuerta, { ...item, passId: deOtroEvento.id }],
    ["para otro pase del mismo evento", d.tokenPuerta, { ...item, passId: otro.id }],
  ];
  for (const [motivo, token, reusado] of casos) {
    assert.deepEqual(await llamar("anotar", { token, item: reusado }), { status: 200, cuerpo: { clientId: "compartido", status: "rejected", error: "clientId de otro registro" } }, motivo);
  }
  assert.deepEqual(await loGuardado([d.event.id, ajeno.event.id]), antes, "la fila original, idéntica");
  assert.deepEqual(await repo.listCheckInsForPass(otro.id), []);
  assert.deepEqual(await repo.listCheckInsForPass(deOtroEvento.id), []);
  assert.equal(red.capa.llamadas.length, 0);
});

for (const cadena of ["stellar", "solana"]) {
  test(`${cadena}: anotar con la ficha, anotar con el código y el sync, a la vez y con el mismo clientId, dejan una sola fila sincronizada y una sola llamada a la cadena (diez veces)`, async (t) => {
    const red = await enCadena(t, cadena);
    const d = await evento(red.contrato);
    for (let i = 0; i < 10; i++) {
      const { pass } = await paseDePrueba(repo, d, { name: `Persona ${i}` });
      const item = { clientId: `a-la-vez-${cadena}-${i}`, action: "checkin", passId: pass.id, benefitId: null, scannedAt: ahora(), scannerId: "celu-puerta", qr: await qrImpreso(d.event.id, pass.id) };
      const llamadasAntes = red.capa.llamadas.length;
      const [conFicha, sync, conCodigo] = await Promise.all([
        llamar("anotar", { token: d.tokenPuerta, item }),
        llamar("sync", { token: d.tokenPuerta, snapshot: false, items: [item] }),
        llamar("anotar", { code: d.puerta, item }, "181.2.2.2"),
      ]);
      assert.deepEqual(conFicha.cuerpo, { clientId: item.clientId, status: "noted", error: null }, `vuelta ${i}`);
      assert.deepEqual(conCodigo.cuerpo, { clientId: item.clientId, status: "noted", error: null }, `vuelta ${i}`);
      assert.deepEqual([sync.cuerpo.results[0].status, sync.cuerpo.results[0].error], ["synced", null], `vuelta ${i}`);
      const filas = await repo.listCheckInsForPass(pass.id);
      assert.equal(filas.length, 1, `vuelta ${i}: una sola fila`);
      assert.deepEqual([filas[0].clientId, filas[0].synced, filas[0].duplicate, filas[0].txHash], [item.clientId, true, false, sync.cuerpo.results[0].txHash], `vuelta ${i}`);
      assert.equal(red.capa.llamadas.length - llamadasAntes, 1, `vuelta ${i}: una sola llamada a la cadena`);
    }
  });
}

// ---------- #2: la mesa pregunta antes de decir "Canjeado" ----------
// Con señal, el escáner de una mesa manda el canje a anotar antes de mostrarlo: el servidor lo admite con una sola
// sentencia (repo.admitRedemption) y contesta ok ("noted"), "ya canjeado" con su hora ("already") o "no quedan"
// ("sold_out"). Solo escribe la fila del espejo, sin ir a la cadena; el sync la lleva después con el mismo clientId.

const canje = async (d, pass, clientId, extra = {}) => ({
  clientId,
  action: "redeem",
  passId: pass.id,
  benefitId: d.lunch.id,
  scannedAt: ahora(),
  scannerId: "celu-mesa",
  qr: await qrImpreso(d.event.id, pass.id),
  ...extra,
});
const anotarCanje = async (d, item) => {
  const r = await llamar("anotar", { token: d.tokenMesa, item });
  assert.equal(r.status, 200);
  return r.cuerpo;
};

for (const cadena of ["stellar", "solana"]) {
  for (const aLaVez of [false, true]) {
    test(`${cadena}, mismo pase y beneficio con dos clientId ${aLaVez ? "a la vez" : "uno detrás del otro"}: un ok y un "ya canjeado" con su hora, sin ir a la cadena`, async (t) => {
      const red = await enCadena(t, cadena);
      const d = await evento(red.contrato);
      const { pass } = await paseDePrueba(repo, d, { name: "Ana Mesa" });
      const a = await canje(d, pass, `mesa-a-${cadena}-${aLaVez}`);
      const b = await canje(d, pass, `mesa-b-${cadena}-${aLaVez}`, { scannerId: "celu-mesa-2" });
      const respuestas = aLaVez ? await Promise.all([anotarCanje(d, a), anotarCanje(d, b)]) : [await anotarCanje(d, a), await anotarCanje(d, b)];
      assert.deepEqual(respuestas.map((r) => r.status).sort(), ["already", "noted"]);
      const ok = respuestas.find((r) => r.status === "noted");
      const ganador = ok.clientId === a.clientId ? a : b;
      const otro = ganador === a ? b : a;
      assert.deepEqual(ok, { clientId: ganador.clientId, status: "noted", error: null });
      assert.deepEqual(respuestas.find((r) => r.status === "already"), { clientId: otro.clientId, status: "already", error: null, at: ganador.scannedAt });

      let filas = await repo.listRedemptionsForPass(pass.id);
      assert.equal(filas.length, 1);
      assert.deepEqual(
        [filas[0].clientId, filas[0].benefitId, filas[0].scannedAt, filas[0].synced, filas[0].duplicate, filas[0].txHash, filas[0].via],
        [ganador.clientId, d.lunch.id, ganador.scannedAt, false, false, null, "printed"],
      );
      assert.equal(red.capa.canjes.length, 0, "nada fue a la cadena");
      assert.deepEqual(await repo.listCheckIns(d.event.id), [], "la puerta no cambia");

      // Repetir cualquiera de los dos no cambia nada: el mismo ok, el mismo "ya canjeado".
      assert.deepEqual(await anotarCanje(d, ganador), ok);
      assert.deepEqual(await anotarCanje(d, otro), { clientId: otro.clientId, status: "already", error: null, at: ganador.scannedAt });
      assert.equal((await repo.listRedemptionsForPass(pass.id)).length, 1);

      // El sync de siempre, con el mismo clientId, lo lleva al contrato y deja una sola fila.
      await llamar("sync", { token: d.tokenPuerta, snapshot: false, items: [{ clientId: `entrada-${cadena}-${aLaVez}`, action: "checkin", passId: pass.id, benefitId: null, scannedAt: ahora(), scannerId: "celu-puerta", qr: await qrImpreso(d.event.id, pass.id) }] });
      const sync = await llamar("sync", { token: d.tokenMesa, snapshot: false, items: [ganador] });
      const [r] = sync.cuerpo.results;
      assert.deepEqual([r.clientId, r.status, r.error], [ganador.clientId, "synced", null]);
      assert.ok(red.esFirma(r.txHash), r.txHash);
      assert.equal(red.capa.canjes.length, 1);
      filas = await repo.listRedemptionsForPass(pass.id);
      assert.equal(filas.length, 1);
      assert.deepEqual([filas[0].clientId, filas[0].synced, filas[0].duplicate, filas[0].txHash], [ganador.clientId, true, false, r.txHash]);
    });
  }

  for (const aLaVez of [false, true]) {
    test(`${cadena}, una sola unidad y dos personas distintas ${aLaVez ? "a la vez" : "una detrás de la otra"}: un ok y un "no quedan"`, async (t) => {
      const red = await enCadena(t, cadena);
      const d = await evento(red.contrato);
      await repo.updateBenefit(d.lunch.id, { stock: 1 });
      const { pass: ana } = await paseDePrueba(repo, d, { name: "Ana" });
      const { pass: beto } = await paseDePrueba(repo, d, { name: "Beto" });
      const a = await canje(d, ana, `ultima-a-${cadena}-${aLaVez}`);
      const b = await canje(d, beto, `ultima-b-${cadena}-${aLaVez}`, { scannerId: "celu-mesa-2" });
      const respuestas = aLaVez ? await Promise.all([anotarCanje(d, a), anotarCanje(d, b)]) : [await anotarCanje(d, a), await anotarCanje(d, b)];
      assert.deepEqual(respuestas.map((r) => r.status).sort(), ["noted", "sold_out"]);
      const ok = respuestas.find((r) => r.status === "noted");
      const ganador = ok.clientId === a.clientId ? a : b;
      const otro = ganador === a ? b : a;
      assert.deepEqual(respuestas.find((r) => r.status === "sold_out"), { clientId: otro.clientId, status: "sold_out", error: null });
      const filas = await repo.listRedemptions(d.event.id);
      assert.deepEqual(filas.map((f) => [f.clientId, f.passId, f.duplicate]), [[ganador.clientId, ganador.passId, false]]);
      assert.equal(await repo.countRedeemed(d.lunch.id), 1);
      // Otra vez: el que entró sigue entrando (mismo clientId), el otro sigue sin unidad. Nada nuevo.
      assert.deepEqual(await anotarCanje(d, ganador), ok);
      assert.deepEqual(await anotarCanje(d, otro), { clientId: otro.clientId, status: "sold_out", error: null });
      assert.deepEqual(await repo.listRedemptions(d.event.id), filas);
      assert.equal(red.capa.canjes.length, 0);
    });
  }
}

test("anotar un canje rechaza lo mismo que el sync y no escribe nada: sin QR, el QR de otro pase, un pase de otro evento, un beneficio que la entrada no trae, una hora imposible, un clientId de otro registro", async (t) => {
  const red = await enCadena(t, "stellar");
  const d = await evento(red.contrato);
  const { pass } = await paseDePrueba(repo, d, { name: "Ana" });
  const { pass: otro } = await paseDePrueba(repo, d, { name: "Beto" });
  const sinAlmuerzo = await repo.createTicketType({ eventId: d.event.id, name: "Solo charla", priceUsdc: 0, contractId: red.contrato });
  const { pass: sinBeneficio } = await paseDePrueba(repo, { event: d.event, ticket: sinAlmuerzo }, { name: "Caro" });
  const ajeno = await evento(red.contrato);
  const { pass: deOtroEvento } = await paseDePrueba(repo, ajeno, { name: "Ajena" });
  const base = await canje(d, pass, "c-1");
  // Un canje que ya ocupa un clientId, para probar que otro pase no lo puede reusar.
  assert.equal((await anotarCanje(d, await canje(d, otro, "ocupado-canje"))).status, "noted");
  const canjes = await repo.listRedemptions(d.event.id);
  assert.equal(canjes.length, 1);

  const casos = [
    ["sin QR", { ...base, qr: undefined }, UNVERIFIED_READ],
    ["sin QR y marcado a mano", { ...base, qr: undefined, via: "manual" }, UNVERIFIED_READ],
    ["el QR de otro pase", { ...base, qr: await qrImpreso(d.event.id, otro.id) }, UNVERIFIED_READ],
    ["un pase de otro evento", { ...base, passId: deOtroEvento.id, qr: await qrImpreso(ajeno.event.id, deOtroEvento.id) }, UNVERIFIED_READ],
    ["una entrada sin el almuerzo", { ...base, passId: sinBeneficio.id, qr: await qrImpreso(d.event.id, sinBeneficio.id) }, "la entrada no incluye ese beneficio"],
    ["una hora de hace una semana", { ...base, scannedAt: new Date(Date.now() - 7 * 86400_000).toISOString() }, "hora de la lectura fuera de rango"],
    ["el clientId de otro registro", { ...base, clientId: "ocupado-canje" }, "clientId de otro registro"],
  ];
  for (const [motivo, item, error] of casos) {
    assert.deepEqual(await llamar("anotar", { token: d.tokenMesa, item }), { status: 200, cuerpo: { clientId: item.clientId, status: "rejected", error } }, motivo);
  }
  assert.deepEqual(await repo.listRedemptions(d.event.id), canjes, "ninguna fila nueva ni tocada");
  assert.deepEqual(await repo.listRedemptions(ajeno.event.id), []);
  assert.deepEqual(await repo.listCheckIns(d.event.id), []);
  assert.equal(red.capa.canjes.length, 0);
});

test("la puerta queda como está: dos entradas del mismo pase con distinto clientId se anotan las dos, sin preguntar nada más", async (t) => {
  const red = await enCadena(t, "stellar");
  const d = await evento(red.contrato);
  const { pass } = await paseDePrueba(repo, d, { name: "Ana" });
  const qr = await qrImpreso(d.event.id, pass.id);
  const item = (clientId) => ({ clientId, action: "checkin", passId: pass.id, benefitId: null, scannedAt: ahora(), scannerId: "celu-puerta", qr });
  const respuestas = await Promise.all([llamar("anotar", { token: d.tokenPuerta, item: item("p-1") }), llamar("anotar", { token: d.tokenPuerta, item: item("p-2") })]);
  assert.deepEqual(respuestas.map((r) => r.cuerpo).sort((x, y) => x.clientId.localeCompare(y.clientId)), [
    { clientId: "p-1", status: "noted", error: null },
    { clientId: "p-2", status: "noted", error: null },
  ]);
  assert.deepEqual(await repo.listRedemptions(d.event.id), []);
});

process.on("exit", () => {
  if (chainAntes === undefined) delete process.env.RUMBO_CHAIN;
  else process.env.RUMBO_CHAIN = chainAntes;
});
