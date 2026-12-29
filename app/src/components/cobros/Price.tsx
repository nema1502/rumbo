"use client";
// Un monto, tan grande como entre en su lugar. Cuando cambia, ruedan las cifras que cambiaron.
import type { CSSProperties } from "react";
import { Rolling } from "@/components/scene/Big.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { emWidth } from "@/lib/em-width.ts";
import { price, spokenMoney } from "./words.ts";
import "./booth/booth.css";

export function Price({ cents, className = "" }: { cents: number; className?: string }) {
  const t = useT();
  const lang = useLang();
  const text = price(lang, cents);
  return (
    <strong className={`price ${className}`} data-dato style={{ "--wide": emWidth(text) } as CSSProperties}>
      <span className="oculto-visual">{spokenMoney(t, lang, cents)}</span>
      <Rolling text={text} />
    </strong>
  );
}
