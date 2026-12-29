// Anotarse para votar. Acá sí se sabe quién es: la credencial, su cuenta y el compromiso, un número que sale de dos
// secretos que nunca dejan el navegador. Que una persona se anotó es público. Lo que votó no se puede sacar de acá,
// porque el voto llega aparte (votar.ts) y no dice de qué compromiso salió.
//
// Con la cuenta de prueba que guarda el servidor, firma el servidor. Con la cuenta propia (Pollar) va en dos pasos,
// como la inscripción (src/server/evento/inscripcion.ts): el primer pedido devuelve la autorización sin firmar y el
// segundo la trae firmada.
import { DevAccountProvider, getAccountProvider } from "../accounts.ts";
import { checkSignedAuthEntry } from "../cuenta-propia.ts";
import { ballotEnrollAttempts } from "../limites.ts";
import type { Pass, Repo } from "../repo.ts";
import { NETWORK_PASSPHRASE } from "../stellar.ts";
import { FIELD_ORDER, expectedEnrollEntry, explain, voteChain, voteErrorOf } from "./contrato.ts";
import { forgetCopy } from "./lectura.ts";
import { findBallot } from "./votacion.ts";

export interface EnrollInput {
  ballotId: unknown;
  commitment: unknown;
  /** Solo en el segundo paso de la cuenta propia: la autorización firmada, en XDR base64. */
  signedAuthEntry?: unknown;
}

export type EnrollResult =
  | { ok: true; index: number }
  /** La cuenta es de la persona: su dispositivo firma `authEntry` y vuelve a mandar el pedido con `signedAuthEntry`. */
  | { ok: false; error: "sign_required"; authEntry: string; validUntilLedger: number }
  /** `pending`: el escáner ya la marcó adentro, pero esa entrada todavía no llegó a la red. Es cosa de esperar un poco. */
  | { ok: false; error: "not_checked_in"; pending: boolean }
  | { ok: false; error: "not_found" | "already_enrolled" | "closed" | "full" | "invalid" | "signature_invalid" | "blocked" | "busy" };

const failed = (error: Exclude<EnrollResult, { ok: true } | { error: "sign_required" | "not_checked_in" }>["error"]): EnrollResult => ({ ok: false, error });

/** Un número del campo, en texto decimal y sin ceros adelante, o null. */
export function fieldNumber(value: unknown): string | null {
  if (typeof value !== "string" || !/^\d{1,78}$/.test(value)) return null;
  const n = BigInt(value);
  return n < FIELD_ORDER ? String(n) : null;
}

export async function enrollInBallot(repo: Repo, pass: Pass, input: EnrollInput): Promise<EnrollResult> {
  const ballot = typeof input.ballotId === "string" ? await findBallot(input.ballotId) : null;
  if (!ballot || ballot.eventId !== pass.eventId) return failed("not_found");
  const commitment = fieldNumber(input.commitment);
  // El cero es el lugar vacío del árbol: nadie podría haberlo sacado de sus secretos.
  if (commitment === null || commitment === "0") return failed("invalid");
  if (ballot.status === "closed") return failed("closed");
  // El contrato vuelve a comprobar que entró; esto evita preguntarle a la red por quien todavía no pasó la puerta.
  if (pass.status !== "checked_in" || pass.revokedAt || !pass.account) {
    // La puerta la leyó recién y esa entrada está viajando a la red: la credencial ya dice que entró, así que no se la
    // manda de vuelta a la puerta.
    const onTheWay = !pass.revokedAt && pass.account !== null && (await repo.listCheckInsForPass(pass.id)).length > 0;
    return { ok: false, error: "not_checked_in", pending: onTheWay };
  }
  const type = await repo.getTicketType(pass.ticketTypeId);
  const passContract = type?.contractId ?? (await repo.getEventById(pass.eventId))?.contractId;
  if (!passContract) return failed("not_found");
  if ((await ballotEnrollAttempts().take(pass.id)) > 0) return failed("blocked");

  const { contractId } = ballot;
  const account = pass.account;
  const chain = voteChain();
  try {
    // Al borrar sus datos, el pase puede cambiar de persona, pero nunca de cuenta.
    const link = await repo.getWalletLinkByAccount(account);
    let enrolled: { index: number };
    if (link) {
      if (input.signedAuthEntry === undefined) {
        const { entryXdr, validUntilLedger } = await chain.prepareEnroll(contractId, passContract, account, commitment);
        return { ok: false, error: "sign_required", authEntry: entryXdr, validUntilLedger };
      }
      const signed = String(input.signedAuthEntry);
      const entryXdr = expectedEnrollEntry(signed, contractId, passContract, account, commitment);
      const check = entryXdr ? checkSignedAuthEntry(signed, { entryXdr, publicKey: account }, NETWORK_PASSPHRASE) : null;
      if (!check?.ok) return failed("signature_invalid");
      enrolled = await chain.submitEnroll(contractId, passContract, account, commitment, check.entry);
    } else {
      // Quien ligó su cuenta después de esta inscripción conserva acá la de prueba, y esa la firma el servidor.
      const owner = await repo.devAccountOwner(account);
      const accounts = owner ? new DevAccountProvider(repo) : getAccountProvider(repo);
      const signer = await accounts.authSigner(owner ?? pass.personId);
      if (signer.address !== account) return failed("busy");
      enrolled = await chain.enroll(contractId, passContract, account, commitment, signer);
    }
    forgetCopy(contractId);
    return { ok: true, index: enrolled.index };
  } catch (error) {
    switch (voteErrorOf(error)) {
      case "NotCheckedIn":
        return { ok: false, error: "not_checked_in", pending: true };
      case "AlreadyEnrolled":
        return sameEnrollment(contractId, account, commitment);
      case "Closed":
        return failed("closed");
      case "TreeFull":
        return failed("full");
      case "NotCanonical":
        return failed("invalid");
      default:
        console.warn(`[votacion] No se pudo anotar en la votación ${ballot.id}: ${explain(error)}`);
        return failed("busy");
    }
  }
}

/**
 * Ya estaba anotada. Si fue con este mismo compromiso, un pedido anterior entró y su respuesta se perdió (el celular
 * sin señal): se contesta como si recién saliera, para que pueda votar con los secretos que ya tiene.
 */
async function sameEnrollment(contractId: string, account: string, commitment: string): Promise<EnrollResult> {
  try {
    const index = await voteChain().enrollment(contractId, account);
    if (index !== null && (await voteChain().leaves(contractId, index, 1))[0] === commitment) {
      forgetCopy(contractId);
      return { ok: true, index };
    }
  } catch {
    // Sin respuesta de la red no se sabe si era el mismo: que lo vuelva a intentar.
    return failed("busy");
  }
  return failed("already_enrolled");
}
