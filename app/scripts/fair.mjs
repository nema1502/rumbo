// Una feria entera en la red de prueba: seis stands que cobran, veinte personas que pagan y sesenta ventas de verdad.
//
//   node scripts/fair.mjs                 (o pnpm fair)
//   node scripts/fair.mjs --sales 24      menos ventas, para probar rápido (de 6 a 200)
//
// Quien organiza publica y arma los stands por el panel; cada stand carga su mesa y cobra con su código; cada persona se
// inscribe, lee la cuenta y la paga con la llave de su credencial. Todo por HTTP, con el mismo código que corre en los
// celulares (src/lib/cobros). En el medio, intentos de cobrar dos veces o de más. Al final compara tres cuentas que no se
// copian entre sí: lo que se quiso vender, lo que dice el panel y el saldo de cada stand en la red. Además busca en la red
// cada venta, una por una. Si un centavo no da, sale con error.
//
// Con pnpm demo corriendo usa esa app y la feria queda ahí para probarla a mano. Si no, levanta una con cuentas nuevas y una
// base temporal, y la baja al terminar: no lee .env.local ni toca data/. La salida va en inglés, como la de pnpm verify.
import { randomBytes, randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { appClient, appLog, ownApp, runningDemo, stopApp, until } from "./lib/app-for-run.mjs";
import { APP_DIR, loadEnv } from "./lib/env.mjs";
import { BOOTHS, FAIR_NAME, salesPlan } from "./lib/fair-data.mjs";
import { nodeProblem, requireDependencies, requireTestnet } from "./lib/requirements.mjs";

const problem = nodeProblem();
if (problem) {
  console.error(problem);
  process.exit(1);
}
const { values: args } = parseArgs({ args: process.argv.slice(2).filter((arg) => arg !== "--"), options: { sales: { type: "string", default: "60" } }, strict: false });
const SALES = Number(args.sales);
if (!Number.isInteger(SALES) || SALES < BOOTHS.length || SALES > 200) {
  console.error(`Usage: pnpm fair [--sales 60]\n  --sales  how many sales, from ${BOOTHS.length} to 200`);
  process.exit(2);
}
const PEOPLE = 20;
/** Cuántas ventas van a la vez: tantas como cuentas tiene el servidor para mandar, y un par más armándose. */
const AT_ONCE = 10;

process.chdir(APP_DIR);
const next = requireDependencies();
const { Asset, TransactionBuilder } = await import("@stellar/stellar-sdk");
const net = await import("./lib/presence-network.mjs");
const { proveLook, provePay } = await import("../src/lib/cobros/firma.ts");
const { moneyText } = await import("../src/lib/cobros/monto.ts");

const STROOPS_PER_CENT = net.UNIT / 100n;
const startedAt = Date.now();
const elapsed = () => Math.round((Date.now() - startedAt) / 1000);
const title = (text) => console.log(`\n${text}`);
const say = (text) => console.log(`  [${String(elapsed()).padStart(3)} s] ${text}`);
const note = (text) => console.log(`          ${text}`);
const money = (cents) => moneyText("en", cents);

function expect(what, got, wanted) {
  if (String(got) !== String(wanted)) throw new Error(`${what}: expected ${wanted} and got ${got}`);
}

/** Hace `work` con cada uno, de a `lanes`. */
async function each(list, lanes, work) {
  const left = [...list.entries()];
  await Promise.all(Array.from({ length: lanes }, async () => {
    for (let one; (one = left.shift()); ) await work(one[1], one[0]);
  }));
}

let close = async () => undefined;
let ownServer = false;

async function main() {
  console.log(`Rumbo: a fair where every booth charges with its own QR. ${BOOTHS.length} booths, ${PEOPLE} people and ${SALES} sales, all invented. Stellar testnet, test dollars.`);
  await requireTestnet();

  title("1. The app");
  const demo = await runningDemo();
  if (demo) loadEnv();
  ownServer = !demo;
  const base = demo ?? (await ownApp(next, "fair", () => say("Starting an app of its own, with new accounts")));
  say(demo ? `Using the one pnpm demo is running, at ${base}` : `It answers at ${base}`);
  const { ask, good } = appClient(base);
  const { getRepo } = await import("../src/server/repo.ts");
  const { closeDb } = await import("../src/server/base/index.ts");
  close = closeDb;
  const { getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
  const { getTestAsset } = await import("../src/server/stellar.ts");
  const asset = getTestAsset();

  // ---------- 2. La feria ----------

  title("2. The organizer publishes the fair, and each booth sets its table");
  const repo = getRepo();
  const slug = `fair-${randomBytes(3).toString("hex")}`;
  const now = Date.now();
  const event = await repo.createEvent({ slug, name: FAIR_NAME, description: "Invented booths and people, on the test network.", startsAt: new Date(now).toISOString(), endsAt: new Date(now + 8 * 3600_000).toISOString(), place: "Only on the test network", organizerName: "Rumbo", capacity: 200, published: false });
  const ticket = await repo.createTicketType({ eventId: event.id, name: "Entry", priceUsdc: 0, sortOrder: 0 });
  const panel = `/api/admin/${slug}`;
  const key = `k=${await getOrCreateOrganizerKey(event.id)}`;
  await until("publishing", () => good("publishing", `${panel}/publicar?${key}`, {}), (step) => step.published && step.done === step.total);
  let list;
  for (const { name } of BOOTHS) list = (await good("adding a booth", `${panel}/stands?${key}`, { action: "create", name })).stands;
  const booths = await Promise.all(BOOTHS.map(async ({ name, products }) => {
    const till = `/api/stand/${list.find((stand) => stand.name === name).code}/caja`;
    let state;
    for (const [product, cents] of products) state = (await good(`${name}'s table`, till, { action: "product", name: product, cents })).till;
    return { name, till, products: state.products };
  }));
  say(`"${FAIR_NAME}" is open. Each booth typed ${Math.min(...BOOTHS.map((b) => b.products.length))} or more products with its own code`);

  // ---------- 3. La gente ----------

  title(`3. ${PEOPLE} people sign up, each one on their own phone`);
  const buyers = Array(PEOPLE);
  await each(Array.from({ length: PEOPLE }, (_, i) => String(i + 1).padStart(2, "0")), PEOPLE, async (number, i) => {
    const name = `Visitor ${number}`;
    const { status, data } = await ask(`/api/evento/${slug}/inscripcion`, { ticketTypeId: ticket.id, name, email: `visitor${number}@example.com`, lang: "en" });
    if (status === 429) throw new Error("the app takes sixty sign-ups from one connection every ten minutes, and this one used them up. Wait ten minutes, or stop pnpm demo: without it, this command starts an app of its own");
    if (status >= 300) throw new Error(`${name} signs up: the app answered ${status} ${JSON.stringify(data)}`);
    const { url, passId } = data;
    const k = new URL(url).searchParams.get("k");
    const { live } = await good(`${name}'s pass`, `/api/pase/${passId}?k=${encodeURIComponent(k)}&fuente=base`);
    buyers[i] = { name, phone: { passId, seed: live.seed }, pass: `/p/${passId}?k=${k}` };
  });
  say(`${PEOPLE} passes on the network. Each phone keeps the key of its own pass, and that key is what signs a payment`);

  // ---------- 4. Vender ----------

  title(`4. ${SALES} sales, up to ${AT_ONCE} at the same time`);
  const sold = [];
  const times = [];
  const charge = ({ till, products }, { lines, looseCents, cents }) =>
    good("making the bill", till, { action: "charge", clientId: randomUUID(), lines: lines.map(({ product, qty }) => ({ id: products[product].id, qty })), looseCents, cents }).then((r) => r.charge);
  const pay = async (code, cents, { phone }) => ask(`/api/pagar/${code}`, { action: "pay", proof: await provePay(phone, code, cents) });
  await each(salesPlan(SALES, PEOPLE), AT_ONCE, async (sale, i) => {
    const booth = booths[sale.booth];
    const buyer = buyers[sale.buyer];
    const { code, cents } = await charge(booth, sale);
    // El celular del stand se queda esperando; el de la persona abre la cuenta y se reconoce.
    const look = await good(`${buyer.name} reads the QR`, `/api/pagar/${code}`, { action: "look", proofs: [await proveLook(buyer.phone, code)] });
    expect(`whose pass is on ${buyer.name}'s phone`, look.passId, buyer.phone.passId);
    const boothSees = until(`sale ${i + 1} on the booth's phone`, () => good("the booth's phone", `/api/pagar/${code}?desde=paying`), ({ phase }) => phase === "paid", 120);
    const tapped = Date.now();
    const { status, data } = await pay(code, cents, buyer);
    if (!data.receipt) throw new Error(`${buyer.name} could not pay ${money(cents)} to ${booth.name}: ${status} ${data.error}`);
    await boothSees;
    times.push(Date.now() - tapped);
    sold.push({ booth: sale.booth, buyer, code, cents: sale.cents, hash: data.receipt.url.split("/").at(-1) });
    if (sold.length % 10 === 0 || sold.length === SALES) say(`${String(sold.length).padStart(3)} sales, ${money(sold.reduce((sum, s) => sum + s.cents, 0))} test dollars`);
  });
  times.sort((a, b) => a - b);
  say(`From the tap until both phones say that it is paid: half took ${(times[Math.floor(times.length / 2)] / 1000).toFixed(1)} s or less, and the slowest ${(times.at(-1) / 1000).toFixed(1)} s`);

  // ---------- 5. Trampas ----------

  title("5. Attempts to charge twice, or the wrong amount");
  const [ana, beto] = buyers;
  const booth = booths[0];
  const one = { lines: [{ product: 0, qty: 1 }], looseCents: 0, cents: BOOTHS[0].products[0][1] };
  const attempts = [
    ["The same person taps five times at once, and once more later", async () => {
      const { code, cents } = await charge(booth, one);
      const answers = await Promise.all(Array.from({ length: 5 }, () => pay(code, cents, ana)));
      answers.push(await pay(code, cents, ana));
      const receipts = new Set(answers.map(({ data }) => data.receipt?.url));
      expect("different receipts", receipts.size, 1);
      const hash = [...receipts][0].split("/").at(-1);
      sold.push({ booth: 0, buyer: ana, code, cents, hash });
      return ["six answers, one receipt, one transfer", net.explorer("tx", hash)];
    }],
    ["Two people pay the same bill at the same instant", async () => {
      const { code, cents } = await charge(booth, one);
      const answers = await Promise.all([pay(code, cents, ana), pay(code, cents, beto)]);
      const [winner] = answers.filter(({ data }) => data.receipt);
      expect("the other answer", answers.filter(({ data }) => !data.receipt).map(({ status, data }) => `${status} ${data.error}`).join(), "409 taken");
      const hash = winner.data.receipt.url.split("/").at(-1);
      sold.push({ booth: 0, buyer: answers.indexOf(winner) === 0 ? ana : beto, code, cents, hash });
      return ["one pays, and the other is told that it is already taken", net.explorer("tx", hash)];
    }],
    ["The booth's phone asks for a different amount than its own prices", async () => {
      const { status, data } = await ask(booth.till, { action: "charge", clientId: randomUUID(), lines: [{ id: booth.products[0].id, qty: 1 }], looseCents: 0, cents: 1 });
      expect("the server", `${status} ${data.error}`, "409 changed");
      return "409: the price comes from the server, not from the phone";
    }],
    ["The buyer's phone signs one cent for a bill of one dollar", async () => {
      const { code } = await charge(booth, one);
      const { status, data } = await pay(code, 1, ana);
      expect("the server", `${status} ${data.error}`, "403 no_pass");
      await good("cancelling", booth.till, { action: "cancel", code });
      return "403: the signature names the amount";
    }],
    ["Someone reads the QR and signs with a key that is not a pass", async () => {
      const { code, cents } = await charge(booth, one);
      const { status, data } = await pay(code, cents, { phone: { ...ana.phone, seed: randomBytes(32).toString("base64url") } });
      expect("the server", `${status} ${data.error}`, "403 no_pass");
      await good("cancelling", booth.till, { action: "cancel", code });
      const after = await pay(code, cents, ana);
      expect("paying a cancelled bill", `${after.status} ${after.data.error}`, "409 cancelled");
      return "403. And once the booth cancels that bill, nobody can pay it";
    }],
    ["The booth and the organizer look for who bought", async () => {
      const everything = JSON.stringify([await good("the till", booth.till), await good("the organizer's panel", `${panel}/ventas?${key}`)]);
      for (const { name, phone } of buyers) if (everything.includes(name) || everything.includes(phone.passId)) throw new Error(`the booth can see that ${name} bought something`);
      // Quien organiza tiene el enlace de cada credencial: con el código de una cuenta paga podría preguntar de quién es.
      if (sold.some(({ code }) => everything.includes(code))) throw new Error("the till gives away the codes of the paid bills");
      return "no names, no passes and no codes to ask with: only what was sold, when and for how much";
    }],
  ];
  for (const [text, attempt] of attempts) {
    const why = await attempt();
    say(`OK  ${text}`);
    [why].flat().forEach(note);
  }

  // ---------- 6. Las cuentas ----------

  title("6. What was sold, what the panel says, and what each booth has on the network");
  const { sales } = await good("the organizer's panel", `${panel}/ventas?${key}`);
  const rows = await Promise.all(BOOTHS.map(async ({ name }, i) => {
    const mine = sold.filter((s) => s.booth === i);
    const app = sales.stands.find((s) => s.name === name);
    const balance = app ? await net.balanceOf(asset.contract, app.account.address) : 0n;
    return { name, account: app?.account, wanted: mine.length, wantedCents: mine.reduce((sum, s) => sum + s.cents, 0), count: app?.count ?? 0, cents: app?.cents ?? 0, balance };
  }));
  const chainMoney = (stroops) => (stroops % STROOPS_PER_CENT === 0n ? money(Number(stroops / STROOPS_PER_CENT)) : net.usdc(stroops));
  const total = { name: "Total", wanted: sold.length, wantedCents: sold.reduce((sum, s) => sum + s.cents, 0), count: sales.count, cents: sales.cents, balance: rows.reduce((sum, r) => sum + r.balance, 0n) };
  console.log(`\n  ${"".padEnd(22)}${["Sales", "Expected", "The panel", "On Stellar"].map((head) => head.padStart(12)).join("")}`);
  for (const row of [...rows, total]) console.log(`  ${row.name.padEnd(22)}${[row.count, money(row.wantedCents), money(row.cents), chainMoney(row.balance)].map((value) => String(value).padStart(12)).join("")}`);
  const wrong = [...rows, total].filter((r) => r.count !== r.wanted || r.cents !== r.wantedCents || r.balance !== BigInt(r.wantedCents) * STROOPS_PER_CENT);
  if (wrong.length > 0) throw new Error(`these do not match: ${wrong.map((r) => r.name).join(", ")}`);

  // Cada venta es una transacción distinta que la red aceptó, con un solo pago al stand y por el monto justo. Y no sale de la
  // cuenta que está en la credencial: quien organiza sabe de quién es cada una, y mirando la red sabría quién compró.
  const onPasses = new Set((await Promise.all(buyers.map(({ phone }) => repo.getPass(phone.passId)))).map(({ account }) => account));
  expect("accounts on the passes", onPasses.size, PEOPLE);
  expect("different transactions", new Set(sold.map((s) => s.hash)).size, sold.length);
  const usdc = new Asset(asset.code, asset.issuer);
  await each(sold, 8, async ({ booth: i, cents, hash }) => {
    const found = await until(`transaction ${hash}`, () => net.server.getTransaction(hash), ({ status }) => status !== "NOT_FOUND", 30);
    expect(`transaction ${hash}`, found.status, "SUCCESS");
    const payments = paidTo(found, rows[i].account.address, usdc);
    expect(`what ${rows[i].name} received in ${hash}`, payments.map(({ amount }) => amount).join(), BigInt(cents) * STROOPS_PER_CENT);
    if (onPasses.has(payments[0].from)) throw new Error(`${hash} was paid from the account on a pass, which says who bought`);
  });
  say(`And one by one: ${sold.length} transactions, each with a single transfer to its booth for the exact amount, and none from the account on the buyer's pass`);

  title("To look at it");
  const best = rows.reduce((a, b) => (b.cents > a.cents ? b : a));
  for (const { cents, hash, booth: i } of sold.slice(0, 3)) note(`${money(cents)} to ${rows[i].name}: ${net.explorer("tx", hash)}`);
  note(`${best.name}'s account: ${net.explorer("account", best.account.address)}`);
  if (demo || process.stdout.isTTY) {
    note(`The organizer's panel: ${base}/admin/${slug}?${key}`);
    note(`Charge yourself: ${base}${booth.till.replace("/api", "").replace("/caja", "/cobrar")}`);
    note(`And pay from another tab, after opening this pass once: ${base}${ana.pass}`);
  }
  return { sales: sold.length, cents: total.cents, refused: attempts.length };
}

/** Lo que una transacción que la red aceptó le pagó a esa cuenta, y desde cuál, en la unidad mínima de ese activo. */
const paidTo = (found, address, usdc) =>
  TransactionBuilder.fromXdr(found.envelopeXdr, net.PASSPHRASE)
    .operations.filter((op) => op.type === "payment" && op.destination === address && op.asset.equals(usdc))
    .map((op) => ({ from: op.source, amount: BigInt(op.amount.replace(".", "")) }));

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.on(signal, () => {
    stopApp();
    process.exit(130);
  });

let failed = false;
try {
  const done = await main();
  console.log(`\nALL EXACT in ${elapsed()} s: ${done.sales} sales, ${money(done.cents)} test dollars, to the cent in the panel and on the network, and ${done.refused} tricks that did not work.`);
} catch (error) {
  failed = true;
  const cause = net.connectionProblem()?.message;
  console.error(`\nIt did not work. ${error?.message ?? error}${cause ? `\nAt some point the Stellar testnet did not answer: ${cause} See https://status.stellar.org` : ""}`);
  if (appLog()) console.error(`The end of the app's log:\n${appLog()}`);
}
await close().catch(() => undefined);
if (!failed && ownServer && process.stdout.isTTY) {
  console.log("The links to localhost work until you press Ctrl+C.");
  setInterval(() => undefined, 60_000);
} else {
  stopApp();
  process.exit(failed ? 1 : 0);
}
