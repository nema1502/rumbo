import { notFound } from "next/navigation";
import { metricas } from "@/i18n/metricas.ts";
import { getLang } from "@/i18n/server.ts";
import { teamMetrics } from "@/server/metricas-acceso.ts";

export const dynamic = "force-dynamic";

export default async function Metricas() {
  const metrics = await teamMetrics();
  if (!metrics) notFound();
  const text = metricas[await getLang()];
  return (
    <main>
      <h1>{text.title}</h1>
      <p>{text.events}: {metrics.totals.events}</p>
    </main>
  );
}
