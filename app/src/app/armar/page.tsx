// rumbo/armar: una dirección corta para decirla en voz alta o ponerla en un QR. Lleva a armar un evento, y no pide entrar.
// Con ?tipo=meetup abre directamente esa isla: es lo que manda la portada. ?plantilla=meetup, que es como se llama adentro, también.
import { redirect } from "next/navigation";
import { newIslandHref } from "@/components/world/build/address.ts";
import { isTemplateId } from "@/lib/plantillas.ts";

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function ShortBuildPage({ searchParams }: { searchParams: Search }) {
  const { tipo, plantilla = tipo } = await searchParams;
  redirect(newIslandHref(isTemplateId(plantilla) ? plantilla : null));
}
