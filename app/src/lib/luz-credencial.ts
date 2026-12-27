// Con qué luz dejó este navegador cada credencial: de noche, hasta que la vio amanecer. Va en una cookie que vale solo en la página
// de esa credencial, para que el servidor lo sepa al armarla: si la puerta la leyó con la página cerrada, se abre como quedó y
// amanece ahí, una sola vez. No dice nada de nadie.
export const LIGHT_COOKIE = "rumbo.luz";
const NIGHT = "noche";
const DAY = "dia";
const A_YEAR = 60 * 60 * 24 * 365;

export const isNightCookie = (value: string | undefined): boolean => value === NIGHT;

export function lightCookie(passId: string, isDay: boolean): string {
  return `${LIGHT_COOKIE}=${isDay ? DAY : NIGHT}; path=/p/${encodeURIComponent(passId)}; max-age=${A_YEAR}; samesite=lax`;
}
