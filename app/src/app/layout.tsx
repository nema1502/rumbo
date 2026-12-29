import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import "./letras.css";
import "./globals.css";
import "@/components/cuenta/cuenta.css";
import { Arrival } from "@/components/album/Arrival.tsx";
import { SceneMenuItems } from "@/components/scene/SceneMenu.tsx";
import { Marca } from "@/components/Marca.tsx";
import { BotonCuenta } from "@/components/cuenta/BotonCuenta.tsx";
import { FueraDelEscaner } from "@/components/escaner/FueraDelEscaner.tsx";
import { SelectorIdioma } from "@/components/SelectorIdioma.tsx";
import { BotonTema } from "@/components/Tema.tsx";
import { I18nProvider } from "@/i18n/client.tsx";
import { dictionaries, makeT } from "@/i18n/index.ts";
import { getLang } from "@/i18n/server.ts";
import { ACCOUNT_COOKIE } from "@/lib/cuenta.ts";
import { pollarEnabled } from "@/server/accounts.ts";

// El navegador pide colores literales antes de cargar el CSS: reflejan --papel.
const papelDia = "#f7f2e8";
const papelNoche = "#0b1626";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Las escenas llegan hasta los bordes del celular, y dejan libre lo que tapa la cámara (scene.css).
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: papelDia },
    { media: "(prefers-color-scheme: dark)", color: papelNoche },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang();
  const t = makeT(lang);
  return {
    title: { default: "Rumbo", template: "%s | Rumbo" },
    description: t("marca.lema"),
    applicationName: "Rumbo",
    // Instalado en el celular abre en /inicio. El escáner y la credencial se instalan aparte, cada uno con lo suyo.
    manifest: `/instalar/rumbo.${lang}.webmanifest`,
    appleWebApp: { capable: true, title: "Rumbo", statusBarStyle: "default" },
  };
}

// Aplica el tema recordado antes de pintar, para que la página no parpadee al cargar.
const THEME_SCRIPT = `try{var t=localStorage.getItem("rumbo.theme");if(t==="dark"||t==="light")document.documentElement.dataset.theme=t}catch(e){}`;

export default async function RootLayout({ children }: { children: ReactNode }) {
  const lang = await getLang();
  const t = makeT(lang);
  const conSesion = (await cookies()).get(ACCOUNT_COOKIE)?.value === "1";
  // Lo mismo va en la cabecera y, en las escenas, que no la llevan, en su menú.
  const acciones = (
    <>
      <Suspense fallback={null}>
        <SelectorIdioma />
      </Suspense>
      <BotonTema />
      {/* Sin Pollar no hay cuenta a la que entrar: el botón no sale (tampoco en Solana). */}
      {pollarEnabled() && <BotonCuenta conSesion={conSesion} />}
    </>
  );
  return (
    <html lang={lang} suppressHydrationWarning>
      <head>
        <link rel="preload" href="/letras/bricolage-1.woff2" fetchPriority="low" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/letras/inter-1.woff2" fetchPriority="low" as="font" type="font/woff2" crossOrigin="anonymous" />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <I18nProvider lang={lang} messages={dictionaries[lang]}>
          <header className="cabecera">
            <div className="contenedor">
              <Marca etiqueta={t("nav.inicio")} />
              <FueraDelEscaner>
                <div className="acciones">{acciones}</div>
              </FueraDelEscaner>
            </div>
          </header>
          <main className="contenedor principal">
            <SceneMenuItems items={acciones}>{children}</SceneMenuItems>
          </main>
          <Arrival />
          {/* En el escáner no va el pie ni lo de la cabecera que saca de la página (FueraDelEscaner.tsx). */}
          <FueraDelEscaner>
            <footer className="pie">
              <div className="contenedor">
                <span>{t("pie.hecho")}</span>
                <Link className="enlace" href="/eventos">
                  {t("nav.eventos")}
                </Link>
                <Link className="enlace" href="/privacidad">
                  {t("nav.privacidad")}
                </Link>
                <a className="enlace" href="https://github.com/nema1502/rumbo" rel="noopener">
                  {t("pie.codigo")}
                </a>
              </div>
            </footer>
          </FueraDelEscaner>
        </I18nProvider>
      </body>
    </html>
  );
}
