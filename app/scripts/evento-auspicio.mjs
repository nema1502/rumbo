// Crea el evento de muestra completo, para que quien llega haga los dos lados sin leer nada: inscripción gratis y entrada paga con
// almuerzo, polera para todos, la puerta de dos firmas con su auspicio abierto (1 USDC de prueba por persona, hasta 400), catorce
// personas inventadas (casi todas entraron, votaron y retiraron su polera, con transacciones de verdad), una votación abierta, y el
// informe compartido. Cualquier celular que abra su puerta cuenta sin que nadie lo autorice, y los códigos de sus puestos están a la
// vista: eso solo lo prende este guion, y las pantallas dicen que es de muestra.
//
//   node scripts/evento-auspicio.mjs [--slug pasa-por-la-puerta] [--lang en] [--days 30]        (o pnpm demo:sponsor)
//
// Se puede correr las veces que haga falta: lo que ya está no se crea ni se paga de nuevo, y si se cortó a la mitad sigue
// desde ahí. Convive con el evento de muestra de pnpm seed. Usa la base y las llaves de .env.local, y solo la red de prueba. La
// primera vez tarda unos cuatro minutos. En Postgres hacen falta las migraciones al día (pnpm db:migrate).
// Con --from-demo lo llama pnpm demo, que levanta la app al mismo tiempo: anota a cuatro personas en vez de catorce y no repite los
// enlaces.
import { createHmac } from "node:crypto";
import { parseArgs } from "node:util";
import { Keypair } from "@stellar/stellar-sdk";
import { APP_DIR, demoBase, loadEnv } from "./lib/env.mjs";

const { values: args } = parseArgs({
  options: { slug: { type: "string", default: "pasa-por-la-puerta" }, lang: { type: "string", default: "en" }, days: { type: "string", default: "30" }, "from-demo": { type: "boolean", default: false } },
});
const days = Number(args.days);
if (!Number.isInteger(days) || days < 1 || days > 360) {
  console.error("--days has to be a number from 1 to 360");
  process.exit(2);
}
process.chdir(APP_DIR);
loadEnv();
// Con pnpm demo prendida, la app manda con su cuenta al mismo tiempo, y dos procesos no se pueden turnar una: este paga con una
// propia, nueva. La votación queda a nombre de la de la app, que es la que la cierra.
const ownPayer = args["from-demo"] || ((process.env.RUMBO_REPO || "sqlite") === "sqlite" && demoBase() !== null);
const appAccount = process.env.STELLAR_SPONSOR_SECRET && Keypair.fromSecret(process.env.STELLAR_SPONSOR_SECRET).publicKey();
if (ownPayer) {
  process.env.STELLAR_GATE_SECRET ||= process.env.STELLAR_SPONSOR_SECRET;
  process.env.STELLAR_SPONSOR_SECRET = Keypair.random().secret();
}
// Los correos de esta gente no son de nadie.
globalThis.__rumboMailer = { kind: "dev", send: async () => ({ id: "sin-correo" }) };

const { closeDb, dataEngine } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { fundWithFriendbot, getSponsor, sendingLanes } = await import("../src/server/stellar.ts");
const { solanaEnabled } = await import("../src/server/solana/index.ts");
const { publishEvent } = await import("../src/server/kit/publicar.ts");
const { ensureStationCodes } = await import("../src/server/panel.ts");
const { registerForEvent } = await import("../src/server/evento/inscripcion.ts");
const { loadCredentialUnchecked } = await import("../src/server/evento/credencial.ts");
const { networkChain, processScanItems, scanStations } = await import("../src/server/escaner.ts");
const { getEventPublicKey } = await import("../src/server/qr-keys.ts");
const { createBallot, eventBallots } = await import("../src/server/voto/votacion.ts");
const { reportPath, shareReport } = await import("../src/server/informe/compartido.ts");
const { chooseGate, getEventGate, hasReading } = await import("../src/server/presencia/tablas.ts");
const { certifyPhone, scanGate } = await import("../src/server/presencia/puerta.ts");
const { countPeople } = await import("../src/server/presencia/contar.ts");
const { sampleDoor } = await import("../src/server/presencia/muestra.ts");
const { openEventPool } = await import("../src/server/presencia/pozo-evento.ts");
const { nuevaEntrada } = await import("../src/lib/cola.ts");
const { withProof } = await import("../src/lib/escaner-presencia.ts");
const { sampleName } = await import("../src/lib/nombres-muestra.ts");
const { makeT } = await import("../src/i18n/index.ts");
const { currentPayload } = await import("../src/lib/qr-celular.ts");
const { bytesToBase64url } = await import("../src/lib/qr-codec.ts");
const { verifyQrSignature } = await import("../src/lib/qr-verify.ts");
const { formatStationCode, stationCodesExpired } = await import("../src/lib/station-code.ts");
const { MINIMO_ANOTADOS } = await import("../src/lib/voto/minimo.ts");
const { voteOf } = await import("./lib/day-vote.mjs");
const { lanesOf, patiently } = await import("./lib/patience.mjs");

const SAMPLE = {
  es: {
    name: makeT("es")("muestra.evento.titulo"),
    description: "Un evento de muestra, para probar Rumbo de los dos lados: quien llega y quien atiende.",
    organizer: "La comunidad",
    free: "Inscripción",
    paid: "Con almuerzo",
    shirt: ["Polera", "Stand de la comunidad"],
    lunch: ["Almuerzo", "Mesa del almuerzo"],
    question: "¿Qué proyecto se lleva el premio del público?",
    projects: ["Quinua Labs", "Código Selva", "Los Cóndores"],
  },
  en: {
    name: makeT("en")("muestra.evento.titulo"),
    description: "A sample event, to try both sides of Rumbo: the people who arrive and the people at the door.",
    organizer: "The community",
    free: "Registration",
    paid: "With lunch",
    shirt: ["T-shirt", "Community stand"],
    lunch: ["Lunch", "Lunch table"],
    question: "Which project wins the audience award?",
    projects: ["Quinua Labs", "Jungle Code", "The Condors"],
  },
};
const CAPACITY = 500;
const LUNCH_PRICE = 10;
/** Cada visita ocupa un lugar del auspicio, y el evento de muestra publicado lo prueba mucha gente. */
const PLACES = args["from-demo"] ? 100 : 400;
/** Cuántas entraron: con su voto, el de quien prueba el evento ya es secreto. */
const INSIDE = MINIMO_ANOTADOS.desde;
/** Hasta dónde llegó cada una: las últimas todavía no fueron. Quien pagó, almorzó. */
const PEOPLE = Array.from({ length: args["from-demo"] ? 4 : INSIDE + 4 }, (_, n) => ({ name: sampleName(n * 7), entered: n < INSIDE, shirt: n < 7, paid: n === 2 || n === 5 }));
/** Con cuánta gente en la lista se puede votar. */
const OPENS_WITH = 3;
/** Cuántas se inscriben a la vez: cada una le pide una cuenta a friendbot. */
const AT_ONCE = 4;
const RETRY_MS = 6000;
const TRIES = 6;

const repo = getRepo();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const inTurns = async (list, size, work) => {
  for (let i = 0; i < list.length; i += size) await Promise.all(list.slice(i, i + size).map(work));
};

/** El evento con sus dos entradas y sus mesas. Lo que ya está, queda. */
async function prepareEvent(sample) {
  let event = await repo.getEventBySlug(args.slug);
  if (!event) {
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + days * 86_400_000);
    event = await repo.createEvent({ slug: args.slug, name: sample.name, description: sample.description, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), place: "Santa Cruz de la Sierra", organizerName: sample.organizer, capacity: CAPACITY, published: false });
    console.log(`Created   The event: ${event.name} (/e/${event.slug})`);
  } else {
    // Un evento de verdad con ese nombre no se toca, y uno sin publicar que no hizo este guion tampoco.
    const gate = await getEventGate(event.id);
    if ((gate && !gate.autoAuthorize) || (!gate && (event.published || (await repo.listTicketTypes(event.id)).length > 0))) throw new Error(`/e/${event.slug} is another event. Choose a different name with --slug`);
    if (stationCodesExpired(event)) throw new Error(`/e/${event.slug} is already over. Create another one with --slug`);
    console.log(`Exists    The event: ${event.name} (/e/${event.slug})`);
  }
  await chooseGate(event.id, { autoAuthorize: true });

  let tickets = await repo.listTicketTypes(event.id);
  if (!tickets.some((t) => t.priceUsdc === 0)) await repo.createTicketType({ eventId: event.id, name: sample.free, priceUsdc: 0, sortOrder: 0 });
  if (!tickets.some((t) => t.priceUsdc > 0)) await repo.createTicketType({ eventId: event.id, name: sample.paid, priceUsdc: LUNCH_PRICE, sortOrder: 1 });
  tickets = await repo.listTicketTypes(event.id);
  const free = tickets.find((t) => t.priceUsdc === 0);
  const paid = tickets.find((t) => t.priceUsdc > 0);
  // La polera primero: es la mesa que sigue a la puerta. El número es con el que se canjea en el contrato de cada entrada.
  const benefits = await repo.listBenefits(event.id);
  for (const [sortOrder, kind, [name, station], links] of [[0, "merch", sample.shirt, [free, paid]], [1, "lunch", sample.lunch, [paid]]]) {
    const benefit = benefits.find((b) => b.kind === kind) ?? (await repo.createBenefit({ eventId: event.id, name, kind, station, sortOrder }));
    // Unirlo dos veces no hace nada, y así no queda suelto si el guion se cortó justo acá.
    for (const ticket of links) await repo.linkBenefit(ticket.id, benefit.id, sortOrder);
  }
  const [shirt, lunch] = await repo.listBenefits(event.id);
  return { event, free, paid, shirt, lunch };
}

/** Una llave como la que hace cada celular. Vive lo que dura este guion. */
function newPhone() {
  const keypair = Keypair.random();
  return { publicKey: new Uint8Array(keypair.rawPublicKey()), sign: async (message) => new Uint8Array(keypair.sign(Buffer.from(message))) };
}

/** Lleva a la red lo que leyó un puesto, con el código del servidor, y vuelve a probar lo que la red no confirmó. */
async function record(event, station, items) {
  let pending = items;
  for (let i = 0; pending.length > 0; i++) {
    if (i === TRIES) throw new Error("the network did not confirm some check-ins");
    if (i > 0) await sleep(RETRY_MS);
    const results = await processScanItems(repo, event, station, pending, networkChain, await sendingLanes());
    const refused = results.find((r) => r.status === "rejected");
    if (refused) throw new Error(`a check-in was refused (${refused.error})`);
    pending = pending.filter((item) => results.some((r) => r.clientId === item.clientId && r.status === "retry"));
  }
}

/** Las personas de muestra: se inscriben, y algunas pasan por la puerta y por la mesa, como con dos celulares de verdad. */
async function bringPeople({ event, free, paid, shirt, lunch }, people) {
  await inTurns(people, AT_ONCE, async (person) => {
    const email = `${person.name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(" ", ".")}@example.com`;
    const result = await registerForEvent({ slug: event.slug, ticketTypeId: (person.paid ? paid : free).id, name: person.name, email, lang: args.lang });
    if (!result.pass) throw new Error(`${person.name} could not register (${result.reason ?? result.kind})`);
    person.passId = result.pass.id;
  });

  const stations = await scanStations(repo, event.id);
  const door = stations.find((s) => s.kind === "gate");
  const shirts = stations.find((s) => s.id === shirt.id);
  const lunches = stations.find((s) => s.id === lunch.id);
  const reader = newPhone();
  const eventKey = await getEventPublicKey(event.id);
  /** Lo que registra un puesto al leer esa credencial. El id es siempre el mismo: repetir el guion no la anota dos veces. */
  async function reading(person, station, phone) {
    const { live } = await loadCredentialUnchecked(person.passId, { chain: false });
    const at = Date.now();
    const qr = await currentPayload(live, live.gate, phone, at);
    const isDoor = station.kind === "gate";
    const plain = nuevaEntrada({ eventId: event.id, stationId: station.id, action: isDoor ? "checkin" : "redeem", passId: person.passId, benefitId: isDoor ? null : station.id, scannerId: "sample", qr, at });
    const item = { ...plain, clientId: `sample-${person.passId}-${isDoor ? "door" : station.id}` };
    if (!isDoor) return item;
    const gate = await scanGate(event.id, { scannerKey: null });
    const { signed } = await verifyQrSignature(qr, eventKey, gate);
    return withProof(item, gate, signed, reader);
  }

  const entering = [];
  const picking = { [shirt.id]: [], [lunch.id]: [] };
  for (const person of people.filter((p) => p.entered)) {
    const view = await repo.getPassView(person.passId);
    if (!(await hasReading(event.id, person.passId))) {
      const key = newPhone();
      const certified = await certifyPhone(view, bytesToBase64url(key.publicKey));
      entering.push(await reading(person, door, certified.ok ? { key, certificate: certified.certificate } : null));
    }
    const picked = (await repo.listRedemptionsForPass(person.passId)).map((r) => r.benefitId);
    for (const table of [...(person.shirt ? [shirts] : []), ...(person.paid ? [lunches] : [])]) if (!picked.includes(table.id)) picking[table.id].push(await reading(person, table, null));
  }
  await record(event, door, entering);
  await record(event, shirts, picking[shirt.id]);
  await record(event, lunches, picking[lunch.id]);
  // Si un corte cayó entre anotar una entrada y decir que la persona está adentro, acá se completa: sin eso no puede votar.
  for (const person of people.filter((p) => p.entered)) {
    if ((await repo.getPass(person.passId)).status === "checked_in") continue;
    const entry = (await repo.listCheckInsForPass(person.passId)).find((c) => c.synced);
    if (entry) await repo.updatePass(person.passId, { status: "checked_in", checkedInAt: entry.scannedAt });
  }
  await countPeople(event.id);
}

/** Con la misma llave, los mismos secretos: si el guion se corta, nadie se anota dos veces. Nadie más los puede calcular. */
const seedFor = (who) => createHmac("sha256", process.env.STELLAR_GATE_SECRET || process.env.STELLAR_SPONSOR_SECRET).update(`rumbo:sample:${args.slug}:${who}`).digest();

/**
 * La votación abierta, y cómo votan en ella las personas de muestra: con la misma prueba que arma un celular. Un voto se esconde
 * entre otros, y sin estos el de quien prueba el evento estaría solo.
 */
async function openVote(event, sample) {
  let ballot = (await eventBallots(event.id)).find((b) => b.status === "open");
  if (!ballot) {
    const result = await createBallot(repo, event, { question: sample.question, options: sample.projects, minEnrolled: OPENS_WITH }, OPENS_WITH, appAccount);
    if (!result.ok) throw new Error(`the vote could not be opened (${result.error})`);
    ballot = result.ballot;
  }
  const passes = {};
  const insist = (what, work) => patiently(what, work, { tries: TRIES, note: console.log });
  const vote = await voteOf({ repo, event, passes, seedFor, insist, lane: lanesOf(AT_ONCE) });
  /** De a una, porque cada una cambia la lista. */
  async function join(people) {
    for (const person of people) {
      passes[person.passId] = { id: person.passId };
      try {
        if (!vote.isEnrolled(person.passId)) await vote.enroll(person.passId);
        person.canVote = true;
      } catch (error) {
        // La anotó una versión anterior de este guion, que no guardaba con qué votar.
        if (!/already_enrolled/.test(error.message)) throw error;
      }
    }
  }
  const cast = (people) => inTurns(people.filter((p) => p.canVote), AT_ONCE, ({ passId }) => vote.vote(passId, seedFor(`choice-${passId}`)[0] % sample.projects.length));
  return { ballot, join, cast };
}

async function main() {
  if (solanaEnabled()) throw new Error("this event only exists on Stellar, and RUMBO_CHAIN says solana");
  if (ownPayer) await fundWithFriendbot(getSponsor().publicKey());
  const sample = SAMPLE[args.lang] ?? SAMPLE.en;
  const all = await prepareEvent(sample);
  const { event } = all;
  await ensureStationCodes(event, repo);
  console.log("Publishing it: the contract of its door and the ones of its passes...");
  const published = await publishEvent(repo, event);
  if (!published.ok) throw new Error(`it could not be published (${published.reason}). ${published.detail ?? ""}`);
  console.log(`Published /e/${event.slug}`);
  const report = reportPath(await shareReport(event.id));

  console.log("Opening the pool: a test sponsor buys the USDC, opens its station and deposits...");
  const opened = await openEventPool(event, { perPerson: "1", maxPeople: PLACES, advance: "0" }, { mostUsdc: PLACES });
  if (!opened.ok) throw new Error(`the pool could not be opened (${opened.error}). Run this again: it continues from where it was`);
  console.log("Opened    The sponsorship: 1 test USDC per person");
  // Con dos anotadas, quien llega ya puede votar: es la tercera.
  const [first, others] = [PEOPLE.slice(0, OPENS_WITH - 1), PEOPLE.slice(OPENS_WITH - 1)];
  console.log(`${first.length} sample people come in and join the list to vote...`);
  await bringPeople(all, first);
  const { ballot, join, cast } = await openVote(await repo.getEventById(event.id), sample);
  await join(first);
  console.log(`And the other ${others.length}...`);
  await bringPeople(all, others);
  console.log("Everyone inside votes, each with a proof like the one a phone makes...");
  await join(others.filter((p) => p.entered));
  await cast(PEOPLE);
  if (args["from-demo"]) return console.log("Ready     The sample event has everything");

  const base = (dataEngine() === "sqlite" && demoBase()) || process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  const { path } = await sampleDoor(event);
  const benefits = await repo.listBenefits(event.id);
  const codes = await ensureStationCodes(event, repo);
  console.log(`
Done. ${PEOPLE.length} sample people: ${PEOPLE.filter((p) => p.entered).length} came in, ${PEOPLE.filter((p) => p.canVote).length} voted and ${PEOPLE.filter((p) => p.shirt).length} have their T-shirt.
  Start here:         ${base}/e/${event.slug}   (the page and the pass guide the rest)
  The sponsorship:    ${base}${path}
  The vote:           ${base}/votacion/${ballot.id}
  The report:         ${base}${report}
  The scanner:        ${base}/scan   with these codes, public on purpose:
${codes.map((c) => `    ${(c.kind === "gate" ? "Gate" : benefits.find((b) => b.id === c.benefitId)?.name ?? "").padEnd(16)}${formatStationCode(c.code)}`).join("\n")}
For the organizer's panel: node scripts/panel-clave.mjs ${event.slug}`);
}

try {
  await main();
} catch (error) {
  console.error(`\nIt did not finish: ${error?.message ?? error}`);
  process.exitCode = 1;
}
// Con Postgres el pool deja las conexiones abiertas un rato, y el que arma los votos sus hilos: se cierran, así el script termina enseguida.
await closeDb();
await globalThis.curve_bls12381?.terminate();
