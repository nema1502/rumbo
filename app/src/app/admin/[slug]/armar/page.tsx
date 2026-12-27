// Un borrador: el evento ya guardado que todavía nadie ve. Se lo sigue armando desde su isla (EditEvent.tsx), y con
// ?detalle=1 va el formulario de siempre, entero (Detalles.tsx).
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccesoPanel } from "@/components/panel/AccesoPanel.tsx";
import { EditEvent } from "@/components/world/build/EditEvent.tsx";
import { DETAILS_QUERY, draftFormHref, draftIslandHref, signInHref } from "@/components/world/build/address.ts";
import { citiesFor } from "@/components/world/build/cities.ts";
import { sampleQr } from "@/components/world/build/sample-qr.ts";
import { isSaveError } from "@/components/world/build/saving.ts";
import type { Notice } from "@/components/world/build/state.ts";
import type { T } from "@/i18n/index.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { pollarEnabled } from "@/server/accounts.ts";
import { panelEventBySlug } from "@/server/evento-del-panel.ts";
import { readDraft } from "@/server/kit/borrador.ts";
import { PANEL_KEY_QUERY, panelAccess } from "@/server/panel-sesion.ts";
import { getRepo } from "@/server/repo.ts";
import { openIsland } from "@/server/world/drafts.ts";
import { Icon } from "@/world/icons.tsx";
import { Detalles } from "./Detalles.tsx";
import { guardarMundo } from "./actions.ts";

export const dynamic = "force-dynamic";
// La acción de publicar despliega un contrato por tipo de credencial en la red de prueba: tarda. Con Fluid en Vercel el tope por omisión alcanza; se declara igual.
export const maxDuration = 300;

type Params = Promise<{ slug: string }>;
type Query = Record<string, string | string[] | undefined>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("kit.armar.titulo"), robots: { index: false, follow: false } };
}

/** Lo que hay que decir al llegar: que quedó guardado, o que ya es parte del equipo. */
function greetingFor(t: T, eventName: string, query: Query): Notice | null {
  if (query.equipo === "1") return { kind: "message", text: t("panel.equipo.yaSos", { evento: eventName }) };
  return query.guardado === "1" ? { kind: "saved" } : null;
}

export default async function DraftPage({ params, searchParams }: { params: Params; searchParams: Promise<Query> }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const repo = getRepo();
  const event = await panelEventBySlug(slug, "/armar", query);

  const key = query[PANEL_KEY_QUERY];
  if (typeof key === "string" && key) redirect(`/api/admin/${encodeURIComponent(slug)}/entrar?k=${encodeURIComponent(key)}&next=armar`);

  const t = await getT();
  const access = await panelAccess(event);
  if (!access) {
    return <AccesoPanel slug={slug} eventName={event.name} t={t} error={query.error === "clave"} next="armar" conCuenta={pollarEnabled()} />;
  }
  // Ya publicado, o armado a mano: no hay borrador que editar.
  const panel = `/admin/${encodeURIComponent(slug)}`;
  if (event.published || !event.template) redirect(panel);

  const lang = await getLang();
  if (query[DETAILS_QUERY]) {
    const draft = await readDraft(repo, event, lang);
    return draft ? <Detalles event={event} draft={draft} access={access} query={query} /> : redirect(panel);
  }

  const island = await openIsland(repo, event, lang);
  if (!island) redirect(panel);
  const { plan, version, missing, fixed } = island;
  const { error } = query;
  return (
    <EditEvent
      key={version}
      eventId={event.id}
      version={version}
      plan={plan}
      greeting={greetingFor(t, event.name, query)}
      error={isSaveError(error) ? error : null}
      settings={{
        today: new Date().toISOString(),
        cities: citiesFor(event.place),
        qr: sampleQr(),
        without: missing,
        fixed,
        lastsMs: event.endsAt ? Date.parse(event.endsAt) - Date.parse(event.startsAt) : null,
        signInHref: pollarEnabled() ? signInHref(draftIslandHref(slug)) : null,
        takesKey: false,
      }}
      formHref={draftFormHref(slug)}
      back={
        access.via === "organizer" && (
          <Link className="build-round" href="/admin" aria-label={t("panel.cuenta.misEventos")} title={t("panel.cuenta.misEventos")}>
            <Icon name="back" />
          </Link>
        )
      }
      keep={guardarMundo}
    />
  );
}
