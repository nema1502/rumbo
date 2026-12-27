"use client";
// Lo que le toca a esta persona, en dibujos: cada cosa en su pedacito de la isla, con el lugar donde se retira. Cuando la mesa la
// entrega, lleva su sello.
import { useEstadoCredencial } from "@/components/evento/CredencialAlDia.tsx";
import { placeOf } from "@/components/world/path/stops.ts";
import { useT } from "@/i18n/client.tsx";
import type { BenefitState } from "@/server/evento/credencial.ts";
import { BUILDINGS } from "@/world/flat/Buildings.tsx";
import { paintFor } from "@/world/flat/palette.ts";
import { blotch } from "@/world/flat/view.ts";
import { Icon } from "@/world/icons.tsx";
import type { PlaceId, WorldLook } from "@/world/types.ts";
import "@/world/world.css";
import { RecordLink } from "./RecordLink.tsx";

/** Lo que conviene saber antes de ir a buscarla. Que falta retirarla ya se ve: no tiene sello. */
const WORTH_SAYING: ReadonlySet<BenefitState> = new Set(["pagada", "sorteo", "ganado"]);

/** Un pedazo de la isla del evento, con un solo lugar encima. En órbita flota; con mar, tiene su espuma. */
function Islet({ id, look }: { id: PlaceId; look: WorldLook }) {
  const Building = BUILDINGS[id];
  const c = paintFor(look, "auto");
  return (
    <svg className="flat thing-islet" data-world={look.theme} data-accent={look.accent} viewBox="-62 -52 124 86" aria-hidden="true">
      {look.theme === "orbit" ? (
        <path d="M-50 8C-42 14-33 16-26 25-17 36 2 37 11 30 20 25 36 27 38 15Z" fill={c("shoreDark")} />
      ) : (
        <>
          <path d={blotch(-4, 7, 112, 46, 3)} fill={c("shallow")} />
          <path d={blotch(-4, 6, 104, 40, 3)} fill={c("foam")} />
        </>
      )}
      <path d={blotch(-4, 5, 98, 35, 3)} fill={c("shore")} />
      <path d={blotch(-4, 4, 89, 29, 3)} fill={c("ground")} />
      <path d={blotch(-6, 6, 50, 14, 7)} fill={c("groundLight")} />
      <Building c={c} emblem={look.emblem} open />
    </svg>
  );
}

export function MyThings({ look }: { look: WorldLook }) {
  const t = useT();
  const { benefits } = useEstadoCredencial();
  if (benefits.length === 0) return null;
  return (
    <ul className="things" aria-label={t("evento.credencial.beneficios")}>
      {benefits.map((benefit) => {
        const { id, name, state, redeemed, station } = benefit;
        const says = t(`evento.beneficio.${state}`);
        const where = station?.trim();
        return (
          <li key={id}>
            <Islet id={placeOf(benefit) ?? "booths"} look={look} />
            {redeemed && (
              <span className="thing-stamp">
                <Icon name="check" />
                <span className="oculto-visual">{says}</span>
              </span>
            )}
            <strong data-dato>{name}</strong>
            {redeemed && benefit.txUrl && <RecordLink url={benefit.txUrl} label={name} />}
            {!redeemed && WORTH_SAYING.has(state) && <b>{says}</b>}
            {!redeemed && where && <span data-dato>{where}</span>}
          </li>
        );
      })}
    </ul>
  );
}
