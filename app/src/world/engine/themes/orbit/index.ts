// El mundo en órbita: el de las hackatones. La isla es un asteroide que flota, el aro es su órbita, y cada voto es una
// estrella.
import { Observatory } from "../../places/observatory.ts";
import { cityOn } from "../city.ts";
import { createPlant } from "../plants.ts";
import type { WorldTheme } from "../theme.ts";
import { astronaut } from "./astronaut.ts";
import { Beacon } from "./beacon.ts";
import { createLightPlank } from "./light-bridge.ts";
import { ground } from "./ground.ts";
import { light } from "./light.ts";
import { Rocket } from "./rocket.ts";
import { floatingRock } from "./rocks.ts";
import { Satellite } from "./satellite.ts";
import { Space } from "./space.ts";
import { createVoteStar } from "./star.ts";

export const orbit: WorldTheme = {
  id: "orbit",
  light,
  ground,
  rim: { color: "#5674B8", lights: { edge: "#BDEBFF", windows: "#FFE2A8" } },
  sprinkles: { spray: ["#FFFFFF", "#BFD6FF", "#FFE0A0"], dust: ["#F1ECFA", "#CDC4E0", "#FFFFFF"], sprayGravity: 2 },
  outside: astronaut,
  createSurroundings: (uniforms, materials) => new Space(uniforms, materials),
  createVessel: (materials) => new Rocket(materials),
  createVisitor: (materials, onSignal) => new Satellite(materials, onSignal),
  createMarker: (place, materials) => new Beacon(place, materials),
  createHorizon: (city, materials) => cityOn(floatingRock(), city, materials, createPlant),
  createPlant,
  createPlank: createLightPlank,
  createVotePlace: (materials) => new Observatory(materials),
  createVoteLight: createVoteStar,
};
