import type { Lang } from "../i18n/types.ts";
import type { CredentialView } from "../server/evento/credencial.ts";
import { base64urlToBytes, bytesToBase64url, isValidPassId } from "./qr-codec.ts";

// Lista explícita: no guardar la clave del enlace, el QR impreso ni el objeto completo del servidor.
export type DatosCredencial = Pick<CredentialView, "kind" | "number" | "total" | "paid" | "checkedIn" | "benefits"> & {
  pass: { id: string; diet?: string | null };
  person: { name: string };
  ticketType: { name: string };
  team?: string | null;
};

export interface Copia {
  live: CredentialView["live"];
  view: DatosCredencial;
  evento: string;
  detalle: string;
  lang: Lang;
}

type Almacen = Pick<Storage, "getItem" | "setItem">;
const PREFIJO = "rumbo.credencial.v1.";
const ID = /^[a-f0-9-]{36}$/;

async function indice(passId: string, key: string) {
  const bytes = new TextEncoder().encode(passId + ":" + key);
  return PREFIJO + Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (x) => x.toString(16).padStart(2, "0")).join("");
}

// Una clave no exportable por perfil y origen. Copiar localStorage no alcanza para usar el pase.
// No protege contra código malicioso que ya se esté ejecutando en el mismo origen.
async function claveLocal(): Promise<CryptoKey> {
  const nueva = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("rumbo-credenciales", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("claves").put(nueva, "local");
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("blocked"));
    request.onsuccess = () => {
      const db = request.result;
      const leer = db.transaction("claves").objectStore("claves").get("local");
      leer.onsuccess = () => resolve(leer.result);
      leer.onerror = () => reject(leer.error);
      db.close();
    };
  });
}

// El mismo estado combinado que se ve en la tarjeta, nunca la respuesta completa de la API.
export function copiaActual(copia: Copia, { benefits, checkedIn }: Pick<DatosCredencial, "benefits" | "checkedIn">): Copia {
  return { ...copia, view: { ...copia.view, benefits, checkedIn } };
}

export async function guardar(db: Almacen, copia: Copia, key: string, dispositivo = claveLocal, vigente = () => true) {
  const entrada = await indice(copia.live.passId, key);
  const id = db.getItem(entrada) ?? crypto.randomUUID();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const algoritmo = { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(id) };
  const datos = new TextEncoder().encode(JSON.stringify(copia));
  const cifrado = await crypto.subtle.encrypt(algoritmo, await dispositivo(), datos);
  // La consulta siguiente puede haber llegado mientras IndexedDB y el cifrado estaban en curso.
  if (!vigente()) return;
  db.setItem(PREFIJO + id, JSON.stringify({ iv: bytesToBase64url(iv), datos: bytesToBase64url(new Uint8Array(cifrado)) }));
  db.setItem(entrada, id);
  return id;
}

export async function abrir(db: Almacen, url: URL, dispositivo = claveLocal): Promise<Copia | null> {
  const passId = url.pathname.slice(3);
  let id: string | null;
  if (url.pathname === "/p/guardada") {
    const referencia = url.hash.slice(1);
    id = /^[a-f0-9]{64}$/.test(referencia) ? db.getItem(PREFIJO + referencia) : referencia;
  } else {
    const keys = url.searchParams.getAll("k");
    if (!url.pathname.startsWith("/p/") || !isValidPassId(passId) || keys.length !== 1 || !keys[0]) return null;
    id = db.getItem(await indice(passId, keys[0]));
  }
  if (!id || !ID.test(id)) return null;
  const registro = db.getItem(PREFIJO + id);
  if (!registro) return null;
  const { iv, datos } = JSON.parse(registro);
  const algoritmo = { name: "AES-GCM", iv: base64urlToBytes(iv).slice(), additionalData: new TextEncoder().encode(id) };
  const claro = await crypto.subtle.decrypt(algoritmo, await dispositivo(), base64urlToBytes(datos).slice());
  const copia = JSON.parse(new TextDecoder().decode(claro)) as Copia;
  if (!copia || (passId !== "guardada" && copia.live.passId !== passId)) return null;
  return copia;
}
