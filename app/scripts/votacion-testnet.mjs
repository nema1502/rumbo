// La votación entera en la red de prueba, con un solo comando y sin pedir ninguna llave:
//
//   node scripts/votacion-testnet.mjs        (o pnpm vote)
//
// Crea un evento con su contrato; se inscriben cuatro personas y entran tres; abre la votación, se anotan, votan y se
// cierra. Usa el mismo código del servidor que las pantallas, y cada transacción sale con su enlace.
//
// En el medio hace cinco trampas, y el contrato tiene que rechazar cada una por su motivo. Dos se mandan de verdad, sin pasar
// por el servidor: cambiar la opción en el camino y votar dos veces. Quedan en la red como transacciones fallidas, y el motivo
// se lee de ahí. Las otras tres solo se le preguntan a la red, que las corta al simularlas: anotarse sin haber entrado, votar
// sin estar en la lista y votar con la votación cerrada. No dejan transacción, y cada una lo dice en su renglón.
//
// Las cuentas nacen acá, las fondea friendbot y se olvidan al terminar. La base es una carpeta temporal que se borra:
// no lee .env.local ni toca data/. Tarda algo más de un minuto y medio. Sale con error si algo no dio lo esperado. La salida
// va en inglés, como la de pnpm demo y pnpm verify.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";
import { APP_DIR } from "./lib/env.mjs";
import { final, patiently } from "./lib/patience.mjs";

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

const { getRpc, fundWithFriendbot, isAlreadyDone, rumboPass } = await import("../src/server/stellar.ts");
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
const { simulateGoodVote, sendRefusedVote } = await import("./lib/refused-vote.mjs");
const { groth16 } = await import("snarkjs");

// Los correos de la inscripción no interesan acá.
globalThis.__rumboMailer = { kind: "none", send: async () => ({ id: null, outcome: "not_configured" }) };

// Cada transacción que entró a un ledger pasa por acá, también si falló: así cada paso muestra las suyas, y no solo las que
// devuelve. Una que venció sin entrar no está en la red, y su enlace no llevaría a nada.
const landed = [];
const asked = new Set();
const rpc = getRpc();
const find = rpc.getTransaction.bind(rpc);
rpc.getTransaction = async (hash) => {
  asked.add(hash);
  const found = await find(hash);
  if (found.status !== "NOT_FOUND" && !landed.includes(hash)) landed.push(hash);
  return found;
};

const segundos = () => `${String(Math.round((Date.now() - T0) / 1000)).padStart(3)} s`;
const titulo = (texto) => console.log(`\n${texto}`);
const enlace = (hash) => console.log(`          ${explorerUrl("testnet", "tx", hash)}`);

/** Los enlaces de lo que entró a la red desde `since`. Por lo que no se confirmó a tiempo se pregunta una vez más. */
async function showLinks(since) {
  await Promise.all([...asked].filter((hash) => !landed.includes(hash)).map((hash) => rpc.getTransaction(hash).catch(() => undefined)));
  asked.clear();
  landed.slice(since).forEach(enlace);
}

/** La red de prueba a veces contesta tarde: se insiste, cada vez con más espera. Lo que dice que no de verdad (`final`) no se repite. */
async function insist(what, work) {
  try {
    return await patiently(what, work, { tries: 4, note: (text) => console.log(`          ${text}`) });
  } catch (error) {
    throw new Error(`${what}: ${error?.message ?? error}`, { cause: error });
  }
}

/** Un paso que tiene que salir bien. Si son varios trabajos van a la vez, y se insiste con cada uno por su lado. */
async function paso(texto, ...works) {
  const since = landed.length;
  const [result] = await Promise.all(
    works.map((work) =>
      insist(texto, async () => {
        const answer = await work();
        if (answer?.ok !== false) return answer;
        const why = [answer.error, answer.detail].filter(Boolean).join(", ");
        throw ["busy", "network"].includes(answer.error) ? new Error(why) : final(why);
      }),
    ),
  );
  console.log(`  [${segundos()}] ${texto}`);
  await showLinks(since);
  return result;
}

const numberOf = (reason) => Object.keys(VOTE_ERRORS).find((n) => VOTE_ERRORS[n] === reason);

/** Una trampa que se manda de verdad: queda en la red como transacción fallida, y de ahí se lee por qué. */
async function sentAndRefused(text, reason, attempt) {
  const since = landed.length;
  await insist(text, () => sendRefusedVote({ ...attempt, reason }));
  console.log(`  [${segundos()}] REFUSED  ${text}`);
  console.log(`          Sent for real. The network says why it failed: ${reason} (#${numberOf(reason)})`);
  await showLinks(since);
}

/** Una que no se manda: se le pregunta a la red, que la corta al simularla. */
async function askedAndRefused(text, reason, ask) {
  await insist(text, async () => {
    const error = await ask().then(() => null, (e) => e);
    const said = voteErrorOf(error);
    // El nodo que contesta puede venir un ledger atrás: si dice otra cosa, también se le vuelve a preguntar.
    if (said !== reason) throw new Error(`it had to say ${reason}, and it says ${said ?? error?.message ?? "yes"}`);
  });
  console.log(`  [${segundos()}] REFUSED  ${text}`);
  console.log(`          Only asked, not sent, so it leaves no transaction. The contract answers: ${reason} (#${numberOf(reason)})`);
}

async function main() {
  const repo = getRepo();
  console.log("Rumbo's secret vote on the Stellar testnet. Everything is new: the accounts, the event and the vote.");

  const nombres = ["Ana", "Beto", "Caro", "Dani"];
  const llaves = nombres.map(() => Keypair.random());
  // Las trampas que se mandan salen de una cuenta que no es de quien vota ni del servidor: así las puede mandar cualquiera.
  const outsider = Keypair.random();
  const accounts = [cuenta, outsider.publicKey(), ...llaves.map((k) => k.publicKey())];
  await paso("Six new accounts, funded by friendbot: the server, four people and an outsider", ...accounts.map((account) => () => fundWithFriendbot(account)));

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
  // Acá nadie más las hace entrar: si al insistir el contrato contesta que ya entró, fue el intento anterior, y lo que llegó tarde
  // fue su confirmación.
  const alreadyIn = (error) => {
    if (!isAlreadyDone(error)) throw error;
  };
  for (const g of [ana, beto, caro]) {
    await paso(`${g.name} walks in: checked in at the door`, () => rumboPass.checkIn(passContract, g.pass.account).catch(alreadyIn));
    g.pass = await repo.updatePass(g.pass.id, { status: "checked_in" });
  }

  titulo("The vote");
  const opciones = ["Quinua Labs", "Jungle Code"];
  const { ballot } = await paso("It opens, with two options and a minimum of three people", () => createBallot(repo, event, { question: "Which project wins the audience award?", options: opciones, minEnrolled: 3 }, 3));
  const inscribir = (g) => enrollInBallot(repo, g.pass, { ballotId: ballot.id, commitment: commitmentOf(g.secrets) });
  for (const g of [ana, beto, caro]) await paso(`${g.name} joins the list to vote`, () => inscribir(g));
  await askedAndRefused("Dani registered but never walked in, and tries to join the list", "NotCheckedIn", () =>
    rumboVote.enroll(ballot.contractId, passContract, dani.pass.account, commitmentOf(dani.secrets), { address: dani.pass.account, signAuthEntry: async (entry) => entry }),
  );

  titulo("The votes. The server sends them from its own accounts, with no signature and nothing about who votes");
  const [wasm, zkey] = ["public/voto/voto.wasm", "public/voto/voto.zkey"].map((path) => new Uint8Array(read(path)));
  const { leaves, root } = await insist("The list of voters", async () => {
    const list = await ballotLeaves(ballot);
    if (list.leaves.length !== 3) throw new Error(`three people joined, and it has ${list.leaves.length}`);
    return list;
  });
  const { pollId } = await insist("The number of the vote", () => rumboVote.info(ballot.contractId));
  const probar = (g, choice, lista = { leaves, root }) => buildVote(groth16, wasm, zkey, { ...g.secrets, ...lista, pollId, choice });
  const comprobar = (vote) => () => rumboVote.check(ballot.contractId, vote);
  // Como al entrar: si al insistir ya votó, fue el intento anterior.
  const cast = (vote) => async () => {
    const answer = await relayVote(ballot, vote);
    return answer.error === "already_voted" ? { ok: true } : answer;
  };

  const voto = await probar(ana, 1);
  const good = await insist("The simulation of a good vote", () => simulateGoodVote(ballot.contractId, voto, outsider));
  const cheat = { contractId: ballot.contractId, good, from: outsider };
  await sentAndRefused("The outsider carries Ana's vote, and changes the option on the way", "InvalidProof", { ...cheat, vote: { ...voto, choice: 0 } });
  await paso("A vote", cast(voto));
  await sentAndRefused("Ana votes again, with another proof and another option", "AlreadyVoted", { ...cheat, vote: await probar(ana, 0) });
  // Dani arma su propia lista con su número adentro: la prueba es buena, pero para una lista que el contrato no conoce.
  const inventada = [...leaves, commitmentOf(dani.secrets)];
  await askedAndRefused("Dani is not on the list, and makes one up that includes them", "UnknownRoot", comprobar(await probar(dani, 0, { leaves: inventada, root: String(treePath(inventada.map(BigInt), 0).root) })));
  const others = [await probar(beto, 1), await probar(caro, 0)];
  await paso("Two more votes, at the same time", ...others.map(cast));
  await paso("It closes", () => closeBallot(event, ballot.id));
  await askedAndRefused("A vote after closing", "Closed", comprobar(voto));

  titulo("The result, read from the contract");
  const estado = await insist("The result", async () => {
    // Si la red no contesta, ballotState da lo último que supo, que es de antes de los dos últimos votos.
    const state = await ballotState(repo, ballot);
    if (state.voted !== 3) throw new Error(`three people voted, and the last answer from the network says ${state.voted}`);
    return state;
  });
  for (const { label, votes } of estado.options) console.log(`  ${label}: ${votes}`);
  console.log(`  ${estado.enrolled} people on the list, ${estado.voted} votes`);
  console.log(`  The vote:    ${estado.explorerUrl}`);
  console.log(`  The passes:  ${explorerUrl("testnet", "contract", passContract)}`);
  if (estado.options.map((o) => o.votes).join() !== "1,2") throw new Error("the count is not the expected one (1 and 2)");
}

let failed = null;
try {
  await main();
  console.log(`\nALL AS EXPECTED: three votes counted and five attempts to cheat refused by the contract, two of them sent for real, in ${segundos().trim()} and ${landed.length} transactions.`);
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
