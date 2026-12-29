// In English: what the buyer's phone signs, with the key of their pass. Looking at a bill and paying it are two different
// messages, and paying names the amount on the screen.
//
// Lo que firma el celular de quien paga, con la llave de su credencial. No es el QR que se muestra en la puerta: ese lo
// puede leer cualquiera que lo tenga adelante, y con él no se paga nada. Mirar una cuenta y pagarla son dos mensajes
// distintos, y el de pagar lleva el monto que la persona tiene en pantalla.
import { ed25519Sign } from "../ed25519.ts";
import { base64urlToBytes, bytesToBase64url } from "../qr-codec.ts";

const encoder = new TextEncoder();

export const lookMessage = (code: string, passId: string): Uint8Array => encoder.encode(`rumbo.cobro.ver.${code}.${passId}`);
export const payMessage = (code: string, cents: number, passId: string): Uint8Array => encoder.encode(`rumbo.cobro.pagar.${code}.${cents}.${passId}`);

/** Una credencial de este celular: de qué pase es y con qué firma (la semilla que recibió al abrirla). */
export interface SigningPass {
  passId: string;
  seed: string;
}

/** Con qué se presenta una credencial ante el servidor. */
export interface PassProof {
  passId: string;
  signature: string;
}

async function sign({ passId, seed }: SigningPass, message: Uint8Array): Promise<PassProof> {
  return { passId, signature: bytesToBase64url(await ed25519Sign(base64urlToBytes(seed), message)) };
}

export const proveLook = (pass: SigningPass, code: string): Promise<PassProof> => sign(pass, lookMessage(code, pass.passId));
export const provePay = (pass: SigningPass, code: string, cents: number): Promise<PassProof> => sign(pass, payMessage(code, cents, pass.passId));
