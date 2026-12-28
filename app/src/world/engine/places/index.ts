// Quién arma cada lugar.
import type { PlaceId } from "../../types.ts";
import type { Materials } from "../kit/materials.ts";
import { Booths } from "./booths.ts";
import { Coffee } from "./coffee.ts";
import { Food } from "./food.ts";
import { Fountain } from "./fountain.ts";
import { Gate } from "./gate.ts";
import type { PlaceModel } from "./model.ts";
import { Raffle } from "./raffle.ts";
import { Shirts } from "./shirts.ts";
import { Stage } from "./stage.ts";
import { Teams } from "./teams.ts";
import type { VotePlace } from "./vote.ts";

/**
 * Todos se arman al empezar, también los que no están puestos: así, al tocar uno, cae en el mismo cuadro. Donde se vota
 * es distinto en cada mundo.
 */
export const buildPlaces = (materials: Materials, votePlace: VotePlace) =>
  ({
    gate: new Gate(materials),
    food: new Food(materials),
    coffee: new Coffee(materials),
    shirts: new Shirts(materials),
    booths: new Booths(materials),
    raffle: new Raffle(materials),
    stage: new Stage(materials),
    vote: votePlace,
    teams: new Teams(materials),
    fountain: new Fountain(materials),
  }) satisfies Record<PlaceId, PlaceModel>;

export type PlaceModels = ReturnType<typeof buildPlaces>;
