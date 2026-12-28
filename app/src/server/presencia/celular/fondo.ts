// In English: the test USDC that sponsors deposit. It is bought a lot at a time, so nobody waits for a purchase.
//
// El USDC de prueba que ponen quienes auspician con su celular. SOLO RED DE PRUEBA. Lo reparte una cuenta del servidor que lo compra
// de a mucho, y se repone después de contestar: quien toca el botón no espera ninguna compra.
import { serialized } from "../../compartido.ts";
import { UsdcUnavailable, fromStroops, toStroops } from "../../stellar.ts";
import { keepAlive } from "./despues.ts";
import { payerKey } from "./llaves.ts";
import { phoneNetwork } from "./red.ts";

/** Lo que se compra de una vez, en USDC. */
const PURCHASE = 400;
/** Con menos que esto se repone. Alcanza para unos treinta juegos mientras llega lo nuevo. */
const LOW = toStroops(150);

export const payerAddress = (): string => payerKey().publicKey();

async function held(): Promise<bigint> {
  const [wallet] = await phoneNetwork().wallets([payerAddress()]);
  return wallet!.usdc ?? 0n;
}

/** Compra si hay menos que `least`. De a uno: con dos pedidos a la vez, el segundo encuentra lo que compró el primero. */
async function fill(least: bigint): Promise<void> {
  await serialized("sponsor-usdc", async () => {
    if ((await held()) >= least) return;
    try {
      await phoneNetwork().stockUp(payerKey(), Math.max(PURCHASE, fromStroops(least)));
    } catch (error) {
      // Si tanto no se consigue a buen precio, alcanza con lo que hace falta ahora.
      if (!(error instanceof UsdcUnavailable) || error.reason === "network") throw error;
      await phoneNetwork().stockUp(payerKey(), fromStroops(least));
    }
  });
}

/** Que haya para dar `needed`. `held` es lo que se acaba de leer. Lanza UsdcUnavailable si no se consigue. */
export async function ensureStock(needed: bigint, balance: bigint): Promise<void> {
  if (balance < needed) await fill(needed);
  else if (balance - needed < LOW) keepAlive("No se pudo reponer el USDC de quienes auspician", fill(LOW));
}

/** Llena el fondo antes de que haga falta: lo llama el guion que arma el evento de práctica. */
export const fillStock = (): Promise<void> => fill(LOW);
