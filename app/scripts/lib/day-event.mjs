// La preparación del día que corre pnpm day: el evento sale de la plantilla de hackatón, se arma, se publica, se abre su auspicio
// y se inscribe la gente. Todo con las funciones que usa la app, y cada paso se puede repetir: lo que ya está, queda.
//
// Carga módulos del servidor, que miran el entorno: se importa después de armarlo.
import { Operation } from "@stellar/stellar-sdk";
import { registerForEvent } from "../../src/server/evento/inscripcion.ts";
import { shareReport } from "../../src/server/informe/compartido.ts";
import { defaultDraft, isoToLocal, saveDraft } from "../../src/server/kit/borrador.ts";
import { changeEventSlug } from "../../src/server/kit/direccion.ts";
import { registerTeam } from "../../src/server/kit/equipos.ts";
import { createEventFromTemplate, getTemplate } from "../../src/server/kit/plantillas.ts";
import { publishEvent } from "../../src/server/kit/publicar.ts";
import { ensureStationCodes } from "../../src/server/panel.ts";
import { openEventPool } from "../../src/server/presencia/pozo-evento.ts";
import { chooseGate } from "../../src/server/presencia/tablas.ts";
import { fundWithFriendbot, getTestAsset, submitClassic, walletChain } from "../../src/server/stellar.ts";
import { openBooths } from "../../src/server/world/after-publish.ts";
import { saveWorld } from "../../src/server/world/tables.ts";
import { PER_PERSON, STANDS, TABLES } from "./day-plan.mjs";
import { DAY_TEXT } from "./day-text.mjs";
import { each } from "./patience.mjs";

/** Lugares de más, para quien entre a mirar y quiera inscribirse también. */
export const SEATS_TO_SPARE = 50;
/** Lo que lleva preparar todo, más o menos. La hora de inicio que queda es la de cuando abre la puerta. */
const PREPARING_MS = 10 * 60_000;
const TIMEZONE = "America/La_Paz";
/** En órbita, como toda hackatón, y con un color propio. */
const LOOK = { theme: "orbit", accent: "violet", emblem: "code", logoUrl: null };
/** Cuántas personas se inscriben a la vez: una por cada cuenta con la que manda el servidor. */
const LANES = 8;

const final = (message) => Object.assign(new Error(message), { final: true });
const localTime = (ms) => isoToLocal(new Date(ms).toISOString(), TIMEZONE);

/** El evento de esa dirección, si lo hizo este guion. Uno ajeno no se toca. */
export async function findEvent(repo, slug, organizer) {
  const event = await repo.getEventBySlug(slug);
  if (event && event.organizerAccount !== organizer.publicKey()) throw final(`/e/${slug} is another event. Choose a different name with --slug`);
  return event;
}

export async function createEvent(repo, { slug, lang, people, organizer }) {
  const text = DAY_TEXT[lang];
  const draft = await createEventFromTemplate(repo, {
    template: "hackaton",
    lang,
    name: text.name,
    startsAtLocal: localTime(Date.now() + PREPARING_MS),
    timezone: TIMEZONE,
    place: text.place,
    organizerName: text.organizer,
    organizerAccount: organizer.publicKey(),
    capacity: people + SEATS_TO_SPARE,
  });
  const moved = await changeEventSlug(draft, slug);
  if (!moved.ok) throw final(`that address cannot be used (${moved.problem}). Choose a different name with --slug`);
  return repo.getEventBySlug(slug);
}

/** Lo que propone la plantilla para un solo día: sin las comidas del segundo ni la cena, y con polera para todas las personas. */
function oneDay(lang) {
  const draft = defaultDraft(getTemplate("hackaton"), lang);
  const given = TABLES.map(({ key }) => key);
  for (const slot of Object.values(draft.slots)) slot.benefits = slot.benefits.filter((key) => given.includes(key));
  draft.slots.attendee.benefits = given;
  for (const [key, [name, place]] of Object.entries(DAY_TEXT[lang].tables)) draft.benefits[key] = { name, place, stock: null };
  return draft;
}

/** Lo que alguien elige antes de publicar: las mesas, la isla y la puerta de dos firmas. */
async function setUpDraft(repo, event, { lang, lengthMs }) {
  // Es de muestra: cualquier celular que abra su puerta cuenta, y su pared la mira cualquiera.
  await chooseGate(event.id, { autoAuthorize: true });
  await saveDraft(repo, event, { ...oneDay(lang), endsAtLocal: localTime(Date.parse(event.startsAt) + Math.max(lengthMs, 60_000)) }, lang);
  await repo.updateEvent(event.id, { description: DAY_TEXT[lang].description });
  const saved = await saveWorld(event.id, { look: LOOK, booths: STANDS.count, topic: "project", perPerson: Number(PER_PERSON) }, "keep");
  if (!saved) throw final("the database is missing a migration. Run pnpm db:migrate");
}

/** Quien organiza cobra el auspicio: su cuenta tiene que existir y aceptar el USDC de prueba. */
async function readyToGetPaid(organizer) {
  const address = organizer.publicKey();
  await fundWithFriendbot(address);
  if (await walletChain.hasTestTrustline(address)) return;
  await submitClassic([Operation.changeTrust({ asset: getTestAsset().asset, source: address })], [organizer]);
}

/** Publica el evento y le abre todo lo que se abre después de publicar. Devuelve el evento y el enlace de su informe. */
export async function publish(repo, event, { lang, lengthMs, organizer, insist }) {
  if (!event.published) await setUpDraft(repo, event, { lang, lengthMs });
  await insist("the organizer's account", () => readyToGetPaid(organizer));
  await insist("publishing", async () => {
    const published = await publishEvent(repo, await repo.getEventById(event.id));
    if (published.ok) return;
    const error = new Error(`it could not be published (${published.reason}) ${published.detail ?? ""}`);
    throw Object.assign(error, { final: published.reason !== "deploy_failed" && published.reason !== "busy" });
  });
  const open = await repo.getEventById(event.id);
  await openBooths(open, lang);
  await ensureStationCodes(open, repo);
  return { event: open, report: await shareReport(open.id) };
}

/** Quien auspicia deposita para toda la gente inscripta. Ya abierto, no hace nada. */
export async function openSponsorship(event, people, insist) {
  await insist("opening the sponsorship", async () => {
    const opened = await openEventPool(event, { perPerson: PER_PERSON, maxPeople: people, advance: "0" });
    if (!opened.ok) throw Object.assign(new Error(`the sponsorship could not be opened (${opened.error})`), { final: ["no_gate", "closed", "amounts"].includes(opened.error) });
  });
}

/**
 * Inscribe a quien falte, de a ocho pedidos: cada equipo se inscribe junto, y el resto va por su cuenta. Devuelve la credencial de
 * cada persona, en el orden de la lista.
 */
export async function registerEveryone(repo, event, { guests, teams }, { slug, lang, insist, onProgress }) {
  const ticket = (await repo.listTicketTypes(event.id)).find((type) => type.credentialKind === "attendee" && type.priceUsdc === 0);
  const readPasses = async () => new Map((await repo.listPassesWithPerson(event.id)).filter(({ pass }) => pass.status !== "pending").map(({ pass, person }) => [person.email, pass]));
  const already = await readPasses();
  const inTeam = new Set((await repo.listPassTeams(event.id)).map(({ passId }) => passId));
  const isReady = (n, needsTeam) => already.has(guests[n].email) && (!needsTeam || inTeam.has(already.get(guests[n].email).id));

  const grouped = new Set(teams.flatMap(({ members }) => members));
  const alone = guests.filter(({ n }) => !grouped.has(n) && !isReady(n, false));
  const together = teams.filter(({ members }) => !members.every((n) => isReady(n, true)));
  let done = guests.length - alone.length - together.reduce((sum, { members }) => sum + members.length, 0);
  const progress = (more) => onProgress((done += more), done - more);
  progress(0);

  const enrollAlone = async ({ n, name, email }) => {
    const result = await registerForEvent({ slug, ticketTypeId: ticket.id, name, email, lang, clientKey: `day-${slug}-${n}` });
    if (result.kind === "failed") throw new Error(`${name} could not register (${result.reason})`);
    progress(1);
  };
  const enrollTogether = async ({ name, members }) => {
    const result = await registerTeam({ slug, teamName: name, members: members.map((n) => guests[n]), lang, clientKey: `day-${slug}-${name}` }, repo);
    if (!result.ok) throw final(`the team ${name} could not register (${result.reason})`);
    if (result.failed.length > 0) throw new Error(`${result.failed.length} of the team ${name} could not register (${result.failed[0].reason})`);
    progress(members.length);
  };
  await each([...together, ...alone], LANES, (one) => insist("registering", () => (one.members ? enrollTogether(one) : enrollAlone(one))));

  const passes = await readPasses();
  return guests.map(({ email }) => passes.get(email));
}
