// In English: a signing key that is born in this browser and never leaves it. The attendee's phone has one per pass, and
// the scanner has one per event.
//
// La llave de este celular para la puerta de dos firmas: una por credencial en el de quien asiste, y una por evento en
// el que lee. Nace acá, se guarda en IndexedDB y no se manda a ningún lado: solo viaja la pública. Si el navegador no
// sabe Ed25519, o no deja guardar una llave que no se puede leer, se guarda la semilla. Si no deja guardar nada, no hay
// llave, y todo sigue como en un evento sin puerta.
import { done, request } from "./cola.ts";
import { ed25519NewKey, ed25519Sign, type PrivateKey } from "./ed25519.ts";
import type { DeviceKey } from "./presencia-lectura.ts";

const DB_NAME = "rumbo-llaves";
const STORE = "llaves";
/** Un navegador que no contesta no puede demorar a nadie: se sigue sin llave. */
const TIMEOUT_MS = 3000;

interface StoredKey {
  publicKey: Uint8Array;
  privateKey: PrivateKey;
  /** Lo que firmó el evento sobre esta llave. Solo en el celular de quien asiste. */
  certificate?: string;
}

export interface SavedDeviceKey extends DeviceKey {
  certificate: string | null;
  saveCertificate(certificate: string): Promise<void>;
}

function open(): Promise<IDBDatabase> {
  const req = indexedDB.open(DB_NAME, 1);
  req.onupgradeneeded = () => req.result.createObjectStore(STORE);
  return request(req);
}

/** Cambia lo guardado con ese nombre, en un solo paso: dos pestañas a la vez se quedan con la misma llave. */
async function change(db: IDBDatabase, name: string, next: (current: StoredKey | undefined) => StoredKey): Promise<StoredKey> {
  const tx = db.transaction(STORE, "readwrite");
  const store = tx.objectStore(STORE);
  const current = (await request(store.get(name))) as StoredKey | undefined;
  const value = next(current);
  if (value !== current) store.put(value, name);
  await done(tx);
  return value;
}

async function load(name: string): Promise<SavedDeviceKey> {
  const db = await open();
  const create = async (readable: boolean) => {
    const fresh = await ed25519NewKey({ readable });
    return change(db, name, (current) => current ?? fresh);
  };
  const known = (await request(db.transaction(STORE).objectStore(STORE).get(name))) as StoredKey | undefined;
  const key = known ?? (await create(false).catch(() => create(true)));
  return {
    publicKey: key.publicKey,
    sign: (message) => ed25519Sign(key.privateKey, message),
    certificate: key.certificate ?? null,
    saveCertificate: async (certificate) => void (await change(db, name, (current) => ({ ...(current ?? key), certificate }))),
  };
}

/** Lo que contesta el navegador, o null si no deja guardar, falla o no contesta a tiempo. */
async function orNothing<T>(ask: () => Promise<T | null>): Promise<T | null> {
  if (typeof indexedDB === "undefined") return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), TIMEOUT_MS);
  });
  try {
    return await Promise.race([ask(), limit]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** La llave guardada con ese nombre, o una nueva. Null si este navegador no puede guardarla. */
export const deviceKey = (name: string): Promise<SavedDeviceKey | null> => orNothing(() => load(name));

/** La pública de una llave que este navegador ya tenía, sin crear ninguna. Null si no la tiene. */
export const knownDeviceKey = (name: string): Promise<Uint8Array | null> =>
  orNothing(async () => ((await request((await open()).transaction(STORE).objectStore(STORE).get(name))) as StoredKey | undefined)?.publicKey ?? null);
