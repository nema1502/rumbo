// La credencial de Rumbo en Solana, con programas nativos (System, Memo y SPL Token). Ver el contrato en index.ts.
//
// Todas las cuentas son derivadas del servidor con createAccountWithSeed:
//   el registro del tipo   seed al azar. Su historia es la historia del tipo.
//   el contador de entrada seed de sha256(registro|door). En los tipos de antes, sus lamports contaban las entradas.
//   los contadores         un mint por tipo para las emitidas y otro para las entradas, con el servidor como única
//                          autoridad: el saldo de su cuenta de token es el conteo. Los lamports no sirven para contar:
//                          cualquiera le puede mandar lamports a cualquier cuenta.
//   las marcas             "pass", "in" y "rd" (1 byte, que solo el servidor puede asignar con allocateWithSeed): si la
//                          cuenta tiene ese byte, eso pasó. Una cuenta que alguien fondeó desde afuera no cuenta. La de
//                          "pass" guarda el número de credencial en sus lamports (mínimo de 1 byte + número).
// Como allocateWithSeed falla si la cuenta ya tiene datos, la red rechaza la segunda inscripción, entrada o canje.
// Cada transacción toca el registro del tipo, así su historia (getSignaturesForAddress) es la historia del tipo.
import { StrKey } from "@stellar/stellar-sdk";
import { Keypair, PublicKey, SendTransactionError, SystemProgram, TransactionInstruction, type AccountInfo, type Signer } from "@solana/web3.js";
import {
  MINT_SIZE,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createCloseAccountInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { ContractError, SubmissionRejected, trackIssuance, type EventInfoOnChain, type PassStatusOnChain, type SubmitHooks, type TxResult } from "../stellar.ts";
import { isSolanaAddress, type SolanaPass, type SolanaTypeSpec } from "./index.ts";
import {
  COMMITMENT,
  SolanaTxError,
  deriveWithSeed,
  errorLogs,
  getSolanaConnection,
  isNetworkError,
  isOutOfFunds,
  isTestCluster,
  lastConfirmedSlot,
  randomSeed,
  rentExempt,
  seedFrom,
  sendInstructions,
  serverKeypair,
  type Sent,
} from "./red.ts";

export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const USDC_SEED = "rumbo-usdc-v1";
export const USDC_DECIMALS = 6;
/** El precio que devuelve info() va en siete decimales, como el USDC de Stellar que espera la app. */
const INFO_DECIMALS = 7;
const MAX_BENEFITS = 1024;

/** Lo que fija el memo de creación del registro de un tipo. */
export interface SolanaTypeConfig {
  price: number;
  capacity: number;
  benefits: number;
  feeBps: number;
  organizer: string | null;
  treasury: string;
  gate: string;
}

export type MarkKind = "pass" | "in" | "rd";

// ---------- Direcciones ----------

/** Una cuenta de Stellar (G..., StrKey ed25519) o de Solana (base58) como PublicKey de Solana: es la misma llave. */
export function toSolanaPublicKey(account: string): PublicKey {
  const id = (account ?? "").trim();
  if (/^G[A-Z2-7]{55}$/.test(id)) {
    if (!StrKey.isValidEd25519PublicKey(id)) throw new ContractError(`La cuenta ${id} no es una dirección de Stellar válida.`, null);
    return new PublicKey(StrKey.decodeEd25519PublicKey(id));
  }
  if (isSolanaAddress(id)) {
    try {
      return new PublicKey(id);
    } catch {
      /* cae al error de abajo */
    }
  }
  throw new ContractError(`La cuenta ${id || "(vacía)"} no es una dirección de Stellar (G...) ni de Solana (base58).`, null);
}

/** La dirección en base58 de una cuenta que la app pasa como G... o ya en base58. */
export function toSolanaAddress(account: string): string {
  return toSolanaPublicKey(account).toBase58();
}

function typeKey(typeAddress: string): PublicKey {
  try {
    return new PublicKey(typeAddress);
  } catch {
    throw new ContractError(`${typeAddress} no es una dirección de Solana.`, 15);
  }
}

/** La marca derivada de una cuenta en un tipo: seed = las primeras 32 letras de base58(sha256(tipo|kind|cuenta|extra)). */
export function markAddress(typeAddress: string, kind: MarkKind, account: string, extra = ""): PublicKey {
  const seed = seedFrom(`${typeAddress}|${kind}|${toSolanaAddress(account)}|${extra}`);
  return deriveWithSeed(serverKeypair().publicKey, seed, SystemProgram.programId);
}

export function doorSeed(typeAddress: string): string {
  return seedFrom(`${typeAddress}|door`);
}

/** El contador de entradas de un tipo. */
export function doorAddress(typeAddress: string): PublicKey {
  return deriveWithSeed(serverKeypair().publicKey, doorSeed(typeAddress), SystemProgram.programId);
}

type CounterKind = "issued" | "door";

function counterSeed(typeAddress: string, kind: CounterKind): string {
  return seedFrom(`${typeAddress}|count|${kind}`);
}

/** Un mint por contador, con el servidor como autoridad: solo el servidor puede acuñar, así que nadie lo infla desde afuera (los lamports sí). */
export function counterMint(typeAddress: string, kind: CounterKind): PublicKey {
  return deriveWithSeed(serverKeypair().publicKey, counterSeed(typeAddress, kind), TOKEN_PROGRAM_ID);
}

/** La cuenta de token del servidor en ese mint: su saldo es el conteo. */
export function counterAta(typeAddress: string, kind: CounterKind): PublicKey {
  return getAssociatedTokenAddressSync(counterMint(typeAddress, kind), serverKeypair().publicKey, true);
}

/** El mint del USDC de prueba: derivado del servidor, con el servidor como autoridad. */
export function usdcMint(): PublicKey {
  return deriveWithSeed(serverKeypair().publicKey, USDC_SEED, TOKEN_PROGRAM_ID);
}

function treasuryKey(): PublicKey {
  const raw = (process.env.SOLANA_TREASURY ?? "").trim();
  return raw ? toSolanaPublicKey(raw) : serverKeypair().publicKey;
}

// ---------- Instrucciones ----------

function memo(text: string): TransactionInstruction {
  return new TransactionInstruction({ programId: MEMO_PROGRAM_ID, keys: [], data: Buffer.from(text, "utf8") });
}

function createMark(seed: string, address: PublicKey, lamports: number, space = 0, owner: PublicKey = SystemProgram.programId): TransactionInstruction {
  const server = serverKeypair().publicKey;
  return SystemProgram.createAccountWithSeed({ fromPubkey: server, newAccountPubkey: address, basePubkey: server, seed, lamports, space, programId: owner });
}

/** Una marca válida tiene 1 byte: allocateWithSeed pide la firma del servidor y falla si ya tiene datos, así que nadie más la puede hacer. */
function isMark(info: AccountInfo<Buffer> | null): info is AccountInfo<Buffer> {
  return info !== null && info.data.length === 1;
}

/**
 * Crea una cuenta derivada aunque alguien le haya mandado lamports antes (createAccountWithSeed fallaría): fondea lo
 * que falta y le asigna el espacio y el dueño con la firma del servidor.
 */
function place(seed: string, address: PublicKey, target: number, prior: number, space: number, owner: PublicKey = SystemProgram.programId): TransactionInstruction[] {
  const server = serverKeypair().publicKey;
  const out: TransactionInstruction[] = [];
  if (target > prior) out.push(SystemProgram.transfer({ fromPubkey: server, toPubkey: address, lamports: target - prior }));
  out.push(SystemProgram.allocate({ accountPubkey: address, basePubkey: server, seed, space, programId: owner }));
  return out;
}

function placeMark(seed: string, address: PublicKey, target: number, prior: AccountInfo<Buffer> | null): TransactionInstruction[] {
  return place(seed, address, target, prior?.lamports ?? 0, 1);
}

function markSeed(typeAddress: string, kind: MarkKind, account: string, extra = ""): string {
  return seedFrom(`${typeAddress}|${kind}|${toSolanaAddress(account)}|${extra}`);
}

function bump(to: PublicKey, lamports: number): TransactionInstruction {
  return SystemProgram.transfer({ fromPubkey: serverKeypair().publicKey, toPubkey: to, lamports });
}

// ---------- Lecturas ----------

/** Lee por lo menos desde el slot de la última transacción confirmada: un nodo atrasado del RPC no da una lectura vieja. */
async function accounts(keys: PublicKey[]): Promise<(AccountInfo<Buffer> | null)[]> {
  const conn = getSolanaConnection();
  const out: (AccountInfo<Buffer> | null)[] = [];
  for (let i = 0; i < keys.length; i += 100) {
    const slice = keys.slice(i, i + 100);
    for (let attempt = 0; ; attempt++) {
      const minContextSlot = lastConfirmedSlot();
      try {
        out.push(...(await conn.getMultipleAccountsInfo(slice, minContextSlot > 0 ? { commitment: COMMITMENT, minContextSlot } : COMMITMENT)));
        break;
      } catch (error) {
        if (attempt >= 3 || !/Minimum context slot/i.test(error instanceof Error ? error.message : String(error))) throw error;
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  return out;
}

/** El saldo de una cuenta de token leído de sus datos (el monto va en los bytes 64 a 72). */
function tokenAmount(info: AccountInfo<Buffer> | null): number {
  return info && info.data.length >= 72 ? Number(info.data.readBigUInt64LE(64)) : 0;
}

/** La historia de una dirección, de la transacción más vieja a la más nueva (solo las que entraron bien). */
async function history(address: PublicKey): Promise<{ signature: string; memo: string | null }[]> {
  const conn = getSolanaConnection();
  const out: { signature: string; memo: string | null; err: unknown }[] = [];
  let before: string | undefined;
  for (;;) {
    const page = await conn.getSignaturesForAddress(address, { before, limit: 1000 }, COMMITMENT);
    out.push(...page);
    if (page.length < 1000) break;
    before = page[page.length - 1]!.signature;
  }
  return out.filter((s) => !s.err).reverse();
}

/** Los memos de una transacción: el campo memo de getSignaturesForAddress ("[largo] texto", unidos por "; "). */
export function parseMemoField(field: string | null | undefined): string[] {
  if (!field) return [];
  return field.split(/; (?=\[\d+\] )/).map((part) => part.replace(/^\[\d+\] /, ""));
}

/** Los memos de una transacción leídos de sus instrucciones (si el RPC no los dio en la historia). */
async function memosOf(signature: string): Promise<string[]> {
  const tx = await getSolanaConnection().getTransaction(signature, { commitment: COMMITMENT, maxSupportedTransactionVersion: 0 });
  if (!tx || tx.meta?.err) return [];
  const message = tx.transaction.message;
  const keys = message.staticAccountKeys;
  return message.compiledInstructions
    .filter((ix) => keys[ix.programIdIndex]?.equals(MEMO_PROGRAM_ID))
    .map((ix) => Buffer.from(ix.data).toString("utf8"));
}

async function memosFor(entry: { signature: string; memo: string | null }): Promise<string[]> {
  const fromField = parseMemoField(entry.memo);
  return fromField.length > 0 ? fromField : memosOf(entry.signature);
}

const configs = new Map<string, SolanaTypeConfig>();

/** La config de un tipo: el memo de la transacción que creó el registro (la más vieja de su historia). No cambia. */
export async function typeConfig(typeAddress: string): Promise<SolanaTypeConfig> {
  const cached = configs.get(typeAddress);
  if (cached) return cached;
  const entries = await history(typeKey(typeAddress));
  for (const entry of entries.slice(0, 3)) {
    for (const text of await memosFor(entry)) {
      if (!text.startsWith("rumbo|type|")) continue;
      const parsed = JSON.parse(text.slice("rumbo|type|".length)) as SolanaTypeConfig;
      configs.set(typeAddress, parsed);
      return parsed;
    }
  }
  throw new ContractError(`${typeAddress} no es un tipo de credencial de Rumbo en Solana.`, 15);
}

// ---------- Errores ----------

/**
 * Lo que la red dijo de una transacción que no entró, en el idioma del contrato: si la marca que se quería crear
 * ya existe, es el error de "ya estaba hecho"; si el servidor no tiene saldo, se dice así; un error de red pasa tal
 * cual; el resto es un ContractError sin código con los logs.
 */
async function explain(error: unknown, mark: PublicKey | null, already: { message: string; code: number } | null): Promise<never> {
  if (error instanceof ContractError) throw error;
  if (mark && already) {
    const [info] = await accounts([mark]).catch(() => [null]);
    if (isMark(info)) throw new ContractError(already.message, already.code);
  }
  if (isNetworkError(error)) throw error;
  const logs = errorLogs(error);
  if (isOutOfFunds(error)) {
    throw new SubmissionRejected(`El servidor de Solana (${serverKeypair().publicKey.toBase58()}) no tiene SOL para la comisión o las cuentas nuevas.`, null, logs?.join("\n") ?? null);
  }
  const message = error instanceof Error ? error.message : String(error);
  // Un error desconocido tras mandar no prueba el rechazo.
  const Failure = error instanceof SolanaTxError || error instanceof SendTransactionError ? SubmissionRejected : ContractError;
  throw new Failure(`Solana rechazó la transacción: ${message}`, null, logs?.join("\n") ?? null);
}

async function send(instructions: TransactionInstruction[], signers: Signer[], hooks: SubmitHooks | undefined, mark: PublicKey | null, already: { message: string; code: number } | null): Promise<Sent> {
  try {
    return await sendInstructions(instructions, signers, hooks);
  } catch (error) {
    return explain(error, mark, already);
  }
}

// ---------- Un candado por tipo (no global) ----------

const typeLocks = new Map<string, Promise<void>>();

/**
 * El número de credencial se lee del contador antes de mandar: dos inscripciones del mismo tipo a la vez sacarían
 * el mismo número. Se ponen en fila por tipo dentro de este proceso; los demás tipos y las entradas y los canjes
 * van en paralelo.
 */
async function withTypeLock<T>(typeAddress: string, fn: () => Promise<T>): Promise<T> {
  const previous = typeLocks.get(typeAddress) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((resolve) => (release = resolve));
  const tail = previous.then(() => mine);
  typeLocks.set(typeAddress, tail);
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (typeLocks.get(typeAddress) === tail) typeLocks.delete(typeAddress);
  }
}

// ---------- Validación de la config ----------

function validateSpec(spec: SolanaTypeSpec): void {
  if (!Number.isFinite(spec.price) || spec.price < 0) throw new ContractError(`Precio inválido: ${spec.price}`, 11);
  if (!Number.isInteger(spec.feeBps) || spec.feeBps < 0 || spec.feeBps > 10_000) throw new ContractError(`Comisión inválida: ${spec.feeBps}`, 12);
  if (!Number.isInteger(spec.capacity) || spec.capacity <= 0) throw new ContractError(`Cupo inválido: ${spec.capacity}`, 13);
  if (!Number.isInteger(spec.benefits) || spec.benefits < 0 || spec.benefits > MAX_BENEFITS) throw new ContractError(`Cantidad de canjes inválida: ${spec.benefits}`, 14);
}

/** Un monto en USDC (número) en unidades con `decimals` decimales, sin pasar por coma flotante al multiplicar. */
export function toUnits(amount: number, decimals: number): bigint {
  const [whole = "0", fraction = ""] = amount.toFixed(Math.max(decimals, 9)).split(".");
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.slice(0, decimals).padEnd(decimals, "0") || "0");
}

// ---------- La implementación ----------

interface IssueOptions {
  hooks: SubmitHooks;
  typeAddress: string;
  account: string;
  config: SolanaTypeConfig;
  memoKind: "pass" | "buy";
  before: TransactionInstruction[];
  signers: Signer[];
}

/** Las instrucciones que crean un contador (con `legacy` ya acuñado, para un tipo creado antes de los contadores). */
async function counterInstructions(typeAddress: string, kind: CounterKind, prior: AccountInfo<Buffer> | null, legacy: number): Promise<TransactionInstruction[]> {
  const server = serverKeypair().publicKey;
  const mint = counterMint(typeAddress, kind);
  const ata = counterAta(typeAddress, kind);
  const ix = [
    ...place(counterSeed(typeAddress, kind), mint, await rentExempt(MINT_SIZE), prior?.lamports ?? 0, MINT_SIZE, TOKEN_PROGRAM_ID),
    createInitializeMint2Instruction(mint, 0, server, null),
    createAssociatedTokenAccountIdempotentInstruction(server, ata, server, mint),
  ];
  if (legacy > 0) ix.push(createMintToInstruction(mint, ata, server, BigInt(legacy)));
  return ix;
}

/** Crea el contador de un tipo de antes, que no lo tiene, arrancando desde lo que dicen hoy sus lamports. */
async function ensureCounter(typeAddress: string, kind: CounterKind, legacy: number): Promise<void> {
  const [info] = await accounts([counterMint(typeAddress, kind)]);
  if (info && info.data.length > 0) return;
  const ix = await counterInstructions(typeAddress, kind, info, Math.max(0, legacy));
  await send([...ix, bump(typeKey(typeAddress), 0)], [serverKeypair()], undefined, null, null);
}

function countUp(typeAddress: string, kind: CounterKind): TransactionInstruction {
  return createMintToInstruction(counterMint(typeAddress, kind), counterAta(typeAddress, kind), serverKeypair().publicKey, 1n);
}

async function precheckIssue(typeAddress: string, account: string, config: SolanaTypeConfig): Promise<{ pass: PublicKey; number: number; passInfo: AccountInfo<Buffer> | null }> {
  const registry = typeKey(typeAddress);
  const pass = markAddress(typeAddress, "pass", account);
  const [regInfo, passInfo, countInfo] = await accounts([registry, pass, counterAta(typeAddress, "issued")]);
  if (!regInfo) throw new ContractError(`El registro ${typeAddress} no existe en Solana.`, 15);
  if (isMark(passInfo)) throw new ContractError(`${account} ya tiene credencial en ${typeAddress}.`, 2);
  let issued = tokenAmount(countInfo);
  if (!countInfo) {
    issued = Math.max(0, regInfo.lamports - (await rentExempt(0)));
    await ensureCounter(typeAddress, "issued", issued);
  }
  if (issued >= config.capacity) throw new ContractError(`No quedan lugares en ${typeAddress} (${issued} de ${config.capacity}).`, 3);
  return { pass, number: issued + 1, passInfo };
}

async function issue(options: IssueOptions): Promise<TxResult & { number: number }> {
  const { typeAddress, account, config, memoKind } = options;
  const { pass, number, passInfo } = await precheckIssue(typeAddress, account, config);
  const instructions = [
    ...options.before,
    ...placeMark(markSeed(typeAddress, "pass", account), pass, (await rentExempt(1)) + number, passInfo),
    bump(typeKey(typeAddress), 1),
    countUp(typeAddress, "issued"),
    memo(`rumbo|${memoKind}|${typeAddress}|${account}|${number}`),
  ];
  const sent = await send(instructions, options.signers, options.hooks, pass, { message: `${account} ya tiene credencial en ${typeAddress}.`, code: 2 });
  return { hash: sent.signature, ledger: sent.slot, returnValue: null, number };
}

let mintReady: string | null = null;

/** Crea e inicializa el mint del USDC de prueba la primera vez que hace falta. */
export async function ensureUsdcMint(): Promise<PublicKey> {
  const mint = usdcMint();
  if (mintReady === mint.toBase58()) return mint;
  const [info] = await accounts([mint]);
  if (!info || info.data.length === 0) {
    const server = serverKeypair();
    const instructions = [
      ...place(USDC_SEED, mint, await rentExempt(MINT_SIZE), info?.lamports ?? 0, MINT_SIZE, TOKEN_PROGRAM_ID),
      createInitializeMint2Instruction(mint, USDC_DECIMALS, server.publicKey, null),
    ];
    try {
      await sendInstructions(instructions, [server]);
    } catch (error) {
      const [again] = await accounts([mint]).catch(() => [null]);
      if (!again || again.data.length === 0) await explain(error, null, null);
    }
  }
  mintReady = mint.toBase58();
  return mint;
}

async function tokenBalance(ata: PublicKey): Promise<bigint> {
  try {
    const { value } = await getSolanaConnection().getTokenAccountBalance(ata, COMMITMENT);
    return BigInt(value.amount);
  } catch {
    return 0n;
  }
}

export function createSolanaPass(): SolanaPass {
  return {
    async deploy(spec) {
      validateSpec(spec);
      const server = serverKeypair();
      const seed = randomSeed();
      const registry = deriveWithSeed(server.publicKey, seed, SystemProgram.programId);
      const typeAddress = registry.toBase58();
      const door = doorAddress(typeAddress);
      const config: SolanaTypeConfig = {
        price: spec.price,
        capacity: spec.capacity,
        benefits: spec.benefits,
        feeBps: spec.feeBps,
        organizer: spec.organizer ? toSolanaAddress(spec.organizer) : null,
        treasury: treasuryKey().toBase58(),
        gate: server.publicKey.toBase58(),
      };
      const rent = await rentExempt(0);
      const instructions = [createMark(seed, registry, rent), createMark(doorSeed(typeAddress), door, rent), memo(`rumbo|type|${JSON.stringify(config)}`)];
      await send(instructions, [server], undefined, null, null);
      // Los contadores, pegados al registro (en otra transacción: juntas no entran en un paquete).
      const counters = [...(await counterInstructions(typeAddress, "issued", null, 0)), ...(await counterInstructions(typeAddress, "door", null, 0))];
      await send([...counters, bump(registry, 0), memo(`rumbo|count|${typeAddress}`)], [server], undefined, null, null);
      configs.set(typeAddress, config);
      return typeAddress;
    },

    async register(typeAddress, attendee, hooks) {
      return trackIssuance((tracked) => withTypeLock(typeAddress, async () => {
        const config = await typeConfig(typeAddress);
        if (config.price > 0) throw new ContractError(`${typeAddress} es pago: la inscripción gratis no corre.`, 9);
        return issue({ hooks: tracked, typeAddress, account: attendee, config, memoKind: "pass", before: [], signers: [serverKeypair()] });
      }), hooks);
    },

    async buy(typeAddress, buyer, buyerSeed, hooks) {
      return trackIssuance((tracked) => withTypeLock(typeAddress, async () => {
        const config = await typeConfig(typeAddress);
        if (!(config.price > 0)) throw new ContractError(`${typeAddress} es gratis: no se compra.`, 10);
        const server = serverKeypair();
        const buyerKey = toSolanaPublicKey(buyer);
        const buyerKeypair = Keypair.fromSeed(Uint8Array.from(buyerSeed));
        if (!buyerKeypair.publicKey.equals(buyerKey)) throw new ContractError(`La semilla no es la de la cuenta ${buyer}.`, 8);
        await precheckIssue(typeAddress, buyer, config);

        const mint = await ensureUsdcMint();
        const treasury = new PublicKey(config.treasury);
        const organizer = config.organizer ? new PublicKey(config.organizer) : treasury;
        const amount = toUnits(config.price, USDC_DECIMALS);
        const fee = (amount * BigInt(config.feeBps)) / 10_000n;
        const toOrganizer = amount - fee;

        const buyerAta = getAssociatedTokenAddressSync(mint, buyerKey, true);
        const owners = [buyerKey, organizer, treasury].filter((key, i, all) => all.findIndex((k) => k.equals(key)) === i);
        const atas = owners.map((owner) => getAssociatedTokenAddressSync(mint, owner, true));
        const existing = await accounts(atas);
        const prep: TransactionInstruction[] = [];
        owners.forEach((owner, i) => {
          if (!existing[i]) prep.push(createAssociatedTokenAccountIdempotentInstruction(server.publicKey, atas[i]!, owner, mint));
        });
        const balance = existing[0] ? await tokenBalance(buyerAta) : 0n;
        if (balance < amount) {
          if (!isTestCluster()) throw new ContractError(`A ${buyer} no le alcanza el USDC para la entrada.`, 10);
          prep.push(createMintToInstruction(mint, buyerAta, server.publicKey, amount - balance));
        }
        if (prep.length > 0) await send(prep, [server], undefined, null, null);

        const organizerAta = getAssociatedTokenAddressSync(mint, organizer, true);
        const treasuryAta = getAssociatedTokenAddressSync(mint, treasury, true);
        const payment: TransactionInstruction[] = [];
        if (organizer.equals(treasury)) {
          payment.push(createTransferCheckedInstruction(buyerAta, mint, treasuryAta, buyerKey, amount, USDC_DECIMALS));
        } else {
          if (toOrganizer > 0n) payment.push(createTransferCheckedInstruction(buyerAta, mint, organizerAta, buyerKey, toOrganizer, USDC_DECIMALS));
          if (fee > 0n) payment.push(createTransferCheckedInstruction(buyerAta, mint, treasuryAta, buyerKey, fee, USDC_DECIMALS));
        }
        // El ATA que el servidor abrió para esta compra queda en cero: se cierra en la misma transacción y el alquiler vuelve al servidor.
        // Solo si lo abrió esta compra y quien compra no recibe parte del pago (si no, no queda en cero y el cierre tumbaría la compra).
        if (!existing[0] && !buyerKey.equals(organizer) && !buyerKey.equals(treasury)) {
          payment.push(createCloseAccountInstruction(buyerAta, server.publicKey, buyerKey));
        }
        return issue({ hooks: tracked, typeAddress, account: buyer, config, memoKind: "buy", before: payment, signers: [server, buyerKeypair] });
      }), hooks);
    },

    async checkIn(typeAddress, attendee, hooks) {
      const registry = typeKey(typeAddress);
      const pass = markAddress(typeAddress, "pass", attendee);
      const entry = markAddress(typeAddress, "in", attendee);
      const door = doorAddress(typeAddress);
      const rent = await rentExempt(0);
      const [regInfo, passInfo, inInfo, doorInfo, countInfo] = await accounts([registry, pass, entry, door, counterAta(typeAddress, "door")]);
      if (!regInfo || !doorInfo) throw new ContractError(`El registro ${typeAddress} no existe en Solana.`, 15);
      if (!isMark(passInfo)) throw new ContractError(`${attendee} no tiene credencial en ${typeAddress}.`, 1);
      if (isMark(inInfo)) throw new ContractError(`${attendee} ya entró.`, 4);
      let count = tokenAmount(countInfo);
      if (!countInfo) {
        count = Math.max(0, doorInfo.lamports - rent);
        await ensureCounter(typeAddress, "door", count);
      }
      const arrival = count + 1;
      const instructions = [
        ...placeMark(markSeed(typeAddress, "in", attendee), entry, await rentExempt(1), inInfo),
        bump(door, 1),
        countUp(typeAddress, "door"),
        bump(registry, 0),
        memo(`rumbo|in|${typeAddress}|${attendee}|${arrival}`),
      ];
      const sent = await send(instructions, [serverKeypair()], hooks, entry, { message: `${attendee} ya entró.`, code: 4 });
      return { hash: sent.signature, ledger: sent.slot, returnValue: null, arrival };
    },

    async redeem(typeAddress, attendee, benefit, hooks) {
      const config = await typeConfig(typeAddress);
      if (!Number.isInteger(benefit) || benefit < 0 || benefit >= config.benefits) throw new ContractError(`El canje ${benefit} no existe en ${typeAddress} (hay ${config.benefits}).`, 7);
      const registry = typeKey(typeAddress);
      const pass = markAddress(typeAddress, "pass", attendee);
      const entry = markAddress(typeAddress, "in", attendee);
      const mark = markAddress(typeAddress, "rd", attendee, String(benefit));
      const [passInfo, inInfo, rdInfo] = await accounts([pass, entry, mark]);
      if (!isMark(passInfo)) throw new ContractError(`${attendee} no tiene credencial en ${typeAddress}.`, 1);
      if (!isMark(inInfo)) throw new ContractError(`${attendee} todavía no entró.`, 5);
      if (isMark(rdInfo)) throw new ContractError(`${attendee} ya canjeó ${benefit}.`, 6);
      const instructions = [
        ...placeMark(markSeed(typeAddress, "rd", attendee, String(benefit)), mark, await rentExempt(1), rdInfo),
        bump(registry, 0),
        memo(`rumbo|rd|${typeAddress}|${attendee}|${benefit}`),
      ];
      const sent = await send(instructions, [serverKeypair()], hooks, mark, { message: `${attendee} ya canjeó ${benefit}.`, code: 6 });
      return { hash: sent.signature, ledger: sent.slot, returnValue: null };
    },

    async status(typeAddress, who) {
      const config = await typeConfig(typeAddress);
      const rent1 = await rentExempt(1);
      const marks = [markAddress(typeAddress, "pass", who), markAddress(typeAddress, "in", who)];
      for (let i = 0; i < config.benefits; i++) marks.push(markAddress(typeAddress, "rd", who, String(i)));
      const [passInfo, inInfo, ...rd] = await accounts(marks);
      const status: PassStatusOnChain = {
        has_pass: isMark(passInfo),
        number: isMark(passInfo) ? Math.max(0, passInfo.lamports - rent1) : 0,
        checked_in: isMark(inInfo),
        redeemed: rd.flatMap((info, i) => (isMark(info) ? [i] : [])),
      };
      return status;
    },

    async attendees(typeAddress) {
      const out: string[] = [];
      for (const entry of await history(typeKey(typeAddress))) {
        for (const text of await memosFor(entry)) {
          const parts = text.split("|");
          if (parts[0] === "rumbo" && parts[1] === "in" && parts[2] === typeAddress && parts[3]) out.push(parts[3]);
        }
      }
      return out;
    },

    async info(typeAddress) {
      const config = await typeConfig(typeAddress);
      const rent = await rentExempt(0);
      const [regInfo, doorInfo, issuedInfo, doorCount] = await accounts([typeKey(typeAddress), doorAddress(typeAddress), counterAta(typeAddress, "issued"), counterAta(typeAddress, "door")]);
      const info: EventInfoOnChain = {
        organizer: config.organizer ?? config.treasury,
        treasury: config.treasury,
        gate: config.gate,
        asset: usdcMint().toBase58(),
        price: toUnits(config.price, INFO_DECIMALS),
        fee_bps: config.feeBps,
        capacity: config.capacity,
        benefits: config.benefits,
        // Un tipo de antes de los contadores todavía no los tiene: se lee como antes, sin crearlos en una lectura.
        issued: issuedInfo ? tokenAmount(issuedInfo) : regInfo ? Math.max(0, regInfo.lamports - rent) : 0,
        checked_in: doorCount ? tokenAmount(doorCount) : doorInfo ? Math.max(0, doorInfo.lamports - rent) : 0,
      };
      return info;
    },

    async outcome(signature) {
      const { value } = await getSolanaConnection().getSignatureStatuses([signature], { searchTransactionHistory: true });
      const s = value[0];
      if (!s) return "missing";
      if (s.err) return "failed";
      return s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized" ? "success" : "missing";
    },
  };
}
