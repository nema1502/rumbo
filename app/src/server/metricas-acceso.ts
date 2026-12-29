import type { NextRequest } from "next/server";
import { pollarEnabled } from "./accounts.ts";
import { isAccountKey } from "./cuenta-propia.ts";
import { getEnv } from "./env.ts";
import { todaysMetrics } from "./metricas.ts";
import { organizerFromCookies, organizerFromRequest } from "./organizador.ts";

let lastWarning: string | undefined;

/** Un error cierra la lista entera. Se avisa sin copiar al registro lo que se pegó en la variable. */
function teamAccounts(): string[] {
  const raw = getEnv("RUMBO_TEAM_ACCOUNTS", "").trim();
  const accounts = raw.split(",").map((key) => key.trim());
  const invalid = accounts.findIndex((key) => !isAccountKey(key));
  if (invalid === -1) {
    lastWarning = undefined;
    return accounts;
  }
  const reason = raw ? `cuenta pública inválida en la posición ${invalid + 1}` : "lista vacía";
  if (lastWarning !== reason) console.warn(`[metricas] RUMBO_TEAM_ACCOUNTS: ${reason}. Acceso desactivado.`);
  lastWarning = reason;
  return [];
}

/** La página y la API solo leen cifras. Este permiso no interviene en el acceso a eventos. */
export async function teamAccess(request?: NextRequest) {
  if (!pollarEnabled()) return null;
  const accounts = teamAccounts();
  if (!accounts.length) return null;
  const organizer = request ? await organizerFromRequest(request) : await organizerFromCookies();
  return organizer && accounts.includes(organizer.publicKey);
}

export async function teamMetrics(request?: NextRequest) {
  return await teamAccess(request) ? todaysMetrics() : null;
}
