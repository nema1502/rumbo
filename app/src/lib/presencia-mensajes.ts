// Los bytes que firma cada uno en una presencia. Es el espejo de contracts/rumbo-gate/src/messages.rs: los dos lados
// se prueban contra contracts/rumbo-gate/vectors.json. Largo fijo, enteros en big endian, sin separadores, y los tres
// empiezan igual: rótulo (18 bytes), red (32) y puerta (32). Lo usan el navegador, el servidor y el guion de la red.
import { sha256 } from "@noble/hashes/sha2.js";
import { base32Decode } from "./qr-codec.ts";

/** Dónde vale una firma: la red y la puerta del evento (su contrato, `C...`). */
export interface GateScope {
  networkPassphrase: string;
  gate: string;
}

const encoder = new TextEncoder();
const STRKEY_BYTES = 35;

/** Los 32 bytes crudos de una cuenta `G...` o de un contrato `C...`. */
export function addressBytes(address: string): Uint8Array {
  const decoded = /^[GC][A-Z2-7]{55}$/.test(address) ? base32Decode(address, STRKEY_BYTES) : null;
  if (!decoded) throw new Error("La dirección no tiene la forma esperada");
  return decoded.slice(1, 33);
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function uint(value: number, bytes: 4 | 8): Uint8Array {
  const out = new Uint8Array(bytes);
  const view = new DataView(out.buffer);
  if (bytes === 4) view.setUint32(0, value);
  else view.setBigUint64(0, BigInt(value));
  return out;
}

const head = (domain: string, scope: GateScope): Uint8Array =>
  concat(encoder.encode(domain), sha256(encoder.encode(scope.networkPassphrase)), addressBytes(scope.gate));

/** La firma la llave del evento: "esta llave de celular es de esta cuenta, con este pase". 178 bytes. */
export function gateCertificateMessage(scope: GateScope, account: string, pass: string, phone: Uint8Array): Uint8Array {
  return concat(head("rumbo.gate.cert.v1", scope), addressBytes(account), addressBytes(pass), phone);
}

/** La firma el celular de quien asiste, en cada ventana de 20 segundos: "estoy en este puesto". 122 bytes. */
export function hereMessage(scope: GateScope, account: string, station: number, window: number): Uint8Array {
  return concat(head("rumbo.gate.here.v1", scope), addressBytes(account), uint(station, 4), uint(window, 4));
}

/** Lo que firma el celular que lee. `at`, en segundos. */
export interface Reading {
  station: number;
  account: string;
  pass: string;
  phone: Uint8Array;
  window: number;
  at: number;
}

/** 194 bytes. */
export function readingMessage(scope: GateScope, r: Reading): Uint8Array {
  return concat(head("rumbo.gate.read.v1", scope), uint(r.station, 4), addressBytes(r.account), addressBytes(r.pass), r.phone, uint(r.window, 4), uint(r.at, 8));
}

/** La hora de la lectura, en segundos, desde la fecha ISO que guarda la cola. */
export const readingSeconds = (scannedAt: string): number => Math.floor(Date.parse(scannedAt) / 1000);
