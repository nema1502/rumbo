"use client";
// Lo que se entregó y no tiene un lugar en la isla (rows.ts). Casi siempre no hay nada, y no se ve.
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { Served } from "@/world/tables.ts";
import { MAX_ROWS, withoutTable } from "./rows.ts";

export function HandedOut({ served }: { served: readonly Served[] }) {
  const t = useT();
  const lang = useLang();
  const rows = withoutTable(served);
  if (rows.length === 0) return null;
  const more = rows.length - MAX_ROWS;
  return (
    <section className="live-card live-handed" aria-label={t("mundo.vivo.entregas")} data-panel>
      <ul>
        {rows.slice(0, MAX_ROWS).map(({ id, name, delivered }) => (
          <li key={id}>
            <span data-dato>{name}</span> <b>{formatAmount(lang, delivered)}</b>
          </li>
        ))}
      </ul>
      {more > 0 && <p>{t("mundo.vivo.mas", { n: more })}</p>}
    </section>
  );
}
