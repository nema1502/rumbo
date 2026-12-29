import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicAlbum } from "@/components/perfil/PublicAlbum.tsx";
import { getLang, getT } from "@/i18n/server.ts";
import { readPublic } from "@/server/perfil/service.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const profile = await readPublic(getRepo(), id).catch(() => null);
  if (!profile) notFound();
  const [t, lang] = await Promise.all([getT(), getLang()]);
  return <PublicAlbum profile={profile} href={`/perfil/${id}`} t={t} lang={lang} now={Date.now()} />;
}
