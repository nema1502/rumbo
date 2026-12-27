// El sorteo del día que corre pnpm day. Quién gana no lo elige nadie, tampoco el guion: primero se congela la lista de quienes
// entraron, con su huella, y el número sale después, de afuera. Es la primera ronda que publica drand diez segundos más tarde: una
// baliza pública de números al azar, uno cada tres segundos, que nadie conoce antes y cualquiera comprueba después
// (https://docs.drand.love). Gana quien está en el lugar "número módulo cantidad de gente" de la lista, contando desde cero.
import { getDb } from "../../src/server/base/index.ts";
import { recordRaffleWinner } from "../../src/server/sorteo.ts";
import { freezeRaffleList, getFrozenRaffleList } from "../../src/server/vivo/lista-sorteo.ts";
import { sleep } from "./patience.mjs";

/** La red "quicknet" de drand: cuándo empezó, en segundos, y cada cuánto saca un número. */
const BEACON = { url: "https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971", genesis: 1_692_803_367, period: 3 };

/** Lo que se espera desde que se congela la lista: nuestro reloj puede estar algo corrido, y el número no tiene que existir todavía. */
export const MARGIN_MS = 10_000;

/** La primera ronda que se publica después de esa hora, en milisegundos. */
export const roundAfter = (ms) => Math.floor((ms / 1000 - BEACON.genesis) / BEACON.period) + 2;
/** Cuándo se publica una ronda, en milisegundos. */
export const publishedAt = (round) => (BEACON.genesis + (round - 1) * BEACON.period) * 1000;

/** Quién gana con ese número, en hexadecimal. */
export const winnerOf = (randomness, participants) => participants[Number(BigInt(`0x${randomness}`) % BigInt(participants.length))];

export async function raffleOf({ repo, event, insist }) {
  let list = await getFrozenRaffleList(event);
  const drawn = await getDb().one("SELECT pass_id, proof_url FROM raffle_winners WHERE event_id = ? ORDER BY created_at DESC LIMIT 1", [event.id]);
  let result = drawn && { passId: String(drawn.pass_id), proof: String(drawn.proof_url) };

  return {
    isLocked: () => list !== null,
    /** La credencial que ganó y el enlace a su número, o null si todavía no se sorteó. */
    result: () => result,
    /** Congela la lista. Desde acá, quien entre no participa. */
    async lock() {
      list = await insist("locking the raffle", () => freezeRaffleList(event));
      return list;
    },
    async draw() {
      const round = roundAfter(Date.parse(list.frozenAt) + MARGIN_MS);
      const proof = `${BEACON.url}/public/${round}`;
      await sleep(Math.max(0, publishedAt(round) + 1000 - Date.now()));
      const { randomness } = await insist("the public random number", async () => {
        const answer = await fetch(proof, { signal: AbortSignal.timeout(15_000) });
        if (!answer.ok) throw new Error(`the beacon answered ${answer.status} for round ${round}`);
        return answer.json();
      });
      const passId = winnerOf(randomness, list.participants);
      await insist("writing down who won", async () => {
        const saved = await recordRaffleWinner(repo, event, { code: passId, proofUrl: proof });
        if (!saved.ok) throw Object.assign(new Error(`the winner could not be written down (${saved.error})`), { final: saved.error !== "busy" });
      });
      result = { passId, proof };
      return { ...result, round };
    },
  };
}
