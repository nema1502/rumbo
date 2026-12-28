// Qué medalla le toca a cada persona: la isla de su evento, la luz de la hora en que entró, su número de llegada y dónde fue.
import type { T } from "../../i18n/index.ts";
import type { OptionalPlaceId, WorldLook } from "../../world/types.ts";
import { hourIn } from "../../world/clock.ts";
import { lightOf, skyAt } from "../pass/glow/sky.ts";
import { legendOf } from "./legend.ts";
import type { MedalFace } from "./Medal.tsx";
import { deepSkyAt, type DeepSky } from "./sky.ts";

/** Sin la hora en que entró, la luz es la de la mañana. */
const MORNING = 8;

interface FaceOptions {
  look: WorldLook;
  places: readonly OptionalPlaceId[];
  /** Cuándo la leyó la puerta, en ISO. */
  at: string | null | undefined;
  timezone: string | undefined;
  /** El número de llegada. Si no se sabe no va ninguno: el de la insignia es otro. */
  number: number | null;
  /** Lo que va grabado: el nombre del evento o, si no entra, el día. */
  engraved?: readonly (string | null | undefined)[];
}

/** La medalla, y el cielo que tiene atrás. */
export type BadgeFace = MedalFace & { back: DeepSky };

export function medalFace({ look, places, at, timezone, number, engraved = [] }: FaceOptions): BadgeFace {
  const hour = at && timezone ? hourIn(Date.parse(at), timezone) : MORNING;
  return { look, places, sky: skyAt(hour), back: deepSkyAt(hour), isNight: lightOf(hour) === "night", number, legend: legendOf(...engraved) };
}

/** Lo que dice la medalla a quien no la ve. */
export const medalLabel = (t: T, number: number | null): string => (number === null ? t("insignia.medalla.sola") : t("insignia.medalla", { numero: number }));
