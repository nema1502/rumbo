// La inscripción por equipos de la hackatón: el nombre del equipo y sus integrantes, de una vez (components/entry/TeamSignUp.tsx).
// Solo existe en los eventos que se inscriben por equipos y ya están publicados. Un evento que entra solo por lista no la tiene:
// vuelve a su página.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { TeamSignUp } from "@/components/entry/TeamSignUp.tsx";
import { getT } from "@/i18n/server.ts";
import { eventPlace } from "@/server/evento/lugar.tsx";
import { isListOnly } from "@/server/evento/por-lista.ts";
import { TEAM_MAX_MEMBERS } from "@/server/kit/equipos.ts";
import { getRepo } from "@/server/repo.ts";
import { turnstileSiteKey } from "@/server/turnstile.ts";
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
  return <TeamSignUp {...await eventPlace(event)} siteKey={turnstileSiteKey()} action={registerTeamAction} slug={slug} event={event.name} size={TEAM_MAX_MEMBERS} />;
}
