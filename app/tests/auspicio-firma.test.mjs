// Lo que firma el celular de quien auspicia: solo lo que muestra su pantalla. A cada pedido se le cambia el monto, el contrato, la
// función, el destino, la cuenta o la red, y en ninguno se llega a firmar. Lo que sí firma se compara con la interfaz de los contratos.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Address, Asset, Keypair, Operation, StrKey, Transaction, TransactionBuilder, contract, inspectAuthEntry, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { ed25519Verify } from "../src/lib/ed25519.ts";
import { WontSign, askForCall, askForMoney, askForPhone, payloadOf, signRequest, smallestUnits, withSignature } from "../src/lib/sponsor/signing.ts";
import { TESTNET } from "../src/lib/sponsor/types.ts";

const contrato = () => StrKey.encodeContract(randomBytes(32));
const cuenta = () => Keypair.random().publicKey();
const yo = Keypair.random();
const CIRCLE = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const deal = { network: TESTNET, gate: contrato(), pool: contrato(), asset: { code: "USDC", issuer: CIRCLE }, perPerson: "1.5", maxPeople: 5, advance: "2", closesAt: 1_900_000_000 };
const usdc = (asset = deal.asset) => new Asset(asset.code, asset.issuer).contractId(TESTNET);
const celular = randomBytes(32).toString("base64url");
const pantalla = { deal, account: yo.publicKey(), station: 7, phone: { key: celular, counts: true } };
const vale = { nonce: -9_007_199_254_740_993n, validUntil: 6_500_000 };
const plata = { sequence: "27822950000000001", maxTime: "1900000000", payer: cuenta() };
const hora = { key: celular, from: 1_700_000_000, until: deal.closesAt };
const pedidos = () => ({ money: askForMoney(pantalla, plata), station: askForCall("station", pantalla, vale), deposit: askForCall("deposit", pantalla, vale), phone: askForPhone(pantalla, hora, true, vale) });

/** Lo firma, contando cuántas veces se usó la llave. */
async function firma(pedido, shown = pantalla) {
  const veces = [];
  const sign = async (mensaje) => (veces.push(mensaje), new Uint8Array(yo.sign(Buffer.from(mensaje))));
  try {
    return { firmado: await signRequest(pedido, shown, sign), veces };
  } catch (error) {
    return { error, veces };
  }
}
async function seNiega(pedido, porque, shown) {
  const { error, veces } = await firma(pedido, shown);
  assert.ok(error instanceof WontSign, `${porque}: se tenía que negar`);
  assert.equal(veces.length, 0, `${porque}: la llave no se usa`);
  return error.why;
}

test("firma lo que muestra la pantalla, y lo único que sale son 64 bytes", async () => {
  for (const [paso, pedido] of Object.entries(pedidos())) {
    const { firmado, error } = await firma(pedido);
    assert.ifError(error);
    const bytes = Buffer.from(firmado.signature, "base64url");
    assert.deepEqual([firmado.step, bytes.length, Object.keys(firmado)], [paso, 64, paso === "phone" ? ["step", "signature", "key"] : ["step", "signature"]]);
    assert.ok(await ed25519Verify(yo.rawPublicKey(), payloadOf(pedido), bytes));
  }
});

test("lo que autoriza es lo que pide cada contrato, con sus nombres y en su orden", () => {
  const spec = (name) => contract.Spec.fromWasm(readFileSync(`../contracts/wasm/rumbo_${name}.wasm`));
  const [puerta, pozo] = [spec("gate"), spec("pool")];
  const dice = (pedido) => {
    const { function: f, subInvocations } = xdr.SorobanAuthorizationEntry.fromXdr(pedido.entry, "base64").rootInvocation;
    return { contrato: Address.fromScAddress(f.value.contractAddress).toString(), funcion: String(f.value.functionName), args: f.value.args.map((a) => a.toXdr("base64")), adentro: subInvocations };
  };
  const como = (s, fn, args) => s.funcArgsToScVals(fn, args).map((a) => a.toXdr("base64"));
  const { station, deposit, phone } = pedidos();
  assert.deepEqual(dice(station), { contrato: deal.gate, funcion: "open_station", args: como(puerta, "open_station", { admin: yo.publicKey() }), adentro: [] });
  assert.deepEqual(dice(phone).args, como(puerta, "set_key", { station: 7, key: Buffer.from(celular, "base64url"), from: BigInt(hora.from), until: BigInt(hora.until) }));
  const { adentro, ...abre } = dice(deposit);
  assert.deepEqual(abre, { contrato: deal.pool, funcion: "open", args: como(pozo, "open", { sponsor: yo.publicKey(), gate: deal.gate, station: 7, per_person: 15_000_000n, max_people: 5, advance: 20_000_000n }) });
  const [{ function: f, subInvocations }] = adentro;
  assert.deepEqual([adentro.length, subInvocations.length, Address.fromScAddress(f.value.contractAddress).toString(), String(f.value.functionName)], [1, 0, usdc(), "transfer"]);
  assert.deepEqual(f.value.args.map((a) => a.toXdr("base64")), [yo.publicKey(), deal.pool].map((a) => new Address(a).toScVal().toXdr("base64")).concat(nativeToScVal(75_000_000n, { type: "i128" }).toXdr("base64")));
});

test("con la firma puesta es una autorización entera, de esa cuenta y con ese número", async () => {
  const pedido = pedidos().deposit;
  const { firmado } = await firma(pedido);
  const { address, nonce, signatureExpirationLedger, signers, signed } = inspectAuthEntry(withSignature(pedido, Buffer.from(firmado.signature, "base64url")));
  assert.deepEqual([address, nonce, signatureExpirationLedger, signed, signers[0].signatures[0].publicKey], [yo.publicKey(), vale.nonce, vale.validUntil, true, yo.publicKey()]);
});

// ---------- Lo que no firma ----------

test("si el pedido trae otro monto, otro contrato, otro puesto u otra puerta, no firma", async () => {
  const otra = (cambio, shown = {}) => ({ ...pantalla, ...shown, deal: { ...deal, ...cambio } });
  const cambios = {
    "más por persona": otra({ perPerson: "2" }),
    "para más gente": otra({ maxPeople: 50 }),
    "con otro anticipo": otra({ advance: "7.5" }),
    "a otro contrato": otra({ pool: contrato() }),
    "por otra puerta": otra({ gate: contrato() }),
    "con otra moneda": otra({ asset: { code: "USDC", issuer: cuenta() } }),
    "en otro puesto": otra({}, { station: 8 }),
  };
  for (const [porque, trampa] of Object.entries(cambios)) {
    assert.equal(await seNiega(askForCall("deposit", trampa, vale), porque), "changed");
    if (!/puesto|moneda|puerta/.test(porque) && porque !== "a otro contrato" && porque !== "con otro anticipo") assert.equal(await seNiega(askForMoney(trampa, plata), porque), "changed");
  }
  assert.equal(await seNiega(askForCall("station", otra({ gate: contrato() }), vale), "un puesto en otra puerta"), "changed");
  assert.equal(await seNiega(askForPhone(otra({ gate: contrato() }), hora, true, vale), "un celular en otra puerta"), "changed");
});

/** El depósito, con algo cambiado adentro de lo que se autoriza. */
function depositoCon(cambiar) {
  const { deposit } = pedidos();
  const entry = xdr.SorobanAuthorizationEntry.fromXdr(deposit.entry, "base64");
  const call = entry.rootInvocation.function.value;
  const partes = { contrato: call.contractAddress, funcion: String(call.functionName), args: [...call.args], adentro: [...entry.rootInvocation.subInvocations] };
  cambiar(partes);
  const invocacion = (contractAddress, functionName, args, subInvocations) => new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress, functionName, args })), subInvocations });
  const rootInvocation = invocacion(partes.contrato, partes.funcion, partes.args, partes.adentro);
  return { ...deposit, entry: new xdr.SorobanAuthorizationEntry({ credentials: entry.credentials, rootInvocation }).toXdr("base64") };
}
const paga = (a, monto) => new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(usdc()).toScAddress(), functionName: "transfer", args: [new Address(yo.publicKey()).toScVal(), new Address(a).toScVal(), nativeToScVal(monto, { type: "i128" })] })), subInvocations: [] });

test("si adentro del depósito la plata va a otro lado, no firma", async () => {
  const cambios = {
    "a otra cuenta": (p) => (p.adentro = [paga(cuenta(), 75_000_000n)]),
    "otro monto al contrato": (p) => (p.adentro = [paga(deal.pool, 750_000_000n)]),
    "un pago más, colgado": (p) => p.adentro.push(paga(cuenta(), 1n)),
    "sin el pago a la vista": (p) => (p.adentro = []),
    "otra función": (p) => (p.funcion = "cancel"),
    "un argumento de más": (p) => p.args.push(xdr.ScVal.scvU32(1)),
  };
  for (const [porque, cambiar] of Object.entries(cambios)) assert.equal(await seNiega(depositoCon(cambiar), porque), "changed");
  // La misma cosa, sin tocar nada, sí: lo que se niega es el cambio.
  assert.equal((await firma(depositoCon(() => undefined))).error, undefined);
});

/** La transacción del USDC, armada de nuevo con otra cosa. */
function plataCon({ source = yo.publicKey(), ops, maxTime = plata.maxTime }) {
  const builder = new TransactionBuilder({ accountId: () => source, sequenceNumber: () => "1", incrementSequenceNumber() {} }, { fee: "1000", networkPassphrase: TESTNET, timebounds: { minTime: 0, maxTime } });
  for (const op of ops) builder.addOperation(op);
  return { ...pedidos().money, transaction: builder.build().toXdr() };
}

test("si la transacción del USDC trae otro monto, otro destino o algo que saca plata, no firma", async () => {
  const asset = new Asset("USDC", CIRCLE);
  const recibe = (cambio = {}) => Operation.payment({ destination: yo.publicKey(), asset, amount: "7.5", source: plata.payer, ...cambio });
  const linea = Operation.changeTrust({ asset });
  assert.equal((await firma(pedidos().money)).error, undefined);
  const casos = {
    "otro monto": { ops: [linea, recibe({ amount: "5" })] },
    "otro destino": { ops: [linea, recibe({ destination: cuenta() })] },
    "otra moneda": { ops: [linea, recibe({ asset: new Asset("USDC", cuenta()) })] },
    "lo paga esta cuenta": { ops: [linea, Operation.payment({ destination: cuenta(), asset: Asset.native(), amount: "1" })] },
    "saca XLM en el medio": { ops: [linea, Operation.payment({ destination: cuenta(), asset: Asset.native(), amount: "1" }), recibe()] },
    "agrega otra llave": { ops: [Operation.setOptions({ signer: { ed25519PublicKey: cuenta(), weight: 255 } }), linea, recibe()] },
    "se lleva la cuenta": { ops: [linea, recibe(), Operation.accountMerge({ destination: cuenta(), source: yo.publicKey() })] },
    "sin vencimiento": { ops: [linea, recibe()], maxTime: "0" },
  };
  for (const [porque, caso] of Object.entries(casos)) assert.equal(await seNiega(plataCon(caso), porque), "changed");
  assert.equal(await seNiega(plataCon({ source: cuenta(), ops: [linea, recibe()] }), "sale de otra cuenta"), "account");
});

test("si es para otra red o para otra cuenta, no firma", async () => {
  const PRINCIPAL = "Public Global Stellar Network ; September 2015";
  for (const [paso, pedido] of Object.entries(pedidos())) {
    assert.equal(await seNiega({ ...pedido, network: PRINCIPAL }, `${paso}, el pedido es de otra red`), "network");
    assert.equal(await seNiega({ ...pedido, network: PRINCIPAL }, `${paso}, también la pantalla`, { ...pantalla, deal: { ...deal, network: PRINCIPAL } }), "network");
    assert.equal(await seNiega(pedido, `${paso}, de otra cuenta`, { ...pantalla, account: cuenta() }), "account");
  }
  for (const basura of [{ step: "deposit", network: TESTNET, entry: "AAAA" }, { step: "money", network: TESTNET, transaction: "no" }, { step: "deposit", network: TESTNET }]) assert.equal(await seNiega(basura, "no se entiende"), "changed");
});

test("un celular cuenta solo si es el que se tocó: hasta que cierra la puerta, y retirarlo es ahora", async () => {
  const pedir = (term, cuenta = true) => askForPhone(pantalla, term, cuenta, vale);
  const ya = Math.floor(Date.now() / 1000);
  assert.equal(await seNiega(pedir({ ...hora, key: randomBytes(32).toString("base64url") }), "otro celular"), "changed");
  assert.equal(await seNiega(pedir({ ...hora, until: deal.closesAt + 86_400 }), "hasta después del cierre"), "changed");
  assert.equal(await seNiega(pedir({ ...hora, until: ya + 90 }), "pidió que cuente y lo retira"), "changed");
  const retirar = { ...pantalla, phone: { key: celular, counts: false } };
  assert.equal((await firma(pedir({ ...hora, until: ya + 90 }, false), retirar)).error, undefined);
  assert.equal(await seNiega(pedir(hora, false), "pidió retirarlo y sigue contando", retirar), "changed");
  assert.equal(await seNiega(pedir({ ...hora, until: ya + 90 }), "pidió retirarlo y le dan otra cosa", retirar), "changed");
  // Lo que dice el pedido y lo que trae para firmar tienen que ser lo mismo.
  assert.equal(await seNiega({ ...pedir(hora), entry: pedir({ ...hora, from: 1 }).entry }, "otras horas adentro"), "changed");
});

test("los montos se leen exactos, y uno que no se entiende no se firma", () => {
  assert.deepEqual(["1", "1.5", "0.01", "100", "0.0000001"].map(smallestUnits), [10_000_000n, 15_000_000n, 100_000n, 1_000_000_000n, 1n]);
  for (const malo of ["", "-1", "1,5", "1.", "1e3", " 1", "0x1", "1.00000001"]) assert.throws(() => smallestUnits(malo), malo);
  assert.equal(new Transaction(pedidos().money.transaction, TESTNET).operations[1].amount, "7.5000000");
});
