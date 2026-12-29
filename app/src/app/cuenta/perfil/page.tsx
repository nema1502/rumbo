import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Editor } from "@/components/perfil/Editor.tsx";
import { getT } from "@/i18n/server.ts";
import { loginHref } from "@/lib/cuenta.ts";
import { organizerFromCookies } from "@/server/organizador.ts";
import { readEditor } from "@/server/perfil/service.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("perfil.titulo"), robots: { index: false, follow: false } };
}

export default async function EditProfilePage() {
  const repo = getRepo();
  const organizer = await organizerFromCookies(repo);
  if (!organizer) redirect(loginHref("/cuenta/perfil"));

  // La baja no necesita ni el álbum ni las pruebas.
  const initial = await readEditor(repo, organizer).catch(() => null);
  return <Editor key={organizer.id} account={organizer.id} initial={initial} />;
}
