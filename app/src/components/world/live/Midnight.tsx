"use client";
// Lo que la página pone sobre la isla en la medianoche de fin de año: el reloj chico, la cuenta, el instante a oscuras y cuánta
// gente llegó junta. Los fuegos, el año y el saludo los pone la isla (World.tsx).
import { useState, type CSSProperties } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { countText } from "@/lib/medianoche.ts";
import type { MidnightNow } from "./useMidnight.ts";
import "./midnight.css";

/** Faltan diez minutos: cuánto queda, al lado de la hora. */
export function SmallClock({ count }: { count: number }) {
  const t = useT();
  return (
    <span className="live-chip mid-clock" role="timer" aria-label={t("mundo.anio.falta", { tiempo: countText(count) })}>
      {countText(count)}
    </span>
  );
}

/** Un ensayo se nota, para que nadie crea que ya son las doce. */
export function RehearsalTag() {
  const t = useT();
  return <p className="mid-rehearsal">{t("mundo.anio.ensayo")}</p>;
}

interface MidnightLayerProps {
  midnight: MidnightNow;
  /** Cuántas personas entraron. */
  entered: number;
}

/** Del último minuto a los fuegos. */
export function MidnightLayer({ midnight, entered }: MidnightLayerProps) {
  const { phase, count, year } = midnight;
  const t = useT();
  const isCounting = phase === "lastMinute" || phase === "lastTen";
  return (
    <>
      {phase !== "fireworks" && <div className="mid-dusk" style={{ "--mid-left": count } as CSSProperties} />}
      {isCounting && <Count key={count} midnight={midnight} />}
      {phase === "fireworks" && <Together since={midnight.since} entered={entered} />}
      <p className="oculto-visual" role="status">
        {phase === "fireworks" ? t("mundo.anio.dicho", { anio: year }) : t("mundo.anio.empieza", { anio: year })}
      </p>
    </>
  );
}

/** Un número. Es otro elemento cada segundo: así su golpe empieza de nuevo. */
function Count({ midnight: { phase, count, since } }: { midnight: MidnightNow }) {
  // Se puede abrir la pantalla en el medio de un segundo: el número entra donde iría.
  const [late] = useState(() => Math.max(0, since() + count));
  return (
    <p className="mid-count" data-phase={phase} data-digits={String(count).length} aria-hidden="true" style={{ "--late": `${-late}s` } as CSSProperties}>
      <span>{count}</span>
    </p>
  );
}

/** Cuántas personas recibieron el año juntas. Sin nadie adentro no se dice nada. */
function Together({ since, entered }: { since(): number; entered: number }) {
  const t = useT();
  const lang = useLang();
  const [late] = useState(since);
  if (entered === 0) return null;
  const [before = "", after = ""] = t(entered === 1 ? "mundo.anio.llego" : "mundo.anio.llegamos", { n: "|" }).split("|");
  return (
    <p className="mid-together" style={{ "--late": `${-Math.max(0, late)}s` } as CSSProperties}>
      {before}
      <strong>{formatAmount(lang, entered)}</strong>
      {after}
    </p>
  );
}
