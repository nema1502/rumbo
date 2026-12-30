// La insignia de haber estado en un evento, pública: /insignia/<contrato>/<número>. Se le pregunta a la red en el momento
// (src/server/insignia/insignia.ts). Contesta 404 si no existe, si su dueña la borró o si ese contrato no lo creó este servidor. Si la red
// no contesta, lo dice y vuelve a preguntar sola: no muestra una insignia que no pudo comprobar.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { BadgeOffline } from "@/components/badge/BadgeOffline.tsx";
import { BadgeScene } from "@/components/badge/BadgeScene.tsx";
import { badgeDay, badgeTime, publicFace } from "@/components/badge/public-face.ts";
import { Refrescar } from "@/components/Refrescar.tsx";
import { getLang, getT } from "@/i18n/server.ts";
import { publicBadge } from "@/server/insignia/insignia.ts";
import { describeForLog } from "@/server/log.ts";

export const dynamic = "force-dynamic";
const REFRESH_MS = 12_000;

type Params = Promise<{ contract: string; id: string }>;

/** El título y la página la leen una sola vez. */
const readBadge = cache((contract: string, id: string) =>
  publicBadge(contract, id).catch((error: unknown) => {
    console.warn(`[insignia] No se pudo leer ${contract}/${id}: ${describeForLog(error)}`);
    return "offline" as const;
  }),
);

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { contract, id } = await params;
  const t = await getT();
  const badge = await readBadge(contract, id);
  const event = badge && badge !== "offline" ? badge.event : null;
  return {
    title: event ? `${t("insignia.pagina.titulo")} ${event.name}` : t("insignia.pagina.nombre"),
    description: t(badge && badge !== "offline" && badge.isSample ? "insignia.pagina.muestra" : "insignia.pagina.puerta"),
    robots: { index: false },
  };
}

export default async function BadgePage({ params }: { params: Params }) {
  const { contract, id } = await params;
  const [lang, t] = await Promise.all([getLang(), getT()]);
  const badge = await readBadge(contract, id);
  if (badge === null) notFound();
  if (badge === "offline") {
    return (
      <>
        <Refrescar cadaMs={REFRESH_MS} />
        <BadgeOffline t={t} path={`/insignia/${encodeURIComponent(contract)}/${encodeURIComponent(id)}`} />
      </>
    );
  }
  const { event, checkUrl, isSample } = badge;
  return <BadgeScene t={t} face={await publicFace(badge, { lang })} event={event && { name: event.name, path: `/e/${encodeURIComponent(event.slug)}` }} day={badgeDay(lang, badge)} time={badgeTime(lang, badge)} checkUrl={checkUrl} isSample={isSample} />;
}
