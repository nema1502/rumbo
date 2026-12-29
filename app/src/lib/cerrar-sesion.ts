// Salir de la cuenta en este navegador, siempre igual: primero la cuenta de Pollar (si quedara abierta, la próxima
// persona que use el navegador entraría con un toque) y después la sesión de Rumbo, que borra también las claves de
// los paneles que este navegador recordaba. Si Pollar no carga o no contesta, la de Rumbo se cierra igual, y se avisa.
import { loadPollar } from "@/components/evento/usePollar.ts";
import { writeAccountCookie } from "./cuenta-navegador.ts";

/** El SDK corta su pedido a los 10 segundos y recién ahí borra la sesión guardada: hay que darle tiempo a que lo haga. */
export const POLLAR_TIMEOUT_MS = 12_000;

/**
 * Cómo quedó: "cerrada" del todo; "pollar_abierta" si se cerró Rumbo pero la cuenta con la que se entró puede seguir
 * abierta en este navegador; "abierta" si la de Rumbo no se pudo cerrar (sin conexión). Las dos últimas hay que decirlas.
 */
export type Salida = "cerrada" | "pollar_abierta" | "abierta";

async function closePollar(pollarKey: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Pollar no contestó a tiempo")), POLLAR_TIMEOUT_MS);
  });
  try {
    // Hasta que ready() no termina, el SDK no leyó la sesión guardada: logout() no encontraría nada que cerrar.
    const closed = loadPollar(pollarKey).then(async (client) => {
      await client.ready();
      await client.logout();
      // logout() puede resolver aunque otra pestaña haya cambiado la sesión o haya fallado el borrado.
      if (client.getAuthState?.().step === "authenticated" || (client.apiKeyHash && mayHavePollarSession(client.apiKeyHash))) {
        throw new Error("La cuenta sigue abierta");
      }
    });
    await Promise.race([closed, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// @pollar/core persiste la sesión como pollar:<proyecto>:session. Mirar sólo los nombres:
// no leer ni borrar datos del SDK. Si el navegador impide comprobarlo, que decida el SDK.
function mayHavePollarSession(project?: string): boolean {
  try {
    const storage = window.localStorage;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (project ? key === `pollar:${project}:session` : key?.startsWith("pollar:") && key.endsWith(":session")) return true;
    }
    return false;
  } catch {
    return true;
  }
}

/** Antes de cambiar de cuenta, no dejar la anterior disponible para firmar. No cerrar Rumbo:
 * al terminar, el servidor necesita su sesión anterior para revocarla y limpiar los paneles. */
export async function closePreviousPollar(pollarKey: string | null, previousPollar = false): Promise<void> {
  if (pollarKey && (previousPollar || mayHavePollarSession())) await closePollar(pollarKey);
}

export async function cerrarSesion(pollarKey: string | null, { localOnly = false }: { localOnly?: boolean } = {}): Promise<Salida> {
  let pollarClosed = true;
  // Con billetera se cierra también la sesión en memoria. Sin ella, buscar una sesión previa.
  if (pollarKey && (!localOnly || mayHavePollarSession())) {
    await closePollar(pollarKey).catch((error: unknown) => {
      pollarClosed = false;
      console.warn("[pollar] No se pudo cerrar la cuenta en este navegador", error);
    });
  }
  try {
    const res = await fetch("/api/organizador/salir", { method: "POST", credentials: "same-origin" });
    if (!res.ok) return "abierta";
  } catch {
    return "abierta";
  }
  writeAccountCookie(false);
  return pollarClosed ? "cerrada" : "pollar_abierta";
}
