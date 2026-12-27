// La confirmación: "Inscripción lista" o "Entrada paga", con el enlace a la credencial. Llega con
// ?pase=<id>&k=<clave>: sin la clave correcta no se muestra nada. Si el correo es de verdad, dice que el
// enlace llegó al correo; en modo de prueba (los correos quedan en disco) lo dice y ofrece copiar el enlace. A quien se
// inscribió con su cuenta le dice además que la encuentra en Mi cuenta.
import type { Metadata } from "next";
import { YaTenias } from "@/components/evento/YaTenias.tsx";
import { notFound } from "next/navigation";
import "@/components/evento/evento.css";
import { AlInicio } from "@/components/AlInicio.tsx";
import { VolverAPagar } from "@/components/cobros/VolverAPagar.tsx";
import { BotonCopiarEnlace } from "@/components/evento/BotonCopiarEnlace.tsx";
import { DancingMark } from "@/components/marca/DancingMark.tsx";
import { BotonEnlace, Chip, Pantalla, Tarjeta } from "@/components/ui.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { localCopy } from "@/server/evento/copia.ts";
import { loadCredential } from "@/server/evento/credencial.ts";
import { formatEventWhen, formatEventWhere } from "@/server/evento/fecha.ts";
import { getMailer } from "@/server/mailer.ts";
import { organizerFromCookies } from "@/server/organizador.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  const t = await getT();
  const { pase, k } = await searchParams;
  const view = typeof pase === "string" ? await loadCredential(pase, k, { chain: false }) : null;
  if (view && "revoked" in view) return { title: t("cuenta.existente.bajaTitulo"), robots: { index: false } };
  return { title: view?.paid ? t("evento.listo.tituloPago") : t("evento.listo.tituloGratis"), robots: { index: false } };
}

export default async function DonePage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { slug } = await params;
  const { pase, k } = await searchParams;
  const passId = typeof pase === "string" ? pase : "";
  const key = typeof k === "string" ? k : "";
  const view = await loadCredential(passId, key);
  if (!view || ("revoked" in view ? view.slug : view.event.slug) !== slug) notFound();
  if ("revoked" in view) return <YaTenias slug={view.slug} credencial={{ revoked: true }} conCuenta={false} />;

  const lang = await getLang();
  const t = await getT();
  const when = formatEventWhen(lang, view.event);
  const href = `/p/${encodeURIComponent(view.pass.id)}?k=${encodeURIComponent(key)}`;
  // Con el correo de desarrollo no sale ningún correo: no se promete lo que no llega.
  const correoReal = getMailer().kind === "resend";
  const enMiCuenta = view.pass.account !== null && (await organizerFromCookies())?.publicKey === view.pass.account;

  return (
    <Pantalla
      titulo={
        <>
          {view.paid ? t("evento.listo.tituloPago") : t("evento.listo.tituloGratis")}
          <DancingMark dancing={false} size={64} />
        </>
      }
      bajada={correoReal ? t("evento.listo.texto", { correo: view.person.email }) : enMiCuenta ? t("evento.listo.textoCuenta") : t("evento.listo.textoPrueba")}
      accion={
        <>
          <BotonEnlace href={href} grande>
            {t("evento.listo.ver")}
          </BotonEnlace>
          {!correoReal && <BotonCopiarEnlace href={href} etiqueta={t("evento.listo.copiar")} listo={t("evento.listo.copiado")} />}
        </>
      }
      nota={view.paid ? t("evento.listo.pago", { monto: formatAmount(lang, view.ticketType.priceUsdc) }) : t("evento.credencial.mostra")}
    >
      <AlInicio />
      <VolverAPagar slug={slug} copia={localCopy(view, lang)} clave={key} directo />
      <Tarjeta>
        <Chip estado="listo">{view.number !== null ? t("evento.credencial.numero", { n: view.number, total: view.total }) : t("evento.credencial.sinNumero")}</Chip>
        <h2>{view.event.name}</h2>
        <p>
          {when.date}, {when.time}
        </p>
        <p>{formatEventWhere(view.event)}</p>
        <p className="tarjeta-pie">
          <strong>{view.person.name}</strong>
          <br />
          {view.ticketType.name}
        </p>
      </Tarjeta>
    </Pantalla>
  );
}
