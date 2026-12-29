// Entrar a Rumbo: un solo ingreso, con Google o con el correo por Pollar, para quien asiste y para quien organiza.
// Con ?volver= vuelve a donde estaba (solo una ruta de la app, sin claves: safeAppPath); si no, va a Mi cuenta. No
// redirige sola aunque ya haya sesión: puede faltar la cuenta de Pollar, y las dos páginas se mandarían una a la otra.
// Con Pollar apagado (en desarrollo, por ejemplo) no hay cuenta a la que entrar: la puerta está abierta y se dice cómo se usa.
import type { Metadata } from "next";
import Link from "next/link";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { AvisarSesion } from "@/components/cuenta/AvisarSesion.tsx";
import { LoginIsland } from "@/components/login/LoginIsland.tsx";
import "@/components/login/login.css";
import { EntrarOrganizador } from "@/components/panel/EntrarOrganizador.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import { getT } from "@/i18n/server.ts";
import { ACCOUNT_PATH, safeAppPath } from "@/lib/cuenta.ts";
import { pollarPublishableKey } from "@/server/accounts.ts";
import { organizerFromCookies } from "@/server/organizador.ts";

export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const title = t(pollarPublishableKey() ? "cuenta.entrar.titulo" : "cuenta.sin.titulo").replaceAll("\n", " ");
  return { title, robots: { index: false, follow: false } };
}

export default async function LoginPage({ searchParams }: { searchParams: Search }) {
  const pollarKey = pollarPublishableKey();
  if (!pollarKey) return <NoAccounts />;
  const volver = safeAppPath((await searchParams).volver) ?? ACCOUNT_PATH;
  const conSesion = (await organizerFromCookies()) !== null;
  return (
    <>
      <AvisarSesion abierta={conSesion} />
      {/* Quien vino a entrar para volver a otra página puede necesitar otra cuenta: ahí van los dos botones, con sesión o sin ella. */}
      <EntrarOrganizador general pollarKey={pollarKey} volver={volver} adentro={conSesion && volver === ACCOUNT_PATH} />
    </>
  );
}

async function NoAccounts() {
  const t = await getT();
  return (
    <Scene
      className="login"
      tone="night"
      look={RUMBO_LOOK}
      isle={<LoginIsland isOpen />}
      action={
        <BotonEnlace href="/eventos" grande>
          {t("cuenta.sin.eventos")}
        </BotonEnlace>
      }
      menu
    >
      <div className="login-step">
        <div className="login-head">
          <h1 className="login-title">{t("cuenta.sin.titulo")}</h1>
          <Why title={t("cuenta.sin.asistirTitulo")}>
            <p>{t("cuenta.sin.asistir")}</p>
            <p>{t("cuenta.sin.organizar")}</p>
            <Link className="enlace" href="/admin">
              {t("cuenta.sin.paneles")}
            </Link>
          </Why>
        </div>
      </div>
    </Scene>
  );
}
