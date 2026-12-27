// La inscripción por equipos de la hackatón: el nombre del equipo y sus integrantes, de una vez (components/entry/TeamSignUp.tsx).
// Solo existe en los eventos que se inscriben por equipos y ya están publicados. Un evento que entra solo por lista no la tiene:
// vuelve a su página.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { hourIn, toneAt } from "@/components/aura/hour.ts";
import { TeamSignUp } from "@/components/entry/TeamSignUp.tsx";
import { describeIsland } from "@/components/world/cover/describe.ts";
import { waitingOf } from "@/components/world/cover/event-island.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { getTemplate } from "@/lib/plantillas.ts";
import { isListOnly } from "@/server/evento/por-lista.ts";
import { eventCover } from "@/server/evento/tapa.ts";
import { TEAM_MAX_MEMBERS } from "@/server/kit/equipos.ts";
import { getRepo } from "@/server/repo.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import { defaultLook } from "@/world/templates.ts";
import { registerTeamAction } from "./actions.ts";

export const dynamic = "force-dynamic";
// La acción inscribe a cada integrante en la red de prueba, de a uno: tarda. Con Fluid en Vercel el tope por omisión alcanza; se declara igual.
export const maxDuration = 300;

type Params = Promise<{ slug: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("kit.equipo.titulo"), robots: { index: false } };
}

export default async function TeamPage({ params }: { params: Params }) {
  const { slug } = await params;
  const event = await getRepo().getEventBySlug(slug);
  if (!event || !event.published) notFound();
  if (!event.teamSignup || isListOnly(event)) redirect(`/e/${encodeURIComponent(slug)}`);
  const [lang, t, cover] = await Promise.all([getLang(), getT(), eventCover(event)]);
  const look = cover?.look ?? defaultLook(getTemplate(event.template)?.id ?? null);
  const places = cover?.places ?? [];
  return (
    <TeamSignUp
      action={registerTeamAction}
      slug={slug}
      tone={toneAt(hourIn(event.timezone))}
      look={look}
      event={event.name}
      isle={<FlatMap look={look} places={places} inside={cover?.entered} waiting={cover && waitingOf(cover)} label={cover && describeIsland(t, lang, cover)} />}
      asleep={<FlatMap look={look} places={places} waiting={cover?.registered} open={false} />}
      size={TEAM_MAX_MEMBERS}
    />
  );
}
