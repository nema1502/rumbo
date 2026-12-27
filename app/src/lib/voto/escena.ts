// In English: what the voting scene shows at each moment, decided apart from how it is drawn. One thing at a time: choose, wait,
// the lantern while the proof is built, and the sky once the vote is counted.
//
// Qué se ve en la votación de una credencial, decidido aparte de cómo se dibuja: una sola cosa por vez. Quién está anotada, si el
// voto llegó y qué falló lo averigua useVoto.ts; acá solo se elige la pantalla, y se prueba sola (tests/voto-escena.test.mjs).
import type { VoteStep } from "./pedidos.ts";

/**
 * En qué paso está esta persona. "antes": todavía no entró al evento. "cuenta": su cuenta propia tiene que dar el permiso para
 * anotarse. "otro": se anotó desde otro navegador, y su voto solo puede salir de ahí.
 */
export type Fase = "cargando" | "sinConexion" | "antes" | "anotarse" | "cuenta" | "otro" | "votar" | "listo" | "cerrada" | "nada";

/** Lo que se está haciendo ahora mismo: anotarse, o uno de los pasos del voto. */
export type Busy = "enrolling" | VoteStep | null;

export interface VoteMoment {
  fase: Fase;
  busy: Busy;
  /** Todavía no hay en la lista la gente que hace falta para abrir. */
  needsPeople: boolean;
  /** Ya pasó la espera que mezcla su voto con el de otras personas, o eligió no esperar. */
  isMixed: boolean;
  /** El voto pudo haber llegado: solo se puede mandar de nuevo el mismo. */
  isUncertain: boolean;
  /** El evento de muestra: anotarse y votar son un solo gesto, sin la espera del medio. */
  isSample: boolean;
  /** Ya llegó el resultado: a quien votó también le interesa eso, y no su farol. */
  isClosed: boolean;
}

/**
 * "choose": las banderas y un botón. "join": la lista, que en un evento de verdad va antes y aparte. "people": falta gente.
 * "countdown": la espera corta. "lantern": el voto se está sellando y mandando. "retry": no se sabe si llegó. "up": ya cuenta.
 * "won": cerró, y se ve quién ganó. "notice": una frase, y a lo sumo a dónde ir. "none": nada que mostrar todavía.
 */
export type VoteView = "none" | "loading" | "notice" | "join" | "account" | "people" | "countdown" | "choose" | "lantern" | "retry" | "up" | "won";

export function voteView({ fase, busy, needsPeople, isMixed, isUncertain, isSample, isClosed }: VoteMoment): VoteView {
  // En un evento de verdad, anotarse no es votar: se ve en su botón, y el farol espera.
  if (busy !== null && (busy !== "enrolling" || isSample)) return "lantern";
  switch (fase) {
    // Quien todavía no entró no tiene nada que hacer acá: aparece cuando la puerta lee su credencial.
    case "nada":
    case "antes":
      return "none";
    case "cargando":
      return "loading";
    case "anotarse":
      return isSample ? "choose" : "join";
    case "cuenta":
      return "account";
    case "votar":
      if (isUncertain) return "retry";
      if (needsPeople) return "people";
      return isMixed || isSample ? "choose" : "countdown";
    case "listo":
      return isClosed ? "won" : "up";
    case "cerrada":
      return isClosed ? "won" : "notice";
    default:
      return "notice";
  }
}

/** Cuánto se encendió el farol, de 1 a 4: es el avance del voto, sin una barra. */
const LIGHT: Record<Exclude<Busy, null>, 1 | 2 | 3 | 4> = { enrolling: 1, downloading: 1, building: 2, sending: 3, confirming: 4 };
export const lightOf = (busy: Busy): 0 | 1 | 2 | 3 | 4 => (busy === null ? 0 : LIGHT[busy]);

/** Lo que falta para poder votar, como lo muestra un reloj: "2:41". Null si ya se puede. */
export function countdown(opensAt: number, now: number): string | null {
  const seconds = Math.ceil((opensAt - now) / 1000);
  return seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : null;
}

/**
 * Cómo se dice en corto lo que falló. El texto entero (voto.error.<problema>) va en el "?". "maybe" es para lo que salió de este
 * celular y no aparece en la red: ahí no se puede decir que no salió.
 */
const SHORT: Record<string, "maybe" | "failed" | "notYet" | "gate" | "full" | "here" | "account" | "choose"> = {
  unconfirmed: "maybe", unchecked: "maybe", invalid: "maybe", busy: "maybe", general: "maybe",
  not_sent: "failed", node: "failed", leer: "failed", mismatch: "failed", download: "failed", anotar: "failed",
  too_few: "notYet", not_in_list: "notYet", pending: "notYet", anotar_busy: "notYet", blocked: "notYet",
  not_checked_in: "gate", full: "full", guardar: "here", signature_invalid: "account", elegir: "choose",
};
export type VoteError = string;
export const shortErrorKey = (problem: VoteError): string => `voto.corto.${SHORT[problem] ?? "failed"}`;
