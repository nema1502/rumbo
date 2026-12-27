// El final del día que corre pnpm day: se cierra el auspicio, lo que sobró vuelve, y se compara lo que dice la app con lo que dicen
// los contratos y los saldos. Si algo no da igual, el guion termina con error.
import { nativeToScVal } from "@stellar/stellar-sdk";
import { buildEventReportData } from "../../src/server/informe.ts";
import { refreshFromChain } from "../../src/server/panel.ts";
import { readPool } from "../../src/server/pozo.ts";
import { countPeople } from "../../src/server/presencia/contar.ts";
import { presenceChain } from "../../src/server/presencia/contrato.ts";
import { getEventGate, getEventPool, presenceCounts } from "../../src/server/presencia/tablas.ts";
import { getBalance, getTestAsset, invoke, keypairSigner, rumboPass } from "../../src/server/stellar.ts";
import { getLiveState } from "../../src/server/vivo.ts";
import { rumboVote } from "../../src/server/voto/contrato.ts";
import { each } from "./patience.mjs";

const LANES = 8;
const sum = (numbers) => numbers.reduce((total, n) => total + n, 0);
/** Los saldos vienen con siete decimales, y restarlos ensucia el último. */
const usdc = (amount) => Math.round(Number(amount) * 1e7) / 1e7;
const balance = async (account) => usdc((await getBalance(account, getTestAsset().asset)) ?? 0);

/** El auspicio de un evento, con su página y cómo leerlo de la red. */
export async function sponsorshipOf(eventId) {
  const [gate, pool] = await Promise.all([getEventGate(eventId), getEventPool(eventId)]);
  const contract = gate.poolContract;
  return { ...pool, gate: gate.contractId, contract, path: `/pozo/${contract}/${pool.poolId}`, read: () => readPool(contract, String(pool.poolId)) };
}

/**
 * Termina de contar y de pagar, y quien organiza cierra el auspicio antes de su fecha: lo que sobró vuelve a quien lo puso. Devuelve
 * cuánto le volvió a su cuenta, o null si ya estaba cerrado de antes.
 */
export async function closeSponsorship(event, organizer, insist) {
  const pool = await sponsorshipOf(event.id);
  const read = () => insist("reading the sponsorship", pool.read);
  if ((await read()).closed) return null;
  await insist("counting everyone", async () => {
    await countPeople(event.id, { owed: true });
    const [{ waiting }, { pending }] = [await presenceCounts(event.id), await pool.read()];
    if (waiting > 0 || pending > 0) throw new Error(`${waiting} people to count and ${pending} USDC to pay are still on their way`);
  });
  const before = await insist("the sponsor's balance", () => balance(pool.sponsor));
  await insist("closing the sponsorship", async () => {
    // Pudo haber entrado, y que se perdiera la respuesta.
    if ((await pool.read()).closed) return;
    await invoke(pool.contract, "cancel", [nativeToScVal(pool.poolId, { type: "u32" })], [keypairSigner(organizer)]);
  });
  return insist("the sponsor's balance", async () => usdc((await balance(pool.sponsor)) - before));
}

/** Cuántas veces se entregó cada cosa, según el contrato de cada credencial: ahí un canje es un número. */
async function handedOnChain(repo, event) {
  const types = new Map();
  for (const { id, contractId } of await repo.listTicketTypes(event.id)) {
    const benefits = await repo.listTicketTypeBenefits(id);
    types.set(id, { contractId, benefitOf: new Map(benefits.map((benefit) => [benefit.chainIndex, benefit.id])) });
  }
  const handed = new Map();
  const passes = (await repo.listPasses(event.id)).filter(({ account }) => account);
  await each(passes, LANES, async ({ account, ticketTypeId }) => {
    const { contractId, benefitOf } = types.get(ticketTypeId);
    for (const index of (await rumboPass.status(contractId, account)).redeemed) {
      const benefit = benefitOf.get(index);
      handed.set(benefit, (handed.get(benefit) ?? 0) + 1);
    }
  });
  return handed;
}

/** Una fila por cuenta: qué es, y lo que dicen la app, los contratos y los saldos. Vacío es que ahí no se puede saber. */
export async function compare(repo, event, ballot, organizer, returned) {
  // La misma comparación que hace el panel, credencial por credencial. Deja la fecha en el informe.
  const check = await refreshFromChain(event, repo);
  // Que la red no conteste no es una diferencia: se compara de nuevo.
  if (check.errors.length > 0) throw new Error(`the network did not answer for ${check.errors.length} of the passes and contracts`);
  const { world, benefits } = await getLiveState(event);
  if (!world.sponsor || !world.vote) throw new Error("the wall did not get its numbers from the network");
  const { duplicates } = await buildEventReportData(event, repo);
  const { counted } = await presenceCounts(event.id);

  const pool = await sponsorshipOf(event.id);
  const chain = await pool.read();
  const station = await presenceChain().gate.station(pool.gate, pool.station);
  const vote = await rumboVote.info(ballot.contractId);
  const handed = await handedOnChain(repo, event);
  const paid = await balance(organizer.publicKey());

  const rows = [
    ["Passes", world.registered, sum(check.contracts.map(({ issued }) => issued))],
    ["People in", world.entered, sum(check.contracts.map(({ checkedIn }) => checkedIn))],
    ...benefits.map(({ id, name, delivered }) => [name, delivered, handed.get(id) ?? 0]),
    ["People counted by two phones", counted, station.count],
    ["USDC paid to the organizer", world.sponsor.paid, usdc(chain.released), paid],
    ["USDC back to the sponsor", world.sponsor.returned, usdc(chain.refund), returned],
    ...world.vote.results.map(({ label, votes }, i) => [`Votes for ${label}`, votes, vote.tally[i]]),
  ];
  const isDifferent = ([, app, ...others]) => others.some((value) => value !== null && value !== undefined && value !== app);
  const problems = [...rows.filter(isDifferent).map(([what]) => what), ...check.mismatches.map(({ passId, reason }) => `${passId} (${reason})`)];
  if (!chain.closed) problems.push("the sponsorship is still open");
  if (!vote.closed) problems.push("the vote is still open");
  return { rows, problems, refused: duplicates.redemptions, world };
}
