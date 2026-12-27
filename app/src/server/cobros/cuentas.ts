// In English: the two accounts of a sale. The booth's is created the first time it is needed, and the buyer's is their test
// account. This server keeps both keys, on the testnet only.
//
// Las dos cuentas de una venta. La del stand nace sola la primera vez que hace falta; la de quien compra es su cuenta de
// prueba. SOLO RED DE PRUEBA: las dos llaves las guarda este servidor, y se dice (docs/threat-model.md).
import { Keypair } from "@stellar/stellar-sdk";
import { DevAccountProvider } from "../accounts.ts";
import { serialized } from "../compartido.ts";
import { getRepo } from "../repo.ts";
import { chargeNetwork } from "./red.ts";
import { getOrCreateStandKey, getStandAccount, markStandAccountReady } from "./tablas.ts";

declare global {
  // Las cuentas de stand que este proceso está abriendo: el segundo pedido espera al primero en vez de abrirla de nuevo.
  var __rumboStandAccounts: Map<string, Promise<string>> | undefined;
}

async function open(standId: string): Promise<string> {
  // Entre instancias, además, un turno en la base (en SQLite hay un solo proceso y no espera nada).
  return serialized(`stand-account:${standId}`, async () => {
    const { account, key } = await getOrCreateStandKey(standId);
    if (!account.ready) {
      await chargeNetwork.openAccount(key);
      await markStandAccountReady(standId);
    }
    return account.publicKey;
  });
}

/** La cuenta donde cobra ese stand, lista para recibir. La primera vez tarda lo que un ledger. */
export async function readyStandAccount(standId: string): Promise<string> {
  const known = await getStandAccount(standId);
  if (known?.ready) return known.publicKey;
  const opening = (globalThis.__rumboStandAccounts ??= new Map());
  const running = opening.get(standId);
  if (running) return running;
  const mine = open(standId).finally(() => opening.delete(standId));
  opening.set(standId, mine);
  return mine;
}

/**
 * Con qué paga esa persona: siempre su cuenta de prueba, también si se inscribió con una propia. El servidor no puede
 * firmar por la propia, y así se paga con un toque.
 */
export async function buyerKey(personId: string): Promise<Keypair> {
  const repo = getRepo();
  await new DevAccountProvider(repo).getOrCreateForPerson(personId);
  const account = await repo.getDevAccount(personId);
  if (!account) throw new Error(`La persona ${personId} no tiene cuenta de prueba`);
  return Keypair.fromSecret(account.secretKey);
}

/** Lo que tiene esa cuenta de prueba, en la unidad mínima. Null: todavía no tiene cuenta, o no tiene USDC. */
export async function buyerBalance(personId: string): Promise<bigint | null> {
  const account = await getRepo().getDevAccount(personId);
  return account?.funded ? chargeNetwork.balance(account.publicKey) : null;
}
