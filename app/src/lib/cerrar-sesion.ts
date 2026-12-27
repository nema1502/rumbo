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
    });
    await Promise.race([closed, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function cerrarSesion(pollarKey: string | null): Promise<Salida> {
  let pollarClosed = true;
  if (pollarKey) {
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
