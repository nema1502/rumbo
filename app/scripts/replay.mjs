// Un taller de verdad, repetido entero en Rumbo: las cuentas y los minutos de un sábado (scripts/data/workshop-2026-08-22.json),
// con nombres inventados y un pozo de prueba que paga por cada persona que entró.
//
//   node scripts/replay.mjs                    (o pnpm replay) cada minuto de aquel día dura un segundo
//   node scripts/replay.mjs --live             a ritmo real: 96 minutos entre el primer ingreso y el último
//   node scripts/replay.mjs --speed 30         otra velocidad: 30 minutos de aquel día por minuto
//   node scripts/replay.mjs --slug x --lang es  otra dirección para el evento, y su texto en castellano
//   node scripts/replay.mjs --base https://... contra una app publicada, con la base y las llaves que diga el entorno
//
// Quien organiza publica, abre el pozo y autoriza el celular de la puerta por el panel, y los celulares hablan con la app
// por HTTP. Las 49 inscripciones van con el código del servidor, sin pasar por el formulario: así no se manda ningún correo,
// ni a guest01@example.com. Al final compara la app, los contratos y los saldos, y sale con error si algo no da exacto.
//
// Con pnpm demo corriendo usa esa app. Si no, levanta una propia y la baja al terminar. Con --base o con pnpm demo se puede
// cortar y volver a correr: quién tiene pase, quién entró y qué se pagó sale de la base y de la red, y las llaves de los
// celulares y de quien organiza se derivan de la del servidor, así que son las mismas. La salida va en inglés.
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { appClient, appLog, http, ownApp, runningDemo, stopApp, until } from "./lib/app-for-run.mjs";
import { APP_DIR, loadEnv } from "./lib/env.mjs";
import { nodeProblem, requireDependencies, requireTestnet } from "./lib/requirements.mjs";

const DEFAULT_SLUG = "workshop-replay";
const USAGE = `Usage: pnpm replay [--live | --speed 60] [--slug ${DEFAULT_SLUG}] [--lang en] [--base https://...]
  --live    at the real pace: 96 minutes from the first entry to the last one
  --speed   how many minutes of that day fit in one of ours, from 1 to 240
  --slug    the address of the event. With one that was cut halfway, it continues
  --lang    en or es, for the text of the event
  --base    a published app. This terminal needs the same database and keys as that app`;

function readOptions() {
  try {
    const { values } = parseArgs({
      args: process.argv.slice(2).filter((arg) => arg !== "--"),
      options: { live: { type: "boolean" }, speed: { type: "string" }, slug: { type: "string" }, lang: { type: "string", default: "en" }, base: { type: "string" }, help: { type: "boolean" } },
    });
    if (values.help) {
      console.log(USAGE);
      process.exit(0);
    }
    const speed = values.live ? 1 : Number(values.speed ?? 60);
    const fine = speed >= 1 && speed <= 240 && !(values.live && values.speed) && ["en", "es"].includes(values.lang) && /^[a-z0-9-]{3,60}$/.test(values.slug ?? DEFAULT_SLUG);
    if (fine) return { ...values, speed, base: values.base && new URL(values.base).origin };
  } catch {
    // Una opción que no existe o una dirección mal escrita: se muestra el uso.
  }
  console.error(USAGE);
  process.exit(2);
}

const problem = nodeProblem();
if (problem) {
  console.error(problem);
  process.exit(1);
}
const args = readOptions();
process.chdir(APP_DIR);
const next = requireDependencies();
const { Keypair, scValToNative } = await import("@stellar/stellar-sdk");
const net = await import("./lib/presence-network.mjs");
const { doorPhone, phoneKey, shows } = await import("./lib/door-phones.mjs");
const { UNIT, usdc, explorer, sleep } = net;
/** El fetch que insiste solo, para hablar con la red. El código del servidor ya insiste a su manera: mientras corre acá, va el de siempre. */
const networkFetch = globalThis.fetch;
globalThis.fetch = http;

const day = JSON.parse(readFileSync("scripts/data/workshop-2026-08-22.json", "utf8"));
const PER_PERSON = "1";
/** Nuestra app publicada: su página muestra cualquier pozo de la red de prueba. */
const PUBLISHED = "https://rumbo-eventos.vercel.app";
const TEXT = {
  en: {
    name: "A Saturday workshop, replayed",
    description: "This is a replay with invented names. The counts and the minutes are the ones of a free workshop in Santa Cruz on Saturday 22 August 2026, before Rumbo existed. Nobody is here today, and nobody sponsored that workshop: the pool shows what would have happened if someone had paid per person, with test money.",
    ticket: "Registration",
  },
  es: {
    name: "Un taller de sábado, repetido",
    description: "Esto es una repetición con nombres inventados. Las cuentas y los minutos son los de un taller gratis en Santa Cruz, el sábado 22 de agosto de 2026, antes de que Rumbo existiera. Hoy no hay nadie acá, y nadie auspició aquel taller: el pozo muestra lo que habría pasado si alguien pagaba por persona, con plata de prueba.",
    ticket: "Inscripción",
  },
}[args.lang];

const startedAt = Date.now();
const elapsed = () => Math.round((Date.now() - startedAt) / 1000);
const title = (text) => console.log(`\n${text}`);
const say = (text) => console.log(`  [${String(elapsed()).padStart(3)} s] ${text}`);
const note = (text) => console.log(`          ${text}`);
const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;

const minuteOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const guests = Array.from({ length: day.confirmed }, (_, i) => {
  const number = String(i + 1).padStart(2, "0");
  return { number, name: `Guest ${number}`, email: `guest${number}@example.com` };
});
/** Quién entra en qué minuto: los primeros 35, en orden. Los otros 14 tienen su pase y no van. */
const arrivals = day.entries.flatMap(({ minute, people: count }) => Array(count).fill(minute)).map((minute, i) => ({ ...guests[i], minute }));

/** Hace `work` con cada uno, de a `lanes`. */
async function each(list, lanes, work) {
  const left = [...list];
  await Promise.all(Array.from({ length: lanes }, async () => {
    for (let one; (one = left.shift()); ) await work(one);
  }));
}

/** Una app publicada puede frenar los pedidos unos diez minutos: a esa se le insiste más. */
const TRIES = args.base ? 16 : 8;

/** Prueba con calma, varias veces. Lo que dice que no de verdad (`final`) no se repite. */
async function patiently(what, work) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (error.final || attempt === TRIES) throw error;
      const seconds = Math.max(error.wait ?? 0, Math.min(60, 2 ** attempt));
      note(`${what}: ${String(error.message).split("\n")[0]}. Trying again in ${seconds} s`);
      await sleep(seconds * 1000);
    }
  }
}

/** Una app publicada le pone un control de seguridad a quien manda ráfagas: afuera, un pedido cada tres segundos. */
const pause = args.base && !/^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(args.base) ? 3000 : 0;
let nextTurn = 0;

/** Un pedido a la app que insiste si no contesta, si está ocupada o si pide esperar. Todos los de acá se pueden repetir. */
const appRequest = (client) => (what, path, body) =>
  patiently(what, async () => {
    const turn = Math.max(Date.now(), nextTurn);
    nextTurn = turn + pause;
    await sleep(Math.max(0, turn - Date.now()));
    const { status, data, wait } = await client.ask(path, body);
    if (status < 300) return data;
    const json = typeof data === "object";
    const final = [401, 404].includes(status) || (json && status < 500 && status !== 429 && data.error !== "busy");
    throw Object.assign(new Error(`${what}: the app answered ${status} ${json ? JSON.stringify(data) : ""}`.trim()), { final, status, wait });
  });

let canContinue = false;
let ownServer = false;
let close = async () => undefined;

async function main() {
  console.log(`Rumbo: a real Saturday, again. On ${new Date(`${day.event.date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })} a free workshop in Santa Cruz, Bolivia, had ${day.confirmed} confirmed seats and ${day.entered} recorded entries.
The counts and the minutes are real. The people are invented, and so is the sponsor. Stellar testnet, test money.`);
  await requireTestnet();

  title("1. The app");
  const demo = args.base ? null : await runningDemo();
  // Si el entorno ya trae las llaves de la app publicada, .env.local no se lee: mezclar las dos sería peor que fallar.
  if (demo || (args.base && !process.env.STELLAR_SPONSOR_SECRET)) loadEnv();
  // La puerta se elige acá, con el código del servidor: la app que ya está corriendo no necesita la variable.
  process.env.RUMBO_PRESENCE = "1";
  ownServer = !args.base && !demo;
  if (ownServer) globalThis.fetch = networkFetch;
  const base = args.base ?? demo ?? (await ownApp(next, "replay", () => say("Starting an app of its own, with new accounts")));
  globalThis.fetch = http;
  // Ningún correo, tampoco si el entorno es el de una app publicada.
  process.env.RUMBO_MAILER = "dev";
  if (process.env.NODE_ENV === "production") delete process.env.NODE_ENV;
  globalThis.__rumboMailer = { kind: "dev", send: async () => ({ id: "none" }) };
  say(demo ? `Using the one pnpm demo is running, at ${base}` : `It answers at ${base}`);

  const { getDb, closeDb } = await import("../src/server/base/index.ts");
  close = closeDb;
  const { getRepo } = await import("../src/server/repo.ts");
  const { getSponsor, getTestAsset, walletChain } = await import("../src/server/stellar.ts");
  const { solanaEnabled } = await import("../src/server/solana/index.ts");
  const { ensureStationCodes, getOrCreateOrganizerKey } = await import("../src/server/panel.ts");
  const { registerForEvent } = await import("../src/server/evento/inscripcion.ts");
  const { getOrCreateAccessKey } = await import("../src/server/evento/acceso.ts");
  const { chooseGate, getEventGate, getEventPool, isOpen } = await import("../src/server/presencia/tablas.ts");
  const { stationCodesExpired } = await import("../src/lib/station-code.ts");
  const { SYNC_BATCH_SIZE, nextBatchSize } = await import("../src/lib/escaner-api.ts");
  const { scannerKeyField } = await import("../src/lib/escaner-presencia.ts");
  const { bytesToBase64url } = await import("../src/lib/qr-codec.ts");
  if (solanaEnabled()) throw new Error("this replay runs on Stellar, and RUMBO_CHAIN says solana");

  const code = { gate: net.loadContract("gate"), pool: net.loadContract("pool"), pass: net.loadContract("pass") };
  const request = appRequest(appClient(base));
  const repo = getRepo();
  const asset = getTestAsset();
  const balance = (who) => net.balanceOf(asset.contract, who);
  const server = getSponsor();
  /** La misma llave para el mismo evento, corrida tras corrida, sin guardarla en ningún lado. */
  const keyFor = (slug, who) => Keypair.fromRawEd25519Seed(createHmac("sha256", server.rawSecretKey()).update(`rumbo:replay:${slug}:${who}`).digest());

  // ---------- 2. El evento ----------

  title("2. The organizer publishes the workshop, with the door that a sponsor can pay by");
  const poolOf = async (event) => {
    const [gate, pool] = await Promise.all([getEventGate(event.id), getEventPool(event.id)]);
    return isOpen(pool) ? { ...pool, contract: gate.poolContract, read: () => net.read(code.pool, gate.poolContract, "pool", { id: pool.poolId }) } : null;
  };
  /** El que quedó a medias, o uno nuevo. Sin --slug, uno terminado se deja como está y se hace otro. */
  async function findEvent() {
    const fixed = args.slug ?? (args.base ? DEFAULT_SLUG : null);
    for (let n = 1; ; n++) {
      const slug = fixed ?? (n === 1 ? DEFAULT_SLUG : `${DEFAULT_SLUG}-${n}`);
      const organizer = keyFor(slug, "organizer");
      const event = await repo.getEventBySlug(slug);
      if (!event) return { organizer, event: null, slug };
      const ours = event.organizerAccount === organizer.publicKey();
      const finished = ours && (await (await poolOf(event))?.read())?.closed;
      if (ours && (finished ? fixed : !stationCodesExpired(event))) return { organizer, event, slug };
      if (fixed) throw new Error(ours ? `/e/${slug} was left halfway and its door already closed. Start another one with --slug` : `/e/${slug} is another event. Choose a different name with --slug`);
    }
  }
  const found = await findEvent();
  const { organizer, slug } = found;
  let { event } = found;
  if (event) say(`/e/${slug} already exists: it continues from where it was`);
  else {
    const now = Date.now();
    const length = (minuteOf(day.event.ends) - minuteOf(day.event.starts)) * 60_000;
    event = await repo.createEvent({ slug, name: TEXT.name, description: TEXT.description, startsAt: new Date(now).toISOString(), endsAt: new Date(now + length).toISOString(), place: day.event.city, organizerName: "Rumbo", organizerAccount: organizer.publicKey(), capacity: day.confirmed, published: false });
  }
  if (!event.published) {
    await chooseGate(event.id);
    if ((await repo.listTicketTypes(event.id)).length === 0) await repo.createTicketType({ eventId: event.id, name: TEXT.ticket, priceUsdc: 0, sortOrder: 0 });
  }
  const panel = `/api/admin/${slug}`;
  const key = `k=${await getOrCreateOrganizerKey(event.id)}`;
  await request("the panel", `${panel}?${key}`).catch((error) => {
    throw error.status === 404 || error.status === 401 ? new Error(`the app at ${base} does not know the event that was just created: this terminal and that app use different databases`) : error;
  });
  canContinue = !ownServer;
  await patiently("the organizer's account", async () => {
    await net.fund(organizer.publicKey());
    if (!(await walletChain.hasTestTrustline(organizer.publicKey()))) await net.acceptAsset(organizer, asset.asset);
  });
  await until("publishing", () => request("publishing", `${panel}/publicar?${key}`, {}), (step) => step.published && step.done === step.total);
  event = await repo.getEventBySlug(slug);
  const [ticket] = await repo.listTicketTypes(event.id);
  const { contractId: gate } = await getEventGate(event.id);
  say(`"${event.name}" is published, with ${day.confirmed} seats, and its description says that it is a replay`);
  note(`${base}/e/${slug}?lang=en`);

  // ---------- 3. Los pases ----------

  title(`3. ${day.confirmed} invented guests register at the same moment`);
  const passes = async () => new Map((await repo.listPassesWithPerson(event.id)).filter(({ pass }) => pass.status !== "pending").map(({ pass, person }) => [person.email, pass]));
  let issued = await passes();
  for (let round = 0; ; round++) {
    const missing = guests.filter(({ email }) => !issued.has(email));
    if (missing.length === 0) break;
    if (round === 6) throw new Error(`${missing.length} guests did not get their pass`);
    if (round > 0) {
      note(`${missing.length} are still missing. Trying again`);
      await sleep(5000 * round);
    }
    let done = issued.size;
    await Promise.all(missing.map(async ({ number, name, email }) => {
      const result = await registerForEvent({ slug, ticketTypeId: ticket.id, name, email, lang: args.lang, clientKey: `replay-${slug}-${number}` }).catch((error) => ({ kind: "failed", reason: error.message }));
      if (result.kind === "failed") return note(`${name}: ${result.reason}`);
      done++;
      if (done % 10 === 0 || done === guests.length) say(`${done} of ${guests.length} have their pass`);
    }));
    issued = await passes();
  }
  say(`${issued.size} passes on the network, numbered 1 to ${issued.size}`);
  note(explorer("contract", ticket.contractId));

  // Desde acá este guion ya no manda nada con las cuentas del servidor: todo lo hace la app.
  globalThis.fetch = networkFetch;

  // ---------- 4. El pozo y los celulares ----------

  title(`4. A test sponsor deposits ${PER_PERSON} USDC per confirmed guest, and the phones get ready`);
  await until("opening the pool", () => request("opening the pool", `${panel}/auspicio?${key}`, { action: "open", perPerson: PER_PERSON, maxPeople: day.confirmed, advance: "0" }), ({ state }) => state?.status === "open", 300);
  const pool = await poolOf(event);
  const poolPath = `/pozo/${pool.contract}/${pool.poolId}`;
  const sponsorship = async () => (await request("the panel", `${panel}/auspicio?${key}`)).state;
  say(`${day.confirmed} USDC went in. The pool pays ${PER_PERSON} for each person that two phones sign for`);
  note(`${base}${poolPath}?lang=en`);

  /** Quién ya está adentro y con su lectura guardada: a esa persona no hay que leerla de nuevo. */
  async function progress() {
    const inside = new Set((await repo.listCheckIns(event.id)).filter((c) => c.synced || c.duplicate).map((c) => c.passId));
    const read = new Set((await getDb().all("SELECT DISTINCT pass_id FROM presences WHERE event_id = ? AND status <> 'invalid'", [event.id])).map((row) => String(row.pass_id)));
    return (guest) => ({ inside: inside.has(issued.get(guest.email).id), done: inside.has(issued.get(guest.email).id) && read.has(issued.get(guest.email).id) });
  }
  let stateOf = await progress();
  let due = arrivals.filter((guest) => !stateOf(guest).done);
  const phones = new Map();
  await each(due, pause ? 1 : 4, async ({ number, name, email }) => {
    const { id } = issued.get(email);
    const k = await getOrCreateAccessKey(id);
    const { live } = await request(`${name}'s pass`, `/api/pase/${id}?k=${encodeURIComponent(k)}&fuente=base`);
    const phone = phoneKey(keyFor(slug, `phone-${number}`));
    const { certificate } = await request(`${name}'s phone`, `/api/pase/${id}/llave`, { k, publicKey: bytesToBase64url(phone.publicKey) });
    phones.set(email, { live, phone: { key: phone, certificate } });
    if (phones.size % 10 === 0 || phones.size === due.length) say(`${phones.size} of ${due.length} phones made their key, and the event certified it`);
  });

  if (due.length > 0) {
    const device = phoneKey(keyFor(slug, "door"));
    const door = (await ensureStationCodes(event, repo)).find((s) => s.kind === "gate").code;
    const opened = await request("opening the door", "/api/scan/open", { code: door, scannerId: "door-phone", ...scannerKeyField(device) });
    const sync = (items, snapshot) => request("syncing the door", "/api/scan/sync", { token: opened.session.token, items, snapshot, ...scannerKeyField(device) });
    const atTheDoor = doorPhone(opened, { eventId: event.id, code: door, device });
    atTheDoor.snapshot = (await sync([], true)).snapshot;
    if (atTheDoor.snapshot.gate.key !== "active") {
      await request("authorizing the phone at the door", `${panel}/auspicio?${key}`, { action: "authorize", key: scannerKeyField(device).scannerKey });
      atTheDoor.snapshot = (await sync([], true)).snapshot;
    }
    if (atTheDoor.snapshot.gate.key !== "active") throw new Error(`the phone at the door should be authorized, and it is "${atTheDoor.snapshot.gate.key}"`);
    say("The organizer authorizes one phone at the door");

    // ---------- 5. El día ----------

    title(`5. The day, ${args.speed === 1 ? "at the real pace" : `${args.speed} times faster`}. The hours are the ones of that Saturday`);
    let entered = arrivals.length - due.length;
    if (entered > 0) note(`${people(entered)} got in before the cut. It continues from ${due[0].minute}`);
    const queue = [];
    let doorOpen = true;
    const shownAsIn = new Set(arrivals.filter((guest) => !due.includes(guest)).map((guest) => guest.email));

    /** El celular de la puerta lee a cada persona en su minuto, y lo leído va a su cola. */
    async function readEveryone(list, speed) {
      const start = Date.now();
      const from = minuteOf(list[0].minute);
      const minutes = [...new Set(list.map(({ minute }) => minute))];
      for (const [i, minute] of minutes.entries()) {
        const group = list.filter((guest) => guest.minute === minute);
        const at = start + ((minuteOf(minute) - from) * 60_000) / speed;
        const quiet = i > 0 ? minuteOf(minute) - minuteOf(minutes[i - 1]) : 0;
        if (quiet > 5 && at - Date.now() > 3000) console.log(`         no entries for ${quiet} minutes${speed === 1 ? "" : ` (${Math.round((at - Date.now()) / 1000)} s here)`}`);
        for (const [n, guest] of group.entries()) {
          await sleep(Math.max(0, at + (n * 60_000) / speed / group.length - Date.now()));
          const show = async (again) => atTheDoor.read(await shows(phones.get(guest.email)), { again });
          let reading = await show(stateOf(guest).inside);
          if (reading.verdict.kind === "already" && !reading.item) {
            // Al cortarse, la app seguía con lo último que le mandó la puerta: puede haber terminado recién.
            stateOf = await progress();
            if (!stateOf(guest).done) reading = await show(true);
          }
          const { verdict, item, note: counts } = reading;
          if (!item && verdict.kind !== "already") throw new Error(`the phone at the door did not let ${guest.name} in: ${verdict.kind} ${verdict.reason ?? ""}`);
          if (item && counts !== "cuenta") throw new Error(`the phone at the door says that ${guest.name} does not count: ${counts}`);
          if (item) queue.push(item);
          shownAsIn.add(guest.email);
        }
        entered = shownAsIn.size;
        console.log(`  ${minute}  ${`${group.length} ${i === 0 && entered === group.length ? "" : "more "}${group.length === 1 ? "gets" : "get"} in, ${entered} so far`.padEnd(28)}${"#".repeat(entered)}${".".repeat(day.confirmed - entered)}`);
      }
      doorOpen = false;
    }

    /** Lo que hace el escáner con su cola: manda de a cuantas le diga el servidor, y lo que no se confirmó va de nuevo. */
    async function sendQueue() {
      let size = SYNC_BATCH_SIZE;
      for (let stuck = 0; doorOpen || queue.length > 0; ) {
        if (queue.length === 0) {
          await sleep(200);
          continue;
        }
        const batch = queue.slice(0, size);
        const answer = await sync(batch, false);
        size = nextBatchSize(size, answer);
        for (const { clientId, status, error } of answer.results) {
          if (status === "rejected") throw new Error(`the server did not accept an entry: ${error}`);
          if (status !== "retry") queue.splice(queue.findIndex((item) => item.clientId === clientId), 1);
        }
        stuck = answer.results.every(({ status }) => status === "retry") ? stuck + 1 : 0;
        if (stuck === 30) throw new Error(`the network does not confirm the entries (${answer.results[0].error})`);
        if (stuck > 0) await sleep(Math.min(60_000, 3000 * stuck));
      }
    }

    /** Cuenta en pantalla lo que va pagando el pozo. Mirarlo también retoma un pago que se haya cortado. */
    async function watchPool() {
      let paid = 0;
      let lastChange = Date.now();
      while (doorOpen || queue.length > 0 || (paid < entered && Date.now() - lastChange < 180_000)) {
        await sleep(args.speed === 1 ? 10_000 : 3000);
        if (paid === entered) continue;
        const { numbers } = await sponsorship();
        if (!numbers || numbers.released === paid) continue;
        paid = numbers.released;
        lastChange = Date.now();
        console.log(`         the pool has paid ${paid} USDC, for ${people(numbers.people)}`);
      }
    }

    await Promise.all([readEveryone(due, args.speed), sendQueue(), watchPool()]);
    // Quien entró y quedó sin su lectura, porque algo se cortó justo ahí, muestra otra vez su celular.
    for (let round = 0; round < 3; round++) {
      stateOf = await progress();
      due = arrivals.filter((guest) => !stateOf(guest).done);
      if (due.length === 0) break;
      note(`${people(due.length)} did not count yet. The phone at the door reads them again`);
      doorOpen = true;
      await Promise.all([readEveryone(due, 240), sendQueue(), watchPool()]);
    }
  } else note("Everyone who came is already in");

  // ---------- 6. El cierre ----------

  title("6. The end of the day: the organizer closes the pool, and the rest goes back to the sponsor");
  const { closed } = await pool.read();
  const before = closed ? null : await balance(pool.sponsor);
  if (!closed) {
    await until("counting everyone", sponsorship, ({ numbers }) => numbers?.people === day.entered && numbers.released === day.entered, 300);
    await patiently("closing the pool", async () => {
      // Puede haber entrado y que se perdiera la respuesta.
      if (!(await pool.read()).closed) await net.invoke(organizer, code.pool, pool.contract, "cancel", { id: pool.poolId });
    });
  }
  const back = day.confirmed - day.entered;
  const [app, { numbers }, pass, counter, chain, organizerHas, sponsorHas] = await Promise.all([
    request("the panel", `${panel}?${key}`),
    sponsorship(),
    net.read(code.pass, ticket.contractId, "info", {}),
    net.read(code.gate, gate, "station", { id: pool.station }),
    pool.read(),
    balance(organizer.publicKey()),
    balance(pool.sponsor),
  ]);
  const rows = [
    ["Passes", day.confirmed, app.counters.issued, pass.issued, null],
    ["People in", day.entered, app.counters.checkedIn, pass.checked_in, null],
    ["People counted by two phones", day.entered, numbers?.people, counter.count, null],
    ["USDC paid to the organizer", day.entered, numbers?.released, usdc(chain.released), usdc(organizerHas)],
    ["USDC back to the sponsor", back, numbers?.refund, usdc(chain.refunded), before === null ? null : usdc(sponsorHas - before)],
  ];
  console.log(`\n  ${"".padEnd(30)}${["Expected", "The app", "Contracts", "Balances"].map((head) => head.padStart(11)).join("")}`);
  for (const [what, ...values] of rows) console.log(`  ${what.padEnd(30)}${values.map((value) => String(value ?? "").padStart(11)).join("")}`);
  const wrong = rows.filter(([, wanted, ...values]) => values.some((value, i) => (value === null ? i < 2 : String(value) !== String(wanted))));
  if (wrong.length > 0 || !chain.closed) throw new Error(`these do not match: ${wrong.map(([what]) => what).join(", ") || "the pool is still open"}`);

  // ---------- Lo que quedó ----------

  const { path: reportPath } = await request("sharing the report", `${panel}/informe?${key}`, { action: "share" });
  const page = await request("the page of the pool", `${poolPath}?lang=en`);
  if (!page.includes(`${day.entered} of ${day.confirmed}`)) throw new Error(`the public page of the pool does not say ${day.entered} of ${day.confirmed}`);
  await request("the report", `${reportPath}?lang=en`);
  const moves = await poolMoves(pool);
  const payments = moves.filter((move) => move.name === "released");
  const biggest = payments.reduce((a, b) => (b.amount > a.amount ? b : a), payments[0]);
  const refund = moves.find((move) => move.name === "pool_closed");
  const [entry] = (await repo.listCheckIns(event.id)).filter((c) => c.synced && c.txHash);
  if (!biggest || !refund || !entry) throw new Error("the network no longer has the transactions of this run to show");
  const tx = (hash) => `[\`${hash.slice(0, 8)}\`](${explorer("tx", hash)})`;
  const contract = (id) => `[\`${id}\`](${explorer("contract", id)})`;
  // En una app publicada, el enlace que se comparte es el de siempre y no el del despliegue.
  const site = args.base && /^https:/.test(process.env.NEXT_PUBLIC_BASE_URL ?? "") ? process.env.NEXT_PUBLIC_BASE_URL.replace(/\/+$/, "") : base;

  console.log(`
To copy:

| What | How many | On the network |
|---|---|---|
| Passes | ${day.confirmed} | ${contract(ticket.contractId)} |
| People in. The link is the first entry | ${day.entered} | ${tx(entry.txHash)} |
| Counted by two phones | ${day.entered} | ${contract(gate)} |
| Deposited in the pool, ${PER_PERSON} USDC per person | ${day.confirmed} USDC | ${contract(pool.contract)} |
| Paid to the organizer, in ${payments.length} ${payments.length === 1 ? "payment" : "payments"}. The link is the biggest one, for ${people(Number(biggest.amount / UNIT))} | ${day.entered} USDC | ${tx(biggest.hash)} |
| Back to the sponsor | ${back} USDC | ${tx(refund.hash)} |

  The pool      ${site}${poolPath}?lang=en${ownServer ? `\n                ${PUBLISHED}${poolPath}?lang=en   (this one works after the app closes)` : ""}
  The report    ${site}${reportPath}?lang=en
  The event     ${site}/e/${slug}?lang=en
  Contracts     the pool ${explorer("contract", pool.contract)} (pool ${pool.poolId})
                the door ${explorer("contract", gate)}
                the passes ${explorer("contract", ticket.contractId)}
  Transactions  one entry ${explorer("tx", entry.txHash)}
                one payment for ${people(Number(biggest.amount / UNIT))} ${explorer("tx", biggest.hash)}
                the refund ${explorer("tx", refund.hash)}`);
}

/** Lo que la red anotó de ese pozo desde que se abrió: cada pago y el cierre. */
async function poolMoves(pool) {
  const opened = await net.server.getTransaction(pool.openTx);
  const { latestLedger, oldestLedger } = await net.server.getHealth();
  let where = { startLedger: opened.ledger ?? oldestLedger };
  const moves = [];
  // De a tramos: el nodo mira una cantidad fija de ledgers por pedido, y un tramo puede venir vacío.
  for (let page = 0; page < 30; page++) {
    const { events, cursor } = await net.server.getEvents({ ...where, filters: [{ type: "contract", contractIds: [pool.contract] }], limit: 200 });
    for (const { topic, value, txHash } of events) {
      const [name, id] = topic.map(scValToNative);
      if (id === pool.poolId) moves.push({ name, hash: txHash, ...scValToNative(value) });
    }
    if (moves.some((move) => move.name === "pool_closed") || !cursor || Number(BigInt(cursor.split("-")[0]) >> 32n) >= latestLedger) break;
    where = { cursor };
  }
  return moves;
}

process.on("SIGINT", () => {
  stopApp();
  if (canContinue && !finished) console.error("\nCut. Run the same command again, and it continues from here.");
  process.exit(finished ? 0 : 130);
});

let finished = false;
try {
  await main();
  finished = true;
  console.log(`\nALL EXACT in ${elapsed()} s: ${day.confirmed} passes, ${day.entered} people in, ${day.entered} USDC paid and ${day.confirmed - day.entered} back.`);
} catch (error) {
  const cause = net.connectionProblem()?.message;
  console.error(`\nIt did not finish. ${error?.message ?? error}${cause ? `\nAt some point the Stellar testnet did not answer: ${cause} See https://status.stellar.org` : ""}`);
  if (canContinue) console.error("Run the same command again, and it continues from where it was.");
  if (appLog()) console.error(`The end of the app's log:\n${appLog()}`);
}
await close().catch(() => undefined);
if (finished && ownServer && process.stdout.isTTY) {
  console.log("The links to localhost work until you press Ctrl+C.");
  setInterval(() => undefined, 60_000);
} else {
  stopApp();
  process.exit(finished ? 0 : 1);
}
