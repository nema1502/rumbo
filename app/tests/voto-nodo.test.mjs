// Lo que el celular le pregunta a la red sin pasar por Rumbo, escrito a mano para no bajar el SDK. Acá se lo compara con
// el SDK: el nodo de mentira lee los pedidos y escribe las respuestas con él.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Contract, Networks, TransactionBuilder, Account, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { NODO, contratoDeMentira, nodoDeMentira } from "./lib/nodo-de-mentira.mjs";

const { NodeError, chainBallot, chainHasVote, chainLeaves } = await import("../src/lib/voto/nodo.ts");

const CONTRATO = contratoDeMentira(7);
const GRANDE = 0x73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000000n;
const estado = (extra = {}) => ({ contratos: [CONTRATO], pollId: String(GRANDE), minEnrolled: 5, hojas: ["1", "2"], cerrada: false, votos: new Set(), ...extra });
function red(e, raiz = () => "77") {
  const pedidos = [];
  const contestar = nodoDeMentira(e, raiz);
  return { pedidos, fetchImpl: async (url, init) => (pedidos.push({ url, init }), contestar(init)) };
}

test("la votación se lee entera, y con los números grandes sin perder nada", async () => {
  const r = red(estado({ cerrada: true }), () => String(GRANDE - 1n));
  assert.deepEqual(await chainBallot(CONTRATO, r.fetchImpl), { pollId: String(GRANDE), root: String(GRANDE - 1n), enrolled: 2, minEnrolled: 5, closed: true, ledger: 1000 });
  const [{ url, init }] = r.pedidos;
  assert.equal(url, NODO);
  assert.deepEqual([init.credentials, init.referrerPolicy], ["omit", "no-referrer"], "al nodo tampoco se le dice quién es ni de qué página viene");
});

test("el pedido es el mismo que arma el SDK, byte por byte", async () => {
  const r = red(estado());
  await chainLeaves(CONTRATO, 2, r.fetchImpl);
  const args = [nativeToScVal(0, { type: "u32" }), nativeToScVal(2, { type: "u32" })];
  const vacia = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
  const delSdk = new TransactionBuilder(new Account(vacia, "0"), { fee: "100", networkPassphrase: Networks.TESTNET }).addOperation(new Contract(CONTRATO).call("leaves", ...args)).setTimeout(0).build();
  // El SDK le pone un límite de tiempo aunque sea cero; lo demás tiene que ser igual.
  const sinLimite = xdr.TransactionEnvelope.fromXdr(delSdk.toXDR(), "base64");
  const [suya, nuestra] = [sinLimite, xdr.TransactionEnvelope.fromXdr(JSON.parse(r.pedidos[0].init.body).params.transaction, "base64")].map((e) => e.v1.tx);
  assert.deepEqual([nuestra.fee, nuestra.seqNum], [suya.fee, suya.seqNum]);
  assert.equal(nuestra.operations[0].toXdr("base64"), suya.operations[0].toXdr("base64"));
});

test("la lista larga se pide de a partes y vuelve en orden", async () => {
  const hojas = Array.from({ length: 600 }, (_, i) => String(GRANDE - BigInt(i)));
  const r = red(estado({ hojas }));
  assert.deepEqual(await chainLeaves(CONTRATO, 600, r.fetchImpl), hojas);
  assert.equal(r.pedidos.length, 3);
  assert.deepEqual(await chainLeaves(CONTRATO, 0, r.fetchImpl), []);
});

test("un voto se encuentra por su número, y otro no", async () => {
  const r = red(estado({ votos: new Set(["1234"]) }));
  assert.deepEqual(await chainHasVote(CONTRATO, "1234", r.fetchImpl), { counted: true, ledger: 1000 });
  assert.deepEqual(await chainHasVote(CONTRATO, "1235", r.fetchImpl), { counted: false, ledger: 1000 });
});

test("lo que no se entiende es no saber, nunca un sí ni un no", async () => {
  const con = (respuesta) => async () => (typeof respuesta === "string" ? new Response(respuesta) : new Response(JSON.stringify(respuesta)));
  const resultado = (xdrBase64) => ({ result: { results: [{ xdr: xdrBase64 }], latestLedger: 5 } });
  const malas = [async () => Promise.reject(new TypeError("sin red")), con("<html>"), con({}), con({ error: { code: -1 } }), con({ result: {} }), con({ result: { error: "HostError", latestLedger: 5 } }), con(resultado("AAAA")), con(resultado(xdr.ScVal.scvVoid().toXdr("base64"))), con(resultado(xdr.ScVal.scvU32(3).toXdr("base64")))];
  for (const fetchImpl of malas) await assert.rejects(chainBallot(CONTRATO, fetchImpl), NodeError);
  for (const fetchImpl of malas.slice(0, 5)) await assert.rejects(chainHasVote(CONTRATO, "1", fetchImpl), NodeError);
  for (const id of ["", "no es", "G".repeat(56), contratoDeMentira(9)]) await assert.rejects(chainBallot(id, red(estado()).fetchImpl), NodeError);
});
