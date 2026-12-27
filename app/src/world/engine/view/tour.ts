// El paseo de la cámara en la pantalla en vivo: la isla entera, un rato la puerta, la isla entera, un rato la comida. Si
// alguien la mueve o toca un lugar, espera a que la dejen sola.
import type { PlaceId } from "../../types.ts";

/** Cuánto dura cada toma, en segundos. */
const WIDE_SECONDS = 18;
const CLOSE_SECONDS = 8;
/** Lo que se queda mirando un lugar que alguien tocó. */
const VISIT_SECONDS = 10;
/** Cuánto hay que dejarla sola para que siga. */
const ALONE_SECONDS = 12;
const STOPS: readonly PlaceId[] = ["gate", "food", "fountain"];

export class Tour {
  private left = WIDE_SECONDS;
  private stop = 0;
  private wide = true;

  /** Alguien tocó un lugar: la cámara se queda ahí un rato. */
  visit(): void {
    this.left = VISIT_SECONDS;
    this.wide = false;
  }

  /** Vuelve a empezar con la isla entera. */
  rest(): void {
    this.left = WIDE_SECONDS;
    this.wide = true;
  }

  /** Qué mirar ahora: un lugar, null para la isla entera, o undefined si hay que dejar todo como está. */
  next(dt: number, secondsAlone: number, has: (place: PlaceId) => boolean): PlaceId | null | undefined {
    this.left -= dt;
    if (this.left > 0 || secondsAlone < ALONE_SECONDS) return undefined;
    const stops = STOPS.filter(has);
    this.wide = !this.wide || stops.length === 0;
    this.left = this.wide ? WIDE_SECONDS : CLOSE_SECONDS;
    if (this.wide) return null;
    this.stop++;
    return stops[this.stop % stops.length] ?? null;
  }
}
