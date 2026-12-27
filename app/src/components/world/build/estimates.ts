// Las cuentas que se dicen antes de publicar: cuánta gente ayudando hace falta ese día, y cuánto pagaría el auspicio. Son
// una orientación, dicha como tal: lo que pase lo cuentan la puerta y las mesas.
import { TABLE_IDS, type WorldPlan } from "../../../world/types.ts";

/** Con más gente que esto, una sola persona en la puerta arma fila. */
const ONE_DOOR_UP_TO = 100;

export interface Helpers {
  door: number;
  tables: number;
}

/** Quiénes escanean ese día: una o dos personas en la puerta, y una en cada mesa. */
export function helpersNeeded({ capacity, places }: Pick<WorldPlan, "capacity" | "places">): Helpers {
  return { door: capacity > ONE_DOOR_UP_TO ? 2 : 1, tables: TABLE_IDS.filter((id) => places.includes(id)).length };
}

/** El ejemplo va con ocho de cada diez: ni toda la gente ni poca, para que se vea que lo que sobra vuelve. */
const SHOW_UP = 0.8;

export interface SponsorForecast {
  come: number;
  pays: number;
  returns: number;
}

/** Lo que costaría, dicho antes de poner un peso: paga por quienes vienen, y lo de los lugares vacíos vuelve. */
export function sponsorForecast({ capacity, options }: Pick<WorldPlan, "capacity" | "options">): SponsorForecast {
  const { perPerson } = options.fountain;
  const come = Math.round(capacity * SHOW_UP);
  return { come, pays: come * perPerson, returns: (capacity - come) * perPerson };
}
