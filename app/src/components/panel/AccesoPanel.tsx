// La puerta del panel, cerrada. Con cuentas de organizador (Pollar prendido) lo primero es entrar con la suya: quien creó el
// evento con su cuenta nunca tuvo una clave, y si su sesión venció (o entró con otra cuenta) vuelve por /admin, que después de
// entrar lo trae de nuevo acá (?volver=). La clave del evento queda detrás de un toque, para quien coorganiza con el enlace que
// le pasaron. Sin Pollar, la clave es la única puerta. El formulario va a /api/admin/<evento>/entrar, que la comprueba, la guarda
// en una cookie y vuelve al panel (o a la página de la que venía, con next). Anda sin JavaScript.
import { RUMBO_LOOK } from "@/components/album/EmptySea.tsx";
import { Scene } from "@/components/aura/Scene.tsx";
import { SceneBar } from "@/components/aura/SceneBar.tsx";
import { Why } from "@/components/aura/Why.tsx";
import "@/components/entry/entry.css";
import { LoginIsland } from "@/components/login/LoginIsland.tsx";
import "@/components/login/login.css";
import { Boton, BotonEnlace } from "@/components/ui.tsx";
import type { T } from "@/i18n/index.ts";

interface AccesoPanelProps {
  slug: string;
  eventName: string;
  t: T;
  /** Si la clave que se probó no sirvió. */
  error?: boolean;
  /** A dónde seguir después de entrar: "informe", "armar", "vivo", o nada para el panel. */
  next?: string;
  /** Si se puede entrar con la cuenta de organizador (Pollar prendido). */
  conCuenta?: boolean;
}

/** Las páginas de /admin/<evento> a las que /admin puede volver después de entrar. La pantalla en vivo vuelve al panel. */
const VOLVER: Record<string, string> = { armar: "/armar", informe: "/informe", importar: "/importar", stands: "/stands" };

export function AccesoPanel({ slug, eventName, t, error, next, conCuenta }: AccesoPanelProps) {
  const volver = `/admin/${slug}${(next && VOLVER[next]) ?? ""}`;
  return (
    <Scene
      className="login"
      tone="night"
      look={RUMBO_LOOK}
      isle={<LoginIsland isOpen={false} />}
      action={
        <>
          {conCuenta && (
            <BotonEnlace href={`/admin?volver=${encodeURIComponent(volver)}`} grande>
              {t("cuenta.llave.cuenta")}
            </BotonEnlace>
          )}
          <details className="login-key" open={error || undefined}>
            <summary className={`boton ${conCuenta ? "boton-secundario" : "boton-primario boton-grande"}`}>
              <span>{t("cuenta.llave.tengo")}</span>
              <span>{t("evento.cuenta.volver")}</span>
            </summary>
            <form className="login-form" method="post" action={`/api/admin/${slug}/entrar`}>
              <label className="oculto-visual" htmlFor="k">
                {t("panel.acceso.clave")}
              </label>
              <input
                id="k"
                name="k"
                className="ask-field"
                placeholder={t("cuenta.llave.clave")}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                required
                aria-invalid={error || undefined}
                aria-describedby={error ? "k-error" : undefined}
              />
              {error && (
                <p className="ask-wrong" id="k-error" role="alert">
                  {t("panel.acceso.error")}
                </p>
              )}
              {next && <input type="hidden" name="next" value={next} />}
              <Boton type="submit" grande>
                {t("panel.acceso.entrar")}
              </Boton>
            </form>
          </details>
        </>
      }
    >
      <SceneBar event={eventName} />
      <div className="login-step">
        <div className="login-head">
          <h1 className="login-title">{t("panel.acceso.titulo")}</h1>
          <Why title={t("panel.acceso.clave")}>
            {conCuenta && <p>{t("panel.acceso.bajadaCuenta", { evento: eventName })}</p>}
            <p>{t(conCuenta ? "panel.acceso.ayudaCuenta" : "panel.acceso.ayuda")}</p>
          </Why>
        </div>
      </div>
    </Scene>
  );
}
