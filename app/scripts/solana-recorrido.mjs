// El recorrido de Rumbo en Solana devnet, con la capa de src/server/solana y la llave de .env.local
// (SOLANA_SECRET_KEY y SOLANA_RPC_URL): un tipo de credencial gratis (cupo 5, 64 canjes), dos inscripciones, la
// repetida rechazada, una entrada, la repetida rechazada, los canjes 0 y 63, el repetido rechazado, un canje sin
// entrar rechazado, y status, info y attendees. Con --pago, además un tipo pago con una compra en USDC de prueba y
// los saldos del reparto entre quien organiza y la tesorería.
//
// Cada firma sale con su enlace al explorador (devnet) y la transcripción queda en demo/solana-devnet.txt.
// Si la llave del servidor no tiene SOL, lo dice y termina sin error.
//
//   node scripts/solana-recorrido.mjs [--pago] [--salida demo/solana-devnet.txt]
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { APP_DIR, loadEnv } from "./lib/env.mjs";

process.chdir(APP_DIR);
loadEnv();

const args = process.argv.slice(2);
const PAGO = args.includes("--pago");
const salidaIdx = args.indexOf("--salida");
const SALIDA = join(APP_DIR, salidaIdx >= 0 ? args[salidaIdx + 1] : "demo/solana-devnet.txt");

const { Keypair: StellarKeypair } = await import("@stellar/stellar-sdk");
const { LAMPORTS_PER_SOL, PublicKey } = await import("@solana/web3.js");
const { getAssociatedTokenAddressSync } = await import("@solana/spl-token");
const { ContractError } = await import("../src/server/stellar.ts");
const solana = await import("../src/server/solana/index.ts");
const red = await import("../src/server/solana/red.ts");
const pase = await import("../src/server/solana/pase.ts");

const lineas = [];
const log = (texto = "") => {
  console.log(texto);
  lineas.push(texto);
};
const guardar = () => {
  mkdirSync(dirname(SALIDA), { recursive: true });
  writeFileSync(SALIDA, `${lineas.join("\n")}\n`, "utf8");
};
// Si algo falla a mitad de camino, la transcripción queda igual con lo que se llegó a hacer.
process.on("exit", (code) => {
  if (code !== 0) lineas.push(`
El recorrido se cortó (código ${code}).`);
  guardar();
});
const paso = (texto) => log(`\n> ${texto}`);
const tx = (r, extra = "") => log(`  firma ${r.hash}${extra}\n  ${solana.solanaExplorerUrl("tx", r.hash)}`);
const sol = (lamports) => `${(lamports / LAMPORTS_PER_SOL).toFixed(6)} SOL`;
const json = (v) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));

async function rechazada(texto, fn, codigo) {
  paso(texto);
  try {
    const r = await fn();
    throw new Error(`Se esperaba el rechazo ${codigo} y entró: ${r?.hash ?? json(r)}`);
  } catch (e) {
    if (!(e instanceof ContractError) || e.code !== codigo) throw e;
    log(`  rechazada como se esperaba: ${e.message}`);
  }
}

const pass = await solana.getSolanaPass();
const conn = red.getSolanaConnection();
const server = red.serverKeypair().publicKey;
log(`Rumbo en Solana (${red.solanaCluster()}), con programas nativos: System, Memo y SPL Token. ${new Date().toISOString()}`);
log(`RPC: ${red.solanaRpcUrl()}`);
log(`Servidor (paga las comisiones, base de las cuentas derivadas y autoridad del USDC de prueba): ${server.toBase58()}`);
log(`  ${solana.solanaExplorerUrl("address", server.toBase58())}`);

const saldo = await conn.getBalance(server, red.COMMITMENT);
log(`Saldo del servidor: ${sol(saldo)}`);
// Cada marca nueva deja ~0,00089 SOL de mínimo de alquiler; el mint y las cuentas de token, algo más.
const NECESITA = PAGO ? 0.03 * LAMPORTS_PER_SOL : 0.012 * LAMPORTS_PER_SOL;
if (saldo === 0 || saldo < NECESITA) {
  log("");
  log(saldo === 0 ? "La llave del servidor no tiene SOL en devnet: no se manda nada." : `El saldo no alcanza para el recorrido (hace falta cerca de ${sol(NECESITA)}): no se manda nada.`);
  log(`Para fondearla: https://faucet.solana.com (devnet) con la dirección ${server.toBase58()}, o solana airdrop 1 ${server.toBase58()} --url devnet.`);
  guardar();
  log(`\nTranscripción en ${relative(APP_DIR, SALIDA).replaceAll("\\", "/")}`);
  process.exit(0);
}

const a = StellarKeypair.random().publicKey();
const b = StellarKeypair.random().publicKey();

paso("Tipo de credencial gratis: cupo 5, 64 canjes, comisión 250 (2,5 por ciento)");
const tipo = await pass.deploy({ price: 0, capacity: 5, benefits: 64, feeBps: 250, organizer: null });
log(`  registro del tipo ${tipo}\n  ${solana.solanaExplorerUrl("address", tipo)}`);

paso(`Inscripción gratis de A (${a}, en Solana ${solana.toSolanaAddress(a)})`);
const r1 = await pass.register(tipo, a);
tx(r1, `, credencial número ${r1.number}`);
paso(`Inscripción gratis de B (${b})`);
const r2 = await pass.register(tipo, b);
tx(r2, `, credencial número ${r2.number}`);
await rechazada("A se quiere inscribir otra vez", () => pass.register(tipo, a), 2);

paso("Entrada de A por la puerta");
const e1 = await pass.checkIn(tipo, a);
tx(e1, `, llegó en el lugar ${e1.arrival}`);
await rechazada("A quiere entrar otra vez", () => pass.checkIn(tipo, a), 4);

paso("A canjea el beneficio 0");
tx(await pass.redeem(tipo, a, 0));
paso("A canjea el beneficio 63");
tx(await pass.redeem(tipo, a, 63));
await rechazada("A quiere canjear el 63 otra vez", () => pass.redeem(tipo, a, 63), 6);
await rechazada("B quiere canjear el 0 sin haber entrado", () => pass.redeem(tipo, b, 0), 5);

paso("status de A");
log(`  ${json(await pass.status(tipo, a))}`);
paso("status de B");
log(`  ${json(await pass.status(tipo, b))}`);
paso("info del tipo");
log(`  ${json(await pass.info(tipo))}`);
paso("attendees (en orden de llegada)");
log(`  ${json(await pass.attendees(tipo))}`);
paso("Cómo terminó la entrada de A, por su firma");
log(`  ${await pass.outcome(e1.hash)}`);

if (PAGO) {
  const organizer = StellarKeypair.random().publicKey();
  const compradora = StellarKeypair.random();
  paso(`Tipo pago: 10 USDC de prueba, cupo 5, comisión 250, organiza ${organizer}`);
  const pago = await pass.deploy({ price: 10, capacity: 5, benefits: 64, feeBps: 250, organizer });
  log(`  registro del tipo ${pago}\n  ${solana.solanaExplorerUrl("address", pago)}`);
  await rechazada("Inscripción gratis en el tipo pago", () => pass.register(pago, compradora.publicKey()), 9);

  paso(`Compra de ${compradora.publicKey()} (firma con su llave: es la misma ed25519 en Solana)`);
  const c = await pass.buy(pago, compradora.publicKey(), compradora.rawSecretKey());
  tx(c, `, credencial número ${c.number}`);

  const info = await pass.info(pago);
  const mint = new PublicKey(info.asset);
  log(`  USDC de prueba (mint, 6 decimales): ${info.asset}\n  ${solana.solanaExplorerUrl("address", info.asset)}`);
  const saldoToken = async (owner) => {
    try {
      const { value } = await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, new PublicKey(owner), true), red.COMMITMENT);
      return `${value.uiAmountString ?? value.amount} USDC`;
    } catch {
      return "sin cuenta de token";
    }
  };
  paso("Saldos del reparto");
  log(`  quien organiza (${info.organizer}): ${await saldoToken(info.organizer)}`);
  log(`  tesorería (${info.treasury}): ${await saldoToken(info.treasury)}`);
  log(`  quien compró (${solana.toSolanaAddress(compradora.publicKey())}): ${await saldoToken(solana.toSolanaAddress(compradora.publicKey()))}`);
  paso("info del tipo pago");
  log(`  ${json(info)}`);
}

paso("Saldo del servidor al terminar");
log(`  ${sol(await conn.getBalance(server, red.COMMITMENT))}`);
log("\nTodo el recorrido pasó.");
guardar();
log(`Transcripción en ${relative(APP_DIR, SALIDA).replaceAll("\\", "/")}`);
process.exit(0);
