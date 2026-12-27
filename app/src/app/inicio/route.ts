// Donde abre Rumbo cuando está instalado en el celular: la cuenta si hay una sesión, y si no, los eventos. Va con una
// dirección relativa: detrás de un proxy, la del pedido puede no ser la pública.
import { cookies } from "next/headers";
import { ACCOUNT_COOKIE, ACCOUNT_PATH } from "@/lib/cuenta.ts";

export async function GET(): Promise<Response> {
  const open = (await cookies()).get(ACCOUNT_COOKIE)?.value === "1";
  return new Response(null, { status: 307, headers: { Location: open ? ACCOUNT_PATH : "/eventos", "Cache-Control": "no-store" } });
}
