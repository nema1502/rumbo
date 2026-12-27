"use client";
// El número grande del puesto: cuántas personas hay adentro, cuántas cosas entregó la mesa o cuántas visitas tuvo el stand. Está en
// el mismo lugar con la cámara y con cada veredicto, así quien atiende lo ve subir.
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import type { StationCount } from "@/lib/escaner-conteo.ts";

export function Tally({ count: { kind, value } }: { count: StationCount }) {
  const t = useT();
  const lang = useLang();
  return (
    <p className="esc-cuenta">
      <b data-dato>{formatAmount(lang, value)}</b> <span>{t(`escaner.cuenta.${kind}${value === 1 ? "1" : ""}`)}</span>
    </p>
  );
}
