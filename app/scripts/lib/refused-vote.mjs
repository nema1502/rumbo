// Un voto que el contrato tiene que rechazar, mandado igual, como lo haría cualquiera: con otra cuenta y sin pasar por el
// servidor, que primero simula y lo cortaría ahí. Queda en la red como transacción fallida, y el motivo se lee de ahí. Lo usa
// pnpm vote.
//
// Carga módulos del servidor, que miran el entorno: se importa después de armarlo.
import { rpc } from "@stellar/stellar-sdk";
import { buildInvoke, getRpc, sendAndWait, withFreshSequence } from "../../src/server/stellar.ts";
import { VOTE_ERRORS, voteArgs } from "../../src/server/voto/contrato.ts";
import { final } from "./patience.mjs";

const draft = (contractId, vote, from) => buildInvoke(contractId, "vote", voteArgs(vote), from);

/**
 * Un voto bueno, simulado: dice qué va a tocar en la red. De uno que falla la simulación no lo dice, así que los rechazados llevan
 * lo del bueno de la misma persona, que lee lo mismo.
 */
export async function simulateGoodVote(contractId, vote, from) {
  const simulated = await getRpc().simulateTransaction(await draft(contractId, vote, from));
  if (!rpc.Api.isSimulationSuccess(simulated)) throw new Error(`the network would not take a good vote: ${simulated.error}`);
  return simulated;
}

/** Lo manda `from`. Devuelve el hash si el contrato lo rechaza por `reason`. Que lo acepte, o que sea por otro motivo, es un error. */
export async function sendRefusedVote({ contractId, vote, good, from, reason }) {
  let hash = "";
  const error = await withFreshSequence(async () => {
    const tx = rpc.assembleTransaction(await draft(contractId, vote, from), good).build();
    tx.sign(from);
    hash = Buffer.from(tx.hash()).toString("hex");
    await sendAndWait(getRpc(), tx);
  }).then(() => null, (e) => e);
  if (error === null) throw final(`the contract accepted it, and it had to say ${reason} (${hash})`);
  const said = VOTE_ERRORS[error.rawCode];
  // Sin un número del contrato no se sabe si llegó, o por qué falló: quien llama lo vuelve a mandar.
  if (!said) throw error;
  if (said !== reason) throw final(`the network says ${said}, and it had to say ${reason} (${hash})`);
  return hash;
}
