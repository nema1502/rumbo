// Que nadie se quede con la credencial de otra persona. El correo del formulario lo escribe cualquiera: se prueba, por
// las acciones de la página y por la API, que con un correo ajeno no se recibe su enlace, no se activa la credencial
// que le reservó una importación, y que un proveedor que no prueba el correo, o Pollar caído, no dan más derechos. Y al
// revés, que la dueña siempre recupera la suya al entrar. Sin red: Pollar, el contrato y el correo son de mentira, y
// una llave local hace de cuenta de cada persona.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { beforeEach, test } from "node:test";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, pedido } from "./lib/entorno.mjs";
import { pollar } from "./lib/pollar-falso.mjs";

entornoDePrueba();
process.env.RUMBO_TRUSTED_IP_HEADER = "x-real-ip";
process.env.RUMBO_ACCOUNTS = "pollar";
process.env.NEXT_PUBLIC_POLLAR_PUBLISHABLE_KEY = "pk_prueba";
const { Address, Keypair, Networks, StrKey, authorizeEntry, xdr } = await import("@stellar/stellar-sdk");
// Las acciones leen el pedido en curso; fuera de Next se les da uno vacío (como en inscripcion-por-lista.test.mjs).
await import("next/dist/server/node-environment-baseline.js");
await import("next/server");
const { workAsyncStorage } = await import("next/dist/server/app-render/work-async-storage.external.js");
const { getRepo } = await import("../src/server/repo.ts");
const { getAccessKey, getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
const { publicCompletion, publicRegistration } = await import("../src/server/evento/inscripcion.ts");
const { myCredentials } = await import("../src/server/cuenta.ts");
const { issueChallenge, sep53Digest } = await import("../src/server/cuenta-propia.ts");
const { REMEMBER_MS, pollarPerson } = await import("../src/server/pollar-persona.ts");
const { linkResendAttempts, registrationAttempts } = await import("../src/server/limites.ts");
const stellar = await import("../src/server/stellar.ts");
const { registerAction, walletRegisterAction } = await import("../src/app/e/[slug]/inscripcion/actions.ts");
const { POST: inscribir } = await import("../src/app/api/evento/[slug]/inscripcion/route.ts");

const repo = getRepo();

// ---------- El contrato, las cuentas y el correo, de mentira ----------

const CONTRATO = StrKey.encodeContract(randomBytes(32));
let numero = 0;
const recibo = () => ({ hash: `h-${++numero}`, ledger: 1, returnValue: numero, number: numero });
globalThis.__rumboAccounts = {
  kind: "pollar",
  getOrCreateForPerson: async (personId) => `G${personId.replace(/-/g, "").toUpperCase().padEnd(55, "A").slice(0, 55)}`,
  getForPerson: async () => null,
  authSigner: async () => ({ address: "GFIRMA", signAuthEntry: async (entry) => entry }),
};
const correos = [];
globalThis.__rumboMailer = { kind: "dev", send: async (mail) => (correos.push(mail.to), { id: "1" }) };
stellar.walletChain.ensureAccount = async () => true;
stellar.walletChain.hasTestTrustline = async () => true;
stellar.walletChain.topUpTestUsdc = async () => {};
stellar.rumboPass.register = async () => recibo();
stellar.rumboPass.submitSigned = async () => recibo();
stellar.rumboPass.prepare = async (_contrato, fn, cuenta) => ({
  entryXdr: new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(
      new xdr.SorobanAddressCredentials({ address: new Address(cuenta).toScAddress(), nonce: randomBytes(8).readBigInt64BE(), signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() }),
    ),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
        new xdr.InvokeContractArgs({ contractAddress: new Address(CONTRATO).toScAddress(), functionName: fn, args: [new Address(cuenta).toScVal()] }),
      ),
      subInvocations: [],
    }),
  }).toXdr("base64"),
  validUntilLedger: 1060,
  latestLedger: 1000,
});

beforeEach(async () => {
  pollar.falla = null;
  correos.length = 0;
  process.env.RUMBO_GUEST_SIGNUP = "1";
  await registrationAttempts().clear();
  await linkResendAttempts().clear();
});

// ---------- Quién pide y por dónde ----------

let personas = 0;
/** Una persona con su cuenta de Pollar. */
function persona({ email, ...resto }) {
  const llave = Keypair.random();
  pollar.sumar({ clave: llave.publicKey(), email, ...resto });
  return llave;
}
/** Una cuenta que Pollar conoce y con la que no se probó ningún correo: vale el que se escribe. */
const sinCorreo = () => persona({ email: null, providers: ["WALLET"] });
const correo = (nombre) => `${nombre}-${++personas}@example.com`;

async function probar(llave) {
  const d = await issueChallenge(repo, llave.publicKey(), "es");
  return { provider: "pollar", publicKey: llave.publicKey(), challengeId: d.challengeId, signature: Buffer.from(llave.sign(sep53Digest(d.message))).toString("base64") };
}
const pedir = async ({ event, ticket }, email, { llave, name = "Quien Pide" } = {}) =>
  publicRegistration({ slug: event.slug, ticketTypeId: ticket.id, name, email, lang: "es", selfService: true, wallet: llave ? await probar(llave) : null });
async function firmar(r, llave, slug) {
  assert.equal(r.kind, "needs_signature", JSON.stringify(r));
  const entrada = xdr.SorobanAuthorizationEntry.fromXdr(r.request.authEntry, "base64");
  const signedAuthEntry = (await authorizeEntry(entrada, llave, 1060, Networks.TESTNET)).toXdr("base64");
  return publicCompletion({ requestId: r.request.requestId, signedAuthEntry, slug, lang: "es" });
}
/** Se inscribe con su cuenta de punta a punta y devuelve lo que quedó. */
async function inscripta(datos, email, llave, name) {
  const r = await firmar(await pedir(datos, email, { llave, name }), llave, datos.event.slug);
  assert.equal(r.kind, "created", JSON.stringify(r));
  return r;
}

const enAccion = (fn) => workAsyncStorage.run({ forceStatic: true, route: "/prueba" }, fn);
/** El formulario de la página, sin cuenta. Si termina bien, Next redirige con un error que lleva la ruta. */
async function porFormulario({ event, ticket }, email) {
  const form = new FormData();
  for (const [k, v] of Object.entries({ evento: event.slug, entrada: ticket.id, nombre: "Quien Pide", correo: email })) form.set(k, v);
  try {
    return { estado: await enAccion(() => registerAction({}, form)) };
  } catch (error) {
    if (!String(error?.digest).startsWith("NEXT_REDIRECT")) throw error;
    return { redirige: error.digest.split(";")[2] };
  }
}
const conCuentaPorFormulario = async ({ event, ticket }, email, llave) => {
  const { publicKey, challengeId, signature } = await probar(llave);
  return enAccion(() => walletRegisterAction({ slug: event.slug, ticketTypeId: ticket.id, name: "Quien Pide", email, contact: false, diet: "", wallet: { publicKey, challengeId, signature } }));
};
async function porApi({ event, ticket }, email, wallet) {
  const res = await inscribir(await pedido(`http://localhost/api/evento/${event.slug}/inscripcion`, { ip: "190.0.0.9", body: { ticketTypeId: ticket.id, name: "Quien Pide", email, lang: "es", wallet } }), { params: Promise.resolve({ slug: event.slug }) });
  return { status: res.status, cuerpo: await res.json() };
}

/** Una credencial que una importación reservó y no llegó a activar: la de una oradora. */
async function reservada(datos, email) {
  const oradora = await repo.createTicketType({ eventId: datos.event.id, name: "Oradora", priceUsdc: 0, contractId: "CORADORA", credentialKind: "speaker" });
  const person = await repo.upsertPerson({ name: "Olga Oradora", email });
  const run = await repo.createImportRun({ eventId: datos.event.id, source: "csv", summary: {} });
  const pass = await repo.createPass({ eventId: datos.event.id, personId: person.id, ticketTypeId: oradora.id, status: "pending", importRunId: run.id });
  return { person, pass, oradora };
}
async function sigueReservada({ person, pass, oradora }, que) {
  const ahora = await repo.getPass(pass.id);
  assert.deepEqual([ahora.status, ahora.ticketTypeId, ahora.account], ["pending", oradora.id, null], `${que}: la credencial no se tocó`);
  assert.equal((await repo.getPersonById(person.id)).name, "Olga Oradora", `${que}: ni el nombre`);
  assert.equal(await repo.getWalletLink(person.id), null, `${que}: ninguna cuenta quedó ligada a ella`);
  assert.equal(await getAccessKey(pass.id), null, `${que}: no se creó su clave`);
  assert.deepEqual(correos, [], `${que}: no salió ningún correo`);
}

// ---------- El correo de otra persona ----------

test("con el correo de otra persona, sin cuenta: se dice que ya hay una credencial, y no se da su enlace por ningún lado", async () => {
  const datos = await eventoDePrueba(repo);
  const email = correo("victoria");
  const { pass } = await paseDePrueba(repo, datos, { name: "Victoria Real", email });
  const clave = await getOrCreateAccessKey(pass.id);

  const { estado, redirige } = await porFormulario(datos, email);
  assert.equal(redirige, undefined, "no lleva a la credencial");
  assert.deepEqual(estado, { existing: {} }, "ni el enlace, ni la clave, ni el correo guardado");
  const api = await porApi(datos, email);
  assert.deepEqual([api.status, api.cuerpo], [200, { status: "existing" }]);
  const directo = await pedir(datos, email);
  assert.deepEqual([directo.kind, directo.owner, directo.accessKey], ["existing", false, null]);
  assert.equal((await repo.getPersonById(pass.personId)).name, "Victoria Real");
  assert.equal(await getAccessKey(pass.id), clave);
});

test("con el correo de otra persona, desde una cuenta que confirma otro correo: vale el confirmado, y la inscripción es de quien entró", async () => {
  const datos = await eventoDePrueba(repo);
  const ajeno = correo("victoria");
  const { pass } = await paseDePrueba(repo, datos, { name: "Victoria Real", email: ajeno });
  const propio = correo("mateo");
  const mateo = persona({ email: propio });
  const r = await inscripta(datos, ajeno, mateo, "Mateo");
  assert.equal(r.person.email, propio);
  assert.notEqual(r.pass.id, pass.id);
  assert.equal(await repo.getWalletLink(pass.personId), null, "su cuenta no quedó ligada a Victoria");
});

test("un proveedor que no prueba el correo no confirma nada: ni solo, ni sumado a Google, ni una lista vacía", async () => {
  const datos = await eventoDePrueba(repo);
  for (const providers of [["GITHUB"], ["WALLET"], ["GOOGLE", "GITHUB"], ["google"], []]) {
    const email = correo("victoria");
    const { pass } = await paseDePrueba(repo, datos, { name: "Victoria Real", email });
    // Pollar dice que la cuenta tiene ese correo, pero se entró sin probarlo.
    const estado = await conCuentaPorFormulario(datos, email, persona({ email, providers }));
    assert.deepEqual(estado, { existing: {} }, JSON.stringify(providers));
    assert.equal((await repo.getPersonById(pass.personId)).name, "Victoria Real");
    // Tampoco la ve en Mi cuenta.
    const quien = persona({ email, providers });
    const { person, credentials } = await myCredentials(repo, { publicKey: quien.publicKey() });
    assert.deepEqual([person.kind, credentials], ["no_email", []], JSON.stringify(providers));
  }
});

test("una llave armada afuera, que Pollar no conoce, no se inscribe con el correo de nadie", async () => {
  const datos = await eventoDePrueba(repo);
  const email = correo("berta");
  const llave = Keypair.random();
  const api = await porApi(datos, email, await probar(llave));
  assert.deepEqual([api.status, api.cuerpo], [401, { error: "wallet_invalid" }]);
  assert.match((await conCuentaPorFormulario(datos, email, llave)).error, /No pudimos confirmar que la cuenta es tuya/);
  assert.equal(await repo.getPersonByEmail(email), null, "no se crea nada con ese correo");
  assert.equal(await repo.getWalletLinkByAccount(llave.publicKey()), null);
  // Berta entra con su cuenta y se inscribe como siempre.
  await inscripta(datos, email, persona({ email }), "Berta Real");
});

test("con el correo de alguien que ya está en Rumbo, sin confirmarlo, no se ve su nombre ni se le cambia", async () => {
  const email = correo("victoria");
  const { person } = await paseDePrueba(repo, await eventoDePrueba(repo), { name: "Victoria Nombre Real", email });
  const datos = await eventoDePrueba(repo);
  const intentos = [
    ["sin cuenta", () => porApi(datos, email)],
    ["con una cuenta sin correo confirmado", async () => porApi(datos, email, await probar(sinCorreo()))],
  ];
  for (const [que, intentar] of intentos) {
    const { status, cuerpo } = await intentar();
    assert.deepEqual([status, cuerpo], [409, { error: "email_unconfirmed" }], que);
  }
  const { estado } = await porFormulario(datos, email);
  assert.match(estado.error, /entrá con Google o con ese correo/);
  assert.ok(!JSON.stringify(estado).includes("Victoria"));
  assert.equal((await repo.getPersonById(person.id)).name, "Victoria Nombre Real");
  assert.equal(await repo.findPass(datos.event.id, person.id), null);
  // Con el mismo nombre no hay nada que contar, y ella entra con su cuenta y pone el que quiera.
  assert.equal((await pedir(datos, email, { name: "Victoria Nombre Real" })).kind, "created");
  await inscripta(await eventoDePrueba(repo), email, persona({ email }), "Vicky");
});

test("si la inscripción quedó a medias, quien la empezó puede corregir su nombre", async () => {
  const datos = await eventoDePrueba(repo);
  const email = correo("a-medias");
  const llave = sinCorreo();
  assert.equal((await pedir(datos, email, { llave, name: "Anna" })).kind, "needs_signature");
  const r = await inscripta(datos, email, llave, "Ana");
  assert.equal((await repo.getPersonById(r.person.id)).name, "Ana");
});

test("a Pollar se le pregunta una vez y se recuerda la respuesta, también cuando no confirma a nadie", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const casos = [
    ["confirmed", persona({ email: correo("ana") }), null],
    ["no_email", sinCorreo(), null],
    ["unknown", Keypair.random(), null],
    ["unavailable", persona({ email: correo("ana") }), "corte"],
  ];
  for (const [kind, llave, falla] of casos) {
    pollar.falla = falla;
    const antes = pollar.pedidos;
    // Varias páginas a la vez, y después otras: una sola consulta.
    const juntas = await Promise.all([1, 2, 3].map(() => pollarPerson(llave.publicKey())));
    for (let i = 0; i < 20; i++) juntas.push(await pollarPerson(llave.publicKey()));
    assert.ok(juntas.every((persona) => persona.kind === kind), kind);
    assert.equal(pollar.pedidos - antes, 1, kind);
    t.mock.timers.tick(REMEMBER_MS[kind] + 1);
    await pollarPerson(llave.publicKey());
    assert.equal(pollar.pedidos - antes, 2, `${kind}: después se vuelve a preguntar`);
  }
  assert.ok(REMEMBER_MS.unavailable <= 10_000 && REMEMBER_MS.unknown <= 60_000 && REMEMBER_MS.no_email <= 60_000);
});

// ---------- Lo que reservó una importación ----------

test("la credencial importada de una oradora no la activa quien escribe su correo: ni sin cuenta, ni con una cuenta que no lo confirma, ni con Pollar caído", async () => {
  const datos = await eventoDePrueba(repo);
  const casos = [
    ["sin cuenta", async (email) => assert.deepEqual((await porFormulario(datos, email)).estado, { existing: {} })],
    ["por la API", async (email) => assert.deepEqual((await porApi(datos, email)).cuerpo, { status: "existing" })],
    ["con otro proveedor", async (email) => assert.deepEqual(await conCuentaPorFormulario(datos, email, persona({ email, providers: ["GITHUB"] })), { existing: {} })],
    ["con Pollar caído", async (email) => {
      const llave = persona({ email });
      pollar.falla = "corte";
      assert.deepEqual(await conCuentaPorFormulario(datos, email, llave), { existing: {} });
      pollar.falla = null;
    }],
  ];
  for (const [que, intentar] of casos) {
    const email = correo("oradora");
    const olga = await reservada(datos, email);
    await intentar(email);
    await sigueReservada(olga, que);
  }
});

test("la oradora, con su correo confirmado, activa la suya: conserva su tipo de credencial y queda en su cuenta", async () => {
  const datos = await eventoDePrueba(repo);
  const email = correo("oradora");
  const { pass, oradora } = await reservada(datos, email);
  const olga = persona({ email });
  const r = await inscripta(datos, email, olga, "Olga Oradora");
  assert.deepEqual([r.pass.id, r.pass.ticketTypeId, r.pass.account], [pass.id, oradora.id, olga.publicKey()]);
});

test("si la importación llega mientras alguien firma con ese correo sin confirmar, la firma no activa la credencial reservada", async () => {
  const datos = await eventoDePrueba(repo);
  const email = correo("oradora");
  const intruso = sinCorreo();
  const paso1 = await pedir(datos, email, { llave: intruso });
  const run = await repo.createImportRun({ eventId: datos.event.id, source: "csv", summary: {} });
  await repo.updatePass(paso1.pass.id, { importRunId: run.id });
  const r = await firmar(paso1, intruso, datos.event.slug);
  assert.deepEqual([r.kind, r.owner, r.accessKey], ["existing", false, null]);
  assert.equal((await repo.getPass(paso1.pass.id)).status, "pending");
});

// ---------- Pollar no contesta ----------

test("con Pollar caído nadie gana derechos: el correo de la cuenta vale como uno escrito a mano", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const datos = await eventoDePrueba(repo);
  for (const falla of ["corte", "500", "roto"]) {
    const email = correo("victoria");
    const { pass } = await paseDePrueba(repo, datos, { name: "Victoria Real", email });
    const victoria = persona({ email });
    pollar.falla = falla;
    assert.deepEqual(await conCuentaPorFormulario(datos, email, victoria), { existing: {} }, falla);
    const caida = await myCredentials(repo, { publicKey: victoria.publicKey() });
    assert.deepEqual([caida.person.kind, caida.credentials], ["unavailable", []], falla);
    // Cuando vuelve, la recupera: que no se sabía se recuerda unos segundos, nada más.
    pollar.falla = null;
    t.mock.timers.tick(5001);
    const { existing } = await conCuentaPorFormulario(datos, email, victoria);
    assert.equal(existing.href, `/p/${pass.id}?k=${await getAccessKey(pass.id)}`, falla);
  }
});

test("de la respuesta de Pollar vale solo quien tiene exactamente esa cuenta, y ninguna si la tienen dos", async () => {
  const { readPollarPerson } = await import("../src/server/pollar-persona.ts");
  const clave = Keypair.random().publicKey();
  const fila = (extra = {}) => ({ id: "u", first_name: "Ana", last_name: null, email: "ana@example.com", providers: ["EMAIL"], wallets: [{ network: "STELLAR", public_key: clave }], ...extra });
  const leer = (...items) => readPollarPerson({ content: { items }, success: true }, clave);
  assert.deepEqual(leer(fila()), { kind: "confirmed", email: "ana@example.com", name: "Ana", solanaAddress: null });
  const otra = fila({ email: "otra@example.com", wallets: [{ network: "STELLAR", public_key: `${clave}X` }] });
  assert.equal(leer(otra).kind, "unknown", "una clave parecida no es la clave");
  assert.equal(leer().kind, "unknown", "Pollar contestó, y no es de nadie");
  assert.equal(leer(fila({ wallets: [], wallet_public_key: clave })).kind, "unavailable", "recién creada: Pollar la conoce, y se vuelve a mirar");
  assert.equal(leer(otra, fila()).email, "ana@example.com", "aunque venga primera");
  assert.equal(leer(fila(), fila({ id: "v", email: "beto@example.com" })).kind, "unavailable", "la misma cuenta en dos personas");
  assert.equal(leer(fila({ email: null })).kind, "no_email");
  assert.equal(leer(fila({ email: "no es un correo" })).kind, "no_email");
  assert.equal(leer(fila({ email: "vic\u200Btoria@example.com" })).kind, "no_email", "un carácter invisible no lo convierte en el de Victoria");
  assert.equal(leer(fila({ wallets: [{ network: "OTRA", public_key: clave }, { network: "SOLANA", public_key: "So1" }] })).solanaAddress, "So1");
  for (const cuerpo of [null, [], {}, { content: {} }, { content: { items: "x" } }]) assert.equal(readPollarPerson(cuerpo, clave).kind, "unavailable", JSON.stringify(cuerpo));
});

// ---------- La dueña recupera lo suyo ----------

test("si alguien se inscribió antes con su correo, la dueña entra y recupera la credencial, con su nombre", async () => {
  const datos = await eventoDePrueba(repo);
  const email = correo("victoria");
  const { redirige } = await porFormulario(datos, email);
  assert.match(redirige, /^\/p\/[A-Z2-7]+\?k=/);
  const { existing } = await conCuentaPorFormulario(datos, email, persona({ email }));
  const known = await repo.getPersonByEmail(email);
  const pass = await repo.findPass(datos.event.id, known.id);
  assert.equal(existing.href, `/p/${pass.id}?k=${await getAccessKey(pass.id)}`);
  // walletRegisterAction manda "Quien Pide" como nombre: es el que escribió la dueña.
  assert.equal(known.name, "Quien Pide");
});

test("una liga que nació de un correo escrito a mano se mueve a la cuenta de la dueña, y el pedido de firma de la otra cuenta ya no sirve", async () => {
  const datos = await eventoDePrueba(repo);
  const email = correo("victoria");
  const intruso = sinCorreo();
  const delIntruso = await pedir(datos, email, { llave: intruso, name: "Intrusa" });
  assert.equal(delIntruso.kind, "needs_signature", "Pollar no confirma ningún correo: vale el escrito");

  const victoria = persona({ email });
  const deVictoria = await pedir(datos, email, { llave: victoria, name: "Victoria Real" });
  const known = await repo.getPersonByEmail(email);
  assert.deepEqual([known.name, (await repo.getWalletLink(known.id)).publicKey], ["Victoria Real", victoria.publicKey()]);
  assert.equal(await repo.getWalletLinkByAccount(intruso.publicKey()), null);

  const tarde = await firmar(delIntruso, intruso, datos.event.slug);
  assert.deepEqual([tarde.kind, tarde.reason], ["failed", "signature_expired"]);
  const r = await firmar(deVictoria, victoria, datos.event.slug);
  assert.deepEqual([r.kind, r.pass.account], ["created", victoria.publicKey()]);
});

test("la cuenta con la que se sacó una credencial la muestra siempre, también con Pollar caído, y no saca otra en el mismo evento", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const datos = await eventoDePrueba(repo);
  const llave = sinCorreo();
  const primera = await inscripta(datos, correo("escrito"), llave, "Ana");
  // Más tarde Pollar confirma otro correo para la misma cuenta.
  const confirmado = correo("confirmado");
  pollar.confirmar(llave.publicKey(), confirmado);
  for (const falla of [null, "corte"]) {
    pollar.falla = falla;
    t.mock.timers.tick(REMEMBER_MS.confirmed + 1);
    const otra = await pedir(datos, correo("otro"), { llave });
    assert.deepEqual([otra.kind, otra.pass.id, otra.accessKey], ["existing", primera.pass.id, primera.accessKey], String(falla));
  }
  assert.equal(await repo.getPersonByEmail(confirmado), null, "no se creó otra persona");
});

test("una credencial dada de baja no se muestra a nadie, y a su dueña se le dice", async () => {
  const datos = await eventoDePrueba(repo);
  const email = correo("bajada");
  const { pass } = await paseDePrueba(repo, datos, { email });
  await repo.revokePass(datos.event.id, pass.id);
  const llave = persona({ email });
  assert.deepEqual(await conCuentaPorFormulario(datos, email, llave), { existing: { revoked: true } });
  assert.deepEqual((await porFormulario(datos, email)).estado, { existing: {} }, "a quien solo escribe el correo, no");
  assert.deepEqual((await myCredentials(repo, { publicKey: llave.publicKey() })).credentials, []);
});

// ---------- Mis credenciales ----------

test("Mi cuenta: las del correo confirmado y las de la cuenta; nunca las de la persona ligada, ni las pendientes, ni las de un borrador", async () => {
  const email = correo("ana");
  const llave = persona({ email });
  const conCorreo = await eventoDePrueba(repo);
  const porCorreo = (await paseDePrueba(repo, conCorreo, { email, name: "Ana" })).pass;
  const conCuenta = await eventoDePrueba(repo);
  const porCuenta = (await paseDePrueba(repo, conCuenta, { email: correo("tipeado"), account: llave.publicKey() })).pass;

  // La cuenta quedó ligada a Victoria porque alguien escribió su correo: eso no da nada.
  const { person: victoria } = await paseDePrueba(repo, conCorreo, { email: correo("victoria") });
  assert.equal(await repo.linkWallet({ personId: victoria.id, provider: "pollar", publicKey: llave.publicKey() }), true);
  // Una reservada sin activar, y una de un evento que no está publicado.
  await reservada(await eventoDePrueba(repo), email);
  const borrador = await eventoDePrueba(repo);
  await paseDePrueba(repo, borrador, { email });
  await repo.updateEvent(borrador.event.id, { published: false });

  const { person, credentials } = await myCredentials(repo, { publicKey: llave.publicKey() });
  assert.equal(person.email, email);
  assert.deepEqual(credentials.map((c) => c.passId).sort(), [porCorreo.id, porCuenta.id].sort());
  for (const c of credentials) assert.equal(c.href, `/p/${c.passId}?k=${await getAccessKey(c.passId)}`);
});

// ---------- La inscripción sin cuenta ----------

test("sin cuenta se saca solo la entrada gratis, y solo con RUMBO_GUEST_SIGNUP=1", async () => {
  const gratis = await eventoDePrueba(repo);
  const paga = await eventoDePrueba(repo, { precio: 10 });
  assert.equal((await porApi(gratis, correo("sin-cuenta"))).status, 201);
  assert.deepEqual((await porApi(paga, correo("sin-cuenta"))).cuerpo, { error: "wallet_required" });
  for (const valor of [undefined, "", "0", "true"]) {
    if (valor === undefined) delete process.env.RUMBO_GUEST_SIGNUP;
    else process.env.RUMBO_GUEST_SIGNUP = valor;
    assert.deepEqual((await porApi(gratis, correo("apagada"))).cuerpo, { error: "wallet_required" }, String(valor));
  }
});
