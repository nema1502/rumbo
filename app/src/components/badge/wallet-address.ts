// La dirección de una billetera de Stellar, como la pega una persona: una cuenta (G) o el contrato de una billetera con passkey (C).
const SHAPE = /^[GC][A-Z2-7]{55}$/;

/** Lo que copió puede traer espacios, renglones o algo alrededor. Null si adentro no hay ninguna. */
export function addressIn(text: string): string | null {
  const found = text.toUpperCase().match(/[A-Z0-9]+/g)?.filter((word) => SHAPE.test(word)) ?? [];
  return found.length === 1 ? found[0]! : null;
}

/** Las cuatro primeras y las cuatro últimas: lo que se compara a ojo con la billetera. */
export const ends = (address: string): [string, string] => [address.slice(0, 4), address.slice(-4)];

/** Para quien no tiene ninguna: la de la fundación de Stellar, la misma que nombra InWallet.tsx. */
export const GET_WALLET_URL = "https://varialwallet.com/";
