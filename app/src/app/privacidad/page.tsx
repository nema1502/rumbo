import { Pantalla } from "@/components/ui.tsx";
import { makeT } from "@/i18n/index.ts";
import { privacidad } from "@/i18n/privacidad.ts";
import { getLang } from "@/i18n/server.ts";

const fecha = "2026-12-27";

export async function generateMetadata() {
  return { title: makeT(await getLang())("nav.privacidad") };
}

export default async function Privacidad() {
  const lang = await getLang();
  const t = makeT(lang);
  const fechaLocal = new Intl.DateTimeFormat(lang, { dateStyle: "long", timeZone: "UTC" }).format(new Date(fecha));
  return (
    <Pantalla titulo={t("nav.privacidad")} bajada={<time dateTime={fecha}>{fechaLocal}</time>}>
      {privacidad[lang].map(([titulo, texto]) => (
        <section key={titulo}>
          <h2>{titulo}</h2>
          <p>{texto}</p>
        </section>
      ))}
    </Pantalla>
  );
}
