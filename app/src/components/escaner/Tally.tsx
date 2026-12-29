"use client";
// El número grande del puesto: cuántas personas hay adentro, cuántas cosas entregó la mesa o cuántas visitas tuvo el stand. Está en
// el mismo lugar con la cámara y con cada veredicto, así quien atiende lo ve subir.
import type { CSSProperties } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { emWidth } from "@/lib/em-width.ts";
import type { StationCount } from "@/lib/escaner-conteo.ts";

export function Tally({ count: { kind, value } }: { count: StationCount }) {
  const t = useT();
  const figures = formatAmount(useLang(), value);
  // Las cifras de scan.css son tabulares: todas ocupan lo de un 2, también el 1.
  const wide = emWidth(figures.replace(/\d/g, "2"));
  return (
    <p className="esc-cuenta" style={{ "--wide": wide } as CSSProperties}>
      <b data-dato>{figures}</b> <span>{t(`escaner.cuenta.${kind}${value === 1 ? "1" : ""}`)}</span>
    </p>
  );
}
