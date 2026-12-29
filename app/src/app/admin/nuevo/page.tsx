// Armar un evento nuevo. Se abre y se juega sin haber entrado: primero qué tipo de evento, y después su isla (NewEvent.tsx).
// Con ?detalle=1 va el formulario de siempre, y también cuando vuelve con algo para corregir. Con ?clave=1, quien opera el
// servidor puede publicar con la clave de la casa en vez de una cuenta; donde no hay cuentas se la pide siempre.
import type { Metadata } from "next";
import { NewEvent } from "@/components/world/build/NewEvent.tsx";
import { DETAILS_QUERY } from "@/components/world/build/address.ts";
import { citiesFor } from "@/components/world/build/cities.ts";
import { sampleQr } from "@/components/world/build/sample-qr.ts";
import { getT } from "@/i18n/server.ts";
import { isTemplateId } from "@/lib/plantillas.ts";
import { accountsEnabled } from "@/server/cuentas-habilitadas.ts";
import { createGate } from "@/server/kit/acceso.ts";
import { organizerFromCookies } from "@/server/organizador.ts";
import { getRepo } from "@/server/repo.ts";
import { missingPlaces, usualAnswers } from "@/server/world/drafts.ts";
import { Formulario } from "./Formulario.tsx";
import { publicarMundo } from "./actions.ts";

export const dynamic = "force-dynamic";

type Search = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("kit.nuevo.titulo"), robots: { index: false, follow: false } };
}

export default async function NewEventPage({ searchParams }: { searchParams: Search }) {
  const query = await searchParams;
  if (query[DETAILS_QUERY] || query.error) return <Formulario query={query} />;

  const { plantilla } = query;
  const hasAccounts = accountsEnabled();
  const { city, organizer } = await usualAnswers(getRepo(), await organizerFromCookies());
  return (
    <NewEvent
      template={isTemplateId(plantilla) ? plantilla : null}
      organizer={organizer}
      settings={{
        today: new Date().toISOString(),
        cities: citiesFor(city),
        qr: sampleQr(),
        without: missingPlaces(),
        hasAccounts,
        takesKey: createGate().needsKey && (query.clave === "1" || !hasAccounts),
      }}
      create={publicarMundo}
    />
  );
}
