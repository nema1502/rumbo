// In English: what a sponsor signs with their own key, built from what their screen shows. The phone builds each request again,
// compares it with the one that came, and signs only its own. The server uses the same file to build them and to check the answer.
//
// Lo que firma quien auspicia con su propia llave: el celular lo arma de nuevo con lo que muestra en pantalla, lo compara con lo que
// vino y firma solo lo suyo. Del pedido toma dos cosas, el número de un solo uso y hasta cuándo vale. El servidor usa este mismo
// archivo para armar cada pedido y para comprobar la firma que vuelve, que son 64 bytes: nunca firma ni recibe otra cosa.
//
// Es lo único de estas páginas que carga la librería de Stellar (127 KB comprimida): se importa recién cuando hay algo para firmar.
import { Account, Address, Asset, Operation, StrKey, Transaction, TransactionBuilder, buildAuthorizationEntryPreimage, hash, nativeToScVal, xdr } from "@stellar/stellar-sdk";
import { base64urlToBytes, bytesToBase64url } from "../qr-codec.ts";
import { TESTNET, type Deal, type KeyTerm, type SignRequest, type Signed } from "./types.ts";

/** El celular no firma: lo que vino no es lo que muestra su pantalla. */
export class WontSign extends Error {
  /** network: es de otra red. account: es para otra cuenta. changed: dice otra cosa. */
  readonly why: "network" | "account" | "changed";
  constructor(why: WontSign["why"]) {
    super(`Lo que vino para firmar no es lo que muestra la pantalla (${why})`);
    this.name = "WontSign";
    this.why = why;
  }
}

/** Lo que la pantalla sabe al firmar. */
export interface Shown {
  deal: Deal;
  /** La cuenta de este celular, `G...`. */
  account: string;
  /** Su puesto. Null hasta que se abre. */
  station: number | null;
  /** El celular que se tocó, y si es para que cuente o para que deje de contar. */
  phone?: { key: string; counts: boolean };
}

/** Retirar un celular es que deje de contar ahora. Más de una hora es otra cosa: el margen es por si este reloj anda corrido. */
const RETIRE_SECONDS = 3600;

/** Lo que se ofrece por cada operación, en stroops. La red cobra lo que haga falta, no más. */
const FEE = "1000";

const address = (value: string) => new Address(value).toScVal();
const u32 = (value: number) => nativeToScVal(value, { type: "u32" });
const u64 = (value: number) => nativeToScVal(value, { type: "u64" });
const i128 = (value: bigint) => nativeToScVal(value, { type: "i128" });

/** "1.5" son 15000000: USDC tiene siete decimales en Stellar. */
export function smallestUnits(amount: string): bigint {
  const [, whole, fraction = ""] = /^(\d{1,9})(?:\.(\d{1,7}))?$/.exec(amount) ?? [];
  if (whole === undefined) throw new Error("El monto no tiene la forma esperada");
  return BigInt(whole) * 10_000_000n + BigInt(fraction.padEnd(7, "0"));
}

const assetOf = ({ asset }: Deal) => new Asset(asset.code, asset.issuer);

/** Todo lo que se deposita: lo de cada persona por la cantidad más grande de personas. */
export const totalOf = ({ perPerson, maxPeople }: Pick<Deal, "perPerson" | "maxPeople">): bigint => smallestUnits(perPerson) * BigInt(maxPeople);

const call = (contract: string, fn: string, args: xdr.ScVal[], inside: xdr.SorobanAuthorizedInvocation[] = []) =>
  new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress: new Address(contract).toScAddress(), functionName: fn, args })),
    subInvocations: inside,
  });

type Own = Pick<Shown, "deal" | "account" | "station">;

function numberOf({ station }: Own): xdr.ScVal {
  if (station === null) throw new Error("Todavía no hay puesto");
  return u32(station);
}

/** Lo que se le autoriza a cada contrato, con los datos de la pantalla. */
const invocations = {
  station: ({ deal, account }: Own) => call(deal.gate, "open_station", [address(account)]),
  phone: (own: Own, { key, from, until }: KeyTerm) => call(own.deal.gate, "set_key", [numberOf(own), xdr.ScVal.scvBytes(base64urlToBytes(key)), u64(from), u64(until)]),
  deposit(own: Own) {
    const { deal, account } = own;
    const args = [address(account), address(deal.gate), numberOf(own), i128(smallestUnits(deal.perPerson)), u32(deal.maxPeople), i128(smallestUnits(deal.advance))];
    return call(deal.pool, "open", args, [call(assetOf(deal).contractId(deal.network), "transfer", [address(account), address(deal.pool), i128(totalOf(deal))])]);
  },
};

/** Lo único que una autorización toma del servidor: su número, que la red acepta una sola vez, y hasta qué ledger vale. */
export interface Once {
  nonce: bigint;
  validUntil: number;
}

/** Una autorización de esa cuenta. Sin firma, lo que se da a firmar; con ella, lo que se manda. */
function entryOf(account: string, rootInvocation: xdr.SorobanAuthorizedInvocation, { nonce, validUntil }: Once, signature = xdr.ScVal.scvVoid() as xdr.ScVal): xdr.SorobanAuthorizationEntry {
  const own = new xdr.SorobanAddressCredentials({ address: new Address(account).toScAddress(), nonce, signatureExpirationLedger: validUntil, signature });
  return new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsAddressV2(own), rootInvocation });
}

/** Lo que la transacción del USDC toma del servidor: su número, hasta qué hora vale y quién lo manda. */
export interface MoneyOnce {
  sequence: string;
  /** En segundos. */
  maxTime: string;
  payer: string;
}

/**
 * La transacción con la que la cuenta acepta USDC y lo recibe. Sale de la propia cuenta, que paga la comisión con el XLM que le dejó
 * el servidor al crearla. El USDC lo manda `payer`, que firma aparte.
 */
function moneyTransaction({ deal, account }: Own, once: MoneyOnce): Transaction {
  const asset = assetOf(deal);
  const total = totalOf(deal);
  const amount = `${total / 10_000_000n}.${String(total % 10_000_000n).padStart(7, "0")}`;
  return new TransactionBuilder(new Account(account, (BigInt(once.sequence) - 1n).toString()), { fee: FEE, networkPassphrase: deal.network, timebounds: { minTime: 0, maxTime: once.maxTime } })
    .addOperation(Operation.changeTrust({ asset }))
    .addOperation(Operation.payment({ destination: account, asset, amount, source: once.payer }))
    .build();
}

// ---------- Lo que arma el servidor ----------

/** El pedido de firmar que la cuenta acepta y recibe el USDC. */
export const askForMoney = (own: Own, once: MoneyOnce): Extract<SignRequest, { step: "money" }> => ({
  step: "money",
  network: own.deal.network,
  transaction: moneyTransaction(own, once).toXdr(),
});

/** El pedido de firmar que se abre el puesto, o que se pone la plata. */
export const askForCall = (step: "station" | "deposit", own: Own, once: Once): Extract<SignRequest, { step: "station" | "deposit" }> => ({
  step,
  network: own.deal.network,
  entry: entryOf(own.account, invocations[step](own), once).toXdr("base64"),
});

/** El pedido de firmar que un celular cuenta desde y hasta esa hora. `counts`: si es para que cuente, o para que deje de contar. */
export const askForPhone = (own: Own, term: KeyTerm, counts: boolean, once: Once): Extract<SignRequest, { step: "phone" }> => ({
  step: "phone",
  network: own.deal.network,
  entry: entryOf(own.account, invocations.phone(own, term), once).toXdr("base64"),
  term,
  counts,
});

/** Lo que tomó del servidor un pedido de USDC, y de qué cuenta es. */
export function moneyOnceOf({ transaction, network }: { transaction: string; network: string }): MoneyOnce & { account: string } {
  const { source, sequence, timeBounds, operations } = new Transaction(transaction, network);
  return { account: source, sequence, maxTime: timeBounds?.maxTime ?? "0", payer: operations.at(-1)?.source ?? source };
}

const readEntry = (request: { entry: string }) => xdr.SorobanAuthorizationEntry.fromXdr(request.entry, "base64");

function credentialsOf({ credentials }: xdr.SorobanAuthorizationEntry): Once & { account: string } {
  if (credentials.type !== "sorobanCredentialsAddressV2") throw new WontSign("changed");
  const { address: who, nonce, signatureExpirationLedger } = credentials.value;
  return { account: Address.fromScAddress(who).toString(), nonce, validUntil: signatureExpirationLedger };
}

/** El número de un solo uso de un pedido, y hasta qué ledger vale. */
export function onceOf(request: { entry: string }): Once {
  const { nonce, validUntil } = credentialsOf(readEntry(request));
  return { nonce, validUntil };
}

/** Los 32 bytes que se firman por un pedido. */
export function payloadOf(request: SignRequest): Uint8Array {
  if (request.step === "money") return new Transaction(request.transaction, request.network).hash();
  const entry = readEntry(request);
  return hash(buildAuthorizationEntryPreimage(entry, credentialsOf(entry).validUntil, request.network).toXdr());
}

/** La autorización con la firma puesta, como la espera la red. */
export function withSignature(request: { entry: string }, signature: Uint8Array): xdr.SorobanAuthorizationEntry {
  const entry = readEntry(request);
  const { account, ...once } = credentialsOf(entry);
  const field = (name: string, value: Uint8Array) => new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val: xdr.ScVal.scvBytes(value) });
  return entryOf(account, entry.rootInvocation, once, xdr.ScVal.scvVec([xdr.ScVal.scvMap([field("public_key", StrKey.decodeEd25519PublicKey(account)), field("signature", signature)])]));
}

// ---------- Lo que hace el celular ----------

/** El mismo pedido, armado acá con lo que se ve en la pantalla. */
function ownVersion(request: SignRequest, shown: Shown): SignRequest {
  if (request.step === "money") {
    const { account, ...once } = moneyOnceOf(request);
    if (account !== shown.account) throw new WontSign("account");
    // El USDC lo pone el servidor y no esta cuenta, y una transacción sin vencimiento valdría para siempre.
    if (once.payer === account || once.maxTime === "0") throw new WontSign("changed");
    return askForMoney(shown, once);
  }
  const { account, ...once } = credentialsOf(readEntry(request));
  if (account !== shown.account) throw new WontSign("account");
  if (request.step !== "phone") return askForCall(request.step, shown, once);
  const { key, from, until } = request.term;
  const { phone, deal } = shown;
  // Las horas las dice el servidor, y tienen que decir lo que se tocó: contar hasta que cierre la puerta, o dejar de contar ahora.
  const isWhatWasTouched = phone?.key === key && phone.counts === request.counts && (phone.counts ? until === deal.closesAt && from < until : until < Date.now() / 1000 + RETIRE_SECONDS);
  if (!isWhatWasTouched) throw new WontSign("changed");
  return askForPhone(shown, { key, from, until }, request.counts, once);
}

/**
 * Firma un pedido si es exactamente lo que muestra la pantalla: el contrato, la función, los montos, el puesto, el destino y la red.
 * Lo que se firma es lo que armó el celular, nunca lo que vino. Lanza WontSign si no es eso.
 */
export async function signRequest(request: SignRequest, shown: Shown, sign: (message: Uint8Array) => Promise<Uint8Array>): Promise<Signed> {
  if (request.network !== TESTNET || shown.deal.network !== TESTNET) throw new WontSign("network");
  let own: SignRequest;
  try {
    own = ownVersion(request, shown);
  } catch (error) {
    // Lo que no se entiende tampoco se firma.
    throw error instanceof WontSign ? error : new WontSign("changed");
  }
  const bytes = (r: SignRequest) => (r.step === "money" ? r.transaction : r.entry);
  if (bytes(own) !== bytes(request)) throw new WontSign("changed");
  return { step: request.step, signature: bytesToBase64url(await sign(payloadOf(own))), ...(request.step === "phone" ? { key: request.term.key } : {}) };
}
