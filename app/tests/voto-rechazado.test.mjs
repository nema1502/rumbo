// Las trampas que pnpm vote manda de verdad. El motivo se lee de la transacción fallida, y el comando sigue solo si es el que
// tenía que ser. Sin red: el nodo es de mentira, y contesta con el evento de dos transacciones verdaderas.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Account, Address, Keypair, SorobanDataBuilder, StrKey, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { sendRefusedVote, simulateGoodVote } = await import("../scripts/lib/refused-vote.mjs");

const { SUCCESS, FAILED } = rpc.Api.GetTransactionStatus;
const contractId = StrKey.encodeContract(Buffer.alloc(32, 7));
const outsider = Keypair.random();
const GOOD = { root: "11", nullifierHash: "22", choice: 1, proof: { a: "01".repeat(96), b: "02".repeat(192), c: "03".repeat(96) } };
const CHANGED = { ...GOOD, choice: 0 };

/** El evento con el que la red cerró, el 28 de diciembre de 2026 (UTC), el voto cambiado (23c6fabe) y el repetido (0d4ef1a1). */
const CLOSED_WITH = {
  8: "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAA5ob3N0X2ZuX2ZhaWxlZAAAAAAAAgAAAAAAAAAIAAAAAQ==",
  6: "AAAAAAAAAAAAAAAAAAAAAgAAAAAAAAACAAAADwAAAA5ob3N0X2ZuX2ZhaWxlZAAAAAAAAgAAAAAAAAAGAAAAAQ==",
};
const failedWith = (number) => ({
  status: FAILED,
  resultXdr: { result: { type: "txFailed" } },
  diagnosticEventsXdr: number ? [xdr.DiagnosticEvent.fromXDR(CLOSED_WITH[number], "base64")] : undefined,
});

/** Cómo termina lo que se manda, y lo que se mandó. */
let ending;
let sent;
/** Lo que un voto bueno toca en la red: acá, un número de instrucciones que se reconoce. */
const GOOD_COSTS = 48_933_132;
let simulation;

beforeEach(() => {
  sent = [];
  ending = failedWith(8);
  simulation = { _parsed: true, latestLedger: 1, events: [], minResourceFee: "90000", transactionData: new SorobanDataBuilder().setResources(GOOD_COSTS, 0, 200).setResourceFee(90_000), result: { auth: [], retval: xdr.ScVal.scvVoid() } };
  globalThis.__rumboRpc = {
    getAccount: async (address) => new Account(address, "41"),
    simulateTransaction: async () => simulation,
    sendTransaction: async (tx) => {
      sent.push(tx);
      return { status: "PENDING", hash: Buffer.from(tx.hash()).toString("hex") };
    },
    pollTransaction: async () => ending,
  };
});

const send = async (reason, vote = CHANGED) => sendRefusedVote({ contractId, vote, good: await simulateGoodVote(contractId, GOOD, outsider), from: outsider, reason });

test("el voto se manda tal cual, desde la cuenta de afuera, con lo que costaría uno bueno", async () => {
  const hash = await send("InvalidProof");
  const [tx] = sent;
  assert.equal(sent.length, 1);
  assert.equal(hash, Buffer.from(tx.hash()).toString("hex"), "el enlace que se muestra es el de esa transacción");
  assert.equal(tx.source, outsider.publicKey());
  const { contractAddress, functionName, args } = tx.operations[0].func.value;
  assert.equal(Address.fromScAddress(contractAddress).toString(), contractId);
  assert.equal(String(functionName), "vote");
  assert.deepEqual(args.slice(0, 3).map(scValToNative), [11n, 22n, 0], "la misma prueba y el mismo número, con otra opción");
  assert.equal(Number(tx.toEnvelope().value.tx.ext.value.resources.instructions), GOOD_COSTS);
});

test("vale solo si la red anotó ese motivo", async () => {
  assert.match(await send("InvalidProof"), /^[0-9a-f]{64}$/);
  ending = failedWith(6);
  assert.match(await send("AlreadyVoted", GOOD), /^[0-9a-f]{64}$/);
  // Rechazado, pero por otra cosa: es un error, y mandarlo de nuevo no lo cambia.
  await assert.rejects(send("InvalidProof"), (error) => error.final === true && /the network says AlreadyVoted, and it had to say InvalidProof/.test(error.message));
});

test("si el contrato lo acepta, el comando termina con error", async () => {
  ending = { status: SUCCESS, ledger: 9, returnValue: undefined };
  await assert.rejects(send("AlreadyVoted", GOOD), (error) => error.final === true && /the contract accepted it/.test(error.message));
});

test("si no se sabe por qué falló, o no llegó, no se da por bueno: se puede mandar otra vez", async () => {
  ending = failedWith(null);
  await assert.rejects(send("InvalidProof"), (error) => !error.final && /falló en la red/.test(error.message));
  globalThis.__rumboRpc.sendTransaction = async () => ({ status: "ERROR", errorResult: { result: { type: "txInsufficientFee" } } });
  await assert.rejects(send("InvalidProof"), (error) => !error.final && /txInsufficientFee/.test(error.message));
});

test("sin un voto bueno del que copiar qué toca, no se manda nada", async () => {
  simulation = { _parsed: true, latestLedger: 1, events: [], error: "HostError: Error(Contract, #10)" };
  await assert.rejects(send("InvalidProof"), (error) => !error.final && /Error\(Contract, #10\)/.test(error.message));
  assert.equal(sent.length, 0);
});
