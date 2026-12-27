// Lo que pasa en el día que corre pnpm day, y cómo se sabe qué pasó ya. Cada cosa la hace el código del servidor, a la hora en que
// toca, y no se da por hecha hasta que la red la confirmó. Al retomar, lo que está hecho sale de la base y de la red.
import { getDb } from "../../src/server/base/index.ts";
import { networkChain, processScanItems, scanStations } from "../../src/server/escaner.ts";
import { countPeople } from "../../src/server/presencia/contar.ts";
import { listStands } from "../../src/server/stands.ts";
import { DAY_TEXT } from "./day-text.mjs";
import { raffleOf } from "./day-raffle.mjs";
import { voteOf } from "./day-vote.mjs";
import { phoneKey } from "./door-phones.mjs";
import { final, lanesOf } from "./patience.mjs";
import { certified, readPass } from "./stations.mjs";

/** Cuántas cosas van a la red a la vez: una por cada cuenta con la que manda el servidor. */
const LANES = 8;
/** Los celulares que leen en la puerta: con uno solo, la fila de la apertura no avanza. */
const DOOR_PHONES = 2;

/** La puerta, las mesas por la clave de su canje, y los stands, como los conoce el escáner. */
async function openStations(repo, event) {
  const stations = await scanStations(repo, event.id);
  const benefits = await repo.listBenefits(event.id);
  const stands = await listStands(event.id);
  return {
    door: stations.find(({ kind }) => kind === "gate"),
    tables: Object.fromEntries(benefits.map(({ id, templateKey }) => [templateKey, stations.find((station) => station.id === id)])),
    stands: stands.map(({ id, name }) => ({ id, kind: "stand", name, place: null })),
  };
}

/**
 * Contar para el auspicio va aparte de entrar, como en la app: lo pide cada entrada y nadie lo espera. Mientras uno corre, quienes
 * llegan se juntan para el siguiente. Lo que no se pudo queda guardado, y lo retoma el que viene o el cierre.
 */
function countingFor(eventId) {
  let wanted = false;
  let running = false;
  return async function count() {
    wanted = true;
    if (running) return;
    running = true;
    while (wanted) {
      wanted = false;
      await countPeople(eventId);
    }
    running = false;
  };
}

/** Lo que los puestos ya registraron y la red confirmó, por su id, y las credenciales con una lectura guardada para contar. */
async function whatHappened(repo, event) {
  const rows = [...(await repo.listCheckIns(event.id)), ...(await repo.listRedemptions(event.id))];
  const visits = await getDb().all("SELECT client_id FROM stand_visits WHERE event_id = ?", [event.id]);
  const readings = await getDb().all("SELECT DISTINCT pass_id FROM presences WHERE event_id = ? AND status <> 'invalid'", [event.id]);
  return {
    settled: new Set([...rows.filter((row) => row.synced || row.duplicate).map((row) => row.clientId), ...visits.map((row) => String(row.client_id))]),
    read: new Set(readings.map((row) => String(row.pass_id))),
  };
}

/** `counts` es lo que pasó hasta ahora; `act` hace pasar algo del plan (day-plan.mjs), y `isDone` dice si ya había pasado. */
export async function dayActions({ repo, event, plan, passes, lang, keyFor, seedFor, insist, say }) {
  const lane = lanesOf(LANES);
  const { door, tables, stands } = await openStations(repo, event);
  const vote = await voteOf({ repo, event, passes, seedFor, insist, lane });
  const raffle = await raffleOf({ repo, event, insist });
  const doorKeys = Array.from({ length: DOOR_PHONES }, (_, n) => phoneKey(keyFor(`door-${n + 1}`)));
  const count = countingFor(event.id);
  const counts = { enter: 0, take: 0, again: 0, visit: 0, enroll: 0, vote: 0 };

  /** El id de lo que registra un puesto. Es siempre el mismo: por él se sabe si ya pasó, y el servidor no lo anota dos veces. */
  const idOf = ({ guest, kind, table = "", stand = "" }) => `day-${passes[guest].id}-${kind}-${table}${stand}`;

  /**
   * Un puesto lee a esa persona ahora, y lo leído llega a la red cuando la red conteste: la hora que queda es la de la lectura,
   * como en un escáner sin señal. Quien vuelve por lo mismo se lee con otro celular, que no sabe que ya retiró.
   */
  async function scan(step, station) {
    const { guest, kind, table = station.kind } = step;
    const passId = passes[guest].id;
    const reader = guest % DOOR_PHONES;
    const item = await insist("reading a pass", async () => {
      const reading = { passId, clientId: idOf(step), scannerId: `${table}-${kind === "again" ? "other" : reader + 1}` };
      if (kind !== "enter") return readPass(event, station, reading);
      const phone = await certified(repo, passId, phoneKey(keyFor(`phone-${guest}`)));
      return readPass(event, station, { ...reading, phone, reader: doorKeys[reader] });
    });
    await insist({ gate: "the door", benefit: "a table", stand: "a stand" }[station.kind], async () => {
      const [{ status, error }] = await lane(() => processScanItems(repo, event, station, [item], networkChain));
      if (status === "retry") throw new Error("the network did not confirm a reading");
      if (status === "rejected") throw final(`the server refused it: ${error}`);
      if (status === "synced" && kind === "again") throw final("the contract let somebody take the same thing twice");
    });
  }

  const acts = {
    async enter(step) {
      await scan(step, door);
      void count();
    },
    take: (step) => scan(step, tables[step.table]),
    again: (step) => scan(step, tables[step.table]),
    visit: (step) => scan(step, stands[step.stand]),
    enroll: ({ guest }) => vote.enroll(guest),
    vote: ({ guest, choice }) => vote.vote(guest, choice),
    async voteOpen() {
      await vote.open({ question: DAY_TEXT[lang].question, options: plan.projects, minEnrolled: plan.minVoters });
      say(`The vote opens: ${plan.projects.join(", ")}`);
    },
    async voteClose() {
      await vote.close();
      say(`The vote closes, with ${counts.vote} votes`);
    },
    async raffleLock() {
      const { total, sha256 } = await raffle.lock();
      say(`The raffle list is locked, with ${total} people. Its fingerprint is ${sha256.slice(0, 16)}...`);
    },
    async raffleDraw() {
      const { proof, round } = await raffle.draw();
      say(`The raffle is drawn with round ${round} of drand, published after the list was locked: ${proof}`);
    },
    async prize() {
      const guest = passes.findIndex(({ id }) => id === raffle.result().passId);
      // Si ganó alguien que entró a mirar, el premio lo retira esa persona.
      if (guest < 0) return say("Somebody who came to look won the raffle. The prize waits for them at the table");
      const { tables: now } = await insist("the prize table", () => openStations(repo, event));
      await scan({ guest, kind: "prize" }, now.prize);
      say("Whoever won picks up the prize");
    },
  };

  // Lo que ya había pasado cuando arrancó este guion.
  const { settled, read } = await whatHappened(repo, event);
  const over = vote.ballot()?.status === "closed";
  const wasDone = {
    // Entrar y contar son dos cosas: si el corte cayó en el medio, la puerta la vuelve a leer. Quienes hacen el evento no cuentan.
    enter: (step) => settled.has(idOf(step)) && (step.guest >= plan.guests.length || read.has(passes[step.guest].id)),
    enroll: ({ guest }) => over || vote.isEnrolled(guest),
    // Qué votó cada quien no está en ningún lado: se vuelve a mandar, y el contrato contesta que ya votó.
    vote: () => over,
    voteOpen: () => vote.ballot() !== null,
    voteClose: () => over,
    raffleLock: raffle.isLocked,
    raffleDraw: () => raffle.result() !== null,
    prize: () => [...settled].some((id) => id?.endsWith("-prize-")),
  };
  const wasSettled = (step) => settled.has(idOf(step));
  const done = new Set(plan.steps.filter((step) => (wasDone[step.kind] ?? wasSettled)(step)));
  for (const { kind } of done) if (kind in counts) counts[kind]++;

  return {
    counts,
    ballot: vote.ballot,
    raffle: raffle.result,
    isDone: (step) => done.has(step),
    async act(step) {
      await acts[step.kind](step);
      if (step.kind in counts) counts[step.kind]++;
    },
  };
}
