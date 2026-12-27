// La puerta de quien organiza: sin sesión, "Entrar como organizador" (con Google o con el correo, por Pollar);
// con sesión, "Mis eventos" (los propios y los que coorganiza, con su etiqueta, y arriba su cuenta para pasársela a
// quien lo tiene que sumar) y "Crear evento". Si llega con ?volver=/admin/<evento> (la sesión venció en el panel,
// o el panel pidió entrar), después de entrar vuelve ahí; solo a una ruta propia que empiece con /admin/. Con
// Pollar apagado no hay cuenta de organizador: la lista de paneles, que se abren con la clave de cada evento.
import type { Metadata } from "next";
import Link from "next/link";
import "@/components/evento/evento.css";
import { BotonCopiar } from "@/components/panel/BotonCopiar.tsx";
import { CerrarSesion } from "@/components/panel/CerrarSesion.tsx";
import { EntrarOrganizador } from "@/components/panel/EntrarOrganizador.tsx";
import { MisEventos } from "@/components/panel/MisEventos.tsx";
import { AvisarSesion } from "@/components/cuenta/AvisarSesion.tsx";
import { BotonEnlace, Chip, Pantalla, Tarjeta } from "@/components/ui.tsx";
import { getT } from "@/i18n/server.ts";
import { pollarPublishableKey } from "@/server/accounts.ts";
import { shortAccount } from "@/server/coorganizar.ts";
import { myEvents } from "@/server/cuenta.ts";
import { organizerFromCookies } from "@/server/organizador.ts";
import { safeReturnPath } from "@/server/panel-sesion.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const title = !pollarPublishableKey() ? "panel.cuenta.paneles" : (await organizerFromCookies()) ? "panel.cuenta.misEventos" : "panel.cuenta.titulo";
  return { title: t(title), robots: { index: false, follow: false } };
}

export default async function OrganizerHomePage({ searchParams }: { searchParams: Search }) {
  const query = await searchParams;
  const t = await getT();
  const repo = getRepo();
  const organizer = await organizerFromCookies(repo);

  if (!organizer) {
    const pollarKey = pollarPublishableKey();
    if (pollarKey) {
      return (
        <>
          <AvisarSesion abierta={false} />
          <EntrarOrganizador pollarKey={pollarKey} volver={safeReturnPath(query.volver)} />
        </>
      );
    }
    const events = (await repo.listEvents()).filter((event) => event.published);
    return (
      <Pantalla titulo={t("panel.cuenta.paneles")} accion={<BotonEnlace href="/">{t("noEncontrado.volver")}</BotonEnlace>}>
        <p>{t("panel.cuenta.panelesAyuda")}</p>
        <ul className="lista">
          {events.map((event) => (
            <li key={event.id}>
              <Link className="enlace" href={`/admin/${event.slug}`}>
                {t("inicio.panelDe", { evento: event.name })}
              </Link>
            </li>
          ))}
        </ul>
      </Pantalla>
    );
  }

  const events = await myEvents(repo, organizer);
  return (
    <section className="pantalla pantalla-ancha mis-eventos">
      <AvisarSesion abierta />
      <header className="pantalla-cabecera">
        <p className="panel-sobre">{organizer.name ? t("panel.cuenta.quien", { nombre: organizer.name }) : t("panel.cuenta.quienSinNombre")}</p>
        <h1>{t("panel.cuenta.misEventos")}</h1>
        <p className="bajada">{t("panel.cuenta.misEventosBajada")}</p>
      </header>
      <div className="pantalla-cuerpo">
        <div className="mi-cuenta">
          <span>
            {t("panel.cuenta.tuCuenta")} <code title={organizer.publicKey}>{shortAccount(organizer.publicKey)}</code>
          </span>
          <BotonCopiar texto={organizer.publicKey} etiqueta={t("panel.cuenta.copiarCuenta")} listo={t("panel.puestos.copiado")} />
          <span className="chico apagado">{t("panel.cuenta.copiarCuentaAyuda")}</span>
        </div>
        <MisEventos eventos={events} />
        {/* Lo que viene para los capítulos de Stellar, dicho como promesa: todavía no existe. */}
        <Tarjeta className="proximamente">
          <Chip estado="neutro">{t("panel.cuenta.proximamente")}</Chip>
          <h2>{t("panel.cuenta.cierreTitulo")}</h2>
          <p>{t("panel.cuenta.cierreTexto")}</p>
        </Tarjeta>
      </div>
      <div className="pantalla-accion">
        <BotonEnlace href="/admin/nuevo" grande>
          {t("panel.cuenta.crear")}
        </BotonEnlace>
        <CerrarSesion pollarKey={pollarPublishableKey()} />
      </div>
    </section>
  );
}
