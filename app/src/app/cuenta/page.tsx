// Mi cuenta: las credenciales de quien entró, los eventos que organiza, crear uno y salir. Es la única forma de
// recuperar una credencial cuyo enlace se perdió: Rumbo no manda correos. Sin sesión, a entrar y de vuelta.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import "@/components/evento/evento.css";
import "@/app/admin/panel.css";
import { InstalarRumbo } from "@/components/InstalarRumbo.tsx";
import { AvisarSesion } from "@/components/cuenta/AvisarSesion.tsx";
import { MisCredenciales } from "@/components/cuenta/MisCredenciales.tsx";
import { CerrarSesion } from "@/components/panel/CerrarSesion.tsx";
import { MisEventos } from "@/components/panel/MisEventos.tsx";
import { BotonEnlace } from "@/components/ui.tsx";
import { getT } from "@/i18n/server.ts";
import { ACCOUNT_PATH, loginHref } from "@/lib/cuenta.ts";
import { pollarPublishableKey } from "@/server/accounts.ts";
import { myCredentials, myEvents } from "@/server/cuenta.ts";
import { organizerFromCookies } from "@/server/organizador.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("cuenta.titulo"), robots: { index: false, follow: false } };
}

export default async function AccountPage() {
  const t = await getT();
  const repo = getRepo();
  const organizer = await organizerFromCookies(repo);
  if (!organizer) redirect(loginHref(ACCOUNT_PATH));

  const [{ person, credentials }, events] = await Promise.all([myCredentials(repo, organizer), myEvents(repo, organizer)]);
  const quien = person.kind === "confirmed" ? person.email : organizer.name;
  return (
    <section className="pantalla pantalla-ancha mis-eventos">
      <AvisarSesion abierta />
      <header className="pantalla-cabecera">
        <p className="panel-sobre">{quien ? t("panel.cuenta.quien", { nombre: quien }) : t("panel.cuenta.entrasteSinCorreo")}</p>
        <h1>{t("cuenta.titulo")}</h1>
        <p className="bajada">{t("cuenta.bajada")}</p>
        <InstalarRumbo />
      </header>
      <div className="pantalla-cuerpo cuenta-partes">
        <section className="cuenta-parte" aria-labelledby="mis-credenciales">
          <h2 id="mis-credenciales">{t("cuenta.credenciales")}</h2>
          <MisCredenciales credenciales={credentials} persona={person.kind} />
        </section>
        <section className="cuenta-parte" aria-labelledby="eventos-que-organizo">
          <h2 id="eventos-que-organizo">{t("cuenta.eventos")}</h2>
          <MisEventos eventos={events} />
        </section>
      </div>
      <div className="pantalla-accion">
        <BotonEnlace href="/admin/nuevo" grande variante={credentials.length > 0 ? "secundario" : "primario"}>
          {t("panel.cuenta.crear")}
        </BotonEnlace>
        <CerrarSesion pollarKey={pollarPublishableKey()} destino="/" />
      </div>
    </section>
  );
}
