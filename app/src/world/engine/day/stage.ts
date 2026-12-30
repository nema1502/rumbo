// Lo que el día le pide a la isla. Acá solo se lo nombra: cómo se ve cada cosa lo sabe quien la dibuja (island.ts). Así
// el día entero se puede correr en una prueba, sin placa.
import type { PlaceId, TableId, WorldVote } from "../../types.ts";
import type { Crowd } from "../crowd/crowd.ts";
import type { Person } from "../crowd/person.ts";
import type { Rim } from "../crowd/rim.ts";
import type { Spots } from "../crowd/spots.ts";
import type { Point } from "../kit/math.ts";
import type { Timeline } from "../kit/timeline.ts";

export interface DayStage {
  readonly crowd: Crowd;
  readonly rim: Rim;
  readonly spots: Spots;
  readonly timeline: Timeline;
  /** Con movimiento reducido no camina nadie: cada quien aparece donde tiene que estar. */
  readonly still: boolean;
  /** El color del evento, para la polera que se entrega. */
  readonly accent: string;
  /** Cuánto se festeja que cambió el año, de 0 a 1. */
  readonly joy: number;
  /** Es el momento de la foto de grupo: nadie salta. */
  readonly posing: boolean;
  /** Se espera el trueno de fin de año: nadie se mueve. */
  readonly held: boolean;
  /** Un punto lejano, para donde miran todos cuando cambia el año: el lado del cielo donde se abren los fuegos. */
  readonly viewer: Point;

  has(place: PlaceId): boolean;
  /** Un punto dicho desde un lugar, llevado a la isla. */
  pointAt(place: PlaceId, local: Point): Point;
  /** Un stand cualquiera de los que hay, dicho desde el lugar de los stands. */
  someBooth(): Point & { heading: number };

  /** La puerta reconoce a alguien. */
  welcome(person: Person): void;
  /** Una mesa le entrega lo suyo. */
  serve(table: TableId, person: Person): void;
  stamp(person: Person): void;
  /** Una moneda sale de la fuente. `onLanded`, cuando cae en la alcancía. */
  tossCoin(onLanded: () => void): void;
  /** Qué parte del auspicio queda en la fuente y qué parte ya pagó. */
  fillFountain(left: number, paid: number): void;
  /** Lo que sobró vuelve a quien auspicia. */
  returnCoins(): void;

  openVote(open: boolean): void;
  /** Suben faroles. Con `atOnce` aparecen ya arriba. */
  raiseLanterns(count: number, atOnce: boolean): void;
  clearLanterns(): void;
  /** Los faroles se acomodan en una columna por opción, y al rato vuelven al cielo. */
  showResults(results: NonNullable<WorldVote["results"]>): void;

  lockRaffle(): void;
  celebrate(person: Person): void;
  /** Entraron cincuenta más. */
  milestone(): void;
}
