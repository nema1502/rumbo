// El juego de quien auspicia: cualquiera pone 5 USDC de prueba con una llave que nace en su celular, paga por cada persona que lee, ve
// que nadie suma a otra sin ese celular, y le vuelve lo que sobra. Sin evento de práctica en este servidor se dice, y se ofrece el de
// muestra.
import type { Metadata } from "next";
import { GameTrouble } from "@/components/sponsor/game/GameTrouble.tsx";
import { SponsorGame } from "@/components/sponsor/game/SponsorGame.tsx";
import type { Lang } from "@/i18n/index.ts";
import { getLang, getT } from "@/i18n/server.ts";
import { gameDeal } from "@/server/presencia/celular/juego.ts";
import { getRepo } from "@/server/repo.ts";
import { defaultLook } from "@/world/templates.ts";

export const dynamic = "force-dynamic";

/** El evento de muestra, uno por idioma: los mismos que enlaza la portada. */
const SAMPLE: Record<Lang, string> = { es: "hackaton-de-la-comunidad", en: "community-hackathon" };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const [title, description] = [t("auspiciar.titulo"), t("auspiciar.poner.texto")];
  return { title, description, openGraph: { title, description, type: "website" } };
}

export default async function SponsorGamePage() {
  const slug = SAMPLE[await getLang()];
  const [deal, event] = await Promise.all([gameDeal().catch(() => null), getRepo().getEventBySlug(slug)]);
  const sample = event?.published ? `/e/${slug}` : null;
  const look = defaultLook("hackaton");
  return deal ? <SponsorGame deal={deal} look={look} sample={sample} /> : <GameTrouble look={look} kind="over" sample={sample} />;
}
