// El día de muestra que corre pnpm day: que sea creíble, que nadie retire nada sin haber entrado, y que con la misma semilla
// sea siempre el mismo, porque de eso depende retomar una corrida que se cortó.
import assert from "node:assert/strict";
import test from "node:test";
import { liveDay, resumeAt } from "../scripts/lib/day-clock.mjs";
import { MOMENTS, PEOPLE, PER_PERSON, STANDS, TABLES, planDay } from "../scripts/lib/day-plan.mjs";
import { publishedAt, roundAfter, winnerOf } from "../scripts/lib/day-raffle.mjs";
import { DAY_TEXT } from "../scripts/lib/day-text.mjs";
import { isEmailShaped } from "../src/lib/correo.ts";
import { EVENT_TEXT_MAX, TEMPLATES } from "../src/lib/plantillas.ts";
import { NAME_MAX } from "../src/server/kit/borrador.ts";
import { TEAM_MAX_MEMBERS } from "../src/server/kit/equipos.ts";
import { MAX_POOL_USDC } from "../src/server/presencia/pozo-evento.ts";
import { MINIMO_ANOTADOS } from "../src/lib/voto/minimo.ts";
import { OPTION_MAX, QUESTION_MAX } from "../src/server/voto/votacion.ts";

const day = planDay(PEOPLE.default, "a-day");
const of = (plan, kind) => plan.steps.filter((step) => step.kind === kind);
/** Todos los tamaños que se le pueden pedir. */
const sizes = Array.from({ length: PEOPLE.max - PEOPLE.min + 1 }, (_, i) => PEOPLE.min + i);
const everyDay = sizes.map((people) => planDay(people, `day-of-${people}`));

test("con la misma semilla es el mismo día, y con otra es otro", () => {
  assert.deepEqual(planDay(PEOPLE.default, "a-day"), day);
  assert.notDeepEqual(planDay(PEOPLE.default, "another-day").steps, day.steps);
});

test("de 150 personas llegan 125 y votan 70, y nadie llega dos veces", () => {
  assert.equal(day.guests.length, 150);
  assert.equal(of(day, "enter").filter(({ guest }) => guest < 150).length, 125);
  assert.equal(of(day, "vote").length, 70);
  for (const plan of everyDay) {
    const entered = of(plan, "enter").map(({ guest }) => guest);
    assert.equal(new Set(entered).size, entered.length);
  }
});

test("quienes hacen el evento van todas, llegan al abrir y retiran solo lo que trae su credencial", () => {
  assert.equal(day.crew.length, 17);
  for (const plan of everyDay) {
    assert.deepEqual([...new Set(plan.crew.map(({ slot }) => slot))], ["mentor", "judge", "volunteer", "organizer", "sponsor"]);
    for (const { n, slot } of plan.crew) {
      const own = plan.steps.filter(({ guest }) => guest === n);
      assert.ok(own[0].kind === "enter" && own[0].at < 0.02);
      assert.ok(own.slice(1).every(({ kind, table }) => kind === "take" && TEMPLATES.hackaton.slots[slot].benefits.includes(table)));
    }
  }
});

test("la fila es al abrir, y hay quien llega tarde", () => {
  const times = of(day, "enter").map(({ at }) => at);
  assert.ok(times.filter((at) => at < 0.1).length > times.length * 0.4, "casi la mitad, en la primera décima parte del día");
  assert.ok(times.filter((at) => at < 0.3).length > times.length * 0.75);
  assert.ok(times.some((at) => at > 0.44) && times.every((at) => at < 0.6));
  // Sin baches: en la primera mitad nunca pasa mucho rato sin que entre alguien.
  assert.ok(times.every((at, i) => i === 0 || at - times[i - 1] < 0.06));
});

test("nadie hace nada antes de entrar", () => {
  for (const plan of everyDay) {
    const entered = new Map(of(plan, "enter").map(({ guest, at }) => [guest, at]));
    for (const { guest, kind, at } of plan.steps) if (guest !== undefined && kind !== "enter") assert.ok(at > entered.get(guest), `${kind} de ${guest}`);
  }
});

test("cada mesa abre a su hora, en orden, y a cada persona le da una sola vez", () => {
  const middle = TABLES.map(({ key, from, to }) => {
    const times = of(day, "take").filter(({ table }) => table === key).map(({ at }) => at);
    assert.ok(times.every((at) => at >= from && at <= to), key);
    assert.ok(times.length > 60, `${key}: ${times.length}`);
    return times[times.length >> 1];
  });
  assert.deepEqual(middle, middle.toSorted((a, b) => a - b));
  for (const plan of everyDay) {
    const taken = of(plan, "take").map(({ guest, table }) => `${guest} ${table}`);
    assert.equal(new Set(taken).size, taken.length);
  }
  // Son canjes que la plantilla tiene.
  assert.ok(TABLES.every(({ key }) => TEMPLATES.hackaton.benefitOrder.includes(key)));
});

test("algunas quieren retirar dos veces, siempre después de la primera", () => {
  assert.ok(of(day, "again").length >= 5);
  for (const plan of everyDay) {
    assert.ok(of(plan, "again").length >= 1);
    for (const { guest, table, at } of of(plan, "again")) {
      const first = of(plan, "take").find((step) => step.guest === guest && step.table === table);
      assert.ok(first && first.at < at && at < MOMENTS.voteClose);
    }
  }
});

test("se vota con la votación abierta, con gente suficiente en la lista, y hay un proyecto que gana", () => {
  for (const plan of everyDay) {
    const enrolled = new Map(of(plan, "enroll").map(({ guest, at }) => [guest, at]));
    const votes = of(plan, "vote");
    assert.equal(votes.length, enrolled.size);
    assert.ok([...enrolled.values()].every((at) => at > MOMENTS.voteOpen));
    for (const { guest, at } of votes) assert.ok(at > enrolled.get(guest) && at < MOMENTS.voteClose);
    assert.ok(plan.minVoters >= MINIMO_ANOTADOS.desde && [...enrolled.values()].filter((at) => at < votes[0].at).length >= plan.minVoters);
    const [first, second] = plan.projects.map((_, choice) => votes.filter((vote) => vote.choice === choice).length).toSorted((a, b) => b - a);
    assert.ok(first > second, `${votes.length} votos: ${first} y ${second}`);
  }
  assert.equal(day.minVoters, 10);
});

test("el día tiene cada momento que cuenta El día otra vez", () => {
  const kinds = new Set(day.steps.map(({ kind }) => kind));
  for (const kind of ["enter", "take", "visit", "voteOpen", "voteClose", "raffleLock", "raffleDraw"]) assert.ok(kinds.has(kind), kind);
  assert.deepEqual([...new Set(of(day, "visit").map(({ stand }) => stand))].toSorted(), Array.from({ length: STANDS.count }, (_, i) => i));
  assert.ok(day.steps.every(({ at }, i) => at >= 0 && at < 1 && (i === 0 || at >= day.steps[i - 1].at)));
});

test("la gente y los equipos son inventados, y no se repiten", () => {
  const { guests, crew, teams, projects } = planDay(PEOPLE.max, "names");
  const people = [...guests, ...crew];
  assert.equal(new Set(people.map(({ name }) => name)).size, people.length);
  assert.equal(new Set(people.map(({ email }) => email)).size, people.length);
  assert.ok(people.every(({ n }, i) => n === i));
  assert.ok(people.every(({ email }) => isEmailShaped(email) && email.endsWith("@example.com")));
  assert.ok(people.every(({ name }) => new Set(name.split(" ")).size === 3), "dos apellidos distintos");
  assert.equal(new Set(teams.map(({ name }) => name.toLowerCase())).size, teams.length);
  assert.ok(projects.every((name) => name.length <= OPTION_MAX));
  for (const plan of everyDay) {
    const members = plan.teams.flatMap((team) => team.members);
    assert.equal(new Set(members).size, members.length);
    assert.ok(plan.teams.every((team) => team.members.length >= 2 && team.members.length <= TEAM_MAX_MEMBERS));
  }
});

/** Corre un plan corto con un reloj de verdad, sin red: anota lo que pasó, en el orden en que terminó. */
async function runShort(steps, { from, doneBefore = [], act = async () => undefined, lengthMs = 200, napMs } = {}) {
  const [happened, failed, ends] = [[], [], []];
  await liveDay(steps, {
    from,
    lengthMs,
    napMs,
    isDone: (step) => doneBefore.includes(step),
    act: async (step) => {
      await act(step);
      happened.push(step.id);
    },
    onProblem: ({ id }) => failed.push(id),
    onSchedule: async (endsAt) => ends.push(endsAt),
  });
  return { happened, failed, ends };
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("un día que se cortó sigue desde lo último que pasó, sin repetirlo y sin contar el rato cortado", async () => {
  const steps = ["a", "b", "c", "d"].map((id, i) => ({ id, guest: i, kind: "enter", at: 0.2 + i * 0.2 }));
  const doneBefore = steps.slice(0, 2);
  const from = resumeAt(steps, (step) => doneBefore.includes(step));
  assert.equal(from, 0.4);
  assert.equal(resumeAt(steps, () => false), 0);
  const startedAt = Date.now();
  const { happened } = await runShort(steps, { from, doneBefore, lengthMs: 500 });
  assert.deepEqual(happened, ["c", "d"]);
  // Falta el 60 por ciento del día: ni pasa todo junto, ni se espera lo que ya se había esperado.
  const took = Date.now() - startedAt;
  assert.ok(took >= 290 && took < 480, `${took} ms`);
});

test("lo de una persona va en orden, y si algo suyo falla el día sigue para el resto", async () => {
  const steps = [
    { id: "ana entra", guest: 0, kind: "enter", at: 0.1 },
    { id: "ana almuerza", guest: 0, kind: "take", at: 0.15 },
    { id: "beto entra", guest: 1, kind: "enter", at: 0.2 },
    { id: "beto almuerza", guest: 1, kind: "take", at: 0.3 },
    { id: "se vota", kind: "voteOpen", at: 0.4 },
  ];
  // La entrada de Ana tarda más que lo que falta para su almuerzo, y la de Beto no sale nunca.
  const act = async ({ id }) => {
    if (id === "ana entra") await wait(40);
    if (id === "beto entra") throw new Error("no");
  };
  const { happened, failed } = await runShort(steps, { act });
  assert.deepEqual(happened, ["ana entra", "ana almuerza", "se vota"]);
  assert.deepEqual(failed, ["beto entra", "beto almuerza"]);
});

test("si un momento del día se demora, lo que sigue se corre lo mismo y el evento termina más tarde", async () => {
  const steps = [
    { id: "se cierra", kind: "voteClose", at: 0.1 },
    { id: "se sortea", kind: "raffleDraw", at: 0.5 },
  ];
  const times = [];
  const act = async ({ id }) => {
    times.push(Date.now());
    if (id === "se cierra") await wait(150);
  };
  const { ends } = await runShort(steps, { act });
  assert.ok(times[1] - times[0] >= 150 + 75, "la demora, y el rato que había entre los dos");
  assert.ok(ends.at(-1) - ends[0] >= 145);
});

test("si la computadora se duerme, al despertar el día sigue a su ritmo y no pasa todo junto", async () => {
  const steps = [0.1, 0.4, 0.7].map((at, i) => ({ id: i, guest: i, kind: "enter", at }));
  const times = [];
  const running = runShort(steps, { act: async () => void times.push(Date.now()), napMs: 60 });
  // El proceso quieto 300 ms, más de lo que dura el día: nada pudo correr en el medio.
  setTimeout(() => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300), 40);
  const { happened, ends } = await running;
  assert.deepEqual(happened, [0, 1, 2]);
  assert.ok(times[1] - times[0] >= 250 && times[2] - times[1] >= 55, times.map((at) => at - times[0]).join());
  assert.ok(ends.at(-1) - ends[0] >= 200);
});

test("quién gana el sorteo sale de una ronda posterior a la lista congelada, y siempre es la misma persona", () => {
  // La ronda 35197816 salió a las 1798396812 en punto: la que sigue es la de tres segundos después.
  assert.equal(roundAfter(1798396812 * 1000), 35197817);
  assert.equal(roundAfter(1798396814_999), 35197817);
  assert.equal(roundAfter(1798396815_000), 35197818);
  assert.equal(publishedAt(35197817), 1798396815_000);
  for (const ms of [0, 1, 1500, 2999]) assert.ok(publishedAt(roundAfter(1798396812_000 + ms)) > 1798396812_000 + ms);
  const people = ["A", "B", "C", "D", "E"];
  assert.equal(winnerOf("07", people), "C");
  assert.equal(winnerOf("0a29a6b44c71190c5e792c127228ed055740c9631b1380cd00ebbc843c776c18", people), people[Number(0x0a29a6b44c71190c5e792c127228ed055740c9631b1380cd00ebbc843c776c18n % 5n)]);
});

test("el texto entra donde va, en los dos idiomas, y el auspicio alcanza para toda la gente", () => {
  for (const text of Object.values(DAY_TEXT)) {
    for (const line of [text.name, text.place, text.organizer]) assert.ok(line.length <= EVENT_TEXT_MAX, line);
    assert.ok(text.question.length <= QUESTION_MAX);
    for (const [key, names] of Object.entries(text.tables)) assert.ok(TABLES.some((table) => table.key === key) && names.every((name) => name.length <= NAME_MAX), key);
  }
  assert.ok(Number(PER_PERSON) * PEOPLE.max <= MAX_POOL_USDC);
});
