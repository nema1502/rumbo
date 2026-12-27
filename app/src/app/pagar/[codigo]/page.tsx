// /pagar/<código>: lo que abre la cámara de quien lee el QR de un stand. El servidor dice a quién se le paga y cuánto; con
// qué credencial, lo busca el propio celular. El código solo dice qué cuenta es: tenerlo no paga nada.
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { Pagar } from "@/components/cobros/Pagar.tsx";
import "@/components/stands/stands.css";
import "@/components/cobros/pagar.css";
import { getT } from "@/i18n/server.ts";
import { parseChargeCode } from "@/lib/cobros/reglas.ts";
import { chargesEnabled } from "@/server/cobros/caja.ts";
import { viewBill } from "@/server/cobros/vista.ts";

export const dynamic = "force-dynamic";
export const viewport: Viewport = { viewportFit: "cover" };

type Params = Promise<{ codigo: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("cobros.pagar.titulo"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function BillPage({ params }: { params: Params }) {
  if (!(await chargesEnabled())) notFound();
  const code = parseChargeCode((await params).codigo);
  return <Pagar cuenta={code ? await viewBill(code) : null} />;
}
