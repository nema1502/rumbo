import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getT } from "@/i18n/server.ts";
import { pollarPublishableKey } from "@/server/accounts.ts";
import { passkeyOrigin } from "@/server/passkeys/config.ts";
import { Recovery } from "./Recovery.tsx";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("llave.recuperar"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default function RecoveryPage() {
  if (!passkeyOrigin()) notFound();
  return <Recovery pollarKey={pollarPublishableKey()} />;
}
