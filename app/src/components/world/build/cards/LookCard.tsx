"use client";
// "Tu isla": tu logo, el mundo, el color y la bandera. No hay nada que explicar: cada toque cambia la isla en el momento, y así la
// ven también en la página del evento, en la credencial y en la pantalla de ese día.
import { useT } from "@/i18n/client.tsx";
import { FlatMap } from "@/world/FlatMap.tsx";
import { Icon } from "@/world/icons.tsx";
import { ACCENT_IDS, EMBLEM_IDS, THEME_IDS, type WorldLook, type WorldPlan } from "@/world/types.ts";
import type { BuildAction } from "../state.ts";
import { Card } from "./Card.tsx";
import { LogoUpload } from "./LogoUpload.tsx";

interface LookCardProps {
  plan: WorldPlan;
  /** El logo que se subió, aunque la bandera lleve ahora un dibujo. */
  logo: string | null;
  dispatch(action: BuildAction): void;
}

export function LookCard({ plan, logo, dispatch }: LookCardProps) {
  const t = useT();
  const { look, places } = plan;
  const change = (part: Partial<WorldLook>) => dispatch({ type: "setLook", look: part });
  return (
    <Card icon="palette" title={t("mundo.armar.tuIsla")} onClose={() => dispatch({ type: "closeCard" })}>
      <fieldset className="build-choice build-flags flat" data-accent={look.accent}>
        <legend className="oculto-visual">{t("mundo.armar.look.bandera")}</legend>
        {/* La isla se tiñe del color del logo, si tiene uno. Después se puede elegir otro. */}
        <LogoUpload isChange={logo !== null} onLogo={({ logoUrl, accent }) => change({ logoUrl, accent: accent ?? look.accent })} />
        {logo && (
          <label title={t("mundo.armar.look.logo")}>
            <input
              type="radio"
              name="build-flag"
              aria-label={t("mundo.armar.look.logo")}
              checked={look.logoUrl !== null}
              onChange={() => change({ logoUrl: logo })}
            />
            <img src={logo} alt="" />
          </label>
        )}
        {EMBLEM_IDS.map((emblem) => (
          <label key={emblem} title={t(`mundo.bandera.${emblem}`)}>
            <input
              type="radio"
              name="build-flag"
              aria-label={t(`mundo.bandera.${emblem}`)}
              checked={look.logoUrl === null && look.emblem === emblem}
              onChange={() => change({ emblem, logoUrl: null })}
            />
            <Icon name={emblem} />
          </label>
        ))}
      </fieldset>

      <fieldset className="build-choice build-colors">
        <legend className="oculto-visual">{t("mundo.armar.look.color")}</legend>
        {ACCENT_IDS.map((accent) => (
          // "flat" trae los colores del evento (world.css): el mismo naranja que el techo de la puerta.
          <label key={accent} className="flat" data-accent={accent} title={t(`mundo.color.${accent}`)}>
            <input
              type="radio"
              name="build-accent"
              aria-label={t(`mundo.color.${accent}`)}
              checked={look.accent === accent}
              onChange={() => change({ accent })}
            />
            <span />
          </label>
        ))}
      </fieldset>

      <fieldset className="build-choice build-worlds">
        <legend className="oculto-visual">{t("mundo.armar.look.mundo")}</legend>
        {THEME_IDS.map((theme) => (
          <label key={theme}>
            <input type="radio" name="build-theme" checked={look.theme === theme} onChange={() => change({ theme })} />
            <span className="build-world-picture">
              <FlatMap mini cover light="day" look={{ ...look, theme }} places={places} />
            </span>
            {t(`mundo.tema.${theme}`)}
          </label>
        ))}
      </fieldset>
    </Card>
  );
}
