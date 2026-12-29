import type { StationKind } from "./escaner-api.ts";

export const avisoDeSincronizacion = {
  cerrado: { texto: "escaner.puestoCerrado", reabrir: true, motivoRechazo: "puesto cerrado" },
  vencida: { texto: "escaner.sesionVencida", reabrir: true, motivoRechazo: null },
  sacado: { texto: "escaner.sacadoDelPuesto", reabrir: true, motivoRechazo: null },
  eventoVencido: { texto: "escaner.codigoVencido", reabrir: false, motivoRechazo: "evento vencido" },
} as const;

export type SesionInvalida = keyof typeof avisoDeSincronizacion;

export function estadoDeSincronizacion(status: number, error?: string): SesionInvalida | null {
  if (status === 401 && error === "expired") return "eventoVencido";
  if (status === 401 && error === "session_expired") return "vencida";
  if (status === 401 && error === "session_revoked") return "sacado";
  // Un puesto lo cierra Rumbo, y siempre dice por qué. El portal de un wifi también contesta 401 o 404, sin motivo: eso es estar sin red.
  if (error && (status === 401 || status === 404)) return "cerrado";
  return null;
}

/**
 * Si con eso el puesto deja de leer. Una puerta con la ficha vencida no: la fila no espera. Sigue como sin señal, con todo en la cola,
 * hasta que el celular consigue otra ficha (escaner-ficha.ts).
 */
export const dejaDeLeer = (estado: SesionInvalida, puesto: StationKind): boolean => !(estado === "vencida" && puesto === "gate");
