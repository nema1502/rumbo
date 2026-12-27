// La app vivió en otro dominio antes de compartir el de la landing, y hay enlaces y códigos QR que lo llevan. Quien
// llega por ahí pasa al dominio de hoy, a la misma página. Lo prende RUMBO_OLD_HOSTS (dominios separados por coma);
// sin esa variable no cambia nada. Sin dependencias: corre en el middleware.
import { esEscaner } from "../components/escaner/ruta.ts";

/** El dominio de una entrada de la lista, aunque la hayan escrito como dirección completa. */
function hostOf(entry: string): string {
  return entry.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
}

/**
 * Lo que sigue contestando en el dominio viejo. La API, porque una redirección a otro dominio le saca la cabecera
 * Authorization a quien usa el MCP y pierde lo que manda el escáner. El escáner, porque lo que todavía no mandó está
 * guardado en el navegador para ese dominio. Y la credencial guardada para ver sin conexión, por lo mismo.
 */
function staysOnOldHost(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "");
  return esEscaner(path) || path === "/api" || path.startsWith("/api/") || path.startsWith("/_next/") || path === "/p/guardada" || path.includes(".");
}

export interface OldHostRequest {
  method: string;
  /** La cabecera Host del pedido. */
  host: string | null;
  pathname: string;
  /** La consulta con su signo de pregunta, o vacía. */
  search: string;
}

/**
 * A dónde mandar un pedido que llegó por un dominio viejo, o null si se contesta acá. El destino es siempre el origen
 * de baseUrl: del pedido salen la ruta y la consulta, nunca el dominio.
 */
export function oldHostRedirect(request: OldHostRequest, oldHosts: string | undefined, baseUrl: string | undefined): string | null {
  if (!oldHosts || !baseUrl || !request.host) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  const host = request.host.toLowerCase();
  if (!oldHosts.split(",").map(hostOf).includes(host)) return null;
  if (staysOnOldHost(request.pathname)) return null;

  let target: URL;
  try {
    target = new URL(new URL(baseUrl).origin);
  } catch {
    return null; // una NEXT_PUBLIC_BASE_URL mal escrita no manda a nadie a ningún lado
  }
  if (target.host === host) return null;
  // Con los campos y no con new URL(ruta, base): "//otro.example" sería otro dominio, y así es solo una ruta rara.
  target.pathname = request.pathname;
  target.search = request.search;
  return target.href;
}
