"use client";
// El botón de la cabecera: "Entrar", que vuelve a esta misma página, o "Mi cuenta". Lo decide la cookie que avisa que
// hay una sesión: no consulta la base, y si se equivoca, la página a la que lleva lo corrige (AvisarSesion).
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { useT } from "@/i18n/client.tsx";
import { ACCOUNT_PATH, LOGIN_PATH, loginHref } from "@/lib/cuenta.ts";
import { onAccountCookieChange, readAccountCookie } from "@/lib/cuenta-navegador.ts";

export function BotonCuenta({ conSesion }: { /** Lo que decía la cookie al armar la página. */ conSesion: boolean }) {
  const t = useT();
  const pathname = usePathname();
  const abierta = useSyncExternalStore(onAccountCookieChange, readAccountCookie, () => conSesion);
  // La vuelta va sin la consulta, que puede llevar una clave. La credencial (/p) y la verificación (/v) no son de las
  // páginas a las que se vuelve: su dirección ya dice de quién son.
  // En /entrar ya se está entrando, y el enlace perdería a dónde volver.
  if (pathname === LOGIN_PATH && !abierta) return null;
  return (
    <Link className="boton-icono boton-cuenta" href={abierta ? ACCOUNT_PATH : loginHref(pathname)} prefetch={false}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </svg>
      {abierta ? t("nav.cuenta") : t("nav.entrar")}
    </Link>
  );
}
