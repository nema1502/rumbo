import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair, StrKey, nativeToScVal } from "@stellar/stellar-sdk";
import { entornoDePrueba } from "./lib/entorno.mjs";

const datos = entornoDePrueba();
process.env.RUMBO_DEPLOY_JSON = `${datos}/sin-despliegue.json`;
const { rumboPass, chargesOtherAsset } = await import("../src/server/stellar/rumbo-pass.ts");
const stellar = StrKey.encodeContract(Buffer.alloc(32, 1));
const solana = "C".repeat(44); // También puede empezar con C.
const hash = "ab".repeat(32);
const firma = "2".repeat(88);
const cuenta = Keypair.random();
const quien = cuenta.publicKey();
const signer = { secretSeed: cuenta.rawSecretKey() };
process.env.STELLAR_SPONSOR_SECRET = cuenta.secret();
process.env.STELLAR_GATE_SECRET = cuenta.secret();

// El nodo de Stellar contesta las lecturas y corta cada escritura al pedir la secuencia, antes de firmar.
globalThis.__rumboRpc = {
  async getAccount() { throw new Error("secuencia de Stellar"); },
  async simulateTransaction(tx) {
    const fn = String(tx.operations[0].func.value.functionName);
    const datos = { status: { number: 7 }, attendees: [quien], info: { asset: "otro" } };
    return { result: { retval: nativeToScVal(datos[fn]) } };
  },
  async getTransaction(id) {
    assert.equal(id, hash);
    return { status: "FAILED" };
  },
};
globalThis.__rumboSolanaPass = {
  async register(id, persona) { return { id, persona, number: 1 }; },
  async buy(id, persona, seed) { return { id, persona, seed, number: 2 }; },
  async checkIn(id, persona) { return { id, persona, arrival: 1 }; },
  async redeem(id, persona, beneficio) { return { id, persona, beneficio }; },
  async status() { return { number: 2 }; },
  async attendees() { return ["Solana"]; },
  async info() { return { asset: "Solana" }; },
  async outcome(id) {
    assert.equal(id, firma);
    return "success";
  },
};

for (const red of ["stellar", "solana"]) {
  test(`con RUMBO_CHAIN=${red} el contrato de Stellar usa el nodo de Stellar`, async () => {
    process.env.RUMBO_CHAIN = red;
    assert.equal((await rumboPass.info(stellar)).asset, "otro");
    assert.equal((await rumboPass.status(stellar, quien)).number, 7);
    assert.deepEqual(await rumboPass.attendees(stellar), [quien]);
    assert.equal(await chargesOtherAsset(stellar), true);
    await assert.rejects(rumboPass.register(stellar, quien, signer), /secuencia de Stellar/);
    await assert.rejects(rumboPass.buy(stellar, quien, signer), /secuencia de Stellar/);
    await assert.rejects(rumboPass.prepare(stellar, "buy", quien), /secuencia de Stellar/);
    await assert.rejects(rumboPass.submitSigned(stellar, "register", quien, null), /secuencia de Stellar/);
    await assert.rejects(rumboPass.checkIn(stellar, quien), /secuencia de Stellar/);
    await assert.rejects(rumboPass.redeem(stellar, quien, 0), /secuencia de Stellar/);
    await assert.rejects(rumboPass.extendTtl(stellar, [quien]), /secuencia de Stellar/);
  });

  test(`con RUMBO_CHAIN=${red} la dirección de Solana usa la capa de Solana`, async () => {
    process.env.RUMBO_CHAIN = red;
    const pase = { id: solana, persona: quien };
    assert.deepEqual(await rumboPass.register(solana, quien, signer), { ...pase, number: 1 });
    assert.deepEqual(await rumboPass.buy(solana, quien, signer), { ...pase, seed: signer.secretSeed, number: 2 });
    const message = "En Solana no hay cuenta propia que firme en su dispositivo: la inscripción la firma el servidor" + (red === "solana" ? " (RUMBO_CHAIN=solana)." : ".");
    await assert.rejects(rumboPass.prepare(solana, "buy", quien), { message });
    await assert.rejects(rumboPass.submitSigned(solana, "register", quien, null), { message });
    assert.deepEqual(await rumboPass.checkIn(solana, quien), { ...pase, arrival: 1 });
    assert.deepEqual(await rumboPass.redeem(solana, quien, 3), { ...pase, beneficio: 3 });
    assert.deepEqual(await rumboPass.extendTtl(solana, [quien]), { hash: "", ledger: 0, returnValue: 0, extended: 0 });
    assert.equal((await rumboPass.status(solana, quien)).number, 2);
    assert.deepEqual(await rumboPass.attendees(solana), ["Solana"]);
    assert.equal((await rumboPass.info(solana)).asset, "Solana");
    assert.equal(await chargesOtherAsset(solana), false);
  });

  test(`con RUMBO_CHAIN=${red} neverLanded sigue la firma o el hash`, async () => {
    process.env.RUMBO_CHAIN = red;
    const antes = new Date(0).toISOString();
    assert.equal(await rumboPass.neverLanded(hash, antes), true);
    assert.equal(await rumboPass.neverLanded(firma, antes), false);
  });
}
