import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { PublicAlbum } from "@/components/perfil/PublicAlbum.tsx";
import { getLang, getT } from "@/i18n/server.ts";
import { readPublic } from "@/server/perfil/service.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ id: string }>;

/** El título y la página lo leen una sola vez. */
const readProfile = cache((id: string) => readPublic(getRepo(), id).catch(() => null));

/** Con su nombre, para la pestaña y para el chat donde se pega el enlace; la imagen, en opengraph-image.tsx. Apagado no dice nada de nadie. */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const profile = await readProfile((await params).id);
  const hidden: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };
  if (!profile) return hidden;
  const { name: title, community, bio } = profile;
  const description = [community, bio].filter(Boolean).join(". ") || undefined;
  return { ...hidden, title, description, openGraph: { title, description, type: "profile" } };
}

export default async function ProfilePage({ params }: { params: Params }) {
  const { id } = await params;
  const profile = await readProfile(id);
  if (!profile) notFound();
  const [t, lang] = await Promise.all([getT(), getLang()]);
  return <PublicAlbum profile={profile} href={`/perfil/${id}`} t={t} lang={lang} now={Date.now()} />;
}
