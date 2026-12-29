import type { Verdict } from "./escaner-api.ts";

const VENTANA_MS = 15_000;

/** El QR que firmó el celular de la persona, aparte del impreso del mismo pase. */
const delCelular = (passId: string) => `${passId}:celular`;

/**
 * Silencia relecturas de cámara por identidad verificada, sin renovar la ventana al ignorarlas. La credencial impresa no calla a la del
 * celular si esa puede contar para el auspicio (`cuenta`): quien entró con la impresa cuenta enseguida. Al revés sí, y quien pasa con
 * el celular y lleva la impresa colgada recibe un solo veredicto.
 */
export function crearFiltroDeRelecturas() {
  const hastaPorPase = new Map<string, number>();

  return {
    ignorar(passId: string, desdeCamara: boolean, ahora: number, cuenta = false): boolean {
      const hasta = hastaPorPase.get(cuenta ? delCelular(passId) : passId);
      return desdeCamara && hasta !== undefined && ahora < hasta;
    },
    registrar(passId: string, kind: Verdict["kind"], desdeCamara: boolean, ahora: number, impresa = false): void {
      if (!desdeCamara || kind === "no") return;
      for (const [id, hasta] of hastaPorPase) {
        if (hasta <= ahora) hastaPorPase.delete(id);
      }
      hastaPorPase.set(passId, ahora + VENTANA_MS);
      if (!impresa) hastaPorPase.set(delCelular(passId), ahora + VENTANA_MS);
    },
  };
}
