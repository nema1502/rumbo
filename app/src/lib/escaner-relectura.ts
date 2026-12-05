import type { Verdict } from "./escaner-api.ts";

const VENTANA_MS = 15_000;

/** Silencia relecturas de cámara por identidad verificada, sin renovar la ventana al ignorarlas. */
export function crearFiltroDeRelecturas() {
  const hastaPorPase = new Map<string, number>();

  return {
    ignorar(passId: string, desdeCamara: boolean, ahora: number): boolean {
      const hasta = hastaPorPase.get(passId);
      return desdeCamara && hasta !== undefined && ahora < hasta;
    },
    registrar(passId: string, kind: Verdict["kind"], desdeCamara: boolean, ahora: number): void {
      if (!desdeCamara || kind === "no") return;
      for (const [id, hasta] of hastaPorPase) {
        if (hasta <= ahora) hastaPorPase.delete(id);
      }
      hastaPorPase.set(passId, ahora + VENTANA_MS);
    },
  };
}
