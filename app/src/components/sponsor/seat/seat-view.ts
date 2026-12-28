// En qué está el lugar de quien auspicia un evento de verdad, decidido aparte de cómo se ve. Todo sale de lo que contestó el servidor
// (lib/sponsor/types.ts), así recargar en cualquier momento vuelve al mismo lugar.
import type { SponsorFailed, Doing } from "../../../lib/sponsor/desk.ts";
import type { DoorPhone, EventSponsorState } from "../../../lib/sponsor/types.ts";

/**
 *   deal     el trato, y el botón para poner la plata
 *   half     lo mismo, y este celular ya había empezado
 *   putting  la red la está guardando
 *   seat     la plata está puesta: cuánta gente contó, y los celulares de la puerta. También cuando ya cerró
 *   other    lo lleva otro celular: acá no se puede hacer nada
 *   late     el evento cerró sin que nadie la pusiera
 */
export type SeatScene = "deal" | "half" | "putting" | "seat" | "other" | "late";

interface SeatFacts {
  state: Pick<EventSponsorState, "phase" | "isMine">;
  doing: Doing;
  /** Ya se sabe si es de este celular. Antes de eso no se le dice a nadie que es de otro. */
  isKnown: boolean;
  /** Si pasó la hora hasta la que cuenta la puerta. */
  isOver: boolean;
}

export function sceneOf({ state: { phase, isMine }, doing, isKnown, isOver }: SeatFacts): SeatScene {
  if (phase === "open" || phase === "closed") return isMine || !isKnown ? "seat" : "other";
  if (doing) return "putting";
  if (isOver) return "late";
  if (phase === "invited") return "deal";
  return isMine || !isKnown ? "half" : "other";
}

/** Lo que hay para hacer en su lugar, una cosa por vez: autorizar un celular que pide contar, pedir lo que sobra, o mirar la página pública. */
export type SeatGesture = { kind: "phone"; phone: DoorPhone } | { kind: "close" } | { kind: "check" };

/** `notThat`: los que dijo que no eran. Siguen en la lista de abajo, y no se vuelven a preguntar. */
export function gestureOf({ phase, isMine, phones }: Pick<EventSponsorState, "phase" | "isMine" | "phones">, isOver: boolean, notThat: ReadonlySet<string>): SeatGesture {
  if (!isMine || phase === "closed") return { kind: "check" };
  if (isOver) return { kind: "close" };
  const phone = phones.find(({ key, status }) => status === "waiting" && !notThat.has(key));
  return phone ? { kind: "phone", phone } : { kind: "check" };
}

/**
 * Si el celular por el que se pregunta ahora apareció en lugar de otro (`before`) que nadie contestó: quien organiza lo sacó de la puerta
 * mientras se lo comparaba. El que se autorizó y el que no era siguen en la lista.
 */
export const isSwapped = (before: string | null, now: string, phones: ReadonlyArray<Pick<DoorPhone, "key">>): boolean => before !== null && before !== now && !phones.some(({ key }) => key === before);

const STEPS = ["account", "station", "deposit"] as const;

/** Las tres luces del aro mientras se guarda la plata: lo que ya está, lo que se está haciendo y lo que falta. Con las tres, se cierra. */
export function lightsOf(doing: Doing, hasLanded = false): Array<"on" | "next" | "off"> {
  const now = hasLanded ? STEPS.length : STEPS.indexOf(doing ?? "account");
  return STEPS.map((_, step) => (step < now ? "on" : step === now ? "next" : "off"));
}

/** Qué se le dice cuando algo no se pudo: la clave del texto, en i18n/auspicia.ts. */
export type SeatTrouble = "network" | "offline" | "busy" | "usdc" | "organizer" | "many" | "changed" | "early";

/** `isClosing`: se estaba pidiendo lo que sobra. Si es antes de tiempo, no es un pedido mal hecho: falta que cierre la puerta. */
export function troubleOf(error: SponsorFailed["error"], isClosing = false): SeatTrouble {
  if (error === "offline" || error === "busy" || error === "usdc" || error === "organizer") return error;
  if (error === "too_many" || error === "full_today") return "many";
  if (error === "wont_sign" || error === "changed") return "changed";
  return isClosing && error === "bad_request" ? "early" : "network";
}
