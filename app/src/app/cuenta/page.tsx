// Mi cuenta (components/album/AccountAlbum.tsx): las credenciales de quien entró, los eventos que organiza, armar uno y salir. Es
// la única forma de recuperar una credencial cuyo enlace se perdió: Rumbo no manda correos. Sin sesión, a entrar y de vuelta.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountAlbum } from "@/components/album/AccountAlbum.tsx";
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { OrganizerAlbum } from "@/components/album/OrganizerAlbum.tsx";
import { Why } from "@/components/scene/Why.tsx";
import { AvisarSesion } from "@/components/cuenta/AvisarSesion.tsx";
import { CerrarSesion } from "@/components/panel/CerrarSesion.tsx";
import { getLang, getT } from "@/i18n/server.ts";
import { ACCOUNT_PATH, loginHref } from "@/lib/cuenta.ts";
import { pollarPublishableKey } from "@/server/accounts.ts";
import { myCredentials, myEvents } from "@/server/cuenta.ts";
import { eventIslands } from "@/server/evento/tapa.ts";
import { OwnCharacter } from "@/components/pass/wardrobe/OwnCharacter.tsx";
import { DressButton } from "@/components/pass/wardrobe/OwnPerson.tsx";
import { organizerFromCookies } from "@/server/organizador.ts";
import { accountCharacter } from "@/server/personaje.ts";
import { samplePath } from "@/server/presencia/muestra.ts";
import { getRepo } from "@/server/repo.ts";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("album.titulo"), robots: { index: false, follow: false } };
}

/** Por qué puede faltar una credencial. Las que faltan no se perdieron: no se pueden mostrar sin saber de quién son. */
const MISSING = { unavailable: "cuenta.credenciales.sinRespuesta", unknown: "cuenta.credenciales.sinRespuesta", no_email: "cuenta.credenciales.sinCorreo", confirmed: null } as const;

export default async function AccountPage() {
  const repo = getRepo();
  const organizer = await organizerFromCookies(repo);
  if (!organizer) redirect(loginHref(ACCOUNT_PATH));

  const [lang, t, { person, credentials }, events] = await Promise.all([getLang(), getT(), myCredentials(repo, organizer), myEvents(repo, organizer)]);
  const [chosen, islands, sample] = await Promise.all([
    accountCharacter(organizer.id),
    eventIslands([...credentials, ...events].map(({ event }) => event)),
    credentials.length === 0 && events.length === 0 ? samplePath(t) : "/eventos",
  ]);
  // Si nunca eligió uno en la cuenta, el que armó con el enlace de una de sus credenciales
  const character = chosen ?? credentials.find((credential) => credential.character)?.character ?? null;
  const missing = MISSING[person.kind];
  const album = { t, lang, now: Date.now(), events, islands };
  const notice = missing && (
    <div className="album-notice">
      {t("cuenta.faltan")}
      <Why title={t("cuenta.faltan")}>{t(missing)}</Why>
    </div>
  );
  const account = (
    <footer className="album-account">
      <a className="enlace" href="/cuenta/perfil">{t("perfil.titulo")}</a>
      <span data-dato>{person.kind === "confirmed" ? person.email : organizer.name}</span>
      <DressButton className="boton boton-secundario" />
      <CerrarSesion pollarKey={pollarPublishableKey()} destino="/" />
    </footer>
  );
  // Quien arma eventos y no fue a ninguno ve los suyos primero, como en /admin.
  const onlyOrganizes = credentials.length === 0 && events.length > 0;
  return (
    <>
      <AvisarSesion abierta />
      {onlyOrganizes ? (
        <OwnCharacter name={organizer.name} saved={character} look={RUMBO_LOOK}>
          <OrganizerAlbum {...album} account={<>{notice}{account}</>} />
        </OwnCharacter>
      ) : (
        <AccountAlbum {...album} name={organizer.name} character={character} credentials={credentials} samplePath={sample} notice={notice} account={account} />
      )}
    </>
  );
}
