// Lo que los cobros mandan a la red, con un nodo de mentira: qué lleva cada transacción, que se muestre firmada antes de
// salir, y cuándo se puede decir que un pago no entró ni va a entrar.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Account, Keypair, Networks, NotFoundError, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const patrocinadora = Keypair.random();
process.env.STELLAR_SPONSOR_SECRET = patrocinadora.secret();
const { chargeNetwork } = await import("../src/server/cobros/red.ts");
const { getTestAsset } = await import("../src/server/stellar.ts");

const [persona, stand] = [Keypair.random(), Keypair.random()];
const usdc = getTestAsset().asset;
let nodo;

beforeEach(() => {
  nodo = {
    pasos: [],
    /** Por cuenta: { xlm, usdc } en la unidad mínima. usdc null: no lo acepta. */
    cuentas: new Map([[persona.publicKey(), { xlm: 100_000_000_000n, usdc: 200_000_000n }], [stand.publicKey(), { xlm: 20_000_000n, usdc: 0n }]]),
    transaccion: { status: "NOT_FOUND" },
  };
  globalThis.__rumboRpc = {
    getLedgerEntries: async (...keys) => ({
      entries: keys.flatMap((key) => {
        const cuenta = nodo.cuentas.get(deQuien(key));
        if (!cuenta) return [];
        if (key.type === "account") return [{ key, val: { type: "account", value: { balance: cuenta.xlm, numSubEntries: cuenta.usdc === null ? 0 : 1 } } }];
        return cuenta.usdc === null ? [] : [{ key, val: { type: "trustline", value: { balance: cuenta.usdc } } }];
      }),
    }),
    getAccount: async (address) => new Account(address, "41"),
    sendTransaction: async (tx) => {
      nodo.pasos.push(["manda", Buffer.from(tx.hash()).toString("hex")]);
      return { status: "PENDING" };
    },
    pollTransaction: async () => ({ status: "SUCCESS", ledger: 7 }),
    getTransaction: async (hash) => {
      nodo.pasos.push(["pregunta", hash]);
      return nodo.transaccion;
    },
  };
  globalThis.__rumboHorizon = {
    transactions: () => ({
      transaction: (hash) => ({
        call: async () => {
          nodo.pasos.push(["horizon", hash]);
          if (nodo.horizon instanceof Error) throw nodo.horizon;
          return nodo.horizon;
        },
      }),
    }),
  };
  // La cotización de XLM a USDC, la única otra cosa que se pide.
  globalThis.fetch = async (url) => {
    assert.match(String(url), /\/paths\/strict-receive\?/);
    const pedido = Number(new URL(url).searchParams.get("destination_amount"));
    return new Response(JSON.stringify({ _embedded: { records: [{ source_asset_type: "native", source_amount: (pedido * 0.6).toFixed(7), path: [] }] } }));
  };
});

/** De quién es esa clave del libro: una cuenta, o su línea de confianza. */
function deQuien({ value: { accountId } }) {
  const bytes = accountId.value ?? accountId;
  return StrKey.encodeEd25519PublicKey(Buffer.from(bytes.value ?? bytes));
}

const pagar = async (cents, claim = async () => true) => {
  let firmada;
  const salio = await chargeNetwork.pay({ payer: persona, destination: stand.publicKey(), cents }, async (tx) => {
    nodo.pasos.push(["toma", tx.hash]);
    firmada = tx;
    return claim(tx);
  });
  return { salio, firmada, tx: TransactionBuilder.fromXdr(firmada.xdr, Networks.TESTNET) };
};
const pasos = () => nodo.pasos.map(([paso]) => paso);

test("con saldo es una sola operación: el pago, por el monto justo, de la persona al stand, y la comisión la paga el servidor", async () => {
  const { salio, firmada, tx } = await pagar(1255);
  assert.equal(salio, true);
  assert.equal(tx.source, patrocinadora.publicKey());
  assert.equal(tx.signatures.length, 2, "la del servidor y la de la cuenta de la persona");
  const [pago, ...otras] = tx.operations;
  assert.deepEqual([otras.length, pago.type, pago.source, pago.destination, pago.amount], [0, "payment", persona.publicKey(), stand.publicKey(), "12.5500000"]);
  assert.ok(pago.asset.equals(usdc));
  assert.equal(firmada.hash, Buffer.from(tx.hash()).toString("hex"));
  assert.equal(Date.parse(firmada.expiresAt), Number(tx.timeBounds.maxTime) * 1000, "vence cuando dice la propia transacción");
  assert.deepEqual(nodo.pasos, [["toma", firmada.hash], ["manda", firmada.hash]], "primero se anota y después sale");
});

test("si la cuenta ya la tomó otro pedido, de esa transacción no sale nada", async () => {
  const { salio } = await pagar(1000, async () => false);
  assert.equal(salio, false);
  assert.deepEqual(pasos(), ["toma"]);
});

test("en la primera compra la misma transacción acepta el USDC, lo compra y paga", async () => {
  nodo.cuentas.set(persona.publicKey(), { xlm: 100_000_000_000n, usdc: null });
  const { tx } = await pagar(1300);
  assert.deepEqual(tx.operations.map((op) => op.type), ["changeTrust", "pathPaymentStrictReceive", "payment"]);
  const [, compra] = tx.operations;
  assert.deepEqual([compra.source, compra.destination, compra.destAmount], [persona.publicKey(), persona.publicKey(), "20.0000000"], "con su propio XLM y para ella misma");
  assert.ok(tx.operations[0].line.equals(usdc) && tx.operations.every((op) => op.source === persona.publicKey()));
});

test("cuando le falta, se carga lo que falte o el saldo de siempre, lo que sea más, y nunca menos que un centavo", async () => {
  nodo.cuentas.set(persona.publicKey(), { xlm: 100_000_000_000n, usdc: 100_000_000n });
  assert.equal((await pagar(1001)).tx.operations[0].destAmount, "20.0000000");
  assert.equal((await pagar(5000)).tx.operations[0].destAmount, "40.0000000");
  nodo.cuentas.set(persona.publicKey(), { xlm: 100_000_000_000n, usdc: 99_999_999n });
  process.env.RUMBO_INITIAL_TEST_USDC = "0";
  try {
    assert.equal((await pagar(1000)).tx.operations[0].destAmount, "0.0100000", "le falta una millonésima: se compra un centavo");
  } finally {
    delete process.env.RUMBO_INITIAL_TEST_USDC;
  }
});

test("una cuenta sin XLM para comprar: lo que le falta lo pone quien manda la transacción", async () => {
  nodo.cuentas.set(persona.publicKey(), { xlm: 20_000_000n, usdc: null });
  const { tx } = await pagar(325);
  const compra = tx.operations[1];
  assert.deepEqual([compra.source, compra.destination, compra.destAmount], [undefined, persona.publicKey(), "3.2500000"]);
});

test("una cuenta que no existe no paga nada", async () => {
  nodo.cuentas.delete(persona.publicKey());
  await assert.rejects(pagar(100), /todavía no existe/);
  assert.deepEqual(nodo.pasos, []);
});

const minuto = 60_000;
const hace = (ms) => new Date(Date.now() - ms).toISOString();
const seg = (ms) => Math.floor(ms / 1000);
/** Un pago que se armó hace dos minutos y venció hace uno. */
const vencido = { hash: "ab".repeat(32), xdr: "", builtAt: hace(2 * minuto), expiresAt: hace(minuto) };
const sinNoticias = { status: "NOT_FOUND", latestLedgerCloseTime: seg(Date.now()), oldestLedgerCloseTime: seg(Date.now() - 24 * 60 * minuto) };

test("cómo terminó un pago lo dice la red: entró con su hora, o falló", async () => {
  nodo.transaccion = { status: "SUCCESS", createdAt: 1_790_000_000 };
  assert.deepEqual(await chargeNetwork.outcome(vencido), { state: "paid", at: new Date(1_790_000_000_000).toISOString() });
  nodo.transaccion = { status: "FAILED" };
  assert.deepEqual(await chargeNetwork.outcome(vencido), { state: "failed" });
});

test("que el nodo no lo conozca no alcanza: tiene que haber pasado su hora en la red, no en este reloj", async () => {
  nodo.transaccion = { ...sinNoticias, latestLedgerCloseTime: seg(Date.parse(vencido.expiresAt)) + 5 };
  assert.deepEqual(await chargeNetwork.outcome(vencido), { state: "pending" }, "el nodo viene atrasado");
  nodo.transaccion = sinNoticias;
  assert.deepEqual(await chargeNetwork.outcome(vencido), { state: "failed" });
  assert.ok(!pasos().includes("horizon"), "el nodo se acuerda de esa hora: no hace falta nadie más");
});

test("si el nodo ya no se acuerda de esa hora, decide Horizon; y si Horizon no contesta, no se decide nada", async () => {
  nodo.transaccion = { ...sinNoticias, oldestLedgerCloseTime: seg(Date.now() - minuto) };
  nodo.horizon = { successful: true, created_at: "2026-12-27T15:00:00Z" };
  assert.deepEqual(await chargeNetwork.outcome(vencido), { state: "paid", at: "2026-12-27T15:00:00.000Z" });
  nodo.horizon = { successful: false };
  assert.deepEqual(await chargeNetwork.outcome(vencido), { state: "failed" });
  nodo.horizon = new NotFoundError("no está", {});
  assert.deepEqual(await chargeNetwork.outcome(vencido), { state: "failed" });
  nodo.horizon = new Error("fetch failed");
  await assert.rejects(chargeNetwork.outcome(vencido), /fetch failed/);
});
