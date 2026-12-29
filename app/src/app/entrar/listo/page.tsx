// Donde termina la pestaña que abre el ingreso con Google (usePollar.ts la manda acá). La sesión la recibe la pestaña
// de antes, que está esperando: acá no hay nada más que hacer.
import type { Metadata } from "next";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { Scene } from "@/components/scene/Scene.tsx";
import { CerrarPestana } from "@/components/cuenta/CerrarPestana.tsx";
import { LoginIsland } from "@/components/login/LoginIsland.tsx";
import "@/components/login/login.css";
import { getT } from "@/i18n/server.ts";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("cuenta.listo.titulo"), robots: { index: false, follow: false } };
}

export default async function LoginDonePage() {
  const t = await getT();
  return (
    <Scene className="login" tone="night" look={RUMBO_LOOK} isle={<LoginIsland isOpen />} action={<CerrarPestana />} menu>
      <div className="login-step">
        <h1 className="login-title">{t("cuenta.listo.titulo")}</h1>
        <p className="login-line">{t("cuenta.listo.bajada")}</p>
      </div>
    </Scene>
  );
}
