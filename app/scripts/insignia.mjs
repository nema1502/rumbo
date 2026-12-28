// pnpm badge: la insignia de haber estado, entera en la red de prueba, con un solo comando y sin pedir ninguna llave.
//
// Tres personas sacan su credencial y una se queda en su casa. La puerta lee a las otras dos, y un extraño manda a la red la insignia de
// una: es de ella igual. Ella se la lleva a su billetera. Después se mandan de verdad cinco trampas: cada una tiene que fallar, y por su
// motivo. Todo nace en cada corrida y las llaves se olvidan al terminar: no lee ningún .env ni escribe archivos. Sale con error si algo no
// dio lo esperado. La salida va en inglés, como la de pnpm demo.
import { nodeProblem } from "./lib/requirements.mjs";

const HELP = `pnpm badge

A badge for the people the door let in, and for nobody else, on the Stellar testnet.
It creates its own accounts and asks for no keys. It takes about a minute.`;

const options = process.argv.slice(2).filter((option) => option !== "--");
if (options.includes("--help") || options.includes("-h")) {
  console.log(HELP);
  process.exit(0);
}
const problem = options[0] ? `Unknown option: ${options[0]}\n\n${HELP}` : nodeProblem();
if (problem) {
  console.error(problem);
  process.exit(1);
}

const { Address, Asset, Keypair, Operation, xdr } = await import("@stellar/stellar-sdk");
const net = await import("./lib/presence-network.mjs");
const { call, explorer, invoke } = net;

const EVENT = "Sample hackathon";
const startedAt = Date.now();
const elapsed = () => `${String(Math.round((Date.now() - startedAt) / 1000)).padStart(3)} s`;
const title = (text) => console.log(`\n${text}`);
const say = (text) => console.log(`  ${text}`);
const table = [];

/** Un paso que tiene que salir bien. `row`, si va en la tabla del final. */
async function step(text, work, row) {
  const done = await work().catch((error) => {
    throw new Error(`${text}: ${error.message}`, { cause: error });
  });
  console.log(`  [${elapsed()}] ${text}`);
  if (done?.hash) console.log(`          ${explorer("tx", done.hash)}`);
  if (row) table.push([...row, done.hash]);
  return done;
}

function expect(what, got, wanted) {
  if (got !== wanted) throw new Error(`${what}: expected ${wanted} and got ${got}`);
}

const code = { pass: net.loadContract("pass"), badge: net.loadContract("badge") };
const who = Object.fromEntries(["server", "organizer", "stranger", "ana", "beto", "caro", "wallet"].map((name) => [name, Keypair.random()]));
const address = Object.fromEntries(Object.entries(who).map(([name, keypair]) => [name, keypair.publicKey()]));

/** Una llamada que firma la misma cuenta que la manda. Lo que va a fallar no se simula, así que el permiso se escribe a mano. */
function signedBySender(contractCode, id, method, named) {
  const args = contractCode.spec.funcArgsToScVals(method, named);
  const invocation = new xdr.InvokeContractArgs({ contractAddress: new Address(id).toScAddress(), functionName: method, args });
  const auth = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({ function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(invocation), subInvocations: [] }),
  });
  return Operation.invokeContractFunction({ contract: id, function: method, args, auth: [auth] });
}

async function main() {
  console.log("Rumbo: a badge for the people the door let in, and for nobody else. Stellar testnet, test accounts.");
  console.log("Everything is new: the accounts, the event and the badges. Each step prints its transaction.");

  title("1. An event, and three people sign up");
  await net.syncClock();
  await step(`${Object.keys(who).length} accounts funded by friendbot: Rumbo's server, the organizer, a stranger, Ana with her own wallet, Beto and Caro`, () => Promise.all(Object.values(address).map(net.fund)));
  for (const one of Object.values(code)) {
    if (await net.isMissing(one)) await step(`rumbo_${one.name}.wasm was not on the network: uploaded`, () => net.upload(who.server, one));
  }
  const terms = { organizer: address.organizer, treasury: address.server, gate: address.server, asset: Asset.native().contractId(net.PASSPHRASE), price: 0n, fee_bps: 0, capacity: 100, benefits: 0 };
  const pass = await step("The tickets of the event", () => net.deploy(who.organizer, code.pass, terms));
  const badge = await step("Its badges. The contract keeps the address of the tickets, and nobody can change it", () =>
    net.deploy(who.organizer, code.badge, { pass: pass.id, name: EVENT, base: "https://rumbo-eventos.vercel.app/api/insignia/" }),
  );
  const tickets = await Promise.all(["ana", "beto", "caro"].map((name) => invoke(who[name], code.pass, pass.id, "register", { attendee: address[name] })));
  const number = Object.fromEntries(["ana", "beto", "caro"].map((name, i) => [name, Number(tickets[i].value)]));
  say(`[${elapsed()}] Ana, Beto and Caro register: tickets ${number.ana}, ${number.beto} and ${number.caro}`);

  title("2. Two come, and one stays at home");
  const reads = (name) => () => invoke(who.server, code.pass, pass.id, "check_in", { attendee: address[name], by: address.server });
  await step("The door reads Ana", reads("ana"), ["The door reads Ana", "in"]);
  await step("The door reads Caro. Beto never came", reads("caro"));

  title("3. The badge is hers, whoever sends it");
  const claimed = await step("A stranger sends Ana's badge to the network. Nobody signs for her: the contract asks the door", () => invoke(who.stranger, code.badge, badge.id, "claim", { attendee: address.ana }), [
    "Ana gets her badge",
    `number ${number.ana}, the one on her ticket`,
  ]);
  expect("the number of the badge", Number(claimed.value), number.ana);
  const read = (method, args = {}) => net.read(code.badge, badge.id, method, args);
  expect("who has it", await read("owner_of", { token_id: number.ana }), address.ana);
  const taken = await step("Ana takes it to her own wallet. It moves once", () => invoke(who.ana, code.badge, badge.id, "transfer", { from: address.ana, to: address.wallet, token_id: number.ana }), [
    "She takes it to her wallet",
    "moved, for good",
  ]);
  expect("the wallet that has it", await read("owner_of", { token_id: number.ana }), address.wallet);
  const [name, symbol, balance] = await Promise.all([read("name"), read("symbol"), read("balance", { owner: address.wallet })]);
  say(`What a wallet reads (SEP-50): ${name}, ${symbol}, number ${number.ana}, and it holds ${balance}.`);
  expect("the collection", name, EVENT);
  void taken;

  title("4. Five attempts to cheat, sent for real");
  say("The contract has to refuse all five, each one for its own reason.");
  const asks = (attendee) => call(code.badge, badge.id, "claim", { attendee });
  const knows = (account) => call(code.pass, pass.id, "status", { who: account });
  const hers = call(code.badge, badge.id, "badge", { token_id: number.ana });
  const any = call(code.badge, badge.id, "name");
  const attempts = [
    { text: "Beto has a ticket, stayed at home and asks for his badge", row: "A ticket, and nobody at the door", from: who.beto, does: asks(address.beto), twin: [any, knows(address.beto)], reason: "NotCheckedIn (301)" },
    { text: "Rumbo's server asks for one for someone who never signed up", row: "Someone who never signed up", from: who.server, does: asks(address.stranger), twin: [any, knows(address.stranger)], reason: "NotCheckedIn (301)" },
    { text: "Ana asks for a second one, now that the first is in her wallet", row: "A second one", from: who.ana, does: asks(address.ana), twin: [hers, knows(address.ana)], reason: "AlreadyGiven (302)" },
    {
      text: "Ana's wallet passes it on to a stranger who pays for it",
      row: "Sell it",
      from: who.wallet,
      does: signedBySender(code.badge, badge.id, "transfer", { from: address.wallet, to: address.stranger, token_id: number.ana }),
      twin: hers,
      reason: "AlreadyMoved (305)",
    },
    {
      text: "Caro lets a market move all of hers",
      row: "Put them up for sale",
      from: who.caro,
      does: call(code.badge, badge.id, "approve_for_all", { owner: address.caro, operator: address.stranger, live_until_ledger: 0 }),
      twin: any,
      reason: "NotForSale (306)",
    },
  ];
  // Van a la vez, y por eso cada una sale de otra cuenta: dos de la misma se pisarían el número de secuencia.
  const refused = await Promise.all(attempts.map(({ from, does, twin }) => net.sendRefused(from, does, { code: code.badge, twin })));
  for (const [index, { text, row, reason }] of attempts.entries()) {
    const done = refused[index];
    say(`REFUSED  ${text}`);
    say(done.source === "network" ? `         the network says: ${done.reason}` : `         the simulation says: ${done.reason}. The network only says that it failed`);
    say(`         ${explorer("tx", done.hash)}`);
    expect(text, done.reason, reason);
    table.push([row, `refused: ${done.reason}`, done.hash]);
  }

  title("5. What the contract does not stop");
  say("The badge is worth as much as the door. Whoever holds its key, and in the app that is Rumbo's server, can check in someone who did not come.");
  say("That person could have a badge. The check-in stays in public, where anyone can ask about it.");
  say("And Ana could have taken hers to a friend's wallet. It moves once, so the contract does not move it again.");

  const width = Math.max(...table.map(([what]) => what.length));
  const answerWidth = Math.max(...table.map(([, answer]) => answer.length));
  title("Summary. The full links are above");
  for (const [what, answer, hash] of table) say(`${what.padEnd(width)}  ${answer.padEnd(answerWidth)}  ${hash.slice(0, 8)}`);
  console.log(`\n  Badges   ${explorer("contract", badge.id)}`);
  console.log(`  Tickets  ${explorer("contract", pass.id)}`);
  console.log("  To get one with its picture, and take it to your own wallet: https://rumbo-eventos.vercel.app/e/hackaton-de-la-comunidad?lang=en");
}

try {
  await main();
  console.log(`\nALL AS EXPECTED in ${elapsed().trim()}: whoever came has a badge, and five attempts to cheat refused.`);
} catch (error) {
  const cause = net.connectionProblem()?.message;
  console.error(cause ? `\nThe Stellar testnet is not answering: ${cause}\nCheck the connection and https://status.stellar.org, and run it again: every run starts from zero.` : `\nIt did not work. ${error.message}`);
  process.exitCode = 1;
}
