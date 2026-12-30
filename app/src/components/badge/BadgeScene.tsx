// La página pública de una insignia (/insignia/<contrato>/<número>), para mandársela a cualquiera: quien la abre no conoce Rumbo. Dice a
// qué evento fue, qué día y en qué lugar llegó, y que esto lo da la puerta. Nunca quién es: eso lo cuenta quien la manda.
import type { CSSProperties } from "react";
import { Scene } from "@/components/scene/Scene.tsx";
import type { T } from "@/i18n/index.ts";
import "./badge.css";
import { ARO, BOX, TIP_COLOR, draw } from "../marca/aro.ts";
import { Coin } from "./Coin.tsx";
import { medalLabel, type BadgeFace } from "./face.ts";
import { DeepMedal, MedalBack } from "./Medal.tsx";
import { skyStyle } from "./sky.ts";

/** Lo grabado en el revés: la marca, y cuándo entró. Se ve al hacerla girar. */
function Engraving({ day, time }: Pick<BadgeSceneProps, "day" | "time">) {
  const mark = draw(ARO);
  return (
    <div className="badge-engraving">
      <svg viewBox={`0 0 ${BOX} ${BOX}`} aria-hidden="true">
        <path d={mark.ink} fill="currentColor" />
        <path d={mark.tip} fill={TIP_COLOR} />
      </svg>
      {day && <b data-dato>{day}</b>}
      {time && <b data-dato>{time}</b>}
    </div>
  );
}

/** Con más letras que estas, el nombre del evento va más chico. */
const LONG_NAME = 26;

export interface BadgeSceneProps {
  t: T;
  face: BadgeFace;
  /** Null si es de un evento del que no se dice nada. */
  event: { name: string; path: string } | null;
  /** El día en que entró y a qué hora, ya escritos. Null si no se dicen. */
  day: string | null;
  time: string | null;
  checkUrl: string;
  /** En un evento de muestra la puerta la abre cualquiera, y la página lo dice. */
  isSample?: boolean;
}

export function BadgeScene({ t, face, event, day, time, checkUrl, isSample = false }: BadgeSceneProps) {
  const { look, back, number } = face;
  const action = (
    <>
      <a className="boton boton-primario" href={checkUrl} target="_blank" rel="noopener noreferrer">
        {t("insignia.pagina.comprobar")}
      </a>
      <p className="badge-foot">
        {event && <a href={event.path}>{t("insignia.pagina.evento")}</a>}
        <span>{t("insignia.pagina.red")}</span>
      </p>
    </>
  );
  // El cielo es el de la hora en que entró, y es hondo a toda hora: se escribe en crema con cualquier tema
  return (
    <div className="badge-frame" style={skyStyle(back) as CSSProperties}>
      <Scene tone="night" look={look} sky={back[0]} className="badge-page" menu action={action}>
        <header>
          <h1 data-long={event && event.name.length > LONG_NAME ? "" : undefined}>
            {event ? (
              <>
                <small>{t("insignia.pagina.titulo")}</small> <span data-dato>{event.name}</span>
              </>
            ) : (
              t("insignia.pagina.sinEvento")
            )}
          </h1>
          {day && (
            <p className="badge-facts">
              <span data-dato>{day}</span>
              {number !== null && (
                <span>
                  {t("insignia.pagina.llegada")} <b data-dato>{number}</b>
                </span>
              )}
            </p>
          )}
        </header>
        <div className="badge-hang">
          <i className="badge-sky" />
          <Coin
            spins
            front={<DeepMedal {...face} />}
            label={medalLabel(t, number)}
            back={
              <>
                <MedalBack look={look} />
                <Engraving day={day} time={time} />
              </>
            }
          />
        </div>
        <p className="badge-proof">{t(isSample ? "insignia.pagina.muestra" : "insignia.pagina.puerta")}</p>
      </Scene>
    </div>
  );
}
