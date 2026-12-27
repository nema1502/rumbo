"use client";
// El auspicio, sin vueltas: cuánto puso, cuánto pagó por la gente que vino y cuánto vuelve. Es plata de prueba, y lo dice.
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { WorldSponsor } from "@/world/types.ts";
import { formatDollars } from "./format.ts";

export function SponsorCard({ sponsor, entered }: { sponsor: WorldSponsor; entered: number }) {
  const t = useT();
  const lang = useLang();
  const { perPerson, deposited, paid, returned, counted, closed } = sponsor;
  const money = (amount: number) => formatDollars(lang, amount);
  return (
    <section className="live-card live-sponsor" aria-labelledby="live-sponsor">
      <h2 id="live-sponsor">{t("mundo.vivo.auspicio")}</h2>
      <p>{perPerson === 1 ? t("mundo.vivo.auspicio.paga1") : t("mundo.vivo.auspicio.paga", { monto: money(perPerson) })}</p>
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
      <p className="live-counted">
        {entered > 0 && t("mundo.vivo.auspicio.contadas", { n: formatAmount(lang, counted), total: formatAmount(lang, entered) })}{" "}
        {t("mundo.vivo.auspicio.cuenta")}
      </p>
      <p className="live-note">{t("mundo.vivo.auspicio.prueba")}</p>
    </section>
  );
}
