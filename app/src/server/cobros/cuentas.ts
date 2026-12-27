// In English: the two accounts of a sale. The booth's is created the first time it is needed. The buyer's belongs to one pass
// and to nothing else. This server holds both keys, on the testnet only.
//
// Las dos cuentas de una venta. La del stand nace sola la primera vez que hace falta; la de quien compra es de su credencial
// y de nada más. SOLO RED DE PRUEBA: las dos llaves las tiene este servidor, y se dice (docs/threat-model.md).
import { createHmac } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { serialized } from "../compartido.ts";
import { getEventQrKeys } from "../qr-keys.ts";
import type { Pass } from "../repo.ts";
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
 * Con qué paga esa credencial: una cuenta de prueba que es solo suya. No es la de su persona, que es una misma para todos los
 * eventos: a cualquiera se lo puede anotar en otro evento con solo saber su correo, y con esa otra credencial se gastaría lo
 * que tiene en este. Tampoco es la que está en el contrato: quien organiza sabe de quién es cada una, y mirando la red
 * pública sabría quién compró. La llave no se guarda: sale del secreto del evento y del pase, como la de los canales sale de
 * la patrocinadora. La cuenta se abre con la primera compra (red.ts).
 */
export async function buyerKey(pass: Pick<Pass, "id" | "eventId">): Promise<Keypair> {
  const { credentialRoot } = await getEventQrKeys(pass.eventId);
  return Keypair.fromRawEd25519Seed(createHmac("sha256", credentialRoot).update(`rumbo.compras.${pass.id}`, "utf8").digest());
}

/** Lo que tiene esa cuenta, en la unidad mínima. Null: todavía no compró nada. */
export async function buyerBalance(pass: Pick<Pass, "id" | "eventId">): Promise<bigint | null> {
  return chargeNetwork.balance((await buyerKey(pass)).publicKey());
}
