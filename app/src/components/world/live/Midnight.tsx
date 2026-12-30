"use client";
// Lo que la página pone sobre la isla en la medianoche de fin de año: el reloj chico, la cuenta, las bandas del cine, el instante a
// oscuras y cuánta gente llegó junta. Los fuegos, el año y el saludo los pone la isla (World.tsx).
import { useState, type CSSProperties } from "react";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatAmount } from "@/i18n/index.ts";
import { countText } from "@/lib/medianoche.ts";
import { useInStep } from "./useInStep.ts";
import type { MidnightNow } from "./useMidnight.ts";
import "./midnight.css";

/** Faltan diez minutos: cuánto queda, al lado de la hora, y qué hay que tener en la mano a las doce. */
export function SmallClock({ count }: { count: number }) {
  const t = useT();
  return (
    <>
      <span className="live-chip mid-clock" role="timer" aria-label={t("mundo.anio.falta", { tiempo: countText(count) })}>
        {countText(count)}
      </span>{" "}
      <span className="mid-ready">{t("mundo.anio.credencial")}</span>
    </>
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

/** Hasta cuándo se pide que apaguen la luz, en segundos para las doce: después, el que lee ya lo hizo. */
const ASKS_UNTIL = 50;

/** Del último minuto a los fuegos. */
export function MidnightLayer({ midnight, entered }: MidnightLayerProps) {
  const { phase, count, year, since } = midnight;
  const t = useT();
  const isCounting = phase === "lastMinute" || phase === "lastTen";
  // Sin nadie adentro la cámara no baja a la plaza: la cuenta queda adelante de la isla.
  const isAlone = entered === 0 || undefined;
  return (
    <>
      {!isAlone && <Bands key={phase} since={since} />}
      {phase !== "fireworks" && <div className="mid-dusk" data-alone={isAlone} style={{ "--mid-left": count } as CSSProperties} />}
      {phase === "lastMinute" && <DrawnAhead left={count} />}
      {isCounting && <Count key={count} midnight={midnight} isAlone={isAlone} />}
      {phase === "lastMinute" && count > ASKS_UNTIL && <LightsOff since={since} />}
      {phase === "fireworks" && <Together since={since} entered={entered} />}
      <p className="oculto-visual" role="status">
        {phase === "fireworks" ? t("mundo.anio.dicho", { anio: year }) : t("mundo.anio.empieza", { anio: year })}
      </p>
    </>
  );
}

/** Un número. Es otro elemento cada segundo: así su golpe empieza de nuevo. */
function Count({ midnight: { phase, count, since }, isAlone }: { midnight: MidnightNow; isAlone: true | undefined }) {
  // Se puede abrir la pantalla en el medio de un segundo: el número entra donde iría.
  const [late] = useState(() => Math.max(0, since() + count));
  const style = { "--late": `${-late}s`, "--left": count } as CSSProperties;
  return (
    <p className="mid-count" data-phase={phase} data-digits={String(count).length} data-alone={isAlone} aria-hidden="true" style={style}>
      <span>{count}</span>
    </p>
  );
}

/** Con cuántos segundos por delante se dibuja cada una: con la cámara todavía quieta, y no las dos a la vez. */
const AHEAD = [{ count: 10, from: 58 }, { count: 8, from: 55 }];

/**
 * El diez y el ocho de los últimos diez segundos, dibujados casi un minuto antes sin que se vean. La primera vez, la placa tarda casi dos
 * décimas en preparar una cifra que llena la pantalla, y la isla se trababa justo cuando se enciende el diez. Los demás salen con lo de estos dos.
 */
function DrawnAhead({ left }: { left: number }) {
  return AHEAD.filter(({ from }) => left <= from).map(({ count }) => {
    const style = { "--left": count, animation: "none", opacity: 0.004, willChange: "opacity" } as CSSProperties;
    return (
      <p key={count} className="mid-count mid-ahead" data-phase="lastTen" data-digits={String(count).length} aria-hidden="true" style={style}>
        <span data-count={count} />
      </p>
    );
  });
}

/**
 * Las dos bandas negras: se cierran cuando se mira a la gente y se abren cuando se mira el cielo. Las mueve la hoja de estilos con una
 * sola animación que dura toda la medianoche, y acá se le dice por dónde va.
 */
function Bands({ since }: { since(): number }) {
  const { element, start } = useInStep<HTMLDivElement>(since);
  return (
    <div className="mid-bands" ref={element} aria-hidden="true" style={{ "--since": `${start}s` } as CSSProperties}>
      <i />
      <i />
    </div>
  );
}

/** Empieza el último minuto: desde acá, la única luz de la sala es la pared. */
function LightsOff({ since }: { since(): number }) {
  const t = useT();
  const [late] = useState(() => Math.max(0, since() + 60));
  return (
    <p className="mid-lights" style={{ "--late": `${-late}s` } as CSSProperties}>
      {t("mundo.anio.luz")}
    </p>
  );
}

/** Cuántas personas recibieron el año juntas. Sin nadie adentro no se dice nada. */
function Together({ since, entered }: { since(): number; entered: number }) {
  const t = useT();
  const lang = useLang();
  const { element, start } = useInStep<HTMLParagraphElement>(since);
  if (entered === 0) return null;
  const [before = "", after = ""] = t(entered === 1 ? "mundo.anio.llego" : "mundo.anio.llegamos", { n: "|" }).split("|");
  return (
    <p className="mid-together" ref={element} style={{ "--late": `${-Math.max(0, start)}s` } as CSSProperties}>
      {before}
      <strong>{formatAmount(lang, entered)}</strong>
      {after}
    </p>
  );
}
