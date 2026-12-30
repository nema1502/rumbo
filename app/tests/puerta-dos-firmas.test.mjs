// La puerta de dos firmas, sin red: el QR que firma el celular, lo que traen la foto del escáner y la credencial, el
// certificado de cada celular, y las lecturas que se guardan, esperan y cuentan. Los contratos son de mentira, con los
// códigos de los de verdad; los argumentos de cada llamada se comparan con la interfaz de los WASM guardados.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { Keypair, StrKey, contract } from "@stellar/stellar-sdk";
import jsQR from "jsqr";
import { capturarConsola, entornoDePrueba, eventoDePrueba, paseDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const PUERTA_DEL_SERVIDOR = Keypair.random();
process.env.STELLAR_GATE_SECRET = PUERTA_DEL_SERVIDOR.secret();
const { getDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { ContractError, NETWORK_PASSPHRASE, keypairSigner } = await import("../src/server/stellar.ts");
const { buildSnapshot } = await import("../src/server/escaner.ts");
const { ensureStationCodes, resolveStationCode } = await import("../src/server/panel.ts");
const { createStand } = await import("../src/server/stands.ts");
const { loadCredentialUnchecked } = await import("../src/server/evento/credencial.ts");
const { getEventPublicKey } = await import("../src/server/qr-keys.ts");
const { ensurePoolContract, gateClosesAt, presenceArgs } = await import("../src/server/presencia/contrato.ts");
const T = await import("../src/server/presencia/tablas.ts");
const { certifyPhone, liveGate, registerScanner, scanGate } = await import("../src/server/presencia/puerta.ts");
const { authorizeScanner, countPeople, discardScanner, noteReading, retireScanner } = await import("../src/server/presencia/contar.ts");
const { sampleDoor } = await import("../src/server/presencia/muestra.ts");
const { ed25519Sign } = await import("../src/lib/ed25519.ts");
const { deviceLetters, proveReading } = await import("../src/lib/presencia-lectura.ts");
const codec = await import("../src/lib/qr-codec.ts");
const { buildLivePayload, buildSignedPayload } = await import("../src/lib/qr-live.ts");
const { verifyQrPayloadInBrowser, verifyQrSignature } = await import("../src/lib/qr-verify.ts");
const { GATE_STATION, accountTag, decideVerdict } = await import("../src/lib/escaner-api.ts");
const { claimsAnotherPass } = await import("../src/lib/escaner-presencia.ts");
const { renderQrMatrix } = await import("../src/lib/qr-svg.ts");

const repo = getRepo();
const contrato = () => StrKey.encodeContract(randomBytes(32));
const cuenta = () => Keypair.random().publicKey();
const b64 = (bytes) => Buffer.from(bytes).toString("base64url");
/** Un celular: la llave que en el navegador no sale de él. */
function celular() {
  const seed = new Uint8Array(randomBytes(32));
  const publicKey = new Uint8Array(Keypair.fromRawEd25519Seed(Buffer.from(seed)).rawPublicKey());
  return { publicKey, clave: b64(publicKey), sign: (message) => ed25519Sign(seed, message) };
}

// ---------- Los contratos de mentira ----------

const red = {};
beforeEach(() => {
  Object.assign(red, { claves: new Map(), vistas: new Set(), tandas: [], cobros: [], firmantes: [], caida: false, falsas: new Set(), contratos: 0 });
});
const hash = () => randomBytes(32).toString("hex");
globalThis.__rumboPresenceChain = {
  gate: {
    setKey: async (gate, k, admin) => {
      if (red.caida) throw new Error("fetch failed");
      red.claves.set(k.key, k);
      red.firmantes.push(admin.address);
      return { hash: hash() };
    },
    recordMany: async (gate, reads) => {
      if (red.caida) throw new Error("fetch failed");
      red.tandas.push(reads.length);
      if (reads.some((r) => red.falsas.has(r.attendee))) throw new ContractError("El contrato rechazó la operación: HostError: Error(Crypto, InvalidInput)", null);
      const codes = reads.map((r) => {
        if (red.vistas.has(r.attendee)) return 101;
        if (!red.claves.has(r.scanner)) return 102;
        red.vistas.add(r.attendee);
        return 0;
      });
      return { codes, hash: codes.includes(0) ? hash() : null };
    },
  },
  pool: {
    deploy: async () => {
      red.contratos++;
      return contrato();
    },
    settle: async (pool, id) => (red.cobros.push([pool, id]), { hash: "pago" }),
  },
};

// ---------- Un evento con puerta ----------

async function conPuerta({ pozo = false, auto = false } = {}) {
  const d = await eventoDePrueba(repo);
  const pase = contrato();
  await repo.updateTicketType(d.ticket.id, { contractId: pase });
  const puerta = contrato();
  await T.chooseGate(d.event.id, { autoAuthorize: auto });
  await T.setGateContract(d.event.id, { contractId: puerta, poolContract: contrato(), closesAt: new Date(gateClosesAt(d.event) * 1000).toISOString() });
  await T.addGatePass(d.event.id, pase);
  const auspicia = Keypair.random();
  if (pozo) {
    await T.saveEventPool({ eventId: d.event.id, sponsor: auspicia.publicKey(), secret: auspicia.secret(), perPerson: 50_000_000n, maxPeople: 10, advance: 0n });
    await T.markEventPool(d.event.id, { station: 1, poolId: 7 });
  }
  const persona = async (name) => {
    const { pass } = await paseDePrueba(repo, d, { name, account: cuenta() });
    return repo.getPassView(pass.id);
  };
  return { ...d, pase, puerta, auspicia, persona, clave: await getEventPublicKey(d.event.id) };
}

/** El QR que muestra el celular de esa persona, ya certificado. */
async function qrDe(view, { puesto = 1, ahora = Date.now() } = {}) {
  const suyo = celular();
  const { certificate } = await certifyPhone(view, suyo.clave);
  return buildSignedPayload(view.pass.id, await liveGate(view), puesto, suyo, certificate, ahora);
}

let lecturas = 0;
async function leer(d, view, escaner, { scannedAt = new Date().toISOString(), puesto = 1, cambio = {} } = {}) {
  const gate = await scanGate(d.event.id, { scannerKey: escaner.clave });
  const { signed } = await verifyQrSignature(await qrDe(view, { puesto }), d.clave, gate);
  const proof = await proveReading({ networkPassphrase: gate.networkPassphrase, gate: gate.contract }, signed, scannedAt, escaner);
  const item = { clientId: `lectura-${++lecturas}`, passId: view.pass.id, scannedAt, scannerId: "cel-1", proof, ...cambio };
  await noteReading(d.event.id, item, signed);
  return item.clientId;
}
async function fila(clientId) {
  const row = await getDb().one("SELECT status, code, tx_hash FROM presences WHERE client_id = ?", [clientId]);
  return row && { ...row };
}
const foto = async (event, kind, scannerKey) => buildSnapshot(repo, await resolveStationCode((await ensureStationCodes(event, repo)).find((c) => c.kind === kind).code, repo), scannerKey);

// ---------- Sin puerta ----------

test("un evento sin puerta no trae nada nuevo: ni la foto, ni la credencial, ni una fila", async () => {
  const d = await eventoDePrueba(repo);
  const { pass } = await paseDePrueba(repo, d, { account: cuenta() });
  await registerScanner(d.event.id, celular().clave, "cel");
  for (const kind of ["gate", "benefit"]) {
    const s = await foto(d.event, kind, celular().clave);
    assert.ok(!("gate" in s));
    assert.ok(s.passes.every((p) => !("accountTag" in p)));
  }
  const { live } = await loadCredentialUnchecked(pass.id, { chain: false });
  assert.deepEqual(Object.keys(live), ["passId", "seed", "certificate"]);
  assert.deepEqual(await certifyPhone(await repo.getPassView(pass.id), celular().clave), { ok: false, error: "no_gate" });
  assert.equal(await T.gateOfPass("CPRUEBA"), null);
  assert.deepEqual(await T.listScannerKeys(d.event.id), []);
});

test("elegida y sin publicar es como no tenerla, y se puede sacar; con el contrato creado, ya no", async () => {
  const d = await eventoDePrueba(repo);
  await T.chooseGate(d.event.id);
  assert.equal(await scanGate(d.event.id, null), undefined);
  assert.equal(await T.unchooseGate(d.event.id), true);
  assert.equal(await T.getEventGate(d.event.id), null);
  const listo = await conPuerta();
  assert.equal(await T.unchooseGate(listo.event.id), false);
  await T.setGateContract(listo.event.id, { contractId: contrato(), poolContract: contrato(), closesAt: new Date().toISOString() });
  assert.equal((await T.getEventGate(listo.event.id)).contractId, listo.puerta, "y su contrato no se pisa");
});

test("solo se ofrece con RUMBO_PRESENCE=1, y en Solana no existe aunque haya filas", async () => {
  const d = await conPuerta({ pozo: true });
  assert.equal(T.presenceOffered(), false);
  process.env.RUMBO_PRESENCE = "1";
  try {
    assert.equal(T.presenceOffered(), true);
    process.env.RUMBO_CHAIN = "solana";
    assert.equal(T.presenceOffered(), false);
    assert.equal(await T.getEventGate(d.event.id), null);
    assert.equal(await T.gateOfPass(d.pase), null);
  } finally {
    delete process.env.RUMBO_PRESENCE;
    delete process.env.RUMBO_CHAIN;
  }
  assert.equal(await T.gateOfPass(d.pase), d.puerta, "con la variable apagada, la que ya nació con puerta sigue");
});

// ---------- El QR que firma el celular ----------

test("la foto y la credencial traen la puerta desde que se publica, y el puesto recién con el pozo", async () => {
  for (const pozo of [false, true]) {
    const d = await conPuerta({ pozo });
    const ana = await d.persona("Ana");
    const gate = { contract: d.puerta, networkPassphrase: NETWORK_PASSPHRASE, passes: [d.pase] };
    const puerta = await foto(d.event, "gate");
    assert.deepEqual(puerta.gate, { ...gate, station: pozo ? 1 : null, key: "none" });
    assert.equal(puerta.passes[0].accountTag, ana.pass.account.slice(-12));
    assert.deepEqual((await foto(d.event, "benefit")).gate, { ...gate, station: null, key: "none" }, "la mesa lo comprueba y no cuenta");
    await createStand(d.event, { name: "Nube" }, repo);
    const stand = await foto(d.event, "stand");
    assert.deepEqual(stand.gate, { ...gate, station: null, key: "none" });
    assert.ok(!JSON.stringify(stand.passes).includes("accountTag"));
    const { live } = await loadCredentialUnchecked(ana.pass.id, { chain: false });
    assert.deepEqual(live.gate, { contract: d.puerta, networkPassphrase: NETWORK_PASSPHRASE, pass: d.pase, account: ana.pass.account, station: pozo ? 1 : null });
  }
});

test("el QR firmado se comprueba sin red, vence como el de siempre y se lee con la cámara", async () => {
  const d = await conPuerta();
  const ana = await d.persona("Ana");
  const gate = await scanGate(d.event.id, null);
  const ahora = Date.now();
  const qr = await qrDe(ana, { ahora });
  assert.match(qr, /^[A-Z2-7]{8}\.[A-Z2-7]{6}\.1\.G[A-Z2-7]{55}\.[A-Z2-7]{154}\.[A-Z2-7]{103}$/);
  const v = await verifyQrPayloadInBrowser(qr, d.clave, ahora, gate);
  assert.deepEqual([v.ok, v.via, v.passId, v.signed.account, v.signed.pass, v.signed.station], [true, "live", ana.pass.id, ana.pass.account, d.pase, 1]);
  assert.deepEqual(await verifyQrPayloadInBrowser(qr, d.clave, ahora + 60_000, gate), { ok: false, reason: "expired", passId: ana.pass.id });
  // Del de siempre a este el dibujo crece un tamaño: de 57 a 61 cuadros por lado.
  const lados = [await buildLivePayload((await loadCredentialUnchecked(ana.pass.id, { chain: false })).live, ahora), qr].map((texto) => renderQrMatrix(texto).length);
  assert.deepEqual(lados, [57, 61]);
  const m = renderQrMatrix(qr);
  const [px, borde] = [4, 4];
  const lado = (m.length + borde * 2) * px;
  const imagen = new Uint8ClampedArray(lado * lado * 4).fill(255);
  for (let y = 0; y < m.length * px; y++) {
    for (let x = 0; x < m.length * px; x++) if (m[Math.floor(y / px)][Math.floor(x / px)]) imagen.fill(0, ((y + borde * px) * lado + x + borde * px) * 4, ((y + borde * px) * lado + x + borde * px) * 4 + 3);
  }
  assert.equal(jsQR(imagen, lado, lado)?.data, qr);
});

test("un QR firmado con otra puerta, otra cuenta, otra llave, otro puesto u otro pase no pasa", async () => {
  const d = await conPuerta();
  const [ana, beto] = [await d.persona("Ana"), await d.persona("Beto")];
  const gate = await scanGate(d.event.id, null);
  const qr = await qrDe(ana);
  const mal = { ok: false, reason: "bad_signature" };
  const partes = qr.split(".");
  const con = (i, valor) => partes.with(i, valor).join(".");
  assert.deepEqual(await verifyQrSignature(qr, d.clave), mal, "un evento sin puerta");
  assert.deepEqual(await verifyQrSignature(qr, d.clave, { ...gate, contract: contrato() }), mal, "la de otro evento");
  assert.deepEqual(await verifyQrSignature(qr, d.clave, { ...gate, passes: [contrato()] }), mal, "una entrada que no es del evento");
  assert.deepEqual(await verifyQrSignature(qr, new Uint8Array(32).fill(3), gate), mal, "otra llave de evento");
  assert.deepEqual(await verifyQrSignature(con(3, beto.pass.account), d.clave, gate), mal, "la cuenta de otra persona");
  assert.deepEqual(await verifyQrSignature(con(2, "2"), d.clave, gate), mal, "otro puesto");
  assert.deepEqual(await verifyQrSignature(con(4, (await qrDe(beto)).split(".")[4]), d.clave, gate), mal, "el certificado de otro celular");
  for (const roto of [con(2, "01"), con(2, "4294967296"), con(2, "-1"), con(3, "GABC"), `${qr}.A`]) assert.deepEqual(await verifyQrSignature(roto, d.clave, gate), { ok: false, reason: "malformed" }, roto.slice(0, 40));

  // El pase no va firmado: con el número de otra persona las firmas cierran, y lo frena la cuenta que trae la foto.
  const ajeno = await verifyQrPayloadInBrowser(con(0, beto.pass.id), d.clave, Date.now(), gate);
  assert.equal(ajeno.ok, true);
  const laFoto = await foto(d.event, "gate");
  const deLaFoto = (id) => laFoto.passes.find((p) => p.id === id);
  assert.equal(claimsAnotherPass(ajeno, laFoto, []), true);
  const propio = await verifyQrPayloadInBrowser(qr, d.clave, Date.now(), gate);
  assert.equal(claimsAnotherPass(propio, laFoto, []), false);
  assert.equal(decideVerdict(propio, GATE_STATION, deLaFoto(ana.pass.id)).name, "Ana");
  assert.equal(decideVerdict(propio, GATE_STATION, undefined).kind, "ok", "una inscripción más nueva que la foto entra, como siempre");
  assert.equal(accountTag(ana.pass.account).length, 12);
});

test("cada credencial certifica hasta cinco celulares; repetir uno vale siempre", async () => {
  const d = await conPuerta();
  const ana = await d.persona("Ana");
  const primero = celular().clave;
  const uno = await certifyPhone(ana, primero);
  for (let i = 0; i < 4; i++) assert.equal((await certifyPhone(ana, celular().clave)).ok, true);
  assert.deepEqual(await certifyPhone(ana, celular().clave), { ok: false, error: "too_many" });
  assert.deepEqual(await certifyPhone(ana, primero), uno);
  for (const mala of [undefined, 7, "", "corta", `${primero}=`, "*".repeat(43)]) assert.deepEqual(await certifyPhone(ana, mala), { ok: false, error: "invalid" });
});

// ---------- Contar ----------

test("releer la impresa sin señal cuenta al autorizar, sin otra entrada ni otra hora", async () => {
  const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
  const { buildPrintedPayload } = await import("../src/server/qr.ts");
  const { abrirCola, nuevaEntrada } = await import("../src/lib/cola.ts");
  const { rereadPrinted } = await import("../src/lib/escaner-presencia.ts");
  const { processScanItems, parseScanItems } = await import("../src/server/escaner.ts");
  const d = await conPuerta({ pozo: true });
  const ana = await d.persona("Ana");
  const passId = ana.pass.id;
  const id = d.event.id;
  const escaner = celular();
  const snapshot = await foto(d.event, "gate", escaner.clave);
  const session = { snapshot, scannerId: "cel-1", code: "PUERTA" };
  const cola = await abrirCola();
  const at = Date.now();
  const impresa = nuevaEntrada({ eventId: id, stationId: snapshot.station.id, code: session.code, scannerId: session.scannerId,
    action: "checkin", passId, benefitId: null, at: at - 60000, qr: buildPrintedPayload(passId, await getEventQrKeys(id)) });
  await cola.add(impresa);
  const qr = await qrDe(ana, { ahora: at });
  const ver = (texto) => verifyQrPayloadInBrowser(texto, d.clave, at, snapshot.gate);
  const v = await ver(qr);
  const pass = snapshot.passes.find((p) => p.id === passId);
  const verdict = () => cola.usage(id).then((u) => decideVerdict(v, snapshot.station, pass, u.get(passId)));
  const antes = await verdict();
  assert.deepEqual([antes.kind, antes.at], ["already", impresa.scannedAt]);
  const releer = async (texto, items, s = session) => rereadPrinted(s, await ver(texto), texto, at, escaner, items);
  assert.equal(await releer(impresa.qr, [impresa]), null);
  assert.equal(await releer(qr, []), null);
  assert.equal(await releer(qr, [{ ...impresa, qr: undefined, via: "manual" }]), null);
  const firmada = await releer(qr, [impresa]);
  assert.equal(firmada.action, "presence");
  await cola.add(firmada);
  assert.deepEqual(await verdict(), antes);
  assert.equal(await releer(qr, await cola.list(id)), null);
  let entradas = 0;
  const chain = { checkIn: async () => ({ hash: `entrada-${++entradas}` }) };
  const enviar = (items) => processScanItems(repo, d.event, snapshot.station, parseScanItems(items), chain);
  const [entrada, lectura] = await enviar(await cola.listPendingAll());
  assert.deepEqual([entrada.status, lectura.status, entradas], ["synced", "synced", 1]);
  const original = await repo.listCheckIns(id);
  assert.deepEqual(original.map((r) => [r.via, r.scannedAt]), [["printed", impresa.scannedAt]]);
  const fresca = await foto(d.event, "gate", escaner.clave);
  assert.ok(await releer(qr, [], { ...session, snapshot: fresca }), "otro escáner con la foto nueva");
  await countPeople(id);
  assert.deepEqual(await T.presenceCounts(id), { counted: 0, waiting: 1 });
  assert.deepEqual(await authorizeScanner(id, escaner.clave), { ok: true });
  await countPeople(id);
  await enviar([firmada, { ...firmada, clientId: "otra" }]);
  await countPeople(id);
  assert.deepEqual([await T.presenceCounts(id), red.cobros.length, entradas, red.tandas], [{ counted: 1, waiting: 0 }, 1, 1, [1]]);
  assert.deepEqual(await repo.listCheckIns(id), original);
  assert.equal((await repo.getPassView(passId)).pass.checkedInAt, impresa.scannedAt);
});

test("la relectura no admite, espera la entrada impresa y exige las dos firmas", async () => {
  const { processScanItems, parseScanItems, noteScanItem } = await import("../src/server/escaner.ts");
  const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
  const { buildPrintedPayload } = await import("../src/server/qr.ts");
  const d = await conPuerta({ pozo: true });
  const ana = await d.persona("Ana");
  const id = d.event.id;
  const passId = ana.pass.id;
  const qr = await qrDe(ana);
  const scannedAt = new Date().toISOString();
  const { signed } = await verifyQrSignature(qr, d.clave, await scanGate(id, null));
  const proof = await proveReading({ networkPassphrase: NETWORK_PASSPHRASE, gate: d.puerta }, signed, scannedAt, celular());
  const item = { clientId: "otra-lectura", action: "presence", scannerId: "cel-1", passId, qr, scannedAt, proof };
  const enviar = async (cambio = {}, station = GATE_STATION) => {
    const items = parseScanItems([{ ...item, ...cambio }]);
    assert.ok(items);
    return (await processScanItems(repo, d.event, station, items, { checkIn: async () => ({ hash: "entrada" }) }))[0].status;
  };
  assert.equal(await enviar(), "rejected");
  assert.deepEqual(await repo.listCheckIns(id), []);
  const impresa = { ...item, action: "checkin", clientId: "impresa", proof: undefined, qr: buildPrintedPayload(passId, await getEventQrKeys(id)), scannedAt: new Date(Date.now() - 60000).toISOString() };
  assert.equal((await noteScanItem(repo, d.event, GATE_STATION, impresa)).status, "noted");
  assert.equal(await enviar(), "retry");
  assert.deepEqual(await T.presenceCounts(id), { counted: 0, waiting: 0 });
  assert.equal(await enviar(impresa), "synced");
  for (const cambio of [{ qr: impresa.qr }, { proof: undefined }, { proof: { ...proof, signature: "AAAA" } }]) assert.equal(await enviar(cambio), "rejected");
  assert.equal(await enviar({}, { kind: "stand", id: "stand" }), "rejected");
  assert.deepEqual(await T.presenceCounts(id), { counted: 0, waiting: 0 });
  assert.equal((await repo.listCheckIns(id)).length, 1);
});

test("releer cuenta aunque la impresa haya sido un doble, porque ya había entrado por otra puerta; si nadie leyó la impresa, no", async () => {
  const { processScanItems, parseScanItems } = await import("../src/server/escaner.ts");
  const { getEventQrKeys } = await import("../src/server/qr-keys.ts");
  const { buildPrintedPayload } = await import("../src/server/qr.ts");
  const d = await conPuerta({ pozo: true });
  const escaner = celular();
  /** Cómo entró esa persona, según lo que contesta el contrato, y diez segundos después la de su celular. */
  const dosLecturas = async (view, qr, checkIn) => {
    const passId = view.pass.id;
    const hora = (hace) => new Date(Date.now() - hace * 1000).toISOString();
    const firmado = await qrDe(view);
    const { signed } = await verifyQrSignature(firmado, d.clave, await scanGate(d.event.id, null));
    const scannedAt = hora(0);
    const proof = await proveReading({ networkPassphrase: NETWORK_PASSPHRASE, gate: d.puerta }, signed, scannedAt, escaner);
    const items = parseScanItems([
      { clientId: `entrada-${passId}`, action: "checkin", scannerId: "cel-1", passId, qr, scannedAt: hora(10) },
      { clientId: `celular-${passId}`, action: "presence", scannerId: "cel-1", passId, qr: firmado, scannedAt, proof },
    ]);
    return (await processScanItems(repo, d.event, GATE_STATION, items, { checkIn })).map((r) => r.status);
  };
  const entra = async () => ({ hash: "entrada" });
  const yaEntro = async () => { throw new ContractError("Ya entró", 4); };
  const [ana, beto, caro] = [await d.persona("Ana"), await d.persona("Beto"), await d.persona("Caro")];
  const impresa = buildPrintedPayload(ana.pass.id, await getEventQrKeys(d.event.id));
  const deSiempre = async (view) => buildLivePayload((await loadCredentialUnchecked(view.pass.id, { chain: false })).live, Date.now());
  assert.deepEqual(await dosLecturas(ana, impresa, yaEntro), ["duplicate", "synced"]);
  assert.deepEqual(await dosLecturas(beto, await deSiempre(beto), entra), ["synced", "rejected"]);
  assert.deepEqual(await dosLecturas(caro, await deSiempre(caro), yaEntro), ["duplicate", "rejected"]);
  assert.deepEqual(await T.presenceCounts(d.event.id), { counted: 0, waiting: 1 });
  // Y las demás puertas se enteran igual, por si muestra su celular en otra.
  const { passes } = await foto(d.event, "gate", escaner.clave);
  assert.deepEqual([ana, beto, caro].map((view) => passes.find((p) => p.id === view.pass.id).printedEntry), [true, undefined, undefined]);
});

test("lo leído por un celular sin autorizar espera; al autorizarlo cuenta, y el pozo paga", async () => {
  const d = await conPuerta({ pozo: true });
  const escaner = celular();
  await registerScanner(d.event.id, escaner.clave, "cel-1");
  assert.equal((await foto(d.event, "gate", escaner.clave)).gate.key, "waiting");
  const [ana, beto] = [await d.persona("Ana"), await d.persona("Beto")];
  const una = await leer(d, ana, escaner);
  await leer(d, beto, escaner);
  await countPeople(d.event.id);
  assert.deepEqual([red.tandas, await T.presenceCounts(d.event.id)], [[], { counted: 0, waiting: 2 }]);

  assert.deepEqual(await authorizeScanner(d.event.id, escaner.clave), { ok: true });
  assert.deepEqual(red.firmantes, [d.auspicia.publicKey()], "firma la cuenta de quien auspicia");
  assert.equal(red.claves.get(escaner.clave).until, gateClosesAt(d.event));
  assert.equal((await foto(d.event, "gate", escaner.clave)).gate.key, "active");
  await countPeople(d.event.id);
  assert.deepEqual([red.tandas, red.cobros.length, red.cobros[0][1]], [[2], 1, 7], "las dos en una tanda, y un cobro");
  assert.deepEqual(await T.presenceCounts(d.event.id), { counted: 2, waiting: 0 });
  assert.match((await fila(una)).tx_hash, /^[0-9a-f]{64}$/);
  assert.equal((await T.ownPool(d.puerta, d.auspicia.publicKey())).paidTx, "pago", "para enlazar el último pago");

  // Otra lectura de Ana: ya contó, no paga de nuevo y no queda dando vueltas.
  const otra = await leer(d, ana, escaner);
  await countPeople(d.event.id);
  await countPeople(d.event.id);
  assert.deepEqual([await fila(otra), red.cobros.length, red.tandas], [{ status: "counted", code: 101, tx_hash: null }, 1, [2, 1]]);
  assert.deepEqual(await T.presenceCounts(d.event.id), { counted: 2, waiting: 0 });
});

test("sin pozo, con otro puesto, sin firma o con una que no es de esa lectura, no se guarda nada y nada falla", async () => {
  const sinPozo = await conPuerta();
  const escaner = celular();
  assert.equal(await fila(await leer(sinPozo, await sinPozo.persona("Ana"), escaner)), null);
  const d = await conPuerta({ pozo: true });
  const ana = await d.persona("Ana");
  assert.equal(await fila(await leer(d, ana, escaner, { puesto: 2 })), null, "firmó para otro puesto");
  assert.equal(await fila(await leer(d, ana, escaner, { cambio: { proof: undefined } })), null);
  assert.equal(await fila(await leer(d, ana, escaner, { cambio: { scannedAt: new Date(Date.now() - 60_000).toISOString() } })), null, "otra hora que la firmada");
  assert.equal(await fila(await leer(d, ana, escaner, { cambio: { proof: { key: celular().clave, signature: "AAAA" } } })), null);
  assert.deepEqual(await T.listScannerKeys(d.event.id), [], "ni se anota el celular");
});

test("una firma falsa no tira a las demás: esa queda afuera y el resto cuenta", async () => {
  const d = await conPuerta({ pozo: true, auto: true });
  const escaner = celular();
  const gente = [];
  for (let i = 0; i < 12; i++) gente.push(await d.persona(`Persona ${i}`));
  const ids = [];
  for (const view of gente) ids.push(await leer(d, view, escaner));
  red.falsas.add(gente[3].pass.account);
  await countPeople(d.event.id);
  assert.equal(red.claves.size, 1, "en el evento de muestra el celular se autoriza solo");
  assert.deepEqual(red.tandas, [10, ...Array(10).fill(1), 2]);
  assert.deepEqual(await fila(ids[3]), { status: "invalid", code: null, tx_hash: null });
  assert.deepEqual([await T.presenceCounts(d.event.id), red.cobros.length], [{ counted: 11, waiting: 0 }, 1]);
});

test("fuera de un pedido de Next, contar después de contestar cuenta igual", async () => {
  const { countAfterReply } = await import("../src/server/presencia/despues.ts");
  const d = await conPuerta({ pozo: true, auto: true });
  const id = await leer(d, await d.persona("Ana"), celular());
  assert.equal(countAfterReply(d.event.id), undefined);
  for (let i = 0; i < 100 && (await fila(id)).status === "waiting"; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal((await fila(id)).status, "counted");
});

test("con la red caída no se pierde nada: se guarda, no lanza y cuenta en la próxima vuelta", async () => {
  const d = await conPuerta({ pozo: true });
  const escaner = celular();
  const id = await leer(d, await d.persona("Ana"), escaner);
  red.caida = true;
  const { resultado, lineas } = await capturarConsola(() => authorizeScanner(d.event.id, escaner.clave));
  assert.deepEqual(resultado, { ok: false, error: "network" });
  assert.match(lineas.join("\n"), /\[pozo\]/);
  assert.equal((await T.getScannerKey(d.event.id, escaner.clave)).status, "waiting");
  red.caida = false;
  await authorizeScanner(d.event.id, escaner.clave);
  red.caida = true;
  await capturarConsola(() => countPeople(d.event.id));
  assert.equal((await fila(id)).status, "waiting");
  // El nodo todavía no se enteró de la autorización: tampoco es un no.
  red.caida = false;
  const clave = red.claves.get(escaner.clave);
  red.claves.clear();
  await countPeople(d.event.id, { ledgerMs: 0 });
  assert.equal((await fila(id)).status, "waiting");
  // Y si se entera un ledger después, cuenta sin que nadie vuelva a pedirlo.
  const contando = countPeople(d.event.id, { ledgerMs: 60 });
  setTimeout(() => red.claves.set(escaner.clave, clave), 20);
  await contando;
  assert.equal((await fila(id)).status, "counted");
});

test("un celular retirado: lo que leyó antes cuenta, lo de después no", async () => {
  const d = await conPuerta({ pozo: true });
  const escaner = celular();
  await registerScanner(d.event.id, escaner.clave, "cel-1");
  await authorizeScanner(d.event.id, escaner.clave);
  const antes = await leer(d, await d.persona("Ana"), escaner);
  assert.deepEqual(await retireScanner(d.event.id, escaner.clave), { ok: true });
  assert.ok(red.claves.get(escaner.clave).until > Date.now() / 1000 + 60, "en la red, con margen para que la transacción entre");
  assert.equal((await foto(d.event, "gate", escaner.clave)).gate.key, "retired");
  const despues = await leer(d, await d.persona("Beto"), escaner, { scannedAt: new Date(Date.now() + 5_000).toISOString() });
  await countPeople(d.event.id);
  assert.deepEqual([(await fila(antes)).status, await fila(despues)], ["counted", { status: "invalid", code: 104, tx_hash: null }]);
  await authorizeScanner(d.event.id, escaner.clave);
  assert.equal((await T.getScannerKey(d.event.id, escaner.clave)).status, "active", "y se puede volver a autorizar");
});

test("autorizar pide un pozo abierto y un celular que se haya anotado, y en espera entran veinte", async () => {
  const sin = await conPuerta();
  assert.deepEqual(await authorizeScanner(sin.event.id, celular().clave), { ok: false, error: "no_pool" });
  const d = await conPuerta({ pozo: true });
  assert.deepEqual(await authorizeScanner(d.event.id, celular().clave), { ok: false, error: "not_found" });
  for (let i = 0; i < 22; i++) await registerScanner(d.event.id, celular().clave, `cel-${i}`);
  await registerScanner(d.event.id, "no es una llave", "cel");
  const lista = await T.listScannerKeys(d.event.id);
  assert.equal(lista.length, T.MAX_WAITING_SCANNERS);
  assert.match(deviceLetters(lista[0].key), /^[A-Z2-7]{6}$/);
  // El mismo celular con otra llave toma su propio lugar.
  const nueva = celular().clave;
  await registerScanner(d.event.id, nueva, lista[0].scannerId);
  const llaves = (await T.listScannerKeys(d.event.id)).map((s) => s.key);
  assert.deepEqual([llaves.length, llaves.includes(nueva), llaves.includes(lista[0].key)], [20, true, false]);
});

test("una sola conexión no llena la espera, y quien organiza descarta a quien no reconoce", async () => {
  const d = await conPuerta({ pozo: true });
  const [escaner, extrano] = [celular(), celular()];
  for (let i = 0; i < 40; i++) await registerScanner(d.event.id, celular().clave, `raro-${i}`, "200.1.1.1");
  assert.ok((await T.listScannerKeys(d.event.id)).length < T.MAX_WAITING_SCANNERS);
  await registerScanner(d.event.id, escaner.clave, "cel-1", "200.2.2.2");
  assert.equal((await T.getScannerKey(d.event.id, escaner.clave)).status, "waiting");

  await registerScanner(d.event.id, extrano.clave, "cel-2", "200.3.3.3");
  const suya = await leer(d, await d.persona("Ana"), extrano, { cambio: { scannerId: "cel-2" } });
  await registerScanner(d.event.id, celular().clave, "cel-2", "200.3.3.3");
  assert.ok(await T.getScannerKey(d.event.id, extrano.clave), "una llave que ya leyó a alguien no la reemplaza otra");
  assert.deepEqual(await discardScanner(d.event.id, extrano.clave), { ok: true });
  assert.deepEqual(await discardScanner(d.event.id, extrano.clave), { ok: false, error: "not_found" });
  assert.deepEqual([(await fila(suya)).status, await T.presenceCounts(d.event.id)], ["invalid", { counted: 0, waiting: 0 }]);
  await authorizeScanner(d.event.id, escaner.clave);
  assert.deepEqual(await discardScanner(d.event.id, escaner.clave), { ok: false, error: "not_found" }, "uno autorizado se retira, no se descarta");
});

test("en el evento de muestra, abrir la puerta no cuesta nada: se autoriza al que lee, uno por credencial", async () => {
  const d = await conPuerta({ pozo: true, auto: true });
  for (let i = 0; i < 30; i++) await registerScanner(d.event.id, celular().clave, `cel-${i}`);
  await countPeople(d.event.id);
  assert.deepEqual([await T.listScannerKeys(d.event.id), red.claves.size], [[], 0]);
  const escaner = celular();
  assert.equal((await foto(d.event, "gate", escaner.clave)).gate.key, "active", "al que abre no se le dice que espere nada");
  const ana = await d.persona("Ana");
  const una = await leer(d, ana, escaner);
  for (let i = 0; i < 4; i++) await leer(d, ana, celular());
  await countPeople(d.event.id, { ledgerMs: 0 });
  assert.deepEqual([red.claves.size, (await fila(una)).status], [1, "counted"]);
  await retireScanner(d.event.id, escaner.clave);
  assert.equal((await foto(d.event, "gate", escaner.clave)).gate.key, "retired");
});

test("quien ya contó lo ve en su credencial, y con el tope alcanzado el escáner lo sabe", async () => {
  const d = await conPuerta({ pozo: true, auto: true });
  await getDb().run("UPDATE event_pools SET max_people = 2 WHERE event_id = ?", [d.event.id]);
  const [ana, beto, caro] = [await d.persona("Ana"), await d.persona("Beto"), await d.persona("Caro")];
  const suya = async (view) => (await loadCredentialUnchecked(view.pass.id, { chain: false })).visit;
  const escaner = celular();
  await leer(d, ana, escaner);
  assert.equal(await suya(ana), undefined);
  await countPeople(d.event.id);
  const { txUrl, ...visita } = await suya(ana);
  assert.deepEqual(visita, { perPerson: 5, maxPeople: 2, path: `/pozo/${(await T.getEventGate(d.event.id)).poolContract}/7` });
  const { tx_hash: hash } = await getDb().one("SELECT tx_hash FROM presences WHERE event_id = ? AND pass_id = ?", [d.event.id, ana.pass.id]);
  assert.ok(hash && txUrl.endsWith(`/tx/${hash}`), `abre la transacción donde contó: ${txUrl}`);
  assert.equal("full" in (await foto(d.event, "gate")).gate, false);
  await leer(d, beto, escaner);
  await countPeople(d.event.id);
  assert.equal((await foto(d.event, "gate")).gate.full, true);
  assert.equal(await suya(caro), undefined);
});

test("el código de la puerta se muestra solo en el evento de muestra, y con el auspicio abierto", async () => {
  const muestra = await conPuerta({ pozo: true, auto: true });
  const { code } = (await ensureStationCodes(muestra.event, repo)).find((c) => c.kind === "gate");
  const visto = await sampleDoor(muestra.event);
  assert.deepEqual([visto.code.replaceAll("-", ""), visto.path.endsWith("/7")], [code, true]);
  for (const opciones of [{ pozo: true }, { auto: true }, {}]) {
    const d = await conPuerta(opciones);
    await ensureStationCodes(d.event, repo);
    assert.equal(await sampleDoor(d.event), null, JSON.stringify(opciones));
  }
  assert.equal(await sampleDoor((await eventoDePrueba(repo)).event), null);
});

// ---------- Los contratos ----------

test("el contrato de pozos se crea una vez y se reconoce como propio", async () => {
  const uno = await ensurePoolContract();
  assert.equal(await ensurePoolContract(), uno);
  assert.equal(red.contratos, 1);
  assert.equal(await T.isOwnPoolContract(uno), true);
  assert.equal(await T.isOwnPoolContract(contrato()), false);
});

test("la cuenta de quien auspicia se guarda como las de prueba, y abrir el pozo queda anotado paso a paso", async () => {
  const d = await conPuerta();
  const llave = Keypair.random();
  await T.saveEventPool({ eventId: d.event.id, sponsor: llave.publicKey(), secret: llave.secret(), perPerson: 15_000_000n, maxPeople: 40, advance: 100_000_000n });
  assert.equal(await T.sponsorSecret(d.event.id), llave.secret());
  if (getDb().dialect === "postgres") assert.ok(!Buffer.from((await getDb().one("SELECT sponsor_secret FROM event_pools WHERE event_id = ?", [d.event.id])).sponsor_secret).includes(llave.secret()));
  await T.saveEventPool({ eventId: d.event.id, sponsor: cuenta(), secret: "otra", perPerson: 1n, maxPeople: 1, advance: 0n });
  let pozo = await T.getEventPool(d.event.id);
  assert.deepEqual([pozo.sponsor, pozo.perPerson, pozo.advance, pozo.station, pozo.poolId, T.isOpen(pozo)], [llave.publicKey(), 15_000_000n, 100_000_000n, null, null, false], "hay uno solo por evento");
  await T.markEventPool(d.event.id, { station: 1 });
  await T.markEventPool(d.event.id, { openTx: "abc" });
  assert.equal((await scanGate(d.event.id, {})).station, null, "sin el depósito todavía no cuenta nadie");
  await T.markEventPool(d.event.id, { poolId: 3 });
  pozo = await T.getEventPool(d.event.id);
  assert.deepEqual([pozo.station, pozo.openTx, pozo.poolId, T.isOpen(pozo)], [1, "abc", 3, true]);
});

test("cuándo cierra la puerta: con los códigos de los puestos, y nunca si ya pasó o falta más de un año", () => {
  const ahora = Date.parse("2026-12-27T12:00:00Z");
  const evento = (startsAt, endsAt = null) => gateClosesAt({ startsAt, endsAt }, ahora);
  assert.equal(evento("2026-12-28T12:00:00Z", "2026-12-28T20:00:00Z"), Date.parse("2026-12-29T20:00:00Z") / 1000);
  assert.equal(evento("2026-12-28T12:00:00Z"), Date.parse("2026-12-30T00:00:00Z") / 1000);
  for (const fecha of ["2026-12-20T12:00:00Z", "2028-01-10T12:00:00Z", "cualquier día"]) assert.equal(evento(fecha), null, fecha);
});

test("los argumentos son los que piden los contratos guardados en el repositorio", () => {
  const spec = (name) => contract.Spec.fromWasm(readFileSync(new URL(`../../contracts/wasm/rumbo_${name}.wasm`, import.meta.url)));
  const xdr = (args) => args.map((a) => a.toXdr("base64"));
  const [puerta, pozo] = [spec("gate"), spec("pool")];
  const [pass, attendee, organizer, gate] = [contrato(), cuenta(), cuenta(), contrato()];
  const [phone, cert_sig, phone_sig, scanner, scanner_sig, salt, issuer] = [32, 64, 64, 32, 64, 32, 32].map((n) => randomBytes(n));
  assert.deepEqual(
    xdr(presenceArgs.recordMany([{ pass, attendee, phone: b64(phone), certSig: b64(cert_sig), window: 9, phoneSig: b64(phone_sig), station: 1, scanner: b64(scanner), at: 180, scannerSig: b64(scanner_sig) }])),
    xdr(puerta.funcArgsToScVals("record_many", { reads: [{ pass, attendee, phone, cert_sig, window: 9, phone_sig, station: 1, scanner, at: 180n, scanner_sig }] })),
  );
  assert.deepEqual(xdr(presenceArgs.admit(pass, attendee)), xdr(puerta.funcArgsToScVals("admit", { entries: [{ pass, attendee }] })));
  assert.deepEqual(xdr(presenceArgs.setKey(1, b64(scanner), 5, 9)), xdr(puerta.funcArgsToScVals("set_key", { station: 1, key: scanner, from: 5n, until: 9n })));
  assert.deepEqual(xdr(presenceArgs.createGate(salt, { organizer, issuer, closesAt: 99 })), xdr(pozo.funcArgsToScVals("create_gate", { salt, organizer, issuer, closes_at: 99n, grace: 600n })));
  assert.deepEqual(
    xdr(presenceArgs.open(attendee, { gate, station: 1, perPerson: 5n, maxPeople: 2, advance: 3n })),
    xdr(pozo.funcArgsToScVals("open", { sponsor: attendee, gate, station: 1, per_person: 5n, max_people: 2, advance: 3n })),
  );
});
