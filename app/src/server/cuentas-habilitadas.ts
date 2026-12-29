import { pollarEnabled } from "./accounts.ts";
import { passkeyOrigin } from "./passkeys/config.ts";

/** Para ofrecer el ingreso a Rumbo. No habilita una billetera ni autoriza pagos. */
export function accountsEnabled(): boolean {
  return !!passkeyOrigin() || pollarEnabled();
}
