// In English: test accounts that already exist on the network, waiting for whoever signs up next. Creating one takes a
// ledger, about five seconds, so a sign-up with one of these waits half as long. They are refilled after the answer is sent.
//
// Las cuentas de repuesto. SOLO RED DE PRUEBA. Crear la cuenta de una persona tarda un bloque, unos cinco segundos, y
// friendbot frena a quien le pide muchas seguidas. Acá esperan unas cuantas ya creadas: quien se inscribe toma una y solo
// espera a que el contrato la anote.
//
//   - Tomar una la saca de acá y la guarda a nombre de la persona (dev_accounts) en la misma transacción: nunca está en
//     los dos lados, y dos personas no toman la misma, tampoco desde dos servidores.
//   - Se reponen después de contestar, de a una tanda entre todas las instancias. Nadie las espera.
//   - Si no quedan, si falta la migración 036 o si la que tocó ya no existe en la red, la cuenta la crea friendbot, como
//     siempre. Nada de acá frena una inscripción.
import { Keypair } from "@stellar/stellar-sdk";
import { getDb } from "./base/index.ts";
import { BUSY, tryExclusive } from "./compartido.ts";
import { getEnv } from "./env.ts";
import { describeForLog } from "./log.ts";
import { SqlRepo, type DevAccount } from "./repo.ts";
import { solanaEnabled } from "./solana/index.ts";
import { MAX_OPERATIONS, createAccounts, existingAccounts } from "./stellar.ts";

/** Hasta cuántas se juntan si STELLAR_SPARE_ACCOUNTS no dice nada. */
const DEFAULT_SPARES = 40;
/** El tope: cada una deja quietos 2 XLM de la patrocinadora. */
export const MAX_SPARES = 500;

/** Hasta cuántas junta este servidor. Con cero no hay, y cada cuenta la crea friendbot. En Solana no hacen falta. */
export function spareTarget(): number {
  if (solanaEnabled()) return 0;
  const raw = getEnv("STELLAR_SPARE_ACCOUNTS", String(DEFAULT_SPARES));
  const count = Number(raw);
  if (Number.isInteger(count) && count >= 0) return Math.min(count, MAX_SPARES);
  console.warn(`[cuentas] STELLAR_SPARE_ACCOUNTS=${raw} tiene que ser un número entero, de 0 a ${MAX_SPARES}: sigue sin cuentas de repuesto`);
  return 0;
}

/** Con menos que esto se reponen: quince de cuarenta, que alcanzan para quienes llegan mientras entra la tanda. */
export const refillBelow = (target: number): number => Math.ceil((target * 3) / 8);

/** El contexto con el que se cifra cada llave (base/cifrado.ts). Al pasar a una persona se cifra de nuevo, con el suyo. */
const secretContext = (publicKey: string) => `spare_accounts.secret_key:${publicKey}`;

let ready = false;

/** Postgres se migra aparte del despliegue: hasta que corra la 036 no hay repuesto. Se recuerda que está, nunca que falta. */
export async function sparesReady(): Promise<boolean> {
  if (ready) return true;
  const db = getDb();
  ready = db.dialect !== "postgres" || Boolean((await db.one("SELECT to_regclass('spare_accounts') IS NOT NULL AS ready"))?.ready);
  return ready;
}

export async function countSpares(): Promise<number> {
  return Number((await getDb().one("SELECT COUNT(*) AS n FROM spare_accounts"))?.n ?? 0);
}

/** Otro pedido de la misma persona ya le guardó una cuenta: se deshace todo, y la de repuesto queda para quien venga. */
class AlreadyHasOne extends Error {}

/** Toma una de repuesto y la guarda a nombre de esa persona. Null si no hay de dónde. Nunca lanza. */
export async function takeSpareAccount(personId: string): Promise<DevAccount | null> {
  try {
    if (spareTarget() === 0 || !(await sparesReady())) return null;
    return await getDb().transaction(async (tx) => {
      // SKIP LOCKED: la que otro servidor está tomando en este instante no se espera, se pasa a la siguiente.
      const next = `SELECT public_key FROM spare_accounts LIMIT 1${tx.dialect === "postgres" ? " FOR UPDATE SKIP LOCKED" : ""}`;
      const row = await tx.one(`DELETE FROM spare_accounts WHERE public_key = (${next}) RETURNING public_key, secret_key`);
      if (!row) return null;
      const publicKey = String(row.public_key);
      let secretKey: string;
      try {
        secretKey = tx.secrets.openText(row.secret_key, secretContext(publicKey));
      } catch (error) {
        // Se descarta: si volviera a la fila, le tocaría a la próxima persona.
        console.warn(`[cuentas] Una cuenta de repuesto no se pudo leer y se descarta: ${describeForLog(error)}`);
        return null;
      }
      const saved = await new SqlRepo(tx).saveDevAccount({ personId, publicKey, secretKey, funded: false });
      if (saved.publicKey !== publicKey) throw new AlreadyHasOne();
      return saved;
    });
  } catch (error) {
    if (!(error instanceof AlreadyHasOne)) console.warn(`[cuentas] No se pudo tomar una cuenta de repuesto: ${describeForLog(error)}`);
    return null;
  }
}

/** Saca las que la red ya no conoce. La red de prueba se reinicia cada tanto, y ahí se borran todas las cuentas. */
async function dropMissing(): Promise<void> {
  const db = getDb();
  const all = (await db.all("SELECT public_key FROM spare_accounts")).map((row) => String(row.public_key));
  const existing = await existingAccounts(all);
  const missing = all.filter((publicKey) => !existing.has(publicKey));
  if (missing.length === 0) return;
  console.warn(`[cuentas] ${missing.length} cuentas de repuesto ya no están en la red: se descartan`);
  await db.run(`DELETE FROM spare_accounts WHERE public_key IN (${missing.map(() => "?").join(", ")})`, missing);
}

async function saveSpares(keys: Keypair[]): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO spare_accounts (public_key, secret_key, created_at) VALUES ${keys.map(() => "(?, ?, ?)").join(", ")}`,
    keys.flatMap((key) => [key.publicKey(), db.secrets.sealText(key.secret(), secretContext(key.publicKey())), now]),
  );
}

/**
 * Si quedan menos que `below`, crea las que falten para llegar a `upTo`. Antes saca las que la red ya no conoce. De a uno
 * entre todas las instancias: si otro ya está en eso, devuelve BUSY. Si no, cuántas creó.
 */
export function fillSpares(below: number, upTo: number): Promise<number | typeof BUSY> {
  return tryExclusive("spare-accounts", async () => {
    await dropMissing();
    const count = await countSpares();
    if (count >= below) return 0;
    for (let left = upTo - count; left > 0; left -= MAX_OPERATIONS) {
      const keys = Array.from({ length: Math.min(left, MAX_OPERATIONS) }, () => Keypair.random());
      // Se guardan recién con la transacción adentro. Si el servidor se cae en el medio, se pierden unos XLM de prueba.
      await createAccounts(keys.map((key) => key.publicKey()));
      await saveSpares(keys);
    }
    return upTo - count;
  });
}

/**
 * Las repone, si hace falta, después de contestar. Fuera de un pedido de Next (los guiones, las pruebas) empieza en el
 * momento, sin que nadie la espere. Con `suspect` las revisa aunque sobren: a alguien le tocó una que no está en la red.
 * Nunca falla: si no se pudo, lo vuelve a intentar la próxima inscripción.
 */
export async function refillSpares({ suspect = false } = {}): Promise<void> {
  const target = spareTarget();
  if (target === 0) return;
  const refill = async () => {
    try {
      const below = refillBelow(target);
      if (!(await sparesReady()) || (!suspect && (await countSpares()) >= below)) return;
      await fillSpares(below, target);
    } catch (error) {
      console.warn(`[cuentas] No se pudieron reponer las cuentas de repuesto: ${describeForLog(error)}`);
    }
  };
  try {
    // Se carga acá y no arriba porque los guiones también usan este archivo, y ahí next/server no está.
    const { after } = await import("next/server");
    after(refill);
  } catch {
    void refill();
  }
}
