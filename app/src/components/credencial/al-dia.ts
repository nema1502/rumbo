// Lo que la credencial abierta pone al día sola: el estado (entró o no) y los chips de los canjes. La consulta
// repetida lee solo la base, y la primera carga pudo haber confirmado algo con la cadena que la base todavía no
// tiene: una entrada o un canje no se deshacen, así que lo que ya se mostró como hecho queda.
import type { CredentialBenefit, CredentialView } from "../../server/evento/credencial.ts";

export type CredentialStatus = Pick<CredentialView, "checkedIn" | "benefits">;

export function mergeCredentialStatus(shown: CredentialStatus, fresh: CredentialStatus): CredentialStatus {
  const done = new Map(shown.benefits.filter((b) => b.redeemed).map((b) => [b.id, b]));
  const benefits: CredentialBenefit[] = fresh.benefits.map((b) => (b.redeemed ? b : (done.get(b.id) ?? b)));
  return { checkedIn: shown.checkedIn || fresh.checkedIn, benefits };
}
