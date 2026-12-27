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
