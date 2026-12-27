// pnpm presence: el pozo de auspicio entero en la red de prueba, con un solo comando y sin pedir ninguna llave.
//
//   pnpm presence                 espera a que cierre el evento y devuelve lo que sobró
//   pnpm presence --fast          no espera: quien organiza cierra antes
//   pnpm presence --test-usdc     con un USDC propio en lugar del de Circle
//
// Quien financia deposita 50 USDC, tres personas se leen sin conexión, el contrato paga por ellas y lo que sobra
// vuelve. En el medio se mandan de verdad seis trampas: cada una tiene que fallar, y por su motivo. También se ve lo
// que el contrato no impide. Todo nace en cada corrida y las llaves se olvidan al terminar: no lee ningún .env ni
// escribe archivos. Sale con error si algo no dio lo esperado. La salida va en inglés, como la de pnpm demo.
import { nodeProblem } from "./lib/requirements.mjs";

const HELP = `pnpm presence [--fast] [--test-usdc]

A sponsor's USDC deposit pays an event for each person two phones signed for, on the Stellar testnet.
It creates its own accounts and asks for no keys. It takes about two and a half minutes.

  --fast        do not wait for the event to close: the organizer ends it early
  --test-usdc   use a test USDC issued here instead of the one Circle issues on testnet`;

const options = process.argv.slice(2).filter((option) => option !== "--");
if (options.includes("--help") || options.includes("-h")) {
  console.log(HELP);
  process.exit(0);
}
const unknown = options.find((option) => !["--fast", "--test-usdc"].includes(option));
const problem = unknown ? `Unknown option: ${unknown}\n\n${HELP}` : nodeProblem();
if (problem) {
  console.error(problem);
  process.exit(1);
}
const fast = options.includes("--fast");

const { Keypair } = await import("@stellar/stellar-sdk");
const net = await import("./lib/presence-network.mjs");
const { UNIT, usdc, explorer, invoke, call, networkNow } = net;

/** 5 por persona, hasta 10, con 10 de anticipo. Van tres: quien organiza cobra 15 y vuelven 35. */
const PER_PERSON = 5n * UNIT;
const MAX_PEOPLE = 10;
const ADVANCE = 10n * UNIT;
const DEPOSIT = PER_PERSON * BigInt(MAX_PEOPLE);
/** Cuánto después de vencida una llave se aceptan sus lecturas atrasadas, en segundos. */
const GRACE = 20;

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

const code = { gate: net.loadContract("gate"), pool: net.loadContract("pool"), pass: net.loadContract("pass") };
const who = Object.fromEntries(["server", "organizer", "sponsor", "stranger", "ana", "beto", "caro", "dani", "invented"].map((name) => [name, Keypair.random()]));
const address = Object.fromEntries(Object.entries(who).map(([name, keypair]) => [name, keypair.publicKey()]));
// Estas llaves viven en celulares, no en cuentas. La del evento la tiene el servidor.
const phones = Object.fromEntries(["ana", "beto", "caro", "dani", "invented", "faked"].map((name) => [name, Keypair.random()]));
const scanners = Object.fromEntries(["sponsor", "retired", "organizer", "server"].map((name) => [name, Keypair.random()]));
const eventKey = Keypair.random();

async function getUsdc() {
  const amount = Number(DEPOSIT / UNIT);
  if (!options.includes("--test-usdc")) {
    try {
      const bought = await net.buyCircleUsdc(who.sponsor, amount);
      return { ...bought, how: `The sponsor swaps ${bought.xlm.toFixed(2)} XLM for ${amount} USDC, the one Circle issues on testnet` };
    } catch (error) {
      if (net.connectionProblem()) throw error;
      say(`Circle's testnet USDC is not available right now (${error.message}).`);
    }
  }
  const issued = await net.issueTestUsdc(who.stranger, who.sponsor, amount);
  return { ...issued, how: `The sponsor gets ${amount} USDC from a test issuer created here. It is not Circle's` };
}

async function main() {
  console.log("Rumbo: a sponsor pays an event for each person two phones signed for. Stellar testnet, test money.");
  console.log("Everything is new: the accounts, the event and the pool. Each step prints its transaction.");
  console.log("The phones here are keys in this script. The app does not ask for the second signature at the door yet.");

  title("1. The accounts and the money");
  await net.syncClock();
  await step(`${Object.keys(who).length} accounts funded by friendbot: the sponsor, the organizer, Rumbo's server, a stranger and five attendees, one of them made up`, () => Promise.all(Object.values(address).map(net.fund)));
  for (const one of Object.values(code)) {
    if (await net.isMissing(one)) await step(`rumbo_${one.name}.wasm was not on the network: uploaded`, () => net.upload(who.server, one));
  }
  const sending = Date.now();
  const money = await getUsdc();
  await step(money.how, async () => money);
  const token = money.asset.contractId(net.PASSPHRASE);
  const [pool] = await Promise.all([
    net.deploy(who.sponsor, code.pool, { asset: token, gate_wasm: Buffer.from(code.gate.hash, "hex"), operator: address.server }),
    net.acceptAsset(who.organizer, money.asset),
  ]);
  // Con lo que tardaron esos envíos se calcula cuánto dura el evento: tiene que alcanzar para todo lo que sigue,
  // también si la red pierde un envío y hay que esperar un minuto para repetirlo.
  const pace = (Date.now() - sending) / 2000;
  const lasts = fast ? 3600 : Math.min(460, Math.max(140, Math.ceil(pace * 20)));

  title("2. The event and the sponsor's deposit");
  await step("The contract that holds the pools: no owner, no fee, no upgrade", async () => pool);
  const closesAt = networkNow() + lasts;
  const gate = await step(`That contract creates the gate of the event, so it starts empty. It stops counting ${fast ? "in an hour" : `in ${lasts} seconds`}`, () =>
    net.createGate(who.server, code.pool, pool.id, { organizer: address.organizer, issuer: eventKey.rawPublicKey(), closes_at: BigInt(closesAt), grace: BigInt(GRACE) }),
  );
  const pass = await step("The tickets of the event", () =>
    net.deploy(who.server, code.pass, { organizer: address.organizer, treasury: address.server, gate: gate.id, asset: token, price: 0n, fee_bps: 0, capacity: 100, benefits: 0 }),
  );

  const guests = ["ana", "beto", "caro", "dani", "invented"];
  const [station] = await Promise.all([
    invoke(who.sponsor, code.gate, gate.id, "open_station", { admin: address.sponsor }),
    invoke(who.server, code.gate, gate.id, "add_pass", { pass: pass.id }),
    invoke(who.organizer, code.gate, gate.id, "set_key", { station: 0, key: scanners.organizer.rawPublicKey(), from: BigInt(networkNow() - 60), until: BigInt(closesAt) }),
    ...guests.map((name) => invoke(who[name], code.pass, pass.id, "register", { attendee: address[name] })),
  ]);
  say(`[${elapsed()}] Ana, Beto, Caro and Dani register. So does the one the organizer made up`);
  await step(`The sponsor opens their own place to count, station ${station.value}. Nobody has to allow it`, async () => station);
  const authorize = (scanner, until) => invoke(who.sponsor, code.gate, gate.id, "set_key", { station: station.value, key: scanner.rawPublicKey(), from: BigInt(networkNow() - 60), until: BigInt(until) });
  await step("The sponsor authorizes the phone that will read there", () => authorize(scanners.sponsor, closesAt));
  const retiredAt = networkNow() + 15;
  await step("And another phone, for a few seconds only. It comes back in the last attempt", () => authorize(scanners.retired, retiredAt));

  const balances = async () => Promise.all([address.sponsor, pool.id, address.organizer].map((one) => net.balanceOf(token, one)));
  const show = async (label, wanted) => {
    const got = await balances();
    say(`Balances ${label}: sponsor ${usdc(got[0])}, pool ${usdc(got[1])}, organizer ${usdc(got[2])} USDC`);
    expect(`balances ${label}`, got.map(usdc).join(" / "), wanted.join(" / "));
  };
  await show("before", [50, 0, 0]);
  const terms = { sponsor: address.sponsor, gate: gate.id, station: station.value, per_person: PER_PERSON, max_people: MAX_PEOPLE, advance: ADVANCE };
  const opened = await step("The sponsor deposits 50 USDC: 5 per person, up to 10 people. 10 go to the organizer in advance", () => invoke(who.sponsor, code.pool, pool.id, "open", terms), ["The sponsor deposits 50 USDC", "10 paid in advance"]);
  const id = opened.value;
  await show("after", [0, 40, 10]);

  title("3. At the event, without a connection");
  const base = { gate: gate.id, pass: pass.id, station: station.value, eventKey };
  const reading = (name, scanner = scanners.sponsor, at = networkNow() - 3) => net.signReading({ ...base, attendee: who[name], phone: phones[name], scanner, at });
  const reads = net.offline(() => ["ana", "beto", "caro"].map((name) => reading(name)));
  say("The phones of Ana, Beto and Caro sign that they are at the sponsor's station. The sponsor's phone signs that it read them.");
  say(`${reads.length} readings signed with the network cut off. They are kept on the sponsor's phone.`);

  title("4. The signal comes back, and the contract pays");
  const counted = await step("A stranger sends the three readings in one transaction: the signatures are the permission", () => invoke(who.stranger, code.gate, gate.id, "record_many", { reads }), ["Three people counted, one transaction", "0, 0, 0 (all counted)"]);
  expect("the three readings", [...counted.value].join(), "0,0,0");
  const settled = await step("The pool reads the counter: 3 people, 15 USDC earned, 10 already paid. It pays 5", () => invoke(who.stranger, code.pool, pool.id, "settle", { id }), ["The pool pays for them", "5 USDC to the organizer"]);
  expect("the payment", settled.value, 5n * UNIT);
  await show("now", [0, 35, 15]);

  title("5. Six attempts to cheat, sent for real");
  const dani = reading("dani");
  const record = (read) => call(code.gate, gate.id, "record", { read });
  // Lo que se puede contar se cuenta: si esta lectura no pasara, los rechazos de abajo no probarían nada.
  await net.ask(record(dani), code.gate);
  say("Dani is there and could be counted: an honest reading of Dani passes the simulation. It is not sent.");
  say("The contract has to refuse all six, each one for its own reason.");
  const lateBy = retiredAt + GRACE + 2 - networkNow();
  if (lateBy > 0) await net.sleep(lateBy * 1000);
  const atTheDoor = net.signReading({ ...base, station: 0, attendee: who.dani, phone: phones.dani, scanner: scanners.organizer, at: Number(dani.at) });
  const attempts = [
    {
      text: "Rumbo's server invents a visit: it certifies a phone of its own as Dani's and reads it itself",
      row: "The server invents a visit",
      from: who.server,
      read: net.signReading({ ...base, attendee: who.dani, phone: phones.faked, scanner: scanners.server, at: networkNow() - 3 }),
      reason: "UnknownKey (102)",
    },
    {
      text: "The organizer invents a person, with account, ticket and phone, and reads them for the sponsor's station",
      row: "The organizer invents a person",
      from: who.organizer,
      read: reading("invented", scanners.organizer),
      reason: "UnknownKey (102)",
    },
    { text: "Ana's reading is sent again, to be paid twice", row: "The same person twice", from: who.stranger, read: reads[0], reason: "AlreadySeen (101)" },
    {
      text: "Ana's signature is used to count Dani",
      row: "Someone else's signature",
      from: who.dani,
      read: { ...dani, window: reads[0].window, phone_sig: reads[0].phone_sig },
      reason: "false signature (Crypto, InvalidInput)",
      // La red corta esto antes de contestar un código: la huella sale de la lectura buena de Dani.
      twin: record(dani),
    },
    {
      text: "Someone steals the sponsor's phone and uses a signature Dani gave at the door: once sent, those are public",
      row: "A stolen phone reuses a door signature",
      from: who.beto,
      read: { ...dani, phone_sig: atTheDoor.phone_sig },
      reason: "false signature (Crypto, InvalidInput)",
      twin: record(dani),
    },
    {
      text: "The phone the sponsor retired reads Dani now, and says it was before",
      row: "A retired phone lies about the time",
      from: who.sponsor,
      read: reading("dani", scanners.retired, retiredAt - 5),
      reason: "LateRead (111)",
    },
  ];
  // Van a la vez, y por eso cada una sale de otra cuenta: dos de la misma se pisarían el número de secuencia.
  const refused = await Promise.all(
    attempts.map(({ from, read, twin }) => net.sendRefused(from, record(read), { code: code.gate, twin: twin ?? call(code.gate, gate.id, "record_many", { reads: [read] }) })),
  );
  for (const [index, { text, row, reason }] of attempts.entries()) {
    const done = refused[index];
    say(`REFUSED  ${text}`);
    say(done.source === "network" ? `         the network says: ${done.reason}` : `         the simulation says: ${done.reason}. The network only says that it failed`);
    say(`         ${explorer("tx", done.hash)}`);
    expect(text, done.reason, reason);
    table.push([row, `refused: ${done.reason}`, done.hash]);
  }
  // En el explorador una transacción fallida solo dice que falló. En una tanda, los códigos son la respuesta.
  const coded = attempts.filter(({ reason }) => /\(\d+\)$/.test(reason));
  const codes = coded.map(({ reason }) => Number(reason.match(/\d+/)[0]));
  const together = await step(
    `The ${coded.length} that have a code, again and in one call. It goes through, counts nobody and answers ${codes.join(", ")}: the explorer shows it`,
    () => invoke(who.stranger, code.gate, gate.id, "record_many", { reads: coded.map(({ read }) => read) }),
    ["Four of those again, in one call", codes.join(", ")],
  );
  expect("the codes of the batch", [...together.value].join(), codes.join());

  title("6. What the contract does not stop");
  const admitted = await step(
    "Rumbo's server lets Dani in with its signature alone. Dani enters and is not counted",
    () => invoke(who.server, code.gate, gate.id, "admit", { entries: [{ pass: pass.id, attendee: address.dani }] }),
    ["The server lets someone in alone", "allowed, not counted"],
  );
  expect("the entry with one signature", [...admitted.value].join(), "0");
  const invented = net.signReading({ ...base, station: 0, attendee: who.invented, phone: phones.invented, scanner: scanners.organizer, at: networkNow() - 3 });
  const fooled = await step(
    "The organizer counts the invented person at their own door. That works",
    () => invoke(who.organizer, code.gate, gate.id, "record", { read: invented }),
    ["The organizer invents one at their own door", "allowed: 1 at the door"],
  );
  expect("the organizer's own counter", fooled.value, 1);
  say("So a pool that looks at the organizer's door believes the organizer. This one looks at the sponsor's station.");
  const { count } = await net.read(code.gate, gate.id, "station", { id: station.value });
  expect("the sponsor's counter", count, 3);
  say(`The sponsor's station still says ${count} people, and the pool did not move.`);
  await show("after all that", [0, 35, 15]);

  title("7. What is left goes back");
  if (!fast) {
    const left = closesAt - networkNow();
    if (left > 0) say(`The event closes in ${left} seconds. Waiting: until then the sponsor cannot take the money back.`);
    while ((await net.syncClock()) <= closesAt) await net.sleep(Math.max(1000, (closesAt - networkNow()) * 1000));
  }
  const back = fast
    ? await step("The organizer ends it early, which only they can do", () => invoke(who.organizer, code.pool, pool.id, "cancel", { id }), ["The organizer ends it early", "35 USDC back to the sponsor"])
    : await step("The event closed. A stranger closes the pool: the money can only go to the sponsor", () => invoke(who.stranger, code.pool, pool.id, "close", { id }), ["Anyone closes the pool", "35 USDC back to the sponsor"]);
  expect("what went back", back.value, 35n * UNIT);
  await show("at the end", [35, 0, 15]);

  const width = Math.max(...table.map(([what]) => what.length));
  const answerWidth = Math.max(...table.map(([, answer]) => answer.length));
  title("Summary. The full links are above");
  for (const [what, answer, hash] of table) say(`${what.padEnd(width)}  ${answer.padEnd(answerWidth)}  ${hash.slice(0, 8)}`);
  console.log(`\n  Pool     ${explorer("contract", pool.id)}  (pool ${id})`);
  console.log(`  Page     /pozo/${pool.id}/${id} in a copy of the app (pnpm demo): the same numbers, read from the network`);
  console.log(`  Gate     ${explorer("contract", gate.id)}`);
  console.log(`  Tickets  ${explorer("contract", pass.id)}`);
  console.log(`  USDC     ${explorer("contract", token)}`);
}

try {
  await main();
  console.log(`\nALL AS EXPECTED in ${elapsed().trim()}: 50 USDC in, 15 for three people who came, 35 back, and six attempts to cheat refused.`);
} catch (error) {
  const cause = net.connectionProblem()?.message;
  console.error(cause ? `\nThe Stellar testnet is not answering: ${cause}\nCheck the connection and https://status.stellar.org, and run it again: every run starts from zero.` : `\nIt did not work. ${error.message}`);
  process.exitCode = 1;
}
