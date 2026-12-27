// La capa de Solana sin red: una Connection de mentira en memoria que interpreta de verdad las transacciones
// firmadas que arma la capa (System: createAccountWithSeed y transfer; Memo; SPL Token: InitializeMint2, MintTo y
// TransferChecked; Associated Token Account), con cuentas, saldos, alquiler mínimo, comisiones e historia.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { Keypair as StellarKeypair } from "@stellar/stellar-sdk";
import { Keypair, PublicKey, SystemInstruction, SystemProgram, Transaction } from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  decodeInitializeMint2Instruction,
  decodeMintToInstruction,
  decodeTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { entornoDePrueba } from "./lib/entorno.mjs";

entornoDePrueba();
const { ContractError } = await import("../src/server/stellar.ts");
const solana = await import("../src/server/solana/index.ts");
const red = await import("../src/server/solana/red.ts");
const pase = await import("../src/server/solana/pase.ts");

red.SOLANA_RETRY_DELAYS_MS.fill(0);

const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const FEE = 5000;
const DEVNET = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const TESTNET = "4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY";
const MAINNET = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
const rentFor = (space) => (128 + space) * 6960;

/** Una red de Solana en memoria. */
function redDeMentira() {
  let accounts = new Map(); // base58 -> { lamports, owner, space, mint?: { decimals, authority, supply }, token?: { mint, owner, amount } }
  const txs = new Map(); // firma -> { slot, memos, keys, message }
  const byAddress = new Map(); // base58 -> [firma] (de la más vieja a la más nueva)
  let slot = 100;
  const fallas = []; // "antes" (no entra) o "despues" (entra y se corta la respuesta)
  const enviadas = [];

  const get = (k) => accounts.get(k.toBase58 ? k.toBase58() : k);
  const info = (a) => {
    if (!a) return null;
    const data = Buffer.alloc(a.space);
    // Una cuenta de token lleva su saldo en los bytes 64 a 72, como en el SPL Token Program.
    if (a.token) data.writeBigUInt64LE(BigInt(a.token.amount), 64);
    return { lamports: a.lamports, owner: new PublicKey(a.owner), data, executable: false, rentEpoch: 0 };
  };

  function aplicar(tx) {
    const state = new Map([...accounts].map(([k, v]) => [k, structuredClone(v)]));
    const signers = new Set(tx.signatures.filter((s) => s.signature).map((s) => s.publicKey.toBase58()));
    const memos = [];
    const debit = (k, lamports) => {
      const a = state.get(k);
      if (!a || a.lamports === 0) throw new Error("Transaction simulation failed: Attempt to debit an account but found no record of a prior credit.");
      if (a.lamports < lamports) throw new Error(`Transaction simulation failed: insufficient lamports ${a.lamports}, need ${lamports}`);
      a.lamports -= lamports;
    };
    const credit = (k, lamports) => {
      const a = state.get(k) ?? { lamports: 0, owner: SystemProgram.programId.toBase58(), space: 0 };
      a.lamports += lamports;
      state.set(k, a);
    };
    debit(tx.feePayer.toBase58(), FEE * tx.signatures.length);
    for (const ix of tx.instructions) {
      const program = ix.programId.toBase58();
      if (program === SystemProgram.programId.toBase58()) {
        const type = SystemInstruction.decodeInstructionType(ix);
        if (type === "CreateWithSeed") {
          const p = SystemInstruction.decodeCreateWithSeed(ix);
          const expected = deriveSync(p.basePubkey, p.seed, p.programId);
          assert.equal(p.newAccountPubkey.toBase58(), expected, "la dirección derivada no coincide con base, seed y dueño");
          assert.ok(p.seed.length <= 32, "seed de más de 32");
          assert.ok(signers.has(p.basePubkey.toBase58()) && signers.has(p.fromPubkey.toBase58()), "base y from firman");
          const k = p.newAccountPubkey.toBase58();
          if ((state.get(k)?.lamports ?? 0) > 0) throw new Error(`Transaction simulation failed: Create Account: account Address { address: ${k}, base: Some(${p.basePubkey.toBase58()}) } already in use`);
          debit(p.fromPubkey.toBase58(), p.lamports);
          state.set(k, { lamports: p.lamports, owner: p.programId.toBase58(), space: p.space });
        } else if (type === "Transfer") {
          const p = SystemInstruction.decodeTransfer(ix);
          assert.ok(signers.has(p.fromPubkey.toBase58()), "quien transfiere firma");
          const lamports = Number(p.lamports);
          if (lamports > 0) debit(p.fromPubkey.toBase58(), lamports);
          credit(p.toPubkey.toBase58(), lamports);
        } else if (type === "AllocateWithSeed") {
          const p = SystemInstruction.decodeAllocateWithSeed(ix);
          assert.equal(p.accountPubkey.toBase58(), deriveSync(p.basePubkey, p.seed, p.programId), "la dirección derivada no coincide con base, seed y dueño");
          assert.ok(signers.has(p.basePubkey.toBase58()), "la base firma");
          const k = p.accountPubkey.toBase58();
          const a = state.get(k) ?? { lamports: 0, owner: SystemProgram.programId.toBase58(), space: 0 };
          if (a.space > 0 || a.owner !== SystemProgram.programId.toBase58()) throw new Error(`Transaction simulation failed: Allocate: account Address { address: ${k}, base: Some(${p.basePubkey.toBase58()}) } already in use`);
          a.space = Number(p.space);
          a.owner = p.programId.toBase58();
          state.set(k, a);
        } else throw new Error(`instrucción de System no esperada: ${type}`);
      } else if (program === MEMO) {
        for (const key of ix.keys) assert.ok(signers.has(key.pubkey.toBase58()), "Memo exige que firmen sus cuentas");
        memos.push(Buffer.from(ix.data).toString("utf8"));
      } else if (program === ASSOCIATED_TOKEN_PROGRAM_ID.toBase58()) {
        const [payer, ata, owner, mint] = ix.keys.map((k) => k.pubkey);
        assert.equal(ata.toBase58(), getAssociatedTokenAddressSync(mint, owner, true).toBase58());
        const existing = state.get(ata.toBase58());
        if (existing?.token) {
          if (ix.data[0] !== 1) throw new Error("ATA ya existe");
        } else {
          assert.ok(state.get(mint.toBase58())?.mint, "el mint existe");
          debit(payer.toBase58(), rentFor(165));
          state.set(ata.toBase58(), { lamports: rentFor(165), owner: TOKEN_PROGRAM_ID.toBase58(), space: 165, token: { mint: mint.toBase58(), owner: owner.toBase58(), amount: "0" } });
        }
      } else if (program === TOKEN_PROGRAM_ID.toBase58()) {
        const tag = ix.data[0];
        if (tag === 20) {
          const d = decodeInitializeMint2Instruction(ix);
          const m = state.get(d.keys.mint.pubkey.toBase58());
          assert.ok(m && m.owner === TOKEN_PROGRAM_ID.toBase58() && m.space === 82 && !m.mint, "mint sin inicializar del Token Program");
          m.mint = { decimals: d.data.decimals, authority: d.data.mintAuthority.toBase58(), supply: "0" };
        } else if (tag === 7) {
          const d = decodeMintToInstruction(ix);
          const m = state.get(d.keys.mint.pubkey.toBase58());
          const dest = state.get(d.keys.destination.pubkey.toBase58());
          assert.ok(signers.has(d.keys.authority.pubkey.toBase58()) && m.mint.authority === d.keys.authority.pubkey.toBase58(), "firma la autoridad del mint");
          assert.equal(dest.token.mint, d.keys.mint.pubkey.toBase58());
          dest.token.amount = String(BigInt(dest.token.amount) + d.data.amount);
          m.mint.supply = String(BigInt(m.mint.supply) + d.data.amount);
        } else if (tag === 12) {
          const d = decodeTransferCheckedInstruction(ix);
          const src = state.get(d.keys.source.pubkey.toBase58());
          const dst = state.get(d.keys.destination.pubkey.toBase58());
          const m = state.get(d.keys.mint.pubkey.toBase58());
          assert.ok(signers.has(d.keys.owner.pubkey.toBase58()) && src.token.owner === d.keys.owner.pubkey.toBase58(), "firma la dueña de la cuenta de origen");
          assert.equal(d.data.decimals, m.mint.decimals);
          if (BigInt(src.token.amount) < d.data.amount) throw new Error("Transaction simulation failed: custom program error: 0x1 (insufficient funds)");
          src.token.amount = String(BigInt(src.token.amount) - d.data.amount);
          dst.token.amount = String(BigInt(dst.token.amount) + d.data.amount);
        } else if (tag === 9) {
          const [account, destination, owner] = ix.keys.map((k) => k.pubkey.toBase58());
          const a = state.get(account);
          assert.ok(signers.has(owner) && a?.token?.owner === owner, "firma la dueña de la cuenta que se cierra");
          if (BigInt(a.token.amount) !== 0n) throw new Error("Transaction simulation failed: custom program error: 0xb (non-native account can only be closed if its balance is zero)");
          credit(destination, a.lamports);
          state.delete(account);
        } else throw new Error(`instrucción de Token no esperada: ${tag}`);
      } else throw new Error(`programa no esperado: ${program}`);
    }
    // Ninguna cuenta puede quedar con saldo por debajo del mínimo de alquiler.
    for (const [k, a] of state) if (a.lamports > 0 && a.lamports < rentFor(a.space)) throw new Error(`Transaction results in an account (${k}) with insufficient funds for rent`);
    return { state, memos };
  }

  const conn = {
    enviadas,
    fallas,
    txs,
    cuenta: (k) => get(k),
    fondear(k, lamports) {
      const key = k.toBase58();
      const a = accounts.get(key) ?? { lamports: 0, owner: SystemProgram.programId.toBase58(), space: 0 };
      a.lamports += lamports;
      accounts.set(key, a);
    },
    async getGenesisHash() { return DEVNET; },
    async getMinimumBalanceForRentExemption(space) {
      return rentFor(space);
    },
    async getAccountInfo(k) {
      return info(get(k));
    },
    async getMultipleAccountsInfo(keys) {
      assert.ok(keys.length <= 100, "getMultipleAccountsInfo admite 100 cuentas");
      return keys.map((k) => info(get(k)));
    },
    async getBalance(k) {
      return get(k)?.lamports ?? 0;
    },
    async getLatestBlockhash() {
      return { blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 1000 };
    },
    async sendRawTransaction(raw) {
      const falla = fallas.shift();
      if (falla === "antes") throw new TypeError("fetch failed");
      const tx = Transaction.from(raw);
      assert.ok(tx.verifySignatures(), "todas las firmas son válidas");
      const { state, memos } = aplicar(tx);
      accounts = state;
      const signature = red.encodeBase58(tx.signature);
      const message = tx.compileMessage();
      slot++;
      txs.set(signature, { slot, memos, message });
      for (const key of message.accountKeys) {
        const list = byAddress.get(key.toBase58()) ?? [];
        list.push(signature);
        byAddress.set(key.toBase58(), list);
      }
      enviadas.push({ signature, memos, instrucciones: tx.instructions.length, firmas: tx.signatures.length, bytes: raw.length });
      if (falla === "despues") throw new TypeError("fetch failed");
      return signature;
    },
    async confirmTransaction({ signature }) {
      const tx = txs.get(signature);
      if (!tx) throw new Error("TransactionExpiredBlockheightExceededError: Signature has expired: block height exceeded.");
      return { context: { slot: tx.slot }, value: { err: null } };
    },
    async getSignatureStatuses(signatures) {
      return { context: { slot }, value: signatures.map((s) => (txs.has(s) ? { slot: txs.get(s).slot, confirmations: null, err: null, confirmationStatus: "confirmed" } : null)) };
    },
    async getSignaturesForAddress(k, { before, limit = 1000 } = {}) {
      const list = [...(byAddress.get(k.toBase58()) ?? [])].reverse();
      const start = before ? list.indexOf(before) + 1 : 0;
      return list.slice(start, start + limit).map((signature) => {
        const tx = txs.get(signature);
        return { signature, slot: tx.slot, err: null, memo: tx.memos.length ? tx.memos.map((m) => `[${Buffer.byteLength(m)}] ${m}`).join("; ") : null, blockTime: null, confirmationStatus: "confirmed" };
      });
    },
    async getTransaction(signature) {
      const tx = txs.get(signature);
      return tx ? { slot: tx.slot, transaction: { message: tx.message, signatures: [signature] }, meta: { err: null } } : null;
    },
    async getTokenAccountBalance(k) {
      const a = get(k);
      if (!a?.token) throw new Error("failed to get token account balance: could not find account");
      return { context: { slot }, value: { amount: a.token.amount, decimals: 6, uiAmount: Number(a.token.amount) / 1e6, uiAmountString: "" } };
    },
  };
  return conn;
}

// La dirección de createAccountWithSeed calculada aparte, para comparar con la que trae la instrucción.
function deriveSync(base, seed, owner) {
  return new PublicKey(createHash("sha256").update(Buffer.concat([base.toBuffer(), Buffer.from(seed), owner.toBuffer()])).digest()).toBase58();
}

async function nuevaRed() {
  const server = Keypair.generate();
  process.env.SOLANA_SECRET_KEY = JSON.stringify(Array.from(server.secretKey));
  delete process.env.SOLANA_TREASURY;
  const conn = redDeMentira();
  conn.fondear(server.publicKey, 10_000_000_000);
  red.setSolanaConnection(conn);
  delete globalThis.__rumboSolanaPass;
  return { conn, server, pass: await solana.getSolanaPass() };
}

const gratis = { price: 0, capacity: 3, benefits: 64, feeBps: 250, organizer: null };
const persona = () => StellarKeypair.random().publicKey();

async function rechaza(promesa, codigo) {
  await assert.rejects(promesa, (e) => {
    assert.ok(e instanceof ContractError, `esperaba ContractError y llegó ${e?.name}: ${e?.message}`);
    assert.equal(e.code, codigo, e.message);
    return true;
  });
}

test("la cuenta G... de Stellar es la misma llave ed25519 en base58", async () => {
  const kp = StellarKeypair.random();
  const sol = Keypair.fromSeed(kp.rawSecretKey());
  assert.equal(solana.toSolanaAddress(kp.publicKey()), sol.publicKey.toBase58());
  assert.equal(solana.toSolanaAddress(sol.publicKey.toBase58()), sol.publicKey.toBase58());
  assert.ok(solana.isSolanaAddress(solana.toSolanaAddress(kp.publicKey())));
  assert.throws(() => solana.toSolanaAddress("CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"), ContractError);
  assert.throws(() => solana.toSolanaAddress("GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB"), ContractError);
});

test("getSolanaPass: rechaza el génesis de mainnet y de redes desconocidas antes de operar", async () => {
  for (const hash of [MAINNET, "otra red"]) {
    const conn = redDeMentira();
    conn.getGenesisHash = async () => hash;
    red.setSolanaConnection(conn);
    await assert.rejects(async () => solana.getSolanaPass(), /Solana.*devnet.*testnet/);
    assert.throws(() => red.getSolanaConnection(), /Solana/);
    assert.deepEqual(conn.enviadas, []);
  }
});

test("getSolanaPass: la red y los enlaces salen del génesis de cada conexión", async () => {
  for (const [hash, cluster] of [[TESTNET, "testnet"], [DEVNET, "devnet"]]) {
    let consultas = 0;
    red.setSolanaConnection({ async getGenesisHash() { consultas++; return hash; } });
    const [a, b] = await Promise.all([solana.getSolanaPass(), solana.getSolanaPass()]);
    assert.equal(a, b);
    assert.equal(consultas, 1);
    assert.equal(solana.solanaExplorerUrl("tx", "abc"), `https://explorer.solana.com/tx/abc?cluster=${cluster}`);
    assert.equal(red.isTestCluster(), true);
  }
});

test("getSolanaPass: comparte cada intento de verificar el génesis y conserva solo el éxito", async () => {
  let consultas = 0;
  const conn = {
    async getGenesisHash() {
      if (++consultas === 1) throw new Error("sin conexión");
      return DEVNET;
    },
  };
  red.setSolanaConnection(conn);
  await Promise.all([
    assert.rejects(solana.getSolanaPass(), /Solana.*génesis/),
    assert.rejects(solana.getSolanaPass(), /Solana.*génesis/),
  ]);
  assert.equal(consultas, 1);
  assert.throws(() => red.getSolanaConnection(), /Solana/);
  const reintento = Promise.all([solana.getSolanaPass(), solana.getSolanaPass()]);
  assert.throws(() => red.getSolanaConnection(), /Solana/);
  const [a, b] = await reintento;
  assert.equal(a, b);
  assert.equal(red.getSolanaConnection(), conn);
  assert.equal(await solana.getSolanaPass(), a);
  assert.equal(consultas, 2);
});

test("el servidor de Solana no arranca en otra red, y en Stellar no se le pregunta nada", async (t) => {
  const register = await arranque(t);
  red.setSolanaConnection({ async getGenesisHash() { return MAINNET; } });
  await assert.rejects(register(), /Solana.*devnet.*testnet/);
  process.env.RUMBO_CHAIN = "stellar";
  await register();
});

test("con el nodo caído o colgado el servidor arranca igual, y no opera hasta comprobar la red", async (t) => {
  const register = await arranque(t);
  const avisos = t.mock.method(console, "warn", () => undefined);
  let contesta = false;
  red.setSolanaConnection({ async getGenesisHash() { if (contesta) return DEVNET; throw new Error("sin conexión"); } });
  await register();
  assert.match(avisos.mock.calls[0].arguments[0], /Solana.*génesis/);
  await assert.rejects(solana.getSolanaPass(), /Solana.*génesis/);
  assert.throws(() => red.getSolanaConnection(), /Solana/);
  contesta = true;
  await solana.getSolanaPass();

  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pregunta = Promise.withResolvers();
  red.setSolanaConnection({ getGenesisHash: () => (pregunta.resolve(), new Promise(() => {})) });
  const listo = register();
  await pregunta.promise;
  t.mock.timers.tick(5000);
  await listo;
  assert.throws(() => red.getSolanaConnection(), /Solana/);
});

/** Lo que corre Next al levantar el servidor, con la cadena en Solana. */
async function arranque(t) {
  const anterior = process.env;
  t.after(() => { process.env = anterior; });
  process.env = { ...anterior, NEXT_RUNTIME: "nodejs", NEXT_PHASE: "phase-production-server", RUMBO_CHAIN: "solana" };
  return (await import("../src/instrumentation.ts")).register;
}

test("getSolanaPass: la de mentira si hay una puesta, la de verdad si no", async () => {
  const falsa = { deploy: async () => "x" };
  globalThis.__rumboSolanaPass = falsa;
  assert.equal(await solana.getSolanaPass(), falsa);
  delete globalThis.__rumboSolanaPass;
  red.setSolanaConnection(redDeMentira());
  assert.equal(typeof (await solana.getSolanaPass()).deploy, "function");
  assert.notEqual(await solana.getSolanaPass(), falsa);
});

test("deploy crea el registro y su contador con el memo de la config, e info la lee de la historia", async () => {
  const { conn, server, pass } = await nuevaRed();
  const organizer = persona();
  const tipo = await pass.deploy({ ...gratis, organizer });
  assert.ok(solana.isSolanaAddress(tipo));
  const reg = conn.cuenta(tipo);
  assert.equal(reg.lamports, rentFor(0));
  assert.equal(reg.space, 0);
  assert.equal(reg.owner, SystemProgram.programId.toBase58());
  assert.equal(conn.cuenta(pase.doorAddress(tipo)).lamports, rentFor(0));
  const [creacion, contadores] = conn.enviadas;
  assert.ok(contadores.bytes <= 1232, `los contadores entran en un paquete (${contadores.bytes} bytes)`);
  assert.equal(creacion.memos.length, 1);
  assert.match(creacion.memos[0], /^rumbo\|type\|\{/);
  const config = JSON.parse(creacion.memos[0].slice("rumbo|type|".length));
  assert.deepEqual(config, { price: 0, capacity: 3, benefits: 64, feeBps: 250, organizer: solana.toSolanaAddress(organizer), treasury: server.publicKey.toBase58(), gate: server.publicKey.toBase58() });

  // Otro proceso (sin la config en memoria) la lee de la cadena: se borra el caché con un tipo nuevo de la misma red.
  const info = await pass.info(tipo);
  assert.deepEqual(info, {
    organizer: solana.toSolanaAddress(organizer),
    treasury: server.publicKey.toBase58(),
    gate: server.publicKey.toBase58(),
    asset: pase.usdcMint().toBase58(),
    price: 0n,
    fee_bps: 250,
    capacity: 3,
    benefits: 64,
    issued: 0,
    checked_in: 0,
  });
  const leida = await pase.typeConfig(tipo);
  assert.equal(leida.capacity, 3);
});

test("info lee la config de la historia aunque el proceso no la tenga en memoria", async () => {
  const { conn, server } = await nuevaRed();
  // El registro lo crea "otro proceso": se arma a mano la misma transacción que manda deploy.
  const seed = red.randomSeed();
  const registry = red.deriveWithSeed(server.publicKey, seed, SystemProgram.programId);
  const tipo = registry.toBase58();
  const config = { price: 2.5, capacity: 10, benefits: 4, feeBps: 100, organizer: null, treasury: server.publicKey.toBase58(), gate: server.publicKey.toBase58() };
  const { TransactionInstruction } = await import("@solana/web3.js");
  const ixs = [
    SystemProgram.createAccountWithSeed({ fromPubkey: server.publicKey, newAccountPubkey: registry, basePubkey: server.publicKey, seed, lamports: rentFor(0), space: 0, programId: SystemProgram.programId }),
    SystemProgram.createAccountWithSeed({ fromPubkey: server.publicKey, newAccountPubkey: pase.doorAddress(tipo), basePubkey: server.publicKey, seed: pase.doorSeed(tipo), lamports: rentFor(0), space: 0, programId: SystemProgram.programId }),
    new TransactionInstruction({ programId: new PublicKey(MEMO), keys: [], data: Buffer.from(`rumbo|type|${JSON.stringify(config)}`) }),
  ];
  await red.sendInstructions(ixs, [server]);
  const info = await (await solana.getSolanaPass()).info(tipo);
  assert.equal(info.price, 25_000_000n, "2,5 USDC en siete decimales");
  assert.equal(info.organizer, server.publicKey.toBase58(), "sin organizer cobra la tesorería");
  assert.equal(info.benefits, 4);
  assert.equal(conn.enviadas.length, 1);
});

test("register: numera, rechaza la repetida, el cupo lleno y el tipo pago", async () => {
  const { conn, pass } = await nuevaRed();
  const tipo = await pass.deploy(gratis);
  const [a, b, c, d] = [persona(), persona(), persona(), persona()];
  const r1 = await pass.register(tipo, a);
  assert.equal(r1.number, 1);
  assert.ok(solana.isSolanaSignature(r1.hash), r1.hash);
  assert.equal(r1.returnValue, null);
  assert.ok(r1.ledger > 0);
  const ultima = conn.enviadas.at(-1);
  assert.deepEqual(ultima.memos, [`rumbo|pass|${tipo}|${a}|1`]);
  assert.equal(conn.cuenta(pase.markAddress(tipo, "pass", a)).lamports, rentFor(1) + 1, "el número queda en los lamports de la marca");
  assert.equal(conn.cuenta(pase.markAddress(tipo, "pass", a)).space, 1, "la marca tiene el byte que solo pone el servidor");
  assert.equal((await pass.register(tipo, b)).number, 2);
  await rechaza(pass.register(tipo, a), 2);
  assert.equal((await pass.register(tipo, c)).number, 3);
  await rechaza(pass.register(tipo, d), 3);
  assert.equal((await pass.info(tipo)).issued, 3);

  const pago = await pass.deploy({ ...gratis, price: 10 });
  await rechaza(pass.register(pago, d), 9);
});

test("register en paralelo del mismo tipo: números distintos, sin repetir", async () => {
  const { pass } = await nuevaRed();
  const tipo = await pass.deploy({ ...gratis, capacity: 10 });
  const numeros = (await Promise.all(Array.from({ length: 6 }, () => pass.register(tipo, persona())))).map((r) => r.number);
  assert.deepEqual([...numeros].sort((x, y) => x - y), [1, 2, 3, 4, 5, 6]);
});

test("cada transacción toca el registro del tipo: su historia es la historia del tipo", async () => {
  const { conn, pass } = await nuevaRed();
  const tipo = await pass.deploy(gratis);
  const a = persona();
  await pass.register(tipo, a);
  await pass.checkIn(tipo, a);
  await pass.redeem(tipo, a, 0);
  const historia = await conn.getSignaturesForAddress(new PublicKey(tipo), {});
  assert.equal(historia.length, 5, "el registro, los contadores, la inscripción, la entrada y el canje");
  assert.deepEqual(new Set(historia.map((h) => h.signature)), new Set(conn.enviadas.map((e) => e.signature)));
});

test("checkIn: sin credencial, repetida y el orden de llegada; con onSubmitted antes de mandar", async () => {
  const { conn, pass } = await nuevaRed();
  const tipo = await pass.deploy(gratis);
  const [a, b, c] = [persona(), persona(), persona()];
  await pass.register(tipo, a);
  await pass.register(tipo, b);
  await rechaza(pass.checkIn(tipo, c), 1);
  const vistos = [];
  const enviadasAntes = conn.enviadas.length;
  const e1 = await pass.checkIn(tipo, b, { onSubmitted: (h) => vistos.push({ h, enviadas: conn.enviadas.length }) });
  assert.equal(e1.arrival, 1);
  assert.deepEqual(vistos, [{ h: e1.hash, enviadas: enviadasAntes }], "la firma llega antes de mandar");
  assert.deepEqual(conn.enviadas.at(-1).memos, [`rumbo|in|${tipo}|${b}|1`]);
  await rechaza(pass.checkIn(tipo, b), 4);
  assert.equal((await pass.checkIn(tipo, a)).arrival, 2);
  assert.equal((await pass.info(tipo)).checked_in, 2);
  assert.equal(await pass.outcome(e1.hash), "success");
  assert.equal(await pass.outcome("1".repeat(88)), "missing");
});

test("redeem: sin entrar, repetido, fuera de rango y sin credencial", async () => {
  const { conn, pass } = await nuevaRed();
  const tipo = await pass.deploy(gratis);
  const [a, b] = [persona(), persona()];
  await pass.register(tipo, a);
  await rechaza(pass.redeem(tipo, a, 0), 5);
  await rechaza(pass.redeem(tipo, b, 0), 1);
  await pass.checkIn(tipo, a);
  await rechaza(pass.redeem(tipo, a, 64), 7);
  await rechaza(pass.redeem(tipo, a, -1), 7);
  await pass.redeem(tipo, a, 0);
  assert.deepEqual(conn.enviadas.at(-1).memos, [`rumbo|rd|${tipo}|${a}|0`]);
  await pass.redeem(tipo, a, 63);
  await rechaza(pass.redeem(tipo, a, 63), 6);
});

test("status: credencial, número, entrada y canjes", async () => {
  const { pass } = await nuevaRed();
  const tipo = await pass.deploy(gratis);
  const [a, b, nadie] = [persona(), persona(), persona()];
  await pass.register(tipo, a);
  await pass.register(tipo, b);
  await pass.checkIn(tipo, b);
  await pass.redeem(tipo, b, 5);
  await pass.redeem(tipo, b, 63);
  await pass.redeem(tipo, b, 0);
  assert.deepEqual(await pass.status(tipo, nadie), { has_pass: false, number: 0, checked_in: false, redeemed: [] });
  assert.deepEqual(await pass.status(tipo, a), { has_pass: true, number: 1, checked_in: false, redeemed: [] });
  assert.deepEqual(await pass.status(tipo, b), { has_pass: true, number: 2, checked_in: true, redeemed: [0, 5, 63] });
  // La misma persona en base58 es la misma credencial.
  assert.equal((await pass.status(tipo, solana.toSolanaAddress(b))).number, 2);
});

test("attendees: en orden de llegada y con la cuenta tal como la pasó la app", async () => {
  const { pass } = await nuevaRed();
  const tipo = await pass.deploy({ ...gratis, capacity: 5 });
  const otro = await pass.deploy({ ...gratis, capacity: 5 });
  const [a, b, c] = [persona(), persona(), persona()];
  for (const x of [a, b, c]) await pass.register(tipo, x);
  await pass.register(otro, a);
  const cBase58 = solana.toSolanaAddress(c);
  await pass.checkIn(tipo, cBase58);
  await pass.checkIn(otro, a);
  await pass.checkIn(tipo, a);
  await pass.redeem(tipo, a, 1);
  await pass.checkIn(tipo, b);
  assert.deepEqual(await pass.attendees(tipo), [cBase58, a, b]);
  assert.deepEqual(await pass.attendees(otro), [a]);
});

test("attendees pagina la historia de a mil", async () => {
  const { conn, pass } = await nuevaRed();
  const tipo = await pass.deploy({ ...gratis, capacity: 1100 });
  const primera = persona();
  await pass.register(tipo, primera);
  await pass.checkIn(tipo, primera);
  const resto = [];
  for (let i = 0; i < 1000; i++) {
    const x = persona();
    resto.push(x);
    await pass.register(tipo, x);
  }
  await pass.checkIn(tipo, resto[999]);
  await pass.checkIn(tipo, resto[0]);
  const original = conn.getSignaturesForAddress;
  let paginas = 0;
  conn.getSignaturesForAddress = async (k, opts) => {
    paginas++;
    return original(k, opts);
  };
  assert.deepEqual(await pass.attendees(tipo), [primera, resto[999], resto[0]]);
  assert.equal(paginas, 2);
  conn.getSignaturesForAddress = original;
});

test("buy: cobra en USDC de prueba y reparte 97,5 y 2,5 en la misma transacción que emite la credencial", async () => {
  const { conn, server, pass } = await nuevaRed();
  const organizerKp = StellarKeypair.random();
  const tesoreria = Keypair.generate();
  process.env.SOLANA_TREASURY = tesoreria.publicKey.toBase58();
  const tipo = await pass.deploy({ price: 100, capacity: 2, benefits: 64, feeBps: 250, organizer: organizerKp.publicKey() });
  const compradora = StellarKeypair.random();
  await rechaza(pass.register(tipo, compradora.publicKey()), 9);

  const r = await pass.buy(tipo, compradora.publicKey(), compradora.rawSecretKey());
  assert.equal(r.number, 1);
  const mint = pase.usdcMint();
  const saldo = async (owner) => BigInt((await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, new PublicKey(solana.toSolanaAddress(owner)), true))).value.amount);
  const ataCompradora = getAssociatedTokenAddressSync(mint, new PublicKey(solana.toSolanaAddress(compradora.publicKey())), true);
  assert.equal(conn.cuenta(ataCompradora), undefined, "le acuñó justo lo que faltaba, lo pagó todo y su cuenta de token se cerró");
  assert.equal(await saldo(organizerKp.publicKey()), 97_500_000n);
  assert.equal(await saldo(tesoreria.publicKey.toBase58()), 2_500_000n);

  const compra = conn.enviadas.at(-1);
  assert.equal(compra.signature, r.hash);
  assert.equal(compra.firmas, 2, "firman el servidor y quien compra");
  assert.deepEqual(compra.memos, [`rumbo|buy|${tipo}|${compradora.publicKey()}|1`]);
  assert.ok(compra.bytes <= 1232, `la transacción entra en un paquete (${compra.bytes} bytes)`);
  assert.equal(conn.cuenta(mint).mint.authority, server.publicKey.toBase58());
  assert.equal(conn.cuenta(mint).mint.decimals, 6);

  const info = await pass.info(tipo);
  assert.equal(info.price, 1_000_000_000n);
  assert.equal(info.asset, mint.toBase58());
  assert.equal(info.treasury, tesoreria.publicKey.toBase58());
  assert.equal(info.issued, 1);
  assert.deepEqual(await pass.status(tipo, compradora.publicKey()), { has_pass: true, number: 1, checked_in: false, redeemed: [] });

  await rechaza(pass.buy(tipo, compradora.publicKey(), compradora.rawSecretKey()), 2);
  const otra = StellarKeypair.random();
  await rechaza(pass.buy(tipo, otra.publicKey(), compradora.rawSecretKey()), 8);
  assert.equal((await pass.buy(tipo, otra.publicKey(), otra.rawSecretKey())).number, 2);
  assert.equal(await saldo(organizerKp.publicKey()), 195_000_000n);
  const tercera = StellarKeypair.random();
  await rechaza(pass.buy(tipo, tercera.publicKey(), tercera.rawSecretKey()), 3);

  const libre = await pass.deploy(gratis);
  await rechaza(pass.buy(libre, tercera.publicKey(), tercera.rawSecretKey()), 10);
  delete process.env.SOLANA_TREASURY;
});

test("reintentos: una inscripción que entró pero cuya respuesta se cortó no se repite ni se informa como repetida", async () => {
  const { conn, pass } = await nuevaRed();
  const tipo = await pass.deploy(gratis);
  const a = persona();
  conn.fallas.push("despues");
  const r = await pass.register(tipo, a);
  assert.equal(r.number, 1);
  assert.equal(conn.enviadas.filter((e) => e.memos[0]?.startsWith("rumbo|pass|")).length, 1);
  assert.equal(conn.cuenta(tipo).lamports, rentFor(0) + 1, "el contador subió una sola vez");

  // Una que no entró se reintenta con blockhash nuevo.
  const b = persona();
  conn.fallas.push("antes", "antes");
  const firmas = [];
  const e = await pass.checkIn(tipo, a, { onSubmitted: (h) => firmas.push(h) });
  assert.equal(e.arrival, 1);
  assert.equal(firmas.length, 3, "una firma por intento");
  assert.equal(firmas.at(-1), e.hash);
  await pass.register(tipo, b);

  // Con la red caída en los cuatro intentos, el error de red pasa tal cual.
  conn.fallas.push("antes", "antes", "antes", "antes");
  await assert.rejects(pass.checkIn(tipo, b), (err) => err instanceof TypeError && /fetch failed/.test(err.message));
  conn.fallas.length = 0;
});

test("lamports de afuera: no traban el cupo, la inscripción, la entrada ni el canje", async () => {
  const { conn, pass } = await nuevaRed();
  const tipo = await pass.deploy(gratis);
  const [a, b] = [persona(), persona()];
  // Alguien llena el registro y la puerta con lamports, y fondea las marcas de otras personas.
  conn.fondear(new PublicKey(tipo), 5000);
  conn.fondear(pase.doorAddress(tipo), 5000);
  conn.fondear(pase.markAddress(tipo, "pass", b), rentFor(0));
  assert.deepEqual(await pass.status(tipo, b), { has_pass: false, number: 0, checked_in: false, redeemed: [] });
  assert.equal((await pass.register(tipo, a)).number, 1);
  assert.equal((await pass.register(tipo, b)).number, 2, "la marca fondeada desde afuera no cuenta como credencial");
  conn.fondear(pase.markAddress(tipo, "in", a), rentFor(0));
  conn.fondear(pase.markAddress(tipo, "rd", a, "0"), rentFor(0));
  assert.equal((await pass.status(tipo, a)).checked_in, false);
  assert.equal((await pass.checkIn(tipo, a)).arrival, 1);
  await pass.redeem(tipo, a, 0);
  await rechaza(pass.redeem(tipo, a, 0), 6);
  await rechaza(pass.checkIn(tipo, a), 4);
  const info = await pass.info(tipo);
  assert.equal(info.issued, 2);
  assert.equal(info.checked_in, 1);
  assert.deepEqual(await pass.status(tipo, a), { has_pass: true, number: 1, checked_in: true, redeemed: [0] });
});

test("un tipo de antes de los contadores los crea desde sus lamports y sigue numerando", async () => {
  const { conn, server } = await nuevaRed();
  const seed = red.randomSeed();
  const registry = red.deriveWithSeed(server.publicKey, seed, SystemProgram.programId);
  const tipo = registry.toBase58();
  const config = { price: 0, capacity: 5, benefits: 4, feeBps: 0, organizer: null, treasury: server.publicKey.toBase58(), gate: server.publicKey.toBase58() };
  const { TransactionInstruction } = await import("@solana/web3.js");
  await red.sendInstructions([
    SystemProgram.createAccountWithSeed({ fromPubkey: server.publicKey, newAccountPubkey: registry, basePubkey: server.publicKey, seed, lamports: rentFor(0) + 2, space: 0, programId: SystemProgram.programId }),
    SystemProgram.createAccountWithSeed({ fromPubkey: server.publicKey, newAccountPubkey: pase.doorAddress(tipo), basePubkey: server.publicKey, seed: pase.doorSeed(tipo), lamports: rentFor(0), space: 0, programId: SystemProgram.programId }),
    new TransactionInstruction({ programId: new PublicKey(MEMO), keys: [], data: Buffer.from(`rumbo|type|${JSON.stringify(config)}`) }),
  ], [server]);
  const pass = await solana.getSolanaPass();
  assert.equal((await pass.info(tipo)).issued, 2, "sin contador se lee de los lamports, sin mandar nada");
  assert.equal(conn.enviadas.length, 1);
  assert.equal((await pass.register(tipo, persona())).number, 3);
  assert.equal((await pass.info(tipo)).issued, 3);
});

test("sin SOL en el servidor: un ContractError que lo dice", async () => {
  const { conn, server, pass } = await nuevaRed();
  conn.cuenta(server.publicKey).lamports = 0;
  await assert.rejects(pass.deploy(gratis), (e) => e instanceof ContractError && /no tiene SOL/.test(e.message));
});

test("deploy valida la config con los códigos del contrato", async () => {
  const { pass } = await nuevaRed();
  await rechaza(pass.deploy({ ...gratis, price: -1 }), 11);
  await rechaza(pass.deploy({ ...gratis, feeBps: 10_001 }), 12);
  await rechaza(pass.deploy({ ...gratis, capacity: 0 }), 13);
  await rechaza(pass.deploy({ ...gratis, benefits: -1 }), 14);
  await rechaza(pass.info(Keypair.generate().publicKey.toBase58()), 15);
});
