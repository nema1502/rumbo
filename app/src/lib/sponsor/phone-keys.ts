// In English: the sponsor's keys, born on this phone. One is their Stellar account; the other reads people at the gate. Neither leaves.
//
// Las llaves de quien auspicia nacen en su celular y no salen de ahí: una es su cuenta de Stellar, y con la otra lee a la gente. Se
// guardan como la de la credencial (lib/llave-dispositivo.ts). Si el navegador no deja guardar nada, viven mientras la pestaña esté
// abierta, y `saved` lo dice para poder avisar.
import { ed25519NewKey, ed25519Sign } from "../ed25519.ts";
import { deviceKey, knownDeviceKey } from "../llave-dispositivo.ts";
import type { DeviceKey } from "../presencia-lectura.ts";
import { base32Encode } from "../qr-codec.ts";

export interface SponsorKeys {
  /** Su cuenta de Stellar, `G...`: la llave pública, como la escribe la red. */
  account: string;
  /** Firma con la llave de esa cuenta. */
  sign(message: Uint8Array): Promise<Uint8Array>;
  /** Con la que este celular lee a la gente. */
  reader: DeviceKey;
  /** False: este navegador no guarda llaves, y se pierden al cerrar la pestaña. */
  saved: boolean;
}

/** La cuenta de Stellar de una llave pública: su tipo, los 32 bytes y dos de control. */
export function accountOf(publicKey: Uint8Array): string {
  const bytes = new Uint8Array(35);
  bytes[0] = 6 << 3;
  bytes.set(publicKey, 1);
  let check = 0;
  for (const byte of bytes.subarray(0, 33)) {
    check ^= byte << 8;
    for (let i = 0; i < 8; i++) check = ((check << 1) ^ (check & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  bytes[33] = check & 0xff;
  bytes[34] = check >> 8;
  return base32Encode(bytes);
}

const accountName = (gate: string) => `auspicia:${gate}`;
const readerName = (gate: string) => `auspicia-lee:${gate}`;

/** Las de esta pestaña, cuando el navegador no guarda. */
const unsaved = new Map<string, DeviceKey>();

async function keyNamed(name: string): Promise<{ key: DeviceKey; saved: boolean }> {
  const before = unsaved.get(name);
  if (before) return { key: before, saved: false };
  const kept = await deviceKey(name);
  if (kept) return { key: kept, saved: true };
  const { publicKey, privateKey } = await ed25519NewKey();
  const key = { publicKey, sign: (message: Uint8Array) => ed25519Sign(privateKey, message) };
  unsaved.set(name, key);
  return { key, saved: false };
}

/** Las llaves de este celular para auspiciar en esa puerta. Las crea la primera vez. */
export async function sponsorKeys(gate: string): Promise<SponsorKeys> {
  const [own, reader] = await Promise.all([keyNamed(accountName(gate)), keyNamed(readerName(gate))]);
  return { account: accountOf(own.key.publicKey), sign: own.key.sign, reader: reader.key, saved: own.saved && reader.saved };
}

/** Si este celular ya auspició en esa puerta. No crea nada. */
export async function hasSponsorKeys(gate: string): Promise<boolean> {
  return unsaved.has(accountName(gate)) || (await knownDeviceKey(accountName(gate))) !== null;
}
