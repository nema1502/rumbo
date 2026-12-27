// /informe/<enlace>: el informe que recibe quien auspicia. Sin clave y sin cuenta: son números, nunca personas, y salen
// del registro del evento en el momento. El enlace lo da y lo corta quien organiza, desde su informe en el panel.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "../../admin/panel.css";
import { BotonImprimir } from "@/components/panel/BotonImprimir.tsx";
import { InformeAuspicio } from "@/components/panel/InformeAuspicio.tsx";
import { makeT } from "@/i18n/index.ts";
import { getLang } from "@/i18n/server.ts";
import { eventOfReport } from "@/server/informe/compartido.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ token: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const event = await eventOfReport((await params).token);
  if (!event) return {};
  const t = makeT(await getLang());
  return { title: `${t("panel.informe.titulo")}, ${event.name}`, robots: { index: false, follow: false } };
}

export default async function InformeCompartidoPage({ params }: { params: Params }) {
  const event = await eventOfReport((await params).token);
  if (!event) notFound();
  const lang = await getLang();
  const t = makeT(lang);
  return (
    <section className="informe">
      <InformeAuspicio event={event} lang={lang} t={t} />
      <div className="panel-accion no-imprimir">
        <BotonImprimir>{t("panel.informe.imprimir")}</BotonImprimir>
      </div>
    </section>
  );
}
