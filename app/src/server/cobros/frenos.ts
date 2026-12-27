// Los frenos de los cobros. Ninguno se nota en una fila de verdad: están para que un celular o un guion no llenen la base
// ni gasten la red.
import { limiter, type Limiter } from "../limites.ts";

const MINUTE = 60_000;

/** Los pagos que una misma credencial manda a la red: treinta en diez minutos. */
export function payAttempts(): Limiter {
  return limiter("stand-pay", { windowMs: 10 * MINUTE, perKey: 30, global: Number.MAX_SAFE_INTEGER, lockMs: 2 * MINUTE, maxLockMs: 30 * MINUTE, forgetMs: 120 * MINUTE });
}

/** Los cobros que arma un stand: trescientos en diez minutos, uno cada dos segundos entre todos sus celulares. */
export function chargeAttempts(): Limiter {
  return limiter("stand-charge", { windowMs: 10 * MINUTE, perKey: 300, global: Number.MAX_SAFE_INTEGER, lockMs: MINUTE, maxLockMs: 10 * MINUTE, forgetMs: 60 * MINUTE });
}
