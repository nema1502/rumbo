// Lo de pnpm presence que se puede probar sin la red: qué dice cuando el contrato rechaza algo, cómo insiste cuando un
// servicio no contesta, y que firmar una lectura no necesita conexión. El recorrido entero lo prueba el propio comando.
import assert from "node:assert/strict";
import test from "node:test";
import { Keypair, StrKey, xdr } from "@stellar/stellar-sdk";

// Una red de mentira, puesta antes de cargar el módulo: cada prueba dice qué contesta.
let answers = [];
let asked = 0;
globalThis.fetch = async () => {
  asked += 1;
  const answer = answers.shift() ?? new Error("no hay más respuestas");
  if (answer instanceof Error) throw answer;
  return typeof answer === "number" ? new Response("", { status: answer }) : Response.json(answer);
};
const net = await import("../scripts/lib/presence-network.mjs");
const { gateCertificateMessage, hereMessage, readingMessage } = await import("../src/lib/presencia-mensajes.ts");
const gate = net.loadContract("gate");
const pool = net.loadContract("pool");

test("el motivo de un rechazo lleva el nombre que tiene en el contrato, y una firma falsa se dice con palabras", () => {
  assert.equal(net.simulatedRefusal("HostError: Error(Contract, #102)\n\nEvent log", gate), "UnknownKey (102)");
  assert.equal(net.simulatedRefusal("HostError: Error(Contract, #205)", pool), "TooEarly (205)");
  assert.equal(net.simulatedRefusal("HostError: Error(Crypto, InvalidInput)", gate), "false signature (Crypto, InvalidInput)");
  assert.equal(net.simulatedRefusal("HostError: Error(Budget, ExceededLimit)", gate), "Budget, ExceededLimit");
});

test("de una transacción que falló se lee el primer error que anotó la red, y sin eventos no se inventa nada", () => {
  const event = (...topics) => ({ event: { body: { value: { topics } } } });
  const error = (value) => event(xdr.ScVal.scvSymbol("error"), xdr.ScVal.scvError(value));
  const events = [event(xdr.ScVal.scvSymbol("fn_call"), xdr.ScVal.scvSymbol("record")), error(xdr.ScError.sceContract(111)), error(xdr.ScError.sceContract(101))];
  assert.equal(net.refusal({ diagnosticEventsXdr: events }, gate), "LateRead (111)");
  assert.equal(net.refusal({ diagnosticEventsXdr: events.slice(0, 1) }, gate), null);
  assert.equal(net.refusal({}, gate), null);
});

test("una lectura se firma con la red cortada, y las tres firmas son de quien tienen que ser", () => {
  const [eventKey, attendee, phone, scanner] = Array.from({ length: 4 }, () => Keypair.random());
  const contract = StrKey.encodeContract(Buffer.alloc(32, 7));
  const pass = StrKey.encodeContract(Buffer.alloc(32, 9));
  const read = net.offline(() => net.signReading({ gate: contract, pass, station: 1, eventKey, attendee, phone, scanner, at: 1_798_346_861 }));

  const scope = { networkPassphrase: net.PASSPHRASE, gate: contract };
  const account = attendee.publicKey();
  assert.equal(read.window, 89_917_343);
  assert.ok(eventKey.verify(gateCertificateMessage(scope, account, pass, phone.rawPublicKey()), read.cert_sig));
  assert.ok(phone.verify(hereMessage(scope, account, 1, read.window), read.phone_sig));
  assert.ok(scanner.verify(readingMessage(scope, { station: 1, account, pass, phone: phone.rawPublicKey(), window: read.window, at: Number(read.at) }), read.scanner_sig));
});

test("con la red cortada no sale ningún pedido, y después vuelve", async () => {
  answers = [200];
  asked = 0;
  assert.throws(() => net.offline(() => fetch("https://example.org")), /without a connection/);
  assert.equal(asked, 0);
  assert.equal((await fetch("https://example.org")).status, 200);
});

test("si un servicio falla se insiste, y si no vuelve se dice cuál fue", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const hurry = setInterval(() => t.mock.timers.tick(10_000), 5);
  t.after(() => clearInterval(hurry));

  answers = [503, new TypeError("fetch failed"), 200];
  assert.equal((await fetch("https://example.org")).status, 200);
  assert.equal(net.connectionProblem(), null);

  // Lleno, el nodo contesta 200 y lo dice adentro.
  answers = [{ error: { code: -32004, message: "preflight queue full; retry later" } }, { result: { status: "healthy" } }];
  assert.deepEqual(await (await fetch("https://example.org")).json(), { result: { status: "healthy" } });
  assert.equal(net.connectionProblem(), null);

  answers = [503, 503, 503, 503];
  await assert.rejects(fetch("https://example.org/algo"), /^Error: example\.org did not answer after four attempts \(it answered 503\)\.$/);
  assert.match(net.connectionProblem().message, /example\.org/);
});
