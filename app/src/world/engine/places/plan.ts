// Cómo se planta cada lugar: cuánta tierra trae, hacia dónde se tuerce y qué crece alrededor. Dónde va está en
// ../../places.ts, que también usa el dibujo.
import type { PlaceId } from "../../types.ts";
import { PLACES } from "../../places.ts";
import { radians } from "../kit/math.ts";
import type { PlantKind } from "../themes/theme.ts";

export interface Planting {
  kind: PlantKind;
  /** Dónde, dicho desde el lugar. */
  x: number;
  z: number;
  size: number;
}

interface SitePlan {
  /** El radio de su pedazo de tierra. La fuente va en la plaza y no trae ninguno. */
  land: number | null;
  /** Hacia dónde mira, en radianes. */
  facing: number;
  /** Hasta dónde llega su sendero, contado desde el lugar: negativo es más allá, hacia el puente. */
  trailGap: number;
  trailWidth: number;
  plants: readonly Planting[];
}

/** Casi todos miran al centro. Los de adelante se tuercen, para no darle la espalda a quien mira la pantalla. */
const toCenter = (id: PlaceId, twist = 0): number => radians(PLACES[id].angle) + Math.PI + twist;
const TRAIL = { trailGap: 1.4, trailWidth: 0.62 };

const plant = (kind: PlantKind, x: number, z: number, size: number): Planting => ({ kind, x, z, size });

export const SITE_PLANS: Record<PlaceId, SitePlan> = {
  gate: {
    land: 2.9,
    facing: 0,
    trailGap: -1.6,
    trailWidth: 0.95,
    plants: [plant("pinkTree", 2.45, 0.2, 0.75), plant("rock", -2.3, 0.9, 1)],
  },
  food: {
    land: 3.5,
    facing: toCenter("food", 1),
    ...TRAIL,
    plants: [plant("palm", -2.35, -1, 1.1), plant("pinkTree", 2.65, -0.5, 0.95)],
  },
  coffee: {
    land: 3.2,
    facing: toCenter("coffee", 0.5),
    ...TRAIL,
    plants: [plant("yellowTree", -1.75, -1, 0.95), plant("rock", 1.6, -1.4, 1)],
  },
  shirts: {
    land: 3.3,
    facing: toCenter("shirts", -0.3),
    ...TRAIL,
    plants: [plant("pinkTree", 2.55, -0.7, 0.9), plant("rock", -2.3, 0.2, 0.9)],
  },
  booths: { land: 3.5, facing: toCenter("booths", -1.6), ...TRAIL, plants: [plant("palm", 2.6, -1.2, 1)] },
  raffle: {
    land: 3.35,
    facing: toCenter("raffle"),
    ...TRAIL,
    plants: [plant("yellowTree", -1.3, -1.7, 1), plant("bush", 1.6, -1.6, 0.65)],
  },
  stage: {
    land: 3.7,
    facing: toCenter("stage"),
    ...TRAIL,
    plants: [plant("pinkTree", -2.85, -0.7, 1.05), plant("yellowTree", 2.85, -0.7, 1.15)],
  },
  vote: { land: 3, facing: toCenter("vote"), ...TRAIL, plants: [plant("rock", 1.6, 1, 1.1)] },
  teams: {
    land: 3.4,
    facing: toCenter("teams"),
    ...TRAIL,
    plants: [plant("yellowTree", -2.4, -1.4, 0.95), plant("palm", 2.4, -1.3, 0.9)],
  },
  fountain: { land: null, facing: 0, ...TRAIL, plants: [] },
};
