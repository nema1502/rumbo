"use client";
// Lo que ya se entregó, una línea por mesa (rows.ts).
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { Icon } from "@/world/icons.tsx";
import { MAX_ROWS, type LiveRow } from "./rows.ts";

export function HandedOut({ rows }: { rows: readonly LiveRow[] }) {
  const t = useT();
  const lang = useLang();
  if (rows.length === 0) return null;
  const more = rows.length - MAX_ROWS;
  return (
    <section className="live-card live-handed" aria-label={t("mundo.vivo.entregas")}>
      <ul>
        {rows.slice(0, MAX_ROWS).map(({ id, icon, label, count }) => (
          <li key={id}>
            <Icon name={icon} />
            <span>{label}</span> <b>{formatAmount(lang, count)}</b>
          </li>
        ))}
      </ul>
      {more > 0 && <p className="live-note">{t("mundo.vivo.mas", { n: more })}</p>}
    </section>
  );
}
