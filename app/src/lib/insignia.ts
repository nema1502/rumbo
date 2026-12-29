// La insignia de haber estado en un evento, como un POAP (contracts/rumbo-badge), con lo que sabe de ella la pantalla. Es pública: no
// lleva el nombre de nadie ni nada que sirva para entrar.

/** La de una credencial. */
export interface BadgeView {
  /** El contrato de las insignias de ese evento y el número de esta: lo que pide una billetera para mostrarla. */
  contract: string;
  number: number;
  /** Su página. Se le puede mandar a cualquiera. */
  path: string;
  /** Dónde se comprueba, en el explorador. */
  checkUrl: string;
  /** La billetera a donde la llevó, o null si sigue en la cuenta con la que entró. */
  wallet: string | null;
  /** Si se la puede llevar a su billetera: una sola vez, y solo si la llave de esa cuenta la guarda el servidor. */
  canMove: boolean;
  /** Solo si Rumbo aún guarda la llave del titular y puede registrar la baja. */
  canBurn?: boolean;
}

/**
 * Lo que contesta /api/pase/<pase>/insignia. `isNew`: se la dieron con este pedido. "waiting": la red todavía no tiene anotada su entrada, y se
 * vuelve a pedir en unos segundos.
 */
export type BadgeAnswer = { state: "ready"; badge: BadgeView; isNew: boolean } | { state: "waiting" };

export const badgePath = (contract: string, number: number): string => `/insignia/${contract}/${number}`;
