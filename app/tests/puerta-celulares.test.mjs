// Los dos celulares de la puerta de dos firmas, sin red: la llave que nace en cada uno, el certificado que pide el de
// quien asiste, el QR que muestra mientras falta algo, la firma que agrega el que lee y lo que hace el servidor con ella.
// Lo que manda: que ninguno de los dos, con datos viejos, deje afuera a alguien, y que un evento sin puerta no cambie.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { beforeEach, test } from "node:test";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
process.env.STELLAR_GATE_SECRET = Keypair.random().secret();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const stellar = await import("../src/server/stellar.ts");
const { UNVERIFIED_READ, noteScanItem, processScanItems, stationOf } = await import("../src/server/escaner.ts");
const { ensureStationCodes, resolveStationCode } = await import("../src/server/panel.ts");
const { createStand } = await import("../src/server/stands.ts");
const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { loadCredentialUnchecked } = await import("../src/server/evento/credencial.ts");
const { gateClosesAt } = await import("../src/server/presencia/contrato.ts");
const T = await import("../src/server/presencia/tablas.ts");
const { POST: pedirCertificado } = await import("../src/app/api/pase/[passId]/llave/route.ts");
const rutas = { open: (await import("../src/app/api/scan/open/route.ts")).POST, sync: (await import("../src/app/api/scan/sync/route.ts")).POST };
const { nuevaEntrada } = await import("../src/lib/cola.ts");
const { copiaActual } = await import("../src/lib/credencial-local.ts");
const { decideVerdict } = await import("../src/lib/escaner-api.ts");
const { claimsAnotherPass, needsNewerGate, scannerKeyField, scannerKeyFor, sponsorNote, waitingLetters, withProof } = await import("../src/lib/escaner-presencia.ts");
const { deviceKey } = await import("../src/lib/llave-dispositivo.ts");
const { deviceLetters } = await import("../src/lib/presencia-lectura.ts");
const { certifiedPhone, currentPayload } = await import("../src/lib/qr-celular.ts");
const { importEventKey, verifyQrPayloadInBrowser } = await import("../src/lib/qr-verify.ts");
const { ed25519Verify, usarRespaldo } = await import("../src/lib/ed25519.ts");

const repo = getRepo();
const contrato = () => StrKey.encodeContract(randomBytes(32));
const hash = () => randomBytes(32).toString("hex");

// ---------- El navegador, de mentira: lo justo de IndexedDB ----------

/** Un perfil de navegador. `sinLlaves`: no sabe guardar una llave que no se puede leer. */
function navegador({ sinLlaves = false } = {}) {
  const datos = new Map();
  let turno = Promise.resolve();
  const db = {
    createObjectStore() {},
    transaction(_, modo) {
      const antes = modo === "readwrite" ? turno : Promise.resolve();
      let soltar = () => undefined;
      if (modo === "readwrite") turno = new Promise((r) => (soltar = r));
      const tx = {
        objectStore: () => ({
          get(nombre) {
            const req = {};
            void antes.then(() => {
              req.result = datos.get(nombre);
              req.onsuccess?.();
              setTimeout(() => (tx.oncomplete?.(), soltar()));
            });
            return req;
          },
          put(valor, nombre) {
            if (sinLlaves && !(valor.privateKey instanceof Uint8Array)) throw new DOMException("no se puede guardar", "DataCloneError");
            datos.set(nombre, valor);
          },
        }),
      };
      return tx;
    },
  };
  return {
    datos,
    open() {
      const req = { result: db };
      setTimeout(() => (req.onupgradeneeded?.(), req.onsuccess?.()));
      return req;
    },
  };
}
/** Corre algo en ese navegador; sin uno, en el que no deja guardar nada. */
async function en(perfil, fn) {
  globalThis.indexedDB = perfil;
  try {
    return await fn();
  } finally {
    delete globalThis.indexedDB;
  }
}

// ---------- La red, de mentira ----------

const red = { directas: [], puerta: [], contadas: [], cobros: 0, claves: new Set() };
beforeEach(() => Object.assign(red, { directas: [], puerta: [], contadas: [], cobros: 0, claves: new Set() }));
stellar.rumboPass.checkIn = async (...args) => (red.directas.push(["checkIn", ...args.slice(0, 2)]), { hash: hash() });
stellar.rumboPass.redeem = async (...args) => (red.directas.push(["redeem", ...args.slice(0, 3)]), { hash: hash() });
globalThis.__rumboPresenceChain = {
  gate: {
    admit: async (...args) => {
      if (red.puerta.some(([, , , cuenta]) => cuenta === args[2])) throw new stellar.ContractError("Error(Contract, #4)", 4);
      red.puerta.push(["admit", ...args.slice(0, 3)]);
      return { hash: hash() };
    },
    redeem: async (...args) => (red.puerta.push(["redeem", ...args.slice(0, 4)]), { hash: hash() }),
    setKey: async (_, { key }) => (red.claves.add(key), { hash: hash() }),
    recordMany: async (_, lecturas) => ({
      codes: lecturas.map((l) => (red.contadas.includes(l.attendee) ? 101 : red.claves.has(l.scanner) ? (red.contadas.push(l.attendee), 0) : 102)),
      hash: hash(),
    }),
  },
  pool: { settle: async () => void red.cobros++ },
};

// ---------- Un evento con puerta, su gente y sus puestos ----------

async function evento({ puerta = true } = {}) {
  const d = await eventoDePrueba(repo);
  const pase = contrato();
  await repo.updateTicketType(d.ticket.id, { contractId: pase });
  const gate = contrato();
  if (puerta) {
    await T.chooseGate(d.event.id, { autoAuthorize: true });
    await T.setGateContract(d.event.id, { contractId: gate, poolContract: contrato(), closesAt: new Date(gateClosesAt(d.event) * 1000).toISOString() });
    await T.addGatePass(d.event.id, pase);
  }
  await createStand(d.event, { name: "Nube" }, repo);
  const codigos = await ensureStationCodes(d.event, repo);
  const codigo = (kind) => codigos.find((c) => c.kind === kind).code;
  const persona = async (name) => (await paseDePrueba(repo, d, { name, account: Keypair.random().publicKey() })).pass;
  return { ...d, pase, gate, codigo, persona, puesto: async (kind) => stationOf(await resolveStationCode(codigo(kind), repo)) };
}
async function abrirPozo(d) {
  const auspicia = Keypair.random();
  await T.saveEventPool({ eventId: d.event.id, sponsor: auspicia.publicKey(), secret: auspicia.secret(), perPerson: 10_000_000n, maxPeople: 10, advance: 0n });
  await T.markEventPool(d.event.id, { station: 1, poolId: 1 });
}
const llamar = async (ruta, body) => (await rutas[ruta](await pedido(`http://localhost/api/scan/${ruta}`, { body, ip: "200.1.1.1" }))).json();
const credencial = async (pass) => (await loadCredentialUnchecked(pass.id, { chain: false })).live;
/** El servidor de verdad, sin red: lo que el celular de quien asiste llama para certificarse. */
const servidor = async (url, body) => {
  const res = await pedirCertificado(await pedido(`http://localhost${url}`, { body }), { params: Promise.resolve({ passId: url.split("/")[3] }) });
  return { status: res.status, data: await res.json() };
};
/** El celular de una persona, con lo que sabe de su credencial: `live` puede ser de hace un rato. */
async function celularDe(pass, live, perfil = navegador()) {
  const clave = await getOrCreateAccessKey(pass.id);
  const phone = live.gate ? await en(perfil, () => certifiedPhone(pass.id, live.gate.account, clave, servidor)) : null;
  return { perfil, phone, qr: (ahora = Date.now()) => currentPayload(live, live.gate, phone, ahora) };
}
/** Lo que hace Escaner.tsx con una lectura, sin pantalla. `cola`: lo que ese celular ya leyó. */
async function leer(foto, qr, device, { ahora = Date.now(), cola = [] } = {}) {
  let v = await verifyQrPayloadInBrowser(qr, importEventKey(foto.publicKey), ahora, foto.gate);
  if (claimsAnotherPass(v, foto, cola)) v = { ok: false, reason: "bad_signature" };
  const veredicto = decideVerdict(v, foto.station, foto.passes.find((p) => p.id === v.passId), undefined);
  if (veredicto.kind !== "ok") return { veredicto };
  const { station, event } = foto;
  const cruda = nuevaEntrada({ eventId: event.id, stationId: station.id, code: "", action: veredicto.action, passId: v.passId, benefitId: station.kind === "benefit" ? station.id : null, scannerId: "cel", qr, at: ahora });
  const entrada = await withProof(cruda, foto.gate, v.signed, device);
  return { veredicto, cruda, entrada, nota: sponsorNote(foto.gate, v.signed, entrada) };
}
const pedazos = (qr) => qr.split(".").length;
async function esperar(listo) {
  for (let i = 0; i < 200 && !(await listo()); i++) await new Promise((r) => setTimeout(r, 10));
}

// ---------- La llave de cada celular ----------

test("la llave nace una vez, no se puede leer, y dos pestañas a la vez se quedan con la misma", async () => {
  const perfil = navegador();
  const [una, otra] = await en(perfil, () => Promise.all([deviceKey("puesto:a"), deviceKey("puesto:a")]));
  assert.deepEqual(una.publicKey, otra.publicKey);
  assert.deepEqual((await en(perfil, () => deviceKey("puesto:a"))).publicKey, una.publicKey, "y sigue al volver a abrir");
  assert.notDeepEqual((await en(perfil, () => deviceKey("puesto:b"))).publicKey, una.publicKey, "otro evento, otra llave");
  const { privateKey } = perfil.datos.get("puesto:a");
  assert.equal(privateKey.extractable, false);
  const mensaje = new Uint8Array(randomBytes(40));
  assert.equal(await ed25519Verify(una.publicKey, mensaje, await otra.sign(mensaje)), true);
});

test("un navegador que no sabe Ed25519, o no guarda esas llaves, firma con la semilla; uno que no guarda nada no tiene llave", async () => {
  const mensaje = new Uint8Array(randomBytes(40));
  const viejo = navegador({ sinLlaves: true });
  const una = await en(viejo, () => deviceKey("x"));
  assert.equal(await ed25519Verify(una.publicKey, mensaje, await una.sign(mensaje)), true);
  assert.equal(viejo.datos.get("x").privateKey.length, 32);
  usarRespaldo(true);
  try {
    const otra = await en(navegador(), () => deviceKey("x"));
    assert.equal(await ed25519Verify(otra.publicKey, mensaje, await otra.sign(mensaje)), true);
  } finally {
    usarRespaldo(false);
  }
  assert.equal(await deviceKey("x"), null, "sin IndexedDB");
  assert.equal(await en({ open: () => { throw new Error("ventana privada"); } }, () => deviceKey("x")), null);
});

// ---------- El celular de quien asiste ----------

test("el celular pide su certificado una vez; después firma sin señal y desde la copia guardada, que no lleva la clave", async () => {
  const d = await evento();
  const ana = await d.persona("Ana");
  const antes = await credencial(ana);
  const celular = await celularDe(ana, antes);
  assert.ok(celular.phone, "se certifica aunque todavía no haya pozo");
  assert.equal(pedazos(await celular.qr()), 4, "y mientras tanto muestra el de siempre");
  await abrirPozo(d);
  const live = await credencial(ana);
  const sinRed = async () => assert.fail("no tiene que volver a pedirlo");
  const guardada = await en(celular.perfil, () => certifiedPhone(ana.id, live.gate.account, "", sinRed));
  assert.equal(guardada.certificate, celular.phone.certificate);
  assert.equal(pedazos(await currentPayload(live, live.gate, guardada, Date.now())), 6);
  // La copia guardada se entera del pozo con la consulta de cada minuto.
  const copia = copiaActual({ live: antes, view: {} }, { checkedIn: false, benefits: [], consulta: 1, gate: live.gate });
  assert.deepEqual(copia.live, live);
  assert.deepEqual(copiaActual({ live: antes, view: {} }, { checkedIn: false, benefits: [], consulta: 1 }).live, antes);
});

test("mientras falte algo, el QR es el de siempre: nunca una credencial sin QR", async () => {
  const d = await evento();
  await abrirPozo(d);
  const ana = await d.persona("Ana");
  const live = await credencial(ana);
  const clave = await getOrCreateAccessKey(ana.id);
  const pedir = (post, perfil = navegador(), k = clave) => en(perfil, () => certifiedPhone(ana.id, live.gate.account, k, post));
  assert.equal(await pedir(async () => { throw new Error("sin señal"); }), "retry");
  assert.equal(await pedir(async () => ({ status: 502, data: null })), "retry");
  assert.equal(await pedir(servidor, navegador(), "mala"), null);
  assert.equal(await pedir(servidor, null), null, "un navegador que no guarda llaves");
  const deOtro = (await celularDe(ana, live)).phone.certificate;
  assert.equal(await pedir(async () => ({ status: 200, data: { certificate: deOtro } })), null, "un certificado de otra llave no sirve, y no se usa");
  const roto = { key: { sign: async () => { throw new Error("no firma"); } }, certificate: deOtro };
  for (const phone of [null, roto]) assert.equal(pedazos(await currentPayload(live, live.gate, phone, Date.now())), 4);
});

test("el certificado pide la clave del enlace y una puerta, y va hasta cinco celulares", async () => {
  const d = await evento();
  const ana = await d.persona("Ana");
  const k = await getOrCreateAccessKey(ana.id);
  const publica = () => Buffer.from(Keypair.random().rawPublicKey()).toString("base64url");
  const url = `/api/pase/${ana.id}/llave`;
  const primera = publica();
  const uno = await servidor(url, { k, publicKey: primera });
  assert.deepEqual([uno.status, uno.data.certificate.length], [200, 154]);
  assert.deepEqual(await servidor(url, { k: "x".repeat(22), publicKey: primera }), { status: 404, data: { error: "not_found" } });
  assert.deepEqual(await servidor("/api/pase/AAAAAAAA/llave", { k, publicKey: primera }), { status: 404, data: { error: "not_found" } });
  assert.deepEqual(await servidor(url, null), { status: 404, data: { error: "not_found" } });
  assert.deepEqual(await servidor(url, { k, publicKey: "corta" }), { status: 400, data: { error: "invalid" } });
  for (let i = 0; i < 4; i++) assert.equal((await servidor(url, { k, publicKey: publica() })).status, 200);
  assert.deepEqual(await servidor(url, { k, publicKey: publica() }), { status: 409, data: { error: "too_many" } });
  assert.deepEqual(await servidor(url, { k, publicKey: primera }), uno);
  const sin = await evento({ puerta: false });
  const beto = await sin.persona("Beto");
  assert.deepEqual(await servidor(`/api/pase/${beto.id}/llave`, { k: await getOrCreateAccessKey(beto.id), publicKey: primera }), { status: 409, data: { error: "no_gate" } });
});

// ---------- Los dos celulares ----------

test("con datos viejos o nuevos de los dos lados, la persona entra siempre, y el servidor registra su entrada", async () => {
  const d = await evento();
  const gente = [];
  for (const name of ["Ana", "Beto", "Caro", "Dani"]) gente.push(await d.persona(name));
  const viejas = [await credencial(gente[0]), await credencial(gente[1])];
  const perfil = navegador();
  const abierta = await llamar("open", { code: d.codigo("gate"), scannerId: "cel" });
  const device = await en(perfil, () => scannerKeyFor(abierta));
  await abrirPozo(d);
  const nuevas = [await credencial(gente[2]), await credencial(gente[3])];
  const { session, ...fresca } = await llamar("open", { token: abierta.session.token, ...scannerKeyField(device) });
  assert.deepEqual([abierta.gate.station, fresca.gate.station], [null, 1]);

  const casos = [
    [abierta, viejas[0], 4, null],
    [fresca, viejas[1], 4, "noCuentaPersona"],
    [abierta, nuevas[0], 6, null],
    [fresca, nuevas[1], 6, "cuenta"],
  ];
  const items = [];
  for (const [i, [foto, live, largo, nota]] of casos.entries()) {
    const qr = await (await celularDe(gente[i], live)).qr();
    assert.equal(pedazos(qr), largo);
    const lectura = await leer(foto, qr, device);
    assert.deepEqual([lectura.veredicto.kind, lectura.veredicto.name], ["ok", ["Ana", "Beto", "Caro", "Dani"][i]]);
    assert.equal(Boolean(lectura.entrada.proof), largo === 6);
    assert.equal(lectura.nota, nota);
    items.push(lectura.entrada);
  }
  // Y una foto de antes de que se inscribiera la última persona: la firma alcanza, como siempre.
  const sinDani = { ...abierta, passes: abierta.passes.filter((p) => p.name !== "Dani") };
  assert.equal((await leer(sinDani, items[3].qr, device)).veredicto.kind, "ok");
  // Con una foto de antes de que el evento tuviera puerta no se puede comprobar: no se dice que no sin mirar una más nueva.
  const { gate: _, ...sinPuerta } = abierta;
  const comprobar = (foto, qr) => verifyQrPayloadInBrowser(qr, importEventKey(foto.publicKey), Date.now(), foto.gate);
  assert.equal(needsNewerGate(await comprobar(sinPuerta, items[3].qr), items[3].qr), true);
  for (const [foto, qr] of [[abierta, items[3].qr], [sinPuerta, items[0].qr], [sinPuerta, items[0].qr.replace(/.$/, "7")], [sinPuerta, "cualquier cosa"]]) assert.equal(needsNewerGate(await comprobar(foto, qr), qr), false);

  const { results } = await llamar("sync", { token: session.token, snapshot: false, ...scannerKeyField(device), items });
  assert.deepEqual(results.map((r) => [r.status, r.error]), Array(4).fill(["synced", null]));
  assert.deepEqual(red.puerta.map(([que, puerta, pase]) => [que, puerta, pase]), Array(4).fill(["admit", d.gate, d.pase]));
  assert.deepEqual(red.directas, []);
  // Cuentan las dos que firmaron con su celular, también la que leyó un escáner que no sabía del pozo.
  await esperar(() => red.cobros > 0);
  assert.deepEqual(red.contadas.toSorted(), [gente[2].account, gente[3].account].toSorted());
  assert.deepEqual(await T.presenceCounts(d.event.id), { counted: 2, waiting: 0 });
});

test("un escáner que no puede guardar una llave lee igual, y la persona entra", async () => {
  const d = await evento();
  await abrirPozo(d);
  const ana = await d.persona("Ana");
  const foto = await llamar("open", { code: d.codigo("gate"), scannerId: "cel" });
  assert.equal(await scannerKeyFor(foto), null);
  const { entrada, cruda, nota } = await leer(foto, await (await celularDe(ana, await credencial(ana))).qr(), null);
  assert.equal(entrada, cruda);
  assert.equal(nota, "noCuentaEscaner");
  const { results } = await llamar("sync", { token: foto.session.token, snapshot: false, items: [entrada] });
  assert.equal(results[0].status, "synced");
  assert.deepEqual(await T.presenceCounts(d.event.id), { counted: 0, waiting: 0 });
});

test("una firma del escáner sin forma, o que no es de esa lectura, no frena la entrada: no cuenta y nada más", async () => {
  const d = await evento();
  await abrirPozo(d);
  const device = await en(navegador(), () => deviceKey("puesto:x"));
  const foto = await llamar("open", { code: d.codigo("gate"), ...scannerKeyField(device) });
  for (const proof of [null, 7, "x", [], { key: 1 }, { key: "a", signature: "b".repeat(500) }, { key: "a", signature: "b" }]) {
    const pass = await d.persona("Ana");
    const { entrada } = await leer(foto, await (await celularDe(pass, await credencial(pass))).qr(), device);
    const { results } = await llamar("sync", { token: foto.session.token, snapshot: false, items: [{ ...entrada, proof }] });
    assert.equal(results[0].status, "synced", JSON.stringify(proof));
  }
  assert.deepEqual(await T.presenceCounts(d.event.id), { counted: 0, waiting: 0 });
});

test("con el número de otra persona no se entra, ni se canjea, ni se visita un stand", async () => {
  const d = await evento();
  await abrirPozo(d);
  const [ana, beto] = [await d.persona("Ana"), await d.persona("Beto")];
  const qr = await (await celularDe(ana, await credencial(ana))).qr();
  const robado = [beto.id, ...qr.split(".").slice(1)].join(".");
  const foto = await llamar("open", { code: d.codigo("gate") });
  assert.deepEqual([(await leer(foto, robado, null)).veredicto.reason, (await leer(foto, qr, null)).veredicto.kind], ["invalid", "ok"]);
  const item = (action, texto, pass, extra = {}) => ({ clientId: `robo-${action}-${pass.id}`, action, passId: pass.id, benefitId: null, scannedAt: new Date().toISOString(), scannerId: "cel", qr: texto, ...extra });
  for (const [kind, action, extra] of [["gate", "checkin"], ["benefit", "redeem", { benefitId: d.lunch.id }], ["stand", "visit"]]) {
    const puesto = await d.puesto(kind);
    const [r] = await processScanItems(repo, d.event, puesto, [item(action, robado, beto, extra)]);
    assert.deepEqual([r.status, r.error], ["rejected", UNVERIFIED_READ], kind);
    const [propio] = await processScanItems(repo, d.event, puesto, [item(action, qr, ana, extra)]);
    assert.equal(propio.status, "synced", kind);
  }
  assert.equal((await noteScanItem(repo, d.event, await d.puesto("gate"), item("checkin", robado, beto))).error, UNVERIFIED_READ);
  assert.deepEqual(red.puerta.map(([que]) => que), ["admit", "redeem"], "la entrada y el canje de Ana, por la puerta");
});

test("con un número inventado delante, una credencial no hace entrar a nadie más, tampoco sin señal", async () => {
  const d = await evento();
  await abrirPozo(d);
  const [ana, beto, caro] = [await d.persona("Ana"), await d.persona("Beto"), await d.persona("Caro")];
  await repo.updateTicketType(d.ticket.id, { contractId: d.pase });
  const jurado = await repo.createTicketType({ eventId: d.event.id, name: "Jurado", priceUsdc: 0, sortOrder: 9, contractId: contrato(), credentialKind: "judge" });
  const jueza = (await paseDePrueba(repo, { ...d, ticket: jurado }, { name: "Jueza", account: Keypair.random().publicKey() })).pass;
  const qrs = [];
  for (const pass of [ana, beto, caro]) qrs.push(await (await celularDe(pass, await credencial(pass))).qr());
  await getDb().run("UPDATE passes SET revoked_at = ? WHERE id = ?", [new Date().toISOString(), caro.id]);
  const foto = await llamar("open", { code: d.codigo("gate") });
  const con = (numero, qr) => [numero, ...qr.split(".").slice(1)].join(".");
  const dice = async (f, qr, cola) => {
    const { kind, reason } = (await leer(f, qr, null, { cola })).veredicto;
    return reason ?? kind;
  };

  assert.deepEqual([await dice(foto, qrs[0]), await dice(foto, qrs[2])], ["ok", "revoked"]);
  for (const numero of ["AAAAAAAA", "BBBBBBBB", jueza.id]) assert.equal(await dice(foto, con(numero, qrs[0])), "invalid", numero);
  assert.equal(await dice(foto, con("AAAAAAAA", qrs[2])), "invalid", "una dada de baja, con otro número");
  // Quien se inscribió después de la foto entra una vez: la segunda, con otro número, la delata la cola de este celular.
  const vieja = { ...foto, passes: foto.passes.filter((p) => p.id !== beto.id) };
  const primera = await leer(vieja, qrs[1], null);
  assert.equal(primera.veredicto.kind, "ok");
  assert.equal(await dice(vieja, con("AAAAAAAA", qrs[1]), [primera.entrada]), "invalid");
  assert.equal(await dice(vieja, qrs[0], [primera.entrada]), "ok", "y a las demás no les cambia nada");
  // En la mesa, igual. La foto de un stand no dice de quién es cada cuenta: ahí lo rechaza el servidor.
  const mesa = await llamar("open", { code: d.codigo("benefit") });
  assert.equal(await dice(mesa, con(beto.id, qrs[0])), "invalid");
  assert.ok(!JSON.stringify(foto.station.revoked).includes(caro.account.slice(-12)), "de una baja viaja la huella, no la cuenta");
});

test("quien ya entró por otra puerta es un doble, como siempre, y cuenta una sola vez", async () => {
  const d = await evento();
  await abrirPozo(d);
  const ana = await d.persona("Ana");
  const device = await en(navegador(), () => deviceKey("puesto:x"));
  const foto = await llamar("open", { code: d.codigo("gate"), ...scannerKeyField(device) });
  const celular = await celularDe(ana, await credencial(ana));
  const estados = [];
  for (let i = 0; i < 2; i++) {
    const { entrada } = await leer(foto, await celular.qr(), device);
    estados.push((await llamar("sync", { token: foto.session.token, snapshot: false, items: [entrada] })).results[0].status);
    await esperar(async () => (await T.presenceCounts(d.event.id)).counted > 0);
  }
  assert.deepEqual([estados, red.contadas], [["synced", "duplicate"], [ana.account]]);
});

// ---------- Lo que ve quien lee ----------

test("la línea de arriba y la de abajo salen solo si hay un pozo abierto", async () => {
  const device = await en(navegador(), () => deviceKey("puesto:x"));
  const gate = (station, key) => ({ contract: "C", networkPassphrase: "", passes: [], station, key });
  assert.equal(waitingLetters(gate(1, "waiting"), device), deviceLetters(scannerKeyField(device).scannerKey));
  assert.equal(waitingLetters(gate(1, "none"), device), deviceLetters(scannerKeyField(device).scannerKey), "con la foto de antes de mandar su llave, también");
  for (const g of [undefined, gate(null, "waiting"), gate(1, "active"), gate(1, "retired")]) assert.equal(waitingLetters(g, device), null);
  assert.equal(waitingLetters(gate(1, "waiting"), null), null);
  const proof = { key: "k", signature: "s" };
  const nota = (g, station, entry = { proof }) => sponsorNote(g, station === undefined ? undefined : { station }, entry);
  assert.deepEqual([nota(undefined, 1), nota(gate(null, "active"), 1)], [null, null]);
  assert.deepEqual([nota(gate(1, "active"), 1), nota(gate(1, "waiting"), 1), nota(gate(1, "none"), 1)], ["cuenta", "cuentaAlAutorizar", "cuentaAlAutorizar"]);
  assert.deepEqual([nota({ ...gate(1, "active"), full: true }, 1), nota({ ...gate(1, "active"), full: true }, undefined)], ["completo", "completo"]);
  assert.deepEqual([nota(gate(1, "active"), undefined), nota(gate(1, "active"), 2)], ["noCuentaPersona", "noCuentaPersona"]);
  assert.deepEqual([nota(gate(1, "retired"), 1), nota(gate(1, "active"), 1, {})], Array(2).fill("noCuentaEscaner"));
});

// ---------- Sin puerta ----------

test("sin puerta todo es lo de hoy: lo que se guarda, lo que se manda, lo que se contesta y a qué contrato se llama", async () => {
  const d = await evento({ puerta: false });
  const ana = await d.persona("Ana");
  const perfil = navegador();
  const foto = await llamar("open", { code: d.codigo("gate"), scannerId: "cel" });
  assert.ok(!("gate" in foto));
  const device = await en(perfil, () => scannerKeyFor(foto));
  assert.deepEqual([device, scannerKeyField(device), perfil.datos.size], [null, {}, 0], "ni siquiera nace una llave");
  const live = await credencial(ana);
  const { qr } = await celularDe(ana, live, perfil);
  assert.deepEqual([pedazos(await qr()), perfil.datos.size], [4, 0]);
  const { entrada, cruda, nota } = await leer(foto, await qr(), device);
  assert.equal(entrada, cruda, "el mismo registro, sin tocar");
  assert.equal(nota, null);
  const respuesta = await llamar("sync", { token: foto.session.token, items: [entrada] });
  assert.deepEqual(Object.keys(respuesta), ["results", "batch", "snapshot"]);
  assert.deepEqual(Object.keys(respuesta.results[0]), ["clientId", "status", "txHash", "error"]);
  const [canje] = await processScanItems(repo, d.event, await d.puesto("benefit"), [{ clientId: "canje", action: "redeem", passId: ana.id, benefitId: d.lunch.id, scannedAt: new Date().toISOString(), scannerId: "cel", qr: await qrImpreso(d.event.id, ana.id) }]);
  assert.equal(canje.status, "synced");
  assert.deepEqual(red.directas, [["checkIn", d.pase, ana.account], ["redeem", d.pase, ana.account, 0]]);
  assert.deepEqual([red.puerta, await T.listScannerKeys(d.event.id)], [[], []]);
});
