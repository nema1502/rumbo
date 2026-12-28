// Las llaves del servidor para el auspicio con el celular. Salen de la cuenta de la puerta, así que no hay ninguna que guardar, y un
// guion y la app que corren con el mismo entorno llegan a las mismas. Ninguna es la de quien auspicia: esa nace en su celular.
import { createHmac } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { getGate } from "../../stellar.ts";

const derived = (label: string): Keypair => Keypair.fromRawEd25519Seed(createHmac("sha256", getGate().rawSecretKey()).update(`rumbo:sponsor:${label}`).digest());

/** La cuenta que reparte el USDC de prueba. */
export const payerKey = (): Keypair => derived("usdc");

/** Quien organiza el evento de práctica: cobra por cada persona, y lo termina. */
export const organizerKey = (eventId: string): Keypair => derived(`${eventId}:organizer`);

/** La cuenta de una persona inventada, y la llave de su celular. */
export const personKeys = (eventId: string, person: number): { account: Keypair; phone: Keypair } => ({
  account: derived(`${eventId}:person:${person}`),
  phone: derived(`${eventId}:phone:${person}`),
});

/** El celular que quiere sumar gente y que nadie autorizó. Es del servidor, y no es lo mismo que el de quien juega. */
export const intruderKey = (eventId: string): Keypair => derived(`${eventId}:intruder`);
