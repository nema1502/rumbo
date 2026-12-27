// Un día entero de una hackatón de muestra, de verdad en la red de prueba y con gente inventada, para que haya qué mirar en la
// pared y en "El día otra vez": la fila al abrir, el café, el almuerzo, las poleras, la votación, el sorteo y un auspicio que
// paga por cada persona que llega.
//
//   node scripts/un-dia.mjs                        (o pnpm day) 150 personas en tres horas
//   node scripts/un-dia.mjs --hours 5              otro largo
//   node scripts/un-dia.mjs --people 12 --minutes 6   uno corto, para probar
//   node scripts/un-dia.mjs --slug x --lang es     otra dirección para el evento, y sus textos en castellano
//
// Usa las funciones del servidor que usa la app, y cada cosa pasa a su hora: ninguna hora está escrita a mano. Se puede cortar y
// volver a correr con el mismo --slug: sigue desde lo último que pasó, sin repetir ni pagar nada dos veces, porque qué está hecho
// sale de la base y de la red, y las llaves de los celulares, de la del servidor. Usa la base y las llaves de .env.local, o las que
// ya traiga el entorno. En Postgres hacen falta las migraciones al día (pnpm db:migrate). La salida va en inglés.
import { createHmac } from "node:crypto";
import { parseArgs } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import { PEOPLE, PER_PERSON, planDay } from "./lib/day-plan.mjs";
import { liveDay, resumeAt } from "./lib/day-clock.mjs";
import { APP_DIR, demoBase, loadEnv } from "./lib/env.mjs";
import { patiently } from "./lib/patience.mjs";
import { requireTestnet } from "./lib/requirements.mjs";

const USAGE = `Usage: pnpm day [--people ${PEOPLE.default}] [--hours 3 | --minutes 6] [--slug whole-day] [--lang en]
  --people   how many register, from ${PEOPLE.min} to ${PEOPLE.max}. Five out of six come
  --hours    how long the day lasts, from the door to the end. --minutes, for a short one
  --slug     the address of the event. The same one continues a day that was cut
  --lang     en or es, for the texts of the event`;

function readOptions() {
  try {
    const text = { type: "string" };
    const { values } = parseArgs({
      args: process.argv.slice(2).filter((arg) => arg !== "--"),
      options: { people: text, hours: text, minutes: text, slug: { ...text, default: "whole-day" }, lang: { ...text, default: "en" }, help: { type: "boolean" } },
    });
    if (values.help) {
      console.log(USAGE);
      process.exit(0);
    }
    const people = Number(values.people ?? PEOPLE.default);
    const minutes = Number(values.minutes ?? Number(values.hours ?? 3) * 60);
    const fine = Number.isInteger(people) && people >= PEOPLE.min && people <= PEOPLE.max && minutes >= 3 && minutes <= 12 * 60 && !(values.hours && values.minutes);
    if (fine && ["en", "es"].includes(values.lang) && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(values.slug)) return { people, lengthMs: minutes * 60_000, slug: values.slug, lang: values.lang };
  } catch {
    // Una opción que no existe: se muestra el uso.
  }
  console.error(USAGE);
  process.exit(2);
}

const { people, lengthMs, slug, lang } = readOptions();
process.chdir(APP_DIR);
// Si el entorno ya trae las llaves de una app publicada, .env.local no se lee: mezclar las dos sería peor que fallar.
if (!process.env.STELLAR_SPONSOR_SECRET) loadEnv();
// Los correos de esta gente no son de nadie: no sale ninguno, tampoco con el entorno de una app publicada.
process.env.RUMBO_MAILER = "dev";
if (process.env.NODE_ENV === "production") delete process.env.NODE_ENV;
globalThis.__rumboMailer = { kind: "dev", send: async () => ({ id: "none" }) };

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
const { createEvent, findEvent, openSponsorship, publish, registerEveryone, SEATS_TO_SPARE } = await import("./lib/day-event.mjs");
const { dayActions } = await import("./lib/day-actions.mjs");
const { closeSponsorship, compare, sponsorshipOf } = await import("./lib/day-check.mjs");

const repo = getRepo();
const organizer = keyFor("organizer");
const base = ((dataEngine() === "sqlite" && demoBase()) || process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");

const clock = () => new Date().toLocaleTimeString("en-GB", { hour12: false });
const say = (text) => console.log(`  [${clock()}] ${text}`);
const title = (text) => console.log(`\n${text}`);
/** Con la red caída esperan muchas cosas a la vez: alcanza con decirlo cada medio minuto. */
let lastNote = 0;
const note = (text) => {
  if (Date.now() - lastNote < 30_000) return;
  lastNote = Date.now();
  console.log(`             ${text}`);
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

async function main() {
  if (solanaEnabled()) throw new Error("this day runs on Stellar, and RUMBO_CHAIN says solana");
  const plan = planDay(people, slug);
  console.log(`Rumbo: a whole day of a sample hackathon, with ${people} invented people, on the Stellar testnet. Everything that happens is a real transaction, at the time it happens. Test money.`);
  await requireTestnet();
  if (ownPayer) await insist("the account that pays", () => fundWithFriendbot(getSponsor().publicKey()));

  title("1. The event, from the hackathon template");
  let event = await findEvent(repo, slug, organizer);
  if (event && event.capacity !== people + SEATS_TO_SPARE) throw new Error(`/e/${slug} was made for ${event.capacity - SEATS_TO_SPARE} people. Run it with --people ${event.capacity - SEATS_TO_SPARE}, or choose another --slug`);
  if (event && stationCodesExpired(event)) throw new Error(`/e/${slug} was over long ago. Start another one with --slug`);
  say(event ? `/e/${slug} already exists: it continues from where it was` : "Creating it, with its tables, its teams, its raffle and its world in orbit");
  event ??= await createEvent(repo, { slug, lang, people, organizer });
  const published = await publish(repo, event, { lang, lengthMs, organizer, insist });
  event = published.event;
  say(`Published, with a contract for its door and one for each kind of pass: ${base}/e/${slug}`);
  await openSponsorship(event, people, insist);
  say(`A test sponsor deposited ${people * Number(PER_PERSON)} USDC: it pays ${PER_PERSON} for each person who comes`);

  title(`2. ${people} people register, ${plan.teams.length} teams among them`);
  const passes = await registerEveryone(repo, event, plan, { slug, lang, insist, onProgress: (done, before) => Math.floor(done / 25) > Math.floor(before / 25) && done < people && say(`${done} have their pass`) });
  say(`The ${people} have their pass`);

  const day = await dayActions({ repo, event, plan, passes, lang, keyFor, seedFor, insist, say });
  const { counts } = day;
  const from = plan.steps.every(day.isDone) ? 1 : resumeAt(plan.steps, day.isDone);
  const problems = new Map();
  if (from < 1) {
    title(`3. The day, in ${Math.round(((1 - from) * lengthMs) / 60_000)} minutes. Watch it on the wall: ${base}/vivo/${slug}`);
    if (from === 0) await repo.updateEvent(event.id, { startsAt: new Date().toISOString() });
    const status = () => say(`${counts.enter} in, ${counts.take} things handed out, ${counts.visit} visits to the stands, ${counts.vote} votes${counts.again ? `, ${counts.again} stopped at the second try` : ""}`);
    const ticking = setInterval(status, Math.min(5 * 60_000, Math.max(20_000, lengthMs / 24)));
    try {
      await liveDay(plan.steps, {
        from,
        lengthMs,
        isDone: day.isDone,
        act: day.act,
        // Lo de una persona no frena el día. Se cuenta una vez, y al final el guion termina con error.
        onProblem: ({ guest, kind }, error) => problems.has(guest) || (problems.set(guest, kind), say(`${plan.guests[guest].name} (${kind}): ${error.message}`)),
        onSchedule: (endsAt) => repo.updateEvent(event.id, { endsAt: new Date(endsAt).toISOString() }),
      });
    } finally {
      clearInterval(ticking);
    }
    await repo.updateEvent(event.id, { endsAt: new Date().toISOString() });
    status();
  } else say("The day already happened");
  event = await repo.getEventById(event.id);

  title("4. The end: the sponsorship closes, and what is left goes back");
  const returned = await closeSponsorship(event, organizer, insist);
  const { rows, problems: different, refused, world } = await insist("comparing", () => compare(repo, event, day.ballot(), organizer, returned));
  console.log(`\n  ${"".padEnd(32)}${["The app", "Contracts", "Balances"].map((head) => head.padStart(11)).join("")}`);
  for (const [what, ...values] of rows) console.log(`  ${what.padEnd(32)}${values.map((value) => String(value ?? "").padStart(11)).join("")}`);
  const [winner] = world.vote.results.toSorted((a, b) => b.votes - a.votes);
  const { path } = await sponsorshipOf(event.id);
  console.log(`
  ${winner.label} wins the audience award. The contract refused ${refused} attempts to take something twice.
  The raffle: ${day.raffle().proof}

  The wall            ${base}/vivo/${slug}
  The day again       ${base}/vivo/${slug}?dia=1
  The sponsorship     ${base}${path}
  The vote            ${base}/votacion/${day.ballot().id}
  The report          ${base}/informe/${published.report}
  The event           ${base}/e/${slug}`);
  if (problems.size > 0) different.push(`${problems.size} people could not do something`);
  if (different.length > 0) throw new Error(`these do not match: ${different.join(", ")}`);
}

const startedAt = Date.now();
let failed = false;
process.on("SIGINT", () => {
  console.error("\nCut. Run the same command again, and it continues from here.");
  process.exit(130);
});
try {
  await main();
  console.log(`\nALL EXACT, in ${Math.round((Date.now() - startedAt) / 60_000)} minutes and ${sent.size} transactions.`);
} catch (error) {
  failed = true;
  console.error(`\nIt did not finish: ${error?.message ?? error}\nRun the same command again, and it continues from where it was.`);
}
await closeDb().catch(() => undefined);
await globalThis.curve_bls12381?.terminate();
process.exit(failed ? 1 : 0);
