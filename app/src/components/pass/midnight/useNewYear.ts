// La medianoche de este evento en el celular: cuál es (la de verdad, o la de un ensayo), en qué momento va y la hora del servidor, que es la
// misma de la pared. Va de cambio en cambio con un temporizador, y a la red no le pregunta nada hasta que falta poco.
import { useCallback, useEffect, useMemo, useState } from "react";
import { currentNewYear, newYearOf, rehearsalOf, ServerClock, type EventTimes, type NewYear } from "@/lib/medianoche.ts";
import { stageAt, type Stage } from "./when.ts";

/** Desde cuánto antes se mide la hora, en milisegundos. */
const NEAR = 2 * 3600_000;

export interface NewYearNow {
  newYear: NewYear | null;
  stage: Stage;
  /** Cuántos segundos pasaron desde las doce, con decimales. Antes, negativo. */
  since(): number;
}

interface NewYearOptions extends EventTimes {
  /** Lo que pide la dirección (?ensayo=20), o null. */
  asked: string | null;
  /** La hora del servidor cuando armó la página: con ella se nota un celular con la hora muy corrida, sin preguntarle nada a la red. */
  now: number;
}

export function useNewYear({ startsAt, endsAt, timezone, asked, now: hint }: NewYearOptions): NewYearNow {
  const [clock] = useState(() => new ServerClock(hint));
  const real = useMemo(() => newYearOf({ startsAt, endsAt, timezone }), [startsAt, endsAt, timezone]);
  const [rehearsal, setRehearsal] = useState<NewYear | null>(null);
  const [now, setNow] = useState<{ newYear: NewYear | null; stage: Stage }>({ newYear: null, stage: "far" });
  const [isNear, setNear] = useState(asked !== null);
  const [isMeasured, setMeasured] = useState(false);

  useEffect(() => (isNear ? clock.start(() => setMeasured(true)) : undefined), [clock, isNear]);
  useEffect(() => {
    // Recién con la hora medida: si no, la cuenta saltaría
    if (asked !== null && isMeasured) setRehearsal(rehearsalOf(asked, { startsAt, endsAt, timezone }, clock.now()));
  }, [asked, isMeasured, startsAt, endsAt, timezone, clock]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      clearTimeout(timer);
      const at = clock.now();
      const newYear = currentNewYear(real, rehearsal, at);
      const { stage: guess, next } = stageAt(newYear, at);
      // Hasta medir la hora se pinta, que no se ve, y nada más: hay quien lleva el celular cinco minutos adelantado, y ahí ya serían las doce
      const stage = isMeasured || guess === "far" ? guess : "ready";
      setNow((before) => (before.newYear === newYear && before.stage === stage ? before : { newYear, stage }));
      const left = real ? real.at - NEAR - at : Infinity;
      if (left <= 0 && real && at < real.until) setNear(true);
      timer = setTimeout(look, left > 0 ? Math.min(next, left) : next);
    };
    look();
    // Escondida, los temporizadores se atrasan, y si el celular durmió también su reloj: al volver se lo despierta y se mira en el acto
    const back = () => {
      clock.wake();
      look();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [real, rehearsal, clock, isMeasured]);

  const at = now.newYear?.at ?? 0;
  // Es otra cuando se mide la hora: así, lo que se había contado con la del celular se cuenta de nuevo
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const since = useCallback(() => (clock.now() - at) / 1000, [clock, at, isMeasured]);
  return useMemo(() => ({ ...now, since }), [now, since]);
}
