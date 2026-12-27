// La página que abre el pedido de confirmar un correo (src/server/mailer.ts). Lo que pasa está en ConfirmEmail.
import type { Metadata } from "next";
import { ConfirmEmail } from "@/components/login/ConfirmEmail.tsx";
import { getT } from "@/i18n/server.ts";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("evento.confirmar.pregunta").replaceAll("\n", " "), robots: { index: false, follow: false } };
}

export default function ConfirmPage() {
  return <ConfirmEmail />;
}
