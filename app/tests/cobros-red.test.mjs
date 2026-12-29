// Lo que los cobros mandan a la red, con un nodo de mentira: qué lleva cada transacción, que se muestre firmada antes de
// salir, y cuándo se puede decir que un pago no entró ni va a entrar.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Keypair, Networks, NotFoundError, StrKey, TransactionBuilder } from "@stellar/stellar-sdk";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const patrocinadora = Keypair.random();
process.env.STELLAR_SPONSOR_SECRET = patrocinadora.secret();
const { chargeNetwork } = await import("../src/server/cobros/red.ts");
const { INCLUSION_FEE, getTestAsset } = await import("../src/server/stellar.ts");

const [persona, stand] = [Keypair.random(), Keypair.random()];
const usdc = getTestAsset().asset;
let nodo;

beforeEach(() => {
  nodo = {
    pasos: [],
    /** Por cuenta: { xlm, usdc } en la unidad mínima. usdc null: no lo acepta. */
    cuentas: new Map([[persona.publicKey(), { xlm: 100_000_000_000n, usdc: 200_000_000n }], [stand.publicKey(), { xlm: 20_000_000n, usdc: 0n }], [patrocinadora.publicKey(), { xlm: 100_000_000_000n, usdc: null }]]),
    /** Hasta qué ledger llegó cada nodo que contesta, en orden. Sin nada, todos están al día. */
    ledgers: [],
    /** Lo que contesta al mandar, y al preguntar por lo mandado. Sin nada, la toma y entra. */
    alMandar: { status: "PENDING" },
    alEsperar: { status: "SUCCESS", ledger: 7 },
    transaccion: { status: "NOT_FOUND" },
  };
  globalThis.__rumboLedger = undefined;
  globalThis.__rumboRpc = {
    getLedgerEntries: async (...keys) => {
      const latestLedger = nodo.ledgers.shift() ?? 9;
      nodo.lecturas = [...(nodo.lecturas ?? []), latestLedger];
      const entries = keys.flatMap((key) => {
        const cuenta = nodo.cuentas.get(deQuien(key));
        if (!cuenta) return [];
        if (key.type === "account") return [{ key, val: { type: "account", value: { balance: cuenta.xlm, numSubEntries: cuenta.usdc === null ? 0 : 1, seqNum: 41n } } }];
        return cuenta.usdc === null ? [] : [{ key, val: { type: "trustline", value: { balance: cuenta.usdc } } }];
      });
      return { entries, latestLedger };
    },
    sendTransaction: async (tx) => {
      nodo.pasos.push(["manda", Buffer.from(tx.hash()).toString("hex")]);
      return nodo.alMandar;
    },
    pollTransaction: async () => nodo.alEsperar,
    getTransaction: async (hash) => {
      nodo.pasos.push(["pregunta", hash]);
      return nodo.transaccion;
    },
  };
  globalThis.__rumboHorizon = {
    root: async () => ({ history_latest_ledger_closed_at: new Date(Date.now() - (nodo.atraso ?? 0)).toISOString() }),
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
  // Lo único más que se pide: la cotización de XLM a USDC, y a friendbot cuando a alguien se le acabó.
  globalThis.fetch = async (url) => {
    const { host, searchParams } = new URL(url);
    if (host === "friendbot.stellar.org") {
      const cuenta = nodo.cuentas.get(searchParams.get("addr"));
      nodo.pasos.push(["friendbot", searchParams.get("addr")]);
      if (nodo.friendbot === "caído") return new Response("", { status: 503 });
      cuenta.xlm += 100_000_000_000n;
      return new Response("{}");
    }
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
  assert.deepEqual([tx.source, tx.sequence, tx.fee], [patrocinadora.publicKey(), "42", INCLUSION_FEE], "por entrar ofrece lo mismo que las demás: con la red llena no queda afuera");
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

for (const [que, cambios] of [
  ["el número de secuencia era viejo", { alMandar: { status: "ERROR", errorResult: { result: { type: "txBadSeq" } } } }],
  ["venció esperando lugar", { alEsperar: { status: "NOT_FOUND", latestLedgerCloseTime: Math.floor(Date.now() / 1000) + 600, oldestLedgerCloseTime: 0 } }],
]) {
  test(`si la red no la toma porque ${que}, no se arma otra: la cuenta sigue tomada con esa hasta saber que no entra`, async () => {
    Object.assign(nodo, cambios);
    const { salio, firmada } = await pagar(1000);
    assert.equal(salio, false);
    assert.deepEqual(nodo.pasos, [["toma", firmada.hash], ["manda", firmada.hash]]);
  });
}

test("a un nodo que no vio lo último que se mandó no se le cree: para pagar se espera, y para mostrar un saldo no se dice ninguno", async () => {
  assert.equal((await pagar(1000)).salio, true, "entró en el ledger 7");
  Object.assign(nodo, { pasos: [], lecturas: [], ledgers: [6, 7, 6, 8] });
  assert.equal((await pagar(1000)).salio, true);
  assert.deepEqual(nodo.lecturas, [6, 7, 6, 8], "ni el saldo ni el número de secuencia salen de uno atrasado");
  nodo.ledgers = [6];
  await assert.rejects(chargeNetwork.balance(persona.publicKey()), /todavía no vio/);
  assert.equal(await chargeNetwork.balance(persona.publicKey()), 200_000_000n);
});

test("en la primera compra la misma transacción abre la cuenta, acepta el USDC, lo compra y paga", async () => {
  nodo.cuentas.delete(persona.publicKey());
  const { tx } = await pagar(1300);
  assert.deepEqual(tx.operations.map((op) => op.type), ["createAccount", "changeTrust", "pathPaymentStrictReceive", "payment"]);
  const [nace, acepta, compra, pago] = tx.operations;
  assert.deepEqual([nace.source, nace.destination, nace.startingBalance], [undefined, persona.publicKey(), "100.0000000"], "el XLM con el que nace lo pone el servidor");
  assert.deepEqual([compra.source, compra.destination, compra.destAmount], [persona.publicKey(), persona.publicKey(), "20.0000000"], "y ella compra con eso, para ella misma");
  assert.ok(acepta.line.equals(usdc) && [acepta, pago].every((op) => op.source === persona.publicKey()));
  assert.deepEqual(pasos(), ["toma", "manda"], "sin esperar a friendbot");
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

test("quien ya gastó su XLM, o hace una compra grande, le pide más a friendbot: el servidor pone una sola vez", async () => {
  nodo.cuentas.set(persona.publicKey(), { xlm: 20_000_000n, usdc: 0n });
  const { tx } = await pagar(325);
  assert.deepEqual(tx.operations.map((op) => [op.type, op.source]), [["pathPaymentStrictReceive", persona.publicKey()], ["payment", persona.publicKey()]]);
  assert.deepEqual(pasos(), ["friendbot", "toma", "manda"]);

  nodo.pasos = [];
  nodo.cuentas.set(persona.publicKey(), { xlm: 1_000_000_000n, usdc: 0n });
  assert.equal((await pagar(50_000)).tx.operations[0].destAmount, "500.0000000", "la cuenta más grande que se puede hacer");
  assert.deepEqual(pasos(), ["friendbot", "toma", "manda"]);

  nodo.pasos = [];
  nodo.friendbot = "caído";
  nodo.cuentas.set(persona.publicKey(), { xlm: 20_000_000n, usdc: 0n });
  await assert.rejects(pagar(325), /Friendbot no pudo/);
  assert.deepEqual(pasos(), ["friendbot"], "sin con qué comprar no se arma nada");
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
  nodo.atraso = 5 * minuto;
  assert.deepEqual(await chargeNetwork.outcome(vencido), { state: "pending" }, "Horizon viene atrasado: todavía no vio esa hora, y el pago pudo entrar");
  nodo.horizon = new Error("fetch failed");
  await assert.rejects(chargeNetwork.outcome(vencido), /fetch failed/);
});
