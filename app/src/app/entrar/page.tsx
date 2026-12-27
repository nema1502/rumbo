// Entrar a Rumbo: un solo ingreso, con Google o con el correo por Pollar, para quien asiste y para quien organiza.
// Con ?volver= vuelve a donde estaba (solo una ruta de la app, sin claves: safeAppPath); si no, va a Mi cuenta. No
// redirige sola aunque ya haya sesión: puede faltar la cuenta de Pollar, y las dos páginas se mandarían una a la otra.
// Con Pollar apagado (en desarrollo, por ejemplo) no hay cuenta a la que entrar: dice cómo se usa Rumbo sin ella.
import type { Metadata } from "next";
import Link from "next/link";
import "@/components/evento/evento.css";
import { AvisarSesion } from "@/components/cuenta/AvisarSesion.tsx";
import { EntrarOrganizador } from "@/components/panel/EntrarOrganizador.tsx";
import { Aviso, BotonEnlace, Pantalla, Tarjeta } from "@/components/ui.tsx";
import { getT } from "@/i18n/server.ts";
import { ACCOUNT_PATH, safeAppPath } from "@/lib/cuenta.ts";
import { pollarPublishableKey } from "@/server/accounts.ts";
import { organizerFromCookies } from "@/server/organizador.ts";

export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: pollarPublishableKey() ? t("cuenta.entrar.titulo") : t("cuenta.sin.titulo"), robots: { index: false, follow: false } };
}

export default async function LoginPage({ searchParams }: { searchParams: Search }) {
  const t = await getT();
  const pollarKey = pollarPublishableKey();
  if (!pollarKey) {
    return (
      <Pantalla
        titulo={t("cuenta.sin.titulo")}
        bajada={t("cuenta.sin.bajada")}
        accion={
          <BotonEnlace href="/eventos" grande>
            {t("cuenta.sin.eventos")}
          </BotonEnlace>
        }
      >
        <Tarjeta>
          <h2 className="titulo-tarjeta">{t("cuenta.sin.asistirTitulo")}</h2>
          <p>{t("cuenta.sin.asistir")}</p>
        </Tarjeta>
        <Tarjeta>
          <h2 className="titulo-tarjeta">{t("cuenta.sin.organizarTitulo")}</h2>
          <p>{t("cuenta.sin.organizar")}</p>
          <p>
            <Link className="enlace" href="/admin">
              {t("cuenta.sin.paneles")}
            </Link>
          </p>
        </Tarjeta>
      </Pantalla>
    );
  }

  const volver = safeAppPath((await searchParams).volver) ?? ACCOUNT_PATH;
  const conSesion = (await organizerFromCookies()) !== null;
  return (
    <>
      <AvisarSesion abierta={conSesion} />
      <EntrarOrganizador
        general
        pollarKey={pollarKey}
        volver={volver}
        bajada={volver === ACCOUNT_PATH ? t("cuenta.entrar.bajada") : t("cuenta.entrar.bajadaVolver")}
        aviso={
          conSesion && (
            <Aviso>
              {t("cuenta.entrar.sesion")}{" "}
              <Link className="enlace" href={ACCOUNT_PATH}>
                {t("cuenta.entrar.irACuenta")}
              </Link>
            </Aviso>
          )
        }
      />
    </>
  );
}
