// La isla con playa: el mundo de los meetups, los talleres y casi todos los eventos.
import { LEAF_LIGHT, NAVY, SAND } from "../../kit/palette.ts";
import { ball, cylinder, lathe, merged } from "../../kit/shapes.ts";
import { cityOn } from "../city.ts";
import type { WorldTheme } from "../theme.ts";
import { Boat } from "./boat.ts";
import { Buoy } from "./buoy.ts";
import { Dolphin } from "./dolphin.ts";
import { ground } from "./ground.ts";
import { light } from "./light.ts";
import { createPlant } from "./plants.ts";
import { Sea } from "./sea.ts";

const PAPER_RIM = "#E8541E";

/** Un farol de papel: cuatro franjas, más claras abajo, donde está la llama. */
const createLantern = () =>
  merged([
    lathe([[0, 0], [0.14, 0], [0.24, 0.12]], "#FFF1C4", {}, 12),
    lathe([[0.24, 0.12], [0.29, 0.28]], "#FFDF94", {}, 12),
    lathe([[0.29, 0.28], [0.28, 0.42]], "#FFC765", {}, 12),
    lathe([[0.28, 0.42], [0.2, 0.58], [0, 0.58]], "#FFAA4A", {}, 12),
    lathe([[0.14, -0.02], [0.19, 0.03], [0.17, 0.09]], PAPER_RIM, {}, 12),
    lathe([[0.2, 0.53], [0.22, 0.57], [0.15, 0.62], [0, 0.62]], PAPER_RIM, {}, 12),
    cylinder(0.05, 0.05, 0.04, "#FFF3D0", { y: -0.03 }, 8),
  ]);

/** La islita de atrás, donde va la ciudad. */
const islet = () => [
  ball(1, SAND, { sx: 2.5, sy: 0.32, sz: 1.7 }),
  ball(0.95, LEAF_LIGHT, { y: 0.14, sx: 2.2, sy: 0.34, sz: 1.45 }),
];

export const island: WorldTheme = {
  id: "island",
  light,
  ground,
  rim: NAVY,
  sprinkles: { spray: ["#FFFFFF", "#BFEDEA", "#7ED0CB"], dust: ["#FBF6EC", "#EBD6A8", "#FFFFFF"] },
  createSurroundings: (uniforms) => new Sea(uniforms),
  createVessel: (materials) => new Boat(materials),
  createVisitor: (materials, onSplash) => new Dolphin(materials, onSplash),
  createMarker: (place, materials) => new Buoy(place, materials),
  createHorizon: (city, materials) => cityOn(islet(), city, materials, createPlant),
  createPlant,
  createLantern,
  lanternGlow: "#FFC46E",
};
