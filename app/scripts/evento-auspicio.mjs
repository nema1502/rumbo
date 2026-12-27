// Crea el evento de muestra público con un auspicio que paga por persona ya abierto: quien quiera se inscribe, pasa por la
// puerta con otra pestaña u otro celular, y ve en la página del pozo que contó una persona más. Cualquier celular que abra
// la puerta con su código cuenta sin que nadie lo autorice: eso solo lo prende este guion, y las pantallas lo dicen.
//
//   node scripts/evento-auspicio.mjs [--slug pasa-por-la-puerta] [--lang en] [--days 30]
//
// Se puede correr las veces que haga falta: lo que ya está no se crea ni se paga de nuevo, y si se cortó a la mitad sigue
// desde ahí. Usa la base y las llaves de .env.local, y solo la red de prueba. La primera vez tarda un par de minutos. En
// Postgres hace falta la migración 032 (pnpm db:migrate).
import { parseArgs } from "node:util";
import { APP_DIR, loadEnv } from "./lib/env.mjs";

const { values: args } = parseArgs({ options: { slug: { type: "string", default: "pasa-por-la-puerta" }, lang: { type: "string", default: "es" }, days: { type: "string", default: "30" } } });
const days = Number(args.days);
if (!Number.isInteger(days) || days < 1 || days > 360) {
  console.error("--days has to be a number from 1 to 360");
  process.exit(2);
}
process.chdir(APP_DIR);
loadEnv();

const { closeDb } = await import("../src/server/base/index.ts");
const { getRepo } = await import("../src/server/repo.ts");
const { solanaEnabled } = await import("../src/server/solana/index.ts");
const { publishEvent } = await import("../src/server/kit/publicar.ts");
const { ensureStationCodes } = await import("../src/server/panel.ts");
const { formatStationCode, stationCodesExpired } = await import("../src/lib/station-code.ts");
const { chooseGate, getEventGate } = await import("../src/server/presencia/tablas.ts");
const { countPeople } = await import("../src/server/presencia/contar.ts");
const { openEventPool, sponsorshipState } = await import("../src/server/presencia/pozo-evento.ts");

const SAMPLE = {
  es: { name: "Pasá por la puerta", description: "Un evento de muestra. Inscribite gratis, abrí la puerta con el código en otra pestaña o en otro celular y leé tu credencial: por cada persona que entra, el auspicio paga 1 USDC de prueba.", organizer: "Rumbo", ticket: "Inscripción" },
  en: { name: "Walk through the door", description: "A sample event. Sign up for free, open the door with the code in another tab or on another phone, and read your pass: for each person who gets in, the sponsor pays 1 test USDC.", organizer: "Rumbo", ticket: "Registration" },
};
const CAPACITY = 500;
const POOL = { perPerson: "1", maxPeople: 100, advance: "0" };

async function main() {
  if (solanaEnabled()) throw new Error("this event only exists on Stellar, and RUMBO_CHAIN says solana");
  const sample = SAMPLE[args.lang] ?? SAMPLE.es;
  const repo = getRepo();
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
  if ((await repo.listTicketTypes(event.id)).length === 0) await repo.createTicketType({ eventId: event.id, name: sample.ticket, priceUsdc: 0, sortOrder: 0 });

  console.log("Publishing it: the contract of its door and the one of its passes...");
  const published = await publishEvent(repo, event);
  if (!published.ok) throw new Error(`it could not be published (${published.reason}). ${published.detail ?? ""}`);
  console.log("Opening the pool: a test sponsor buys the USDC, opens its station and deposits...");
  const opened = await openEventPool(event, POOL);
  if (!opened.ok) throw new Error(`the pool could not be opened (${opened.error}). Run this again: it continues from where it was`);
  await countPeople(event.id);

  const door = (await ensureStationCodes(event, repo)).find((s) => s.kind === "gate");
  const { path } = await sponsorshipState(event.id, { chain: false });
  const base = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
  console.log(`
Done.
  Sign up:         ${base}/e/${event.slug}
  Open the door:   ${base}/scan   with the code ${formatStationCode(door.code)}
  The pool:        ${base}${path}
For the organizer's panel: node scripts/panel-clave.mjs ${event.slug}`);
}

try {
  await main();
} catch (error) {
  console.error(`\nIt did not finish: ${error?.message ?? error}`);
  process.exitCode = 1;
}
// Con Postgres el pool deja las conexiones abiertas un rato: se cierra, así el script termina enseguida.
await closeDb();
