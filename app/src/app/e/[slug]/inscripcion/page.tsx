// El formulario para una entrada: nombre y correo. Se llega desde el botón de la entrada, con ?entrada=<id>.
// Con Pollar prendido, antes se entra (/entrar) y acá llegan el nombre y el correo de la sesión: Pollar los tiene solo
// en memoria, y después de recargar el navegador ya no los sabe. La entrada gratis se puede sacar también sin cuenta,
// si este servidor lo permite (RUMBO_GUEST_SIGNUP=1).
// Un evento que entra solo por lista no tiene formulario: vuelve a su página, que dice quién lleva la inscripción.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import "@/components/evento/evento.css";
import type { SesionAbierta } from "@/components/evento/FormularioConCuenta.tsx";
import { FormularioInscripcion } from "@/components/evento/FormularioInscripcion.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { isPublicKind } from "@/lib/credential-kinds.ts";
import { guestSignupEnabled, pollarPublishableKey } from "@/server/accounts.ts";
import { formatEventWhen, joinList } from "@/server/evento/fecha.ts";
import { ticketIncludes } from "@/server/evento/incluye.ts";
import { isListOnly } from "@/server/evento/por-lista.ts";
import { organizerFromCookies } from "@/server/organizador.ts";
import { pollarPerson } from "@/server/pollar-persona.ts";
import { getRepo } from "@/server/repo.ts";
import { registerAction } from "./actions.ts";
import { PollarSolana } from "@/components/evento/PollarSolana.tsx";
import { solanaPollarKey } from "@/server/solana/pollar.ts";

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
async function openSession(): Promise<SesionAbierta | null> {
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

  const lang = await getLang();
  const t = await getT();
  const benefits = ticketIncludes(await repo.listTicketTypeBenefits(ticket.id));
  const when = formatEventWhen(lang, event);
  const paid = ticket.priceUsdc > 0;
  const monto = formatAmount(lang, ticket.priceUsdc);
  const pollarKey = pollarPublishableKey();

  return (
    <>
    <FormularioInscripcion
      action={registerAction}
      slug={slug}
      eventName={event.name}
      when={`${when.date}, ${when.time}`}
      paid={paid}
      monto={monto}
      comunidad={event.organizerName}
      pollarKey={pollarKey}
      sesion={pollarKey ? await openSession() : null}
      sinCuenta={!paid && guestSignupEnabled()}
      ticket={{
        id: ticket.id,
        name: ticket.name,
        price: paid ? t("pago.precio", { monto }) : t("pago.gratis"),
        includes: benefits.length > 0 ? t("evento.entrada.incluye", { lista: joinList(lang, benefits.map((b) => b.name)) }) : null,
      }}
    />
    {/* Solo en Solana con Pollar configurado: entrar con la cuenta propia. Sin eso no dibuja nada. */}
    <PollarSolana pollarKey={solanaPollarKey()} slug={slug} ticketId={ticket.id} paid={paid} />
    </>
  );
}
