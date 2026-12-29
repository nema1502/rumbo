// Los eventos (components/album/EventsAlbum.tsx). Es para quien se inscribe: cada isla lleva a la página pública de su evento (la
// portada es la landing, site/). El panel y el escáner van al final. Con cuentas de organizador el panel es /admin, que
// es donde se entra; armar uno sale si este servidor lo tiene abierto. Los eventos que entran solo por lista no salen acá: su
// inscripción la lleva quien organiza, y su página se abre con su enlace.
import type { Metadata } from "next";
import { EventsAlbum } from "@/components/album/EventsAlbum.tsx";
import { shelve } from "@/components/album/shelf.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { accountsEnabled } from "@/server/cuentas-habilitadas.ts";
import { listedEvents } from "@/server/evento/por-lista.ts";
import { eventCover, eventIslands, freeEvents } from "@/server/evento/tapa.ts";
import { createGate } from "@/server/kit/acceso.ts";
import { withOneSample } from "@/server/presencia/muestra.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("inicio.titulo"), description: t("inicio.bajada") };
}

export default async function EventsPage() {
  const [lang, t] = await Promise.all([getLang(), getT()]);
  const now = Date.now();
  const repo = getRepo();
  const events = await withOneSample(t, listedEvents(await repo.listEvents()));
  const shelf = shelve(events, (event) => event, now);
  const [islands, free, crowd] = await Promise.all([eventIslands(events), freeEvents(events), shelf.next ? eventCover(shelf.next) : undefined]);
  // La pista para quien desarrolla va a la consola del servidor, no a la pantalla de la gente.
  if (events.length === 0 && process.env.NODE_ENV !== "production") {
    console.info("[eventos] Todavía no hay eventos. Para crear el de muestra: pnpm seed");
  }
  return <EventsAlbum t={t} lang={lang} now={now} shelf={shelf} islands={islands} free={free} crowd={crowd} canBuild={accountsEnabled() || createGate().open} />;
}
