// rumbo/armar: una dirección corta para decirla en voz alta o ponerla en un QR. Lleva a armar un evento, y no pide entrar.
import { redirect } from "next/navigation";
import { newIslandHref } from "@/components/world/build/address.ts";
import { isTemplateId } from "@/lib/plantillas.ts";

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function ShortBuildPage({ searchParams }: { searchParams: Search }) {
  const { plantilla } = await searchParams;
  redirect(newIslandHref(isTemplateId(plantilla) ? plantilla : null));
}
