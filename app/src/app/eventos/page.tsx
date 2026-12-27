// Los eventos: la lista, cada uno con su página pública (la portada es la landing, site/). Es para quien se inscribe; las puertas de
// operación (el panel, el escáner, armar un evento) van en una línea chica al pie. Con cuentas de organizador
// (Pollar), las dos primeras llevan a /admin, que es donde se entra y se crea; sin ellas, al panel de cada evento
// con su clave, y armar solo si este servidor lo tiene abierto. Los eventos que entran solo por lista no salen acá:
// su inscripción la lleva quien organiza, y su página se abre con su enlace.
import type { Metadata } from "next";
import Link from "next/link";
import { InstalarRumbo } from "@/components/InstalarRumbo.tsx";
import { Aviso, BotonEnlace, Chip, Tarjeta } from "@/components/ui.tsx";
import { getLang, getT } from "@/i18n/server.ts";
import { pollarEnabled } from "@/server/accounts.ts";
import { formatEventWhen, formatEventWhere } from "@/server/evento/fecha.ts";
import { listedEvents } from "@/server/evento/por-lista.ts";
import { createGate } from "@/server/kit/acceso.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("inicio.titulo"), description: t("inicio.bajada") };
}

export default async function EventsPage() {
  const lang = await getLang();
  const t = await getT();
  const repo = getRepo();
  const events = listedEvents(await repo.listEvents());
  const cards = await Promise.all(events.map(async (event) => ({ event, tickets: await repo.listTicketTypes(event.id) })));
  const gate = createGate();
  const conCuenta = pollarEnabled();
  // La pista para quien desarrolla va a la consola del servidor, no a la pantalla de la gente.
  if (cards.length === 0 && process.env.NODE_ENV !== "production") {
    console.info("[eventos] Todavía no hay eventos. Para crear el de muestra: pnpm seed");
  }

  return (
    <section className="pantalla pantalla-ancha">
      <header className="pantalla-cabecera">
        <h1>{t("inicio.titulo")}</h1>
        <p className="bajada">{t("inicio.bajada")}</p>
        <InstalarRumbo />
      </header>
      <div className="pantalla-cuerpo">
        {cards.length === 0 ? (
          <Aviso>{t("inicio.vacio")}</Aviso>
        ) : (
          <ul className="lista">
            {cards.map(({ event, tickets }) => {
              const when = formatEventWhen(lang, event);
              return (
                <li key={event.id}>
                  <Tarjeta>
                    {tickets.some((ticket) => ticket.priceUsdc === 0) && <Chip estado="listo">{t("inicio.gratis")}</Chip>}
                    <h2>{event.name}</h2>
                    <p>
                      {when.date}, {when.time}
                    </p>
                    <p>{formatEventWhere(event)}</p>
                    <div className="fila tarjeta-pie">
                      <BotonEnlace href={`/e/${event.slug}`}>{t("inicio.abrir")}</BotonEnlace>
                    </div>
                  </Tarjeta>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="inicio-operacion">
        <span>{t("inicio.operacion")}</span>
        <Link className="enlace" href="/admin">
          {conCuenta ? t("inicio.organizador") : t("inicio.panel")}
        </Link>
        <Link className="enlace" href="/scan">
          {t("inicio.escaner")}
        </Link>
        {(conCuenta || gate.open) && (
          <Link className="enlace" href={conCuenta ? "/admin" : "/admin/nuevo"}>
            {t("kit.inicio.armar")}
          </Link>
        )}
      </p>
    </section>
  );
}
