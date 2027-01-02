// /admin/<evento>/publicando: la pantalla de publicar. Pide los pasos a /api/admin/<evento>/publicar uno tras otro
// (src/components/kit/Publicando.tsx) y muestra el avance; apenas el evento abre, da el enlace para compartir. Si se
// cierra la pestaña, el panel ofrece "Terminar de preparar", que trae de vuelta acá y sigue desde donde quedó. Un
// borrador solo empieza a publicarse solo si se llegó desde "Publicar el evento"; si no, con el botón.
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AccesoPanel } from "@/components/panel/AccesoPanel.tsx";
import { Publicando } from "@/components/kit/Publicando.tsx";
import { getT } from "@/i18n/server.ts";
import { solanaConfigured } from "@/server/red-evento.ts";
import { getEventGate } from "@/server/presencia/tablas.ts";
import { solanaEnabled } from "@/server/solana/index.ts";
import { pollarEnabled } from "@/server/accounts.ts";
import { deployOrder, publishProgress } from "@/server/kit/publicar.ts";
import { PUBLISH_INTENT_COOKIE, shouldAutoStart } from "@/server/kit/publicar-pedido.ts";
import { getRepo } from "@/server/repo.ts";
import { panelEventBySlug } from "@/server/evento-del-panel.ts";
import { eventWorld } from "@/server/world/event-world.ts";
import { hourIn } from "@/world/clock.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("kit.publicando.titulo"), robots: { index: false, follow: false } };
}

export default async function PublishingPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const repo = getRepo();
  const { event, access, eventName } = await panelEventBySlug(slug, "/publicando", query);

  const t = await getT();
  if (!access) return <AccesoPanel slug={slug} eventName={eventName} t={t} conCuenta={pollarEnabled()} />;
  // Solo arranca sola si viene de "Publicar el evento" en el borrador, o si ya está publicado (publicar-pedido.ts).
  const autoStart = shouldAutoStart(event, (await cookies()).get(PUBLISH_INTENT_COOKIE)?.value);
  const [initial, world, types] = await Promise.all([publishProgress(repo, event), eventWorld(event), repo.listTicketTypes(event.id)]);
  // Las que quedaron listas en un intento anterior van primero: el avance las cuenta desde el principio.
  const isReady = (type: (typeof types)[number]) => type.contractId !== null || event.contractId !== null;
  const inOrder = deployOrder(types);
  const credentials = [...inOrder.filter(isReady), ...inOrder.filter((type) => !isReady(type))].map(({ name }) => name);
  const hour = hourIn(Date.parse(event.startsAt), event.timezone);
  return (
    <Publicando
      slug={event.slug}
      initial={initial}
      autoStart={autoStart}
      chooseNetwork={!event.published && !initial.done && !solanaEnabled() && solanaConfigured() && !(await getEventGate(event.id))}
      event={{ name: event.name, city: event.place, capacity: event.capacity ?? 0, hour, world, credentials }}
    />
  );
}
