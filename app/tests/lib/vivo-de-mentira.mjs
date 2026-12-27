// Un evento con auspicio y con votación para las pruebas de la pantalla en vivo, con una red de mentira que se puede caer.
// Se importa después de entornoDePrueba(), como todo lo que abre la base.
import { randomBytes } from "node:crypto";
import { StrKey } from "@stellar/stellar-sdk";

const { getDb } = await import("../../src/server/base/index.ts");
const { GATE_WASM, POOL_WASM, poolNetwork } = await import("../../src/server/pozo.ts");
const { chooseGate, markEventPool, markPresence, saveEventPool, savePresence, setGateContract } = await import("../../src/server/presencia/tablas.ts");
const { rumboVote } = await import("../../src/server/voto/contrato.ts");
const { markBallotClosed, saveBallot } = await import("../../src/server/voto/tabla.ts");

const contract = () => StrKey.encodeContract(randomBytes(32));
const account = () => StrKey.encodeEd25519PublicKey(randomBytes(32));
/** Un USDC, en la unidad mínima. */
export const UNO = 10_000_000n;

/** Lo que contesta la red, y cuántas veces se le preguntó por cada cosa. */
export const red = { caida: false, preguntas: { pozo: 0, votacion: 0 }, pozos: new Map(), votaciones: new Map() };

poolNetwork.wasmHash = async () => {
  red.preguntas.pozo++;
  if (red.caida) throw new Error("fetch failed");
  return POOL_WASM;
};
poolNetwork.read = async (contractId, method) => {
  if (red.caida) throw new Error("fetch failed");
  if (method === "config") return { asset: contract(), gate_wasm: Buffer.from(GATE_WASM, "hex") };
  if (method === "station") return { count: red.pozos.get(contractId)?.people ?? 0 };
  return red.pozos.get(contractId).pool;
};
rumboVote.info = async (contractId) => {
  red.preguntas.votacion++;
  if (red.caida) throw new Error("fetch failed");
  return { ...red.votaciones.get(contractId) };
};

/** Le abre un auspicio a un evento: `perPerson` y `advance` en USDC. */
export async function abrirAuspicio(event, { perPerson = 1n, maxPeople = 10, advance = 0n } = {}) {
  const [gate, poolContract, sponsor] = [contract(), contract(), account()];
  await chooseGate(event.id);
  await setGateContract(event.id, { contractId: gate, poolContract, closesAt: new Date(Date.now() + 86_400_000).toISOString() });
  await saveEventPool({ eventId: event.id, sponsor, secret: "S".padEnd(56, "A"), perPerson: perPerson * UNO, maxPeople, advance: advance * UNO });
  await markEventPool(event.id, { station: 1, poolId: 7 });
  const pool = {
    sponsor, organizer: account(), gate, station: 1, per_person: perPerson * UNO, max_people: maxPeople, advance: advance * UNO,
    people: 0, released: 0n, refunded: 0n, closed: false, closes_at: 1_900_000_000n,
  };
  red.pozos.set(poolContract, { people: 0, pool });
  return {
    /** Cierra el auspicio en la red, con esa gente contada. */
    cerrar: (people) => Object.assign(pool, { closed: true, people, released: perPerson * UNO * BigInt(people), refunded: perPerson * UNO * BigInt(maxPeople - people) }),
  };
}

let lecturas = 0;
/** La lectura de una persona cuenta para el auspicio. */
export async function contar(event, passId, at = new Date().toISOString()) {
  const clientId = `cuenta-${++lecturas}`;
  await savePresence(event.id, { clientId, passId, scannerKey: "celular-de-la-puerta", reading: {} });
  await markPresence(clientId, { status: "counted", code: 0, txHash: null });
  await getDb().run("UPDATE presences SET created_at = ? WHERE client_id = ?", [at, clientId]);
}

/** Abre una votación con esos votos por opción. */
export async function abrirVotacion(event, options, tally) {
  const ballot = await saveBallot({ eventId: event.id, contractId: contract(), question: "¿Cuál te gustó más?", options, minEnrolled: 5, deployTx: null });
  const chain = { enrolled: 20, votes: 0, closed: false, tally: options.map(() => 0), pollId: "1", root: "1" };
  const votar = (next) => Object.assign(chain, { tally: next, votes: next.reduce((a, b) => a + b, 0) });
  votar(tally);
  red.votaciones.set(ballot.contractId, chain);
  return {
    ballot,
    votar,
    /** La base se entera del cierre al mismo tiempo que la red, o antes si `enLaRed` es falso. */
    cerrar: async ({ enLaRed = true } = {}) => {
      chain.closed = enLaRed;
      await markBallotClosed(ballot.id);
    },
    cerrarEnLaRed: () => (chain.closed = true),
  };
}
