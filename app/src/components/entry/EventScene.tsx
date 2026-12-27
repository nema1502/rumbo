// La página de un evento es su isla, de borde a borde, con su gente y la luz de la hora. Encima, el nombre, cuándo y dónde, y un solo
// botón. Lo demás sigue al deslizar (EventMore.tsx).
import type { ReactNode } from "react";
import { BigName } from "@/components/aura/BigName.tsx";
import { Scene, type SceneTone } from "@/components/aura/Scene.tsx";
import type { T } from "@/i18n/index.ts";
import type { WorldLook } from "@/world/types.ts";
import "./entry.css";

export interface EventHeadline {
  name: string;
  /** "Sábado, 2 de enero, 09:00", o que está pasando ahora. */
  when: string;
  where: string;
}

interface EventSceneProps {
  tone: SceneTone;
  look: WorldLook;
  headline: EventHeadline;
  isle: ReactNode;
  /** El botón, con su precio pegado encima. Sin botón (la inscripción no es acá), una línea que lo dice. */
  action: ReactNode;
}

/** El nombre del evento, cuándo y dónde: lo mismo en cualquier evento y en el de muestra. */
export function Headline({ name, when, where, most = 88 }: EventHeadline & { most?: number }) {
  return (
    <header className="event-head llegan">
      <BigName height={most * 2} most={most}>
        {name}
      </BigName>
      <p className="event-when" data-dato>
        <strong>{when}</strong> <span>{where}</span>
      </p>
    </header>
  );
}

export function EventScene({ tone, look, headline, isle, action }: EventSceneProps) {
  return (
    <Scene className="event-scene" menu tone={tone} look={look} isle={isle} action={action}>
      <Headline {...headline} />
    </Scene>
  );
}

/** El precio, pegado al botón como la etiqueta de una feria: que inscribirse es gratis se ve antes de leer nada. Null: es gratis. */
export function PriceSticker({ t, amount }: { t: T; amount: string | null }) {
  if (amount === null) return <span className="price-sticker sello-cae">{t("pago.gratis")}</span>;
  return (
    <span className="price-sticker sello-cae">
      <b>{amount}</b> <small>{t("pago.usdcPrueba")}</small>
    </span>
  );
}
