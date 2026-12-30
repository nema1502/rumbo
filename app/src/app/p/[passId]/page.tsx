// La credencial. Se abre con el enlace personal (/p/<pase>?k=<clave>). Primero la escena, con el QR; y al deslizar, la votación y una
// hoja con lo demás: el camino por la isla, lo que le toca, los stands, el equipo, guardarla, imprimirla y comprobarla. En el evento de
// muestra no van el camino ni WhatsApp: ahí la guía es el aro, con una luz por paso.
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import "@/components/stands/stands.css";
import { VolverAPagar } from "@/components/cobros/VolverAPagar.tsx";
import { Contar } from "@/components/Contar.tsx";
import { AlreadyIn } from "@/components/entry/AlreadyIn.tsx";
import { AliadosEvento } from "@/components/evento/AliadosEvento.tsx";
import { BotonCopiarEnlace } from "@/components/evento/BotonCopiarEnlace.tsx";
import { Credencial } from "@/components/evento/Credencial.tsx";
import { CredencialGuardar } from "@/components/evento/CredencialGuardar.tsx";
import { EquipoCredencial } from "@/components/evento/EquipoCredencial.tsx";
import { InsigniaLinkedIn } from "@/components/evento/InsigniaLinkedIn.tsx";
import { LogoRumbo } from "@/components/marca/LogoRumbo.tsx";
import { CopyCode } from "@/components/pass/CopyCode.tsx";
import { Fold } from "@/components/pass/Fold.tsx";
import { GlowPerson } from "@/components/pass/glow/GlowPerson.tsx";
import { MyThings } from "@/components/pass/MyThings.tsx";
import { PassSheet } from "@/components/pass/PassSheet.tsx";
import { PassStub } from "@/components/pass/PassStub.tsx";
import { Records } from "@/components/pass/Records.tsx";
import { ToMyWhatsApp } from "@/components/pass/ToMyWhatsApp.tsx";
import { ToolFace } from "@/components/pass/ToolFace.tsx";
import { RutaCredencial } from "@/components/stands/RutaCredencial.tsx";
import { VotacionesCredencial } from "@/components/voto/VotacionesCredencial.tsx";
import { PassPath } from "@/components/world/path/PassPath.tsx";
import { getLang, getT } from "@/i18n/server.ts";
import { LIGHT_COOKIE, isNightCookie, litInCookie } from "@/lib/luz-credencial.ts";
import { REHEARSAL_QUERY, newYearOf } from "@/lib/medianoche.ts";
import { credentialHref } from "@/server/cuenta.ts";
import { eventAllies } from "@/server/evento/aliados.ts";
import { passPath } from "@/server/evento/camino.ts";
import { loadCredential, shownPass } from "@/server/evento/credencial.ts";
import { passTeamState, type PassTeamState } from "@/server/evento/equipo.ts";
import { formatEventWhen, formatEventWhere } from "@/server/evento/fecha.ts";
import { eventPlace } from "@/server/evento/lugar.tsx";
import { explorerUrl, reportNetwork } from "@/server/explorador.ts";
import { sampleGuide } from "@/server/presencia/muestra.ts";
import { getRepo } from "@/server/repo.ts";
import { getPassRoute } from "@/server/stands.ts";
import { certificateHref } from "@/server/verificacion.ts";
import { Icon } from "@/world/icons.tsx";
import { defaultLook } from "@/world/templates.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ passId: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  // Instalar esta página instala esta credencial: su manifiesto lo pone CredencialGuardar, y no el de toda la app.
  return { title: t("evento.credencial.titulo"), robots: { index: false, follow: false }, manifest: null };
}

export default async function PassPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { passId } = await params;
  const { k, luz, [REHEARSAL_QUERY]: asked } = await searchParams;
  const key = typeof k === "string" ? k : "";
  const view = await loadCredential(passId, key);
  if (!view) notFound();
  if ("revoked" in view) return <RevokedPass slug={view.slug} />;

  const lang = await getLang();
  const t = await getT();
  const { event, live, pass, person, ticketType } = view;
  const when = formatEventWhen(lang, event);
  const where = formatEventWhere(event);
  const detalle = `${when.date}, ${when.time}. ${where}.`;
  const certificate = await certificateHref(pass);
  const download = `/api/pase/${encodeURIComponent(pass.id)}/svg?k=${encodeURIComponent(key)}&lang=${lang}`;
  // La ruta de stands, si el evento tiene stands: la credencial recibe ahí la pregunta de permiso de cada uno.
  const route = await getPassRoute(pass.id);
  // Solo en el evento de muestra: el recorrido por los dos lados, que se tilda solo.
  const guide = view.live.gate ? await sampleGuide(view) : null;
  // El equipo de la hackatón, si el evento lo trae. Si algo falla al leerlo, la credencial sale igual, sin la ficha.
  const allies = eventAllies(event);
  let team: PassTeamState | null = null;
  try {
    team = await passTeamState(getRepo(), event, pass);
  } catch (error) {
    console.warn("[equipo] No se pudo leer el equipo de la credencial:", error instanceof Error ? error.message : error);
  }
  view.path = await passPath(event, route, team);
  const look = view.path?.look ?? defaultLook(null);
  const shown = shownPass(view);
  // Si la puerta la leyó con la página cerrada, se abre como quedó, de noche, y amanece ahí.
  const light = (await cookies()).get(LIGHT_COOKIE)?.value ?? (typeof luz === "string" ? luz : undefined);
  const deNoche = view.checkedIn && isNightCookie(light);

  // Las doce de fin de año van solo en un evento que cruza el año, o en un ensayo. Del lugar va la ciudad: la dirección puede ser la casa de alguien
  const { startsAt, endsAt, place } = event;
  const rehearsal = typeof asked === "string" ? asked : null;
  const newYear = newYearOf(event) || rehearsal !== null ? { startsAt, endsAt, place, rehearsal, now: Date.now() } : undefined;

  const copia = { lang, evento: event.name, detalle, live, view: shown };

  return (
    <Credencial view={shown} figure={<GlowPerson seed={person.name} code={view.character} />} evento={{ id: event.id, name: event.name, timezone: event.timezone, ...(newYear && { newYear }) }} live={live} accessKey={key} deNoche={deNoche} litBefore={litInCookie(light)} {...(guide ? { guide } : {})}>
      <Contar page="/p/[passId]" slug={event.slug} />
      <VotacionesCredencial eventId={event.id} passId={pass.id} accessKey={key} checkedIn={view.checkedIn} {...(guide ? { muestra: true } : {})} />
      <PassSheet look={look}>
        {view.path && !guide && <PassPath {...view.path} />}
        <MyThings look={look} />
        <PassStub when={detalle} ticket={ticketType.name} number={view.number} total={view.total} team={view.team} diet={pass.diet} />
        {route && <RutaCredencial passId={pass.id} accessKey={key} initial={route} />}
        {team?.allowed && <EquipoCredencial passId={pass.id} accessKey={key} initial={team} />}
        {allies && (
          <InsigniaLinkedIn
            passId={pass.id}
            accessKey={key}
            evento={event.name}
            fecha={when.date}
            lugar={where}
            persona={person.name}
            tipo={ticketType.name}
            logos={allies.flatMap((group) => group.logos)}
            conEquipos={Boolean(team?.allowed)}
          />
        )}
        <div className="tools">
          {certificate && (
            <a className="tool" href={certificate}>
              <ToolFace icon={<LogoRumbo />}>{t("pase.hoja.certificado")}</ToolFace>
            </a>
          )}
          {!guide && <ToMyWhatsApp href={credentialHref(pass.id, key)} event={event.name} />}
          <CredencialGuardar clave={key} copia={copia} />
          <a className="tool" href={download} download={`credencial-${pass.id}.svg`} title={t("evento.credencial.descargar")}>
            <ToolFace icon={<Icon name="paper" />}>{t("pase.hoja.imprimir")}</ToolFace>
          </a>
          <CopyCode />
          <BotonCopiarEnlace
            className="tool"
            href={credentialHref(pass.id, key)}
            etiqueta={<ToolFace icon={<Icon name="link" />}>{t("evento.listo.copiar")}</ToolFace>}
            listo={<ToolFace icon={<Icon name="check" />}>{t("evento.listo.copiado")}</ToolFace>}
            title={t("evento.listo.texto")}
          />
        </div>
        {pass.txHash && (
          <Fold icon="check" title={t("pase.hoja.comprobar")} titleId="comprobar">
            <p>{t("comprobar.credencial")}</p>
            {guide && <p>{t("comprobar.muestra")}</p>}
            <Records registration={explorerUrl(reportNetwork(), "tx", pass.txHash)} />
          </Fold>
        )}
        {allies && <AliadosEvento grupos={allies} etiqueta={t("evento.aliados.titulo")} />}
      </PassSheet>
      <VolverAPagar slug={event.slug} copia={copia} clave={key} />
    </Credencial>
  );
}

/** El enlace es bueno, pero quien organiza dio de baja esa credencial: se dice, delante de la isla del evento y sin el QR. */
async function RevokedPass({ slug }: { slug: string }) {
  const event = await getRepo().getEventBySlug(slug);
  if (!event) notFound();
  return <AlreadyIn {...(await eventPlace(event))} event={event.name} name="" pass={{ revoked: true }} hasAccounts={false} back={`/e/${encodeURIComponent(slug)}`} />;
}
