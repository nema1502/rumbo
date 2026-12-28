// Un día entero de una hackatón de muestra, de verdad en la red de prueba y con gente inventada, para que haya qué mirar en la
// pared y en "El día otra vez": la fila al abrir, el café, el almuerzo, las poleras, la votación, el sorteo y un auspicio que
// paga por cada persona que llega.
//
//   node scripts/un-dia.mjs                           (o pnpm day) 150 personas en tres horas
//   node scripts/un-dia.mjs --hours 5                 otro largo
//   node scripts/un-dia.mjs --people 24 --minutes 6   uno corto, para probar
//   node scripts/un-dia.mjs --slug x --lang es        otra dirección para el evento, y sus textos en castellano
//
// Usa las funciones del servidor que usa la app, y cada cosa pasa a su hora: ninguna hora está escrita a mano. Se puede cortar y
// volver a correr con el mismo --slug: sigue desde lo último que pasó, sin repetir ni pagar nada dos veces, porque qué está hecho
// sale de la base y de la red, y las llaves de los celulares, de la del servidor. Usa la base y las llaves de .env.local, o las que
// ya traiga el entorno. En Postgres hacen falta las migraciones al día (pnpm db:migrate). La salida va en inglés.
import { createHmac } from "node:crypto";
import { parseArgs } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import { liveDay, resumeAt } from "./lib/day-clock.mjs";
import { PEOPLE, PER_PERSON, planDay } from "./lib/day-plan.mjs";
import { APP_DIR, demoBase, loadEnv } from "./lib/env.mjs";
import { final, patiently, sleep } from "./lib/patience.mjs";
import { requireTestnet } from "./lib/requirements.mjs";

const USAGE = `Usage: pnpm day [--people ${PEOPLE.default}] [--hours 3 | --minutes 6] [--slug whole-day] [--lang en]
  --people   how many register, from ${PEOPLE.min} to ${PEOPLE.max}. Five out of six come
  --hours    how long the day lasts, from the door to the end. --minutes, for a short one
  --slug     the address of the event. The same one continues a day that was cut
  --lang     en or es, for the texts of the event`;

function readOptions() {
  const text = { type: "string" };
  const options = { people: text, hours: text, minutes: text, slug: { ...text, default: "whole-day" }, lang: { ...text, default: "en" }, help: { type: "boolean" } };
  try {
    const { values } = parseArgs({ args: process.argv.slice(2).filter((arg) => arg !== "--"), options });
    if (values.help) {
      console.log(USAGE);
      process.exit(0);
    }
    const { slug, lang } = values;
    const people = Number(values.people ?? PEOPLE.default);
    const minutes = Number(values.minutes ?? Number(values.hours ?? 3) * 60);
    const isFine =
      Number.isInteger(people) && people >= PEOPLE.min && people <= PEOPLE.max &&
      minutes >= 3 && minutes <= 12 * 60 && !(values.hours && values.minutes) &&
      ["en", "es"].includes(lang) && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug);
    if (isFine) return { people, lengthMs: minutes * 60_000, slug, lang };
  } catch {
    // Una opción que no existe: se muestra el uso.
  }
  console.error(USAGE);
  process.exit(2);
}

// ---------- El entorno, antes de cargar nada del servidor ----------

const { people, lengthMs, slug, lang } = readOptions();
process.chdir(APP_DIR);
// Si el entorno ya trae las llaves de una app publicada, .env.local no se lee: mezclar las dos sería peor que fallar.
if (!process.env.STELLAR_SPONSOR_SECRET) loadEnv();
// Los correos de esta gente no son de nadie: no sale ninguno, tampoco con el entorno de una app publicada.
process.env.RUMBO_MAILER = "dev";
if (process.env.NODE_ENV === "production") delete process.env.NODE_ENV;
globalThis.__rumboMailer = { kind: "none", send: async () => ({ id: null, outcome: "not_configured" }) };

/** La misma semilla para el mismo evento, corrida tras corrida, sin guardarla en ningún lado. */
const serverKey = Keypair.fromSecret(process.env.STELLAR_GATE_SECRET || process.env.STELLAR_SPONSOR_SECRET).rawSecretKey();
const seedFor = (who) => createHmac("sha256", serverKey).update(`rumbo:day:${slug}:${who}`).digest();
const keyFor = (who) => Keypair.fromRawEd25519Seed(seedFor(who));
// Con SQLite, dos procesos no se pueden turnar una cuenta, y la app puede estar prendida: este paga con una propia. Con Postgres
// se turnan en la base.
const ownPayer = (process.env.RUMBO_REPO || "sqlite") === "sqlite";
if (ownPayer) {
  process.env.STELLAR_GATE_SECRET ||= process.env.STELLAR_SPONSOR_SECRET;
  process.env.STELLAR_SPONSOR_SECRET = keyFor("payer").secret();
}

const { closeDb, dataEngine } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { stationCodesExpired } = await import("../src/lib/station-code.ts");
const { solanaEnabled } = await import("../src/server/solana/index.ts");
const { fundWithFriendbot, getRpc, getSponsor } = await import("../src/server/stellar.ts");
const { SEATS_TO_SPARE, createEvent, findEvent, inviteCrew, openSponsorship, publish, registerEveryone } = await import("./lib/day-event.mjs");
const { dayActions } = await import("./lib/day-actions.mjs");
const { closeSponsorship, compare, sponsorshipOf } = await import("./lib/day-check.mjs");

const repo = getRepo();
const organizer = keyFor("organizer");
const base = ((dataEngine() === "sqlite" && demoBase()) || process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");

// ---------- Lo que se ve en la terminal ----------

const clock = () => new Date().toLocaleTimeString("en-GB", { hour12: false });
const say = (text) => console.log(`  [${clock()}] ${text}`);
const title = (text) => console.log(`\n${text}`);
/** Con la red caída esperan muchas cosas a la vez: alcanza con decirlo cada medio minuto. */
let lastNote = 0;
function note(text) {
  if (Date.now() - lastNote < 30_000) return;
  lastNote = Date.now();
  console.log(`             ${text}`);
}
/** Y el servidor anota cada intento. Se guarda el final, y se muestra solo si el día no termina. */
const serverLog = [];
const complain = console.error;
console.warn = console.error = (...parts) => {
  serverLog.push(`  ${clock()} ${parts.join(" ")}`);
  if (serverLog.length > 15) serverLog.shift();
};

/** Unos veinticinco minutos de paciencia: la red de prueba a veces se va un rato y vuelve. */
const insist = (what, work) => patiently(what, work, { tries: 30, note });

/** Lo que se manda a la red, para decir al final cuánto fue. */
const sent = new Set();
const rpc = getRpc();
const send = rpc.sendTransaction.bind(rpc);
rpc.sendTransaction = async (tx) => {
  const answer = await send(tx);
  if (answer.status === "PENDING") sent.add(answer.hash);
  return answer;
};

// ---------- El día, de punta a punta ----------

/** El evento publicado, con su auspicio abierto, el enlace de su informe y la credencial de cada persona. */
async function prepare(plan) {
  title("1. The event, from the hackathon template");
  const found = await findEvent(repo, slug, organizer);
  if (found) {
    const madeFor = found.capacity - SEATS_TO_SPARE;
    if (madeFor !== people) throw final(`/e/${slug} was made for ${madeFor} people. Run it with --people ${madeFor}, or choose another --slug`);
    if (stationCodesExpired(found)) throw final(`/e/${slug} was over long ago. Start another one with --slug`);
  }
  say(found ? `/e/${slug} already exists: it continues from where it was` : "Creating it, with its tables, its teams, its raffle and its world in orbit");
  const draft = found ?? (await createEvent(repo, { slug, lang, people, organizer }));
  const { event, report } = await publish(repo, draft, { lang, lengthMs, organizer, insist });
  say(`Published, with a contract for its door and one for each kind of pass: ${base}/e/${slug}`);
  await openSponsorship(event, people, insist);
  say(`A test sponsor deposited ${people * Number(PER_PERSON)} USDC: it pays ${PER_PERSON} for each participant who comes`);

  title(`2. ${people} people register, ${plan.teams.length} teams among them, and the organizer invites the ${plan.crew.length} who run the event`);
  const onProgress = (done, before) => {
    if (Math.floor(done / 25) > Math.floor(before / 25) && done < people) say(`${done} have their pass`);
  };
  const registered = await Promise.all([registerEveryone(repo, event, plan, { slug, lang, insist, onProgress }), inviteCrew(repo, event, plan.crew, { lang, insist })]);
  const passes = registered.flat();
  say(`All ${passes.length} have their pass`);
  return { event, report, passes };
}

const amount = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function sayCounts({ enter, take, visit, vote, again }) {
  const parts = [`${enter} in`, `${amount(take, "thing")} handed out`, `${amount(visit, "visit")} to the stands`, amount(vote, "vote")];
  if (again > 0) parts.push(`${again} stopped at the second try`);
  say(parts.join(", "));
}

/** Lo que falta del día, cada cosa a su hora. Devuelve cuántas personas no pudieron hacer algo: lo suyo no frena al resto. */
async function live(plan, event, day) {
  const from = plan.steps.every(day.isDone) ? 1 : resumeAt(plan.steps, day.isDone);
  if (from === 1) {
    say("The day already happened");
    return 0;
  }
  title(`3. The day, in ${Math.round(((1 - from) * lengthMs) / 60_000)} minutes. Watch it on the wall: ${base}/vivo/${slug}`);
  const setHours = (hours) => insist("the hours of the event", () => repo.updateEvent(event.id, hours));
  if (from === 0) await setHours({ startsAt: new Date().toISOString() });

  const everyone = [...plan.guests, ...plan.crew];
  const stuck = new Set();
  const onProblem = ({ guest, kind }, error) => {
    if (stuck.has(guest)) return;
    stuck.add(guest);
    say(`${everyone[guest].name} (${kind}): ${error.message}`);
  };
  const ticking = setInterval(() => sayCounts(day.counts), Math.min(5 * 60_000, Math.max(20_000, lengthMs / 24)));
  try {
    const onSchedule = (endsAt) => setHours({ endsAt: new Date(endsAt).toISOString() });
    await liveDay(plan.steps, { from, lengthMs, isDone: day.isDone, act: day.act, onProblem, onSchedule });
  } finally {
    clearInterval(ticking);
  }
  await setHours({ endsAt: new Date().toISOString() });
  sayCounts(day.counts);
  return stuck.size;
}

/** Cierra el auspicio y compara. Quien entró a mirar puede estar haciendo algo justo ahora: si algo no da igual, se mira de nuevo. */
async function closeAndCompare(event, day) {
  title("4. The end: the sponsorship closes, and what is left goes back");
  const returned = await closeSponsorship(event, organizer, insist);
  for (let again = 0; ; again++) {
    const checked = await insist("comparing", () => compare(repo, event, day.ballot(), organizer, returned));
    if (checked.problems.length === 0 || again === 2) return checked;
    await sleep(15_000);
  }
}

async function main() {
  if (solanaEnabled()) throw final("this day runs on Stellar, and RUMBO_CHAIN says solana");
  console.log(`Rumbo: a whole day of a sample hackathon, with ${people} invented people, on the Stellar testnet.
Every pass, entry, meal and vote is a real transaction, at the time it happens. Test money.`);
  await requireTestnet();
  if (ownPayer) await insist("the account that pays", () => fundWithFriendbot(getSponsor().publicKey()));

  const plan = planDay(people, slug);
  const { event, report, passes } = await prepare(plan);
  const day = await dayActions({ repo, event, plan, passes, lang, keyFor, seedFor, insist, say });
  const stuck = await live(plan, event, day);
  const { rows, problems, refused, world } = await closeAndCompare(await repo.getEventById(event.id), day);

  const line = (what, values) => console.log(`  ${what.padEnd(32)}${values.map((value) => String(value ?? "").padStart(11)).join("")}`);
  console.log();
  line("", ["The app", "Contracts", "Balances"]);
  for (const [what, ...values] of rows) line(what, values);
  const [winner] = world.vote.results.toSorted((a, b) => b.votes - a.votes);
  console.log(`
  ${winner.label} wins the audience award. The contract refused ${amount(refused, "attempt")} to take something twice.
  The raffle: ${day.raffle().proof}

  The wall            ${base}/vivo/${slug}
  The day again       ${base}/vivo/${slug}?dia=1
  The sponsorship     ${base}${(await sponsorshipOf(event.id)).path}
  The vote            ${base}/votacion/${day.ballot().id}
  The report          ${base}/informe/${report}
  The event           ${base}/e/${slug}`);
  if (stuck > 0) problems.push(`${amount(stuck, "person", "people")} could not do something`);
  if (problems.length > 0) throw new Error(`these do not match: ${problems.join(", ")}`);
}

const startedAt = Date.now();
let failed = false;
process.on("SIGINT", () => {
  complain("\nCut. Run the same command again, and it continues from here.");
  process.exit(130);
});
try {
  await main();
  console.log(`\nALL EXACT, in ${Math.round((Date.now() - startedAt) / 60_000)} minutes and ${sent.size} transactions.`);
} catch (error) {
  failed = true;
  complain(`\nIt did not finish: ${error?.message ?? error}`);
  if (!error?.final) complain("Run the same command again, and it continues from where it was.");
  if (serverLog.length > 0) complain(`The end of the server's log:\n${serverLog.join("\n")}`);
}
await closeDb().catch(() => undefined);
await globalThis.curve_bls12381?.terminate();
process.exit(failed ? 1 : 0);
