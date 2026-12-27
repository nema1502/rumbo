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
  if (status === 401 || status === 404) return "cerrado";
  return null;
}

/** Quien organiza sacó a este celular del puesto: cualquier pedido con su ficha contesta esto. */
export function fueSacado(status: number, data: unknown): boolean {
  return estadoDeSincronizacion(status, (data as { error?: string } | null)?.error) === "sacado";
}
