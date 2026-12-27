import { notFound } from "next/navigation";
import { Metricas } from "@/components/metricas/Metricas.tsx";
import { getLang } from "@/i18n/server.ts";
import { teamAccess } from "@/server/metricas-acceso.ts";
import { dashboard } from "@/server/metricas.ts";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams?: Promise<{ dias?: string | string[] }> } = {}) {
  if (!await teamAccess()) notFound();
  return <Metricas lang={await getLang()} data={await dashboard((await searchParams)?.dias)} />;
}
