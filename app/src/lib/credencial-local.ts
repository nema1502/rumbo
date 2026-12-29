import { mergeCredentialStatus, type CredentialStatus } from "../components/credencial/al-dia.ts";
import type { CardNews } from "../components/world/path/card-news.ts";
import type { Lang } from "../i18n/types.ts";
import type { CredentialView } from "../server/evento/credencial.ts";
import { base64urlToBytes, bytesToBase64url, isValidPassId } from "./qr-codec.ts";
import type { GuideState } from "./guia-muestra.ts";
import type { LiveGate } from "./qr-live.ts";

// Lista explícita: no guardar la clave del enlace, el QR impreso ni el objeto completo del servidor (shownPass).
export type DatosCredencial = Pick<CredentialView, "kind" | "number" | "total" | "paid" | "checkedIn" | "arrival" | "benefits" | "visit" | "path"> & {
  pass: { id: string; diet?: string | null };
  person: { name: string; character?: string };
  ticketType: { name: string };
  team?: string | null;
};

/** `gate`: la puerta del evento, si tiene. Llega con cada consulta porque el pozo se puede abrir con la credencial en pantalla. `visit`: si ya contó. `guide`: solo en el evento de muestra. */
export type EstadoConsultado = CredentialStatus & Pick<CredentialView, "visit" | "arrival"> & { consulta?: number; gate?: LiveGate; guide?: GuideState };

export interface Copia {
  consulta?: number;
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

// Una entrada o entrega confirmada no se deshace. Los demás datos (mesa, nombre,
// lista de beneficios) sí pueden cambiar: se toman de la consulta más reciente.
export function combinarEstado(antes: CredentialStatus, nuevo: CredentialStatus): CredentialStatus {
  const junto = mergeCredentialStatus(antes, nuevo);
  const benefits = junto.benefits.map((b, i) => {
    const actual = nuevo.benefits[i];
    return actual && actual !== b ? { ...actual, redeemed: b.redeemed, state: b.state } : b;
  });
  return { ...junto, benefits };
}

// El mismo estado combinado que se ve en la tarjeta, nunca la respuesta completa de la API. `noticias`: lo que las tarjetas de
// los stands, el equipo y la votación le contaron al camino; en la copia no están, así que va lo último que dijeron.
export function copiaActual(copia: Copia, { benefits, checkedIn, consulta, gate, arrival }: EstadoConsultado, noticias: CardNews = {}): Copia {
  const { path } = copia.view;
  const view = { ...copia.view, benefits, checkedIn, ...(arrival ? { arrival } : {}), ...(path ? { path: { ...path, ...noticias } } : {}) };
  return { ...copia, ...(gate ? { live: { ...copia.live, gate } } : {}), consulta, view };
}

function combinarCopias(previa: Copia, entrante: Copia): Copia {
  if (previa.live.passId !== entrante.live.passId) throw new Error("pass");
  const [antes, nueva] = (previa.consulta ?? 0) > (entrante.consulta ?? 0) ? [entrante, previa] : [previa, entrante];
  const estado = combinarEstado(antes.view, nueva.view);
  return copiaActual(nueva, { ...estado, consulta: nueva.consulta });
}

export async function guardar(db: Almacen, copia: Copia, key: string, dispositivo = claveLocal, vigente = () => true) {
  const entrada = await indice(copia.live.passId, key);
  const clave = await dispositivo();
  while (vigente()) {
    const existente = db.getItem(entrada);
    const id = existente ?? crypto.randomUUID();
    const registro = db.getItem(PREFIJO + id);
    // Leer dentro del mismo turno de escritura: la respuesta de otra pestaña puede haber llegado antes.
    // Si el navegador perdió la clave de IndexedDB, regenerar desde la vista autenticada.
    const previa = registro ? await descifrar(registro, id, clave).catch(() => null) : null;
    const actual = previa ? combinarCopias(previa, copia) : copia;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const algoritmo = { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(id) };
    const datos = new TextEncoder().encode(JSON.stringify(actual));
    const cifrado = await crypto.subtle.encrypt(algoritmo, clave, datos);
    if (!vigente()) return;
    // Sin Web Locks, volver a combinar si otra pestaña escribió durante el cifrado.
    if (db.getItem(entrada) !== existente || db.getItem(PREFIJO + id) !== registro) continue;
    db.setItem(PREFIJO + id, JSON.stringify({ iv: bytesToBase64url(iv), datos: bytesToBase64url(new Uint8Array(cifrado)) }));
    db.setItem(entrada, id);
    return id;
  }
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
  const copia = await descifrar(registro, id, await dispositivo());
  if (!copia || (passId !== "guardada" && copia.live.passId !== passId)) return null;
  return copia;
}

async function descifrar(registro: string, id: string, clave: CryptoKey): Promise<Copia> {
  const { iv, datos } = JSON.parse(registro);
  const algoritmo = { name: "AES-GCM", iv: base64urlToBytes(iv).slice(), additionalData: new TextEncoder().encode(id) };
  const claro = await crypto.subtle.decrypt(algoritmo, clave, base64urlToBytes(datos).slice());
  return JSON.parse(new TextDecoder().decode(claro));
}
