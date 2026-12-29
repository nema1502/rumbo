// La puerta de quien organiza: sin sesión, el ingreso; con sesión, el álbum de sus
// eventos (los propios y los que coorganiza), el lugar para armar otro, y al pie su cuenta, para pasársela a quien lo tiene que
// sumar. Si llega con ?volver=/admin/<evento> (la sesión venció en el panel, o el panel pidió entrar), después de entrar vuelve
// ahí; solo a una ruta propia que empiece con /admin/. Sin cuentas: el mismo álbum con todos
// los eventos, y cada panel se abre con la clave del suyo.
import type { Metadata } from "next";
import { OrganizerAlbum } from "@/components/album/OrganizerAlbum.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { CerrarSesion } from "@/components/panel/CerrarSesion.tsx";
import { EntrarOrganizador } from "@/components/panel/EntrarOrganizador.tsx";
import { AccountKey } from "@/components/cuenta/AccountKey.tsx";
import { AvisarSesion } from "@/components/cuenta/AvisarSesion.tsx";
import { getLang, getT } from "@/i18n/server.ts";
import { pollarPublishableKey } from "@/server/accounts.ts";
import { shortAccount } from "@/server/coorganizar.ts";
import { myEvents } from "@/server/cuenta.ts";
import { eventIslands } from "@/server/evento/tapa.ts";
import { createGate } from "@/server/kit/acceso.ts";
import { passkeyOrigin } from "@/server/passkeys/config.ts";
import { organizerFromCookies } from "@/server/organizador.ts";
import { safeReturnPath } from "@/server/panel-sesion.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const title = !passkeyOrigin() && !pollarPublishableKey() ? "panel.cuenta.paneles" : (await organizerFromCookies()) ? "panel.cuenta.misEventos" : "panel.cuenta.titulo";
  return { title: t(title), robots: { index: false, follow: false } };
}

export default async function OrganizerHomePage({ searchParams }: { searchParams: Search }) {
  const query = await searchParams;
  const t = await getT();
  const repo = getRepo();
  const organizer = await organizerFromCookies(repo);

  if (!organizer) {
    const pollarKey = pollarPublishableKey();
    const passkeys = !!passkeyOrigin();
    if (passkeys || pollarKey) {
      return (
        <>
          <AvisarSesion abierta={false} />
          <EntrarOrganizador passkeys={passkeys} pollarKey={pollarKey} volver={safeReturnPath(query.volver)} />
        </>
      );
    }
    const events = (await repo.listEvents()).filter((event) => event.published).map((event) => ({ event, coorganizes: false }));
    return (
      <OrganizerAlbum
        t={t}
        lang={await getLang()}
        now={Date.now()}
        events={events}
        islands={await eventIslands(events.map(({ event }) => event))}
        canBuild={createGate().open}
        account={
          <footer className="album-account">
            <span>{t("panel.cuenta.panelesAyuda")}</span>
          </footer>
        }
      />
    );
  }

  const events = await myEvents(repo, organizer);
  const [lang, islands] = await Promise.all([getLang(), eventIslands(events.map(({ event }) => event))]);
  return (
    <>
      <AvisarSesion abierta />
      <OrganizerAlbum
        t={t}
        lang={lang}
        now={Date.now()}
        events={events}
        islands={islands}
        account={
          <footer className="album-account">
            <span data-dato>{organizer.name || t("panel.cuenta.quienSinNombre")}</span>
            {!organizer.publicKey.startsWith("passkey:") && (
              <span className="album-key">
                <code title={organizer.publicKey}>{shortAccount(organizer.publicKey)}</code>
                <BotonCopiar texto={organizer.publicKey} etiqueta={t("panel.cuenta.copiarCuenta")} listo={t("panel.puestos.copiado")} />
                <Why title={t("panel.cuenta.copiarCuenta")}>{t("panel.cuenta.copiarCuentaAyuda")}</Why>
              </span>
            )}
            <AccountKey organizerId={organizer.id} />
            {/* Lo que viene para los capítulos de Stellar, dicho como promesa: todavía no existe. */}
            <details className="comprobar">
              <summary>
                {t("panel.cuenta.proximamente")}: {t("panel.cuenta.cierreTitulo")}
              </summary>
              <p>{t("panel.cuenta.cierreTexto")}</p>
            </details>
            <CerrarSesion pollarKey={pollarPublishableKey()} localOnly={organizer.publicKey.startsWith("passkey:")} />
          </footer>
        }
      />
    </>
  );
}
