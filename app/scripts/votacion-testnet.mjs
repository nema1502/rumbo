// La votación entera en la red de prueba, con un solo comando y sin pedir ninguna llave:
//
//   node scripts/votacion-testnet.mjs        (o pnpm vote)
//
// Crea un evento con su contrato; se inscriben cuatro personas y entran tres; abre la votación, se anotan, votan y se
// cierra. En el medio prueba lo que no tiene que pasar: anotarse sin haber entrado, votar dos veces, cambiar la opción
// en el camino y votar sin estar en la lista. Usa el mismo código del servidor que las pantallas. Cada transacción sale
// con su enlace; lo que el contrato rechaza se corta antes de mandarse y no deja transacción.
//
// Las cuentas nacen acá, las fondea friendbot y se olvidan al terminar. La base es una carpeta temporal que se borra:
// no lee .env.local ni toca data/. Tarda un minuto y medio. Sale con error si algo no dio lo esperado. La salida va en
// inglés, como la de pnpm demo y pnpm verify.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { APP_DIR } from "./lib/env.mjs";

process.chdir(APP_DIR);
const T0 = Date.now();
const read = (path) => readFileSync(join(APP_DIR, path));

// El entorno de esta corrida, entero y antes de cargar nada del servidor. Una sola cuenta nueva hace de servidor, de
// puerta y de quien organiza; del despliegue de muestra sale solo qué código de contrato usar.
const datos = mkdtempSync(join(tmpdir(), "rumbo-votacion-"));
const servidor = Keypair.random();
const cuenta = servidor.publicKey();
const { wasmHash, asset } = JSON.parse(read("../contracts/rumbo-pass/deploy/testnet.json"));
writeFileSync(join(datos, "despliegue.json"), JSON.stringify({ wasmHash, asset, accounts: { organizer: cuenta, treasury: cuenta, gate: cuenta, sponsor: cuenta }, events: {} }));
for (const name of Object.keys(process.env)) if (/^(RUMBO|STELLAR|SOLANA|POLLAR|NEXT_PUBLIC|DATABASE)_/.test(name)) delete process.env[name];
Object.assign(process.env, { RUMBO_REPO: "sqlite", RUMBO_DATA_DIR: datos, RUMBO_DEPLOY_JSON: join(datos, "despliegue.json"), STELLAR_NETWORK: "testnet", STELLAR_SPONSOR_SECRET: servidor.secret(), STELLAR_SPARE_ACCOUNTS: "0" });

const { getRpc, fundWithFriendbot, rumboPass } = await import("../src/server/stellar.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { closeDb } = await import("../src/server/base/index.ts");
const { explorerUrl } = await import("../src/server/explorador.ts");
const { registerForEvent } = await import("../src/server/evento/inscripcion.ts");
const { createBallot, closeBallot } = await import("../src/server/voto/votacion.ts");
const { enrollInBallot } = await import("../src/server/voto/anotar.ts");
const { relayVote } = await import("../src/server/voto/votar.ts");
const { ballotLeaves, ballotState } = await import("../src/server/voto/lectura.ts");
const { VOTE_ERRORS, rumboVote, voteErrorOf } = await import("../src/server/voto/contrato.ts");
const { buildVote } = await import("../src/lib/voto/prueba.ts");
const { treePath } = await import("../src/lib/voto/arbol.ts");
const { randomNumber } = await import("../src/lib/voto/poseidon.ts");
const { commitmentOf } = await import("../src/lib/voto/secretos.ts");
const { groth16 } = await import("snarkjs");

// Los correos de la inscripción no interesan acá.
globalThis.__rumboMailer = { kind: "none", send: async () => ({ id: null, outcome: "not_configured" }) };

// Todo lo que se manda a la red pasa por acá: así cada paso muestra sus transacciones, y no solo las que devuelve.
const enviadas = [];
const rpc = getRpc();
const mandar = rpc.sendTransaction.bind(rpc);
rpc.sendTransaction = async (tx) => {
  const sent = await mandar(tx);
  if (sent.status !== "TRY_AGAIN_LATER" && !enviadas.includes(sent.hash)) enviadas.push(sent.hash);
  return sent;
};

const segundos = () => `${String(Math.round((Date.now() - T0) / 1000)).padStart(3)} s`;
const titulo = (texto) => console.log(`\n${texto}`);
async function paso(texto, hacer) {
  const antes = enviadas.length;
  const result = await hacer();
  if (result && result.ok === false) throw new Error(`${texto}: ${[result.error, result.detail].filter(Boolean).join(", ")}`);
  console.log(`  [${segundos()}] ${texto}`);
  for (const hash of enviadas.slice(antes)) console.log(`          ${explorerUrl("testnet", "tx", hash)}`);
  return result;
}
/** Algo que el contrato tiene que rechazar, y con ese motivo. Se le pregunta a la red, que lo corta antes de anotarlo. */
async function rechaza(texto, motivo, hacer) {
  const error = await hacer().then(() => null, (e) => e);
  if (voteErrorOf(error) !== motivo) throw new Error(`${texto}: expected ${motivo} and got something else (${error?.message ?? "it was accepted"})`);
  const codigo = Object.keys(VOTE_ERRORS).find((n) => VOTE_ERRORS[n] === motivo);
  console.log(`  [${segundos()}] REFUSED  ${texto}: ${motivo} (#${codigo})`);
}

async function main() {
  const repo = getRepo();
  console.log("Rumbo's secret vote on the Stellar testnet. Everything is new: the accounts, the event and the vote.");

  const nombres = ["Ana", "Beto", "Caro", "Dani"];
  const llaves = nombres.map(() => Keypair.random());
  await paso("Five new accounts, funded by friendbot", () => Promise.all([cuenta, ...llaves.map((k) => k.publicKey())].map(fundWithFriendbot)));

  titulo("The event");
  const { id: eventId } = await repo.createEvent({ slug: "votacion-de-prueba", name: "Test vote", startsAt: new Date().toISOString(), place: "Santa Cruz de la Sierra", organizerName: "The community", capacity: 50 });
  const event = await repo.updateEvent(eventId, { published: true });
  const ticket = await repo.createTicketType({ eventId, name: "Registration", priceUsdc: 0 });
  const gente = {};
  for (const [i, name] of nombres.entries()) {
    const email = `${name.toLowerCase()}@example.com`;
    // La cuenta ya está fondeada, y la entrada es gratis: no hace falta que acepte el USDC de prueba.
    const person = await repo.upsertPerson({ name, email });
    await repo.saveDevAccount({ personId: person.id, publicKey: llaves[i].publicKey(), secretKey: llaves[i].secret(), funded: true });
    const { pass } = await paso(`${name} registers${i === 0 ? " (and the contract for the passes is created)" : ""}`, async () => {
      const result = await registerForEvent({ slug: event.slug, ticketTypeId: ticket.id, name, email, lang: "es" });
      if (result.kind !== "created") throw new Error(`the registration did not go through: ${[result.reason ?? result.kind, result.detail].filter(Boolean).join(", ")}`);
      return result;
    });
    // Los dos secretos nacen con cada persona y no salen de su celular. Acá, de esta variable.
    gente[name] = { name, pass, secrets: { nullifier: String(randomNumber()), trapdoor: String(randomNumber()) } };
  }
  const { ana, beto, caro, dani } = Object.fromEntries(Object.entries(gente).map(([name, g]) => [name.toLowerCase(), g]));
  const passContract = (await repo.getTicketType(ticket.id)).contractId;
  for (const g of [ana, beto, caro]) {
    await paso(`${g.name} walks in: checked in at the door`, () => rumboPass.checkIn(passContract, g.pass.account));
    g.pass = await repo.updatePass(g.pass.id, { status: "checked_in" });
  }

  titulo("The vote");
  const opciones = ["Quinua Labs", "Jungle Code"];
  const { ballot } = await paso("It opens, with two options and a minimum of three people", () => createBallot(repo, event, { question: "Which project wins the audience award?", options: opciones, minEnrolled: 3 }, 3));
  const inscribir = (g) => enrollInBallot(repo, g.pass, { ballotId: ballot.id, commitment: commitmentOf(g.secrets) });
  for (const g of [ana, beto, caro]) await paso(`${g.name} joins the list to vote`, () => inscribir(g));
  await rechaza("Dani registered but never walked in, and tries to join the list", "NotCheckedIn", () =>
    rumboVote.enroll(ballot.contractId, passContract, dani.pass.account, commitmentOf(dani.secrets), { address: dani.pass.account, signAuthEntry: async (entry) => entry }),
  );

  titulo("The votes. The server sends them from its own accounts, with no signature and nothing about who votes");
  const [wasm, zkey] = ["public/voto/voto.wasm", "public/voto/voto.zkey"].map((path) => new Uint8Array(read(path)));
  const { leaves, root } = await ballotLeaves(ballot);
  const { pollId } = await rumboVote.info(ballot.contractId);
  const probar = (g, choice, lista = { leaves, root }) => buildVote(groth16, wasm, zkey, { ...g.secrets, ...lista, pollId, choice });
  const comprobar = (vote) => () => rumboVote.check(ballot.contractId, vote);

  const voto = await probar(ana, 1);
  await rechaza("Ana's vote, with the option changed on the way", "InvalidProof", comprobar({ ...voto, choice: 0 }));
  await paso("A vote", () => relayVote(ballot, voto));
  await rechaza("Ana tries to vote again, with another proof and another option", "AlreadyVoted", comprobar(await probar(ana, 0)));
  // Dani arma su propia lista con su número adentro: la prueba es buena, pero para una lista que el contrato no conoce.
  const inventada = [...leaves, commitmentOf(dani.secrets)];
  await rechaza("Dani is not on the list, and makes one up that includes them", "UnknownRoot", comprobar(await probar(dani, 0, { leaves: inventada, root: String(treePath(inventada.map(BigInt), 0).root) })));
  await paso("Another vote", async () => relayVote(ballot, await probar(beto, 1)));
  await paso("Another vote", async () => relayVote(ballot, await probar(caro, 0)));
  await paso("It closes", () => closeBallot(event, ballot.id));
  await rechaza("A vote after closing", "Closed", comprobar(voto));

  titulo("The result, read from the contract");
  const estado = await ballotState(repo, ballot);
  for (const { label, votes } of estado.options) console.log(`  ${label}: ${votes}`);
  console.log(`  ${estado.enrolled} people on the list, ${estado.voted} votes`);
  console.log(`  The vote:    ${estado.explorerUrl}`);
  console.log(`  The passes:  ${explorerUrl("testnet", "contract", passContract)}`);
  if (estado.options.map((o) => o.votes).join() !== "1,2" || estado.voted !== 3) throw new Error("the count is not the expected one (1 and 2)");
}

let failed = null;
try {
  await main();
  console.log(`\nALL AS EXPECTED: three votes counted and five attempts refused by the contract, in ${segundos().trim()} and ${enviadas.length} transactions.`);
} catch (error) {
  failed = error;
  console.error(`\nIt did not work: ${error.message ?? error}`);
}
await closeDb().catch(() => undefined);
await globalThis.curve_bls12381?.terminate();
try {
  rmSync(datos, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
} catch {
  // En Windows la base puede quedar tomada un momento más: es una carpeta temporal sin nada de nadie.
}
process.exit(failed ? 1 : 0);
