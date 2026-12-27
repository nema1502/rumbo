"use client";
// El botón de la cabecera: "Entrar", que vuelve a esta misma página, o "Mi cuenta". Lo decide la cookie que avisa que
// hay una sesión: no consulta la base, y si se equivoca, la página a la que lleva lo corrige (AvisarSesion).
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { useT } from "@/i18n/client.tsx";
import { ACCOUNT_PATH, loginHref } from "@/lib/cuenta.ts";
import { onAccountCookieChange, readAccountCookie } from "@/lib/cuenta-navegador.ts";

export function BotonCuenta({ conSesion }: { /** Lo que decía la cookie al armar la página. */ conSesion: boolean }) {
  const t = useT();
  const pathname = usePathname();
  const abierta = useSyncExternalStore(onAccountCookieChange, readAccountCookie, () => conSesion);
  // La vuelta va sin la consulta, que puede llevar una clave. La credencial (/p) y la verificación (/v) no son de las
  // páginas a las que se vuelve: su dirección ya dice de quién son.
  return (
    <Link className="boton-icono boton-cuenta" href={abierta ? ACCOUNT_PATH : loginHref(pathname)} prefetch={false}>
      {abierta ? t("nav.cuenta") : t("nav.entrar")}
    </Link>
  );
}
