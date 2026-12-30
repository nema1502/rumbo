// La medianoche de fin de año en la pared: en qué momento va, y cuándo cambia. Va de cambio en cambio con un temporizador, así que
// en un evento que no cruza el año no corre nada: ni un reloj, ni un pedido.
import { useCallback, useEffect, useMemo, useState } from "react";
import { mantenerPantalla } from "@/lib/escaner-dispositivo.ts";
import { currentNewYear, midnightAt, newYearOf, rehearsalOf, ServerClock, type EventTimes, type Midnight, type NewYear, type Phase } from "@/lib/medianoche.ts";
import type { MidnightNotice } from "@/world/types.ts";

/** Lo que la pantalla necesita, además de lo que le pasa a la isla. */
export interface MidnightNow extends MidnightNotice {
  /** El número que toca: 10, 9, 8. */
  count: number;
  /** Se dice que es un ensayo. */
  isRehearsal: boolean;
}

/** Del último minuto a los fuegos: la pantalla entera es de la medianoche, y todo lo demás se corre. */
export const isMoment = (phase: Phase): boolean => phase === "lastMinute" || phase === "lastTen" || phase === "dark" || phase === "fireworks";

/** Un momento, y de qué medianoche es. */
interface Look {
  newYear: NewYear | null;
  moment: Midnight;
}

const NOTHING: Look = { newYear: null, moment: midnightAt(null, 0) };

const isSame = (a: Look, b: Look): boolean =>
  a.newYear === b.newYear && a.moment.phase === b.moment.phase && a.moment.count === b.moment.count;

/** Mira con `look`, y de nuevo cada vez que cambia lo que hay que mostrar. Con `isOn` falso no mira nada. */
function useLook(look: () => Look, isOn: boolean, tick?: number): Look {
  const [now, setNow] = useState(NOTHING);
  useEffect(() => {
    if (!isOn) return setNow(NOTHING);
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      clearTimeout(timer);
      const next = look();
      setNow((before) => (isSame(before, next) ? before : next));
      timer = setTimeout(update, next.moment.next);
    };
    update();
    // Escondida, los temporizadores se atrasan: al volver se mira en el acto.
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [look, isOn, tick]);
  return now;
}

/** Listo para la pantalla, o null si no hay nada que mostrar. Mientras no cambie de momento, `since` es la misma función. */
function shown({ newYear, moment: { phase, count } }: Look, since: () => number): MidnightNow | null {
  if (!newYear || phase === "far") return null;
  return { phase, count, year: newYear.year, isRehearsal: newYear.isRehearsal, since };
}

interface MidnightOptions {
  event: EventTimes;
  /** La hora del servidor cuando armó la página: vale hasta que se la mide. */
  generatedAt: string;
  /** Lo que pide la dirección (?ensayo=20), o null. */
  asked: string | null;
  /** La isla ya se ve: un ensayo arranca recién ahí. */
  isReady: boolean;
}

/** La de verdad, o el ensayo que pidió la dirección. */
export function useMidnight({ event, generatedAt, asked, isReady }: MidnightOptions): MidnightNow | null {
  const { startsAt, endsAt, timezone } = event;
  const real = useMemo(() => newYearOf({ startsAt, endsAt, timezone }), [startsAt, endsAt, timezone]);
  const [clock] = useState(() => new ServerClock(Date.parse(generatedAt)));
  /** Cuántas veces se midió la hora. */
  const [measures, setMeasures] = useState(0);
  const isMeasured = measures > 0;
  const [rehearsal, setRehearsal] = useState<NewYear | null>(null);
  const isOn = real !== null || asked !== null;

  useEffect(() => (isOn ? clock.start(() => setMeasures((times) => times + 1)) : undefined), [clock, isOn]);
  useEffect(() => {
    if (asked !== null && isMeasured && isReady) setRehearsal(rehearsalOf(asked, { startsAt, endsAt, timezone }, clock.now()));
  }, [asked, isMeasured, isReady, startsAt, endsAt, timezone, clock]);

  const look = useCallback((): Look => {
    const now = clock.now();
    const newYear = currentNewYear(real, rehearsal, now);
    return { newYear, moment: midnightAt(newYear, now) };
  }, [real, rehearsal, clock]);
  // Cada vez que se mide la hora se vuelve a mirar: el temporizador estaba puesto con la de antes.
  const now = useLook(look, isOn, measures);

  // En una fiesta nadie toca la computadora del proyector por horas: sin esto, su pantalla se apaga sola antes de las doce.
  const isAwaited = now.newYear !== null && (now.moment.since < 0 || now.moment.phase !== "far");
  useEffect(() => (isAwaited ? mantenerPantalla() : undefined), [isAwaited]);

  const at = now.newYear?.at ?? 0;
  const since = useCallback(() => (clock.now() - at) / 1000, [clock, at]);
  return shown(now, since);
}

interface ReplayedMidnightOptions {
  event: EventTimes;
  /** Cuántos segundos pasaron desde las doce de ese día, en este instante. Null si todavía no llegaron. */
  since(): number | null;
  /** El segundo que se está mirando: cada vez que cambia, se vuelve a mirar. */
  second: number;
}

/** La del día repetido. */
export function useReplayedMidnight({ event, since, second }: ReplayedMidnightOptions): MidnightNow | null {
  const { startsAt, endsAt, timezone } = event;
  // La noche dorada queda hasta el final: es la última imagen del día.
  const newYear = useMemo(() => {
    const real = newYearOf({ startsAt, endsAt, timezone });
    return real && { ...real, at: 0, until: Infinity };
  }, [startsAt, endsAt, timezone]);
  const look = useCallback((): Look => {
    const seconds = since();
    return seconds === null ? NOTHING : { newYear, moment: midnightAt(newYear, seconds * 1000) };
  }, [newYear, since]);
  const now = useLook(look, newYear !== null, second);
  const sinceNow = useCallback(() => since() ?? -Infinity, [since]);
  return shown(now, sinceNow);
}
