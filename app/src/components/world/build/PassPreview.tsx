"use client";
// La credencial de muestra: lo que va a tener en la mano quien asista, con el color, la bandera y la isla del evento. Es un
// objeto y no una lista: lo que trae va en dibujos, y con todas las letras para quien usa un lector de pantalla.
import { useLang, useT } from "@/i18n/client.tsx";
import { FlatMap } from "@/world/FlatMap.tsx";
import { Icon } from "@/world/icons.tsx";
import { placeIcon } from "@/world/places.ts";
import type { WorldPlan } from "@/world/types.ts";
import { LookFlag, QrCode } from "./LookButton.tsx";
import { attendeeName, passLines } from "./pass.ts";
import type { QrDrawing } from "./sample-qr.ts";
import { clock, dayOf, shortDay, timeOf } from "./when.ts";

/** Las marcas del aro, como las de la brújula: una de cada seis es más larga. */
const TICKS = Array.from({ length: 60 }, (_, i) => {
  const turn = (i * Math.PI) / 30;
  const [x, y] = [Math.sin(turn), -Math.cos(turn)];
  const inside = i % 5 === 0 ? 88 : 92;
  return `M${(x * inside).toFixed(1)} ${(y * inside).toFixed(1)}L${(x * 96).toFixed(1)} ${(y * 96).toFixed(1)}`;
}).join("");

export function PassPreview({ plan, qr }: { plan: WorldPlan; qr: QrDrawing }) {
  const t = useT();
  const lang = useLang();
  const { look, name, city, startsAtLocal, places } = plan;
  return (
    // La credencial es de noche hasta que la puerta la lee, esté como esté la isla. "flat" trae los colores del evento.
    <div className="build-pass-night" data-light="night">
      <article className="build-pass flat" data-accent={look.accent} data-world={look.theme}>
        <header>
          <LookFlag look={look} />
          <span>{attendeeName(lang, plan)}</span>
          <strong>{t("mundo.armar.pase.gratis")}</strong>
        </header>
        <div className="build-pass-dial">
          <svg viewBox="-104 -104 208 208" aria-hidden="true">
            <circle r="96" />
            <path className="build-pass-ticks" d={TICKS} />
            <path className="build-pass-point" d="M0-103 8-84 0-88-8-84Z" transform="rotate(35)" />
          </svg>
          <QrCode qr={qr} />
        </div>
        <h2 data-dato>{name}</h2>
        <p data-dato>{[shortDay(lang, dayOf(startsAtLocal)), clock(lang, timeOf(startsAtLocal)), city].filter(Boolean).join(", ")}</p>
        <ul aria-label={t("mundo.armar.pase.trae")}>
          {passLines(t, lang, plan).map(({ place, text }) => (
            <li key={place} title={text}>
              <Icon name={placeIcon(place, look.theme)} />
              <span className="oculto-visual">{text}</span>
            </li>
          ))}
        </ul>
        <div className="build-pass-island">
          <FlatMap look={look} places={places} light="night" />
        </div>
      </article>
    </div>
  );
}
