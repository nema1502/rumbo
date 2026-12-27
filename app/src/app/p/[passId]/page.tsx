// La credencial: el evento, el nombre, "Credencial N de M", el estado, el QR grande y lo que le toca a
// la persona. Se abre con el enlace personal (/p/<pase>?k=<clave>).
import type { Metadata } from "next";
import { YaTenias } from "@/components/evento/YaTenias.tsx";
import { notFound } from "next/navigation";
import "@/components/evento/evento.css";
import "@/components/evento/credencial.css";
import { CredencialGuardar } from "@/components/evento/CredencialGuardar.tsx";
import { Credencial } from "@/components/evento/Credencial.tsx";
import { Comprobar } from "@/components/Comprobar.tsx";
import { RutaCredencial } from "@/components/stands/RutaCredencial.tsx";
import "@/components/stands/stands.css";
import { getLang, getT } from "@/i18n/server.ts";
import { QrRotante } from "@/components/evento/QrRotante.tsx";
import { EquipoCredencial } from "@/components/evento/EquipoCredencial.tsx";
import { GuiaMuestra } from "@/components/evento/GuiaMuestra.tsx";
import { VolverAPagar } from "@/components/cobros/VolverAPagar.tsx";
import { AliadosEvento } from "@/components/evento/AliadosEvento.tsx";
import { InsigniaLinkedIn } from "@/components/evento/InsigniaLinkedIn.tsx";
import { VotacionesCredencial } from "@/components/voto/VotacionesCredencial.tsx";
import { eventAllies } from "@/server/evento/aliados.ts";
import { localCopy } from "@/server/evento/copia.ts";
import { passTeamState, type PassTeamState } from "@/server/evento/equipo.ts";
import { explorerUrl, reportNetwork } from "@/server/explorador.ts";
import { getRepo } from "@/server/repo.ts";
import { loadCredential } from "@/server/evento/credencial.ts";
import { formatEventWhen, formatEventWhere } from "@/server/evento/fecha.ts";
import { sampleGuide } from "@/server/presencia/muestra.ts";
import { getPassRoute } from "@/server/stands.ts";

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
  const { k } = await searchParams;
  const key = typeof k === "string" ? k : "";
  const view = await loadCredential(passId, key);
  if (!view) notFound();
  if ("revoked" in view) return <YaTenias slug={view.slug} credencial={{ revoked: true }} conCuenta={false} />;

  const lang = await getLang();
  const t = await getT();
  const when = formatEventWhen(lang, view.event);
  const detalle = `${when.date}, ${when.time}. ${formatEventWhere(view.event)}.`;
  const download = `/api/pase/${encodeURIComponent(view.pass.id)}/svg?k=${encodeURIComponent(key)}&lang=${lang}`;
  // La ruta de stands, si el evento tiene stands: la credencial recibe ahí la pregunta de permiso de cada uno.
  const route = await getPassRoute(view.pass.id);
  // Solo en el evento de muestra: el recorrido por los dos lados, que se tilda solo.
  const guide = view.live.gate ? await sampleGuide(view) : null;
  // El equipo de la hackatón, si el evento lo trae. Si algo falla al leerlo, la credencial sale igual, sin la tarjeta.
  const allies = eventAllies(view.event);
  let team: PassTeamState | null = null;
  try {
    team = await passTeamState(getRepo(), view.event, view.pass);
  } catch (error) {
    console.warn("[equipo] No se pudo leer el equipo de la credencial:", error instanceof Error ? error.message : error);
  }

  return (
    <section className="pantalla credencial-pantalla">
      <div className="pantalla-cuerpo">
        <VotacionesCredencial eventId={view.event.id} passId={view.pass.id} accessKey={key} checkedIn={view.checkedIn} {...(guide ? { muestra: true } : {})}>
          <Credencial view={view} evento={view.event.name} detalle={detalle} t={t} qr={<QrRotante grant={view.live} accessKey={key} />} accessKey={key} {...(guide ? { guide, guia: <GuiaMuestra eventId={view.event.id} name={view.person.name} grant={view.live} accessKey={key} /> } : {})}>
            <p className="apagado chico credencial-ayuda">{t("evento.credencial.mostra")}</p>
            <CredencialGuardar
              clave={key}
              copia={{
                lang, evento: view.event.name, detalle, live: view.live,
                view: {
                  pass: { id: view.pass.id }, person: { name: view.person.name }, ticketType: { name: view.ticketType.name },
                  kind: view.kind, number: view.number, total: view.total, paid: view.paid, checkedIn: view.checkedIn, benefits: view.benefits,
                },
              }}
            />
          </Credencial>
        </VotacionesCredencial>
        <VolverAPagar slug={view.event.slug} copia={localCopy(view, lang)} clave={key} />
        {allies && <AliadosEvento grupos={allies} etiqueta={t("evento.aliados.titulo")} />}
        {route && <RutaCredencial passId={view.pass.id} accessKey={key} initial={route} />}
        {team?.allowed && <EquipoCredencial passId={view.pass.id} accessKey={key} initial={team} />}
        {allies && (
          <InsigniaLinkedIn
            passId={view.pass.id}
            accessKey={key}
            evento={view.event.name}
            fecha={when.date}
            lugar={formatEventWhere(view.event)}
            persona={view.person.name}
            tipo={view.ticketType.name}
            logos={allies.flatMap((g) => g.logos)}
            conEquipos={Boolean(team?.allowed)}
          />
        )}
        {view.pass.txHash && <Comprobar t={t} texto={t("comprobar.credencial")} enlaces={[{ url: explorerUrl(reportNetwork(), "tx", view.pass.txHash), etiqueta: t("comprobar.abrirInscripcion") }]} />}
      </div>
      <div className="pantalla-accion">
        <a className="boton boton-primario boton-grande" href={download} download={`credencial-${view.pass.id}.svg`}>
          {t("evento.credencial.descargar")}
        </a>
        <p className="nota">{t("evento.credencial.imprimir")}</p>
      </div>
    </section>
  );
}
