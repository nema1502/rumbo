// El nodo público de Stellar son varios detrás de una sola dirección, y el que contesta puede venir uno o dos ledgers atrás de lo que
// otro ya confirmó. El 28 de diciembre de 2026, recién inscripta, a una persona la red la daba sin credencial, y con la entrada recién
// marcada, sin haber entrado. Acá el nodo es de mentira: ninguna de las dos cosas puede dejar a nadie afuera.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Account, Address, Keypair, SorobanDataBuilder, rpc, xdr } from "@stellar/stellar-sdk";
import { entornoDePrueba, eventoDePrueba, paseDePrueba, qrImpreso } from "./lib/entorno.mjs";

entornoDePrueba();
const [SPONSOR, PUERTA] = [Keypair.random(), Keypair.random()];
Object.assign(process.env, { STELLAR_CHANNELS: "0", STELLAR_SPONSOR_SECRET: SPONSOR.secret(), STELLAR_GATE_SECRET: PUERTA.secret() });
const { ContractError, isContractError, rumboPass } = await import("../src/server/stellar.ts");
const { isBehind, sawLedger } = await import("../src/server/stellar/red.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { processScanItems } = await import("../src/server/escaner.ts");
const { GATE_STATION } = await import("../src/lib/escaner-api.ts");

const CONTRATO = "CDFEACWFAV46UTACPXRLTGJI6S3HM4CCLAW5J3KMAP46FWHOUR5SXIPG";
const SIN_CREDENCIAL = "HostError: Error(Contract, #1)";
const nodo = { respuestas: [], preguntas: 0, mandadas: 0, entra: 51 };
const bien = (tx, latestLedger) => {
  const rootInvocation = new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(tx.operations[0].func.value), subInvocations: [] });
  const credentials = xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({ address: new Address(PUERTA.publicKey()).toScAddress(), nonce: 7n, signatureExpirationLedger: 0, signature: xdr.ScVal.scvVoid() }));
  return { _parsed: true, latestLedger, minResourceFee: "1000000", transactionData: new SorobanDataBuilder().setResources(1_000_000, 0, 500).setResourceFee(1_000_000), events: [], result: { auth: [new xdr.SorobanAuthorizationEntry({ credentials, rootInvocation })], retval: xdr.ScVal.scvU32(1) } };
};
rpc.Server.prototype.getAccount = async (address) => new Account(address, "100");
rpc.Server.prototype.simulateTransaction = async (tx) => {
  nodo.preguntas++;
  const { ledger, error } = nodo.respuestas.shift() ?? { ledger: nodo.entra };
  return error ? { _parsed: true, latestLedger: ledger, error, events: [] } : bien(tx, ledger);
};
rpc.Server.prototype.sendTransaction = async (tx) => (nodo.mandadas++, { status: "PENDING", hash: Buffer.from(tx.hash()).toString("hex") });
rpc.Server.prototype.pollTransaction = async () => ({ status: "SUCCESS", ledger: nodo.entra, returnValue: xdr.ScVal.scvU32(1) });

beforeEach(() => {
  Object.assign(nodo, { respuestas: [], preguntas: 0, mandadas: 0, entra: 51 });
  globalThis.__rumboLedger = undefined;
});

test("lo último que se vio entrar no baja, y sin haber visto nada ningún nodo está atrasado", () => {
  assert.equal(isBehind(1), false);
  for (const ledger of [51, 40, undefined, Number.NaN]) sawLedger(ledger);
  assert.deepEqual([50, 51, 52].map(isBehind), [true, false, false]);
});

test("si un nodo atrasado dice que alguien no tiene credencial, se espera a que se ponga al día y entra", async () => {
  await rumboPass.checkIn(CONTRATO, SPONSOR.publicKey());
  Object.assign(nodo, { respuestas: [{ ledger: 49, error: SIN_CREDENCIAL }, { ledger: 50, error: SIN_CREDENCIAL }, { ledger: 51 }], preguntas: 0, entra: 52 });
  const { ledger } = await rumboPass.checkIn(CONTRATO, PUERTA.publicKey());
  assert.deepEqual([ledger, nodo.preguntas, nodo.mandadas], [52, 3, 2]);
});

test("un nodo al día que dice que no, es no: ni se espera ni se manda", async () => {
  await rumboPass.checkIn(CONTRATO, SPONSOR.publicKey());
  Object.assign(nodo, { respuestas: [{ ledger: 51, error: SIN_CREDENCIAL }], preguntas: 0, mandadas: 0 });
  await assert.rejects(rumboPass.checkIn(CONTRATO, PUERTA.publicKey()), (error) => isContractError(error, "NoPass"));
  assert.deepEqual([nodo.preguntas, nodo.mandadas], [1, 0]);
});

test("en la puerta, a quien se inscribió recién no se lo rechaza por eso: se vuelve a intentar. A quien se inscribió hace rato, sí", async () => {
  const repo = getRepo();
  const datos = await eventoDePrueba(repo);
  const lectura = async (pass, n) => ({ clientId: `atrasado-${datos.event.id.slice(0, 8)}-${n}`, action: "checkin", passId: pass.id, benefitId: null, scannedAt: new Date(Date.now() - 1000 * n).toISOString(), scannerId: "celular", qr: await qrImpreso(datos.event.id, pass.id) });
  const activa = async (name, hace) => {
    const { pass } = await paseDePrueba(repo, datos, { name });
    return repo.updatePass(pass.id, { txHash: "ab".repeat(32), activatedAt: new Date(Date.now() - hace).toISOString() });
  };
  const [recien, vieja] = [await activa("Recién", 4_000), await activa("De ayer", 24 * 3_600_000)];
  const lote = [await lectura(recien, 1), await lectura(vieja, 2)];
  const sinVerlas = { checkIn: async () => { throw new ContractError("no figura", 1); }, redeem: async () => assert.fail("no hay canjes"), outcome: async () => "missing" };
  const estado = (resultados, pass) => resultados.find(({ clientId }) => clientId === lote.find((item) => item.passId === pass.id).clientId).status;

  const primera = await processScanItems(repo, datos.event, GATE_STATION, lote, sinVerlas);
  assert.deepEqual([estado(primera, recien), estado(primera, vieja)], ["retry", "rejected"]);
  assert.doesNotMatch((await repo.listCheckInsForPass(recien.id))[0].error, /NoPass/, "el panel la cuenta como pendiente, no como rechazada");

  const alDia = { ...sinVerlas, checkIn: async () => ({ hash: "cd".repeat(32) }) };
  assert.equal(estado(await processScanItems(repo, datos.event, GATE_STATION, [lote[0]], alDia), recien), "synced");
  assert.equal((await repo.getPass(recien.id)).status, "checked_in");
});
