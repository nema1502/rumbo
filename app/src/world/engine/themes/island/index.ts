// La isla con playa: el mundo de los meetups, los talleres y casi todos los eventos.
import { cylinder, lathe, merged } from "../../kit/shapes.ts";
import type { WorldTheme } from "../theme.ts";
import { Boat } from "./boat.ts";
import { Buoy } from "./buoy.ts";
import { Dolphin } from "./dolphin.ts";
import { ground } from "./ground.ts";
import { createHorizon } from "./horizon.ts";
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

export const island: WorldTheme = {
  id: "island",
  light,
  ground,
  sprinkles: { spray: ["#FFFFFF", "#BFEDEA", "#7ED0CB"], dust: ["#FBF6EC", "#EBD6A8", "#FFFFFF"] },
  createSurroundings: (uniforms) => new Sea(uniforms),
  createVessel: (materials) => new Boat(materials),
  createVisitor: (materials, onSplash) => new Dolphin(materials, onSplash),
  createMarker: (place, materials) => new Buoy(place, materials),
  createHorizon,
  createPlant,
  createLantern,
  lanternGlow: "#FFC46E",
};
