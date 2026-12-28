// Las zonas horarias de los eventos. El nombre de una llega del navegador, o de un asistente por MCP, y no se le cree: se mira.

/** La de casi todos los eventos, y la que vale si no se dice otra. */
export const DEFAULT_TIME_ZONE = "America/La_Paz";

export function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** El lugar que nombra: "Buenos Aires" en "America/Argentina/Buenos_Aires". */
export const placeOfZone = (zone: string): string => zone.slice(zone.lastIndexOf("/") + 1).replaceAll("_", " ");
