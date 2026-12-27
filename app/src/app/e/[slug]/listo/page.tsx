// Antes, al inscribirse se pasaba por acá. Ahora se va derecho a la credencial: quien guardó este enlace llega a la misma.
import { notFound, redirect } from "next/navigation";
import { credentialHref } from "@/server/cuenta.ts";
import { loadCredential } from "@/server/evento/credencial.ts";

export const dynamic = "force-dynamic";

type Params = Promise<{ slug: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function DonePage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { slug } = await params;
  const { pase, k } = await searchParams;
  const key = typeof k === "string" ? k : "";
  // Sin la clave correcta no se dice ni que existe.
  const view = await loadCredential(typeof pase === "string" ? pase : "", key, { chain: false });
  if (!view || view.event.slug !== slug) notFound();
  redirect(credentialHref(view.pass.id, key));
}
