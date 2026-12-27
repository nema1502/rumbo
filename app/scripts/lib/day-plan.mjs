// El día de una hackatón de muestra, en datos: quién se inscribe, quién llega, a qué hora, y qué hace cada quien. Lo corre
// scripts/un-dia.mjs y lo cuida tests/un-dia.test.mjs. No toca la red ni la base.
//
// Las horas van de 0, cuando abre la puerta, a 1, cuando termina: el guion las estira a lo que le pidan. Con la misma semilla
// sale siempre el mismo día, y por eso una corrida que se cortó sabe qué le falta sin haber anotado nada en ningún lado.
import { createHash } from "node:crypto";
import { sampleName } from "../../src/lib/nombres-muestra.ts";
import { TEMPLATES } from "../../src/lib/plantillas.ts";
import { MINIMO_ANOTADOS } from "../../src/lib/voto/minimo.ts";

/** Con menos no alcanza para votar en secreto, y con más el auspicio pasa lo que el servidor deja depositar. */
export const PEOPLE = { min: 12, max: 200, default: 150 };
/** Lo que paga el auspicio por cada persona que llega, en USDC de prueba. */
export const PER_PERSON = "0.5";

/** De quienes se inscriben, cuántas van. Y de las que van, cuántas votan, y cuántas quieren retirar algo dos veces. */
const SHARE = { come: 5 / 6, vote: 0.56, tryAgain: 0.07, inTeams: 0.55 };

/**
 * Quienes hacen el evento, además de la gente que se inscribe: cuántas personas de cada credencial de la plantilla por cada cien
 * inscriptas, y una por lo menos. Van todas, y llegan al abrir.
 */
const CREW = { mentor: 3, judge: 2, volunteer: 3, organizer: 1, sponsor: 1 };
const CREW_ARRIVES = { from: 0, to: 0.012 };

/** La llegada: la fila de la apertura, la mañana, y quienes llegan tarde. Qué parte de la gente, y entre qué horas. */
const ARRIVALS = [
  { share: 0.46, from: 0, to: 0.09 },
  { share: 0.32, from: 0.09, to: 0.26 },
  { share: 0.17, from: 0.26, to: 0.44 },
  { share: 0.05, from: 0.44, to: 0.6 },
];

/**
 * Las mesas, en el orden del día: qué entrega cada una (la clave de su canje en la plantilla), entre qué horas, y qué parte de
 * quienes llegaron a tiempo pasa. `soon`: se va apenas se llega, y no cuando abre la mesa.
 */
export const TABLES = [
  { key: "breakfast-1", from: 0.03, to: 0.34, share: 0.86, soon: 0.09 },
  { key: "lunch-1", from: 0.42, to: 0.58, share: 0.95 },
  { key: "merch", from: 0.6, to: 0.73, share: 0.84 },
  { key: "sponsorCoffee", from: 0.76, to: 0.9, share: 0.72 },
];
/** Los stands de quienes auspician: cuántos hay, entre qué horas se visitan, y qué parte de la gente pasa por cada uno. */
export const STANDS = { count: 3, from: 0.1, to: 0.88, shares: [0.62, 0.48, 0.35] };

/** Lo que pasa una sola vez. */
export const MOMENTS = { voteOpen: 0.66, voteClose: 0.915, raffleLock: 0.935, raffleDraw: 0.955, prize: 0.975 };
const ENROLL = { from: 0.67, to: 0.81 };
const LAST_VOTE = 0.9;
/** Cuánta gente tiene que haber en la lista para que se pueda votar: la que pide el panel, para que nadie adivine quién votó qué. */
const ENOUGH_VOTERS = MINIMO_ANOTADOS.desde;
/** Cómo se reparten los votos entre los tres proyectos. Gana el segundo, para que no parezca que gana el que está primero. */
const VOTES = [0.3, 0.46, 0.24];

/** Lo que tarda alguien en ir de un lado a otro, como mínimo. */
const WALK = 0.012;

/** Equipos inventados, con palabras de acá. Los proyectos que se votan son de los tres primeros. */
const TEAMS = [
  "Quinua Labs", "Jaguar Byte", "Cuñapé Cloud", "Salar Stack", "Toborochi Tech", "Cóndor Compila", "Chaco Kernel", "Tajibo Pixel",
  "Totora Data", "Lapacho Loop", "Tucán Test", "Surubí Script", "Masaco Mesh", "Yungas Node", "Kantuta Code", "Guapurú Git",
  "Achachairú API", "Piraña Push", "Amboró Array", "Motacú Merge", "Urucú UX", "Chiriguano Chip", "Paquío Ports", "Ocoró Ops",
];

/** Números al azar, siempre los mismos con la misma semilla (mulberry32). */
function randomFrom(seed) {
  let state = createHash("sha256").update(seed).digest().readUInt32LE(0);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** `count` horas entre `from` y `to`, en orden y sin huecos raros. Con `rush` mayor que uno se amontonan al principio. */
function spread(count, { from, to }, random, rush = 1) {
  return Array.from({ length: count }, (_, i) => from + (to - from) * ((i + random()) / count) ** rush);
}

/** Reparte `total` según esas partes. Lo que sobra o falta por redondear va a la más grande. */
function split(total, shares) {
  const parts = shares.map((share) => Math.round(total * share));
  parts[shares.indexOf(Math.max(...shares))] += total - parts.reduce((sum, part) => sum + part, 0);
  return parts;
}

/** Nombre y dos apellidos, como se usa acá, para que alcancen. El correo no es de nadie. */
function invent(n) {
  const [first, family] = sampleName(n).split(" ");
  const second = sampleName(n + 3 + Math.floor(n / 100)).split(" ")[1];
  const plain = `${first}.${family}`.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return { n, name: `${first} ${family} ${second}`, email: `${plain}.${n + 1}@example.com` };
}

function callCrew(people) {
  const slots = Object.entries(CREW).flatMap(([slot, share]) => Array(Math.max(1, Math.round((people * share) / 100))).fill(slot));
  return slots.map((slot, i) => ({ ...invent(people + i), slot }));
}

/** Lo que trae cada credencial en las mesas de ese día. Quien se inscribe retira de todas. */
const EVERY_TABLE = TABLES.map(({ key }) => key);
export const givenTo = (slot) => (slot === "attendee" ? EVERY_TABLE : EVERY_TABLE.filter((key) => TEMPLATES.hackaton.slots[slot].benefits.includes(key)));

/** Los equipos: de dos a cinco personas cada uno, y tres por lo menos. */
function teamUp(people, random) {
  const count = Math.min(TEAMS.length, Math.max(3, Math.round(people * 0.12)));
  const members = shuffled(Array.from({ length: people }, (_, n) => n), random);
  const size = Math.min(5, Math.max(2, (people * SHARE.inTeams) / count));
  return TEAMS.slice(0, count).map((name, i) => ({ name, members: members.slice(Math.floor(i * size), Math.floor((i + 1) * size)) }));
}

/** A qué hora llega cada quien: de quién es la hora sale al azar. */
function arrive(people, random) {
  const coming = shuffled(Array.from({ length: people }, (_, n) => n), random).slice(0, Math.round(people * SHARE.come));
  const parts = split(coming.length, ARRIVALS.map(({ share }) => share));
  const times = ARRIVALS.flatMap((stretch, i) => spread(parts[i], stretch, random, 1.3));
  return coming.map((guest, i) => ({ guest, at: times[i], kind: "enter" }));
}

function visitTables(entries, random, given = EVERY_TABLE) {
  return TABLES.filter(({ key }) => given.includes(key)).flatMap(({ key, from, to, share, soon }) =>
    entries.flatMap(({ guest, at }) => {
      const earliest = Math.max(from, at + WALK);
      const latest = soon ? Math.min(to, earliest + soon) : to;
      if (earliest >= to || random() > share) return [];
      // Al cuadrado: la mayoría va cuando abre, y se arma la fila.
      return [{ guest, at: earliest + (latest - earliest) * random() ** 2, kind: "take", table: key }];
    }),
  );
}

function visitStands(entries, random) {
  return STANDS.shares.flatMap((share, stand) =>
    entries.flatMap(({ guest, at }) => {
      const earliest = Math.max(STANDS.from, at + WALK);
      return random() > share ? [] : [{ guest, at: earliest + (STANDS.to - earliest) * random(), kind: "visit", stand }];
    }),
  );
}

/** Quienes prueban suerte otra vez en la misma mesa, un rato después. El contrato las frena. */
function tryAgain(taken, entries, random) {
  const count = Math.max(1, Math.round(entries.length * SHARE.tryAgain));
  return shuffled(taken.filter(({ table }) => table === "lunch-1" || table === "merch"), random)
    .slice(0, count)
    .map((step) => ({ ...step, at: step.at + WALK + 0.03 * random(), kind: "again" }));
}

/** Se anotan, y después votan: nadie vota antes de que haya en la lista gente suficiente para esconderse. */
function vote(entries, random) {
  const early = entries.filter(({ at }) => at < ENROLL.from - WALK);
  const voters = shuffled(early, random).slice(0, Math.round(entries.length * SHARE.vote));
  const minVoters = Math.min(ENOUGH_VOTERS, voters.length - 1);
  const ballots = shuffled(split(voters.length, VOTES).flatMap((count, choice) => Array(count).fill(choice)), random);
  const times = spread(voters.length, ENROLL, random);
  const steps = voters.flatMap(({ guest }, i) => {
    const earliest = Math.max(times[i], times[minVoters - 1]) + WALK;
    return [
      { guest, at: times[i], kind: "enroll" },
      { guest, at: earliest + (LAST_VOTE - earliest) * random() ** 1.5, kind: "vote", choice: ballots[i] },
    ];
  });
  return { minVoters, steps };
}

/** Quienes hacen el evento entran antes de la fila y pasan por las mesas que les tocan. */
function crewDay(crew, random) {
  const times = spread(crew.length, CREW_ARRIVES, random);
  const entries = shuffled(crew, random).map(({ n, slot }, i) => ({ guest: n, at: times[i], kind: "enter", slot }));
  return entries.flatMap(({ slot, ...entry }) => [entry, ...visitTables([entry], random, givenTo(slot))]);
}

/**
 * El día entero: la gente que se inscribe (`guests`), quienes hacen el evento (`crew`), los equipos, los proyectos que se votan y
 * todo lo que pasa, en orden. Cada cosa dice a qué hora (`at`, de 0 a 1), qué es (`kind`) y de quién (`guest`, su número). Lo que
 * no es de nadie es un momento del evento.
 */
export function planDay(people, seed) {
  const random = randomFrom(seed);
  const crew = callCrew(people);
  const teams = teamUp(people, random);
  const entries = arrive(people, random);
  const taken = visitTables(entries, random);
  const { minVoters, steps: votes } = vote(entries, random);
  const moments = Object.entries(MOMENTS).map(([kind, at]) => ({ at, kind }));
  const steps = [...entries, ...taken, ...tryAgain(taken, entries, random), ...visitStands(entries, random), ...votes, ...crewDay(crew, random), ...moments];
  return {
    guests: Array.from({ length: people }, (_, n) => invent(n)),
    crew,
    teams,
    projects: teams.slice(0, VOTES.length).map(({ name }) => name),
    minVoters,
    steps: steps.sort((a, b) => a.at - b.at),
  };
}
