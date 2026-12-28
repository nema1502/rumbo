// La prueba de que una cuenta es de este celular: una firma sobre un texto fijo, que solo puede hacer quien tiene la llave. Con ella el
// servidor sabe a quién le contesta, sin contraseñas ni cuentas. No sirve para mover plata: lo que se firma para la red son 32 bytes, y
// esto es un texto más largo que empieza diciendo qué es.
import { ed25519Verify } from "../ed25519.ts";
import { addressBytes } from "../presencia-mensajes.ts";
import { parseDeviceSignature } from "../presencia-lectura.ts";
import { TESTNET } from "./types.ts";

/** `gate`: la puerta del evento para el que vale. */
export const ownershipMessage = (gate: string): Uint8Array => new TextEncoder().encode(`rumbo.sponsor.owner.v1 | ${TESTNET} | ${gate}`);

export async function isOwner(account: unknown, proof: unknown, gate: string): Promise<boolean> {
  const signature = parseDeviceSignature(proof);
  if (!signature || typeof account !== "string") return false;
  try {
    return await ed25519Verify(addressBytes(account), ownershipMessage(gate), signature);
  } catch {
    return false;
  }
}
