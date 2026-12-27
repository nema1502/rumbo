// Salir de la cuenta en este navegador, siempre igual: primero la cuenta de Pollar (si quedara abierta, la próxima
// persona que use el navegador entraría con un toque) y después la sesión de Rumbo, que borra también las claves de
// los paneles que este navegador recordaba. Si Pollar no carga o no contesta, la de Rumbo se cierra igual.
import { loadPollar } from "@/components/evento/usePollar.ts";
import { writeAccountCookie } from "./cuenta-navegador.ts";

const POLLAR_TIMEOUT_MS = 5000;

async function closePollar(pollarKey: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Pollar no contestó a tiempo")), POLLAR_TIMEOUT_MS);
  });
  try {
    await Promise.race([loadPollar(pollarKey).then((client) => client.logout()), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Devuelve si la sesión de Rumbo quedó cerrada: sin conexión no se puede, y hay que decirlo. */
export async function cerrarSesion(pollarKey: string | null): Promise<boolean> {
  if (pollarKey) {
    await closePollar(pollarKey).catch((error: unknown) => console.warn("[pollar] No se pudo cerrar la cuenta en este navegador", error));
  }
  try {
    const res = await fetch("/api/organizador/salir", { method: "POST", credentials: "same-origin" });
    if (!res.ok) return false;
  } catch {
    return false;
  }
  writeAccountCookie(false);
  return true;
}
