// La página que abre el QR de un vale (src/server/vales.ts). Lo que pasa está en VoucherScene. El QR dice además de qué evento viene, para
// recibirlo en su isla. La ficha va después del # y no llega hasta acá.
import type { Metadata } from "next";
import { VoucherScene, type VoucherEvent } from "@/components/vales/VoucherScene.tsx";
import { getLang } from "@/i18n/server.ts";
import { vales } from "@/i18n/vales.ts";
import { eventIslands } from "@/server/evento/tapa.ts";
import { getRepo } from "@/server/repo.ts";

type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  return { title: vales[await getLang()].title.replaceAll("\n", " "), robots: { index: false, follow: false } };
}

/** Sin un evento publicado con esa dirección, o si no se pudo leer su isla, va la de Rumbo. */
async function eventOf(slug: unknown): Promise<VoucherEvent | undefined> {
  const event = typeof slug === "string" ? await getRepo().getEventBySlug(slug) : null;
  if (!event?.published) return undefined;
  const island = (await eventIslands([event])).get(event.id);
  return island && { name: event.name, look: island.look, places: island.places };
}

export default async function VoucherPage({ searchParams }: { searchParams: Search }) {
  return <VoucherScene event={await eventOf((await searchParams).e)} />;
}
