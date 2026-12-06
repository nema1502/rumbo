/** Si la página es el escáner (/scan): ahí la cabecera de la app no lleva enlaces ni botones que saquen de él. */
export function esEscaner(pathname: string | null | undefined): boolean {
  return pathname === "/scan" || (pathname ?? "").startsWith("/scan/");
}
