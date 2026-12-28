// Con qué luz dejó este navegador cada credencial: de noche, hasta que la vio amanecer. Va en una cookie que vale solo en la página
// de esa credencial, para que el servidor lo sepa al armarla: si la puerta la leyó con la página cerrada, se abre como quedó y
// amanece ahí, una sola vez. En el evento de muestra dice además qué luces del aro ya vio prenderse: la que se prendió con la página
// cerrada se prende a la vista, al volver. No dice nada de nadie.
export const LIGHT_COOKIE = "rumbo.luz";
const NIGHT = "noche";
const DAY = "dia";
const A_YEAR = 60 * 60 * 24 * 365;

export const isNightCookie = (value: string | undefined): boolean => value === NIGHT;
/** Lo mismo en la dirección, para volver a la credencial en un navegador que no guarda cookies. */
export const NIGHT_QUERY = `luz=${NIGHT}`;

/** Las luces que ya vio prendidas. Undefined si no se sabe: entonces ninguna es nueva. */
export function litInCookie(value: string | undefined): string[] | undefined {
  const [light, ...lit] = value?.split(".") ?? [];
  return light === DAY && lit.length > 0 ? lit : undefined;
}

/** `lit`: los pasos de la guía con su luz prendida, si es el evento de muestra. */
export function lightCookie(passId: string, isDay: boolean, lit: readonly string[] = []): string {
  return `${LIGHT_COOKIE}=${isDay ? [DAY, ...lit].join(".") : NIGHT}; path=/p/${encodeURIComponent(passId)}; max-age=${A_YEAR}; samesite=lax`;
}
