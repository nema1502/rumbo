"use client";
// Lo que va a ver quien asiste, mientras se arma: su credencial con el color y la bandera del evento, y lo que trae. Cambia
// sola con cada toque, y así se ve para qué sirve cada lugar.
import { useLang, useT } from "@/i18n/client.tsx";
import { hasPlace } from "@/world/credentials.ts";
import { Icon } from "@/world/icons.tsx";
import type { WorldPlan } from "@/world/types.ts";
import { LookFlag } from "./LookButton.tsx";
import { attendeeName, crewSentence, passLines } from "./pass.ts";
import type { QrDrawing } from "./sample-qr.ts";
import { clock, dayOf, shortDay, timeOf } from "./when.ts";

interface PassPreviewProps {
  plan: WorldPlan;
  qr: QrDrawing;
  /** Si dice arriba qué es. En la ventana del celular ya lo dice el título. */
  isTitled?: boolean;
}

export function PassPreview({ plan, qr, isTitled = false }: PassPreviewProps) {
  const t = useT();
  const lang = useLang();
  const { look, name, city, startsAtLocal } = plan;
  const crew = crewSentence(t, lang, plan);
  return (
    // "flat" trae los colores del evento, de día y de noche (world.css).
    <div className="build-pass flat" data-accent={look.accent}>
      {isTitled && <h2>{t("mundo.armar.pase.titulo")}</h2>}
      <div className="build-pass-head">
        <svg className="build-pass-qr" viewBox={`0 0 ${qr.size} ${qr.size}`} aria-hidden="true" shapeRendering="crispEdges">
          <path d={qr.path} />
        </svg>
        <div>
          <p className="build-pass-name">{name}</p>
          <p>{[shortDay(lang, dayOf(startsAtLocal)), clock(lang, timeOf(startsAtLocal)), city].filter(Boolean).join(". ")}</p>
        </div>
        <LookFlag look={look} />
      </div>
      <p className="build-pass-kind">
        <strong>{attendeeName(lang, plan)}</strong>
        <span>{t("mundo.armar.pase.gratis")}</span>
      </p>
      <ul>
        {passLines(t, lang, plan).map(({ place, text }) => (
          // Con el texto en la clave, la línea que cambia se dibuja de nuevo y cae: se nota qué cambió.
          <li key={`${place} ${text}`}>
            <Icon name={place} />
            {text}
          </li>
        ))}
      </ul>
      {hasPlace(plan, "fountain") && (
        <p className="build-tip">
          <Icon name="coin" />
          <span>{t("mundo.armar.pase.auspicio")}</span>
        </p>
      )}
      {crew && <p className="build-pass-crew">{crew}</p>}
    </div>
  );
}
