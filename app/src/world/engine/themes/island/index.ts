// La isla con playa: el mundo de los meetups, los talleres y casi todos los eventos.
import { CREAM, LEAF_LIGHT, NAVY, SAND, WOOD, WOOD_DARK } from "../../kit/palette.ts";
import { ball, box, cylinder, lathe, merged } from "../../kit/shapes.ts";
import { Lighthouse } from "../../places/lighthouse.ts";
import { cityOn } from "../city.ts";
import { createPlant } from "../plants.ts";
import type { WorldTheme } from "../theme.ts";
import { Boat } from "./boat.ts";
import { Buoy } from "./buoy.ts";
import { Dolphin } from "./dolphin.ts";
import { ground } from "./ground.ts";
import { light } from "./light.ts";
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

/** Una tabla de madera, con los postes y el pasamanos de cada lado. */
const createPlank = () =>
  merged([
    box(1.9, 0.12, 0.4, WOOD, {}, 0.04),
    ...[-0.9, 0.9].flatMap((x) => [
      cylinder(0.05, 0.05, 0.55, WOOD_DARK, { x }, 6),
      box(0.05, 0.05, 0.5, CREAM, { x, y: 0.48 }, 0.02),
    ]),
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
  rim: { color: NAVY, lights: null },
  sprinkles: { spray: ["#FFFFFF", "#BFEDEA", "#7ED0CB"], dust: ["#FBF6EC", "#EBD6A8", "#FFFFFF"], sprayGravity: 13 },
  outside: null,
  createSurroundings: (uniforms) => new Sea(uniforms),
  createVessel: (materials) => new Boat(materials),
  createVisitor: (materials, onSplash) => new Dolphin(materials, onSplash),
  createMarker: (place, materials) => new Buoy(place, materials),
  createHorizon: (city, materials) => cityOn(islet(), city, materials, createPlant),
  createPlant,
  createPlank: (materials) => ({ shape: createPlank(), material: materials.toy, curved: false }),
  createVotePlace: (materials) => new Lighthouse(materials),
  createVoteLight: () => ({
    shape: createLantern(),
    glow: { color: "#FFC46E", size: 15 },
    // Los de adelante, casi al ras del agua.
    sky: { near: 12, far: 18.3, low: 1.3 },
    hasFront: false,
  }),
};
