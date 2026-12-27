"use client";
// El auspicio, sin vueltas: cuánto puso, cuánto pagó por la gente que vino y cuánto vuelve. Es plata de prueba, y lo dice.
import { useLang, useT } from "@/i18n/client.tsx";
import { formatDollars } from "@/world/money.ts";
import type { WorldSponsor } from "@/world/types.ts";
import { SideCard } from "./SideCard.tsx";

export function SponsorCard({ sponsor, ...fold }: { sponsor: WorldSponsor; isOpen: boolean; onToggle(): void }) {
  const t = useT();
  const lang = useLang();
  const { deposited, paid, returned, closed } = sponsor;
  const money = (amount: number) => formatDollars(lang, amount);
  const title = t("mundo.vivo.auspicio");
  return (
    <SideCard className="live-sponsor" icon="fountain" title={title} brief={money(paid)} {...fold}>
      <h2>
        {title} <em>{t("mundo.vivo.auspicio.prueba")}</em>
      </h2>
      <span className="live-bar" aria-hidden="true">
        <i style={{ width: `${deposited > 0 ? (paid / deposited) * 100 : 0}%` }} />
      </span>
      <dl>
        <div>
          <dt>{t("mundo.vivo.auspicio.puso")}</dt>
          <dd>{money(deposited)}</dd>
        </div>
        <div className="live-paid">
          <dt>{t("mundo.vivo.auspicio.pago")}</dt>
          <dd>{money(paid)}</dd>
        </div>
        <div>
          <dt>{t(closed ? "mundo.vivo.auspicio.volvio" : "mundo.vivo.auspicio.vuelve")}</dt>
          <dd>{money(returned)}</dd>
        </div>
      </dl>
    </SideCard>
  );
}
