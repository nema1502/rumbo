// La pantalla en vivo, para proyectar en el evento: su isla con la gente que va entrando, lo que entrega cada mesa, el
// auspicio y la votación. Con un botón, las cifras grandes de siempre (?vista=cifras) o "El día otra vez" (?dia=1). Se
// actualiza sola cada tres segundos. La abre quien organiza con su clave (la misma del panel) y desde ahí copia el enlace
// para el proyector (?pantalla=...), que muestra la pantalla y nada más: esa computadora no lleva la clave del panel. La de un
// evento de muestra se abre sin clave.
import { Contar } from "@/components/Contar.tsx";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccesoPanel } from "@/components/panel/AccesoPanel.tsx";
import { PantallaVivo } from "@/components/vivo/PantallaVivo.tsx";
import "@/components/vivo/vivo.css";
import "../../admin/panel.css";
import { getT } from "@/i18n/server.ts";
import { REHEARSAL_QUERY } from "@/lib/medianoche.ts";
import { SCREEN_KEY_QUERY, viewFrom, type ScreenAccess } from "@/lib/pantalla.ts";
import { pollarEnabled } from "@/server/accounts.ts";
import { PANEL_KEY_QUERY, panelAccess } from "@/server/panel-sesion.ts";
import { getRepo, type EventRecord } from "@/server/repo.ts";
import { getOrCreateScreenKey, verifyScreenKey } from "@/server/vivo.ts";
import { isSampleScreen } from "@/server/vivo/acceso.ts";
import { dayFor, liveStateFor, type Viewer } from "@/server/vivo/compartida.ts";
import { eventWorld } from "@/server/world/event-world.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;
type Query = Record<string, string | string[] | undefined>;

/** La pared de un evento de muestra se comparte: lleva su nombre y su imagen. De las demás no se dice nada afuera. */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const [{ slug }, t] = await Promise.all([params, getT()]);
  const title = t("vivo.titulo");
  const robots = { index: false, follow: false };
  const event = await getRepo().getEventBySlug(slug);
  if (!event || !event.published || !(await isSampleScreen(event.id))) return { title, robots };
  const images = [`/e/${encodeURIComponent(slug)}/opengraph-image`];
  return { title: event.name, robots, openGraph: { title: event.name, description: title, type: "website", images } };
}

export default async function VivoPage({ params, searchParams }: { params: Params; searchParams: Promise<Query> }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const event = await getRepo().getEventBySlug(slug);

  // El proyector: con su enlace, la pantalla en modo solo lectura, sin pasar por la clave del panel.
  const screenKey = query[SCREEN_KEY_QUERY];
  if (event && typeof screenKey === "string" && (await verifyScreenKey(event.id, screenKey))) {
    return <Screen event={event} acceso={{ kind: "screen", key: screenKey.trim().toUpperCase() }} query={query} />;
  }

  const key = query[PANEL_KEY_QUERY];
  if (typeof key === "string" && key) redirect(`/api/admin/${encodeURIComponent(slug)}/entrar?k=${encodeURIComponent(key)}&next=vivo`);

  if (!event || !(await panelAccess(event))) {
    if (event?.published && await isSampleScreen(event.id)) return <Screen event={event} acceso={{ kind: "sample" }} query={query} />;
    const t = await getT();
    return <AccesoPanel slug={slug} eventName={event?.published ? event.name : undefined} t={t} error={query.error === "clave"} next="vivo" conCuenta={pollarEnabled()} />;
  }
  return <Screen event={event} acceso={{ kind: "organizer", screenKey: await getOrCreateScreenKey(event.id) }} query={query} />;
}

const VIEWERS: Record<ScreenAccess["kind"], Viewer> = { organizer: "panel", screen: "screen", sample: "sample" };

async function Screen({ event, acceso, query }: { event: EventRecord; acceso: ScreenAccess; query: Query }) {
  const wanted = viewFrom(query);
  const viewer = VIEWERS[acceso.kind];
  const [initial, island, day] = await Promise.all([liveStateFor(viewer, event), eventWorld(event), wanted === "day" ? dayFor(viewer, event) : null]);
  // Sin nadie adentro todavía no hay un día para repetir.
  const view = day?.entered.length === 0 ? "island" : wanted;
  const rehearsal = query[REHEARSAL_QUERY];
  return (
    <>
      <Contar page="/vivo/[slug]" slug={event.slug} />
      <PantallaVivo
        slug={event.slug}
        initial={initial}
        acceso={acceso}
        island={island}
        day={day}
        view={view}
        rehearsal={typeof rehearsal === "string" ? rehearsal : null}
      />
    </>
  );
}
