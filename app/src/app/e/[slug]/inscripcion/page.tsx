// La inscripción a un evento: una pregunta por pantalla, delante de su isla (components/entry/SignUp.tsx). Se llega desde el botón de la
// entrada, con ?entrada=<id>. Con Pollar prendido, antes se entra (/entrar) y acá llegan el nombre y el correo de la sesión: Pollar los
// tiene solo en memoria, y después de recargar el navegador ya no los sabe. La entrada gratis se puede sacar también sin cuenta, si
// este servidor lo permite (RUMBO_GUEST_SIGNUP=1).
// Un evento que entra solo por lista no tiene inscripción: vuelve a su página, que dice quién la lleva.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import "@/components/evento/evento.css";
import { hourIn, toneAt } from "@/components/aura/hour.ts";
import { SceneMore } from "@/components/aura/Scene.tsx";
import { SignUp } from "@/components/entry/SignUp.tsx";
import type { OpenSession } from "@/components/entry/useWalletSignUp.ts";
import { PollarSolana } from "@/components/evento/PollarSolana.tsx";
import { describeIsland } from "@/components/world/cover/describe.ts";
import { waitingOf } from "@/components/world/cover/event-island.ts";
import { formatAmount } from "@/i18n/index.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { isPublicKind } from "@/lib/credential-kinds.ts";
import { getTemplate } from "@/lib/plantillas.ts";
import { guestSignupEnabled, pollarPublishableKey } from "@/server/accounts.ts";
import { isListOnly } from "@/server/evento/por-lista.ts";
import { eventCover } from "@/server/evento/tapa.ts";
import { isFoodBenefit } from "@/server/kit/plantillas.ts";
import { organizerFromCookies } from "@/server/organizador.ts";
import { pollarPerson } from "@/server/pollar-persona.ts";
import { getRepo } from "@/server/repo.ts";
import { solanaPollarKey } from "@/server/solana/pollar.ts";
import { FlatMap } from "@/world/FlatMap.tsx";
import { defaultLook } from "@/world/templates.ts";
import { registerAction } from "./actions.ts";

export const dynamic = "force-dynamic";
// La acción de inscribir crea la cuenta en la red de prueba y manda una transacción: tarda. Con Fluid en Vercel el tope por omisión alcanza; se declara igual.
export const maxDuration = 300;

type Params = Promise<{ slug: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const t = await getT();
  const { entrada } = await searchParams;
  const ticket = typeof entrada === "string" ? await getRepo().getTicketType(entrada) : null;
  return { title: ticket && ticket.priceUsdc > 0 ? t("evento.form.tituloPago") : t("evento.form.tituloGratis"), robots: { index: false } };
}

/** De quién es la sesión: su cuenta, y el nombre y el correo que Pollar confirma. Sin el correo, lo escribe la persona. */
async function openSession(): Promise<OpenSession | null> {
  const organizer = await organizerFromCookies();
  if (!organizer) return null;
  const person = await pollarPerson(organizer.publicKey);
  return { publicKey: organizer.publicKey, name: (person.kind === "confirmed" && person.name) || organizer.name, email: person.kind === "confirmed" ? person.email : null };
}

export default async function RegistrationPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { slug } = await params;
  const { entrada } = await searchParams;
  const repo = getRepo();
  const event = await repo.getEventBySlug(slug);
  if (!event || !event.published) notFound();
  if (isListOnly(event)) redirect(`/e/${encodeURIComponent(slug)}`);
  const ticket = typeof entrada === "string" ? await repo.getTicketType(entrada) : null;
  if (!ticket || ticket.eventId !== event.id || !isPublicKind(ticket.credentialKind)) redirect(`/e/${encodeURIComponent(slug)}`);

  const [lang, t] = await Promise.all([getLang(), getT()]);
  const pollarKey = pollarPublishableKey();
  const [cover, benefits, tickets, session] = await Promise.all([eventCover(event), repo.listBenefits(event.id), repo.listTicketTypes(event.id), pollarKey ? openSession() : null]);
  const look = cover?.look ?? defaultLook(getTemplate(event.template)?.id ?? null);
  const places = cover?.places ?? [];
  const solanaKey = solanaPollarKey();

  return (
    <>
      <SignUp
        action={registerAction}
        slug={slug}
        tone={toneAt(hourIn(event.timezone))}
        look={look}
        event={event.name}
        isle={<FlatMap look={look} places={places} inside={cover?.entered} waiting={cover && waitingOf(cover)} label={cover && describeIsland(t, lang, cover)} />}
        asleep={<FlatMap look={look} places={places} waiting={cover?.registered} open={false} />}
        ticket={{
          id: ticket.id,
          name: tickets.filter(({ credentialKind }) => isPublicKind(credentialKind)).length > 1 ? ticket.name : null,
          amount: ticket.priceUsdc > 0 ? formatAmount(lang, ticket.priceUsdc) : null,
        }}
        hasFood={benefits.some(isFoodBenefit)}
        community={event.organizerName}
        pollarKey={pollarKey}
        session={session}
        allowsGuest={ticket.priceUsdc === 0 && guestSignupEnabled()}
      />
      {/* Solo en Solana con Pollar configurado: entrar con la cuenta propia. La entrada paga todavía no se cobra así. */}
      {solanaKey && ticket.priceUsdc === 0 && (
        <SceneMore>
          <PollarSolana pollarKey={solanaKey} slug={slug} ticketId={ticket.id} paid={false} />
        </SceneMore>
      )}
    </>
  );
}
