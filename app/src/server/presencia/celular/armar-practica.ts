// In English: makes the practice event of /auspiciar, or finishes it. It can be run as many times as needed.
//
// Arma el evento de práctica de /auspiciar, o termina el que quedó a medias. Se puede correr las veces que haga falta: lo que ya está
// no se crea ni se paga de nuevo. Cuando al que hay le queda poco, arma otro, y los juegos nuevos van a ese.
import type { ContractProvisioner } from "../../kit/publicar.ts";
import { currentProvisioner, ensureTicketTypeContract } from "../../kit/publicar.ts";
import { getRepo, type EventRecord } from "../../repo.ts";
import { chooseGate, getEventGate } from "../tablas.ts";
import { ensureEventGate } from "../pozo-evento.ts";
import { fillStock } from "./fondo.ts";
import { organizerKey } from "./llaves.ts";
import { markPractice, peopleAccounts } from "./practica.ts";
import { phoneNetwork } from "./red.ts";
import { phoneTablesReady } from "./tablas.ts";

const SLUG = "practica-de-auspicio";
const DAY_MS = 86_400_000;
/** Los contratos guardan lo suyo 120 días sin que nadie lo toque: hasta ahí no hay nada que mantener. */
const LASTS_DAYS = 100;
/** Con menos que esto por delante se arma otro. */
const ENOUGH_MS = 14 * DAY_MS;

const isOurs = (event: EventRecord): boolean => event.organizerAccount === organizerKey(event.id).publicKey();

/** El que se está usando, o uno nuevo. No se publica: no es un evento al que se pueda ir. */
async function currentOrNew(note: (what: string) => void, isFresh: boolean): Promise<EventRecord> {
  const repo = getRepo();
  for (let n = 1; ; n++) {
    const slug = n === 1 ? SLUG : `${SLUG}-${n}`;
    const found = await repo.getEventBySlug(slug);
    if (found && isOurs(found) && !isFresh) {
      const gate = await getEventGate(found.id);
      if (!gate?.closesAt || Date.parse(gate.closesAt) > Date.now() + ENOUGH_MS) {
        note("The practice event was already there");
        return found;
      }
    }
    if (found) continue;
    const startsAt = new Date();
    const event = await repo.createEvent({
      slug,
      name: "Práctica de auspicio",
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + LASTS_DAYS * DAY_MS).toISOString(),
      place: "Rumbo",
      organizerName: "Rumbo",
      capacity: 20,
      published: false,
      countsInMetrics: false,
    });
    note("Created the practice event");
    return repo.updateEvent(event.id, { organizerAccount: organizerKey(event.id).publicKey() });
  }
}

/** A Pollar no se le avisa de este contrato: nadie se inscribe con su cuenta. */
const quietly = (provisioner: ContractProvisioner): ContractProvisioner => ({ deploy: (spec) => provisioner.deploy(spec), allow: async () => ({ ok: false, reason: "not_configured", detail: null }) });

/**
 * Deja el evento de práctica listo para jugar. `note` cuenta cada paso. Con `isFresh` arma otro aunque haya uno: hace falta cuando la red
 * de prueba se reinicia, porque el anterior ya no está. Lanza si algo no se pudo, y volver a correrlo sigue desde ahí.
 */
export async function ensurePractice(note: (what: string) => void = () => undefined, { isFresh = false } = {}): Promise<EventRecord> {
  if (!(await phoneTablesReady())) throw new Error("Falta aplicar la migración 044 (pnpm db:migrate)");
  const repo = getRepo();
  const event = await currentOrNew(note, isFresh);
  await chooseGate(event.id);
  await ensureEventGate(event);
  note("Its gate is on the network");
  const [known] = await repo.listTicketTypes(event.id);
  const ticket = known ?? (await repo.createTicketType({ eventId: event.id, name: "Entrada", priceUsdc: 0, sortOrder: 0 }));
  const pass = await ensureTicketTypeContract(repo, event, ticket, quietly(currentProvisioner()));
  await Promise.all([phoneNetwork().furnish(pass, organizerKey(event.id), peopleAccounts(event.id)), fillStock()]);
  note("Its invented people have their tickets, and there is test USDC to hand out");
  await markPractice(event.id);
  return event;
}
