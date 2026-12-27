"use client";
// Cómo terminó: cuánta gente vino, cuánto pagó quien auspició por ella y quién ganó. Es la foto que se saca al final, así que va
// solo lo que pasó: en un evento sin sorteo no se habla del sorteo. También cierra "El día otra vez" de uno que sigue andando.
import type { ReactNode } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { winners } from "@/lib/voto/resultado.ts";
import { Icon, type IconName } from "@/world/icons.tsx";
import { formatDollars } from "@/world/money.ts";
import type { WorldState } from "@/world/types.ts";
import { EventName } from "./EnteredCount.tsx";

export function Ending({ name, world }: { name: string; world: WorldState }) {
  const t = useT();
  const lang = useLang();
  const { entered, registered, sponsor, vote, raffle, ended } = world;
  const count = (n: number) => formatAmount(lang, n);
  const came = entered === 1 ? "mundo.vivo.vino" : "mundo.vivo.vinieron";
  const best = winners(vote?.results ?? []);
  return (
    <section className="live-main live-ending" data-panel>
      <EventName name={name} />
      <p className="live-total">
        <strong>{count(entered)}</strong>{" "}
        <span>
          {t(ended ? came : "mundo.vivo.adentro")} <small>{t("mundo.vivo.de", { n: count(registered) })}</small>
        </span>
      </p>
      <p className="oculto-visual" role="status">
        {t(ended ? "mundo.vivo.cinta.ended" : "mundo.vivo.cinta.adentro", { n: count(entered), total: count(registered) })}
      </p>
      <ul>
        {sponsor && sponsor.paid > 0 && (
          <Fact icon="fountain" what={t("mundo.vivo.final.auspicio")}>
            {formatDollars(lang, sponsor.paid)}
          </Fact>
        )}
        {best.length > 0 && (
          <Fact icon="star" what={t(best.length > 1 ? "mundo.vivo.final.empate" : "mundo.vivo.final.gano")}>
            {best.map(({ label }) => label).join(", ")}
          </Fact>
        )}
        {raffle?.winner != null && (
          <Fact icon="raffle" what={t("mundo.vivo.final.premio")}>
            {t("mundo.vivo.credencial")} {raffle.winner}
          </Fact>
        )}
      </ul>
    </section>
  );
}

function Fact({ icon, what, children }: { icon: IconName; what: string; children: ReactNode }) {
  return (
    <li>
      <Icon name={icon} />
      <span>
        <b data-dato>{children}</b> {what}
      </span>
    </li>
  );
}
