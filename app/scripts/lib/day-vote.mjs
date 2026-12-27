// La votación del premio del público en el día que corre pnpm day. Cada persona se anota con un número que sale de sus dos
// secretos, y vota con la prueba de verdad: la misma que arma su celular, hecha acá en Node.
import { readFileSync } from "node:fs";
import { groth16 } from "snarkjs";
import { FIELD } from "../../src/lib/voto/poseidon.ts";
import { buildVote } from "../../src/lib/voto/prueba.ts";
import { commitmentOf } from "../../src/lib/voto/secretos.ts";
import { enrollInBallot } from "../../src/server/voto/anotar.ts";
import { ballotLeaves, ballotState } from "../../src/server/voto/lectura.ts";
import { closeBallot, createBallot, eventBallots } from "../../src/server/voto/votacion.ts";
import { relayVote } from "../../src/server/voto/votar.ts";

const [wasm, zkey] = ["voto.wasm", "voto.zkey"].map((file) => new Uint8Array(readFileSync(new URL(`../../public/voto/${file}`, import.meta.url))));

/** Que la red no conteste se vuelve a probar. Que el contrato diga que no, no. */
const refused = (what, error, retried) => Object.assign(new Error(`${what} (${error})`), { final: !retried.includes(error) });

export async function voteOf({ repo, event, passes, seedFor, insist, lane }) {
  let [ballot = null] = await eventBallots(event.id);
  const enrolled = new Set(ballot ? (await insist("reading the list to vote", () => ballotLeaves(ballot))).leaves : []);

  /** Salen de la llave del servidor y no se guardan: si el guion se corta son los mismos, y nadie se anota dos veces. */
  const secret = (guest, which) => String(BigInt(`0x${seedFor(`vote-${guest}-${which}`).toString("hex")}`) % FIELD);
  const secretsOf = (guest) => ({ nullifier: secret(guest, "nullifier"), trapdoor: secret(guest, "trapdoor") });

  return {
    ballot: () => ballot,
    isEnrolled: (guest) => enrolled.has(commitmentOf(secretsOf(guest))),
    async open({ question, options, minEnrolled }) {
      await insist("opening the vote", async () => {
        const opened = await createBallot(repo, await repo.getEventById(event.id), { question, options, minEnrolled });
        if (!opened.ok) throw refused("the vote could not be opened", opened.error, ["busy", "network"]);
        ballot = opened.ballot;
      });
    },
    async enroll(guest) {
      const commitment = commitmentOf(secretsOf(guest));
      await insist("joining the list to vote", async () => {
        const answer = await lane(async () => enrollInBallot(repo, await repo.getPass(passes[guest].id), { ballotId: ballot.id, commitment }));
        if (!answer.ok) throw refused("somebody could not join the list to vote", answer.error, ["busy", "blocked", "not_checked_in"]);
      });
    },
    async vote(guest, choice) {
      await insist("voting", async () => {
        const [{ leaves, root }, { pollId }] = [await ballotLeaves(ballot), await ballotState(repo, ballot)];
        const vote = await buildVote(groth16, wasm, zkey, { ...secretsOf(guest), leaves, root, pollId, choice });
        const answer = await lane(() => relayVote(ballot, vote));
        // "Ya votó" es que una corrida anterior mandó ese voto y se cortó antes de enterarse.
        if (!answer.ok && answer.error !== "already_voted") throw refused("a vote did not go through", answer.error, ["busy", "stale_root", "too_few"]);
      });
    },
    async close() {
      await insist("closing the vote", async () => {
        const closed = await closeBallot(event, ballot.id);
        if (!closed.ok) throw refused("the vote could not be closed", closed.error, ["busy", "network"]);
        ballot = closed.ballot;
      });
    },
  };
}
