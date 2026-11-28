import { decideVerdict, whoIs, type LocalUsage, type ScanSnapshot, type Verdict } from "./escaner-api.ts";
import type { QrVerification } from "./qr-codec.ts";

/**
 * Solo ofrece entregar antes de que llegue la entrada en una mesa explícitamente sin cupo.
 * Una foto vieja sin información de stock no alcanza. No inventa un check-in: el canje viaja
 * por la cola normal y NotCheckedIn lo mantiene pendiente hasta que la Puerta sincronice.
 */
export function canjeSinEntrada(verification: QrVerification, snapshot: ScanSnapshot, local: LocalUsage | undefined): Verdict | null {
  if (!verification.ok || snapshot.station.kind !== "benefit" || snapshot.stock !== null) return null;
  const pass = snapshot.passes.find((p) => p.id === verification.passId);
  const verdict = decideVerdict(verification, snapshot.station, pass, local);
  if (verdict.kind !== "no" || verdict.reason !== "not_checked_in" || !pass) return null;
  const common = { passId: pass.id, name: pass.name, ...whoIs(pass, snapshot.station), ...(verification.via === "printed" ? { via: "printed" as const } : {}) };
  // Un canje pendiente ya cuenta como entregado, aunque todavía no haya llegado la entrada.
  const at = pass.redeemed[snapshot.station.id] ?? local?.redeemed[snapshot.station.id];
  return at ? { kind: "already", action: "redeem", at, ...common } : { kind: "ok", action: "redeem", ...common };
}
