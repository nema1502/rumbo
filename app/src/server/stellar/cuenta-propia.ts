// Lo que le falta a una cuenta para poder inscribirse: existir en la red, aceptar el USDC de prueba y que le alcance para
// su entrada. Qué cuenta es de qué persona está en ../cuenta-propia.ts.
import { Operation, type Keypair } from "@stellar/stellar-sdk";
import { assertTestnet } from "../env.ts";
import { solanaEnabled } from "../solana/index.ts";
import { NEW_ACCOUNT_XLM, submitClassic } from "./clasicas.ts";
import { accountExists, fromStroops, getBalance, hasTrustline, keepSponsorFunded, toStroops } from "./cuentas.ts";
import { sleepMs } from "./envio.ts";
import { getSponsor } from "./red.ts";
import { UsdcUnavailable, buyUsdc, getTestAsset, initialTestUsdc } from "./usdc.ts";

/** Si la red contestó que la transacción clásica no entra (con su código): seguro que no entró, y se puede mandar otra. */
const wasRejected = (error: unknown): boolean => error instanceof Error && /"transaction":"tx_/.test(error.message);

/**
 * Después de una operación clásica que falló, mira cada cinco segundos, hasta treinta, si igual pasó lo que se
 * buscaba. Horizon a veces se corta esperando ("Your transaction submission request has timed out") y la
 * transacción entra igual unos segundos después; o lo hizo otro (Pollar creó la cuenta entre la pregunta y el pedido).
 */
async function settledAnyway(check: () => Promise<boolean>, attempts = 6, everyMs = 5000): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    if (await check().catch(() => false)) return true;
    await sleepMs(everyMs);
  }
  return false;
}

/**
 * Lo que necesita una cuenta propia (la de Pollar) antes de inscribirse. Es un objeto para que las pruebas sin
 * red lo reemplacen, como rumboPass.
 */
export const walletChain = {
  /**
   * Que la cuenta exista en la red. Pollar la crea al entrar; si todavía no llegó (o falló), la crea la
   * patrocinadora. Devuelve true si la creó acá.
   */
  async ensureAccount(address: string): Promise<boolean> {
    // En Solana la cuenta de la persona no necesita existir: paga todo el servidor.
    if (solanaEnabled()) return false;
    if (await accountExists(address)) return false;
    await keepSponsorFunded();
    try {
      await submitClassic([Operation.createAccount({ destination: address, startingBalance: NEW_ACCOUNT_XLM })]);
      return true;
    } catch (error) {
      if (await settledAnyway(() => accountExists(address))) return false;
      throw error;
    }
  },
  /** Si la cuenta ya acepta el USDC de prueba. La línea de confianza la agrega la persona (con Pollar, setTrustline). */
  hasTestTrustline(address: string): Promise<boolean> {
    if (solanaEnabled()) return Promise.resolve(true);
    return hasTrustline(address, getTestAsset().asset);
  },
  /**
   * SOLO RED DE PRUEBA. Que a la cuenta le alcance para la entrada: si le falta USDC de prueba, se compra. Con la llave
   * de la cuenta (`owner`, el modo de prueba) lo paga con su propio XLM y se lleva el saldo inicial. Si no le alcanza,
   * o es una cuenta propia (el servidor no puede firmar por ella), lo paga la patrocinadora y le manda lo justo.
   * Lanza UsdcUnavailable si no hubo forma.
   */
  async topUpTestUsdc(address: string, minimum: number, owner?: Keypair): Promise<void> {
    // En Solana la compra misma acuña el saldo de prueba que le falta a quien compra.
    if (solanaEnabled()) return;
    assertTestnet();
    const { asset } = getTestAsset();
    const balance = await getBalance(address, asset);
    const missing = fromStroops(toStroops(minimum) - toStroops(balance ?? "0"));
    if (missing <= 0) return;
    // Una cuenta de antes de cambiar de USDC todavía no acepta el de ahora.
    const accept = owner && balance === null ? [Operation.changeTrust({ asset, source: address })] : [];
    const attempts: { payer: Keypair; amount: number }[] = [
      ...(owner ? [{ payer: owner, amount: Math.max(initialTestUsdc(), missing) }] : []),
      // Dos veces: si el precio se movió más que el margen, la segunda va con el precio nuevo.
      { payer: getSponsor(), amount: missing },
      { payer: getSponsor(), amount: missing },
    ];
    let problem: unknown;
    for (const { payer, amount } of attempts) {
      try {
        const purchase = await buyUsdc({ destination: address, amount, payer });
        await submitClassic([...accept, purchase.operation], owner && owner !== purchase.signer ? [owner, purchase.signer] : [purchase.signer]);
        return;
      } catch (error) {
        problem = error;
        // Sin mercado o sin red, otra cuenta que pague no cambia nada.
        if (error instanceof UsdcUnavailable) {
          if (error.reason === "no_funds" && payer === owner) continue;
          throw error;
        }
        if (wasRejected(error)) continue;
        // La red no dijo cómo terminó: se mira si llegó antes de rendirse, y no se compra dos veces.
        if (await settledAnyway(async () => Number((await getBalance(address, asset)) ?? 0) >= minimum)) return;
        break;
      }
    }
    throw new UsdcUnavailable("network", problem instanceof Error ? problem.message : String(problem));
  },
};
