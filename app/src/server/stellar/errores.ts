// Los errores de los contratos y de los envíos: los códigos de rumbo-pass con su nombre, cuáles no tiene sentido
// reintentar, y cómo se saca el código de lo que contesta la red, sea al simular o cuando la transacción entró y falló.
import { scValToNative, type rpc, type xdr } from "@stellar/stellar-sdk";

/** Los errores del contrato. Los códigos son parte de la interfaz y no se renumeran. */
export const CONTRACT_ERRORS = {
  1: "NoPass",
  2: "AlreadyHasPass",
  3: "SoldOut",
  4: "AlreadyCheckedIn",
  5: "NotCheckedIn",
  6: "AlreadyRedeemed",
  7: "NoSuchBenefit",
  8: "NotAuthorized",
  9: "NotFree",
  10: "NotPaid",
  11: "InvalidPrice",
  12: "InvalidFee",
  13: "InvalidCapacity",
  14: "InvalidBenefits",
  15: "NotConfigured",
} as const;
export type ContractErrorCode = keyof typeof CONTRACT_ERRORS;
export type ContractErrorName = (typeof CONTRACT_ERRORS)[ContractErrorCode];

/**
 * Los errores del contrato con los que no tiene sentido volver a intentar un registro del escáner: el pase
 * no existe en la cadena, el beneficio no está, la puerta no es la del evento o el contrato no se configuró.
 * Un registro del espejo con uno de estos errores quedó rechazado, no pendiente de sincronizar.
 */
export const PERMANENT_CONTRACT_ERRORS: ReadonlySet<string> = new Set<ContractErrorName>(["NoPass", "NoSuchBenefit", "NotAuthorized", "NotConfigured"]);

export function isPermanentContractError(error: string | null | undefined): boolean {
  return Boolean(error && PERMANENT_CONTRACT_ERRORS.has(error));
}

/** Un error del contrato o de la red, con el código del contrato si lo hubo ("Error(Contract, #6)"). */
export class ContractError extends Error {
  readonly code: ContractErrorCode | null;
  readonly errorName: ContractErrorName | null;
  /** El número como lo dio la red, también si es de un contrato que no es rumbo-pass. */
  readonly rawCode: number | null;
  readonly detail: string | null;

  constructor(message: string, code: number | null, detail: string | null = null) {
    const known = code !== null && code in CONTRACT_ERRORS ? (code as ContractErrorCode) : null;
    super(known ? `${message} [${CONTRACT_ERRORS[known]}]` : message);
    this.name = "ContractError";
    this.code = known;
    this.errorName = known ? CONTRACT_ERRORS[known] : null;
    this.rawCode = code;
    this.detail = detail;
  }

  is(name: ContractErrorName): boolean {
    return this.errorName === name;
  }
}

export function isContractError(error: unknown, name?: ContractErrorName): error is ContractError {
  return error instanceof ContractError && (name === undefined || error.errorName === name);
}

/** Si el contrato dijo que eso ya estaba hecho: la marca de "doble" del espejo. */
export function isAlreadyDone(error: unknown): boolean {
  return isContractError(error) && (error.errorName === "AlreadyCheckedIn" || error.errorName === "AlreadyRedeemed" || error.errorName === "AlreadyHasPass");
}

/**
 * La transacción entró y falló sin que el contrato diera un motivo: lo que se simuló ya no era lo que había en la red
 * (creció una lista, o tocó escribir en otra página). No dejó nada hecho, así que se puede simular y mandar de nuevo.
 */
export class OutdatedSimulation extends ContractError {}

/** No se llegó a enviar, el nodo rechazó la transacción de forma definitiva o venció sin entrar.
 * A diferencia de un timeout tras enviar, permite soltar la reserva de emisión. */
export class SubmissionRejected extends ContractError {}

/**
 * El número de secuencia ya se había usado: el nodo al que se le preguntó por la cuenta todavía no conocía su última transacción. La que
 * se mandó con ese número no entró ni va a entrar.
 */
export class StaleSequence extends SubmissionRejected {}

/** Venció sin haber entrado: con la red llena quedó afuera. No hizo nada ni lo va a hacer, así que se puede armar otra. */
export class ExpiredTransaction extends SubmissionRejected {}

export function parseContractCode(text: string): number | null {
  const match = /Error\(Contract, #(\d+)\)/.exec(text);
  return match ? Number(match[1]) : null;
}

export function describeEvents(events: xdr.DiagnosticEvent[] | undefined): string | null {
  const parts = (events ?? [])
    .map((event) => {
      try {
        const body = event.event.body;
        if (body.type !== "v0") return "";
        return JSON.stringify(scValToNative(body.v0.data), (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v));
      } catch {
        return "";
      }
    })
    .filter(Boolean);
  return parts.length ? parts.join(" | ") : null;
}

/**
 * El código del contrato con el que terminó una transacción que entró y falló. No está en los datos de los eventos sino en
 * los temas de "host_fn_failed", que es el cierre de la llamada de afuera: un error de otro contrato, como el del USDC, no
 * se confunde con uno del nuestro. Sin esto, dos canjes a la vez dejaban al segundo como "error desconocido".
 */
export function contractCodeOf(events: xdr.DiagnosticEvent[] | undefined): number | null {
  for (const event of events ?? []) {
    try {
      const body = event.event.body;
      if (body.type !== "v0") continue;
      const [name, error] = body.v0.topics.map((topic) => scValToNative(topic) as unknown);
      if (name !== "host_fn_failed") continue;
      const { type, code } = (error ?? {}) as { type?: unknown; code?: unknown };
      return type === "contract" && typeof code === "number" ? code : null;
    } catch {
      continue;
    }
  }
  return null;
}

export function errorFromSimulation(sim: rpc.Api.SimulateTransactionErrorResponse): ContractError {
  const detail = describeEvents(sim.events);
  return new ContractError(`El contrato rechazó la operación: ${sim.error}`, parseContractCode(sim.error) ?? parseContractCode(detail ?? ""), detail);
}
